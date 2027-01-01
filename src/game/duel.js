import * as THREE from 'three';
import { ARMS, BANANA, BOMB, DUEL, ECONOMY, HELI, KILLERS, KNIFE_SKINS, NUKE, QUICK_CHAT, ROCKETS, SLOT_KEYS, TEAM_KNIFE, WEAPONS, WEAPON_IDS } from '../config.js';
import { BOMB_SITES, MAPS, SPAWNS } from '../world/map.js';
import { PROTOCOL } from '../net/net.js';
import { session } from '../net/session.js';
import { Match } from './match.js';
import { COIN_RATE, cleanLooks, coinsFor, count, isDone, taskFor } from './cosmetics.js';
import { bananaNav, findBananaSpot } from './banana.js';
import { FLAG } from './remote.js';
import { vestInfo } from '../player/player.js';
import { HELI_TRACER } from './heli.js';
import { cleanName } from '../names.js';
import { locale } from '../i18n.js';

const other = (role) => (role === 'host' ? 'guest' : 'host');
const pack = (v) => [Math.round(v.x * 100), Math.round(v.y * 100), Math.round(v.z * 100)];
const unpack = (a, out = new THREE.Vector3()) => out.set(a[0] / 100, a[1] / 100, a[2] / 100);

/**
 * Nächster Sendezeitpunkt: weiterzählen statt neu anfangen, damit der Abstand gleichmäßig bleibt
 * (bei 60 Bildern pro Sekunde und 30 Sendungen genau jedes zweite Bild; neu gesetzt kam mal nach
 * zwei, mal nach drei Bildern etwas). Liegt man mehr als einen Abstand zurück (Ruckler), neu anfangen.
 */
export function nextSend(t, every) {
  return t < -every ? every : t + every;
}

// Oberflächen als Zahl (0 = kein Einschlag, z. B. Treffer am Spieler)
const SURFACES = ['', 'stone', 'sand', 'metal', 'wood', 'bell'];

const _muzzle = new THREE.Vector3();
const _p = new THREE.Vector3();
const _rk = new THREE.Vector3();
const _n = new THREE.Vector3();

/** Bombenmodus: in ungeraden Runden greift der Host an, in geraden der Gast */
export const attackerOf = (round) => (round % 2 === 1 ? 'host' : 'guest');

/** Endpunkt eines Schusses fürs Netz: Punkt, bei einem Einschlag dazu Oberfläche und Normale */
export function shotEnd(point, surface, normal) {
  const e = pack(point);
  const s = SURFACES.indexOf(surface || '');
  if (s > 0) e.push(s, Math.round(normal.x * 100), Math.round(normal.y * 100), Math.round(normal.z * 100));
  return e;
}

// 1 gegen 1: gleiche Wirtschaft wie im Training, dazu Leben pro Runde und Rundensiege.
// Wer die Lobby erstellt hat (Host), bestimmt Rundenstart und Rundenende. Treffer meldet
// der Schütze, der Getroffene zieht sich die Lebenspunkte selbst ab.
// Zwei Modi: "kampf" (wer alle Leben des anderen nimmt, gewinnt die Runde) und "bombe"
// (einer greift an und legt die Bombe, der andere verteidigt; die Rollen wechseln jede Runde).
export class Duel extends Match {
  constructor(game, net, opts) {
    super(game);
    this.duel = true;
    this.net = net;
    this.me = opts.role;
    this.them = other(opts.role);
    this.isHost = opts.role === 'host';
    this.side = this.isHost ? 'west' : 'east';
    this.cfg = {
      lives: opts.lives, wins: opts.wins, mode: opts.mode === 'bombe' ? 'bombe' : 'kampf',
      map: MAPS[opts.map] ? opts.map : 'hof', arms: ARMS[opts.arms] ? opts.arms : 'alle',
    };
    this.bombMode = this.cfg.mode === 'bombe';
    this.names = { [this.me]: opts.myName, [this.them]: opts.theirName };
    this.queue = [];
    this.urgent = false;
    this.sendT = 0;
    this.sinceSend = 0;
    this.phT = 0;
    this.hitId = 0;
    this.hitPoints = new Map();
    this.onAgainChange = null;
    this.saveT = 0;
    // feste Kennungen aus der Lobby (Rolle -> Kennung) und die Skins des Gegners: braucht der Host,
    // um Zuschauern die Partie wie ein Team-Spiel zu schicken (Rot = Host, Blau = Gast)
    this.keys = opts.keys || null;
    this.theirLooks = opts.theirLooks || null;
    // Host: wer gerade zuschaut (Kennung im Netz -> { key, name }); wer aus der Lobby geflogen ist, darf das nicht
    this.spectators = new Map();
    this.banned = new Set(opts.banned || []);
    // Nachrichten vom Partner; ein "Hallo" von einer neuen Kennung ist ein Wiedereinstieg oder ein Zuschauer
    net.onMessage = (msg, from) => {
      if (from === net.partner) this._onMessage(msg);
      else if (this.spectators.has(from)) this._onWatcher(msg, from);
      else if (msg.t === 'hi') this._onRejoin(msg, from);
    };
  }

  reset() {
    super.reset();
    this.stats.deaths = 0;
    this.lives = { host: 0, guest: 0 };
    this.wins = { host: 0, guest: 0 };
    this.respawnT = 0;
    this.protectT = 0;
    this.lostT = 0;
    this.left = false;
    this.waiting = false;
    this.awayMsg = false;
    this.lastPhase = null;
    this.again = { host: false, guest: false };
    this.loadoutArmor = { armor: 0, helmet: false };
    this.stats.planted = 0;
    this.stats.defused = 0;
    // Bombe: null oder { pos, yaw, t (Sekunden bis zur Explosion), done, defused }
    this.bomb = null;
    this.plantT = 0;
    this.defuseT = 0;
    this.keyT = 0;
    this.remoteKeyT = 0;
    // goldene Banane dieser Runde: null oder { id, pos, by (wer sie hat, sonst null) }
    this.banana = null;
    this.bananaT = 0;
    this.bananaSent = false;
  }

  /** gegen einen Menschen übers Netz (sonst gegen die KI im eigenen Browser) */
  get online() {
    return !this.net.bot;
  }

  get roundTime() {
    if (this.bombMode) return BOMB.roundTimeBase + BOMB.roundTimePerLife * this.cfg.lives;
    return DUEL.roundTimeBase + DUEL.roundTimePerLife * this.cfg.lives;
  }

  // ---------- Bombenmodus: Rollen und Bombenplatz dieser Runde ----------
  get attacker() {
    return this.bombMode ? attackerOf(this.round) : null;
  }

  get defender() {
    return this.bombMode ? other(attackerOf(this.round)) : null;
  }

  get attacking() {
    return this.bombMode && this.attacker === this.me;
  }

  /** Seite des Bombenplatzes, um den es geht (der des Verteidigers) */
  get siteSide() {
    return this.defender === 'host' ? 'west' : 'east';
  }

  get site() {
    return BOMB_SITES[this.siteSide];
  }

  /** Legen oder Entschärfen läuft gerade (Spieler steht still, Waffe unten) */
  get busy() {
    return this.plantT > 0 || this.defuseT > 0;
  }

  inSite(pos) {
    const s = this.site;
    return Math.hypot(pos.x - s.x, pos.z - s.z) <= BOMB.siteRadius && Math.abs(pos.y - s.y) < 1.2;
  }

  nearBomb(pos) {
    const b = this.bomb;
    return !!b && Math.hypot(pos.x - b.pos.x, pos.z - b.pos.z) <= BOMB.defuseRange && Math.abs(pos.y - b.pos.y) < 1.4;
  }

  /** Was die Taste E gerade tun würde: 'plant', 'defuse' oder null (für Hinweis und Touch-Knopf) */
  get useAction() {
    const p = this.g.player;
    if (!this.bombMode || this.phase !== 'live' || this.waiting || !p.alive) return null;
    if (this.attacking && !this.bomb && p.onGround && this.inSite(p.feet)) return 'plant';
    if (!this.attacking && this.bomb && !this.bomb.done && this.nearBomb(p.feet)) return 'defuse';
    return null;
  }

  get fireBlocked() {
    return this.phase === 'freeze' || this.phase === 'over' || this.phase === 'idle' || this.waiting;
  }

  // Schaden gibt es nur in der laufenden Runde, nicht direkt nach dem Wiedereinstieg
  // und nicht, solange auf den Gegner gewartet wird; im Bomber und im Hubschrauber zählen nur Treffer auf das
  // Fluggerät
  get immune() {
    return this.phase !== 'live' || this.protectT > 0 || this.waiting || this.g.piloting;
  }

  get roundLabel() {
    return `Runde ${this.round}, Sieg bei ${this.cfg.wins}`;
  }

  /** Waffen-Modus dieser Partie (Alle, Nur Pistolen, Scharfschützen) */
  get arms() {
    return ARMS[this.cfg.arms] || ARMS.alle;
  }

