import * as THREE from 'three';
import { DUEL, KILLERS, KNIFE_SKINS, ROYALE, WEAPONS } from '../config.js';
import { MAP } from '../world/map.js';
import { LEVELS } from '../ai/bot.js';
import { TeamMatch } from './teams.js';
import { count } from './cosmetics.js';

// Battle Royale auf der Insel (Finns Wunsch vom 11.12.2026: „eine große vierte Map als Battle Royale Map“, mit
// Büschen, und die Abschussserien soll man auch hier bekommen). Jeder gegen jeden: man selbst gegen 5, 9 oder 14
// KI-Spieler, alle mit einem Leben, verteilt über die ganze Insel. Gekauft wird nichts, Waffen, Westen und
// Granaten liegen in Kisten (loot.js). Eine Zone zieht sich in fünf Stufen zusammen, wer draußen steht, verliert
// Lebenspunkte. Wer zuletzt steht, gewinnt; die Atombombe beendet es sofort. Nach dem eigenen Aus schaut man noch
// kurz zu, dann kommt die Auswertung mit dem Platz.
//
// Technisch ist es ein Team-Spiel (teams.js), in dem jeder sein eigenes Team ist (teamOf(k) = k) und das ganz im
// eigenen Browser läuft: Das "Netz" (OfflineNet) schickt nichts, man ist selbst der Host und rechnet die KI.

/** Netz für ein Spiel nur mit der KI im eigenen Browser: verschickt nichts */
export class OfflineNet {
  constructor(level) {
    this.bot = true;
    this.mode = 'bot';
    this.id = 'lokal';
    this.partner = null;
    this.ping = 0;
    this.lost = false;
    this.code = null;
    this.group = new Set();
    this.watchers = new Set();
    this.onMessage = null;
    this.level = LEVELS[level] ? level : 'mittel';
  }

  get levelName() {
    return LEVELS[this.level].name;
  }

  send() {}
  sendFast() {}
  setPartner() {}
  setGroup(list) {
    this.group = new Set(list);
  }

  lostPeer() {
    return false;
  }

  pingOf() {
    return 0;
  }

  close() {
    this.onMessage = null;
  }
}

const NAMES = ['Otto', 'Lina', 'Kurt', 'Mia', 'Paul', 'Emma', 'Theo', 'Nele', 'Jonas', 'Hanna', 'Felix', 'Clara', 'Max', 'Ida', 'Leon', 'Greta', 'Ben', 'Lotta'];

/** Aufstellung: man selbst (Kennung 'ich') und n KI-Spieler mit zufälligen Namen */
export function royaleRoster(n, myName, looks) {
  const names = [...NAMES];
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const roster = [{ key: 'ich', name: myName || 'Du', team: 'rot', looks, bot: false, peer: 'lokal', slot: 0 }];
  for (let i = 0; i < n; i++) roster.push({ key: `k${i + 1}`, name: names[i % names.length], team: 'blau', bot: true, slot: i });
  return roster;
}

const _w = new THREE.Vector3();
const _d = new THREE.Vector3();

