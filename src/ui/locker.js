import { LOCKER, TASKS, TIERS, cleanLoadout, cleanLooks, isDone, skinOf, stat, streakUnlocked, taskFor, unlockTask, unlocked, weaponUnlocked } from '../game/cosmetics.js';
import { PISTOLS, STREAKS, STREAK_IDS, WEAPONS } from '../config.js';
import { FINISHES } from '../weapons/finishes.js';
import { geld } from '../i18n.js';
import { streakIcon, weaponIcon } from './icons.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NAME = Object.fromEntries(LOCKER.map((l) => [l.id, l.name]));
// so viele Abschüsse braucht eine Serie (Atombombe: im Team mehr)
const killsText = (id) => {
  const k = STREAKS[id].kills;
  return typeof k === 'number' ? `${k} Abschüsse` : `${k.duel} Abschüsse, im Team ${k.team}`;
};

/** Fortschritt einer Aufgabe als Balken mit Zahl */
export function progressHtml(task) {
  const v = Math.min(task.goal, stat(task.stat));
  const pct = Math.round((v / task.goal) * 100);
  return `<div class="prog"><i style="width:${pct}%"></i></div><em>${v} / ${task.goal}</em>`;
}

// Charakter: drei Reiter. "Ausrüstung": zwei Pistolen fürs Kaufmenü und eine Abschussserie, dazu die Skins
// von Figur, Messer und Pistolen. "Skins": alle Waffen mit ihren Skins (freigeschaltete legt ein Klick an,
// gesperrte zeigen ihre Aufgabe). "Alle Aufgaben": alles auf einen Blick. Rechts im Bild dreht sich die
// Vorschau (beim Darüberfahren auch gesperrte Skins).
export class Locker {
  constructor(game, { show, looks, setLooks, loadout, setLoadout }) {
    this.g = game;
    this.show = show;
    this.getLooks = looks;
    this.putLooks = setLooks;
    this.getLoadout = loadout;
    this.putLoadout = setLoadout;
    this.cat = 'natter';
    this.tab = 'loadout';
    // Ausrüstung: was gerade vorne steht (Vorschau und Skins darunter)
    this.focus = 'spieler';
    this.picked = null;
    this.hover = null;
    $('locker-tabs').addEventListener('click', (e) => {
      const v = e.target.closest('[data-v]')?.dataset.v;
      if (!v) return;
      this.tab = v;
      this.picked = this.hover = null;
      this.render();
    });
    $('locker-cats').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      this.cat = b.dataset.cat;
      this.picked = this.hover = null;
      this.render();
    });
    // Skins in beiden Reitern: anklicken legt an, darüberfahren zeigt ihn rechts
    for (const box of [$('locker-skins'), $('lo-skins')]) {
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-skin]');
        if (!b) return;
        const target = this.tab === 'loadout' ? this.focus : this.cat;
        this.picked = b.dataset.skin;
        if (unlocked(target, this.picked)) this._equip(target, this.picked);
        this.render();
      });
      box.addEventListener('pointerover', (e) => {
        const b = e.target.closest('[data-skin]');
        if (!b || b.dataset.skin === this.hover) return;
        this.hover = b.dataset.skin;
        this._preview();
      });
      box.addEventListener('pointerleave', () => {
        this.hover = null;
        this._preview();
      });
    }
    // Ausrüstung: Pistole, Serie oder Aussehen anklicken
    $('locker-loadout').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (!b) return;
      const [kind, id] = b.dataset.pick.split(':');
      this.picked = this.hover = null;
      this.focus = id;
      if (kind === 'pistole') this._takePistol(id);
      else if (kind === 'serie' && streakUnlocked(id)) this._setLoadout({ ...this._loadout(), streak: id });
      this.render();
    });
    // eine Aufgabe in der Übersicht anklicken: zu ihrem Skin springen
    $('locker-tasks').addEventListener('click', (e) => {
      const b = e.target.closest('[data-target]');
      if (!b) return;
      this.tab = 'skins';
      this.cat = b.dataset.target;
      // Aufgabe, die eine Waffe freischaltet: kein Skin, nur die Waffe zeigen
      this.picked = b.dataset.skin === 'waffe' ? null : b.dataset.skin;
      this.render();
    });
  }

  open() {
    this.tab = 'loadout';
    this.focus = 'spieler';
    this.picked = this.hover = null;
    // erst zeigen, dann füllen: die Vorschau gibt es nur bei offenem Bildschirm
    this.show('locker');
    this.render();
  }

  close() {
    this.g.setShowcase(null);
  }

  _loadout() {
    return cleanLoadout(this.getLoadout());
  }

  _setLoadout(l) {
    this.putLoadout(cleanLoadout(l));
  }

  // Pistole ins Kaufmenü: ersetzt die, die schon länger drin ist (es bleiben immer zwei)
  _takePistol(id) {
    const l = this._loadout();
    if (l.pistols.includes(id) || !weaponUnlocked(id)) return;
    this._setLoadout({ ...l, pistols: [l.pistols[1], id] });
  }

  _equip(target, skin) {
    const looks = cleanLooks(this.getLooks(), true);
    if (target === 'spieler') looks.player = skin;
    else if (skin === 'standard') delete looks.weapons[target];
    else looks.weapons[target] = skin;
    this.putLooks(looks);
  }

  render() {
    const looks = cleanLooks(this.getLooks(), true);
    for (const b of $('locker-tabs').children) b.classList.toggle('on', b.dataset.v === this.tab);
    $('locker-loadout').hidden = this.tab !== 'loadout';
    $('locker-body').hidden = this.tab !== 'skins';
    $('locker-tasks').hidden = this.tab !== 'tasks';
    if (this.tab === 'loadout') this._renderLoadout(looks);
    // Kategorien mit Anzahl freigeschalteter Skins
    $('locker-cats').innerHTML = LOCKER.map((l) => {
      const have = l.skins.filter((s) => unlocked(l.id, s)).length;
      return `<button data-cat="${l.id}" class="${l.id === this.cat ? 'on' : ''}">${esc(l.name)}<small>${have} / ${l.skins.length}</small></button>`;
    }).join('');
    $('locker-skins').innerHTML = this._skinsHtml(this.cat, looks, false);
    // alle Aufgaben, offene zuerst
    const rows = [...TASKS].sort((a, b) => Number(isDone(a)) - Number(isDone(b)));
    $('locker-tasks').innerHTML = rows.map((t) => {
      const [target, skin] = t.reward;
      const done = isDone(t);
      return `<button class="trow ${done ? 'done' : ''}" data-target="${target}" data-skin="${skin}">`
        + `<span class="what">${esc(t.text)}</span><span class="rew">${t.weapon ? `Neue Waffe: ${esc(WEAPONS[t.weapon].name)}` : `${esc(NAME[target])}: ${esc(FINISHES[skin].name)}`}</span>`
        + (done ? '<span class="ok">✓ geschafft</span>' : progressHtml(t)) + '</button>';
    }).join('');
    this._preview();
  }

  // Skins einer Waffe (oder der Figur): small = kleine Kacheln für den Reiter Ausrüstung
  _skinsHtml(target, looks, small) {
    const l = LOCKER.find((x) => x.id === target);
    if (!l) return '';
    const worn = skinOf(looks, target);
    return ['standard', ...l.skins].map((skin) => {
      const open = unlocked(target, skin);
      const task = taskFor(target, skin);
      // Skins aus Kisten tragen die Farbe ihrer Seltenheit
      const tier = FINISHES[skin]?.tier;
      const cls = [small ? 'mini' : 'skin', skin === worn ? 'worn' : '', open ? '' : 'locked', skin === this.picked ? 'picked' : '', tier ? `tier-${tier}` : ''].join(' ');
      const label = skin === 'standard' ? (target === 'spieler' ? 'Standard (Teamfarbe)' : 'Standard') : FINISHES[skin].name;
      if (small) {
        const why = open ? (skin === worn ? 'Ausgerüstet' : 'Anklicken zum Ausrüsten') : task ? task.text : 'Nur aus Kisten';
        return `<button data-skin="${skin}" class="${cls}" title="${esc(label)}: ${esc(why)}"><i class="swatch sw-${skin}"></i><b>${esc(label)}</b></button>`;
      }
      let body;
      if (skin === worn) body = '<span class="state">✓ Ausgerüstet</span>';
      else if (open) body = '<span class="state">Anklicken zum Ausrüsten</span>';
      else if (task) body = `<span class="task">${esc(task.text)}</span>${progressHtml(task)}`;
      else body = `<span class="task">Nur aus Kisten</span><span class="tier">${esc(TIERS[tier].name)}</span>`;
      return `<button data-skin="${skin}" class="${cls}"><i class="swatch sw-${skin}"></i><b>${esc(label)}</b>${body}</button>`;
    }).join('');
  }

  // Reiter Ausrüstung: Pistolen, Serie, Aussehen; darunter die Skins dessen, was vorne steht
  _renderLoadout(looks) {
    const l = this._loadout();
    const card = (pick, on, icon, name, sub, extra = '') => `<button data-pick="${pick}" class="lo-card ${on ? 'on' : ''} ${pick.endsWith(`:${this.focus}`) ? 'focus' : ''} ${extra}">`
      + `${icon}<b>${esc(name)}</b><small>${sub}</small>${on ? '<span class="tick">✓</span>' : ''}</button>`;
    $('lo-pistols').innerHTML = PISTOLS.map((id) => {
      const open = weaponUnlocked(id);
      const t = unlockTask(id);
      const sub = open ? `<span>${esc(WEAPONS[id].type)}</span> <span data-roh>${geld(WEAPONS[id].price)}</span>` : `<span>Gesperrt: aus Kisten oder</span> <span>${esc(t.text)}</span>`;
      const skin = skinOf(looks, id);
      return card(`pistole:${id}`, l.pistols.includes(id), `<i class="swatch sw-${skin}">${weaponIcon(id)}</i>`, WEAPONS[id].name, sub, open ? '' : 'locked');
    }).join('');
    // die Atombombe gibt es erst aus einer Kiste (danach für immer)
    $('lo-streak').innerHTML = STREAK_IDS.map((id) => {
      const open = streakUnlocked(id);
      const sub = open ? esc(killsText(id)) : '<span>Gesperrt: nur aus Kisten</span>';
      return card(`serie:${id}`, l.streak === id, `<i class="swatch sw-serie-${id}">${streakIcon(id)}</i>`, STREAKS[id].name, sub, open ? '' : 'locked');
    }).join('');
    $('lo-looks').innerHTML = ['spieler', 'messer'].map((id) => {
      const skin = skinOf(looks, id);
      const name = id === 'spieler' ? 'Figur' : 'Messer';
      const sub = skin === 'standard' ? 'Standard' : FINISHES[skin].name;
      return card(`look:${id}`, false, `<i class="swatch sw-${skin}">${id === 'messer' ? weaponIcon('karambit') : ''}</i>`, name, esc(sub));
    }).join('');
    // Skins dessen, was vorne steht; Serien haben keine, dort steht, was sie tun
    const serie = STREAKS[this.focus];
    $('lo-skin-title').textContent = serie ? STREAKS[this.focus].name : `Skins: ${this.focus === 'spieler' ? 'Figur' : NAME[this.focus]}`;
    $('lo-skins').innerHTML = serie ? `<p class="lo-info">${esc(serie.info)}</p>` : this._skinsHtml(this.focus, looks, true);
  }

  // Vorschau rechts: der Skin unter der Maus, sonst der gewählte, sonst der getragene
  _preview() {
    // nur bei offener Waffenkammer: Mausereignisse der versteckten Liste kommen auch noch nach Esc
    if ($('locker').hidden) return;
    const looks = cleanLooks(this.getLooks(), true);
    const target = this.tab === 'loadout' ? this.focus : this.cat;
    if (STREAKS[target]) {
      this.g.setShowcase({ target });
      $('locker-label').innerHTML = `<span>Abschussserie</span> <b>${esc(STREAKS[target].name)}</b><small>${esc(killsText(target))}</small>`;
      return;
    }
    const skin = this.hover || this.picked || skinOf(looks, target);
    this.g.setShowcase({ target, skin });
    const name = skin === 'standard' ? 'Standard' : FINISHES[skin].name;
    // die Waffe selbst gibt es erst aus einer Kiste oder über ihre Aufgabe
    const task = unlockTask(target);
    const gun = task && !weaponUnlocked(target)
      ? `<small><span>Waffe noch gesperrt: aus Kisten oder</span> <span>${esc(task.text)}</span> <span data-roh>(${Math.min(task.goal, stat(task.stat))}/${task.goal})</span></small>` : '';
    const title = target === 'spieler' ? 'Figur' : NAME[target];
    $('locker-label').innerHTML = `${esc(title)} <b>${esc(name)}</b>${unlocked(target, skin) ? '' : '<small>noch gesperrt</small>'}${gun}`;
  }
}