  blockReason(id) {
    const allow = this.arms.allow;
    if (allow && !allow.includes(id)) return `Nicht bei „${this.arms.name}“`;
    return super.blockReason(id);
  }

  name(role) {
    return role === this.me ? 'Du' : this.names[role];
  }

  // ---------- Haken, die das Team-Spiel (teams.js) anders beantwortet ----------
  /** eigenes Team: im 1 gegen 1 die eigene Rolle */
  get myTeam() {
    return this.me;
  }

  /** Team eines Spielers (im 1 gegen 1 ist die Rolle das Team) */
  teamOf(k) {
    return k;
  }

  /** Figur eines anderen Spielers (im 1 gegen 1 nur der Gegner) */
  remoteOf(k) {
    return k === this.them ? this.g.remote : null;
  }

  /** eigener Startpunkt */
  _spawnPoint() {
    return SPAWNS[this.side];
  }

  /** Leben und Siege aus einer Rundenmeldung übernehmen */
  _readScores(msg) {
    this.lives.host = msg.lv[0];
    this.lives.guest = msg.lv[1];
    this.wins.host = msg.w[0];
    this.wins.guest = msg.w[1];
  }

  /** Leben zu Beginn einer neuen Runde (für die Rundenmeldung) */
  _freshLives() {
    return [this.cfg.lives, this.cfg.lives];
  }

  _maxWins() {
    return Math.max(this.wins.host, this.wins.guest);
  }

  /** eigener Zustand, kurz bevor er gesendet wird */
  _outgoing() {}

  start() {
    this.reset();
    const { player, weapons } = this.g;
    weapons.inv.reset();
    player.armor = 0;
    player.helmet = false;
    this.round = 0;
    // beide beginnen sofort, der Host bestätigt die Runde gleich danach
    this.lives = { host: this.cfg.lives, guest: this.cfg.lives };
    this.timer = DUEL.firstFreezeTime;
    this._beginRound(1);
    if (this.isHost) this._hostPhase({ ph: 'freeze', r: 1, tm: DUEL.firstFreezeTime });
  }

  // ---------- Rundenablauf (Host entscheidet, beide spielen ihn gleich ab) ----------
  _phaseMsg(patch) {
    const msg = {
      t: 'ph', ph: this.phase, r: this.round, tm: Math.round(this.timer * 100) / 100,
      lv: [this.lives.host, this.lives.guest], w: [this.wins.host, this.wins.guest],
    };
    // gelegte Bombe: Ort, Restzeit und Drehung
    const b = this.bomb;
    if (b && !b.done) msg.bm = [...pack(b.pos), Math.round(b.t * 100) / 100, Math.round(b.yaw * 100)];
    this._bananaField(msg);
    return Object.assign(msg, patch);
  }

  _hostPhase(patch) {
    const msg = this._phaseMsg(patch);
    this._applyPhase(msg);
    this.net.send(msg);
    if (this.spectators.size && !this.teamMode) this._toWatchers(this.me, msg);
    this.phT = 1;
  }

  /** aktueller Stand der Partie als Rundenmeldung (auch für den Wiedereinstieg) */
  _currentPhase() {
    return this._phaseMsg({ win: this.lastPhase?.win, why: this.lastPhase?.why, by: this.lastPhase?.by });
  }

  _applyPhase(msg) {
    const newRound = msg.r !== this.round;
    const changed = newRound || msg.ph !== this.phase;
    this.lastPhase = msg;
    this.saveT = 0;
    this._readScores(msg);
    const lat = this.isHost ? 0 : Math.min(0.3, this.net.ping / 2000);
    this.timer = Math.max(0, msg.tm - lat);
    if (!changed || this.phase === 'over') {
      if (!newRound && msg.ph === 'live') {
        this._syncBomb(msg.bm, lat);
        this._syncBanana(msg.bn);
      }
      return;
    }
    if (newRound) this._beginRound(msg.r);
    if (msg.ph === 'live') {
      this._goLive();
      this._syncBomb(msg.bm, lat);
      this._syncBanana(msg.bn);
    } else if (msg.ph === 'end') this._roundOver(msg);
    else if (msg.ph === 'over') this._finish();
  }

  /** Bombe aus der Rundenmeldung des Hosts übernehmen (neu gelegt oder Restzeit angleichen) */
  _syncBomb(bm, lat = 0) {
    if (!bm || !this.bombMode) return;
    const t = Math.max(0, bm[3] - lat);
    if (!this.bomb) this._setBomb(unpack(bm), t, bm[4] / 100);
    else if (!this.bomb.done) this.bomb.t = t;
  }

  _beginRound(r) {
    const g = this.g;
    this.round = r;
    this.phase = 'freeze';
    this.purchases = [];
    this.roundStats = { kills: 0, heads: 0, shots: 0, hits: 0, deaths: 0, reward: 0 };
    g.medals.round();
    g.killcam.stop();
    g.grenades.clear();
    g.drones.clear();
    g.flight.clear();
    g.heli.clear();
    g.nuke.clear();
    const sp = this._spawnPoint();
    g.player.spawn(sp.pos, sp.yaw);
    g.player.health = 100;
    g.player.frozen = true;
    g.viewmodel.root.visible = true;
    // Scharfschützen: das Adler gibt es jede Runde geschenkt (wer es noch hat, behält es)
    const free = this.arms.free;
    if (free && !g.weapons.inv.has(free)) {
      g.weapons.inv.give(free);
      g.weapons.inv.current = g.weapons.inv.slotFor(free);
    }
    g.weapons.inv.refillAmmo();
    g.weapons.resetForRound();
    g.airstrikes.clear();
    this.respawnT = 0;
    this.protectT = 0;
    this.loadoutArmor = { armor: g.player.armor, helmet: g.player.helmet };
    this.bomb = null;
    this.plantT = this.defuseT = 0;
    g.bombSites.remove();
    g.bombSites.show(this.bombMode ? this.siteSide : null);
    this.banana = null;
    this.bananaSent = false;
    this.bananaT = BANANA.every;
    g.banana.hide();
    // der Host braucht das Wegenetz, um eine Stelle für die Banane zu finden: jetzt bauen (in der
    // Kaufzeit fällt das nicht auf), nicht erst, wenn sie mitten in der Runde auftaucht
    if (this.isHost) bananaNav(g);
    if (this.bombMode) {
      g.hud.message(
        this.attacking ? `Runde ${r}: Du greifst an` : `Runde ${r}: Du verteidigst`,
        `${this.attacking ? 'Leg die Bombe auf dem Platz des Gegners' : 'Halte deinen Bombenplatz'} · Kaufzeit: ${g.hint('buy')}`,
        3.5,
      );
    } else {
      g.hud.message(`Runde ${r}`, `Kaufzeit – ${g.hint('buy')}`, 3);
    }
    g.hud.onWeaponChange();
    g.hud.onMoney(0);
    this.lastBeep = Math.ceil(this.timer);
    this.searchT = 0;
  }

  _goLive() {
    const g = this.g;
    this.phase = 'live';
    this.buyTimer = DUEL.buyWindow;
    g.player.frozen = false;
    // Spawn-Schutz auch beim Rundenstart: sonst trifft man sich sofort durch den Tunnel in der Mitte
    this.protectT = DUEL.spawnProtect;
    g.audio.play('roundStart');
    const lives = this.cfg.lives > 1 ? ` · ${this.cfg.lives} Leben` : '';
    if (this.bombMode) {
      g.hud.message('Los!', this.attacking
        ? `Leg die Bombe auf dem roten Platz (${g.hint('use')})${lives}`
        : `${this.names[this.them]} greift an · verteidige deinen Platz${lives}`, 2.2);
    } else {
      g.hud.message('Los!', `${this.names[this.them]} kommt von der anderen Seite${lives}`, 1.8);
    }
  }

  // ---------- Bombe legen, entschärfen, explodieren ----------
  _setBomb(pos, t, yaw = 0) {
    const g = this.g;
    this.bomb = { pos: pos.clone(), yaw, t, done: false, defused: false };
    g.bombSites.place(this.bomb.pos, yaw);
    g.audio.play('bombPlanted');
    const mine = this.attacking;
    g.hud.message(mine ? 'Bombe gelegt!' : 'Die Bombe wurde gelegt!',
      mine ? `Verteidige sie ${BOMB.timer} Sekunden lang` : `Entschärfe sie: hingehen und ${g.hint('use')} (${BOMB.defuseTime} s)`, 2.5);
  }

