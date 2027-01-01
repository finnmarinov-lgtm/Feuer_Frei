// Zähler der Erkennungsmarken oben im Hauptmenü (Finns Wunsch vom 27.12.2026; im Code heißt die Währung weiter coins,
// früher waren es Münzen): Wer nach einer Partie ins Hauptmenü zurückkommt, sieht die verdienten Marken aus dem gespielten
// Modus springen und in den Zähler fliegen. Bei jeder zählt er hoch und wackelt, bei der letzten blinkt er. Es bewegen
// sich nur transform und opacity, und nach der letzten Marke ist alles wieder weg.
import { locale } from '../i18n.js';

const MAX = 22;
const ruhig = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export class Muenzen {
  /** stand: () => Marken auf dem Konto; quelle: () => Element, aus dem sie kommen */
  constructor({ chip, zahl, quelle, stand, audio }) {
    Object.assign(this, { chip, zahl, quelle, stand, audio });
    this.offen = 0; // verdient, aber noch nicht gezeigt
    this.flug = null;
    this.ebene = document.createElement('div');
    this.ebene.className = 'muenz-flug';
    this.ebene.setAttribute('aria-hidden', 'true');
    document.body.append(this.ebene);
    this.zeige();
  }

  _schreibe(n) {
    this.zahl.textContent = Math.round(n).toLocaleString(locale());
  }

  /** Stand hinschreiben; was noch nicht hineingeflogen ist, fehlt so lange */
  zeige() {
    if (!this.flug) this._schreibe(Math.max(0, this.stand() - this.offen));
  }

  /** verdiente Marken vormerken: Sie fliegen beim nächsten Mal im Hauptmenü */
  merke(n) {
    this.offen += Math.max(0, n);
  }

  /** Hauptmenü ist zu sehen: vorgemerkte Marken losschicken */
  los() {
    const n = this.offen;
    if (this.flug || !n) return;
    const f = (this.flug = { von: this.stand() - n, n, da: 0, zahl: Math.min(MAX, Math.max(5, Math.round(n / 9))), uhr: 0 });
    this._schreibe(f.von);
    if (ruhig()) {
      f.uhr = setTimeout(() => this._fertig(), 500);
      return;
    }
    // erst das Menü zeigen, dann fliegen
    f.uhr = setTimeout(() => this._wirf(f), 450);
  }

  _wirf(f) {
    const q = this.quelle().getBoundingClientRect(), z = this.chip.querySelector('.coin').getBoundingClientRect();
    const zx = z.left + z.width / 2, zy = z.top + z.height / 2;
    const x0 = q.left + q.width / 2, y0 = q.top + q.height / 2;
    const weit = Math.min(150, window.innerHeight * 0.17);
    for (let i = 0; i < f.zahl; i++) {
      // herausspringen (rundum, etwas nach oben), kurz schweben, dann im Bogen in den Zähler
      const w = Math.random() * Math.PI * 2, r = weit * (0.35 + Math.random() * 0.65);
      const x1 = x0 + Math.cos(w) * r * 1.35, y1 = y0 + Math.sin(w) * r * 0.8 - weit * 0.35;
      const dreh = Math.random() < 0.5 ? 1 : -1;
      const seite = document.createElement('i'), hoehe = document.createElement('i'), marke = document.createElement('i');
      seite.append(hoehe);
      hoehe.append(marke);
      marke.className = 'coin';
      this.ebene.append(seite);
      const zeit = { duration: 980 + Math.random() * 160, delay: i * (520 / f.zahl), fill: 'both' };
      const hoch = 0.36;
      // waagerecht und senkrecht mit verschiedenem Tempo: daraus wird der Bogen
      seite.animate([
        { transform: `translateX(${x0}px)`, opacity: 0, easing: 'cubic-bezier(.15,.8,.35,1)' },
        { opacity: 1, offset: 0.06 },
        { transform: `translateX(${x1}px)`, opacity: 1, offset: hoch, easing: 'cubic-bezier(.6,0,.85,.55)' },
        { transform: `translateX(${zx}px)`, opacity: 1 },
      ], zeit);
      // wie an einer Kette: Sie pendelt aus, dreht sich dabei einmal um sich selbst und hängt am Ende wie im Zähler
      marke.animate([
        { transform: `rotate(${dreh * 34}deg) rotateY(0deg)`, easing: 'ease-in-out' },
        { transform: `rotate(${dreh * -26}deg) rotateY(${dreh * 90}deg)`, offset: 0.25, easing: 'ease-in-out' },
        { transform: `rotate(${dreh * 18}deg) rotateY(${dreh * 190}deg)`, offset: 0.5, easing: 'ease-in-out' },
        { transform: `rotate(${dreh * -9}deg) rotateY(${dreh * 290}deg)`, offset: 0.76, easing: 'ease-in-out' },
        { transform: `rotate(0deg) rotateY(${dreh * 360}deg)` },
      ], zeit);
      hoehe.animate([
        { transform: `translateY(${y0}px) scale(.3)`, easing: 'cubic-bezier(.15,.8,.35,1)' },
        { transform: `translateY(${y1}px) scale(1.2)`, offset: hoch, easing: 'cubic-bezier(.35,.2,.7,1)' },
        { transform: `translateY(${zy}px) scale(.85)` },
      ], zeit).onfinish = () => {
        seite.remove();
        if (this.flug === f) this._landet(f);
      };
    }
  }

  _landet(f) {
    f.da++;
    this._schreibe(f.von + (f.n * f.da) / f.zahl);
    this.audio?.play('muenzeRein', { pitch: 0.95 + 0.3 * (f.da / f.zahl) });
    if (f.da >= f.zahl) {
      this._fertig();
      return;
    }
    const k = f.da % 2 ? 1 : -1;
    this.chip.animate([{ transform: 'none' }, { transform: `rotate(${k * 2.5}deg) scale(1.05)`, offset: 0.35 }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
  }

  _fertig() {
    const n = this.offen;
    this.stopp();
    this.audio?.play('muenzenFertig');
    // Schlusspunkt: kräftig wackeln, zweimal aufblinken, darunter steht kurz, wie viel dazukam
    if (!ruhig()) {
      this.chip.animate([
        { transform: 'none' }, { transform: 'rotate(-6deg) scale(1.14)' }, { transform: 'rotate(5deg) scale(1.12)' },
        { transform: 'rotate(-3deg) scale(1.06)' }, { transform: 'rotate(1.5deg) scale(1.02)' }, { transform: 'none' },
      ], { duration: 620, easing: 'ease-out' });
    }
    this.chip.classList.remove('blinkt');
    void this.chip.offsetWidth;
    this.chip.classList.add('blinkt');
    this.chip.dataset.plus = `+${n.toLocaleString(locale())}`;
  }

  /** Hauptmenü verlassen: nichts fliegt weiter, der Zähler steht auf dem vollen Stand */
  stopp() {
    if (this.flug) clearTimeout(this.flug.uhr);
    if (this.flug) this.offen = 0;
    this.flug = null;
    this.ebene.replaceChildren();
    this.zeige();
  }
}