// ---------- Zone ----------
const WALL_VS = /* glsl */ `
varying vec2 vUv;
varying float vY;
varying float vDist;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vY = wp.y;
  vDist = distance(cameraPosition, wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// Wand der Zone: ein blauer Schleier bis etwa 30 m Höhe mit schmalen senkrechten Streifen (etwa alle 5 m,
// sie wandern langsam zur Seite) und feinen Linien, die aufsteigen; am Boden ein heller Saum. In der Ferne
// werden die Streifen weich, sonst flimmern sie.
const WALL_FS = /* glsl */ `
uniform float time;
uniform float around;
uniform vec3 color;
varying vec2 vUv;
varying float vY;
varying float vDist;
void main() {
  float fade = 1.0 - smoothstep(1.0, 30.0, vY);
  float far = smoothstep(35.0, 110.0, vDist);
  float sx = fract(vUv.x * around + time * 0.12);
  float vline = (1.0 - smoothstep(0.0, 0.06, min(sx, 1.0 - sx))) * (1.0 - far);
  float sy = fract(vY * 0.4 - time * 0.5);
  float hline = (1.0 - smoothstep(0.0, 0.05, min(sy, 1.0 - sy))) * (1.0 - far);
  float hem = 1.0 - smoothstep(0.0, 0.7, abs(vY - 0.15));
  float a = fade * (0.09 + 0.05 * far + 0.28 * vline + 0.12 * hline) + hem * 0.5;
  gl_FragColor = vec4(color * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Höhe der Wand (von 4 m unter dem Boden an, darüber ist sie ausgeblendet)
const WALL_H = 35;
// so lange dauert die Zeitlupe nach dem Sieg (echte Sekunden)
const SLOW_END = 1.5;

class Zone {
  constructor(game) {
    this.g = game;
    this.mesh = null;
    this.reset(null);
  }

  /** neue Partie: großer Kreis über der ganzen Insel, der erste kleinere steht schon fest */
  reset(nav) {
    this.nav = nav;
    this.i = 0;
    this.state = 'wait';
    this.cur = { x: 0, z: 0, r: ROYALE.start };
    this.from = { ...this.cur };
    this.next = this._pick(this.cur, ROYALE.phases[0].r);
    this.t = ROYALE.phases[0].wait;
    this.time = 0;
  }

  /** neuer Kreis mit Radius r ganz im alten, die Mitte auf begehbarem Boden */
  _pick(c, r) {
    const room = Math.max(0, c.r - r);
    for (let k = 0; k < 20; k++) {
      const p = this.nav ? this.nav.randomNear(c.x, c.z, room, 10) : null;
      if (p && Math.hypot(p.x - c.x, p.z - c.z) <= room) return { x: p.x, z: p.z, r };
    }
    return { x: c.x, z: c.z, r };
  }

  get phase() {
    return ROYALE.phases[Math.min(this.i, ROYALE.phases.length - 1)];
  }

  /** Schaden pro Sekunde draußen */
  get dps() {
    return this.phase.dps;
  }

  tick(dt) {
    this.time += dt;
    if (this.state === 'done') return;
    this.t -= dt;
    if (this.state === 'wait') {
      if (this.t <= 0) {
        this.state = 'shrink';
        this.from = { ...this.cur };
        this.t = this.phase.shrink;
        this.g.audio.play('zoneWarn', { freq: 440 });
        this.g.hud.message('Die Zone wird kleiner', 'Ab in den neuen Kreis (weiß auf dem Radar)', 2.4);
      }
      return;
    }
    const k = 1 - Math.max(0, this.t) / this.phase.shrink;
    const e = k * k * (3 - 2 * k);
    this.cur = {
      x: this.from.x + (this.next.x - this.from.x) * e,
      z: this.from.z + (this.next.z - this.from.z) * e,
      r: this.from.r + (this.next.r - this.from.r) * e,
    };
    if (this.t > 0) return;
    this.cur = { ...this.next };
    this.i++;
    if (this.i >= ROYALE.phases.length) {
      this.state = 'done';
      this.i = ROYALE.phases.length - 1;
      return;
    }
    this.state = 'wait';
    this.t = this.phase.wait;
    this.next = this._pick(this.cur, this.phase.r);
  }

  /** der sichere Kreis: der nächste, solange einer kommt */
  get safe() {
    return this.state === 'done' ? this.cur : this.next;
  }

  outside(p, pad = 0) {
    return Math.hypot(p.x - this.cur.x, p.z - this.cur.z) > this.cur.r + pad;
  }

  /** Wand in der Welt nachziehen (pro Simulationsschritt) */
  show() {
    if (!this.mesh) {
      const geo = new THREE.CylinderGeometry(1, 1, 1, 160, 1, true).translate(0, 0.5, 0);
      this.mat = new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, around: { value: 40 }, color: { value: new THREE.Color(0.35, 0.62, 1.6) } },
        vertexShader: WALL_VS,
        fragmentShader: WALL_FS,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      this.mesh = new THREE.Mesh(geo, this.mat);
      this.mesh.name = 'Zone';
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 3;
      this.g.scene.add(this.mesh);
    }
    const r = Math.max(0.01, this.cur.r);
    this.mesh.visible = this.cur.r > 0.3;
    this.mesh.position.set(this.cur.x, -4, this.cur.z);
    this.mesh.scale.set(r, WALL_H, r);
    this.mat.uniforms.time.value = this.time;
    // Streifen etwa alle 5 m, egal wie groß der Kreis ist
    this.mat.uniforms.around.value = Math.max(4, Math.round((Math.PI * 2 * r) / 5));
  }

  dispose() {
    if (!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.mesh = null;
  }
}

export class RoyaleMatch extends TeamMatch {
  constructor(game, net, opts) {
    super(game, net, opts);
    this.royale = true;
    this.zone = new Zone(game);
    this.spots = new Map();
    this.outOrder = [];
    this.place = 0;
    this.winner = null;
    this.outT = 0;
    this.liveT = 0;
    this.burnT = 0;
    this.zoneOut = false;
    // Zweite Chance: schon verbraucht, Sekunden bis zum erneuten Absprung
    this.againUsed = false;
    this.againT = 0;
  }

  // jeder gegen jeden (Startpunkte und Zone für die KI, siehe squad.js und bot.js)
  _squadOpts() {
    return {
      ffa: true,
      spawn: (bot) => this._spotOf(bot.key),
      royale: { zone: () => this.zoneInfo, crates: this.g.loot, supply: this.g.supply },
    };
  }

  // ---------- wer ist wer: jeder ist sein eigenes Team ----------
  get myTeam() {
    return this.me;
  }

  teamOf(k) {
    return k;
  }

  name(k) {
    if (k === 'zone') return 'Zone';
    return super.name(k);
  }

  get roundLabel() {
    return `Battle Royale · ${this.roster.size} Spieler`;
  }

  get roundTime() {
    return 3600;
  }

  get canBuy() {
    return false;
  }

  /** noch im Spiel (ohne die, die schon raus sind) */
  aliveKeys() {
    return [...this.roster.keys()].filter((k) => (this.lives[k] ?? 0) > 0);
  }

  /** was die KI über die Zone weiß: jetziger Kreis, sicherer Kreis, Sekunden bis er schrumpft */
  get zoneInfo() {
    const z = this.zone;
    const s = z.safe;
    // first: erste Wartezeit (alle plündern noch, die KI kämpft nur ganz nah)
    return { x: z.cur.x, z: z.cur.z, r: z.cur.r, sx: s.x, sz: s.z, sr: s.r, t: z.state === 'wait' ? z.t : 0, first: z.i === 0 && z.state === 'wait' };
  }

  /** Anzeige oben: was die Zone gerade tut und wie lange noch */
  get zoneText() {
    if (this.phase === 'freeze') return 'Gleich geht’s los';
    const z = this.zone;
    if (z.state === 'wait') return 'Zone schließt in';
    if (z.state === 'shrink') return 'Zone wird kleiner';
    return 'Letzte Zone';
  }

  get zoneTime() {
    if (this.phase === 'freeze') return this.timer;
    return this.zone.state === 'done' ? 0 : Math.max(0, this.zone.t);
  }

  /**
   * Wegmarke zum sicheren Kreis (hud.js), wenn man außerhalb steht und es eilt: Die Zone schrumpft bald oder
   * schon, oder man steht schon jetzt draußen
   */
  get waypoint() {
    const p = this.g.player;
    const z = this.zone;
    if (this.phase !== 'live' || !p.alive) return null;
    if (z.state === 'wait' && z.t > 25 && !z.outside(p.feet)) return this._supplyMark();
    const s = z.safe;
    if (Math.hypot(p.feet.x - s.x, p.feet.z - s.z) < s.r - 1) return this._supplyMark();
    _w.set(s.x, p.feet.y, s.z);
    return { pos: _w, label: 'Sichere Zone' };
  }

  /** eilt es nicht, zeigt die Wegmarke zum letzten Versorgungsabwurf, den noch niemand geöffnet hat */
  _supplyMark() {
    const d = this.g.supply.open.at(-1);
    if (!d || this.g.airborne) return null;
    _w.copy(d.pos);
    return { pos: _w, label: 'Versorgung' };
  }

  // ---------- Startpunkte: über die ganze Insel verteilt ----------
  _placeSpots(nav) {
    this.spots.clear();
    const keys = [...this.roster.keys()];
    const cand = [];
    for (let k = 0; k < 260 && nav; k++) {
      const p = nav.randomNear(0, 0, 92, 8);
      if (p && Math.hypot(p.x, p.z) < 96) cand.push(p);
    }
    if (!cand.length) cand.push({ x: 0, z: 0 });
    const chosen = [cand[Math.floor(Math.random() * cand.length)]];
    // jeweils der Platz, der von allen bisherigen am weitesten weg ist
    while (chosen.length < keys.length) {
      let best = null, bestD = -1;
      for (const c of cand) {
        let d = Infinity;
        for (const o of chosen) d = Math.min(d, Math.hypot(c.x - o.x, c.z - o.z));
        if (d > bestD) {
          bestD = d;
          best = c;
        }
      }
      chosen.push(best);
    }
    // wer wo landet, entscheidet der Zufall
    for (let i = chosen.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
    }
    keys.forEach((k, i) => {
      const c = chosen[i];
      this.spots.set(k, { pos: new THREE.Vector3(c.x, 0.05, c.z), yaw: this._openYaw(c) });
    });
  }

  /** Blick beim Start: dorthin, wo bis 40 m am meisten frei ist, bei Gleichstand eher zur Inselmitte */
  _openYaw(c) {
    const physics = this.g.physics;
    const mid = Math.atan2(c.x, c.z);
    _w.set(c.x, 1.5, c.z);
    let best = mid, bestScore = -Infinity;
    for (let i = 0; i < 12; i++) {
      const yaw = mid + (i / 12) * Math.PI * 2;
      _d.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      const hit = physics.raycast(_w, _d, 40);
      const off = Math.abs(Math.atan2(Math.sin(yaw - mid), Math.cos(yaw - mid)));
      const score = (hit ? hit.distance : 40) - off * 4;
      if (score > bestScore) {
        bestScore = score;
        best = yaw;
      }
    }
    return best;
  }

  _spotOf(k) {
    return this.spots.get(k) || { pos: new THREE.Vector3(0, 0.05, 0), yaw: 0 };
  }

  _spawnPoint() {
    return this._spotOf(this.me);
  }

  // ---------- Ablauf ----------
  start() {
    this.reset();
    const g = this.g;
    // fünf freie Plätze statt fester Fächer (inventory.js), Beute liegt am Boden (drops.js)
    g.weapons.inv.setRoyale(true);
    g.weapons.inv.reset();
    g.drops.clear();
    // keine Munitionskisten (Finn 14.12.2026: „Die Munitionskisten können beim Battle Royale entfernt werden“):
    // Munition gibt es hier aus den Beutekisten und von Besiegten. dispose() stellt sie für andere Modi wieder auf
    g.ammo.clear();
    g.player.armor = 0;
    g.player.helmet = false;
    this.round = 0;
    this.lives = this._freshLives();
    this.outOrder = [];
    this.place = 0;
    this.winner = null;
    this.outT = 0;
    this.liveT = 0;
    this.againUsed = false;
    this.againT = 0;
    this.stats.crates = 0;
    const nav = g.navs?.[MAP.id] || null;
    this._placeSpots(nav);
    this.zone.reset(nav);
    this.zone.show();
    g.supply.clear();
    g.covers.clear();
    g.loot.build(nav);
    document.body.classList.add('royale');
    this.timer = ROYALE.freeze;
    this._beginRound(1);
    this._hostPhase({ ph: 'freeze', r: 1, tm: ROYALE.freeze });
    // alle ins Flugzeug (game/drop.js): Die KI hat ihren Platz schon und plant den Absprung dorthin
    g.drop.begin(this);
  }

  _beginRound(r) {
    super._beginRound(r);
    this.g.hud.message('Battle Royale', `${this.roster.size} Spieler · Kisten öffnen mit ${this.g.hint('loot')} · bleib in der Zone`, 3.5);
  }

  _goLive() {
    const g = this.g;
    this.phase = 'live';
    this.buyTimer = 0;
    g.player.frozen = !g.player.alive;
    this.protectT = DUEL.spawnProtect;
    g.audio.play('roundStart');
    if (g.drop.state === 'plane') g.hud.message('Grünes Licht', `Abspringen mit ${g.hint('jump')} · ${this.roster.size - 1} Gegner auf der Insel`, 2.6);
    else g.hud.message('Los!', `${this.roster.size - 1} Gegner auf der Insel · Waffen findest du in den Kisten`, 2.2);
  }

  tick(dt) {
    super.tick(dt);
    if (this.phase !== 'live') {
      this.zoneOut = false;
      if (this.phase === 'end') this._party(dt);
      return;
    }
    this.liveT += dt;
    // die Zone wartet, bis alle aus dem Flugzeug unten sind (game/drop.js, höchstens eine Minute)
    if (!this.g.drop.holding) {
      const before = this.zone.i;
      this.zone.tick(dt);
      if (this.zone.i !== before && this.zone.i === ROYALE.again.phases && !this.againUsed) this.g.hud.message('Letztes Leben', 'Ab jetzt gibt es keine Zweite Chance mehr', 2.6);
    }
    this.g.supply.tick(dt, this.zone);
    this.zone.show();
    this.g.covers.tick();
    this._burn(dt);
    this._tickAgain(dt);
    if (this.outT > 0) {
      this.outT -= dt;
      if (this.outT <= 0) this._hostPhase({ ph: 'over', tm: 0 });
    }
  }

  /** außerhalb der Zone: einmal pro Sekunde Schaden (für einen selbst und die KI) */
  _burn(dt) {
    const g = this.g;
    const p = g.player;
    const z = this.zone;
    this.zoneOut = p.alive && !g.airborne && z.outside(p.feet);
    this.burnT -= dt;
    if (this.burnT > 0) return;
    this.burnT = 1;
    const dps = z.dps;
    if (this.zoneOut) {
      const dealt = p.applyDamage(dps, { legs: true });
      if (dealt > 0) {
        g.hud.hurt(dealt);
        g.audio.play('hurt');
        if (!p.alive) this.onLocalDeath({ by: 'zone', w: 'zone', head: false });
      }
    }
    for (const bot of this.squad?.bots.values() || []) {
      const b = bot.body;
      if (!b.alive || bot.phase !== 'live' || bot.drop || !z.outside(b.feet)) continue;
      b.applyDamage(dps, { legs: true });
      if (!b.alive) bot._die('zone', 'zone', false);
    }
  }

  _hostTimeUp() {}

  _maxWins() {
    return 1;
  }

  _hostDeath(victim) {
    if (this.phase === 'live' && (this.lives[victim] ?? 0) > 0 && !this.outOrder.includes(victim)) this.outOrder.push(victim);
    super._hostDeath(victim);
  }

  /** vorbei, wenn höchstens einer übrig ist */
  _hostCheck(lv) {
    const alive = [...this.roster.keys()].filter((k) => (lv[k] ?? 0) > 0);
    if (alive.length <= 1) {
      this._hostEndRound(alive[0] ?? 'draw', 'elim', lv);
      return;
    }
    this._hostPhase({ lv });
  }

  _hostEndRound(win, why, lv = this.lives, by = undefined, tm = DUEL.roundEndTime) {
    // der Sieg bekommt etwas mehr Zeit (Zeitlupe, Feuerwerk)
    const patch = { ph: 'end', tm: Math.max(win === this.me ? 5.5 : 4, tm), w: [win === this.me ? 1 : 0, win === this.me ? 0 : 1], lv: { ...lv }, win, why };
    if (by) patch.by = by;
    this._hostPhase(patch);
  }

  // Atombombe: alle außer dem Piloten sind raus
  _nukeLives(owner) {
    const lv = {};
    for (const k of this.roster.keys()) lv[k] = k === owner ? Math.max(1, this.lives[k] ?? 1) : 0;
    return lv;
  }

  _roundOver(msg) {
    const g = this.g;
    this.phase = 'end';
    this.zoneOut = false;
    g.banana.hide();
    const won = msg.win === this.me;
    const nuke = msg.why === 'nuke';
    this.winner = msg.win;
    // wer jetzt noch lebte, teilt sich Platz 2 (die Atombombe trifft alle zugleich)
    if (nuke && !won && g.player.alive) this.place = 2;
    if (nuke) this._nukeHit(msg);
    if (won) this.place = 1;
    else if (!this.place) this.place = 2;
    this.rounds.push({ won, draw: false, why: msg.why, kills: this.roundStats.kills, deaths: this.roundStats.deaths });
    // beim Sieg erst nach der Zeitlupe (die Anzeige läuft mit ihr langsamer)
    const wait = nuke ? 5.5 : won ? 0.4 : 0;
    g.hud.royaleEnd(won, won ? 'Sieg!' : `Platz ${this.place} von ${this.roster.size}`, won && !nuke ? 'Du bist der Letzte auf der Insel' : this._reason(msg), wait);
    g.audio.play(won ? 'roundWin' : 'roundLose', { delay: wait });
    g.player.frozen = true;
    this.respawnT = 0;
    // der letzte Treffer in Zeitlupe, dann Feuerwerk über der Insel
    if (won && !nuke) {
      g.slowT = SLOW_END;
      this.partyT = 0.5;
      this.partyN = 14;
    }
  }

  /** Feuerwerk nach dem Sieg: Raketen rund um einen herum, möglichst im Blickfeld */
  _party(dt) {
    if (!(this.partyN > 0)) return;
    this.partyT -= dt;
    if (this.partyT > 0) return;
    this.partyT = 0.16 + Math.random() * 0.28;
    this.partyN--;
    const p = this.g.player;
    const a = p.yaw + (Math.random() - 0.5) * 1.5;
    const r = 26 + Math.random() * 22;
    _w.set(p.feet.x - Math.sin(a) * r, p.feet.y + 12 + Math.random() * 13, p.feet.z - Math.cos(a) * r);
    this.g.effects.firework(_w);
    this.g.audio.play('firework', { position: _w });
  }

  _reason(msg) {
    if (msg.why === 'nuke') return msg.by === this.me ? 'Deine Atombombe hat alle ausgelöscht' : `Die Atombombe von ${this.name(msg.by)} hat alle ausgelöscht`;
    if (msg.win === this.me) return 'Alle anderen sind raus';
    if (msg.win === 'draw') return 'Niemand hat überlebt';
    return `${this.name(msg.win)} hat als Letzter überlebt`;
  }

  // ---------- Tod, Abschüsse ----------
  onLocalDeath({ by, w, head }) {
    const g = this.g;
    g.viewmodel.root.visible = false;
    g.buyMenu.hide();
    this.stats.deaths++;
    if (this.roundStats) this.roundStats.deaths++;
    this.respawnT = 0;
    if (this._canReturn) {
      this._secondChance({ by, w, head });
      return;
    }
    // Platz: alle, die jetzt noch leben, und man selbst
    this.place = 1 + this.aliveKeys().filter((k) => k !== this.me).length;
    this._queue({ t: 'dead', by, w, h: head ? 1 : 0 }, true);
    this._score(this.me, by);
    this._feed(by, this.me, w, head);
    const title = by === this.me ? 'Selbst erwischt' : by === 'zone' ? 'Die Zone hat dich erwischt' : `${this.name(by)} hat dich erwischt`;
    g.hud.message(title, `Platz ${this.place} von ${this.roster.size}`, 2.6);
    g.killcam.start(by === 'zone' ? null : by, w, true);
    // gleich vorbei, wenn nur noch einer übrig ist (sonst kurz zuschauen, dann die Auswertung)
    if (this.place > 2) this.outT = ROYALE.outTime;
    this._hostDeath(this.me);
  }

  // ---------- Zweite Chance (ROYALE.again) ----------
  /** gibt es für diesen Tod noch eine? */
  get _canReturn() {
    const A = ROYALE.again;
    return !this.againUsed && this.phase === 'live' && this.zone.i < A.phases
      && this.aliveKeys().filter((k) => k !== this.me && this.isAlive(k)).length >= A.left;
  }

  /** Anzeige oben (hud.js): solange man sie noch hat */
  get againReady() {
    return !this.againUsed && this.zone.i < ROYALE.again.phases;
  }

  /** Tod mit Zweiter Chance: Man bleibt im Spiel, die eigenen Sachen bleiben liegen, gleich geht es zurück */
  _secondChance({ by, w, head }) {
    const g = this.g;
    this.againUsed = true;
    this.againT = ROYALE.again.time;
    this._queue({ t: 'dead', by, w, h: head ? 1 : 0 }, true);
    this._score(this.me, by);
    this._feed(by, this.me, w, head);
    this._spillOwn();
    const who = by === this.me ? 'Selbst erwischt' : by === 'zone' ? 'Die Zone hat dich erwischt' : `${this.name(by)} hat dich erwischt`;
    g.hud.message('Zweite Chance', `${who} · Du springst gleich noch einmal ab`, 3.2);
    g.killcam.start(by === 'zone' ? null : by, w, true);
  }

  /** alles, was man dabeihatte, liegt dort, wo man lag (so weit es dort Boden gibt) */
  _spillOwn() {
    const g = this.g;
    const inv = g.weapons.inv;
    const f = g.player.feet;
    const list = [];
    for (const k of inv.keys) {
      const s = inv.slots[k];
      if (s && k !== 'knife' && s.id !== 'natter') list.push({ id: s.id, count: s.count ?? 1, mag: s.mag, reserve: s.reserve });
    }
    if (g.player.armor > 0) list.push({ id: g.player.helmet ? 'helmet' : 'vest' });
    if (list.length && !g.airborne) g.drops.spill(list, new THREE.Vector3(f.x, f.y + 0.8, f.z));
    inv.reset();
    g.player.armor = 0;
    g.player.helmet = false;
  }

  _tickAgain(dt) {
    if (this.againT <= 0) return;
    this.againT -= dt;
    const g = this.g;
    // der abgeschossene Hubschrauber fällt noch: erst danach
    if (this.againT > 0) return;
    if (g.heli.crashing) {
      this.againT = 0.2;
      return;
    }
    g.killcam.stop();
    const s = this.zone.safe;
    const a = Math.random() * Math.PI * 2;
    const r = Math.min(s.r * 0.7, 40) * Math.sqrt(Math.random());
    const p = g.player;
    _w.set(s.x + Math.cos(a) * r, 0, s.z + Math.sin(a) * r);
    p.spawn(_w, Math.atan2(_w.x - s.x, _w.z - s.z));
    p.health = 100;
    p.frozen = false;
    g.weapons.inv.reset();
    g.weapons.resetForRound();
    g.viewmodel.root.visible = true;
    this.protectT = DUEL.spawnProtect;
    g.drop.again(_w, p.yaw, ROYALE.again.alt);
    g.audio.play('roundStart');
    g.hud.message('Zweite Chance', `Such dir einen Landeplatz · Fallschirm mit ${g.hint('jump')}`, 3);
  }

  _feed(killer, victim, w, head) {
    this.g.medals.any();
    if (victim === this.me) this.g.medals.died(killer);
    const def = WEAPONS[w] || KILLERS[w];
    const knife = def?.slot === 'knife' ? (killer === this.me ? this.g.viewmodel.knifeSkin : 'butterfly') : null;
    const team = (k) => (k === this.me ? 'rot' : k === 'zone' ? null : 'blau');
    this.g.hud.killfeed({
      weapon: knife || w, label: knife ? KNIFE_SKINS[knife].name : def?.name ?? '?', head,
      killer: this.name(killer), victim: this.name(victim), mine: killer === this.me || victim === this.me,
      killerTeam: team(killer), victimTeam: team(victim),
    });
  }

  /** Tod eines anderen: Die KI lässt ihre Sachen fallen (drops.js), wie in Warzone */
  _onDead(victim, ev) {
    super._onDead(victim, ev);
    const bot = this.squad?.bots.get(victim);
    if (bot) this._spill(bot);
  }

  /** Waffen (die Pistole nur, wenn es nichts anderes gibt), die Weste, oft Verbandszeug oder eine Schutzplatte und
   * eine Munitionsdose vor die Füße */
  _spill(bot) {
    const b = bot.body;
    const list = [];
    for (const w of [bot.inv.primary, bot.inv.secondary]) {
      if (w && !(w.id === 'natter' && list.length)) list.push({ id: w.id, mag: w.mag, reserve: w.reserve });
    }
    if (bot.roundArmor?.armor > 0) list.push({ id: bot.roundArmor.helmet ? 'helmet' : 'vest' });
    // was sie aus Kisten hatte und nicht mehr gebraucht hat
    if (bot.heals > 0) list.push({ id: 'verband' });
    else if (Math.random() < 0.4) list.push({ id: Math.random() < 0.4 ? 'verband' : 'platte' });
    if (bot.covers > 0) list.push({ id: 'barriere' });
    list.push({ id: 'ammo' });
    this.g.drops.spill(list, new THREE.Vector3(b.feet.x, b.feet.y + 0.8, b.feet.z));
  }

  /** eigene Kiste geöffnet (loot.js) */
  onLoot(c) {
    this.stats.crates = (this.stats.crates || 0) + 1;
    count('br:kiste');
    if (!c?.supply) return;
    count('br:abwurf');
    this.g.audio.play('specialReady');
    this.g.hud.message('Versorgung gesichert', 'Nimm dir, was du brauchst', 1.8);
  }

  /** eine KI war schneller am Versorgungsabwurf */
  onSupplyLost(key) {
    if (this.g.player.alive) this.g.hud.message('Versorgung geplündert', `${this.name(key)} war schneller`, 1.8);
  }

  /**
   * Tabelle (Tab und Auswertung): wer noch lebt nach Abschüssen, dann die anderen nach ihrem Platz. Wer zuerst
   * raus war, ist Letzter; wen am Ende die Atombombe erwischt hat, teilt sich Platz 2.
   */
  boardRows() {
    const rows = super.boardRows();
    const n = this.roster.size;
    const out = this.outOrder;
    const end = this.winner && this.winner !== 'draw';
    for (const r of rows) {
      const i = out.indexOf(r.key);
      r.out = i >= 0 || (end && r.key !== this.winner);
      // wer noch im Spiel ist (man selbst ist schon raus), hat noch keinen Platz
      r.place = i >= 0 ? n - i : end ? (r.key === this.winner ? 1 : 2) : null;
    }
    return rows.sort((a, b) => (a.out !== b.out ? (a.out ? 1 : -1) : a.out ? a.place - b.place : b.kills - a.kills));
  }

  // ---------- Ende, Nochmal ----------
  requestAgain() {
    this.g.onRoyaleAgain?.();
  }

  get canRematch() {
    return true;
  }

  _save() {}

  _finish() {
    this.phase = 'over';
    const g = this.g;
    g.killcam.stop();
    g.player.frozen = true;
    this.zoneOut = false;
    const place = this.place || 1;
    const won = place === 1;
    if (won) count('wins', 1, this.coinRate());
    if (place <= 3) count('br:top');
    const s = this.stats;
    g.onMatchOver({
      duel: true, team: true, royale: true, won, place, players: this.roster.size,
      board: this.boardRows(), rounds: this.rounds,
      kills: s.kills, deaths: s.deaths, damage: s.damage,
      accuracy: s.shots ? s.hits / s.shots : 0, headshots: s.kills ? s.heads / s.kills : 0,
      crates: s.crates || 0, time: this.liveT, grenades: s.grenades, airstrikes: s.airstrikes,
    });
  }

  dispose() {
    super.dispose();
    this.zone?.dispose();
    this.g.supply.clear();
    this.g.covers.clear();
    this.g.loot.clear();
    this.g.drops.clear();
    this.g.ammo.build();
    this.g.weapons.inv.setRoyale(false);
    document.body.classList.remove('royale');
  }
}