  /** pro Simulationsschritt: Restzeit der Bombe, eigenes Legen und Entschärfen */
  _tickBomb(dt) {
    const g = this.g;
    const b = this.bomb;
    if (b && !b.done) {
      b.t = Math.max(0, b.t - dt);
      if (this.isHost && b.t <= 0 && this.phase === 'live') {
        b.done = true;
        this._hostEndRound(this.attacker, 'bomb');
        return;
      }
    }
    if (b) g.bombSites.update(dt, b.t, g.audio, b.defused);
    const action = g.input.isDown('use') ? this.useAction : null;
    // Legen: stillstehen und die Taste halten, zwischendurch Tastentöne
    if (action === 'plant') {
      this.plantT += dt;
      this._keySound(dt, 'plantKey', 0.32);
      if (this.plantT >= BOMB.plantTime) this._plant();
    } else {
      this.plantT = 0;
    }
    if (action === 'defuse') {
      this.defuseT += dt;
      this._keySound(dt, 'defuseTick', 0.45);
      if (this.defuseT >= BOMB.defuseTime) this._defuse();
    } else {
      this.defuseT = 0;
    }
  }

  _keySound(dt, name, every) {
    this.keyT -= dt;
    if (this.keyT > 0) return;
    this.keyT = every;
    this.g.audio.play(name, { position: this.g.player.feet });
  }

  _plant() {
    const p = this.g.player;
    this.plantT = 0;
    this.stats.planted++;
    count('plant');
    this.addMoney(BOMB.plantReward);
    const pos = p.feet.clone();
    if (this.isHost) {
      this._hostPlant(pos, p.yaw);
    } else {
      // sofort zeigen, der Host bestätigt mit seiner nächsten Rundenmeldung
      this._setBomb(pos, BOMB.timer, p.yaw);
      this._queue({ t: 'plant', p: pack(pos), y: Math.round(p.yaw * 100) }, true);
    }
  }

  _hostPlant(pos, yaw) {
    if (this.phase !== 'live' || this.bomb) return;
    this._setBomb(pos, BOMB.timer, yaw);
    this._hostPhase({});
  }

  _defuse() {
    this.defuseT = 0;
    if (this.isHost) this._hostDefuse(this.me);
    else this._queue({ t: 'defused' }, true);
  }

  _hostDefuse(by) {
    const b = this.bomb;
    if (this.phase !== 'live' || !b || b.done || b.t <= 0) return;
    b.done = true;
    this._hostEndRound(by, 'defuse');
  }

