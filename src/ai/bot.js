import * as THREE from 'three';
import { ARMOR, ARMS, BOMB, DRONE, DUEL, ECONOMY, GRENADES, ITEMS, KILLERS, MOVE, NUKE, SPECIAL, STREAKS, WEAPONS, WEAPON_IDS } from '../config.js';
import { BOMB_SITES, MAP, SPAWNS } from '../world/map.js';
import { Player, vestInfo } from '../player/player.js';
import { FLAG } from '../game/remote.js';
import { shotEnd } from '../game/duel.js';
import { hitPlane } from '../game/flight.js';
import { hitHeli } from '../game/heli.js';
import { flashAmount } from '../weapons/grenades.js';
import { throughBush } from '../world/flora.js';
import { STATIC } from '../engine/physics.js';

// KI-Spieler. Er spielt wie ein Mensch: eigener Körper mit derselben Bewegung, Kaufen in der
// Kaufzeit, Sehen (Blickfeld, Wände, Rauch) und Hören (Schritte, Schüsse), Zielen mit Reaktionszeit
// und Zielfehler, Feuerstöße, Nachladen, Bombe legen und entschärfen, Spähdrohne, Luftschlag. Auf feindliche
// Drohnen und Bomber am Himmel schießt er auch, auf Kampfhubschrauber ab und zu mit der Fliegerfaust. Mit dem Spiel spricht er über dieselben Nachrichten wie ein Mensch übers Netz.
//
// Wer Gegner und Mitspieler sind, sagt ihm seine "Welt" (world): im 1 gegen 1 gegen die KI nur der
// Mensch (botnet.js), im Team-Spiel alle anderen (squad.js). Gegner sind "Figuren" mit key, team,
// alive, feet, eyeHeight, running (rennt hörbar) und protected (Spawn-Schutz). Im Battle Royale
// (world.royale) ist jeder gegen jeden: Sie bleibt in der Zone, plündert Kisten statt zu kaufen und
// versteckt sich manchmal in einem Busch (Büsche versperren ihr auch die Sicht).

// weak: kauft keine Gewehre und läuft etwas langsamer (Anfänger)
// sky: so wahrscheinlich kümmert sie sich um eine Drohne oder einen Bomber, notice: so spät (Sekunden)
// Zielen wie ein Mensch (seit 26.12.2026): settle = so lange (Sekunden) dauert es, bis sie nach dem ersten Blick ruhig
// zielt, lag = so spät merkt sie, dass der Gegner die Richtung wechselt, kick = so weit (Grad) wirft sie jeder Schuss aus
// dem Ziel, ease = wie zügig sie die letzten Grad einschwenkt
// miss: auf Anfänger und Leicht zielt sie mindestens so weit (Meter am Ziel) daneben. Ein fester Winkel allein ist aus der
// Nähe kleiner als der Körper, dann saß fast jeder Schuss
// move: wie gut sie sich im Kampf bewegt (0 bis 1): zwischen den Feuerstößen zur Seite, zum Nachladen und bei wenig Leben
// in Deckung, lauern oder um die Ecke kommen statt immer geradeaus hinterher
export const LEVELS = {
  anfaenger: { name: 'Anfänger', reaction: 1.15, aim: 6.3, miss: 1.5, turn: 130, head: 0.03, stop: false, fov: 85, hear: 8, tap: [0.45, 0.9], burst: [1, 3], rest: [0.6, 1.2], air: 0, pistol: false, hunt: 14, sky: 0, notice: [4, 6], weak: true, settle: 0.3, lag: 0.08, kick: 0.12, ease: 20, move: 0 },
  leicht: { name: 'Leicht', reaction: 0.75, aim: 3.5, miss: 1.2, turn: 200, head: 0.08, stop: false, fov: 95, hear: 12, tap: [0.2, 0.45], burst: [2, 4], rest: [0.4, 0.8], air: 0.35, pistol: false, hunt: 11, sky: 0.4, notice: [2.4, 4.5], settle: 0.3, lag: 0.08, kick: 0.12, ease: 20, move: 0.3 },
  mittel: { name: 'Mittel', reaction: 0.42, aim: 2.0, turn: 330, head: 0.19, stop: true, fov: 110, hear: 18, tap: [0.1, 0.26], burst: [3, 7], rest: [0.24, 0.48], air: 0.65, pistol: true, hunt: 8, sky: 0.55, notice: [1.6, 3.2], settle: 0.45, lag: 0.13, kick: 0.24, ease: 15, move: 0.65 },
  schwer: { name: 'Schwer', reaction: 0.25, aim: 1.15, turn: 500, head: 0.32, stop: true, fov: 120, hear: 24, tap: [0.06, 0.17], burst: [5, 9], rest: [0.16, 0.36], air: 0.9, pistol: true, hunt: 5, sky: 0.75, notice: [1, 2.2], settle: 0.3, lag: 0.08, kick: 0.2, ease: 20, move: 1 },
};
// so nah (Meter) schießt sie im Laufen, statt stehen zu bleiben
const CLOSE = 9;
export const BOT_NAMES = ['Otto', 'Lina', 'Kurt', 'Mia', 'Paul', 'Emma', 'Theo', 'Nele'];

// Bomber und Drohnen: so weit schießt sie (Meter), mit Schrot nur aus der Nähe; auf eine Drohne höchstens so
// lange am Stück (Sekunden), dann macht sie erst einmal weiter
const SKY = { plane: 760, heli: 320, drone: 45, shotgun: 16, time: 3 };
// Fliegerfaust gegen Kampfhubschrauber (wie die echte Stinger, seit 13.12.2026): ab so weit bis so weit (Meter),
// so lange zielt sie, bevor sie abdrückt (Sekunden); jede KI höchstens alle every Sekunden, auf denselben
// Hubschrauber alle zusammen höchstens alle gap Sekunden, die erste frühestens first Sekunden nach seinem
// Auftauchen. Gegen Flares hilft sie nicht (game/flares.js).
const STINGER = { near: 35, far: 300, aim: 1.4, every: 28, gap: 9, first: 6 };
// wann die nächste Fliegerfaust auf den Hubschrauber mit dieser Kennung darf (Spielzeit)
const stingerNext = new Map();

const DEG = Math.PI / 180;
const DOWN = { x: 0, y: -1, z: 0 };
const SILENT = { play() {} };
const pack = (v) => [Math.round(v.x * 100), Math.round(v.y * 100), Math.round(v.z * 100)];
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
// Stellen zwischen den Hälften: über eine davon läuft der erste lange Weg, damit die KI nicht
// jede Runde gleich kommt (Gassen oben und unten, Tunnel, links und rechts am Gebäude vorbei)

const _e = new THREE.Vector3();
const _t = new THREE.Vector3();
const _d = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _c = new THREE.Vector3();
const _end = new THREE.Vector3();
const _st = new THREE.Vector3();

/**
 * Strahl gegen einen Gegner (feet, eyeHeight): Kopf als Kugel, Körper und Beine als stehende
 * Zylinder (geduckt entsprechend kleiner). Liefert den nächsten Treffer bis maxDist oder null.
 */
function hitPlayer(o, d, maxDist, p) {
  const s = p.eyeHeight / MOVE.eyeStand;
  const fx = p.feet.x, fy = p.feet.y, fz = p.feet.z;
  let best = null;
  const take = (t, zone) => {
    if (t >= 0 && t <= maxDist && (!best || t < best.distance)) best = { zone, distance: t };
  };
  {
    const cy = fy + p.eyeHeight + 0.04, r = 0.17;
    const ox = o.x - fx, oy = o.y - cy, oz = o.z - fz;
    const b = ox * d.x + oy * d.y + oz * d.z;
    const disc = b * b - (ox * ox + oy * oy + oz * oz - r * r);
    if (disc >= 0) take(-b - Math.sqrt(disc), 'head');
  }
  const cyl = (y0, y1, r, zone) => {
    const ox = o.x - fx, oz = o.z - fz;
    const a = d.x * d.x + d.z * d.z;
    if (a < 1e-9) return;
    const b = ox * d.x + oz * d.z;
    const disc = b * b - a * (ox * ox + oz * oz - r * r);
    if (disc < 0) return;
    const sq = Math.sqrt(disc);
    const t1 = (-b - sq) / a, t2 = (-b + sq) / a;
    const Y0 = fy + y0, Y1 = fy + y1;
    const y = o.y + d.y * t1;
    if (y >= Y0 && y <= Y1) {
      take(t1, zone);
    } else if (Math.abs(d.y) > 1e-6) {
      // durch Deckel oder Boden hinein
      const tc = ((y > Y1 ? Y1 : Y0) - o.y) / d.y;
      if (tc >= t1 && tc <= t2) take(tc, zone);
    }
  };
  // so breit wie die Trefferzonen der Figur, die Menschen treffen müssen (Rumpf 50 cm)
  cyl(0.88 * s, 1.47 * s, 0.26, 'body');
  cyl(0.04, 0.88 * s, 0.22, 'legs');
  if (best) best.point = new THREE.Vector3().copy(o).addScaledVector(d, best.distance);
  return best;
}

/** Abstand eines Punkts zur Strecke a-b */
function segDist(a, b, p) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2));
  return Math.hypot(a.x + abx * t - p.x, a.y + aby * t - p.y, a.z + abz * t - p.z);
}

export class Bot {
  /** key/team: eigene Kennung und eigenes Team, slot: Startplatz im Team, world: siehe oben */
  constructor(game, nav, level, name, { key = 'guest', team = 'guest', slot = 0, world }) {
    this.g = game;
    this.nav = nav;
    this.key = key;
    this.team = team;
    this.slot = slot;
    this.world = world;
    // Gegner, den sie gerade im Blick hat
    this.foe = null;
    // Absprung im Battle Royale (game/drop.js): solange er läuft, bewegt er den Körper, und die KI wartet
    this.drop = null;
    // eigene Seite: 1 = Osten (wie der Gast im 1 gegen 1), -1 = Westen (Karten sind punktsymmetrisch)
    this.dir = world.homeSide(team) === 'east' ? 1 : -1;
    this.level = LEVELS[level] ? level : 'mittel';
    this.L = { ...LEVELS[this.level] };
    // auf dem Touchscreen zielt man langsamer: dort reagiert und trifft die KI in jeder Stufe schlechter
    if (game.input.touch) {
      const L = this.L;
      L.reaction += 0.3;
      L.aim *= 1.5;
      if (L.miss) L.miss *= 1.15;
      L.turn *= 0.75;
      L.head *= 0.5;
      L.tap = [L.tap[0] + 0.15, L.tap[1] + 0.25];
      L.air *= 0.5;
    }
    this.name = name;
    this.body = new Player(game.physics, SILENT, { bot: true });
    this.body.collider.setEnabled(false);
    this.body.alive = false;
    const input = { down: new Set(), jumpQ: false, moveX: 0, moveY: 0 };
    input.isDown = (a) => input.down.has(a);
    input.consume = (a) => {
      if (a !== 'jump' || !input.jumpQ) return false;
      input.jumpQ = false;
      return true;
    };
    this.in = input;
    // Nachrichten an das Spiel: out (eigene Nachrichten), events (hängen am nächsten Zustand)
    this.out = [];
    this.events = [];
    this.time = 0;
    this.sendT = 0;
    this.hitId = 0;
    this.shots = 0;
    this.lastSeen = new THREE.Vector3();
    this.heard = new THREE.Vector3();
    this.alertPos = new THREE.Vector3();
    this.stuckPos = new THREE.Vector3();
    this.resetMatch();
  }

  dispose() {
    this.body.dispose();
  }

  resetMatch() {
    this.money = ECONOMY.startMoney;
    this.lossStreak = 0;
    // Abschussserie und verdiente Serien (eine Atombombe fliegt die KI nicht). Wie ein Spieler nimmt sie
    // eine Serie mit, meist den Luftschlag
    this.kills = 0;
    this.earned = { drohne: 0, luftschlag: 0 };
    this.pick = Math.random() < 0.6 ? 'luftschlag' : 'drohne';
    this.round = 0;
    this.phase = 'idle';
    this.lives = 0;
    this.bomb = null;
    this._resetGear();
    this.body.alive = false;
    this.body.collider.setEnabled(false);
    this._resetCombat();
    this.plan = null;
  }

  /** eigener Stand für den Wiedereinstieg des Hosts (er merkt ihn sich im Tab) */
  snapshot() {
    const b = this.body;
    const f = b.feet;
    return {
      k: this.key, a: b.alive ? 1 : 0, hp: Math.ceil(b.health), p: [f.x, f.y, f.z].map((v) => Math.round(v * 100)),
      y: Math.round(b.yaw * 1000), m: this.money, ls: this.lossStreak, sp: [this.kills, this.earned.drohne, this.earned.luftschlag], bt: this.bought ? 1 : 0,
      inv: [this.inv.primary?.id || null, this.inv.secondary?.id || null], ar: [b.armor, b.helmet ? 1 : 0],
    };
  }

