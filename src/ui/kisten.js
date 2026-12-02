import {
  CASE, CASE_ITEMS, LOCKER, TIERS, casesOpened, cleanLooks, coins, openCase, ownsCaseItem, rollItem, skinOf, vouchers,
} from '../game/cosmetics.js';
import { STREAKS, WEAPONS } from '../config.js';
import { FINISHES } from '../weapons/finishes.js';
import { locale } from '../i18n.js';
import { streakIcon, weaponIcon } from './icons.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NAME = Object.fromEntries(LOCKER.map((l) => [l.id, l.name]));
const num = (v) => Math.round(v).toLocaleString(locale());
// Inhaltsliste: erst Spezial (Serien und die Waffe), dann die seltenste Stufe zuerst
const TIER_ORDER = ['spezial', ...Object.keys(TIERS).reverse().filter((t) => t !== 'spezial')];

// Die Rolle: so viele Karten laufen durch, die Karte an der Stelle WIN ist der Gewinn
const REEL = { cards: 48, win: 42, dur: 5600 };

// Beschriftung: Skins nach Waffe und Muster, Abschussserien und die Waffe nach ihrem Namen
const head = (i) => (i.kind === 'serie' ? 'Abschussserie' : i.kind === 'waffe' ? 'Neue Waffe' : NAME[i.target]);
const name = (i) => (i.kind === 'serie' ? STREAKS[i.target].name : i.kind === 'waffe' ? WEAPONS[i.target].name : FINISHES[i.skin].name);
const swatchClass = (i) => `swatch sw-${i.kind === 'skin' ? i.skin : `${i.kind}-${i.target}`}`;
const swatchIcon = (i) => (i.kind === 'serie' ? streakIcon(i.target) : i.kind === 'waffe' ? weaponIcon(i.target) : '');

const card = (item, cls = '', n = 0) => `<div class="kcard tier-${item.tier} ${cls}" data-id="${item.id}"${n ? ` data-n="×${n}"` : ''}>`
  + `<i class="${swatchClass(item)}">${swatchIcon(item)}</i><span>${esc(head(item))}</span><b>${esc(name(item))}</b></div>`;

// Kisten: links Münzen, die Kiste mit Preis, die Chancen und der ganze Inhalt; rechts im Bild
// dreht sich die Vorschau (wie in der Waffenkammer). Beim Öffnen läuft eine Rolle mit Karten
// durch und bleibt auf dem Gewinn stehen. Gewürfelt und gespeichert wird schon beim Klick
// (cosmetics.openCase), die Rolle zeigt das Ergebnis nur noch.
export class Kisten {
  /**
   * kontoOffen(): true, wenn es Konten gibt und man nicht angemeldet ist (dann wirbt ein Knopf für
   * das Geschenk fürs Konto); onKonto(): zum Bildschirm "Konto erstellen"
   */
  constructor(game, audio, { show, looks, setLooks, kontoOffen, onKonto, onWeapon }) {
    this.g = game;
    this.audio = audio;
    this.show = show;
    this.getLooks = looks;
    this.putLooks = setLooks;
    this.kontoOffen = kontoOffen;
    this.onWeapon = onWeapon;
    $('btn-kisten-konto').addEventListener('click', () => {
      if (this.back()) onKonto();
    });
    this.roll = null;
    this.result = null;
    // Münzen aus dem laufenden Öffnen (Doppeltes, Jackpot) erst zeigen, wenn die Rolle steht
    this.hold = 0;
    this.hover = null;
    this.picked = null;
    $('btn-kiste-open').addEventListener('click', () => this._open());
    $('btn-roll-again').addEventListener('click', () => this._open());
    $('btn-roll-done').addEventListener('click', () => this._closeRoll());
    $('btn-roll-equip').addEventListener('click', () => this._equip());
    // während die Rolle läuft: ein Klick springt zum Ergebnis
    $('roll-stage').addEventListener('click', () => this._skip());
    const items = $('kisten-items');
    items.addEventListener('click', (e) => {
      const b = e.target.closest('[data-id]');
      if (!b) return;
      this.picked = b.dataset.id;
      this.render();
    });
    items.addEventListener('pointerover', (e) => {
      const b = e.target.closest('[data-id]');
      if (!b || b.dataset.id === this.hover) return;
      this.hover = b.dataset.id;
      this._preview();
    });
    items.addEventListener('pointerleave', () => {
      this.hover = null;
      this._preview();
    });
  }

  open() {
    this.hover = this.picked = null;
    // erst zeigen, dann füllen: die Vorschau gibt es nur bei offenem Bildschirm
    this.show('kisten');
    this.render();
  }

