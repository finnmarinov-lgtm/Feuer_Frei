import { ROYALE_KEYS, WEAPONS, SLOT_KEYS, itemDef, stackOf } from '../config.js';

// Slots wie in CS: 1 Hauptwaffe, 2 Pistole, 3 Messer, 4 und 5 Extras (Granaten), dazu 6 Raketenwerfer.
// Im Battle Royale stattdessen fünf freie Plätze für alles (Waffen, Werfer, Granaten) auf 1 bis 5 und das Messer
// auf der 6 (Finns Wunsch vom 13.12.2026: „insgesamt nur fünf Sachen mitnehmen können, egal was“). Gleiche
// Granaten (bis ROYALE.stack) und Heilitems (bis ITEMS[…].stack) stapeln sich dort auf einem Platz (count).
export class Inventory {
  constructor() {
    this.slots = {};
    this.royale = false;
    this.keys = SLOT_KEYS;
    this.reset();
  }

  /** Battle Royale an oder aus (royale.js): andere Plätze, danach frisch wie zu Beginn */
  setRoyale(on) {
    on = !!on;
    if (this.royale === on) return;
    this.royale = on;
    this.keys = on ? ROYALE_KEYS : SLOT_KEYS;
    this.slots = {};
    this.reset();
  }

  reset() {
    for (const k of this.keys) this.slots[k] = null;
    this.slots.knife = this._make('messer');
    const pistol = this.royale ? 'b1' : 'secondary';
    this.slots[pistol] = this._make('natter');
    this.current = pistol;
    this.last = 'knife';
  }

  _make(id, count = 1) {
    const def = itemDef(id);
    return { id, def, mag: def.mag ?? 0, reserve: def.reserve ?? 0, count };
  }

  get active() {
    return this.slots[this.current];
  }

  slotFor(id) {
    if (this.royale) return this.keys.find((k) => k !== 'knife' && !this.slots[k]) || null;
    const s = WEAPONS[id].slot;
    if (s !== 'utility') return s;
    if (!this.slots.util1) return 'util1';
    if (!this.slots.util2) return 'util2';
    return null;
  }

  get utilityCount() {
    return (this.slots.util1 ? 1 : 0) + (this.slots.util2 ? 1 : 0);
  }

  /** Legt eine Waffe in ihren Slot, ersetzt ggf. die alte. Gibt den Slot zurück oder null. */
  give(id) {
    const slot = this.slotFor(id);
    if (!slot) return null;
    this.slots[slot] = this._make(id);
    return slot;
  }

  remove(slot) {
    this.slots[slot] = null;
  }

  has(id) {
    return this.keys.some((k) => this.slots[k]?.id === id);
  }

  refillAmmo() {
    for (const k of this.keys) {
      const w = this.slots[k];
      if (w && w.def.mag) {
        w.mag = w.def.mag;
        w.reserve = w.def.reserve;
      }
    }
  }

  /**
   * Battle Royale: wie ein Stück vom Boden (drops.js, { id, count, mag, reserve }) ins Inventar käme:
   * { slot, ammo }  dieselbe Waffe ist schon da, man nimmt ihre Munition (maxed: Vorrat schon voll),
   * { slot, stack } dieselbe Granate mit Platz auf dem Stapel,
   * { slot }        ein freier Platz,
   * { slot, swap }  alles voll: gegen das tauschen, was man in der Hand hat,
   * { full }        alles voll und nur das Messer in der Hand (wie in Fortnite mit der Spitzhacke)
   */
  fit(it) {
    const def = itemDef(it.id);
    const max = stackOf(def);
    for (const k of this.keys) {
      const w = this.slots[k];
      if (k === 'knife' || w?.id !== it.id) continue;
      if (max > 1) {
        if ((w.count ?? 1) < max) return { slot: k, stack: true };
        continue;
      }
      const rounds = (it.mag ?? 0) + (it.reserve ?? 0);
      return { slot: k, ammo: true, maxed: !def.mag || rounds <= 0 || w.reserve >= (def.reserve ?? 0) };
    }
    const free = this.slotFor(it.id);
    if (free) return { slot: free };
    if (this.current === 'knife' || !this.active) return { full: true };
    return { slot: this.current, swap: true };
  }

  /** Stück nach fit() einräumen; it.count sinkt um das Genommene. Liefert beim Tauschen das alte Stück. */
  put(it, how) {
    const w = this.slots[how.slot];
    if (how.ammo) {
      w.reserve = Math.min(w.def.reserve ?? 0, w.reserve + (it.mag ?? 0) + (it.reserve ?? 0));
      it.count = 0;
      return null;
    }
    if (how.stack) {
      const n = Math.min(it.count, stackOf(w.def) - (w.count ?? 1));
      w.count = (w.count ?? 1) + n;
      it.count -= n;
      return null;
    }
    const old = how.swap ? w : null;
    const n = Math.min(it.count, stackOf(itemDef(it.id)));
    const neu = this._make(it.id, n);
    if (neu.def.mag) {
      neu.mag = it.mag ?? neu.mag;
      neu.reserve = it.reserve ?? neu.reserve;
    }
    this.slots[how.slot] = neu;
    it.count -= n;
    return old;
  }

  /** Beste verfügbare Waffe (für nach dem Wurf einer Granate) */
  bestSlot() {
    if (this.royale) {
      const guns = this.keys.filter((k) => k !== 'knife' && ['primary', 'secondary', 'launcher'].includes(this.slots[k]?.def.slot));
      return guns.find((k) => this.slots[k].def.slot === 'primary') || guns[0] || 'knife';
    }
    for (const k of ['primary', 'secondary', 'launcher', 'knife']) if (this.slots[k]) return k;
    return 'knife';
  }

  cycle(dir) {
    const order = this.keys.filter((k) => this.slots[k]);
    const i = order.indexOf(this.current);
    return order[(i + dir + order.length) % order.length];
  }
}