  /**
   * Host nach dem Neuladen: Stand von vorher übernehmen (s aus snapshot(), lives: Leben dieser Runde).
   * Ohne das begann für die neu angelegte KI eine neue Runde: Auch ausgeschiedene standen mit 100 LP
   * wieder im Spawn, während sie bei den anderen tot liegen blieben, unsichtbar und nicht zu treffen,
   * aber schießend (der "Geist" im 2 gegen 2, gemeldet 14.10.2026, nachgestellt am 07.11.2026).
   */
  restore(s, lives) {
    const b = this.body;
    if (s) {
      if (Number.isFinite(s.m)) this.money = s.m;
      if (Number.isFinite(s.ls)) this.lossStreak = s.ls;
      if (Array.isArray(s.sp)) {
        this.kills = s.sp[0] || 0;
        this.earned.drohne = s.sp[1] || 0;
        this.earned.luftschlag = s.sp[2] || 0;
      }
      const [primary, secondary] = Array.isArray(s.inv) ? s.inv : [];
      if (WEAPONS[primary]) this.inv.primary = this._weapon(primary);
      if (WEAPONS[secondary]) this.inv.secondary = this._weapon(secondary);
      this.cur = this.inv.primary ? 'primary' : 'secondary';
      if (Array.isArray(s.ar)) {
        this.roundArmor = { armor: s.ar[0] || 0, helmet: !!s.ar[1] };
        b.armor = this.roundArmor.armor;
        b.helmet = this.roundArmor.helmet;
      }
      this.bought = !!s.bt;
    }
    // in der Kaufzeit stehen ohnehin alle im Spawn; laufende Runde und Rundenende wie vorher
    if (this.phase !== 'live' && this.phase !== 'end') return;
    if (s ? !s.a : !(lives > 0)) {
      b.alive = false;
      b.health = 0;
      b.collider.setEnabled(false);
      // noch Leben übrig: wie sonst nach kurzer Zeit zurück
      this.respawnT = lives > 0 && this.phase === 'live' ? DUEL.respawnTime : 0;
      return;
    }
    if (!s || !Array.isArray(s.p)) return;
    _t.set(s.p[0] / 100, s.p[1] / 100, s.p[2] / 100);
    b.spawn(_t, (s.y || 0) / 1000);
    b.health = Math.max(1, Math.min(100, s.hp || 100));
  }

  _weapon(id) {
    const def = WEAPONS[id];
    return { id, def, mag: def.mag ?? 0, reserve: def.reserve ?? 0 };
  }

  /** Waffen-Modus der Partie (Alle, Nur Pistolen, Scharfschützen) */
  get arms() {
    return ARMS[this.g.match.cfg?.arms] || ARMS.alle;
  }

  _resetGear() {
    this.inv = { primary: null, secondary: this._weapon('natter') };
    this.body.armor = 0;
    this.body.helmet = false;
    this.roundArmor = { armor: 0, helmet: false };
    this.cur = 'secondary';
  }

  _resetCombat() {
    this.stingerT = 0;
    this.seeing = false;
    this.seenAt = -99;
    this.heardAt = -99;
    this.alertAt = -99;
    // seit wann sie sucht (Rundenbeginn oder neues Leben)
    this.searchAt = this.time;
    this.lookT = 0;
    this.reactT = 0;
    this.reloadT = 0;
    this.drawT = 0;
    this.nextFire = 0;
    this.tapAt = 0;
    this.inacc = 0;
    this.burstLeft = 0;
    this.restT = 0;
    this.strafeT = 0;
    this.strafeDir = 1;
    // Schritt zur Seite läuft noch so lange, dazu ein Stück vor oder zurück; Feuerstöße, die sie noch im Stand schießt
    this.stepT = 0;
    this.stepFwd = 0;
    this.stands = 1;
    // Deckung, in die sie gerade geht oder in der sie wartet ({ x, z, low, until }), frühestens dann die nächste
    this.hide = null;
    this.hideAt = 0;
    // was sie macht, wenn sie den Gegner aus den Augen verliert: hinterher, lauern oder um die Ecke kommen
    this.after = null;
    // Zielen: Unruhe nach dem ersten Blick (1 bis 0) und was sie über die Bewegung des Gegners weiß
    this.calm = 1;
    this.track = { key: null, x: 0, z: 0, vx: 0, vz: 0, wx: 0, wz: 0, ex: 0, ez: 0, yaw: 0 };
    this.scopeT = 0;
    this.scoped = false;
    this.blindT = 0;
    this.errYaw = this.errPitch = 0;
    this.jYaw = this.jPitch = 0;
    this.jitT = 0;
    this.aimHead = false;
    this.plantT = 0;
    this.defuseT = 0;
    this.path = null;
    this.goal = null;
    this.stuckT = 0;
    this.stuckCount = 0;
    this.airT = 0;
    this.droneT = 0;
    this.chatT = 0;
    this.retreatUntil = 0;
    this.retreat = null;
    // Ziel am Himmel und was sie sich zu jedem gemerkt hat (kümmert sie sich darum? ab wann?)
    this.sky = null;
    this.skyT = 0;
    this.skyMind = new Map();
    // Fliegerfaust: Zielen läuft noch so lange, frühestens dann wieder, Werfer bis dann noch in der Hand
    this.stingerT = 0;
    this.stingerAt = 0;
    this.stingerShow = 0;
  }

  get weapon() {
    return this.inv[this.cur] || this.inv.secondary;
  }

  get immune() {
    return this.phase !== 'live' || this.protectT > 0;
  }

  _eye(out) {
    out.copy(this.body.feet);
    out.y += this.body.eyeHeight;
    return out;
  }

  _event(ev) {
    this.events.push(ev);
  }

  _chat(i, delay = rand(0.7, 1.6)) {
    this.chatI = i;
    this.chatT = delay;
  }

  _earn(v) {
    this.money = Math.max(0, Math.min(ECONOMY.maxMoney, this.money + v));
  }

  /** eigener Abschuss: zählt für die eine Serie (in der Halle gibt es keinen Luftschlag, dort die Drohne) */
  _streak() {
    this.kills++;
    const id = MAP.airstrike ? this.pick || 'luftschlag' : 'drohne';
    if (this.kills >= STREAKS[id].kills) this.earned[id] = 1;
  }

  _hear(pos, range) {
    if (this.body.feet.distanceTo(pos) > range) return;
    this.heard.copy(pos);
    this.heardAt = this.time;
  }

  // ---------- Seiten (die Karten sind punktsymmetrisch: Westen = Osten gespiegelt) ----------
  get homeSide() {
    return this.dir > 0 ? 'east' : 'west';
  }

  get foeSide() {
    return this.dir > 0 ? 'west' : 'east';
  }

  /** Punkt [x, z] aus Sicht der Ostseite auf die eigene Seite drehen */
  _mine(x, z) {
    return this.dir > 0 ? [x, z] : [-x, -z];
  }