  // Explosion am Rundenende: große Wolke, wer zu nah steht, stirbt (und verliert damit seine Waffen)
  _explodeBomb() {
    const g = this.g;
    const b = this.bomb;
    if (!b) return;
    b.done = true;
    g.bombSites.remove();
    const pos = b.pos;
    g.effects.explosion(_p.copy(pos).setY(pos.y + 0.4), pos.y, 3);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + Math.random();
      g.effects.explosion(_p.set(pos.x + Math.cos(a) * 2.5, pos.y + 1 + Math.random() * 2, pos.z + Math.sin(a) * 2.5), null, 1.6);
    }
    g.audio.play('bombExplode', { position: pos });
    // KI-Gegner (läuft im selben Browser): Schaden ohne Deckung, wie beim Menschen
    g.blast(pos, BOMB.blastRadius, BOMB.blastDamage, 0.85, 2, this.attacker, 'bombe', false);
    const p = g.player;
    _p.copy(p.feet).y += 1;
    const d = _p.distanceTo(pos);
    g.shake(Math.min(1.4, Math.max(0, 1.4 - d / 30)));
    if (!p.alive || d >= BOMB.blastRadius) return;
    const dealt = p.applyDamage(BOMB.blastDamage * Math.pow(1 - d / BOMB.blastRadius, 2), { armorPen: 0.85 });
    if (dealt > 0) {
      g.hud.hurt(dealt);
      g.hud.hitFrom(pos);
    }
    if (!p.alive) {
      g.viewmodel.root.visible = false;
      this.stats.deaths++;
      this._queue({ t: 'dead', by: this.attacker, w: 'bombe', h: 0 }, true);
      this._feed(this.attacker, this.me, 'bombe', false);
    }
  }

  // ---------- Atombombe (Abschussserie) ----------
  /** Einschlag: der Host beendet die Runde, das Team des Piloten gewinnt */
  onNukeImpact(owner) {
    if (this.isHost && this.phase === 'live') this._hostEndRound(this.teamOf(owner), 'nuke', this._nukeLives(owner), owner, NUKE.endTime);
  }

  /** Leben nach der Atombombe: die Gegner des Piloten haben keine mehr */
  _nukeLives(owner) {
    return { ...this.lives, [other(owner)]: 0 };
  }

  // Runde durch eine Atombombe vorbei: wer zum anderen Team gehört, ist ausgeschaltet
  _nukeHit(msg) {
    const g = this.g;
    g.nuke.hitNow();
    const p = g.player;
    if (msg.win !== this.myTeam && p.alive && !this.spectator) {
      g.flight.abort();
      g.heli.destroy();
      p.alive = false;
      p.health = 0;
      g.viewmodel.root.visible = false;
      this.stats.deaths++;
      if (this.roundStats) this.roundStats.deaths++;
      this._queue({ t: 'dead', by: msg.by, w: 'atombombe', h: 0 }, true);
      this._feed(msg.by, this.me, 'atombombe', false);
      this._nukeScore(msg.by);
    }
    if (msg.by === this.me) count('nuke', 1, this.coinRate());
  }

  /** Team-Spiel: Tabelle */
  _nukeScore() {}

  // ---------- Goldene Banane (Host würfelt und entscheidet, wer sie bekommt) ----------
  /** Banane in die Rundenmeldung: Ort, Kennung und (falls schon eingesammelt) wer sie hat */
  _bananaField(msg) {
    const bn = this.banana;
    if (!bn) return;
    msg.bn = [...pack(bn.pos), bn.id];
    if (bn.by != null) msg.bn.push(bn.by);
  }

  /** pro Schritt in der Runde: Host würfelt, jeder prüft, ob er sie berührt */
  _tickBanana(dt) {
    const g = this.g;
    if (this.isHost && !this.banana) {
      this.bananaT -= dt;
      if (this.bananaT <= 0) {
        this.bananaT = BANANA.every;
        if (this.timer > BANANA.minLeft && Math.random() < BANANA.chance) this.spawnBanana();
      }
    }
    const bn = this.banana;
    if (!bn || bn.by != null || this.bananaSent || this.spectator) return;
    if (!g.player.alive || !g.banana.touches(g.player.feet)) return;
    if (this.isHost) {
      this._hostBanana(bn.id, this.me);
    } else {
      // sofort wegnehmen, der Host bestätigt (oder meldet, dass jemand schneller war)
      this.bananaSent = true;
      g.banana.hide();
      g.audio.play('banana');
      this._queue({ t: 'ban', id: bn.id }, true);
    }
  }

  /** Host: Banane jetzt auftauchen lassen (auch zum Ausprobieren von Hand) */
  spawnBanana() {
    if (!this.isHost || this.phase !== 'live' || this.banana) return false;
    const pos = findBananaSpot(this.g);
    if (!pos) return false;
    this._hostPhase({ bn: [...pack(pos), 1 + Math.floor(Math.random() * 1e9)] });
    return true;
  }

  _hostBanana(id, who) {
    const bn = this.banana;
    if (this.phase !== 'live' || !bn || bn.id !== id || bn.by != null) return;
    this._hostPhase({ bn: [...pack(bn.pos), bn.id, who] });
  }

  /** Banane aus der Rundenmeldung übernehmen: neu aufgetaucht oder gerade eingesammelt */
  _syncBanana(bn) {
    if (!Array.isArray(bn)) return;
    const g = this.g;
    const id = bn[3];
    const by = bn[4] ?? null;
    if (!this.banana || this.banana.id !== id) {
      this.banana = { id, pos: unpack(bn), by };
      this.bananaSent = false;
      // erst jetzt dazugekommen und schon weg: nichts mehr zeigen
      if (by != null) return;
      g.banana.show(this.banana.pos);
      g.audio.play('bananaSpawn');
      g.hud.message('Eine goldene Banane ist aufgetaucht!', 'Wer sie zuerst berührt, bekommt den goldenen Spieler-Skin', 3.5);
      g.hud.notice('Eine goldene Banane ist aufgetaucht!');
      return;
    }
    if (by == null || this.banana.by != null) return;
    this.banana.by = by;
    this._bananaTaken(by);
  }

  _bananaTaken(by) {
    const g = this.g;
    const mine = by === this.me;
    if (g.banana.shown || mine) g.effects.goldBurst(_p.copy(this.banana.pos).setY(this.banana.pos.y + 0.95));
    g.banana.hide();
    if (mine) {
      const had = isDone(taskFor('spieler', 'gold'));
      count('banane');
      if (!this.bananaSent) g.audio.play('banana');
      g.hud.message('Goldene Banane!', had ? 'Den goldenen Spieler-Skin hast du schon' : 'Goldener Spieler-Skin freigeschaltet', 3.5);
      g.hud.notice('Du hast die goldene Banane!');
      g.hud.notice(`+${coinsFor('banane').toLocaleString(locale())} Marken`);
    } else {
      const who = this.name(by);
      g.hud.message(`${who} hat die goldene Banane!`, 'Sie taucht nur ganz selten auf', 2.5);
      g.hud.notice(`${who} hat die goldene Banane!`);
    }
  }

  /** eigener Angriff (Schuss, Messer, Wurf) beendet den Spawn-Schutz sofort */
  onAttack() {
    this.protectT = 0;
  }

  _roundOver(msg) {
    const g = this.g;
    this.phase = 'end';
    this.plantT = this.defuseT = 0;
    // eine nicht eingesammelte Banane verschwindet mit dem Rundenende
    g.banana.hide();
    const draw = msg.win === 'draw';
    const won = msg.win === this.myTeam;
    const nuke = msg.why === 'nuke';
    if (msg.why === 'bomb') this._explodeBomb();
    else if (nuke) this._nukeHit(msg);
    else if (msg.why === 'defuse' && this.bomb) {
      this.bomb.done = true;
      this.bomb.defused = true;
      g.audio.play('bombDefused', { position: this.bomb.pos });
      // im Team-Spiel bekommt nur, wer entschärft hat, Geld und Aufgabe
      if (won && (msg.by === undefined || msg.by === this.me)) {
        this.stats.defused++;
        this.addMoney(BOMB.defuseReward);
        count('defuse');
      }
    }
    let bonus;
    if (won) {
      bonus = ECONOMY.roundWin;
      this.lossStreak = 0;
    } else {
      bonus = Math.min(ECONOMY.lossMax, ECONOMY.lossBase + ECONOMY.lossStep * this.lossStreak);
      if (!draw) this.lossStreak++;
    }
    this.addMoney(bonus);
    this.rounds.push({ won, draw, why: msg.why, kills: this.roundStats.kills, deaths: this.roundStats.deaths });
    const last = Math.max(msg.w[0], msg.w[1]) >= this.cfg.wins;
    // nach einer Atombombe erst die Explosion zeigen
    const wait = nuke ? 5.5 : 0;
    g.hud.roundEnd(won, this._reason(msg), bonus, last, draw, wait);
    g.audio.play(won ? 'roundWin' : 'roundLose', { delay: wait });
    g.player.frozen = true;
    this.respawnT = 0;
    if (!g.player.alive) {
      // wie in CS: wer tot ist, verliert seine Ausrüstung
      g.weapons.inv.reset();
      g.player.armor = 0;
      g.player.helmet = false;
    }
  }

  _reason(msg) {
    const them = this.names[this.them];
    const won = msg.win === this.me;
    switch (msg.why) {
      case 'elim': return won ? `${them} hat keine Leben mehr` : 'Du hast keine Leben mehr';
      case 'time-lives': return `Zeit abgelaufen · ${won ? 'du hast' : `${them} hat`} mehr Leben übrig`;
      case 'time-hp': return `Zeit abgelaufen · ${won ? 'du hast' : `${them} hat`} mehr Lebenspunkte`;
      case 'bomb': return won ? 'Deine Bombe ist explodiert' : 'Die Bombe ist explodiert';
      case 'defuse': return won ? 'Du hast die Bombe entschärft' : `${them} hat die Bombe entschärft`;
      case 'time-bomb': return won ? `Zeit abgelaufen · ${them} hat die Bombe nicht gelegt` : 'Zeit abgelaufen · keine Bombe gelegt';
      case 'nuke': return won ? 'Deine Atombombe hat alles ausgelöscht' : `Die Atombombe von ${them} hat alles ausgelöscht`;
      default: return 'Zeit abgelaufen · Gleichstand';
    }
  }

  /** Kaufzeit abkürzen: nur gegen die KI, im Netz müssten alle fertig sein */
  get canReady() {
    return this.phase === 'freeze' && !this.online && !this.royale && this.timer > DUEL.readyTime;
  }

  ready() {
    if (!this.canReady) return;
    this.timer = DUEL.readyTime;
    this.g.hud.message('Gleich geht’s los', '', 1.2);
  }

  /**
   * Gegen die KI im Kampf: Wer den Gegner lange nicht findet (im Hafen suchte man oft 15 bis 50 Sekunden), bekommt eine
   * grobe Ortung: ein Kreis auf dem Radar und die Richtung am Fadenkreuz. Wer ihn sieht, braucht sie nicht: Die Wartezeit läuft
   * dann zügig zurück (ein kurzes Aufblitzen setzt sie nicht gleich auf null). Nach einem Abschuss zählt sie schon weiter,
   * während der Gegner auf den Wiedereinstieg wartet.
   */
  _tickLocate(dt) {
    const g = this.g;
    if (this.online || this.royale || this.bombMode) return;
    const radar = g.hud.radar;
    const L = DUEL.locate;
    const f = g.foes.find((x) => x.alive && !x.hidden && !x.pilot);
    this.searchT ||= 0;
    if (!g.player.alive || g.airborne || g.settings.radar === false) this.searchT = 0;
    else if (f && radar.seesNow()) this.searchT = Math.max(0, this.searchT - 3 * dt);
    else if (!f) this.searchT = Math.min(L.after - 2.5, this.searchT + dt);
    else this.searchT += dt;
    if (!f || this.searchT === 0 || radar.seesNow()) radar.located = null;
    if (this.searchT === 0) this.located = false;
    if (!f || this.searchT < L.after) return;
    this.searchT = L.after - L.every;
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * L.off;
    const x = f.root.position.x + Math.cos(a) * r, z = f.root.position.z + Math.sin(a) * r;
    radar.locate(x, z, L.radius, L.every);
    g.hud.located({ x, z }, !this.located);
    this.located = true;
  }

  tick(dt) {
    const g = this.g;
    this._tickConnection(dt);
    // eigenen Stand regelmäßig im Tab merken (für den Wiedereinstieg nach dem Neuladen)
    this.saveT -= dt;
    if (this.saveT <= 0) {
      this._save();
      this.saveT = 0.5;
    }
    // ist der Gegner weg, steht die Partie still (auch die Zeit)
    if (this.phase === 'over' || this.phase === 'idle' || this.waiting) return;
    this.protectT = Math.max(0, this.protectT - dt);
    if (this.isHost) {
      this.phT -= dt;
      if (this.phT <= 0 && this.lastPhase) {
        // regelmäßig wiederholen, falls eine Nachricht verloren ging (mit Sieger der Runde)
        const ph = this._currentPhase();
        this.net.send(ph);
        if (this.spectators.size && !this.teamMode) this._toWatchers(this.me, ph);
        this._tickWatchers();
        this.phT = 1;
      }
    }
    if (this.phase === 'freeze') {
      this.timer = Math.max(0, this.timer - dt);
      g.player.frozen = true;
      const s = Math.ceil(this.timer);
      if (s !== this.lastBeep && s <= 3 && s > 0) g.audio.play('beep', { freq: 660 });
      this.lastBeep = s;
      if (this.isHost && this.timer <= 0) this._hostPhase({ ph: 'live', tm: this.roundTime });
    } else if (this.phase === 'live') {
      this.timer = Math.max(0, this.timer - dt);
      this.buyTimer -= dt;
      this._tickRespawn(dt);
      this._tickLocate(dt);
      if (this.bombMode) this._tickBomb(dt);
      this._tickBanana(dt);
      // liegt die Bombe, zählt nur noch ihre Zeit
      // (und fällt gerade eine Atombombe, entscheidet sie)
      if (this.isHost && this.phase === 'live' && !this.bomb && this.timer <= 0 && !g.nuke.falling) this._hostTimeUp();
    } else if (this.phase === 'end') {
      if (this.bomb) this.g.bombSites.update(dt, this.bomb.t, this.g.audio, this.bomb.defused);
      this.timer = Math.max(0, this.timer - dt);
      if (this.isHost && this.timer <= 0) {
        if (this._maxWins() >= this.cfg.wins) this._hostPhase({ ph: 'over', tm: 0 });
        else this._hostPhase({ ph: 'freeze', r: this.round + 1, tm: DUEL.freezeTime, lv: this._freshLives() });
      }
    }
  }

  _hostTimeUp() {
    const g = this.g;
    const lv = this.lives;
    // Bombenmodus: Zeit um und keine Bombe gelegt, dann gewinnt, wer verteidigt
    if (this.bombMode) {
      this._hostEndRound(this.defender, 'time-bomb');
      return;
    }
    const hp = {
      [this.me]: g.player.alive ? g.player.health : 0,
      [this.them]: g.remote.alive ? g.remote.hp : 0,
    };
    let win = 'draw', why = 'time-draw';
    if (lv.host !== lv.guest) {
      win = lv.host > lv.guest ? 'host' : 'guest';
      why = 'time-lives';
    } else if (hp.host !== hp.guest) {
      win = hp.host > hp.guest ? 'host' : 'guest';
      why = 'time-hp';
    }
    this._hostEndRound(win, why);
  }

  _hostEndRound(win, why, lv = this.lives, by = undefined, tm = DUEL.roundEndTime) {
    const w = { ...this.wins };
    if (win !== 'draw') w[win]++;
    const patch = { ph: 'end', tm, w: [w.host, w.guest], lv: [lv.host, lv.guest], win, why };
    if (by !== undefined) patch.by = by;
    this._hostPhase(patch);
  }

  _hostDeath(victim) {
    if (this.phase !== 'live') return;
    const lv = { ...this.lives };
    lv[victim] = Math.max(0, lv[victim] - 1);
    // liegt die Bombe schon, tickt sie weiter, auch wenn der Angreifer keine Leben mehr hat:
    // dann muss der Verteidiger sie noch entschärfen
    const bombTicks = this.bombMode && victim === this.attacker && this.bomb && !this.bomb.done;
    if (lv[victim] === 0 && !bombTicks) this._hostEndRound(other(victim), 'elim', lv);
    else this._hostPhase({ lv: [lv.host, lv.guest] });
  }

  // ---------- Tod und Wiedereinstieg ----------
  /** eigener Tod: by = Rolle des Schützen (bei eigener Granate die eigene Rolle) */
  onLocalDeath({ by, w, head }) {
    const g = this.g;
    g.viewmodel.root.visible = false;
    this.stats.deaths++;
    if (this.roundStats) this.roundStats.deaths++;
    this.respawnT = DUEL.respawnTime;
    this._queue({ t: 'dead', by, w, h: head ? 1 : 0 }, true);
    this._feed(by, this.me, w, head);
    const left = this.lives[this.me] - 1;
    let sub = this.phase === 'live' && left > 0
      ? `Noch ${left} Leben · in ${DUEL.respawnTime} s geht es weiter` : '';
    if (!sub && this.attacking && this.bomb && !this.bomb.done) sub = `Die Bombe tickt weiter – schafft ${this.names[this.them]} es noch?`;
    const title = by === this.me ? 'Selbst erwischt' : `${this.names[by]} hat dich erwischt`;
    // kurz, danach zeigt die Kill-Cam, wie es passiert ist
    g.hud.message(title, sub, 1.6);
    g.killcam.start(by, w);
    if (this.isHost) this._hostDeath(this.me);
  }

  _tickRespawn(dt) {
    const g = this.g;
    if (g.player.alive || this.respawnT <= 0) return;
    this.respawnT -= dt;
    if (this.respawnT > 0 || this.lives[this.me] <= 0) return;
    g.killcam.stop();
    const sp = this._spawnPoint();
    const p = g.player;
    p.spawn(sp.pos, sp.yaw);
    p.health = 100;
    p.frozen = false;
    p.armor = this.loadoutArmor.armor;
    p.helmet = this.loadoutArmor.helmet;
    g.weapons.inv.refillAmmo();
    g.weapons.resetForRound();
    g.viewmodel.root.visible = true;
    this.protectT = DUEL.spawnProtect;
    const n = this.lives[this.me];
    g.hud.message('Weiter geht’s', `Noch ${n} Leben · ${DUEL.spawnProtect} s Spawn-Schutz`, 1.5);
  }

  _feed(killer, victim, w, head) {
    this.g.medals.any();
    if (victim === this.me) this.g.medals.died(killer);
    const def = WEAPONS[w] || KILLERS[w];
    // Messer: Karambit (Rot) oder Butterfly (Blau), je nach Team des Schützen
    const knife = def?.slot === 'knife' ? TEAM_KNIFE[this.teamOf(killer)] : null;
    this.g.hud.killfeed({
      weapon: knife || w, label: knife ? KNIFE_SKINS[knife].name : def?.name ?? '?', head,
      killer: this.name(killer), victim: this.name(victim), mine: killer === this.me || victim === this.me,
      killerTeam: this.teamOf(killer), victimTeam: this.teamOf(victim),
    });
  }

  /**
   * Faktor für die Münzen (COIN_RATE): victim = wen man ausgeschaltet hat; ohne victim für den
   * Sieg (im 1 gegen 1 derselbe Gegner)
   */
  coinRate() {
    return this.net.bot ? COIN_RATE[this.net.level] ?? 1 : COIN_RATE.mensch;
  }

  // Geld und Statistik für einen eigenen Abschuss (die Meldung kommt vom Gegner)
  onKill(def, head, victim) {
    const r = this.remoteOf(victim);
    this.g.medals.kill({ def, head, victim, name: this.name(victim), far: r ? r.position.distanceTo(this.g.player.feet) : 0 });
    this.stats.kills++;
    if (head) this.stats.heads++;
    if (this.roundStats) {
      this.roundStats.kills++;
      if (head) this.roundStats.heads++;
      this.roundStats.reward += def.reward;
    }
    this.addMoney(def.reward);
    if (!KILLERS[def.id] || def.streak) this.addStreak();
    // Aufgaben: Abschüsse und Kopfschüsse je Waffe
    const rate = this.coinRate(victim);
    count(`kill:${def.id}`, 1, rate);
    if (def.id === 'natter' || def.id === 'kobra') count('pistolen');
    if (head) count(`head:${def.id}`, 1, rate);
  }

  buy(id) {
    const r = super.buy(id);
    this.loadoutArmor = { armor: this.g.player.armor, helmet: this.g.player.helmet };
    return r;
  }

  refund(id) {
    const r = super.refund(id);
    this.loadoutArmor = { armor: this.g.player.armor, helmet: this.g.player.helmet };
    return r;
  }

  // ---------- Meldungen der eigenen Waffen an den Gegner ----------
  /** Treffer melden (target: getroffene Figur, im 1 gegen 1 immer der Gegner) */
  sendHit(damage, zone, def, point, target = null) {
    const id = ++this.hitId;
    this.hitPoints.set(id, point.clone());
    if (this.hitPoints.size > 64) this.hitPoints.delete(this.hitPoints.keys().next().value);
    this._queue({ t: 'hit', id, d: Math.round(damage), z: zone, w: def.id, p: def.armorPen ?? 0.5 }, true);
  }

  shotFx(def, muzzle, ends, tracer) {
    this._queue({ t: 'f', w: def.id, m: pack(muzzle), e: ends, tr: tracer ? 1 : 0 });
  }

  swingFx() {
    this._queue({ t: 'k' });
  }

  /** Schnellnachricht Nummer i an den Gegner (höchstens eine pro Sekunde) */
  sendChat(i) {
    const now = performance.now();
    if (!QUICK_CHAT[i] || now - (this.lastChat || 0) < 1000) return;
    this.lastChat = now;
    this.net.send({ t: 'chat', i });
    this.g.hud.chatLine(this.name(this.me), QUICK_CHAT[i], true);
    this.g.audio.play('chat');
  }

  nadeFx(id, type, pos, vel) {
    this._queue({ t: 'n', id, k: type, p: pack(pos), v: pack(vel) }, true);
  }

  boomFx(id, type, pos) {
    this._queue({ t: 'b', id, k: type, p: pack(pos) }, true);
  }

  /** eigene Rakete abgefeuert (Richtung hundertmal genauer); tg = Ziel der Lenkrakete */
  rocketFx(id, type, pos, dir, target) {
    const tg = !target ? 0 : target.kind === 'plane' ? ['p', target.key] : ['d', target.owner, target.seed];
    this._queue({ t: 'rk', id, k: type, p: pack(pos), v: pack(_rk.copy(dir).multiplyScalar(100)), tg }, true);
  }

  // Rakete eines anderen (from): fliegt zum Ansehen mit, Treffer und Explosion meldet sein Spiel
  _onRocket(ev, from) {
    const g = this.g;
    if (!ROCKETS[ev.k] || !Array.isArray(ev.p) || !Array.isArray(ev.v)) return;
    // die Fliegerfaust einer KI hier beim Host fliegt schon (ai/bot.js)
    if (g.rockets.has(ev.id, from)) return;
    const pos = unpack(ev.p);
    const dir = unpack(ev.v);
    if (dir.lengthSq() < 1e-6) return;
    dir.normalize();
    let target = null;
    if (Array.isArray(ev.tg)) target = ev.tg[0] === 'p' ? { kind: 'plane', key: ev.tg[1] } : { kind: 'drone', owner: ev.tg[1], seed: ev.tg[2] };
    g.rockets.fire(ev.k, pos, dir, { ghost: true, id: ev.id, owner: from, target });
    g.audio.play('rocketLaunch', { position: pos });
  }

  /** eigene Täuschkörper (Kampfhubschrauber): Ort, Tempo, Richtung und Zufall, damit alle dieselben sehen */
  flareFx(pos, vel, yaw, seed) {
    this._queue({ t: 'fl', p: pack(pos), v: pack(vel), y: Math.round(yaw * 1000), s: seed }, true);
  }

  // Täuschkörper eines anderen (from): fallen lassen; Lenkraketen, die auf ihn zufliegen, folgen ihnen
  _onFlare(ev, from) {
    const g = this.g;
    if (!Array.isArray(ev.p) || !Array.isArray(ev.v)) return;
    const pos = unpack(ev.p);
    g.flares.salvo(from, pos, unpack(ev.v), (Number(ev.y) || 0) / 1000, Number(ev.s) || 1);
    g.rockets.decoy(from);
    g.audio.play('flare', { position: pos, count: HELI.flares.per });
  }

  airFx(point, seed, yaw) {
    this._queue({ t: 'air', p: pack(point), s: seed, y: Math.round(yaw * 1000) }, true);
  }

  /** eigene Spähdrohne gestartet */
  droneFx(from, seed) {
    this._queue({ t: 'dr', p: pack(from), s: seed }, true);
  }

  /** fremde Spähdrohne getroffen: alle ziehen ihr die Trefferpunkte ab */
  droneHit(drone, damage) {
    this._queue({ t: 'dh', o: drone.owner, s: drone.seed, d: damage }, true);
  }

  /** Atombombe: eingestiegen ('go') oder abgeworfen ('drop') */
  nukeFx(ev) {
    this._queue(ev.a === 'drop' ? { t: 'nk', a: 'drop', p: pack(ev.p), v: pack(ev.v), i: pack(ev.i) } : { t: 'nk', a: 'go' }, true);
  }

  // Abschussserien eines anderen (from: Rolle bzw. Kennung): Drohne, Treffer auf eine Drohne, Atombombe
  _onStreakEvent(ev, from) {
    const g = this.g;
    if (ev.t === 'dr') g.drones.start(unpack(ev.p), ev.s, from);
    else if (ev.t === 'dh') g.drones.damage(ev.o, ev.s, Math.min(200, Math.max(0, Number(ev.d) || 0)), from);
    else if (ev.a === 'drop') {
      if (Array.isArray(ev.p) && Array.isArray(ev.v) && Array.isArray(ev.i)) g.nuke.drop({ p: unpack(ev.p), v: unpack(ev.v), i: unpack(ev.i) }, from);
    } else {
      // Alarm der Atombombe schon beim Start des Bombers, für alle; er heult, bis
      // die Bombe einschlägt oder der Bomber weg ist (flight._others)
      g.audio.alarm(true, NUKE.flyTime + NUKE.fall + 5);
      if (this.teamOf(from) === this.myTeam) g.hud.message('Bomber deines Teams', `${this.name(from)} fliegt die Atombombe`, 3);
      else g.hud.message('Feindlicher Bomber im Anflug!', 'Schieß ihn ab, bevor er die Atombombe abwirft', 3.5);
    }
  }

  // ---------- Netz ----------
  _queue(ev, urgent = false) {
    this.queue.push(ev);
    if (urgent) this.urgent = true;
  }

  /** pro Bild: Zustand senden (direkt 30-mal, über den Server 12-mal pro Sekunde) */
  netUpdate(dt) {
    this.sinceSend += dt;
    this.sendT -= dt;
    const server = this.net.mode === 'server';
    const due = this.sendT <= 0;
    if (!due && !(this.urgent && (!server || this.sinceSend >= 0.05))) return;
    if (due) this.sendT = nextSend(this.sendT, server ? 1 / 12 : 1 / 30);
    this._sendState();
  }

  _sendState() {
    const g = this.g;
    const p = g.player;
    const ws = g.weapons;
    let f = 0;
    if (p.alive) f |= FLAG.ALIVE;
    if (p.onGround) f |= FLAG.GROUND;
    if (ws.reloading) f |= FLAG.RELOAD;
    if (ws.ads > 0.5) f |= FLAG.ADS;
    if (g.input.isDown('walk')) f |= FLAG.WALK;
    if (p.sprinting) f |= FLAG.SPRINT;
    if (this.protectT > 0 && this.phase === 'live') f |= FLAG.PROTECT;
    if (this.busy) f |= FLAG.BUSY;
    if (g.piloting) f |= FLAG.PILOT;
    const msg = {
      t: 's', k: Math.round(g.simNow || performance.now()), p: pack(p.feet),
      y: Math.round(p.yaw * 1000), a: Math.round(p.pitch * 1000), d: Math.round(p.duckAmount * 100),
      w: ws.active ? WEAPON_IDS.indexOf(ws.active.id) : -1, f, hp: Math.ceil(p.health),
    };
    if (g.flight.busy && g.flight.plane) msg.pl = g.flight.packed();
    if (g.heli.flying) msg.hc = g.heli.packed();
    // für die Kill-Cam: so hat einen der Gegner gesehen
    g.killcam.noteSelf(msg);
    if (this.queue.length) {
      msg.ev = this.queue;
      this.queue = [];
    }
    this.urgent = false;
    this.sinceSend = 0;
    this._outgoing(msg);
    if (msg.ev) {
      // Ereignisse (Schüsse, Treffer, Käufe …) über den Weg, auf dem nichts verloren geht. Die
      // Position zusätzlich ohne sie über die schnelle Spur, damit sie im Gefecht nicht hinter einem
      // verlorenen Paket hängt (der Empfänger nimmt von beiden nur, was neu ist)
      this.net.send(msg);
      this.net.sendFast({ ...msg, ev: undefined }, undefined, true);
    } else {
      // ohne Ereignisse nur über die schnelle Spur: geht einer verloren, löst ihn 33 ms später der nächste ab
      this.net.sendFast(msg);
    }
    // im Team-Spiel bekommen Zuschauer die eigenen Zustände mit allen anderen (siehe teams.js)
    if (this.spectators.size && !this.teamMode) this._toWatchers(this.me, msg);
  }

  _onMessage(msg) {
    const g = this.g;
    switch (msg.t) {
      case 's':
        // Zustände kommen weiter: doch nicht weg (z. B. Seite wurde nicht wirklich verlassen)
        this.awayMsg = false;
        if (this.spectators.size) this._toWatchers(this.them, msg);
        g.remote.push(msg);
        if (msg.ev) {
          for (const ev of msg.ev) {
            g.killcam.noteEvent(msg.k, ev, this.them);
            this._onEvent(ev);
          }
        }
        break;
      case 'ph':
        if (!this.isHost) this._applyPhase(msg);
        break;
      case 'again':
        this.again[this.them] = true;
        this._checkAgain();
        break;
      case 'start':
        if (!this.isHost && this.phase === 'over') g.onRematch?.(msg.cfg);
        break;
      case 'bye':
        this._opponentLeft();
        break;
      case 'away':
        // Gegner lädt neu oder schließt den Tab: sofort pausieren und auf ihn warten
        this.awayMsg = true;
        break;
      case 'hi':
        // der zurückgekehrte Gegner fragt nochmal nach dem Stand (nach dem Ende geht es in der Lobby weiter)
        if (!msg.ack && this.phase !== 'over') this._sendResume(this.net.partner);
        break;
      case 'lobby':
        // der Host ist zurück in der Lobby: hinterher
        if (!this.isHost && this.phase === 'over') g.onLobbyOpen?.();
        break;
      case 'chat':
        if (QUICK_CHAT[msg.i]) {
          g.hud.chatLine(this.names[this.them], QUICK_CHAT[msg.i], false);
          g.audio.play('chat');
        }
        break;
      default:
        break;
    }
  }

  _onEvent(ev) {
    const g = this.g;
    switch (ev.t) {
      case 'hit': this._onHit(ev); break;
      case 'ack': this._onAck(ev); break;
      case 'dead': {
        g.remote.die();
        // die Bombe zählt für niemanden als Abschuss
        if (ev.by === this.me && ev.w !== 'bombe') {
          this.onKill(WEAPONS[ev.w] || KILLERS[ev.w] || WEAPONS.natter, !!ev.h, this.them);
          g.audio.play(ev.h ? 'headshotKill' : 'kill');
          g.hud.hitmarker(!!ev.h, true);
        }
        this._feed(ev.by, this.them, ev.w, !!ev.h);
        if (this.isHost) this._hostDeath(this.them);
        break;
      }
      // Bombenmodus: der Gast meldet Legen und Entschärfen, der Host prüft und entscheidet
      case 'plant':
        if (this.isHost && this.bombMode && this.attacker === this.them && g.remote.alive) this._hostPlant(unpack(ev.p), (ev.y || 0) / 100);
        break;
      case 'defused':
        if (this.isHost && this.bombMode && this.defender === this.them) this._hostDefuse(this.them);
        break;
      case 'ban':
        if (this.isHost && g.remote.alive) this._hostBanana(ev.id, this.them);
        break;
      // Luftschlag des Gegners: gleicher Ablauf wie beim eigenen, Schaden rechnet jeder für sich
      case 'air':
        g.airstrikes.start(unpack(ev.p), ev.s, (ev.y || 0) / 1000, this.them);
        break;
      case 'dr':
      case 'dh':
      case 'nk':
        this._onStreakEvent(ev, this.them);
        break;
      case 'f': this._onFire(ev); break;
      case 'k':
        g.remote.jabMove();
        g.killcam.liveEvent(ev, g.remote);
        g.audio.play('swing', { position: g.remote.position });
        break;
      case 'n': {
        const pos = unpack(ev.p);
        g.grenades.throw(ev.k, pos, unpack(ev.v), { ghost: true, id: ev.id, owner: this.them });
        g.remote.jabMove();
        g.killcam.liveEvent(ev, g.remote);
        g.audio.play('throw', { position: pos });
        break;
      }
      case 'b': (ROCKETS[ev.k] ? g.rockets : g.grenades).remoteBoom(ev.id, ev.k, unpack(ev.p), this.them); break;
      case 'rk': this._onRocket(ev, this.them); break;
      case 'fl': this._onFlare(ev, this.them); break;
      default: break;
    }
  }

  // Treffer vom Gegner: selbst abziehen (Weste und Helm zählen hier) und Ergebnis zurückmelden
  _onHit(ev) {
    const g = this.g;
    const p = g.player;
    let dealt = 0;
    // Treffer auf den eigenen Bomber (abgeschossen: _shotDown meldet den Tod selbst)
    if (ev.z === 'plane') {
      dealt = this.phase === 'live' ? g.flight.damage(ev.d, this.them, ev.w) : 0;
      this._queue({ t: 'ack', id: ev.id, n: dealt, z: ev.z, k: p.alive ? 0 : 1 }, true);
      return;
    }
    if (p.alive && !this.immune) {
      dealt = p.applyDamage(ev.d, { armorPen: ev.p, head: ev.z === 'head', legs: ev.z === 'legs' });
      if (dealt > 0) {
        g.hud.hurt(dealt);
        g.hud.hitFrom(g.remote.position);
        g.audio.play('hurt');
        if (p.armorBroke) g.hud.vestBroke();
        // wie in CS: Treffer bremsen
        p.vel.x *= 0.55;
        p.vel.z *= 0.55;
      }
    }
    this._queue({ t: 'ack', id: ev.id, n: dealt, z: ev.z, k: p.alive ? 0 : 1, ...vestInfo(p, dealt) }, true);
    if (dealt > 0 && !p.alive) this.onLocalDeath({ by: this.them, w: ev.w, head: ev.z === 'head' });
  }

  _onAck(ev) {
    const point = this.hitPoints.get(ev.id);
    this.hitPoints.delete(ev.id);
    // erst die Rückmeldung sagt, wie viel Schaden ankam
    this.stats.damage += ev.n;
    if (point && ev.n > 0) this.g.hud.damageNumber(point, ev.n, ev.z === 'head', !!ev.a);
    // die Weste hat den Treffer abgefangen: harte Platte statt Körper
    if (ev.a === 1 && !ev.k) this.g.audio.play('hitVest');
    // Weste des Gegners gerade zerbrochen (Feld fehlt bei älteren Fassungen)
    if (ev.a === 2 && !ev.k) {
      this.g.hud.vestCracked(point);
      this.g.audio.play('vestBreak');
    }
  }

  /** Schuss eines anderen (r: seine Figur, im 1 gegen 1 der Gegner) */
  _onFire(ev, r = this.g.remote) {
    const g = this.g;
    // MG eines Kampfhubschraubers: aus dessen Mündung, nicht aus der Figur
    const heli = ev.w === 'hubschrauber';
    const def = heli ? KILLERS.hubschrauber : WEAPONS[ev.w];
    if (!def) return;
    if (heli) {
      if (!g.heli.muzzleOf(r, _muzzle)) unpack(ev.m, _muzzle);
    } else {
      r.fire(def);
      // in der Gegner-Sicht kommt die Leuchtspur aus der Waffe in der Hand
      g.killcam.liveEvent(ev, r);
      if (g.killcam.watching(r)) g.viewmodel.muzzleWorld(_muzzle, g.camera.position, g.camera);
      else r.muzzlePosition(_muzzle);
    }
    g.audio.shot(heli ? 'chopper' : def.sound, _muzzle);
    // Gegner: Richtung als Zeichen um das Fadenkreuz, und wie in CS und Warzone kurz auf dem Radar
    if (g.foes.includes(r)) {
      g.hud.sound('shot', _muzzle, r);
      g.hud.radar.spotted(r);
    }
    g.effects.muzzleFlash(_muzzle);
    let sound = true;
    const foe = g.foes.includes(r);
    for (const e of ev.e || []) {
      unpack(e, _p);
      // dicht am Ohr vorbei: Zischen (nur bei Gegnern, siehe WHIZZ in audio.js)
      if (foe) g.audio.passBy(_muzzle, _p);
      if (e.length > 3) {
        _n.set(e[4] / 100, e[5] / 100, e[6] / 100).normalize();
        const surface = SURFACES[e[3]];
        g.effects.impact(_p, _n, surface);
        if (sound) g.audio.play('impact', { position: _p, surface, volume: 0.8 });
        sound = false;
      }
      if (ev.tr) g.effects.tracer(_muzzle, _p, heli ? HELI_TRACER : undefined);
    }
  }

  // ---------- Verbindung, Wiedereinstieg, Nochmal, Verlassen ----------
  _tickConnection(dt) {
    if (this.left) return;
    const gone = this.awayMsg || this.net.lost || this.net.mode === 'getrennt';
    if (!gone) {
      this.lostT = 0;
      if (this.waiting) this._stopWaiting();
      return;
    }
    this.lostT += dt;
    if (!this.waiting && this.phase !== 'over' && (this.awayMsg || this.lostT > 1)) this._startWaiting();
    if (this.waiting) {
      const left = Math.max(0, Math.ceil(DUEL.forfeitAfter - this.lostT));
      if (left !== this.waitShown) {
        this.waitShown = left;
        this.g.hud.message(`Warte auf ${this.names[this.them]} …`, `Verbindung weg · in ${left} s gewinnst du kampflos`, 1.5);
      }
    }
    if (this.lostT > DUEL.forfeitAfter) this._opponentLeft();
  }

  // Partie anhalten: beide stehen still, die Zeit läuft nicht, niemand kann getroffen werden
  _startWaiting() {
    this.waiting = true;
    this.waitShown = null;
    this.g.remote.hidden = true;
    this.g.player.frozen = true;
    this.g.buyMenu.hide();
  }

  _stopWaiting() {
    this.waiting = false;
    this.g.remote.hidden = false;
    this.g.player.frozen = this.phase !== 'live';
    this.g.hud.message(`${this.names[this.them]} ist zurück`, 'Weiter geht’s', 2);
  }

  // Gegner meldet sich mit neuer Kennung zurück (Seite neu geladen): nur annehmen, solange
  // der alte Partner weg ist, dann bekommt er den Stand der Partie. Jemand anderes (andere feste
  // Kennung) schaut beim Host zu, solange die Partie läuft.
  _onRejoin(msg, from) {
    if (msg.v !== PROTOCOL || this.left) return;
    if (this.keys && msg.key && msg.key !== this.keys[this.them]) {
      if (this.isHost && msg.key !== this.keys[this.me] && this.phase !== 'over') this._addWatcher(msg.key, from, msg.name);
      return;
    }
    if (msg.role !== this.them) return;
    const gone = this.waiting || this.awayMsg || this.net.lost || this.net.mode === 'getrennt';
    if (!gone) return;
    this.net.setPartner(from);
    this.awayMsg = false;
    if (msg.name) this.names[this.them] = cleanName(msg.name) || this.names[this.them];
    if (msg.looks) this.g.remote.setLooks(cleanLooks(msg.looks));
    this.g.remote.resetStream();
    this._sendResume(from);
  }

  _sendResume(to) {
    this.net.send({
      t: 'hi', v: PROTOCOL, ack: true, role: this.me, name: this.names[this.me], looks: this.g.looks, cfg: this.cfg,
      resume: this._currentPhase(),
    }, to);
  }

  // ---------- Zuschauer (nur beim Host) ----------
  // Wer einer Lobby beitritt, während dort gespielt wird, schaut zu. Der Host schickt ihm den Stand
  // und reicht alle Zustände weiter (Zuschauer bekommen von den anderen Spielern selbst nichts).
  // Der Zuschauer sieht jede Partie wie ein Team-Spiel (siehe TeamMatch mit spectate).

  _addWatcher(key, peer, name) {
    if (this.banned.has(key)) return;
    const fresh = !this.spectators.has(peer);
    this.spectators.set(peer, { key, name: cleanName(name) || 'Zuschauer' });
    this.net.watchers.add(peer);
    this._watchersChanged();
    this.net.send(this._specMsg(), peer);
    if (fresh) this.g.hud.notice(`${this.spectators.get(peer).name} schaut zu`);
  }

  _dropWatcher(peer) {
    if (!this.spectators.delete(peer)) return;
    this.net.watchers.delete(peer);
    this._watchersChanged();
  }

  /** Team-Spiel: Zuschauer kommen in die Gruppe (siehe TeamMatch._peers) */
  _watchersChanged() {}

  _onWatcher(msg, from) {
    if (msg.t === 'bye') this._dropWatcher(from);
    else if (msg.t === 'hi' && msg.v === PROTOCOL && this.phase !== 'over') this.net.send(this._specMsg(), from);
  }

  /** Zuschauer, von denen nichts mehr kommt (Tab zu, Netz weg), fallen raus */
  _tickWatchers() {
    for (const peer of this.spectators.keys()) if (this.net.lostPeer(peer)) this._dropWatcher(peer);
  }

  /** Nachricht eines Spielers (Rolle) an alle Zuschauer, im Format des Team-Spiels */
  _toWatchers(role, msg) {
    const k = this.keys;
    if (!k) return;
    let m = msg;
    if (msg.t === 'ph') m = this._teamPhase(msg);
    else if (msg.ev) {
      m = { ...msg, ev: msg.ev.map((ev) => (ev.t === 'dead' && k[ev.by] ? { ...ev, by: k[ev.by] } : ev.t === 'dh' && k[ev.o] ? { ...ev, o: k[ev.o] } : ev)) };
    }
    const fw = { t: 'fw', k: k[role], m };
    if (m.t === 's' && !m.ev) this.net.sendFast(fw, [...this.spectators.keys()]);
    else this.net.send(fw, [...this.spectators.keys()]);
  }

  /** Rundenmeldung im Format des Team-Spiels: Leben pro Kennung, Sieger als Team */
  _teamPhase(msg) {
    const k = this.keys;
    const team = (r) => (r === 'host' ? 'rot' : r === 'guest' ? 'blau' : r);
    const out = { ...msg, win: team(msg.win), by: k[msg.by] ?? msg.by };
    if (Array.isArray(msg.lv)) out.lv = { [k.host]: msg.lv[0], [k.guest]: msg.lv[1] };
    return out;
  }

  /** alles, was ein Zuschauer zum Einsteigen braucht (wie TeamMatch._resumeMsg) */
  _specMsg() {
    const k = this.keys;
    const looks = { [this.me]: this.g.looks, [this.them]: this.theirLooks };
    const peer = { [this.me]: this.net.id, [this.them]: this.net.partner };
    const roster = ['host', 'guest'].map((role) => ({
      key: k[role], name: this.names[role], team: role === 'host' ? 'rot' : 'blau', looks: looks[role] || null,
      bot: false, peer: peer[role], slot: 0, left: false,
    }));
    return {
      t: 'spec', v: PROTOCOL, kind: 'team', cfg: { ...this.cfg }, roster, host: k.host,
      phase: this._teamPhase(this._currentPhase()), board: [],
    };
  }

  /** Partie verlassen, ohne Tschüss: die Verbindung geht an die Lobby zurück (siehe Game.leaveToLobby) */
  detach() {
    this.detached = true;
    this.net.onMessage = null;
    for (const peer of this.spectators.keys()) this.net.watchers.delete(peer);
    this.spectators.clear();
  }

  /**
   * Nach dem Neuladen zurück ins laufende Duell. sync: Stand der Partie (Runde, Phase, Zeit,
   * Leben, Siege), saved: eigener Stand aus dem Tab-Speicher (Geld, Waffen, Lebenspunkte …).
   * Man steht dann wieder am eigenen Startpunkt, mit kurzem Spawn-Schutz.
   */
  resume(sync, saved) {
    this.reset();
    const g = this.g;
    const p = g.player;
    const inv = g.weapons.inv;
    inv.reset();
    p.armor = 0;
    p.helmet = false;
    if (saved) {
      this.money = saved.money ?? this.money;
      this.lossStreak = saved.lossStreak ?? 0;
      this.loadStreaks(saved.sk);
      Object.assign(this.stats, saved.stats || {});
      this.rounds = saved.rounds || [];
      this.loadoutArmor = saved.loadoutArmor || this.loadoutArmor;
      for (const k of SLOT_KEYS) inv.slots[k] = null;
      for (const [slot, id, mag, reserve] of saved.inv || []) {
        if (!WEAPONS[id] || !SLOT_KEYS.includes(slot)) continue;
        const w = inv._make(id);
        w.mag = mag;
        w.reserve = reserve;
        inv.slots[slot] = w;
      }
      if (!inv.slots.knife) inv.slots.knife = inv._make('messer');
      inv.current = inv.slots[saved.current] ? saved.current : inv.bestSlot();
      p.armor = saved.armor || 0;
      p.helmet = !!saved.helmet;
    }
    this.round = sync.r;
    this.phase = sync.ph;
    this.timer = sync.tm;
    this._readScores(sync);
    this.lastPhase = sync;
    g.airstrikes.clear();
    g.drones.clear();
    g.flight.clear();
    g.heli.clear();
    g.nuke.clear();
    g.bombSites.remove();
    g.bombSites.show(this.bombMode ? this.siteSide : null);
    if (sync.ph === 'live') this._syncBomb(sync.bm);
    this.purchases = [];
    this.roundStats = { kills: 0, heads: 0, shots: 0, hits: 0, deaths: 0, reward: 0 };
    g.grenades.clear();
    const sp = this._spawnPoint();
    p.spawn(sp.pos, sp.yaw);
    p.health = saved?.alive && saved.health > 0 ? saved.health : 100;
    g.viewmodel.root.visible = true;
    g.weapons.resetForRound();
    g.hud.onWeaponChange();
    g.hud.onMoney(0);
    if (sync.ph === 'over') {
      this._finish();
      return;
    }
    p.frozen = sync.ph !== 'live';
    if (sync.ph === 'live') {
      this.buyTimer = 0;
      this.protectT = DUEL.spawnProtect;
      if (saved && saved.alive === false) {
        // war beim Neuladen tot: wie sonst nach 3 s zurück, wenn noch Leben übrig sind
        p.alive = false;
        p.health = 0;
        g.viewmodel.root.visible = false;
        this.respawnT = DUEL.respawnTime;
      }
    }
    if (this.isHost) this.phT = 0;
    g.hud.message('Zurück im Duell', `Runde ${this.round} · ${this.names[this.them]} hat gewartet`, 2.5);
    this._save();
  }

  // eigener Stand für den Wiedereinstieg (im Tab, übersteht das Neuladen)
  _save() {
    if (!this.online) return;
    const g = this.g;
    const p = g.player;
    const inv = g.weapons.inv;
    session.setDuel({
      code: this.net.code, role: this.me, cfg: this.cfg, keys: this.keys,
      money: this.money, lossStreak: this.lossStreak, stats: this.stats, rounds: this.rounds, sk: this.streakState(),
      loadoutArmor: this.loadoutArmor, armor: p.armor, helmet: p.helmet, health: p.health, alive: p.alive,
      inv: SLOT_KEYS.filter((k) => inv.slots[k]).map((k) => [k, inv.slots[k].id, inv.slots[k].mag, inv.slots[k].reserve]),
      current: inv.current,
      phase: this._currentPhase(),
      opponent: this.names[this.them],
    });
  }

  _opponentLeft() {
    if (this.left) return;
    this.left = true;
    if (this.phase !== 'over') this._finish(true);
    else this.onAgainChange?.();
  }

  requestAgain() {
    if (this.left) return;
    this.again[this.me] = true;
    this.net.send({ t: 'again' });
    this._checkAgain();
  }

  _checkAgain() {
    this.onAgainChange?.();
    if (this.isHost && this.again.host && this.again.guest && !this.left) {
      this.again.host = this.again.guest = false;
      this.net.send({ t: 'start', cfg: this.cfg });
      this.g.onRematch?.(this.cfg);
    }
  }

  /** Duell verlassen: Gegner Bescheid geben, dann die Verbindung schließen */
  leave() {
    const net = this.net;
    net.onMessage = null;
    net.send({ t: 'bye' });
    setTimeout(() => net.close(), 300);
    this.left = true;
    session.clear();
  }

  _finish(forfeit = false) {
    this.phase = 'over';
    this.g.killcam.stop();
    this.g.player.frozen = true;
    const s = this.stats;
    const my = this.wins[this.me];
    const their = this.wins[this.them];
    // Aufgaben: Siege (ein kampfloser Sieg zählt nicht)
    if (!forfeit && my > their) {
      count('wins', 1, this.coinRate());
      count(`win:${this.cfg.arms}`);
      if (this.net.bot && this.net.level === 'schwer') count('win:schwer');
      if (this.online) count('win:online');
    }
    this.g.onMatchOver({
      duel: true, forfeit, won: forfeit || my > their, score: [my, their],
      opponent: this.names[this.them], rounds: this.rounds,
      kills: s.kills, deaths: s.deaths, damage: s.damage,
      accuracy: s.shots ? s.hits / s.shots : 0, headshots: s.kills ? s.heads / s.kills : 0,
      earned: s.earned, spent: s.spent, grenades: s.grenades,
      bomb: this.bombMode, planted: s.planted || 0, defused: s.defused || 0,
    });
  }
}
