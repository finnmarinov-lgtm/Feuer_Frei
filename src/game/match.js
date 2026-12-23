import { DRONE, DUEL, ECONOMY, TRAINING, WEAPONS, ARMOR, KILLERS, LOADOUT, STREAKS, STREAK_IDS } from '../config.js';
import { MAP, SPAWN } from '../world/map.js';
import { count, stat, unlockTask, weaponUnlocked } from './cosmetics.js';

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Grundlage jeder Partie: Geld, Kaufen, Abschussserien (Drohne, Luftschlag, Atombombe) und Statistik. Darauf bauen das
// 1 gegen 1 (duel.js), das Team-Spiel (teams.js) und das freie Training (unten) auf.
export class Match {
  constructor(game) {
    this.g = game;
    this.phase = 'idle';
    this.side = 'west';
    this.reset();
  }

  // im Training darf man jederzeit schießen und nur die eigene Granate kann einen treffen
  get fireBlocked() {
    return false;
  }

  get immune() {
    return false;
  }

  // Bombe legen oder entschärfen gibt es nur im Duell (siehe duel.js)
  get busy() {
    return false;
  }

  get roundLabel() {
    return `Runde ${this.round}`;
  }

  reset() {
    this.g.medals?.reset();
    this.round = 0;
    this.money = ECONOMY.startMoney;
    this.lossStreak = 0;
    this.phase = 'idle';
    this.timer = 0;
    this.buyTimer = 0;
    this.stats = { shots: 0, hits: 0, heads: 0, kills: 0, damage: 0, grenades: 0, spent: 0, earned: 0, airstrikes: 0 };
    this.rounds = [];
    this.roundStats = null;
    this.purchases = [];
    this.lastBeep = 0;
    // Abschussserien: Abschüsse in Folge und welche Serien verdient, aber noch nicht eingesetzt sind.
    // Beides bleibt über die Runden.
    this.streak = 0;
    this.earned = { drohne: 0, luftschlag: 0, hubschrauber: 0, atombombe: 0 };
  }

  // ---------- Abschussserien ----------
  /** so viele Abschüsse in Folge braucht diese Serie hier */
  needFor(id) {
    const k = STREAKS[id].kills;
    return typeof k === 'number' ? k : this.teamMode ? k.team : this.duel ? k.duel : k.training;
  }

  /** gibt es diese Serie auf dieser Karte? (in der Halle kein Luftschlag und kein Hubschrauber, sie hat ein Dach) */
  streakAllowed(id) {
    return (id !== 'luftschlag' && id !== 'hubschrauber') || MAP.airstrike;
  }

  /** die Serie aus der Ausrüstung; wo es keinen Luftschlag gibt (Halle), statt dessen die Drohne */
  get myStreak() {
    const id = STREAKS[this.g.loadout?.streak] ? this.g.loadout.streak : LOADOUT.streak;
    return this.streakAllowed(id) ? id : 'drohne';
  }

  /**
   * Serien, die man gerade sammelt: im Training alle nebeneinander (Auswahl mit X), in einer Partie nur die
   * aus der Ausrüstung (Finns Wunsch vom 11.12.2026)
   */
  streakIds() {
    return this.free ? STREAK_IDS.filter((id) => this.streakAllowed(id)) : [this.myStreak];
  }

  /** was man jetzt einsetzen könnte: was man verdient hat */
  streakOptions() {
    return this.streakIds().filter((id) => this.earned[id] > 0).map((id) => ({ id }));
  }

  get canUseSpecial() {
    const p = this.g.player;
    return this.phase === 'live' && p.alive && !this.fireBlocked && !this.busy && !this.g.piloting && !this.g.nuke.cur;
  }

  /** eigener Abschuss (nicht mit Luftschlag oder Atombombe): zählt für die Serie aus der Ausrüstung (im Training für alle) */
  addStreak() {
    this.streak++;
    for (const id of this.streakIds()) {
      if (this.streak < this.needFor(id) || this.earned[id]) continue;
      this.earned[id] = 1;
      this.g.audio.play(id === 'atombombe' ? 'nukeReady' : 'specialReady');
      this.g.hud.streakReady(id);
    }
  }

  /** selbst gestorben: die Zählung fängt von vorne an (schon verdiente Serien bleiben) */
  breakStreak() {
    this.streak = 0;
  }

  /** verdiente Serie verbrauchen; false: hat man nicht */
  takeStreak(id) {
    if (!(this.earned[id] > 0)) return false;
    this.earned[id]--;
    // eingesetzt: die Zählung ist weg, auch Abschüsse über die nötige Zahl hinaus (schon verdiente andere
    // Serien im Training bleiben)
    this.streak = 0;
    return true;
  }