  /** nächster lebender Gegner (oder null) */
  _nearestFoe() {
    let best = null, bestD = Infinity;
    for (const a of this.world.foes(this)) {
      if (!a.alive) continue;
      const d = this._dist(a.feet);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  // ---------- Nachrichten der anderen (from: Kennung des Absenders) ----------
  receive(msg, from = null) {
    if (msg.t === 'ph') this._onPhase(msg);
    else if (msg.t === 's' && msg.ev) for (const ev of msg.ev) this._onEvent(ev, from);
    else if (msg.t === 'start') this.resetMatch();
    else if (msg.t === 'chat') this._onChat(msg.i);
  }

  _onPhase(msg) {
    // neue Partie (Nochmal): alles zurück auf Anfang
    if (msg.r < this.round || (this.phase === 'over' && msg.ph !== 'over')) this.resetMatch();
    const newRound = msg.r !== this.round;
    this.lives = this.world.livesOf(msg, this.key);
    if (newRound) this._newRound(msg.r);
    if (msg.bm && msg.ph === 'live') {
      _t.set(msg.bm[0] / 100, msg.bm[1] / 100, msg.bm[2] / 100);
      if (!this.bomb) this.bomb = { pos: _t.clone(), t: msg.bm[3] };
      else {
        this.bomb.t = msg.bm[3];
        this.bomb.pos.copy(_t);
      }
    }
    if (msg.ph === this.phase) return;
    this.phase = msg.ph;
    if (msg.ph === 'live') this._goLive();
    else if (msg.ph === 'end') this._roundEnd(msg);
    else if (msg.ph === 'over') this._over();
  }

  _newRound(r) {
    const g = this.g;
    const b = this.body;
    this.round = r;
    this.bombMode = !!g.match.bombMode;
    this.attacking = this.bombMode && this.world.attackerOf(r) === this.team;
    this.bomb = null;
    this.defused = false;
    const sp = this.world.spawn(this);
    this.homeYaw = sp.yaw;
    b.spawn(sp.pos, sp.yaw);
    b.health = 100;
    b.collider.setEnabled(true);
    // Scharfschützen: das Adler gibt es jede Runde geschenkt
    const free = this.arms.free;
    if (free && !this.inv.primary) this.inv.primary = this._weapon(free);
    for (const w of [this.inv.primary, this.inv.secondary]) {
      if (!w) continue;
      w.mag = w.def.mag;
      w.reserve = w.def.reserve;
    }
    this.cur = this.inv.primary ? 'primary' : 'secondary';
    this._resetCombat();
    this.bought = !!this.world.royale;
    this.buyT = rand(0.6, 2.5);
    this.style = Math.random() < 0.35 ? 'camp' : 'hunt';
    this.jitter = Math.random();
    this.crates = 0;
    // Battle Royale: Verbandpäckchen und Mobile Deckungen aus Kisten (_care)
    this.heals = 0;
    this.covers = 0;
    this.care = null;
    this.respawnT = 0;
    this.protectT = 0;
    this.plan = null;
  }

  _goLive() {
    this.protectT = DUEL.spawnProtect;
    this._newPlan();
    // Battle Royale: nicht alle 14 im selben Moment losplanen (lange Wege über die Insel kosten Rechenzeit)
    this.wakeT = this.world.royale ? rand(0, 1.2) : 0;
  }

  _roundEnd(msg) {
    const won = msg.win === this.team;
    // Atombombe der Gegner: ausgelöscht
    if (msg.why === 'nuke' && !won && this.body.alive) this._die(msg.by, 'atombombe', false);
    if (won) {
      this._earn(ECONOMY.roundWin);
      this.lossStreak = 0;
    } else {
      this._earn(Math.min(ECONOMY.lossMax, ECONOMY.lossBase + ECONOMY.lossStep * this.lossStreak));
      if (msg.win !== 'draw') this.lossStreak++;
    }
    // wie in CS: wer am Rundenende tot ist, verliert seine Ausrüstung
    if (!this.body.alive) this._resetGear();
    this.plantT = this.defuseT = 0;
  }

  _over() {
    this.plantT = this.defuseT = 0;
  }

  /** Ereignis aus dem Zustand eines anderen (from: sein Kennung; Treffer gelten nur, wenn sie an einen gehen) */
  _onEvent(ev, from) {
    switch (ev.t) {
      case 'hit':
        if ((ev.to ?? this.key) === this.key) this._onHit(ev, from);
        break;
      case 'dead': {
        const foe = this.world.teamOf(from) !== this.team;
        if (foe && this.foe?.key === from) this.seeing = false;
        // der letzte Gegner ist ausgeschaltet: nicht an seinem Startpunkt warten (kein
        // Spawn-Campen), sondern ein paar Sekunden zurück in Richtung Mitte
        if (foe && !this.world.royale && !this.world.foes(this).some((a) => a.alive && a.key !== from)) {
          this.seeing = false;
          this.retreatUntil = this.time + rand(6, 9);
          const [x, z] = this._mine(rand(0, 8), rand(-6, 6));
          this.retreat = this.nav.randomNear(x, z, 4);
        }
        if (ev.by === this.key && ev.w !== 'bombe') {
          const def = WEAPONS[ev.w] || KILLERS[ev.w];
          if (def) this._earn(def.reward);
          if (!KILLERS[ev.w]) this._streak();
          if (Math.random() < (this.world.duel ? 0.15 : 0.06)) this._chat(4);
        }
        break;
      }
      case 'f':
      case 'k': {
        const a = this.world.actor(from);
        if (a && a.team !== this.team) this._hear(a.feet, 45);
        break;
      }
      default:
        break;
    }
  }

  _onChat(i) {
    // manchmal antwortet die KI: gg -> gg, Nice! -> Glück gehabt!, Sorry! -> Hahaha
    const reply = { 0: 0, 1: 3, 2: 4, 3: 1, 4: 4, 5: 5 }[i];
    if (reply !== undefined && Math.random() < 0.45) this._chat(reply);
  }

  // Treffer von einem anderen: selbst abziehen und zurückmelden (wie das Spiel eines Menschen);
  // Treffer von Mitspielern zählen nicht
  _onHit(ev, from) {
    const b = this.body;
    let dealt = 0;
    const friendly = from !== this.key && this.world.teamOf(from) === this.team;
    if (b.alive && !this.immune && !friendly) {
      // Battle Royale: Kugeln von KI zu KI richten weniger aus (die Kämpfe dauern länger, nicht schon nach den
      // ersten Sekunden ist die halbe Insel leer; auf den Menschen wirkt jede Kugel wie immer)
      const d = this.world.royale && from !== this.g.match?.me && ev.z !== 'tank' ? ev.d * 0.6 : ev.d;
      dealt = b.applyDamage(d, { armorPen: ev.p, head: ev.z === 'head', legs: ev.z === 'legs' });
      const shooter = this.world.actor(from);
      if (dealt > 0) {
        b.vel.x *= 0.55;
        b.vel.z *= 0.55;
        // wer getroffen wird, weiß, woher es kam
        if (shooter) {
          this.alertPos.copy(shooter.feet);
          this.alertAt = this.time;
          this.alertBy = from;
          this._hear(shooter.feet, 999);
        }
      }
    }
    this._event({ t: 'ack', to: from, id: ev.id, n: dealt, z: ev.z, k: b.alive ? 0 : 1, ...vestInfo(b, dealt) });
    if (dealt > 0 && !b.alive) this._die(from, ev.w, ev.z === 'head');
  }

  _die(by, w, head) {
    const b = this.body;
    b.alive = false;
    b.collider.setEnabled(false);
    this.respawnT = DUEL.respawnTime;
    this.plantT = this.defuseT = 0;
    // die Abschussserie fängt von vorne an (schon verdiente Serien bleiben)
    this.kills = 0;
    this.seeing = false;
    this._event({ t: 'dead', by, w, h: head ? 1 : 0 });
    if (this.world.duel && by !== this.key && head && Math.random() < 0.3) this._chat(1);
  }

  /**
   * Explosion in der Nähe (Granate, Luftschlag, Bombe, Rakete): Schaden nach Abstand. by: wer geworfen
   * bzw. angefordert hat (Granaten und Luftschläge von Mitspielern schaden nicht, die Bombe allen).
   * los: true = nur bei freier Sicht, 'splash' = auch hinter kleiner Deckung (Raketen, physics.blastReach)
   */
  blast(pos, radius, damage, armorPen, exp, by, weapon, los) {
    const b = this.body;
    if (!b.alive || (weapon !== 'bombe' && this.immune)) return;
    if (weapon !== 'bombe' && by !== this.key && this.world.teamOf(by) === this.team) return;
    _c.copy(b.feet);
    _c.y += 1.0;
    const d = _c.distanceTo(pos);
    if (d >= radius) return;
    const reach = los === 'splash' ? this.g.physics.blastReach(pos, b.feet, b.ducked ? MOVE.crouchHeight : MOVE.standHeight)
      : !los || this.g.physics.lineOfSight(pos, _c) ? 1 : 0;
    if (!reach) return;
    const dealt = b.applyDamage(damage * reach * Math.pow(1 - d / radius, exp), { armorPen });
    const a = this.world.actor(by);
    if (dealt > 0 && a && a.team !== this.team) this._hear(a.feet, 999);
    if (!b.alive) this._die(by, weapon, false);
  }

  /** Blendgranate: je nach Blickrichtung und Abstand ein paar Sekunden blind */
  flash(pos) {
    const b = this.body;
    if (!b.alive) return;
    const eye = this._eye(_e);
    const to = _t.subVectors(pos, eye);
    const d = to.length();
    if (d > GRENADES.flash.radius || !this.g.physics.lineOfSight(eye, pos)) return;
    to.divideScalar(d);
    const cp = Math.cos(b.pitch);
    const dot = -Math.sin(b.yaw) * cp * to.x + Math.sin(b.pitch) * to.y - Math.cos(b.yaw) * cp * to.z;
    this.blindT = Math.max(this.blindT, GRENADES.flash.maxBlind * flashAmount(d, dot));
    this.seeing = false;
  }

  // ---------- pro Simulationsschritt ----------
  tick(dt) {
    this.time += dt;
    const b = this.body;
    const live = this.phase === 'live';
    this.protectT = Math.max(0, this.protectT - dt);
    this.blindT = Math.max(0, this.blindT - dt);
    if (this.chatT > 0) {
      this.chatT -= dt;
      if (this.chatT <= 0) this.out.push({ t: 'chat', i: this.chatI });
    }
    if (!this.bought && b.alive && (this.phase === 'freeze' || live)) {
      this.buyT -= dt;
      if (this.buyT <= 0) this._buy();
    }
    if (live && !b.alive && this.respawnT > 0) {
      this.respawnT -= dt;
      if (this.respawnT <= 0 && this.lives > 0) this._respawn();
    }
    const active = live && b.alive && !this.drop;
    if (active) {
      this._perceive(dt);
      this._think(dt);
    } else {
      this.in.moveX = this.in.moveY = 0;
      this.in.down.clear();
      if (this.phase === 'freeze' && b.alive) this._lookAround(dt);
    }
    const def = this.weapon.def;
    b.frozen = !active;
    b.busy = this.plantT > 0 || this.defuseT > 0;
    const slow = this.L.weak ? 0.85 : 1;
    b.maxSpeed = def.speed * (this.scoped ? 0.5 : 1) * slow;
    b.sprintSpeed = (def.sprint ?? def.speed) * slow;
    // beim Absprung setzt game/drop.js die Füße
    if (!this.drop) b.tick(dt, this.in);
    if (def.spread) this.inacc *= Math.exp(-dt / def.spread.recovery);
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / 60;
      this._sendState();
    }
  }

  /** gelandet (game/drop.js): ab jetzt wieder selbst unterwegs, der Weg beginnt hier */
  landed() {
    this.drop = null;
    if (this.phase === 'live') this._newPlan();
  }

  _respawn() {
    const b = this.body;
    const sp = this.world.spawn(this);
    b.spawn(sp.pos, sp.yaw);
    b.health = 100;
    b.armor = this.roundArmor.armor;
    b.helmet = this.roundArmor.helmet;
    b.collider.setEnabled(true);
    for (const w of [this.inv.primary, this.inv.secondary]) {
      if (!w) continue;
      w.mag = w.def.mag;
      w.reserve = w.def.reserve;
    }
    this.cur = this.inv.primary ? 'primary' : 'secondary';
    this._resetCombat();
    this.protectT = DUEL.spawnProtect;
    this._newPlan();
  }

  _sendState() {
    const b = this.body;
    let f = 0;
    if (b.alive && this.phase !== 'idle') f |= FLAG.ALIVE;
    const j = this.drop;
    if (b.onGround && !j) f |= FLAG.GROUND;
    // Absprung: im Flugzeug unsichtbar (wie im Bomber), dann Freifall und Fallschirm
    if (j) f |= j.state === 'plane' ? FLAG.PILOT : j.state === 'chute' ? FLAG.CHUTE : FLAG.SKY;
    if (this.reloadT > 0) f |= FLAG.RELOAD;
    // beim Zielen mit der Fliegerfaust auch (Werfer auf der Schulter)
    if (this.scoped || this.stingerT > 0) f |= FLAG.ADS;
    if (this.protectT > 0 && this.phase === 'live') f |= FLAG.PROTECT;
    if (b.sprinting) f |= FLAG.SPRINT;
    if (b.busy) f |= FLAG.BUSY;
    const msg = {
      t: 's', k: Math.round(this.g.simNow || performance.now()), p: pack(b.feet),
      y: Math.round(b.yaw * 1000), a: Math.round(b.pitch * 1000), d: Math.round(b.duckAmount * 100),
      w: j ? -1 : WEAPON_IDS.indexOf(this.stingerT > 0 || this.time < this.stingerShow ? 'habicht' : this.weapon.id), f, hp: Math.ceil(b.health),
    };
    if (this.events.length) {
      msg.ev = this.events;
      this.events = [];
    }
    this.out.push(msg);
  }

  // ---------- Kaufen ----------
  _buy() {
    this.bought = true;
    const b = this.body;
    const allow = this.arms.allow;
    const ok = (id) => !allow || allow.includes(id);
    let m = this.money;
    if (!this.inv.primary) {
      let id = null;
      if (this.L.weak) {
        // Anfänger: höchstens MP oder Schrotflinte, nie Gewehre
        if (m >= 1250 && Math.random() < 0.5) id = 'falke';
        else if (m >= 1050 && Math.random() < 0.3) id = 'keiler';
      } else if (m >= WEAPONS.adler.price + ARMOR.vest.price && this.level === 'schwer' && Math.random() < 0.25) id = 'adler';
      else if (m >= 3100 + 650 && Math.random() < 0.45) id = 'luchs';
      else if (m >= 2700) id = 'wolf';
      // auf Leicht meist die MP: gegen die Schrotflinte aus der Nähe hat ein Neuling keine Zeit zum Reagieren
      else if (m >= 1250 && Math.random() < (this.level === 'leicht' ? 0.9 : 0.7)) id = 'falke';
      else if (m >= 1050 && (this.level !== 'leicht' || Math.random() < 0.3)) id = 'keiler';
      // Waffen-Modus: nur Erlaubtes (bei "Nur Pistolen" dann öfter die Kobra)
      if (id && !ok(id)) id = null;
      if (id) {
        this.inv.primary = this._weapon(id);
        m -= WEAPONS[id].price;
        this._switch('primary');
      } else if (m >= WEAPONS.hornisse.price && this.inv.secondary.id === 'natter' && ok('hornisse') && !this.L.weak && Math.random() < 0.3) {
        this.inv.secondary = this._weapon('hornisse');
        m -= WEAPONS.hornisse.price;
        this._switch('secondary');
      } else if (m >= 700 && this.inv.secondary.id === 'natter' && ok('kobra') && Math.random() < (allow ? 0.7 : 0.4)) {
        this.inv.secondary = this._weapon('kobra');
        m -= WEAPONS.kobra.price;
        this._switch('secondary');
      }
    }
    if (b.armor < ARMOR.points && m >= ARMOR.vest.price && !(this.L.weak && Math.random() < 0.5)) {
      const helmet = m >= ARMOR.helmet.price + 800 && !this.L.weak;
      b.armor = ARMOR.points;
      b.helmet = helmet;
      m -= helmet ? ARMOR.helmet.price : ARMOR.vest.price;
    }
    this.money = m;
    this.roundArmor = { armor: b.armor, helmet: b.helmet };
  }

  // ---------- Wahrnehmung ----------
  _perceive(dt) {
    this.lookT -= dt;
    if (this.lookT > 0) return;
    this.lookT = 0.08;
    // den nächsten sichtbaren Gegner nehmen; wer schon im Blick ist, bleibt es (kein Hin und Her)
    let p = null, bestD = Infinity;
    const foes = this.world.foes(this);
    if (this.blindT <= 0) {
      for (const a of foes) {
        if (!a.alive || !this._canSee(a)) continue;
        const d = this._dist(a.feet) - (a === this.foe && this.seeing ? 4 : 0);
        if (d < bestD) {
          bestD = d;
          p = a;
        }
      }
    }
    if (p) {
      if (!this.seeing || p !== this.foe) {
        // neuer Blickkontakt: erst reagieren, Zielpunkt wählen, mit Anfangsfehler starten
        this.seeing = true;
        this.foe = p;
        this.reactT = this.L.reaction * rand(0.8, 1.35);
        this.calm = 1;
        this.stands = 1;
        this.aimHead = Math.random() < this.L.head;
        const a = Math.random() * Math.PI * 2;
        const e0 = this.L.aim * 2.2;
        this.errYaw = Math.cos(a) * e0;
        this.errPitch = Math.sin(a) * e0 * 0.6;
        this.burstLeft = 0;
        this.restT = 0;
      }
      this.lastSeen.copy(p.feet);
      this.seenAt = this.time;
    } else {
      if (this.seeing) this.after = this._afterContact();
      this.seeing = false;
    }
    // Hören: rennende Schritte (Schleichen und Ducken sind leise)
    for (const a of foes) if (a.alive && a.running) this._hear(a.feet, this.L.hear);
  }

  _canSee(p) {
    const eye = this._eye(_e);
    // Gegner im Panzer (game/tank.js): man sieht den Panzer, Oberkante des Turms und Mitte der Wanne
    const tank = p.vehicle || null;
    const head = _t.copy(p.feet);
    head.y += tank ? 2.2 : p.eyeHeight + 0.05;
    const dx = head.x - eye.x, dz = head.z - eye.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 85) return false;
    // Blickfeld; ganz nahe Gegner und frische Treffer merkt man immer
    const fresh = this.time - this.alertAt < 1.2;
    if (dist > 3.5 && !fresh && Math.abs(wrap(yawTo(dx, dz) - this.body.yaw)) > (this.L.fov * DEG) / 2) return false;
    const chest = _c.copy(p.feet);
    chest.y += tank ? 1.0 : p.eyeHeight * 0.72;
    const physics = this.g.physics;
    // der Panzer selbst ist dabei keine Wand
    const filter = tank ? STATIC : undefined;
    let target = null;
    if (physics.lineOfSight(eye, head, filter)) target = head;
    else if (physics.lineOfSight(eye, chest, filter)) target = chest;
    if (!target) return false;
    // Büsche (Insel): wer darin hockt oder dahinter steht, ist nicht zu sehen; ganz nah und gleich nach
    // einem Treffer merkt man ihn trotzdem
    if (dist > 6 && !fresh && this.g.arena.bushGrid && throughBush(this.g.arena, eye, target)) return false;
    // Rauch versperrt die Sicht
    for (const c of this.g.grenades.clouds) {
      if (c.t < 0.8 || c.t > GRENADES.smoke.duration + 1) continue;
      if (segDist(eye, target, c.center) < GRENADES.smoke.radius * 0.9) return false;
    }
    return true;
  }

