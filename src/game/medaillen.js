// Medaillen für besondere Abschüsse (seit 23.12.2026): Unter dem Fadenkreuz steht, wen man ausgeschaltet hat, und
// darunter, was daran besonders war. Nur Anzeige und Klang: Geld, Münzen und Serien bleiben, wie sie sind.

const P = {
  stern: '<path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z"/>',
  kopf: '<path d="M12 3a7.5 7.5 0 0 0-7.5 7.5c0 2.6 1.2 4.6 3 5.9V20h9v-3.6c1.8-1.3 3-3.3 3-5.9A7.5 7.5 0 0 0 12 3zM9 9.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zm6 0a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z"/>',
  weit: '<path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 2.2A5.8 5.8 0 1 1 12 17.8 5.8 5.8 0 0 1 12 6.2z"/><path d="M11.1 1.5h1.8v7h-1.8zM11.1 15.5h1.8v7h-1.8zM1.5 11.1h7v1.8h-7zM15.5 11.1h7v1.8h-7z"/>',
  messer: '<path d="M20.5 3.5C15 5 9.5 9.500 7.200 14.200l2.600 2.600C14.500 14.500 19 9 20.500 3.500zM6.300 15.100l-3.300 3.900 2 2 3.900-3.300z"/>',
  rache: '<path d="M12 4a8 8 0 0 1 8 8h-3a5 5 0 0 0-8.700-3.400L11 11.500H3.500V4l2.600 2.500A8 8 0 0 1 12 4zM4.500 14h3a5 5 0 0 0 8.500 1.900L13.500 13.500H20.500V20.500l-2.400-2.300A8 8 0 0 1 4.500 14z"/>',
  herz: '<path d="M12 20.500S3.500 15 3.500 9.300A4.600 4.600 0 0 1 12 6.800a4.600 4.600 0 0 1 8.500 2.500C20.500 15 12 20.500 12 20.500zM6 11h3l1.300-2.500 2.200 5 1.500-2.500H18v-1.400h-4.900l-.6 1-2.200-4.800L8.200 9.600H6z" fill-rule="evenodd"/>',
  kugel: '<path d="M9 21h6v-2.500H9zM9 17.300h6V10c0-3-1.500-6-3-7.500C10.500 4 9 7 9 10z"/>',
  schwung: '<path d="M3 17.500h11.500l5.500-3v3.500l-4 2.500H3zM5 13.800l5-6.300 4 1.500 3.500-3.500 1.700 1.700-4.600 4.800-3.300-1-3.300 4z"/>',
};

const MEDALS = {
  zwei: { name: 'Doppelschlag', icon: 'stern', n: 2, tier: 1 },
  drei: { name: 'Dreifachschlag', icon: 'stern', n: 3, tier: 2 },
  vier: { name: 'Vierfachschlag', icon: 'stern', n: 4, tier: 2 },
  mehr: { name: 'Unaufhaltsam', icon: 'stern', n: 5, tier: 3 },
  erster: { name: 'Erster Abschuss', icon: 'stern', tier: 1 },
  rache: { name: 'Rache', icon: 'rache', tier: 1 },
  kippe: { name: 'Auf der Kippe', icon: 'herz', tier: 2 },
  letzte: { name: 'Letzte Kugel', icon: 'kugel', tier: 2 },
  weit: { name: 'Weitschuss', icon: 'weit', tier: 1 },
  messer: { name: 'Lautlos', icon: 'messer', tier: 2 },
  schwung: { name: 'Mit Schwung', icon: 'schwung', tier: 1 },
  kopf: { name: 'Kopfschuss', icon: 'kopf', tier: 0 },
};

/** so lange (s) nach einem Abschuss zählt der nächste als Mehrfachschlag; so weit (m) für den Weitschuss */
const CHAIN = 4.5;
const FAR = 45;
/** höchstens so viele Medaillen auf einmal zeigen (die wichtigsten zuerst) */
const SHOWN = 3;

export const medalName = (id) => MEDALS[id].name;
export const medalIcon = (id) => {
  const m = MEDALS[id];
  return `<i class="medal m${m.tier}"><svg viewBox="0 0 24 24">${P[m.icon]}</svg>${m.n ? `<em data-roh>${m.n === 5 ? '5+' : m.n}</em>` : ''}</i>`;
};

export class Medals {
  constructor(game) {
    this.g = game;
    this.reset();
  }

  /** neue Partie */
  reset() {
    this.won = {};
    this.killer = null;
    this.round();
  }

  /** neue Runde */
  round() {
    this.chain = 0;
    this.chainUntil = 0;
    this.fresh = true;
  }

  /** irgendwer wurde ausgeschaltet (für „Erster Abschuss“) */
  any() {
    this.fresh = false;
  }

  /** man selbst wurde von by ausgeschaltet */
  died(by) {
    this.killer = by;
    this.chain = 0;
  }

  /** eigener Abschuss. victim: Kennung und name des Opfers, far: Entfernung in m (beide fehlen beim Klappziel) */
  kill({ def, head = false, victim = null, name = null, far = 0 }) {
    const g = this.g;
    const p = g.player;
    const now = g.time;
    this.chain = now < this.chainUntil ? this.chain + 1 : 1;
    this.chainUntil = now + CHAIN;
    const list = [];
    if (this.chain >= 2) list.push(['zwei', 'drei', 'vier', 'mehr'][Math.min(3, this.chain - 2)]);
    if (victim) {
      if (this.fresh && g.match.teamMode) list.push('erster');
      if (this.killer === victim) {
        list.push('rache');
        this.killer = null;
      }
      const gun = !!def.rpm && !g.piloting;
      if (gun && p.alive && p.health <= 20) list.push('kippe');
      const w = g.weapons.inv.active;
      if (gun && def.mag > 1 && w?.def === def && w.mag === 0) list.push('letzte');
      if (gun && far >= FAR) list.push('weit');
      if (def.slot === 'knife') list.push('messer');
      if (gun && (p.sliding || p.slideAmount > 0.4 || !p.onGround)) list.push('schwung');
    }
    if (head) list.push('kopf');
    for (const id of list) this.won[id] = (this.won[id] || 0) + 1;
    if (victim || this.chain >= 2) g.hud.killNote(name, list.slice(0, SHOWN));
    if (this.chain >= 2) g.audio.play('medal', { n: Math.min(5, this.chain), delay: 0.16 });
  }
}