  /** Zieldrohne im Training abgeschossen (siehe Training) */
  onTargetDrone() {}

  /** Spähdrohne losschicken */
  callDrone() {
    const g = this.g;
    if (!this.takeStreak('drohne')) return;
    const seed = Math.floor(Math.random() * 100000);
    g.drones.start(g.player.feet, seed, g.myKey);
    this.droneFx?.(g.player.feet, seed);
  }

  /** Kampfhubschrauber: einsteigen und losfliegen */
  callHeli() {
    if (!this.takeStreak('hubschrauber')) return;
    this.g.heli.begin();
  }

  /** Atombombe: in den Bomber steigen */
  callNuke() {
    if (!this.takeStreak('atombombe')) return;
    this.g.flight.begin();
    this.nukeFx?.({ a: 'go' });
  }

  /** Bombe ist abgeworfen: drop = { p, v, i } (Abwurf, Schwung, Einschlag); im Duell meldet sie das weiter */
  nukeDropped(drop) {
    this.g.nuke.drop(drop, this.g.myKey);
    this.nukeFx?.({ a: 'drop', ...drop });
  }

  /** Einschlag der Atombombe (owner = wer sie abgeworfen hat) */
  onNukeImpact() {}

  /** feindliche Spähdrohne abgeschossen: Geld und Aufgabe */
  onDroneKill() {
    this.addMoney(DRONE.reward);
    count('drohne');
    this.g.audio.play('kill');
    this.g.hud.message('Spähdrohne abgeschossen', this.free ? '' : `+${DRONE.reward} $`, 1.6);
  }

  /** Stand der Abschussserien zum Merken (Wiedereinstieg nach dem Neuladen) */
  streakState() {
    return { n: this.streak, e: { ...this.earned } };
  }

  loadStreaks(s) {
    if (!s || typeof s !== 'object') return;
    this.streak = Math.max(0, Math.floor(s.n) || 0);
    for (const id of STREAK_IDS) {
      this.earned[id] = s.e?.[id] > 0 ? 1 : 0;
    }
  }

  /** Luftschlag auf point anfordern: Flugrichtung ist die eigene Blickrichtung */
  callAirstrike(point) {
    const g = this.g;
    // der Jet kommt von einem selbst her (das Ziel liegt jetzt irgendwo auf der Karte), ganz nah
    // dran in Blickrichtung
    const dx = point.x - g.player.feet.x, dz = point.z - g.player.feet.z;
    const yaw = Math.hypot(dx, dz) > 4 ? Math.atan2(-dx, -dz) : g.player.yaw;
    const seed = Math.floor(Math.random() * 2147483647);
    if (!this.takeStreak('luftschlag')) return;
    this.stats.airstrikes++;
    this.onAttack?.();
    g.airstrikes.start(point, seed, yaw, g.myKey);
    this.airFx?.(point, seed, yaw);
  }

  start() {
    this.reset();
  }

  tick() {}

  /** Kaufen nur in der Kaufzeit und in der eigenen Kaufzone */
  get canBuy() {
    const p = this.g.player;
    const inTime = this.phase === 'freeze' || (this.phase === 'live' && this.buyTimer > 0);
    return inTime && p.alive && this.g.arena.inBuyZone(p.feet, this.side);
  }

  get buyTimeLeft() {
    if (this.phase === 'freeze') return this.timer + DUEL.buyWindow;
    if (this.phase === 'live') return Math.max(0, this.buyTimer);
    return 0;
  }

  addMoney(v) {
    const before = this.money;
    this.money = Math.min(ECONOMY.maxMoney, this.money + v);
    const got = this.money - before;
    if (got > 0) this.stats.earned += got;
    this.g.hud.onMoney(got);
  }

  onShot() {
    this.stats.shots++;
    if (this.roundStats) this.roundStats.shots++;
  }

  onHit(damage, head, bullet = true) {
    if (bullet) {
      this.stats.hits++;
      if (this.roundStats) this.roundStats.hits++;
    }
    this.stats.damage += damage;
  }

  onKill(def, head) {
    this.stats.kills++;
    if (head) this.stats.heads++;
    if (this.roundStats) {
      this.roundStats.kills++;
      if (head) this.roundStats.heads++;
      this.roundStats.reward += def.reward;
    }
    this.addMoney(def.reward);
    if (!KILLERS[def.id] || def.streak) this.addStreak();
  }

  onGrenade() {
    this.stats.grenades++;
  }