  // ---------- Entscheiden ----------
  _think(dt) {
    const b = this.body;
    this.drawT = Math.max(0, this.drawT - dt);
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) this._finishReload();
    }
    this._maybeDrone();
    this._maybeAirstrike();
    const flee = this._danger();
    const fight = this.seeing && !!this.foe?.alive && this._engage(this.foe);
    // Legen oder Entschärfen kurz vor dem Ende wird durchgezogen, sonst geht der Kampf vor
    const finishing = (this.plantT > BOMB.plantTime - 0.6) || (this.defuseT > BOMB.defuseTime - 1.2);
    let wish = null, look = null, sprint = false, crouch = false;
    const sky = fight || flee || this.plantT > 0 || this.defuseT > 0 ? null : this._skyTarget(dt);
    const care = flee || sky ? null : this._care(dt, fight);
    if (care) {
      wish = care.wish;
      crouch = care.crouch;
    } else if (fight && !finishing) {
      this.plantT = this.defuseT = 0;
      const r = this._fight(dt);
      wish = r.wish;
      crouch = r.crouch;
      sprint = false;
      if (flee) wish = this._follow(flee.x, flee.z);
    } else if (flee && !finishing) {
      this.plantT = this.defuseT = 0;
      wish = this._follow(flee.x, flee.z);
      sprint = true;
    } else if (sky) {
      this._skyFight(dt, sky);
    } else if (!finishing && this._hiding()) {
      // in der Deckung: nachladen, dorthin schauen, wo der Gegner war, dann wieder raus
      this.plantT = this.defuseT = 0;
      wish = this._follow(this.hide.x, this.hide.z);
      look = this.lastSeen;
      crouch = this.hide.low && !wish;
      const w = this.weapon;
      if (this.drawT <= 0 && w.mag < w.def.mag * 0.7) this._reload();
    } else {
      const o = this._objective(dt);
      wish = o.wish;
      look = o.look;
      sprint = o.sprint;
      crouch = !!o.crouch;
      this._idleWeapon();
    }
    if ((!fight || finishing) && !sky && !care) {
      // Blick: frischer Treffer > Beobachtungspunkt > Laufrichtung
      let yaw = null, pitch = 0;
      const eye = this._eye(_e);
      const alerted = this.time - this.alertAt < 1.5;
      const at = alerted ? this.alertPos : look;
      if (at) {
        yaw = yawTo(at.x - eye.x, at.z - eye.z);
        // nach einem Treffer auf Brusthöhe des Schützen, sonst geradeaus
        if (alerted) pitch = Math.atan2(at.y + 1.2 - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z));
      } else if (wish) {
        yaw = yawTo(wish.x, wish.z);
      }
      if (yaw !== null) this._turn(dt, yaw, pitch, this.L.turn * (alerted ? 1.4 : 0.8));
    }
    this._applyMove(wish, sprint && !fight, crouch, dt);
  }

  /**
   * Battle Royale: nicht jeder, den sie sieht, ist gleich ein Kampf. Ohne Hauptwaffe wehrt sie sich nur ganz in
   * der Nähe (12 m), Verstecker warten, bis jemand auf 25 m heran ist, Jäger schießen ab 35 m, mit Zielfernrohr
   * ab 55 m. In der ersten Wartezeit plündern die KI-Spieler, untereinander kämpfen sie da nur unter 8 m (auf
   * den Menschen reagieren sie wie immer). Wer auf sie schießt, bekommt immer eine Antwort. (Auf der Insel
   * stehen 15 Spieler im Schnitt nur gut 40 m auseinander: Als jede KI auf alles bis 85 m schoss, war nach
   * 50 Sekunden nur noch eine übrig, getestet 12.12.2026.)
   */
  _engage(p) {
    if (!this.world.royale) return true;
    // Gegenwehr gegen den, der geschossen hat (nicht gegen jeden, den man gerade sieht)
    if (this.time - this.alertAt < 5 && p.key === this.alertBy) return true;
    const d = this._dist(p.feet);
    const human = p.key === this.g.match?.me;
    if (!human && this.world.royale.zone()?.first) return d < 8;
    const w = this.inv.primary;
    if (!w) return d < 12;
    // untereinander erst auf kürzere Entfernung
    const k = human ? 1 : 0.7;
    if (w.def.scope) return d < 55 * k;
    return d < (this.style === 'camp' ? 25 : 35) * k;
  }

  // ease: nicht bis zuletzt mit vollem Tempo, sondern die letzten Grad einschwenken (0 = ohne)
  _turn(dt, yaw, pitch, rateDeg, ease = 0) {
    const b = this.body;
    const step = rateDeg * DEG * dt;
    const k = ease ? 1 - Math.exp(-dt * ease) : 1;
    b.yaw += Math.max(-step, Math.min(step, wrap(yaw - b.yaw) * k));
    b.pitch += Math.max(-step * 0.7, Math.min(step * 0.7, (pitch - b.pitch) * k));
    b.pitch = Math.max(-1.4, Math.min(1.4, b.pitch));
  }

  // in der Kaufzeit ab und zu umschauen
  _lookAround(dt) {
    this.idleT = (this.idleT ?? 0) - dt;
    const home = this.homeYaw ?? SPAWNS[this.homeSide].yaw;
    if (this.idleT <= 0) {
      this.idleT = rand(1, 2.5);
      this.idleYaw = home + rand(-0.8, 0.8);
    }
    this._turn(dt, this.idleYaw ?? home, 0, 90);
  }

  _applyMove(wish, sprint, crouch, dt) {
    const b = this.body;
    const inp = this.in;
    inp.down.clear();
    if (!wish) {
      inp.moveX = inp.moveY = 0;
      this.stuckT = 0;
    } else {
      // im Kampf hin und her: das ist kein Festhängen
      if (wish.free) this.stuckT = 0;
      const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
      const rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw);
      const k = wish.speed ?? 1;
      inp.moveY = (wish.x * fx + wish.z * fz) * k;
      inp.moveX = (wish.x * rx + wish.z * rz) * k;
      // festgefahren? neu planen, beim zweiten Mal springen
      this.stuckT += dt;
      if (this.stuckT > 0.8) {
        if (this.stuckPos.distanceTo(b.feet) < 0.3) {
          this.stuckCount++;
          this.path = null;
          // eine mobile Deckung im Weg wird umgeworfen (das Wegenetz kennt sie nicht)
          if (this.g?.covers?.shove(b.feet)) this.stuckCount = 0;
          if (this.stuckCount >= 2) {
            inp.jumpQ = true;
            this.stuckCount = 0;
          }
        } else {
          this.stuckCount = 0;
        }
        this.stuckT = 0;
        this.stuckPos.copy(b.feet);
      }
    }
    if (sprint && inp.moveY > 0.7) inp.down.add('sprint');
    if (crouch) inp.down.add('crouch');
  }

  /** dem Weg zu (x, z) folgen: Richtung {x, z, d} oder null, wenn angekommen */
  _follow(x, z) {
    const b = this.body;
    if (!this.goal || Math.hypot(this.goal.x - x, this.goal.z - z) > 1.2 || !this.path) {
      this.goal = { x, z };
      this.path = this.nav.path(b.feet.x, b.feet.z, x, z) || [{ x, z }];
      this.pathIdx = 0;
    }
    while (this.pathIdx < this.path.length) {
      const pt = this.path[this.pathIdx];
      const dx = pt.x - b.feet.x, dz = pt.z - b.feet.z;
      const d = Math.hypot(dx, dz);
      const last = this.pathIdx === this.path.length - 1;
      if (d < (last ? 0.45 : 0.7)) {
        this.pathIdx++;
        continue;
      }
      return { x: dx / d, z: dz / d, d };
    }
    return null;
  }

  _dist(p) {
    return Math.hypot(p.x - this.body.feet.x, p.z - this.body.feet.z);
  }

  _newPlan() {
    const plan = { lane: this._mine(...pick(MAP.bot.lanes)), hunt: null, huntT: 0, hold: null, holdT: 0, guard: null, watch: null };
    if (this.bombMode) {
      if (this.attacking) {
        const s = BOMB_SITES[this.foeSide];
        plan.site = this.nav.randomNear(s.x, s.z, BOMB.siteRadius - 1);
      } else {
        // Verteidigen: nicht über die Gassen, sondern direkt zum eigenen Platz
        plan.lane = null;
        plan.hold = this._holdSpot(BOMB_SITES[this.homeSide], 7);
      }
    } else if (Math.random() < 0.2 || this.world.royale) {
      plan.lane = null;
    }
    this.plan = plan;
  }

  /** Platz zum Halten: begehbar, mit Blick auf center, möglichst an einer Deckung */
  _holdSpot(center, r) {
    let best = null, bestScore = -1;
    const eye = new THREE.Vector3();
    const tgt = new THREE.Vector3(center.x, 1.2, center.z);
    for (let k = 0; k < 24; k++) {
      const pt = this.nav.randomNear(center.x, center.z, r, 4);
      if (!pt) continue;
      eye.set(pt.x, 1.6, pt.z);
      if (!this.g.physics.lineOfSight(eye, tgt)) continue;
      const cx = this.nav.cellX(pt.x), cz = this.nav.cellZ(pt.z);
      const score = this.nav.extra[cz * this.nav.nx + cx] + Math.random() * 0.3;
      if (score > bestScore) {
        bestScore = score;
        best = pt;
      }
    }
    return best || this.nav.randomNear(center.x, center.z, r);
  }

  /** Ziel ohne Gegner im Blick: Bombe legen/entschärfen/bewachen, Platz halten, suchen */
  _objective(dt) {
    const b = this.body;
    const plan = this.plan || (this._newPlan(), this.plan);
    const now = this.time;
    const quiet = now - this.seenAt > 3;
    if (this.bombMode) {
      if (this.attacking && !this.bomb) {
        const site = BOMB_SITES[this.foeSide];
        if (this._dist(site) < BOMB.siteRadius - 0.4 && now - this.seenAt > 1.2 && b.onGround) {
          this.plantT += dt;
          if (this.plantT >= BOMB.plantTime) this._plant();
          // beim Legen dorthin schauen, wo zuletzt ein Gegner zu sehen oder zu hören war, sonst zu
          // seinem Startpunkt (nicht auf seine echte Position, die kennt sie durch Wände nicht)
          const look = now - this.seenAt < 8 ? this.lastSeen : now - this.heardAt < 5 ? this.heard : SPAWNS[this.foeSide].pos;
          return { wish: null, look };
        }
        this.plantT = 0;
        if (plan.lane && this._dist({ x: plan.lane[0], z: plan.lane[1] }) > 3 && this.dir * (b.feet.x - plan.lane[0]) > -2) {
          return { wish: this._follow(plan.lane[0], plan.lane[1]), sprint: quiet };
        }
        plan.lane = null;
        return { wish: this._follow(plan.site.x, plan.site.z), sprint: quiet && this._dist(plan.site) > 8 };
      }
      if (this.attacking && this.bomb) {
        // Bombe bewachen: in der Nähe mit Blick auf sie
        plan.guard ||= this._holdSpot(this.bomb.pos, 8);
        const w = this._follow(plan.guard.x, plan.guard.z);
        return { wish: w, look: w ? null : this.bomb.pos, sprint: false };
      }
      if (!this.attacking && this.bomb && !this.defused) {
        const d = this._dist(this.bomb.pos);
        if (d <= BOMB.defuseRange - 0.25) {
          if (this.bomb.t > BOMB.defuseTime - this.defuseT + 0.1) {
            this.defuseT += dt;
            if (this.defuseT >= BOMB.defuseTime) this._defuse();
          }
          return { wish: null, look: this.bomb.pos };
        }
        this.defuseT = 0;
        return { wish: this._follow(this.bomb.pos.x, this.bomb.pos.z), sprint: true };
      }
      if (!this.attacking) {
        // Platz halten, ab und zu ein Stück versetzen; Blick dorthin, woher der Angreifer kommt
        // (Bereiche je Karte, z. B. die Gasse entlang nach Westen oder die Öffnung zur Mitte)
        plan.holdT -= dt;
        if (plan.holdT <= 0) {
          plan.holdT = rand(6, 11);
          if (Math.random() < 0.4) plan.hold = this._holdSpot(BOMB_SITES[this.homeSide], 7);
          const [x0, x1, z0, z1] = pick(MAP.bot.watch);
          const [x, z] = this._mine(rand(x0, x1), rand(z0, z1));
          plan.watch = { x, y: 1.2, z };
        }
        const w = this._follow(plan.hold.x, plan.hold.z);
        return { wish: w, look: w ? null : plan.watch, sprint: false };
      }
    }
    // Battle Royale: raus aus dem Gas (bzw. rechtzeitig in den nächsten Kreis) geht vor
    const royale = this.world.royale;
    if (royale && this.wakeT > 0) {
      this.wakeT -= dt;
      return { wish: null, sprint: false };
    }
    if (royale) {
      const r = this._royaleZone(royale);
      if (r) return r;
      // ohne Hauptwaffe geht die nächste Kiste vor (nicht erst dorthin, wo zuletzt jemand war)
      if (!this.inv.primary) {
        const g = this._royaleGoal(royale, dt);
        if (g) return g;
      }
    }
    // Kampf: nach einem Abschuss erst zurückziehen
    if (now < this.retreatUntil && this.retreat) {
      const w = this._follow(this.retreat.x, this.retreat.z);
      return { wish: w, look: w ? null : SPAWNS[this.foeSide].pos, sprint: false };
    }
    // Battle Royale: nur nachsehen, wenn es nah ist oder man selbst beschossen wurde, und nur als Jäger mit
    // Gewehr (sonst lief jede KI jedem Schuss und jedem Gesehenen bis 85 m hinterher: Nach 50 Sekunden war
    // nur noch eine übrig, getestet 12.12.2026)
    const chase = (p) => !royale || now - this.alertAt < 5
      || (this.style === 'hunt' && !!this.inv.primary && !royale.zone()?.first && this._dist(p) < 30);
    // erst zur letzten bekannten Stelle, sonst den Menschen suchen
    // (wer sich gut bewegt, lauert manchmal oder kommt von der Seite, und hat das Visier schon dort, wo der Gegner war)
    const good = this.L.move > 0.5;
    if (now - this.seenAt < 6 && chase(this.lastSeen)) {
      const a = this.after;
      if (a && now < a.until) return { wish: null, look: this.lastSeen, sprint: false };
      const to = a?.side || this.lastSeen;
      const w = this._follow(to.x, to.z);
      if (w) return { wish: w, look: good && this._dist(this.lastSeen) < 20 ? this.lastSeen : null, sprint: false };
      if (a?.side) a.side = null;
    }
    if (now - this.heardAt < 5 && chase(this.heard)) {
      const w = this._follow(this.heard.x, this.heard.z);
      if (w) return { wish: w, look: good && this._dist(this.heard) < 14 ? this.heard : null, sprint: false };
    }
    if (plan.lane && this._dist({ x: plan.lane[0], z: plan.lane[1] }) > 3 && this.dir * (b.feet.x - plan.lane[0]) > -2) {
      return { wish: this._follow(plan.lane[0], plan.lane[1]), sprint: quiet };
    }
    plan.lane = null;
    if (royale) {
      const r = this._royaleGoal(royale, dt);
      if (r) return r;
    }
    // die KI ahnt ungefähr, wo der nächste Gegner steckt (je schwerer, desto genauer), sonst würde
    // man ewig suchen
    plan.huntT -= dt;
    const near = this._nearestFoe();
    if (!near) return { wish: null, sprint: false };
    if (!plan.hunt || plan.huntT <= 0) {
      const p = near.feet;
      let hx = p.x, hz = p.z;
      // nicht bis an seinen Startpunkt: dort höchstens bis auf 9 m heran
      // (außer sie sucht schon lange vergeblich: Wer im Hafen einfach an seinem Startpunkt stehen blieb, wurde sonst
      // nie gefunden, und die Partie lief 15 Minuten ohne Ergebnis, getestet 23.12.2026)
      const lost = now - Math.max(this.seenAt, this.heardAt, this.searchAt) > 45;
      const sp = SPAWNS[this.foeSide].pos;
      const ds = Math.hypot(hx - sp.x, hz - sp.z);
      if (ds < 9 && !lost) {
        const l = ds || 1;
        hx = sp.x + ((hx - sp.x) / l) * 9 + (ds < 0.5 ? 9 : 0);
        hz = sp.z + ((hz - sp.z) / l) * 9;
      }
      const area = this.L.hunt * (lost ? 0.35 : 1);
      plan.hunt = this.nav.randomNear(hx, hz, area);
      plan.huntT = rand(4, 7);
      // angekommen schaut sie dorthin, wo sie ihn vermutet, nicht genau auf ihn (sonst zielte sie
      // durch Wände vor und wartete schon, wenn man um die Ecke schaut)
      const r = area * 0.6;
      plan.guess = { x: hx + rand(-r, r), y: p.y, z: hz + rand(-r, r) };
    }
    const w = this._follow(plan.hunt.x, plan.hunt.z);
    if (!w) plan.huntT = Math.min(plan.huntT, 1.2);
    return { wish: w, look: w ? null : plan.guess, sprint: quiet && !!w && w.d > 10 };
  }

  // ---------- Battle Royale ----------
  /** außerhalb des Kreises (oder bald außerhalb des nächsten): auf dem schnellsten Weg hinein */
  _royaleZone(R) {
    const z = R.zone();
    if (!z) return null;
    const f = this.body.feet;
    const plan = this.plan;
    const out = Math.hypot(f.x - z.x, f.z - z.z) > z.r - 2;
    // jede KI zu einer etwas anderen Zeit (sonst planen alle im selben Augenblick ihren Weg)
    const late = z.t < 16 + this.jitter * 10 && Math.hypot(f.x - z.sx, f.z - z.sz) > z.sr - 2;
    if (!out && !late) {
      plan.safe = null;
      return null;
    }
    if (!plan.safe || Math.hypot(plan.safe.x - z.sx, plan.safe.z - z.sz) > z.sr - 3) {
      // in den Kreis, aber auf der eigenen Seite (liefen alle zur Mitte, war die Insel beim ersten Schrumpfen in
      // 20 Sekunden fast leer, getestet 12.12.2026)
      const a = Math.atan2(f.z - z.sz, f.x - z.sx) + (Math.random() - 0.5) * 0.6;
      const r = z.sr * (0.4 + 0.35 * this.jitter);
      const p = this.nav.randomNear(z.sx + Math.cos(a) * r, z.sz + Math.sin(a) * r, Math.max(1.5, z.sr * 0.15));
      plan.safe = p && Math.hypot(p.x - z.sx, p.z - z.sz) < z.sr - 3 ? p
        : this.nav.randomNear(z.sx, z.sz, Math.max(1.5, z.sr * 0.5)) || { x: z.sx, z: z.sz };
    }
    const w = this._follow(plan.safe.x, plan.safe.z);
    if (!w) {
      plan.safe = null;
      return null;
    }
    return { wish: w, sprint: true };
  }

  /** nichts Dringendes: Kiste plündern, im Busch hocken (Verstecker) oder zur Mitte des Kreises */
  _royaleGoal(R, dt) {
    const z = R.zone();
    const b = this.body;
    const f = b.feet;
    const plan = this.plan;
    const safe = (x, zz, pad = 0) => !z || Math.hypot(x - z.sx, zz - z.sz) < z.sr - pad;
    // Kisten: solange die Zone noch eine Weile steht, überall im jetzigen Kreis, sonst nur im nächsten
    const lootable = (x, zz) => (!z || (Math.hypot(x - z.x, zz - z.z) < z.r - 3 && (z.t > 25 || safe(x, zz, 2))))
      && this.nav.reachable(f.x, f.z, x, zz);
    // ohne Gewehr oder Weste (höchstens fünf Kisten) zur nächsten vollen Kiste; Jäger holen sich auch mit
    // allem noch eine dritte Kiste in der Nähe, bevor sie losziehen
    const crates = R.crates;
    const supply = this._supplyGoal(R, lootable);
    if (supply) return supply;
    const want = !this.inv.primary || b.armor <= 0 || (this.style === 'hunt' && this.crates < 3);
    if (crates?.active && this.crates < 5 && want) {
      if (!plan.crate || plan.crate.looted || plan.crateT < this.time) {
        // jede KI merkt sich ihre Kiste; Kisten, die eine andere vorhat (und alles bis 12 m drumherum), lässt sie
        // ihr, sonst treffen sich alle in den ersten Sekunden an denselben Häusern
        const now = this.g.time;
        const taken = (c) => c.claim && c.claim !== this.key && c.claimT > now && !c.looted;
        const free = (c) => !taken(c) && !crates.list.some((o) => o !== c && taken(o) && Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z) < 12);
        plan.crate = crates.nearest(f, this.inv.primary ? 45 : 120, (c) => lootable(c.pos.x, c.pos.z) && free(c));
        if (plan.crate) {
          plan.crate.claim = this.key;
          plan.crate.claimT = now + 25;
        }
        // kommt sie nicht hin, versucht sie es nach einer Weile mit einer anderen
        plan.crateT = this.time + 25;
      }
      const c = plan.crate;
      if (c) {
        const d = this._dist(c.pos);
        if (d < 1.25 && Math.abs(c.pos.y - f.y) < 1.2) {
          this._loot(crates.openBy(c));
          plan.crate = null;
          return { wish: null, look: null };
        }
        const w = this._follow(c.pos.x, c.pos.z);
        if (w) return { wish: w, sprint: d > 6 };
        plan.crate = null;
      }
    }
    // solange die Zone noch steht, bleibt man in seiner Gegend (sonst laufen alle zur Mitte des nächsten
    // Kreises und treffen dort gleich aufeinander), danach in den nächsten Kreis
    const early = !!z && z.t > 25;
    const area = !z ? null : early ? { x: z.x, z: z.z, r: z.r - 4 } : { x: z.sx, z: z.sz, r: z.sr - 3 };
    const inArea = (x, zz) => !area || Math.hypot(x - area.x, zz - area.z) < area.r;
    // Verstecker: in einem Busch ducken und umschauen, bis jemand kommt
    if (this.style === 'camp') {
      if (!plan.bush || !inArea(plan.bush.x, plan.bush.z)) plan.bush = this._bushSpot(area);
      if (plan.bush) {
        const w = this._follow(plan.bush.x, plan.bush.z);
        if (w) return { wish: w, sprint: w.d > 12 };
        plan.watchT = (plan.watchT ?? 0) - dt;
        if (plan.watchT <= 0 || !plan.watch) {
          plan.watchT = rand(2, 4);
          const a = Math.random() * Math.PI * 2;
          plan.watch = { x: f.x + Math.cos(a) * 12, y: f.y + 1.2, z: f.z + Math.sin(a) * 12 };
        }
        return { wish: null, look: plan.watch, crouch: true };
      }
    }
    // Jäger: wer unter 30 m nahe ist, den sucht sie gezielt (normale Jagd), sonst streift sie umher: am
    // Anfang in der Nähe, später durch den nächsten Kreis
    const near = this._nearestFoe();
    if (near && !z?.first && this._dist(near.feet) < 30 && inArea(near.feet.x, near.feet.z)) return null;
    if (plan.roam && !inArea(plan.roam.x, plan.roam.z)) plan.roam = null;
    if (!plan.roam && (plan.roamT ?? 0) <= this.time) {
      // in der eigenen Gegend; liegt der Punkt nicht im Kreis, ein Stück auf seine Mitte zu
      let p = this.nav.randomNear(f.x, f.z, 30);
      if (area && (!p || !inArea(p.x, p.z))) {
        p = this.nav.randomNear(f.x + (area.x - f.x) * 0.5, f.z + (area.z - f.z) * 0.5, Math.max(2, area.r * 0.3));
      }
      plan.roam = p && inArea(p.x, p.z) ? p : null;
    }
    const w = plan.roam && this._follow(plan.roam.x, plan.roam.z);
    if (w) return { wish: w, sprint: w.d > 15 };
    // angekommen: kurz stehen bleiben und umschauen, dann weiter
    if (plan.roam) {
      plan.roam = null;
      plan.roamT = this.time + rand(1, 3);
      const a = Math.random() * Math.PI * 2;
      plan.watch = { x: f.x + Math.cos(a) * 12, y: f.y + 1.2, z: f.z + Math.sin(a) * 12 };
    }
    return { wish: null, look: plan.watch, sprint: false };
  }

  /**
   * Versorgungsabwurf (game/supply.js): Jede KI entscheidet einmal, ob sie hingeht (Jäger meistens, Verstecker
   * selten, alle nur aus der Nähe). Hängt die Last noch am Schirm, wartet sie ein Stück daneben.
   */
  _supplyGoal(R, lootable) {
    const f = this.body.feet;
    const plan = this.plan;
    for (const d of R.supply?.open || []) {
      if (!d.asked.has(this.key)) {
        d.asked.add(this.key);
        const p = this.style === 'hunt' ? 0.75 : this.style === 'camp' ? 0.15 : 0.45;
        // höchstens vier gehen hin, sonst wäre die halbe Partie an einer Stelle vorbei
        if (d.wanted.size < 4 && Math.hypot(d.target.x - f.x, d.target.z - f.z) < 65 && Math.random() < p) d.wanted.add(this.key);
        // erst sichert sie die Umgebung (Hinterhalt), so hat man eine Chance, vor ihr da zu sein
        plan.supplyT = rand(5, 14);
      }
      if (!d.wanted.has(this.key) || !lootable(d.target.x, d.target.z)) continue;
      const dist = Math.hypot(d.target.x - f.x, d.target.z - f.z);
      if (d.crate && dist < 1.45 && d.t - d.landT > (plan.supplyT ?? 8)) {
        this._loot(R.crates.openBy(d.crate, this.key));
        return { wish: null, look: null };
      }
      const ready = d.landed && d.t - d.landT > (plan.supplyT ?? 8);
      if (!ready && dist < 11) return { wish: null, look: { x: d.target.x, y: d.target.y + 1.2, z: d.target.z }, crouch: true };
      const w = this._follow(d.target.x, d.target.z);
      if (w) return { wish: w, sprint: dist > 6 };
      // kein Weg (oder schon davor und trotzdem nicht nah genug): sein lassen
      d.wanted.delete(this.key);
    }
    return null;
  }

  /** Busch im Gebiet area ({x, z, r} oder null), möglichst in der Nähe (Insel: arena.bushes) */
  _bushSpot(area) {
    const bushes = this.g.arena.bushes;
    if (!bushes?.length) return null;
    const f = this.body.feet;
    let best = null, bestD = Infinity;
    for (let k = 0; k < 30; k++) {
      const bu = bushes[Math.floor(Math.random() * bushes.length)];
      if (bu.flat) continue;
      if (area && Math.hypot(bu.x - area.x, bu.z - area.z) > area.r) continue;
      const d = Math.hypot(bu.x - f.x, bu.z - f.z);
      if (d < bestD && this.nav.walkableAt(bu.x, bu.z)) {
        bestD = d;
        best = { x: bu.x, z: bu.z };
      }
    }
    return best;
  }

  /** Inhalt einer Kiste nehmen: Waffe, wenn besser (Anfänger kein Scharfschützengewehr), Pistole, Weste */
  _loot(items) {
    if (!items) return;
    this.crates++;
    const b = this.body;
    const w = WEAPONS[items.weapon];
    const cur = this.inv.primary;
    if (w && !(this.L.weak && w.scope) && (!cur || (cur.id !== w.id && w.price > cur.def.price))) {
      this.inv.primary = this._weapon(w.id);
      this._switch('primary');
    }
    if (WEAPONS[items.pistol] && this.inv.secondary.id === 'natter') {
      this.inv.secondary = this._weapon(items.pistol);
      if (!this.inv.primary) this._switch('secondary');
    }
    if (items.armor) {
      b.armor = ARMOR.points;
      if (items.armor === 'helmet') b.helmet = true;
      this.roundArmor = { armor: b.armor, helmet: b.helmet };
    }
    for (const x of [this.inv.primary, this.inv.secondary]) {
      if (!x) continue;
      x.mag = x.def.mag;
      x.reserve = x.def.reserve;
    }
    if (Math.random() < 0.55) this.heals = Math.min(3, this.heals + 1);
    if (Math.random() < (this.level === 'leicht' ? 0.12 : 0.3)) this.covers = 1;
  }

  /**
   * Battle Royale: Wer angeschlagen ist und beschossen wird, stellt eine Mobile Deckung zwischen sich und den Schützen
   * und verbindet sich dahinter; ohne Deckung erst, wenn eine Weile Ruhe war. null = nichts zu tun
   */
  _care(dt, fight) {
    const R = this.world.royale;
    const b = this.body;
    if (!R || !b.onGround || this.drop) return (this.care = null);
    const now = this.time;
    const still = { wish: null, crouch: true };
    const c = this.care;
    if (c?.kind === 'cover') {
      c.t -= dt;
      this._turn(dt, yawTo(c.x - b.feet.x, c.z - b.feet.z), 0, this.L.turn * 1.5);
      if (c.t > 0) return still;
      this.care = null;
      if (!this.g.covers.build(b)) return null;
      this.covers--;
      this.g.audio.play('coverUp', { position: b.feet });
      if (this.heals > 0) this.care = { kind: 'heal', t: 3, behind: true, since: now };
      return still;
    }
    if (c?.kind === 'heal') {
      // getroffen oder ohne Deckung entdeckt: abbrechen
      if (this.alertAt > c.since + 0.1 || (fight && !c.behind)) return (this.care = null);
      c.t -= dt;
      if (c.t > 0) return still;
      b.health = Math.max(b.health, Math.min(ITEMS.verband.max, b.health + ITEMS.verband.heal));
      this.heals--;
      this.care = this.heals > 0 && b.health < ITEMS.verband.max ? { ...c, t: ITEMS.verband.time, since: now } : null;
      return still;
    }
    const z = R.zone();
    if (z && Math.hypot(b.feet.x - z.x, b.feet.z - z.z) > z.r - 2) return null;
    const hit = now - this.alertAt;
    if (this.covers > 0 && hit < 1 && b.health < 70) {
      const d = this._dist(this.alertPos);
      if (d > 7 && d < 60) this.care = { kind: 'cover', t: ITEMS.barriere.time, x: this.alertPos.x, z: this.alertPos.z };
    } else if (this.heals > 0 && b.health < 60 && !fight && hit > 4 && now - this.seenAt > 3) {
      this.care = { kind: 'heal', t: ITEMS.verband.time, behind: false, since: now };
    }
    return this.care ? still : null;
  }

  _plant() {
    const b = this.body;
    this.plantT = 0;
    this._earn(BOMB.plantReward);
    this._event({ t: 'plant', p: pack(b.feet), y: Math.round(b.yaw * 100) });
    // sofort merken, der Host bestätigt mit seiner nächsten Rundenmeldung
    this.bomb = { pos: b.feet.clone(), t: BOMB.timer };
    if (this.plan) this.plan.guard = null;
  }

  _defuse() {
    this.defuseT = 0;
    this.defused = true;
    this._earn(BOMB.defuseReward);
    this._event({ t: 'defused' });
  }

  /** Gefahr: im Ziel eines Luftschlags, im Feuer oder zu nah an der Bombe kurz vor der Explosion */
  _danger() {
    const b = this.body;
    for (const f of this.g.grenades.fires) {
      // das Feuer der eigenen Seite schadet ihr nicht (das eigene schon)
      if (f.owner !== this.key && this.world.teamOf(f.owner) === this.team) continue;
      const dx = b.feet.x - f.center.x, dz = b.feet.z - f.center.z;
      const d = Math.hypot(dx, dz);
      const r = GRENADES.brand.radius + 0.7;
      if (d > r || Math.abs(b.feet.y - f.center.y) > 2) continue;
      const a = d > 0.2 ? Math.atan2(dz, dx) : Math.random() * Math.PI * 2;
      return this.nav.snap(f.center.x + Math.cos(a) * (r + 2), f.center.z + Math.sin(a) * (r + 2));
    }
    for (const s of this.g.airstrikes.list) {
      if (s.next >= s.hits.length) continue;
      if (s.owner !== this.key) {
        // der eines Mitspielers schadet ihr nicht; wohin der eines Gegners geht, weiß sie so wenig wie ein
        // Mensch: Sie läuft erst los, wenn es neben ihr einschlägt und sie den Schreck überwunden hat
        if (this.world.teamOf(s.owner) === this.team || s.t < SPECIAL.delay + this.L.reaction) continue;
      }
      const dx = b.feet.x - s.point.x, dz = b.feet.z - s.point.z;
      const d = Math.hypot(dx, dz);
      if (d > SPECIAL.radius + 2.5) continue;
      const k = d > 0.3 ? (SPECIAL.radius + 5) / d : 0;
      const a = Math.random() * Math.PI * 2;
      const tx = d > 0.3 ? s.point.x + dx * k : s.point.x + Math.cos(a) * (SPECIAL.radius + 5);
      const tz = d > 0.3 ? s.point.z + dz * k : s.point.z + Math.sin(a) * (SPECIAL.radius + 5);
      return this.nav.snap(tx, tz);
    }
    const bomb = this.bomb;
    if (bomb && !this.defused) {
      const d = this._dist(bomb.pos);
      const canDefuse = !this.attacking && bomb.t > BOMB.defuseTime + d / 6 + 0.4;
      if (bomb.t < 9 && d < 15 && !canDefuse) {
        const dx = b.feet.x - bomb.pos.x, dz = b.feet.z - bomb.pos.z;
        const l = Math.hypot(dx, dz) || 1;
        return this.nav.snap(bomb.pos.x + (dx / l) * 18, bomb.pos.z + (dz / l) * 18);
      }
    }
    return null;
  }

  // ---------- Bomber und Spähdrohnen am Himmel ----------
  /** feindlicher Bomber oder feindliche Drohne, auf die sie jetzt schießt (oder null) */
  _skyTarget(dt) {
    if (!this.L.sky) return null;
    this.skyT -= dt;
    if (this.skyT <= 0) {
      this.skyT = 0.15;
      this.sky = this._skyLook();
      if (!this.sky?.plane?.heli) this.stingerT = 0;
    }
    return this.sky;
  }

  _skyLook() {
    const g = this.g;
    const bombers = g.flight.bombers();
    const helis = g.heli.targets();
    if (!bombers.length && !helis.length && !g.drones.list.length) {
      if (this.skyMind.size) this.skyMind.clear();
      return null;
    }
    const eye = this._eye(_e);
    const shotgun = !!this.weapon.def.pellets;
    const sees = (pos, range) => eye.distanceTo(pos) <= (shotgun ? SKY.shotgun : range) && g.physics.lineOfSight(eye, pos);
    for (const b of bombers) {
      if (this.world.teamOf(b.key) === this.team) continue;
      const mind = this._skyCare(`b${b.key}`, 1, 1);
      if (mind && this.time >= mind.at && sees(b.pos, SKY.plane)) return { plane: b, pos: b.pos, mind };
    }
    // Kampfhubschrauber fliegen tief und jagen sie: Dagegen wehren sich fast alle (ab Mittel jede), und schneller
    for (const h of helis) {
      if (this.world.teamOf(h.key) === this.team) continue;
      const mind = this._skyCare(`h${h.key}`, 2, 0.7);
      if (mind && this.time >= mind.at && sees(h.pos, SKY.heli)) return { plane: h, pos: h.pos, mind };
    }
    for (const d of g.drones.list) {
      if (d.down || d.t > DRONE.time || this.world.teamOf(d.owner) === this.team) continue;
      // erst wenn sie einmal gesucht hat, fällt sie ihr auf
      const mind = d.t > DRONE.rise + 0.4 ? this._skyCare(`d${d.owner}${d.seed}`, 0.55, 2) : null;
      if (mind && this.time >= mind.at && sees(d.pos, SKY.drone)) return { drone: d, pos: d.pos, mind };
    }
    return null;
  }

  // kümmert sie sich um dieses Ziel (share: wie wichtig es ihr ist)? Entscheidet sie einmal, danach dauert es
  // noch, bis sie so weit ist (slow: wie viel länger)
  _skyCare(id, share, slow) {
    let m = this.skyMind.get(id);
    if (!m) this.skyMind.set(id, (m = { care: Math.random() < this.L.sky * share, at: this.time + rand(...this.L.notice) * slow, shot: 0 }));
    return m.care ? m : null;
  }

  /** stehen bleiben, hinzielen, Feuerstöße */
  _skyFight(dt, s) {
    const b = this.body;
    const L = this.L;
    let w = this.weapon;
    if (w.mag <= 0 && this.reloadT <= 0 && this.drawT <= 0) {
      if (w.reserve > 0) this._reload();
      else if (this.cur === 'primary') this._switch('secondary');
      w = this.weapon;
    }
    this._aimError(dt);
    const eye = this._eye(_e);
    const dx = s.pos.x - eye.x, dy = s.pos.y - eye.y, dz = s.pos.z - eye.z;
    const flat = Math.hypot(dx, dz);
    // steil nach oben und weit weg zielt es sich schlechter
    const wantYaw = yawTo(dx, dz) + this.errYaw * 1.3 * DEG;
    const wantPitch = Math.atan2(dy, flat) + this.errPitch * 1.3 * DEG;
    this._turn(dt, wantYaw, wantPitch, L.turn);
    const off = Math.hypot(wrap(wantYaw - b.yaw), wantPitch - b.pitch) / DEG;
    // Kampfhubschrauber: ab und zu die Fliegerfaust statt des Gewehrs
    if (s.plane?.heli && this._stinger(dt, s, Math.hypot(flat, dy), off)) return;
    if (s.drone) {
      s.mind.shot += dt;
      if (s.mind.shot > SKY.time) {
        s.mind.shot = 0;
        s.mind.at = this.time + rand(4, 8);
        this.sky = null;
      }
    }
    if (w.def.scope) {
      this.scopeT = b.horizontalSpeed < 0.8 && off < 6 ? this.scopeT + dt : 0;
      this.scoped = this.scopeT > 0.3;
    }
    if (this.drawT > 0 || this.reloadT > 0 || w.mag <= 0 || off > 2 || (w.def.scope && !this.scoped)) return;
    if (w.def.auto) {
      if (this.restT > 0) {
        this.restT -= dt;
        return;
      }
      if (this.burstLeft <= 0) this.burstLeft = randInt(L.burst[0], L.burst[1]);
    } else if (this.time < this.tapAt) return;
    if (this.time >= this.nextFire) this._shoot(w, Math.hypot(flat, dy), s);
  }

  // Fliegerfaust: schultern, zielen, abdrücken. true = sie ist gerade damit beschäftigt (dann schießt sie nicht)
  _stinger(dt, s, dist, off) {
    const g = this.g;
    const key = s.plane.key;
    if (this.stingerT > 0) {
      // zu weit weg oder er wirft Flares: wieder absetzen
      if (dist > STINGER.far * 1.15 || g.flares.burning(key)) {
        this.stingerT = 0;
        return false;
      }
      this.stingerT = Math.max(0, this.stingerT - dt);
      if (this.stingerT > 0 || off > 3) return true;
      this._fireStinger(s);
      return true;
    }
    if (this.time < this.stingerAt || dist < STINGER.near || dist > STINGER.far || this.drawT > 0 || this.reloadT > 0) return false;
    let next = stingerNext.get(key);
    // neuer Hubschrauber (oder lange keine Fliegerfaust auf ihn): erst nach ein paar Sekunden die erste
    if (next === undefined || g.time - next > 30) stingerNext.set(key, (next = g.time + STINGER.first));
    if (g.time < next || g.flares.burning(key)) return false;
    // nicht jede hat eine dabei (so oft, wie sie sich um Fluggeräte kümmert)
    this.stingerAt = this.time + STINGER.every * rand(0.8, 1.2);
    if (Math.random() > this.L.sky) return false;
    stingerNext.set(key, g.time + STINGER.gap);
    this.stingerT = STINGER.aim;
    return true;
  }

  // abdrücken: Lenkrakete auf den Hubschrauber (weapons/rockets.js, Typ 'lenk'); die anderen sehen sie mitfliegen
  _fireStinger(s) {
    const g = this.g;
    const eye = this._eye(_e);
    _d.subVectors(s.pos, eye).normalize();
    const pos = _st.copy(eye).addScaledVector(_d, 0.9);
    const id = g.rockets.fire('lenk', pos, _d, { owner: this.key, target: { kind: 'plane', key: s.plane.key }, bot: this });
    this._event({ t: 'rk', id, k: 'lenk', p: pack(pos), v: pack(_c.copy(_d).multiplyScalar(100)), tg: ['p', s.plane.key] });
    g.rockets.backblast(pos, _d);
    g.audio.play('rocketLaunch', { position: pos });
    this.stingerShow = this.time + 0.7;
  }

  /** eigene Fliegerfaust ist explodiert (weapons/rockets.js): Treffer am Hubschrauber und Explosion melden */
  rocketBoom(r, pos, hitKey) {
    if (hitKey) this._event({ t: 'hit', to: hitKey, id: ++this.hitId, d: r.cfg.plane, z: 'plane', w: 'habicht', p: r.cfg.armorPen });
    this._event({ t: 'b', id: r.id, k: r.type, p: pack(pos) });
  }

  /** Spähdrohne losschicken, wenn die Serie geschafft und gerade niemand zu sehen ist */
  _maybeDrone() {
    if (!this.earned.drohne || this.seeing || this.time < this.droneT) return;
    this.droneT = this.time + 1.2;
    if (this.time - this.seenAt < 2.5 || Math.random() > this.L.air) return;
    this.earned.drohne--;
    // eingesetzt: die Serie ist weg, die Zählung fängt von vorne an
    this.kills = 0;
    this.protectT = 0;
    // so lange weiß sie nach jedem Suchlauf, wo die Gegner sind (siehe scanned)
    this._event({ t: 'dr', p: pack(this.body.feet), s: Math.floor(Math.random() * 100000) });
  }

  /** die Spähdrohne des eigenen Teams hat gesucht: sie weiß jetzt ungefähr, wo der nächste Gegner steckt */
  scanned() {
    if (!this.body.alive || this.seeing) return;
    const near = this._nearestFoe();
    if (!near) return;
    this.heard.set(near.feet.x + rand(-1.5, 1.5), near.feet.y, near.feet.z + rand(-1.5, 1.5));
    this.heardAt = this.time;
    if (this.plan) this.plan.lane = null;
  }

  /** Luftschlag anfordern, wenn die Abschussserie geschafft ist und der Gegner sich irgendwo versteckt */
  _maybeAirstrike() {
    if (!MAP.airstrike || !this.earned.luftschlag || this.seeing || this.time < this.airT) return;
    this.airT = this.time + 1.5;
    let known = null;
    if (this.time - this.seenAt < 8) known = this.lastSeen;
    else if (this.time - this.heardAt < 5) known = this.heard;
    if (!known || this._dist(known) < SPECIAL.radius + 7 || Math.random() > this.L.air) return;
    const x = known.x + rand(-2, 2), z = known.z + rand(-2, 2);
    // Boden unter dem Ziel (auch auf dem Balkon oder Laufsteg)
    const y0 = (known.y || 0) + 1.2;
    const hit = this.g.physics.raycast({ x, y: y0, z }, DOWN, 4);
    const point = new THREE.Vector3(x, hit ? y0 - hit.distance : 0, z);
    // unter einem Dach kommt der Jet nicht hin: lieber warten
    if (!this.g.airstrikes.openSky(point)) return;
    this.earned.luftschlag--;
    this.kills = 0;
    this.protectT = 0;
    this._event({ t: 'air', p: pack(point), s: Math.floor(Math.random() * 2147483647), y: Math.round(this.body.yaw * 1000) });
  }

  // ---------- Waffe ----------
  _switch(slot) {
    if (!this.inv[slot] || this.cur === slot) return;
    this.cur = slot;
    this.drawT = this.inv[slot].def.draw;
    this.reloadT = 0;
    this.scoped = false;
    this.scopeT = 0;
    this.inacc = 0;
  }

  _reload() {
    const w = this.weapon;
    const def = w.def;
    if (this.reloadT > 0 || !def.mag || w.mag >= def.mag || w.reserve <= 0) return;
    this.reloadT = def.shellReload ? def.reloadStart + def.reload * (def.mag - w.mag) : def.reload;
    this.scoped = false;
  }

  _finishReload() {
    const w = this.weapon;
    const take = Math.min(w.def.mag - w.mag, w.reserve);
    w.mag += take;
    w.reserve -= take;
    this.reloadT = 0;
  }

  // ohne Gegner: nachladen und wieder zur Hauptwaffe greifen
  _idleWeapon() {
    if (this.time - this.seenAt < 1.5 || this.reloadT > 0 || this.drawT > 0) return;
    if (this.cur === 'secondary' && this.inv.primary && this.inv.primary.mag + this.inv.primary.reserve > 0) {
      this._switch('primary');
      return;
    }
    const w = this.weapon;
    if (w.def.mag && w.mag < w.def.mag * 0.5 && w.reserve > 0) this._reload();
  }

  _spread(def) {
    const s = def.spread;
    const b = this.body;
    let base = s.base;
    if (def.scope) base = this.scoped ? s.scoped : s.base;
    if (b.ducked) base *= 0.75;
    const max = def.speed;
    const moveFrac = Math.min(1, Math.max(0, (b.horizontalSpeed - MOVE.accurateSpeed * max) / (max * (1 - MOVE.accurateSpeed))));
    return base + s.move * moveFrac + (b.onGround ? 0 : s.air) + this.inacc;
  }

  // ---------- Kampf ----------
  // Zielfehler: springt alle paar Zehntelsekunden, dazwischen weich. Nach dem ersten Blick zielt sie unruhig (calm),
  // danach wird es besser
  _aimError(dt, dist = 0) {
    this.calm *= Math.exp(-dt / this.L.settle);
    this.jitT -= dt;
    if (this.jitT <= 0) {
      this.jitT = rand(0.18, 0.32);
      const a = Math.random() * Math.PI * 2;
      // aus nächster Nähe (unter 2,5 m) wird es nicht noch wilder
      const near = this.L.miss && dist ? Math.atan(this.L.miss / Math.max(2.5, dist)) / DEG : 0;
      const m = Math.max(this.L.aim, near) * rand(0.2, 1) * (0.85 + 0.9 * this.calm) * (this.body.horizontalSpeed > 1.5 ? 1.5 : 1);
      this.jYaw = Math.cos(a) * m;
      this.jPitch = Math.sin(a) * m * 0.6;
    }
    const k = 1 - Math.exp(-dt / 0.3);
    this.errYaw += (this.jYaw - this.errYaw) * k;
    this.errPitch += (this.jPitch - this.errPitch) * k;
  }

  /**
   * Wo sie den Gegner vermutet: Läuft er gleichmäßig, stimmt es. Wechselt er die Richtung, merkt sie es erst nach
   * L.lag und zielt so lange daneben, wie ein Mensch. Ergebnis: Versatz (ex, ez) zur echten Stelle.
   */
  _track(p, dt) {
    const k = this.track, f = p.feet;
    if (k.key !== p.key || this.time - (k.at ?? -9) > 0.3) {
      Object.assign(k, { key: p.key, x: f.x, z: f.z, vx: 0, vz: 0, wx: 0, wz: 0, ex: 0, ez: 0, fresh: true });
    }
    k.at = this.time;
    const cap = (v) => Math.max(-12, Math.min(12, v));
    // echte Geschwindigkeit (geglättet, weil Mitspieler aus dem Netz ruckweise kommen) und was sie dafür hält
    const s = 1 - Math.exp(-dt / 0.04), q = 1 - Math.exp(-dt / this.L.lag);
    k.wx += (cap((f.x - k.x) / dt) - k.wx) * s;
    k.wz += (cap((f.z - k.z) / dt) - k.wz) * s;
    k.vx += (k.wx - k.vx) * q;
    k.vz += (k.wz - k.vz) * q;
    const fade = Math.exp(-dt / this.L.lag);
    k.ex = (k.ex + (k.wx - k.vx) * dt) * fade;
    k.ez = (k.ez + (k.wz - k.vz) * dt) * fade;
    k.x = f.x;
    k.z = f.z;
    return k;
  }

  _fight(dt) {
    const b = this.body;
    const p = this.foe;
    const L = this.L;
    let w = this.weapon;
    // leer: nachladen oder (ab Mittel) schnell zur Pistole
    if (w.mag <= 0 && this.reloadT <= 0 && this.drawT <= 0) {
      if (L.pistol && this.cur === 'primary' && this.inv.secondary.mag > 0) this._switch('secondary');
      else if (w.reserve > 0) this._reload();
      else if (this.cur === 'primary') this._switch('secondary');
      w = this.weapon;
    }
    // Zielpunkt
    const aimPos = _t.copy(p.feet);
    aimPos.y += this.aimHead ? p.eyeHeight + 0.03 : p.eyeHeight * 0.72;
    const tr = this._track(p, dt);
    aimPos.x -= tr.ex;
    aimPos.z -= tr.ez;
    const eye = this._eye(_e);
    const dx = aimPos.x - eye.x, dy = aimPos.y - eye.y, dz = aimPos.z - eye.z;
    const dist = Math.hypot(dx, dz);
    this._aimError(dt, dist);
    const wantYaw = yawTo(dx, dz) + this.errYaw * DEG;
    const wantPitch = Math.atan2(dy, dist) + this.errPitch * DEG;
    // gleichmäßige Bewegung (die eigene und seine) zieht sie mit, den Rest schwenkt sie ein
    const base = yawTo(dx, dz), most = L.turn * DEG * dt;
    if (!tr.fresh) b.yaw += Math.max(-most, Math.min(most, wrap(base - tr.yaw) * 0.9));
    tr.yaw = base;
    tr.fresh = false;
    this._turn(dt, wantYaw, wantPitch, L.turn, L.ease);
    const off = Math.hypot(wrap(wantYaw - b.yaw), wantPitch - b.pitch) / DEG;
    this.reactT -= dt;
    // den bläulich schimmernden Spawn-Schutz des Gegners abwarten (außer auf Leicht);
    // danach braucht die KI trotzdem ihre Reaktionszeit, sonst schießt sie im selben Moment
    const shielded = p.protected && this.level !== 'leicht';
    if (shielded) this.reactT = Math.max(this.reactT, this.L.reaction);
    const ready = this.reactT <= 0 && this.drawT <= 0 && this.reloadT <= 0 && w.mag > 0 && !shielded;
    const sniper = !!w.def.scope;
    if (sniper) {
      if (b.horizontalSpeed < 0.8 && off < 6) this.scopeT += dt;
      else this.scopeT = 0;
      this.scoped = this.scopeT > 0.3;
    }
    let fire = false;
    // Pause nach dem Feuerstoß: sie läuft, während sie zur Seite geht
    if (this.restT > 0) this.restT -= dt;
    // ab Mittel schießt sie auf Entfernung erst, wenn sie fast steht; auf dem Weg in die Deckung auch im Laufen
    const steady = !L.stop || dist < CLOSE || (this.hide && !sniper) || b.horizontalSpeed < MOVE.accurateSpeed * w.def.speed * 1.8;
    if (ready && steady && off < (sniper ? 0.8 : 1.6) && (!sniper || this.scoped)) {
      if (w.def.auto) {
        if (this.restT <= 0) {
          if (this.burstLeft <= 0) {
            this.burstLeft = randInt(L.burst[0], L.burst[1]);
            if (dist > 20) this.burstLeft = Math.max(1, Math.round(this.burstLeft / 2));
            this.crouchBurst = this.level === 'schwer' && dist > 12 && Math.random() < 0.35;
          }
          fire = true;
        }
      } else {
        fire = this.time >= this.tapAt;
      }
    }
    if (fire && this.time >= this.nextFire) this._shoot(w, dist);
    return this._fightMove(dt, p, dist, dx, dz, sniper);
  }

  /** Bewegung im Kampf: { wish, crouch } */
  _fightMove(dt, p, dist, dx, dz, sniper) {
    const b = this.body;
    const L = this.L;
    const l = dist || 1;
    if (dist < 2.5) return { wish: { x: -dx / l, z: -dz / l }, crouch: false };
    // zur Seite: die Richtung wechselt, vor einer Wand sofort
    const side = (fwd) => {
      const at = (d) => ({ x: Math.cos(b.yaw) * d + (dx / l) * fwd, z: -Math.sin(b.yaw) * d + (dz / l) * fwd });
      let v = at(this.strafeDir);
      if (!this.nav.clear(b.feet.x, b.feet.z, b.feet.x + v.x * 1.2, b.feet.z + v.z * 1.2)) {
        this.strafeDir *= -1;
        v = at(this.strafeDir);
      }
      const n = Math.max(1, Math.hypot(v.x, v.z));
      return { x: v.x / n, z: v.z / n, free: true };
    };
    if (!L.stop) {
      // Anfänger und Leicht: immer in Bewegung und dabei auf den Gegner zu
      if (sniper && this.scopeT > 0) return { wish: null, crouch: false };
      this.strafeT -= dt;
      if (this.strafeT <= 0) {
        this.strafeT = rand(0.35, 0.8);
        this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      }
      return { wish: side(dist > 8 ? 0.8 : 0), crouch: false };
    }
    // nachladen oder angeschlagen: in Deckung, das Gesicht zum Gegner
    const weak = b.health < 38 && this.time - this.alertAt < 0.5;
    if (!this.hide && (this.reloadT > 0.6 || weak) && dist > 5 && this.time > this.hideAt && !(this.bomb && !this.attacking)) {
      this.hideAt = this.time + rand(2.5, 4.5);
      if (Math.random() < L.move * (this.reloadT > 0 ? 1 : 0.5)) {
        this.hide = this._coverSpot(p);
        if (this.hide) this.hide.until = this.time + (this.reloadT > 0 ? this.reloadT + rand(0.1, 0.5) : rand(0.8, 1.8));
      }
    }
    if (this._hiding()) {
      const wish = this._follow(this.hide.x, this.hide.z);
      if (wish) return { wish, crouch: false };
      // angekommen und trotzdem gesehen (der Gegner ist mitgelaufen): wieder kämpfen
      this.hide = null;
    }
    // ganz nah: ständig hin und her, geschossen wird im Laufen
    if (dist < CLOSE && !sniper) {
      this.strafeT -= dt;
      if (this.strafeT <= 0) {
        this.strafeT = rand(0.25, 0.65);
        this.strafeDir *= Math.random() < 0.7 ? -1 : 1;
      }
      return { wish: side(0), crouch: false };
    }
    // Schritt zur Seite: nach jedem Feuerstoß (Mittel: nach jedem ersten oder zweiten) und wenn sie getroffen wird
    // (mitten im eigenen Feuerstoß zieht sie meistens durch)
    const hit = this.time - this.alertAt < 0.02 && this.stepT <= -0.4;
    if (this.stepT <= 0 && (this.stands <= 0 || this.reloadT > 0 || (hit && Math.random() < L.move * (this.burstLeft > 0 ? 0.15 : 0.6)))) {
      this.stands = randInt(1, L.move > 0.9 ? 1 : 2);
      this.stepT = rand(0.24, 0.5);
      this.strafeDir *= Math.random() < 0.65 ? -1 : 1;
      // Schrot und MP wollen näher ran, die anderen bleiben etwa auf Abstand
      const near = this.weapon.def.pellets || this.weapon.id === 'falke';
      this.stepFwd = near && dist > 10 ? rand(0.3, 0.8) : rand(-0.35, 0.35);
    }
    this.stepT -= dt;
    // solange sie noch nicht reagiert hat, läuft sie weiter; sie bleibt erst zum Schießen stehen
    if (this.reactT > 0.08 && this.stepT < 0.02) this.stepT = 0.02;
    if (this.stepT > 0 && !(sniper && this.scopeT > 0.1)) return { wish: side(this.stepFwd), crouch: false };
    // Gegentaste: aus dem Schritt sofort stehen statt auszurollen, dann trifft der nächste Feuerstoß
    const v = b.horizontalSpeed;
    if (v > 1.4 && b.onGround && L.move > 0.5) return { wish: { x: -b.vel.x / v, z: -b.vel.z / v, free: true }, crouch: false };
    return { wish: null, crouch: !!this.crouchBurst && this.burstLeft > 0 };
  }

  /** geht sie gerade in Deckung oder wartet dort? */
  _hiding() {
    if (this.hide && this.time > this.hide.until) this.hide = null;
    return !!this.hide;
  }

  /**
   * Stelle in der Nähe, die der Gegner nicht sieht: { x, z, low } (low: nur geduckt verdeckt) oder null. Höchstens
   * 14 Stellen mit je ein bis zwei Sichtstrahlen, und das nur alle paar Sekunden.
   */
  _coverSpot(p) {
    const f = this.body.feet;
    const from = _t.copy(p.feet);
    from.y += p.eyeHeight;
    let best = null, bestS = Infinity;
    const turn = Math.random() * Math.PI * 2;
    for (let i = 0; i < 14; i++) {
      const a = turn + (i / 14) * Math.PI * 2, d = 1.4 + 5 * ((i * 0.618) % 1);
      const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
      if (!this.nav.walkableAt(x, z)) continue;
      // nicht am Gegner vorbei
      if (Math.hypot(x - p.feet.x, z - p.feet.z) < 4) continue;
      const s = d + (this.nav.clear(f.x, f.z, x, z) ? 0 : 3);
      if (s + 0.01 >= bestS) continue;
      const see = (h) => this.g.physics.lineOfSight(from, _c.set(x, f.y + h, z));
      const low = see(1.6);
      if (low && (s + 1.5 >= bestS || see(1.0))) continue;
      bestS = s + (low ? 1.5 : 0);
      best = { x, z, low, until: 0 };
    }
    return best;
  }

  /** Gegner aus den Augen verloren: hinterher ({}), erst lauern (until) oder von der Seite kommen (side) */
  _afterContact() {
    const go = { until: 0, side: null };
    const r = Math.random();
    if (r > 0.45 * this.L.move || this.hide) return go;
    if (r < 0.25 * this.L.move) go.until = this.time + rand(0.8, 2.2);
    else {
      const p = this.lastSeen, d = this._dist(p) || 1;
      const s = (Math.random() < 0.5 ? -1 : 1) * rand(4, 7) / d;
      const x = p.x - (p.z - this.body.feet.z) * s, z = p.z + (p.x - this.body.feet.x) * s;
      if (this.nav.reachable(this.body.feet.x, this.body.feet.z, x, z)) go.side = this.nav.snap(x, z);
    }
    return go;
  }

  /** sky: Ziel am Himmel (siehe _skyLook) */
  _shoot(w, dist, sky = null) {
    const b = this.body;
    const def = w.def;
    const L = this.L;
    w.mag--;
    this.nextFire = this.time + 60 / def.rpm;
    this.tapAt = this.time + rand(L.tap[0], L.tap[1]) + (def.scope ? 0.35 : 0);
    this.protectT = 0;
    if (def.auto) {
      this.burstLeft--;
      if (this.burstLeft <= 0) {
        this.restT = rand(L.rest[0], L.rest[1]) * (dist > 20 ? 1.4 : 1);
        this.stands--;
      }
    } else if (def.scope || Math.random() < 0.45) this.stands--;
    const eye = this._eye(_e);
    const spread = this._spread(def) / 1000;
    const cp = Math.cos(b.pitch);
    _d.set(-Math.sin(b.yaw) * cp, Math.sin(b.pitch), -Math.cos(b.yaw) * cp);
    _r.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
    _u.crossVectors(_r, _d);
    const ends = [];
    // Schaden pro getroffenem Gegner und Zone (Weste und Helm schützen je Zone anders)
    const hits = new Map();
    let skyDamage = 0;
    const foes = this.world.foes(this);
    const rays = def.pellets || 1;
    const cone = def.pellets ? def.pelletSpread / 1000 : 0;
    const a0 = Math.random() * Math.PI * 2, r0 = spread * Math.random();
    for (let i = 0; i < rays; i++) {
      const dir = _c.copy(_d).addScaledVector(_r, Math.cos(a0) * r0).addScaledVector(_u, Math.sin(a0) * r0);
      if (cone) {
        const a = Math.random() * Math.PI * 2, r = cone * Math.sqrt(Math.random());
        dir.addScaledVector(_r, Math.cos(a) * r).addScaledVector(_u, Math.sin(a) * r);
      }
      dir.normalize();
      const world = this.g.physics.raycast(eye, dir, 250);
      const wd = world ? world.distance : 250;
      let hit = null, who = null;
      for (const a of foes) {
        if (!a.alive) continue;
        const h = hitPlayer(eye, dir, hit ? hit.distance : wd, a);
        if (h) {
          hit = h;
          who = a;
        }
      }
      // Bomber fliegen weiter weg, als Kugeln sonst reichen
      const up = sky ? this._skyHit(sky, eye, dir, hit ? hit.distance : world ? wd : NUKE.reach) : null;
      if (up !== null) {
        skyDamage += def.damage * Math.pow(def.rangeMod, (sky.plane ? Math.min(up, NUKE.falloff) : up) / 10);
        ends.push(shotEnd(_end.copy(eye).addScaledVector(dir, up)));
      } else if (hit) {
        const mul = hit.zone === 'head' ? def.headMul : hit.zone === 'legs' ? DUEL.legMul : 1;
        let z = hits.get(who.key);
        if (!z) hits.set(who.key, (z = { head: 0, body: 0, legs: 0 }));
        z[hit.zone] += def.damage * mul * Math.pow(def.rangeMod, hit.distance / 10);
        ends.push(shotEnd(hit.point));
      } else {
        _end.copy(eye).addScaledVector(dir, wd);
        ends.push(shotEnd(_end, world?.surface, world?.normal));
        if (world?.cover) this.g.covers.hit(world.cover, def.damage);
        // Kugel auf einen Panzer, in dem ein Gegner sitzt: geht an den Fahrer (game/tank.js schluckt das meiste)
        const tk = world?.tank;
        if (tk?.driver && foes.some((f) => f.key === tk.driver && f.alive)) {
          let z = hits.get(tk.driver);
          if (!z) hits.set(tk.driver, (z = { head: 0, body: 0, legs: 0, tank: 0 }));
          z.tank = (z.tank || 0) + def.damage * Math.pow(def.rangeMod, wd / 10);
        }
      }
    }
    this.inacc += def.spread.fire;
    // der Rückstoß wirft sie aus dem Ziel, vor allem nach oben
    this.errPitch += rand(0.2, 1) * L.kick;
    this.errYaw += rand(-1, 1) * L.kick;
    if (def.scope) {
      this.scoped = false;
      this.scopeT = -0.6;
    }
    const tracer = def.tracer && this.shots++ % def.tracer === 0 ? 1 : 0;
    this._event({ t: 'f', w: def.id, m: pack(eye), e: ends, tr: tracer });
    if (skyDamage > 0 && sky.drone) {
      const d = Math.round(skyDamage);
      this._event({ t: 'dh', o: sky.drone.owner, s: sky.drone.seed, d });
      if (sky.drone.hp <= d) this._earn(DRONE.reward);
    } else if (skyDamage > 0) {
      this._event({ t: 'hit', to: sky.plane.key, id: ++this.hitId, d: Math.round(skyDamage), z: 'plane', w: def.id, p: def.armorPen ?? 0.5 });
    }
    for (const [to, zones] of hits) {
      for (const zone of ['head', 'body', 'legs', 'tank']) {
        if (zones[zone] > 0) this._event({ t: 'hit', to, id: ++this.hitId, d: Math.round(zones[zone]), z: zone, w: def.id, p: def.armorPen ?? 0.5 });
      }
    }
  }

  /** Strahl gegen das Ziel am Himmel: Entfernung oder null */
  _skyHit(s, eye, dir, maxDist) {
    if (s.plane) return (s.plane.heli ? hitHeli : hitPlane)(s.plane.root, eye, dir, maxDist);
    const ox = eye.x - s.pos.x, oy = eye.y - s.pos.y, oz = eye.z - s.pos.z;
    const b = ox * dir.x + oy * dir.y + oz * dir.z;
    const disc = b * b - (ox * ox + oy * oy + oz * oz - DRONE.radius * DRONE.radius);
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    return t >= 0 && t <= maxDist ? t : null;
  }
}