  /** Zurück: erst die Rolle schließen (läuft sie noch, zum Ergebnis springen); true = Bildschirm darf zu */
  back() {
    if (this.roll) {
      this._skip();
      return false;
    }
    if (!$('kiste-roll').hidden) {
      this._closeRoll();
      return false;
    }
    this.g.setShowcase(null);
    return true;
  }

  render() {
    const have = coins() - this.hold;
    $('kisten-coins').textContent = num(have);
    $('kiste-price').textContent = num(CASE.price);
    $('roll-price').textContent = num(CASE.price);
    const enough = have >= CASE.price;
    $('btn-kiste-open').disabled = !enough || !!this.roll;
    $('btn-roll-again').disabled = !enough || !!this.roll;
    $('kiste-need').textContent = enough ? '' : `Noch ${CASE.price - have} Münzen bis zur nächsten Kiste`;
    $('kisten-opened').textContent = num(casesOpened());
    $('btn-kisten-konto').hidden = !this.kontoOffen();
    $('kisten-konto-n').textContent = num(CASE.account);
    $('kisten-odds').innerHTML = Object.entries(TIERS).map(([id, t]) => (
      `<span class="odd tier-${id}"><b>${esc(t.name)}</b><em data-roh>${num(t.chance * 100)} %</em></span>`)).join('');
    // Serien sind zum Verbrauchen da und zählen nicht zur Sammlung
    const items = CASE_ITEMS.filter((i) => i.kind !== 'serie');
    $('kisten-have').textContent = `${items.filter(ownsCaseItem).length} / ${items.length}`;
    const sorted = [...CASE_ITEMS].sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier));
    $('kisten-items').innerHTML = sorted.map((i) => {
      const n = i.kind === 'serie' ? vouchers(i.target) : 0;
      return card(i, `${ownsCaseItem(i) ? 'own' : ''} ${n ? 'ticket' : ''} ${i.id === this.picked ? 'picked' : ''}`, n);
    }).join('');
    this._preview();
  }

  // Vorschau rechts: Karte unter der Maus, sonst die angeklickte, sonst der Gewinn, sonst die Atombombe
  _preview() {
    // nur bei offenen Kisten: Mausereignisse der versteckten Liste kommen auch noch nach Esc
    if ($('kisten').hidden) return;
    const id = this.hover || this.picked;
    const item = (id && CASE_ITEMS.find((i) => i.id === id)) || this.result?.item
      || CASE_ITEMS.find((i) => i.target === 'atombombe');
    this.g.setShowcase({ target: item.target, skin: item.skin });
    $('kisten-label').innerHTML = `<span>${esc(head(item))}</span> <b>${esc(name(item))}</b>`
      + `<small class="tier-${item.tier}">${esc(TIERS[item.tier].name)}</small>`
      + (item.kind === 'serie' ? `<small class="info">${esc(STREAKS[item.target].info)}</small>` : '');
  }

  // ---------- Öffnen ----------

  _open() {
    if (this.roll) return;
    const result = openCase();
    if (!result) {
      this.render();
      return;
    }
    this.audio.init();
    this.audio.play('caseOpen');
    this.result = null;
    this.hover = this.picked = null;
    this.hold = result.refund + result.bonus;
    const el = $('kiste-roll');
    el.hidden = false;
    el.className = 'rolling';
    $('roll-stage').hidden = false;
    $('roll-result').hidden = true;
    $('roll-coins').innerHTML = '';
    const strip = $('roll-strip');
    strip.innerHTML = Array.from({ length: REEL.cards }, (_, i) => card(i === REEL.win ? result.item : rollItem())).join('');
    const first = strip.children[0];
    const step = strip.children[1].offsetLeft - first.offsetLeft || 140;
    const w = first.offsetWidth || 132;
    // der Zeiger bleibt irgendwo auf der Gewinnkarte stehen, nicht immer genau in der Mitte
    const x1 = REEL.win * step + w / 2 + (Math.random() - 0.5) * w * 0.7;
    this.roll = { t0: performance.now(), x0: step * 1.5, x1, step, w, last: -1, tickAt: 0, result };
    // Sicherheit: im Hintergrund kommt kein requestAnimationFrame, das Ergebnis soll trotzdem erscheinen
    this.roll.timer = setTimeout(() => this._skip(), REEL.dur + 600);
    this.render();
    const frame = (now) => {
      if (!this.roll) return;
      this._frame(now);
      if (this.roll) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  _frame(now) {
    const r = this.roll;
    const u = Math.min(1, (now - r.t0) / REEL.dur);
    // schnell los, lange auslaufen
    const x = r.x0 + (r.x1 - r.x0) * (1 - (1 - u) ** 4);
    $('roll-strip').style.transform = `translateX(${-x}px)`;
    // Ticken, wenn die nächste Karte unter den Zeiger kommt
    const idx = Math.floor((x - r.w / 2) / r.step + 0.5);
    if (idx !== r.last) {
      r.last = idx;
      if (now - r.tickAt > 35) {
        r.tickAt = now;
        this.audio.play('caseTick');
      }
    }
    if (u >= 1) this._land();
  }

  _skip() {
    if (!this.roll) return;
    this.roll.t0 = -1e9;
    this._frame(performance.now());
  }

  // Die Rolle steht: Gewinnkarte hervorheben, kurz danach das Ergebnis groß zeigen
  _land() {
    const r = this.roll;
    clearTimeout(r.timer);
    this.roll = null;
    this.result = r.result;
    const { item } = r.result;
    const jackpot = item.tier === 'jackpot';
    $('roll-strip').children[REEL.win].classList.add('win');
    this.audio.play(jackpot ? 'jackpot' : 'caseWin', { tier: item.tier });
    if (jackpot) $('kiste-roll').classList.add('jackpot');
    this.landTimer = setTimeout(() => this._reveal(), jackpot ? 1300 : 800);
  }

  _reveal() {
    const { item, fresh, refund, bonus } = this.result;
    const jackpot = item.tier === 'jackpot';
    this.hold = 0;
    const el = $('kiste-roll');
    el.className = `done tier-${item.tier}${jackpot ? ' jackpot' : ''}`;
    $('roll-stage').hidden = true;
    $('roll-result').hidden = false;
    $('roll-tier').textContent = jackpot ? 'JACKPOT!' : TIERS[item.tier].name;
    $('roll-swatch').className = swatchClass(item);
    $('roll-swatch').innerHTML = swatchIcon(item);
    $('roll-target').textContent = head(item);
    $('roll-name').textContent = name(item);
    const plus = (n) => `<b class="plus" data-roh>+${num(n)}</b> <span>Münzen</span>`;
    let note = fresh ? '<span>Neuer Skin!</span>' : '<span>Schon in deiner Sammlung</span>';
    if (item.kind === 'serie') note = '<span>Einmal einsetzen, ganz ohne Abschüsse: in der Partie mit der Taste für Abschussserien</span>';
    else if (item.kind === 'waffe') {
      note = '<span>Ab jetzt für immer in deiner Ausrüstung (Charakter)</span>';
      this.onWeapon?.(item.target);
    }
    if (refund) note += ` ${plus(refund)}`;
    if (bonus) note += ` ${plus(bonus)}`;
    $('roll-note').innerHTML = note;
    this._equipState();
    if (jackpot) this._coinRain();
    this.render();
  }

  // Knopf "Ausrüsten": zeigt, ob der Gewinn schon getragen wird
  _equipState() {
    const { item } = this.result;
    $('btn-roll-equip').hidden = item.kind !== 'skin';
    if (item.kind !== 'skin') return;
    const worn = skinOf(cleanLooks(this.getLooks(), true), item.target) === item.skin;
    $('btn-roll-equip').disabled = worn;
    $('btn-roll-equip').textContent = worn ? '✓ Ausgerüstet' : 'Ausrüsten';
  }

  _equip() {
    if (!this.result) return;
    const { item } = this.result;
    const looks = cleanLooks(this.getLooks(), true);
    if (item.target === 'spieler') looks.player = item.skin;
    else looks.weapons[item.target] = item.skin;
    this.putLooks(looks);
    this._equipState();
    this._preview();
  }

  // Jackpot: Münzen regnen über den Bildschirm
  _coinRain() {
    let html = '';
    for (let i = 0; i < 44; i++) {
      html += `<i style="left:${(Math.random() * 100).toFixed(1)}%;animation-delay:${(Math.random() * 1.6).toFixed(2)}s;`
        + `animation-duration:${(1.8 + Math.random() * 1.6).toFixed(2)}s;--s:${(0.6 + Math.random() * 0.8).toFixed(2)}"></i>`;
    }
    $('roll-coins').innerHTML = html;
  }

  _closeRoll() {
    clearTimeout(this.landTimer);
    if (this.roll) clearTimeout(this.roll.timer);
    this.roll = null;
    this.hold = 0;
    this.result = null;
    $('kiste-roll').hidden = true;
    $('roll-coins').innerHTML = '';
    this.render();
  }
}