  // ---------- Kaufen ----------
  priceOf(id) {
    const p = this.g.player;
    if (id === 'vest') return ARMOR.vest.price;
    if (id === 'helmet') return p.armor >= ARMOR.points && !p.helmet ? ARMOR.helmet.upgrade : ARMOR.helmet.price;
    return WEAPONS[id].price;
  }

  /** Warum ein Gegenstand gerade nicht kaufbar ist (oder null) */
  blockReason(id) {
    const g = this.g;
    const p = g.player;
    const inv = g.weapons.inv;
    if (!this.canBuy) return this.phase === 'live' && this.buyTimer <= 0 ? 'Kaufzeit vorbei' : 'Nur im Spawn';
    if (WEAPONS[id]?.slot === 'secondary' && !g.loadout.pistols.includes(id)) return 'Nicht in deiner Ausrüstung';
    // besondere Waffe: erst freischalten (Kiste oder Aufgabe), im Training darf sie jeder ausprobieren
    if (WEAPONS[id]?.unlock && !this.free && !weaponUnlocked(id)) {
      const t = unlockTask(id);
      return `Aus Kisten oder ${t.text} (${Math.min(t.goal, stat(t.stat))}/${t.goal})`;
    }
    if (id === 'vest' && p.armor >= ARMOR.points) return 'Schon ausgerüstet';
    if (id === 'helmet' && p.armor >= ARMOR.points && p.helmet) return 'Schon ausgerüstet';
    if (WEAPONS[id]) {
      const def = WEAPONS[id];
      if (def.slot === 'utility') {
        if (inv.utilityCount >= 2) return 'Extra-Slots voll';
      } else if (inv.has(id)) return 'Schon im Besitz';
    }
    if (this.money < this.priceOf(id)) return 'Zu wenig Geld';
    return null;
  }

  buy(id) {
    const g = this.g;
    const reason = this.blockReason(id);
    if (reason) {
      g.audio.play('deny');
      return reason;
    }
    const price = this.priceOf(id);
    this.money -= price;
    this.stats.spent += price;
    const p = g.player;
    const inv = g.weapons.inv;
    if (id === 'vest') {
      this.purchases.push({ id, price, armorBefore: p.armor, helmetBefore: p.helmet });
      p.armor = ARMOR.points;
    } else if (id === 'helmet') {
      this.purchases.push({ id, price, armorBefore: p.armor, helmetBefore: p.helmet });
      p.armor = ARMOR.points;
      p.helmet = true;
    } else {
      const slot = inv.slotFor(id);
      const replaced = inv.slots[slot];
      inv.give(id);
      this.purchases.push({ id, price, slot, replaced });
      g.weapons.onBought(slot);
    }
    g.audio.play('buy');
    g.hud.onMoney(-price);
    return null;
  }

  /** Rückgabe in der Kaufzeit (nur Dinge aus dieser Runde) */
  refund(id) {
    const g = this.g;
    if (!this.canBuy) return false;
    const i = this.purchases.map((x) => x.id).lastIndexOf(id);
    if (i < 0) return false;
    const pur = this.purchases[i];
    const inv = g.weapons.inv;
    const p = g.player;
    if (pur.slot) {
      if (inv.slots[pur.slot]?.id !== id) return false;
      inv.slots[pur.slot] = pur.replaced || null;
      if (inv.current === pur.slot && !inv.slots[pur.slot]) inv.current = inv.bestSlot();
      g.weapons.equip(inv.current, true);
    } else {
      p.armor = pur.armorBefore;
      p.helmet = pur.helmetBefore;
    }
    this.purchases.splice(i, 1);
    this.money += pur.price;
    this.stats.spent -= pur.price;
    g.audio.play('buy');
    g.hud.onMoney(pur.price);
    return true;
  }
}

// Freies Training: keine Runden und keine Zeitgrenze, Geld ohne Ende (alles gratis, überall und
// jederzeit kaufen), die Ersatzmunition geht nicht aus. Klappziele stehen an zufälligen Stellen der
// Karte, einige bewegen sich, und jedes klappt kurz nach dem Umfallen wieder hoch. Wer sich selbst
// erwischt (eigene Granate, eigener Luftschlag), ist nach kurzer Zeit wieder am Startpunkt.
export class Training extends Match {
  constructor(game) {
    super(game);
    this.free = true;
  }

  get roundLabel() {
    return 'Freies Training';
  }

  get canBuy() {
    return this.phase === 'live' && this.g.player.alive;
  }

  get buyTimeLeft() {
    return Infinity;
  }

  reset() {
    super.reset();
    this.money = Infinity;
    this.respawnT = 0;
    // so lange läuft das Training schon (für die Anzeige auf Tab)
    this.time = 0;
  }

  // alles gratis: das Geld bleibt unbegrenzt
  priceOf() {
    return 0;
  }

  addMoney(v) {
    if (v > 0) this.stats.earned += v;
  }

  start() {
    this.reset();
    const g = this.g;
    g.weapons.inv.reset();
    g.player.armor = 0;
    g.player.helmet = false;
    this.round = 1;
    this.phase = 'live';
    this.timer = Infinity;
    this.roundStats = { kills: 0, heads: 0, shots: 0, hits: 0, reward: 0 };
    g.grenades.clear();
    g.airstrikes.clear();
    g.drones.clear();
    g.flight.reset();
    g.heli.reset();
    g.nuke.clear();
    g.targets.clear();
    this._spawn();
    // Standorte, an denen ein Ziel nicht passt, lässt setup aus und nimmt den nächsten
    const spots = shuffle([...g.arena.targetSpots]);
    g.targets.setup(spots, TRAINING.targets, TRAINING.moving, g.player.feet, TRAINING.targetRespawn);
    // Zieldrohnen zum Üben mit den Raketenwerfern (Finns Wunsch vom 11.12.2026)
    g.drones.targets();
    g.audio.play('roundStart');
    g.hud.message('Freies Training', `Keine Zeitgrenze · ${g.hint('buy')}, alles gratis · Ziele klappen wieder hoch`, 3.5);
    g.hud.onWeaponChange();
  }

  _spawn() {
    const g = this.g;
    const p = g.player;
    p.spawn(SPAWN.pos, SPAWN.yaw);
    p.health = 100;
    p.frozen = false;
    g.viewmodel.root.visible = true;
    g.weapons.inv.refillAmmo();
    g.weapons.resetForRound();
  }

  tick(dt) {
    const g = this.g;
    this.time += dt;
    // Ersatzmunition geht nie aus (nachladen muss man trotzdem)
    let refilled = false;
    for (const w of Object.values(g.weapons.inv.slots)) {
      if (w?.def.mag && w.reserve !== w.def.reserve) {
        w.reserve = w.def.reserve;
        refilled = true;
      }
    }
    if (refilled) g.hud.onAmmo();
    // selbst erwischt: kurz warten, dann mit allen Waffen zurück an den Startpunkt (nicht während der
    // Bomber oder Hubschrauber fliegt oder die Explosion zu sehen ist)
    if (!g.player.alive && !g.piloting) {
      this.respawnT += dt;
      if (this.respawnT >= TRAINING.respawn) {
        this.respawnT = 0;
        this._spawn();
        g.hud.message('Weiter geht’s', 'Deine Waffen hast du noch', 1.5);
      }
    }
  }

  onKill(def, head) {
    this.stats.kills++;
    if (head) this.stats.heads++;
    if (this.roundStats) {
      this.roundStats.kills++;
      if (head) this.roundStats.heads++;
    }
    this.g.medals.kill({ def, head });
    const knife = def.slot === 'knife';
    this.g.hud.killfeed({
      weapon: knife ? this.g.viewmodel.knifeSkin : def.id, label: def.slot ? this.g.weaponName(def) : def.name, head,
    });
    if (!KILLERS[def.id] || def.streak) this.addStreak();
    // Aufgabe: Klappziele im Training
    count('targets');
  }

  /** Zieldrohne abgeschossen: zählt wie ein Klappziel für die Abschussserien */
  onTargetDrone() {
    this.stats.kills++;
    if (this.roundStats) this.roundStats.kills++;
    this.g.audio.play('kill');
    this.g.hud.message('Zieldrohne abgeschossen', 'Sie kommt gleich wieder', 1.3);
    this.addStreak();
  }

  // alle Ziele umgelegt, kurz danach geht es am Startpunkt weiter (afterNuke)
  onNukeImpact() {
    const g = this.g;
    let n = 0;
    for (const t of g.targets.standing()) {
      const res = g.targets.damage(t, 999);
      if (res.killed) n++;
    }
    if (n) g.hud.notice(`Die Atombombe hat ${n} Ziele umgelegt`);
    this.stats.nukes = (this.stats.nukes || 0) + 1;
    g.player.frozen = true;
  }

  /** nach der Explosion: zurück am Startpunkt, mit allen Waffen */
  afterNuke() {
    const g = this.g;
    g.nuke.clear();
    g.flight.reset();
    g.heli.reset();
    this._spawn();
    g.hud.message('Weiter geht’s', 'Deine Waffen hast du noch', 1.5);
  }
}
