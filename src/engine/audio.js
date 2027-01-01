import { SATZ, KLANG, SCHLEIFE, SCHLEIFE_AB, MOTOR, UMGEBUNG } from './klaenge.js';

// Alle Geräusche kommen aus Aufnahmen (public/assets/sounds, Herkunft in public/lizenzen/klaenge.txt): Alarm und
// Explosion der Atombombe (eine Aufnahme), das Nachladen, seit 25.12.2026 Schüsse, Explosionen, Schritte und das
// Nachladen der Pistolen (SETS), seit 27.12.2026 auch alles andere (Tabelle in klaenge.js). Bis sie geladen sind (oder
// wenn das Laden scheitert), klingt es wie früher: per WebAudio erzeugt. Nur die Glocke im Uhrturm (sie spielt ein
// Lied), das Pfeifen im Ohr und die Ersatzklänge sind weiter erzeugt.
// Mehrere Fassungen je Geräusch (Name-1 bis Name-n), damit es sich nicht wiederholt: siehe _pick()
const SETS = {
  'schuss-gewehr': 4, 'schuss-natter': 4, 'schuss-kobra': 4, 'schuss-mp': 4,
  'explosion-nah': 3, 'explosion-fern': 3,
  'schritt-beton': 6, 'schritt-holz': 6, 'schritt-kies': 4, 'schritt-gras': 3, 'schritt-schnee': 3,
  ...SATZ,
};
/** Dateiname einer Fassung (1 bis SETS[set]) */
const fileOf = (set, i) => (SETS[set] === 1 ? set : `${set}-${i}`);
// Reihenfolge beim Laden: erst das Menü, dann von jedem Geräusch eine Fassung (danach klingt schon alles nach Aufnahme),
// dann Nachladen, Schleifen und Atombombe, zuletzt die übrigen Fassungen. Auf schwachen Rechnern dauert das einige Sekunden
const MENUE = ['menue-klick', 'menue-zurueck', 'muenzeRein', 'muenzenFertig'];
const SAMPLES = [...new Set([
  ...MENUE.map((n) => fileOf(n, 1)),
  ...Object.keys(SETS).map((n) => fileOf(n, 1)),
  'nachladen', 'pistole-magazin-raus', 'pistole-magazin-rein', 'pistole-verschluss',
  // die Umgebung der Karten kommt erst, wenn man dort spielt (siehe ambience)
  ...Object.keys(SCHLEIFE).filter((n) => !n.startsWith('umgebung')),
  'atom-alarm', 'atom-anlauf', 'atom-knall',
  ...Object.entries(SETS).flatMap(([set, n]) => Array.from({ length: n }, (_, i) => fileOf(set, i + 1))),
])];
// so viele Dateien laden gleichzeitig
const LOADERS = 6;
// Atombombe: alles aus EINER Aufnahme (Finn, 26.12.2026: „nur einen nehmen, am besten den, den ich dir geschickt habe“).
// atom-alarm.mp3 ist ihre Sirene: dreht hoch, hält, läuft aus, dreht wieder hoch; ALARM_LOOP (Sekunden) wiederholt sich
// ohne Naht, solange der Bomber fliegt. atom-anlauf.mp3 sind die 6,6 s vor dem Knall, wie sie in der Aufnahme stehen
// (die Sirene hält, darunter wächst das Grollen): Sie laufen ab dem Abwurf, der Knall (atom-knall.mp3, die Fortsetzung)
// kommt bei FALL_HIT. Vorher lief nach 2,9 s ein kurzes Stück der Sirene schneller und langsamer im Kreis, dazu ein
// Grollen aus einer zweiten Aufnahme: Das klang wie zwei verschiedene Alarme.
const ALARM_LOOP = [1.2, 6.9];
const FALL_HIT = 6.62;
const FALL_FADE = 0.7;
// Ersatz, solange die Aufnahme nicht geladen ist: erzeugte Sirene, die ebenso auf und ab geht. low: tiefster Ton
// (Anteil vom höchsten); rise/top/fall/bottom: Hochdrehen, oben halten, Abbremsen, unten (Sekunden); quiet: so laut
// ist es unten im Vergleich zu oben.
const WAIL = { low: 0.58, rise: 2.0, top: 0.35, fall: 2.1, bottom: 0.15, quiet: 0.6 };

/** Tonhöhe der erzeugten Sirene nach t Sekunden (1 = höchster Ton, WAIL.low = tiefster) */
function wailAt(t) {
  const { low, rise, top, fall } = WAIL;
  let s = t % (rise + top + fall + WAIL.bottom);
  // hochdrehen: erst schnell, oben immer langsamer
  if (s < rise) return low + (1 - low) * (1 - Math.exp((-3.2 * s) / rise)) / (1 - Math.exp(-3.2));
  s -= rise;
  if (s < top) return 1;
  s -= top;
  // abbremsen: Ton sinkt gleichmäßig
  if (s < fall) return Math.exp((Math.log(low) * s) / fall);
  return low;
}

// Glocke im Uhrturm: Jeder Treffer spielt den nächsten Ton von "Jingle Bells" (Refrain, frei von Rechten).
// Den Rhythmus geben die Schüsse vor, die Tonhöhe kommt von selbst (Finns Wunsch vom 02.12.2026). Nach
// JINGLE_PAUSE Sekunden ohne Treffer fängt das Lied von vorne an. Tonart C-Dur: E ist der eigene Ton der Glocke.
const JINGLE = 'EEE EEE EGCDE FFFF FEEEE EDDE DG EEE EEE EGCDE FFFF FEEEE GGFD C'.replace(/ /g, '');
const NOTE = { C: 261.63, D: 293.66, E: 329.63, F: 349.23, G: 392.0 };
const JINGLE_PAUSE = 4;

const GUN = {
  pistol: { crack: 2600, crackDecay: 0.06, body: 950, bodyDecay: 0.12, thump: 150, thumpDecay: 0.07, gain: 0.75, tail: 0.35 },
  heavy: { crack: 1900, crackDecay: 0.09, body: 620, bodyDecay: 0.22, thump: 85, thumpDecay: 0.15, gain: 1.0, tail: 0.7 },
  hornet: { crack: 3500, crackDecay: 0.035, body: 1350, bodyDecay: 0.06, thump: 175, thumpDecay: 0.045, gain: 0.55, tail: 0.2 },
  smg: { crack: 3000, crackDecay: 0.045, body: 1150, bodyDecay: 0.085, thump: 160, thumpDecay: 0.055, gain: 0.62, tail: 0.28 },
  rifle: { crack: 2100, crackDecay: 0.07, body: 720, bodyDecay: 0.16, thump: 105, thumpDecay: 0.1, gain: 0.9, tail: 0.55 },
  sniper: { crack: 1500, crackDecay: 0.11, body: 430, bodyDecay: 0.32, thump: 62, thumpDecay: 0.22, gain: 1.15, tail: 1.1 },
  rifle2: { crack: 2500, crackDecay: 0.06, body: 820, bodyDecay: 0.13, thump: 120, thumpDecay: 0.085, gain: 0.85, tail: 0.5 },
  shotgun: { crack: 1300, crackDecay: 0.1, body: 380, bodyDecay: 0.34, thump: 58, thumpDecay: 0.24, gain: 1.25, tail: 0.95 },
  // Raketenwerfer: dumpfer Schlag, dazu das Fauchen ('rocketLaunch')
  rocket: { crack: 900, crackDecay: 0.12, body: 300, bodyDecay: 0.42, thump: 46, thumpDecay: 0.34, gain: 1.3, tail: 1.3 },
  // MG des Kampfhubschraubers: schwer und dumpf
  chopper: { crack: 1700, crackDecay: 0.08, body: 520, bodyDecay: 0.2, thump: 70, thumpDecay: 0.14, gain: 0.95, tail: 0.75 },
};

// Schuss aus einer Aufnahme: rate = Abspieltempo (unter 1 tiefer und schwerer, über 1 heller und kürzer), len = so
// lange klingt er (Sekunden; bei Dauerfeuer kurz, sonst liegen zu viele übereinander), gain = Lautstärke (mal GUN.gain;
// so gemessen, dass jeder Schuss gut 4 dB über dem früheren erzeugten liegt und die Reihenfolge der Waffen gleich
// bleibt), boom = Anteil des erzeugten tiefen Schlags aus GUN, room = Nachhall der Karte (ROOM) statt des allgemeinen.
// Pistolen und Maschinenpistolen seit 01.01.2027 neu (Finn): trockener Knall, Schlitten, Hülse, jede mit eigenem Klang
const SHOT = {
  pistol: { set: 'schuss-natter', rate: 1, len: 0.6, gain: 0.54, room: true },
  heavy: { set: 'schuss-kobra', rate: 1, len: 0.85, gain: 0.5, boom: 0.13, room: true },
  hornet: { set: 'schuss-mp', rate: 1.2, len: 0.26, gain: 0.65, room: true },
  smg: { set: 'schuss-mp', rate: 1, len: 0.36, gain: 0.68, room: true },
  rifle: { set: 'schuss-gewehr', rate: 1, len: 1.1, gain: 0.67 },
  rifle2: { set: 'schuss-gewehr', rate: 1.13, len: 0.9, gain: 0.65 },
  sniper: { set: 'schuss-gewehr', rate: 0.8, len: 2.3, gain: 0.95, boom: 0.7 },
  shotgun: { set: 'schuss-gewehr', rate: 0.68, len: 1.7, gain: 0.9, boom: 0.9 },
  rocket: { set: 'schuss-rakete', rate: 1, len: 1, gain: 0.7, boom: 0.5 },
  chopper: { set: 'heli-mg', rate: 1, len: 0.42, gain: 0.7, boom: 0.3 },
};

// Nachhall der Karte hinter Pistole und Maschinenpistole: tau = Ausklingen (s), bright/dark = Tiefpass am Anfang und am
// Ende (Hz), echo = [ms, Stärke] einzelne Wände, die man heraushört, gain = Anteil. Draußen kurz und weit, mit einem
// Echo von den Häusern (Hof), den Containern (Hafen) oder den Bergen (Insel), in der Lagerhalle dicht und lang.
const ROOM = {
  hof: { tau: 0.16, bright: 4200, dark: 900, echo: [[64, 0.9], [121, 0.7], [214, 0.45], [330, 0.2]], gain: 0.6 },
  halle: { tau: 0.5, bright: 7000, dark: 1500, echo: [[17, 0.8], [31, 0.8], [52, 0.6], [83, 0.5]], gain: 1.1 },
  hafen: { tau: 0.18, bright: 5200, dark: 1000, echo: [[48, 0.8], [97, 0.9], [178, 0.6], [290, 0.4], [430, 0.2]], gain: 0.6 },
  insel: { tau: 0.2, bright: 2600, dark: 500, echo: [[180, 0.4], [420, 0.5], [690, 0.3]], gain: 0.5 },
};

// Schritte aus Aufnahmen je Untergrund. 'sand' ist der Boden der Karte: Kies, Gras, Beton oder
// Schnee, das sagt Audio.floor (siehe game.js)
const STEP = { stone: 'schritt-beton', bell: 'schritt-beton', wood: 'schritt-holz', kies: 'schritt-kies', gras: 'schritt-gras', schnee: 'schritt-schnee', metal: 'schritt-metall', tank: 'schritt-metall' };
// Lautstärke je Untergrund, gemessen: überall ähnlich laut und nur wenig lauter als die früheren erzeugten Schritte,
// denn wie weit man Schritte hört, gehört zum Spiel
const STEP_GAIN = { 'schritt-beton': 0.17, 'schritt-holz': 0.26, 'schritt-kies': 0.17, 'schritt-gras': 0.42, 'schritt-schnee': 0.11, 'schritt-metall': 0.15 };

// ab hier (Meter) klingt eine Explosion fern: nur noch das Grollen statt des harten Knalls, dazwischen beides
const FAR = [25, 70];
// Lautstärke der Aufnahmen in einer Explosion (Knall, Grollen; big: Bombe und Flugzeug)
const BOOM = { near: 1.6, far: 0.75, bigNear: 1, bigFar: 1 };
// Nachladen der Pistolen: etwas leiser als beim Gewehr (bis 01.01.2027 waren Magazin raus und Verschluss 10 dB leiser)
const PISTOL_GAIN = { raus: 1.6, rein: 1.75, verschluss: 1.3 };
// Einschlag einer Kugel je Material (sonst Stein)
const IMPACT = { stone: 'impactStone', metal: 'impactMetal', tank: 'tankHit', wood: 'impactWood', sand: 'impactSand' };
// Querschläger: nach so vielen Treffern auf Stein oder Metall im Schnitt einer, höchstens alle gap Sekunden
const RICOCHET = { every: { impactStone: 9, impactMetal: 5 }, gap: 0.5 };
// Kugel am Ohr vorbei: höchstens near Meter entfernt, der Schütze mindestens far Meter weg, höchstens alle gap Sekunden
const WHIZZ = { near: 2.6, far: 5, gap: 0.12 };
// Klänge, die es früher nicht gab: Ersatz, solange ihre Aufnahme noch lädt
const REPLACE = { hitVest: 'hitBody', tankBump: 'land', metalBreak: 'metalCrush', zoneWarn: 'beep', muenzenFertig: 'buy' };
// Fassung je Seltenheit (Kisten)
const TIER = { selten: 1, episch: 2, spezial: 3, legendaer: 4 };
// Marken fliegen in den Zähler: höchstens alle gap Sekunden eine, damit nie mehr als sechs zugleich klingen
const COIN_GAP = 0.035;
// Dauerton der Zielerfassung: jeder Aufruf von lockTone verlängert ihn um so viele Sekunden
const LOCK_HOLD = 0.2;
// Lautstärke des Suchkopfs (Knurren beim Suchen, Dauerton bei fester Erfassung) und des drehenden Panzerturms
const SEEKER = { search: 0.085, locked: 0.051 };
const TURRET = { aussen: 0.63, innen: 0.75 };
// Schall ist 343 m/s schnell: Was heranfliegt, klingt höher, was wegfliegt, tiefer (Dopplereffekt)
const SOUND_SPEED = 343;

export class Audio {
  constructor() {
    this.ctx = null;
    this.volume = 0.7;
    this.muted = false;
    // räumlicher Klang mit Ohrform-Filter (rechnet auf schwachen Prozessoren spürbar mit)
    this.hrtf = true;
    // Boden der Karte an einer Stelle: 'kies', 'gras', 'schnee' oder 'stone' (setzt game.js)
    this.floor = () => 'kies';
  }

  init() {
    if (this.ctx) {
      // stumm geschaltet (Notizblock offen, dahinter startet die Partie): stumm bleiben
      if (this.ctx.state === 'suspended' && !this.muted) this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    if (this.muted) ctx.suspend();
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.002;
    comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(1.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    this.reverb.connect(wet).connect(this.master);
    // Dauergeräusche (Motoren, Drohne, Feuer): eigener Regler, in der Pause stumm
    this.loopBus = ctx.createGain();
    this.loopBus.connect(this.master);
    this.loopsOn = true;

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._loadSamples();
  }

  // Aufnahmen einmal laden (zusammen etwa 2,2 MB), ein paar auf einmal
  _loadSamples() {
    this.samples ||= {};
    const rest = SAMPLES.filter((n) => !this.samples[n]);
    const next = () => (rest.length ? this._load(rest.shift()).then(next) : null);
    for (let i = 0; i < LOADERS; i++) next();
  }

  _load(name) {
    return fetch(`${import.meta.env.BASE_URL}assets/sounds/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
      .then((b) => this.ctx.decodeAudioData(b))
      .then((buf) => { this.samples[name] = buf; })
      .catch(() => {});
  }

  /** ist die Aufnahme da? */
  hasSample(name) {
    return !!this.samples?.[name];
  }

  /**
   * eine Fassung aus SETS, nie zweimal dieselbe hintereinander; null, solange noch keine geladen ist. key: wer sie
   * abspielt, damit sich zwei Waffen mit denselben Aufnahmen nicht in die Quere kommen
   */
  _pick(set, key = set) {
    const last = (this._last ||= {});
    const free = [];
    for (let i = 1; i <= SETS[set]; i++) if (this.hasSample(fileOf(set, i))) free.push(fileOf(set, i));
    if (!free.length) return null;
    const other = free.length > 1 ? free.filter((n) => n !== last[key]) : free;
    return (last[key] = other[Math.floor(Math.random() * other.length)]);
  }

  // Manche Browser lassen am Anfang einer MP3 die Stille des Kodierers stehen (bis 50 ms): Schüsse und Schritte kämen
  // zu spät. Deshalb einmal messen, wo der Klang wirklich anfängt.
  _onset(buf) {
    this._onsets ||= new WeakMap();
    let at = this._onsets.get(buf);
    if (at == null) {
      const x = buf.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
      const end = Math.min(x.length, Math.round(buf.sampleRate * 0.06));
      let i = 0;
      while (i < end && Math.abs(x[i]) < peak * 0.01) i++;
      at = i < end ? Math.max(0, i / buf.sampleRate - 0.001) : 0;
      this._onsets.set(buf, at);
    }
    return at;
  }

  // ganze Aufnahme aus SETS ab ihrem Anfang: rate = Abspieltempo, len = höchstens so lange (Sekunden, wie gehört), am
  // Ende über release ausgeblendet
  _hit(dest, t, name, { rate = 1, len = Infinity, gain = 1, release = 0.05 } = {}) {
    const buf = this.samples?.[name];
    if (!buf) return false;
    const ctx = this.ctx;
    const offset = this._onset(buf);
    const dur = Math.min(len, (buf.duration - offset) / rate);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.setValueAtTime(gain, t + Math.max(0, dur - release));
    g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(g).connect(dest);
    src.start(t, offset);
    src.stop(t + dur);
    return true;
  }

  // Abstand vom Ohr (ohne Ort: 0, also bei einem selbst)
  _dist(p) {
    return p && this.lx != null ? Math.hypot(p.x - this.lx, p.y - this.ly, p.z - this.lz) : 0;
  }

  // Explosion aus Aufnahmen: nah der harte Knall mit Grollen darunter, weit weg nur noch das Grollen. big: Bombe,
  // Flugzeug (tiefer und länger); heavy: Granate des Panzers (etwas tiefer)
  _boom(o, t, pos, big, heavy = false) {
    const near = this._pick('explosion-nah');
    const far = big ? (this.hasSample('explosion-fern-1') ? 'explosion-fern-1' : null) : this._pick('explosion-fern');
    if (!near || !far) return false;
    const k = Math.min(1, Math.max(0, (this._dist(pos) - FAR[0]) / (FAR[1] - FAR[0])));
    const pitch = 0.94 + Math.random() * 0.12;
    if (k < 1) this._hit(o, t, near, { rate: (big ? 0.62 : heavy ? 0.74 : 0.88) * pitch, gain: (1 - k) * (big ? BOOM.bigNear : BOOM.near), release: 0.3 });
    this._hit(o, t, far, { rate: (big ? 0.85 : 1) * pitch, len: big ? 6 : 2.6, gain: big ? BOOM.bigFar : BOOM.far * (1 + k), release: big ? 1.5 : 0.8 });
    // tiefer Druck, den kleine Lautsprecher kaum zeigen, Kopfhörer schon
    if (big) this._tone(o, t, { freq: 55, freqEnd: 18, gain: 1.2, attack: 0.01, decay: 1.8 });
    else this._tone(o, t, { freq: 70, freqEnd: 28, gain: 0.9, decay: 0.6 });
    return true;
  }

  // Ausschnitt einer Aufnahme ab Zeit t: offset/duration in Sekunden der Datei, kurze Blenden gegen Knacken
  _sample(dest, t, name, { offset = 0, duration, gain = 1, fade = 0.004 } = {}) {
    const buf = this.samples?.[name];
    if (!buf) return false;
    const ctx = this.ctx;
    const len = Math.max(0.01, Math.min(duration ?? Infinity, buf.duration - offset));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + fade);
    g.gain.setValueAtTime(gain, t + Math.max(fade, len - fade));
    g.gain.linearRampToValueAtTime(0, t + len);
    src.connect(g).connect(dest);
    src.start(t, offset, len);
    return true;
  }

  /**
   * Alarm der Atombombe: heult vom Start des Bombers, bis alarm(false) kommt (Einschlag, Abschuss,
   * Rundenende), spätestens nach max Sekunden (Finns Wunsch vom 04.12.2026); ab dem Abwurf übernimmt alarmFall().
   */
  alarm(on, max = 60) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (!on) {
      const a = this._alarm;
      if (!a) return;
      this._alarm = null;
      a.gain.gain.setTargetAtTime(0, t, 0.08);
      for (const n of a.nodes) n.stop(t + 0.6);
      return;
    }
    if (this._alarm) return;
    const gain = ctx.createGain();
    gain.connect(this._out(null, 1.1, 0.25));
    const me = this._alarm = { gain, nodes: [], siren: null };
    const buf = this.samples?.['atom-alarm'];
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      [src.loopStart, src.loopEnd] = ALARM_LOOP;
      // eigener Regler, damit alarmFall() sie ausblenden kann
      me.siren = ctx.createGain();
      src.connect(me.siren).connect(gain);
      src.start(t);
      me.nodes.push(src);
    } else {
      // Aufnahme (noch) nicht da: zwei Sägezahntöne, Tonhöhe und Lautstärke als Kurve über die ganze Zeit
      const { pitch, level } = this._wailCurves(max);
      const o = ctx.createGain();
      o.gain.setValueAtTime(0.0001, t);
      o.gain.exponentialRampToValueAtTime(0.07, t + 0.5);
      const swell = ctx.createGain();
      swell.gain.setValueCurveAtTime(level, t, max);
      o.connect(swell).connect(gain);
      for (const k of [1, 1.335]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1700;
        osc.frequency.setValueCurveAtTime(pitch.map((p) => 460 * k * p), t, max);
        osc.connect(lp).connect(o);
        osc.start(t);
        me.nodes.push(osc);
      }
    }
    for (const n of me.nodes) n.stop(t + max);
    me.nodes[0].onended = () => { if (this._alarm === me) this._alarm = null; };
  }

  /**
   * Die Bombe fällt, left Sekunden bis zum Einschlag: Die Aufnahme läuft bis zu ihrem Knall durch, die Sirene blendet
   * dafür in sie über. Ohne Aufnahme (oder wenn die erzeugte Sirene läuft) heult der Alarm einfach weiter: false.
   */
  alarmFall(left) {
    const buf = this.samples?.['atom-anlauf'];
    if (!this.ctx || !buf) return false;
    if (!this._alarm) this.alarm(true, left + 5);
    const a = this._alarm;
    if (!a.siren) return false;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    a.siren.gain.setValueAtTime(1, t);
    a.siren.gain.linearRampToValueAtTime(0, t + FALL_FADE);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + FALL_FADE);
    src.connect(g).connect(a.gain);
    src.start(t + Math.max(0, left - FALL_HIT), Math.max(0, FALL_HIT - left));
    a.nodes.push(src);
    return true;
  }

  /** Kurven für die erzeugte Sirene: pitch = Tonhöhe (1 = höchster Ton), level = Lautstärke, 50 Werte pro Sekunde */
  _wailCurves(max) {
    const n = Math.max(2, Math.ceil(max * 50) + 1);
    const pitch = new Float32Array(n);
    const level = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = wailAt((i / (n - 1)) * max);
      pitch[i] = p;
      level[i] = WAIL.quiet + (1 - WAIL.quiet) * ((p - WAIL.low) / (1 - WAIL.low));
    }
    return { pitch, level };
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  /** Sofort stumm (z. B. für den Notizblock) und wieder an */
  mute(on) {
    this.muted = on;
    if (!this.ctx) return;
    if (on) this.ctx.suspend();
    else this.ctx.resume();
  }

  // Innenhof-Hall: frühe Echos an den Wänden plus diffuser Nachhall
  _impulse(duration) {
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const buf = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * 0.5;
      }
      for (const [ms, g] of [[38, 0.7], [71, 0.5], [115, 0.35], [168, 0.22]]) {
        const at = Math.floor((ms + c * 7) * rate / 1000);
        for (let k = 0; k < 240 && at + k < len; k++) ch[at + k] += (Math.random() * 2 - 1) * g * (1 - k / 240);
      }
    }
    return buf;
  }

  /** Nachhall der Karte einrichten (einmal beim Start auf ihr): gerechnet, keine Datei */
  _setRoom(map) {
    this._roomMap = map;
    const r = ROOM[map] || ROOM.hof;
    const ctx = this.ctx;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * Math.max(r.tau * 4.5, r.echo.at(-1)[0] / 1000 + 0.15));
    const buf = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / rate / r.tau) * Math.min(1, i / (rate * 0.006)) * 0.3;
      for (const [ms, g] of r.echo) {
        const at = Math.floor(((ms + c * 5) * rate) / 1000);
        for (let k = 0; k < rate * 0.03 && at + k < len; k++) ch[at + k] += (Math.random() * 2 - 1) * g * Math.exp(-k / rate / 0.007);
      }
      // je später, desto dumpfer: Luft und Wände schlucken die Höhen zuerst
      let y = 0;
      for (let i = 0; i < len; i++) {
        const f = r.dark + (r.bright - r.dark) * Math.exp((-3 * i) / len);
        y += (ch[i] - y) * (1 - Math.exp((-2 * Math.PI * f) / rate));
        ch[i] = y;
      }
    }
    // neuer Knoten statt neuem Inhalt: der Nachhall eines letzten Schusses klingt auf der alten Karte aus
    const gain = ctx.createGain();
    gain.gain.value = r.gain;
    const room = ctx.createConvolver();
    room.buffer = buf;
    room.connect(gain).connect(this.master);
    this.room = room;
  }

  updateListener(pos, forward) {
    if (!this.ctx) return;
    // für die Luftdämpfung ferner Schüsse (_out mit air)
    this.lx = pos.x;
    this.ly = pos.y;
    this.lz = pos.z;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(pos.x, t);
      l.positionY.setValueAtTime(pos.y, t);
      l.positionZ.setValueAtTime(pos.z, t);
      l.forwardX.setValueAtTime(forward.x, t);
      l.forwardY.setValueAtTime(forward.y, t);
      l.forwardZ.setValueAtTime(forward.z, t);
      l.upX.setValueAtTime(0, t);
      l.upY.setValueAtTime(1, t);
      l.upZ.setValueAtTime(0, t);
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  // Ziel-Knoten: mit Position räumlich (HRTF), sonst direkt. reverb = Anteil in den Hall,
  // ref = Abstand, ab dem es leiser wird (Schüsse tragen weiter als Schritte). air: je weiter weg, desto
  // dumpfer (die Luft schluckt die Höhen), so hört man auch die Entfernung.
  _out(position, gain = 1, reverb = 0.5, ref = 2.5, air = false, hall = this.reverb) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = gain;
    let head = g;
    if (position) {
      const p = ctx.createPanner();
      p.panningModel = this.hrtf ? 'HRTF' : 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = ref;
      p.rolloffFactor = 1.1;
      p.maxDistance = 120;
      p.positionX.value = position.x;
      p.positionY.value = position.y;
      p.positionZ.value = position.z;
      if (air && this.lx != null) {
        const d = Math.hypot(position.x - this.lx, position.y - this.ly, position.z - this.lz);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = Math.max(2000, 18000 * Math.exp(-d / 70));
        g.connect(f).connect(p);
      } else {
        g.connect(p);
      }
      head = p;
    }
    head.connect(this.master);
    if (reverb > 0) {
      const r = ctx.createGain();
      r.gain.value = reverb;
      head.connect(r).connect(hall);
    }
    return g;
  }

  _env(gainNode, t0, peak, attack, decay) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + Math.max(attack, 0.001));
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }

  _noise(dest, t0, { type = 'bandpass', freq = 1000, freqEnd, q = 1, gain = 1, attack = 0.001, decay = 0.1 }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + attack + decay);
    f.Q.value = q;
    const g = ctx.createGain();
    this._env(g, t0, gain, attack, decay);
    src.connect(f).connect(g).connect(dest);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + attack + decay + 0.05);
  }

  _tone(dest, t0, { type = 'sine', freq = 440, freqEnd, gain = 0.5, attack = 0.002, decay = 0.2 }) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t0 + attack + decay);
    const g = ctx.createGain();
    this._env(g, t0, gain, attack, decay);
    o.connect(g).connect(dest);
    o.start(t0);
    o.stop(t0 + attack + decay + 0.05);
  }

  // Glocke im Uhrturm: Teiltöne wie bei einer Kirchenglocke (Unteroktave, Grundton, kleine Terz,
  // Quinte, Oktave ...), die tiefen klingen am längsten nach; trägt über die ganze Karte
  /** song: nächster Ton des Lieds (nicht bei der Wiederholung in der Kill-Cam) */
  _bell(pos, vol, t, song = true) {
    const o = this._out(pos, 1.0 * vol, 1.0, 30);
    let f = 330 * (0.985 + Math.random() * 0.03);
    // im Lied klingen die Töne kürzer nach, sonst verschwimmt die Melodie
    let ring = 1;
    if (song) {
      if (t - (this.jingleAt ?? -1e9) > JINGLE_PAUSE) this.jingleI = 0;
      this.jingleAt = t;
      f = NOTE[JINGLE[this.jingleI]];
      this.jingleI = (this.jingleI + 1) % JINGLE.length;
      ring = 0.45;
    }
    for (const [k, gain, decay] of [[0.5, 0.32, 8], [1, 0.5, 6], [1.19, 0.3, 4.5], [1.5, 0.2, 3.4], [2, 0.24, 2.6], [2.52, 0.12, 1.6], [3.01, 0.1, 1.2], [4.1, 0.05, 0.7]]) {
      this._tone(o, t, { freq: f * k, gain, decay: decay * ring });
    }
    this._noise(o, t, { type: 'bandpass', freq: 2600, q: 1.5, gain: 0.6, decay: 0.04 });
  }

  // Rauschen, das gut 40-mal pro Sekunde aufknallt und abklingt (Sägezahn als Lautstärke, so
  // schnell wie die Einschläge), darunter ein tiefes Brummen im selben Takt: "Drrrrrt"
  _cannon(t, dur, pos, vol) {
    const ctx = this.ctx;
    const o = this._out(pos, 2.4 * vol, 1.1, 60);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(1, t + 0.03);
    env.gain.setValueAtTime(1, t + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.22);
    env.connect(o);
    const rate = 40 + Math.random() * 5;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    const am = ctx.createGain();
    am.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.type = 'sawtooth';
    lfo.frequency.value = rate;
    // fallender Sägezahn: jeder Schuss knallt sofort und klingt bis zum nächsten ab
    const depth = ctx.createGain();
    depth.gain.value = -0.5;
    lfo.connect(depth).connect(am.gain);
    src.connect(lp).connect(am).connect(env);
    const growl = ctx.createOscillator();
    growl.type = 'sawtooth';
    growl.frequency.value = rate;
    const glp = ctx.createBiquadFilter();
    glp.type = 'lowpass';
    glp.frequency.value = 340;
    const gg = ctx.createGain();
    gg.gain.value = 0.6;
    growl.connect(glp).connect(gg).connect(env);
    const end = t + dur + 0.3;
    src.start(t, Math.random());
    lfo.start(t);
    growl.start(t);
    src.stop(end);
    lfo.stop(end);
    growl.stop(end);
    // Nachhall über den Hof
    this._noise(o, t + dur, { type: 'lowpass', freq: 700, freqEnd: 150, q: 0.6, gain: 0.45, attack: 0.02, decay: 1.2 });
  }

  /** Dauergeräusche an oder (in der Pause) aus */
  setLoops(on) {
    if (!this.ctx || on === this.loopsOn) return;
    this.loopsOn = on;
    this.loopBus.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05);
  }

  /**
   * Dauergeräusch: 'bomber' (Triebwerke), 'heli' (Kampfhubschrauber), 'drone' (Rotoren), 'rocket' (Raketenmotor),
   * 'tank' (Panzer), 'transport' (C-130), 'wind' (Fahrtwind), 'zone', 'fire' (Flammen). position = Ort in der Welt (sonst
   * sitzt man selbst darin: überall gleich laut), ref = Abstand, ab dem es leiser wird. Liefert { move, set, turn, stop }.
   */
  loop(name, { position = null, ref = 5 } = {}) {
    if (!this.ctx) return null;
    const rec = this._loopSample(name, position, ref);
    if (rec) return rec;
    if (name === 'zone') return null;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    let panner = null;
    let head = out;
    if (position) {
      panner = ctx.createPanner();
      panner.panningModel = this.hrtf ? 'HRTF' : 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = ref;
      panner.rolloffFactor = 1.1;
      panner.positionX.value = position.x;
      panner.positionY.value = position.y;
      panner.positionZ.value = position.z;
      out.connect(panner);
      head = panner;
    }
    head.connect(this.loopBus);
    const nodes = [];
    const noise = (type, freq, q, gain) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(f).connect(g).connect(out);
      src.start(t, Math.random());
      nodes.push(src);
      return { src, f, g };
    };
    const tone = (type, freq, gain) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = gain;
      o.connect(g).connect(out);
      o.start(t);
      nodes.push(o);
      return o;
    };
    let vol = 1;
    const tuned = [];
    // eigene Anpassung an die Drehzahl (Panzer: Ketten nur beim Fahren)
    let extra = null;
    if (name === 'bomber') {
      vol = position ? 1.5 : 0.5;
      noise('lowpass', 210, 0.7, 1.1);
      noise('bandpass', 620, 0.8, 0.28);
      tuned.push([tone('sawtooth', 58, 0.06), 58], [tone('sawtooth', 59.3, 0.06), 59.3], [tone('triangle', 116, 0.08), 116]);
    } else if (name === 'rocket') {
      // Raketenmotor: Fauchen und Rauschen
      vol = 0.9;
      noise('bandpass', 1500, 0.7, 0.8);
      noise('lowpass', 380, 0.8, 0.9);
      noise('highpass', 4200, 0.5, 0.2);
    } else if (name === 'heli') {
      // Kampfhubschrauber: Rotor wummert (die Blätter schlagen gut 18-mal pro Sekunde, das Rauschen schwillt
      // dazu jedes Mal an), darunter das Brummen des Getriebes, darüber das Pfeifen der Turbine
      vol = position ? 1.7 : 0.6;
      const thump = noise('lowpass', 170, 0.9, 1.2);
      const slap = noise('bandpass', 380, 1.1, 0.42);
      const lfo = ctx.createOscillator();
      lfo.type = 'sawtooth';
      lfo.frequency.value = 18.4;
      const d1 = ctx.createGain();
      d1.gain.value = -0.5;
      const d2 = ctx.createGain();
      d2.gain.value = -0.16;
      lfo.connect(d1).connect(thump.g.gain);
      lfo.connect(d2).connect(slap.g.gain);
      lfo.start(t);
      nodes.push(lfo);
      tuned.push([lfo, 18.4]);
      tuned.push([tone('sine', 46, 0.1), 46], [tone('sawtooth', 92, 0.025), 92]);
      tuned.push([tone('triangle', 2350, 0.012), 2350], [tone('triangle', 2380, 0.012), 2380]);
      noise('highpass', 3200, 0.6, 0.05);
    } else if (name === 'tank') {
      // Panzer: tiefer Diesel (die Zündungen pochen gut 30-mal pro Sekunde), darunter Grollen; beim Fahren
      // rasseln die Ketten in Stößen dazu (lauter mit dem Tempo, im Stand still)
      vol = position ? 1.6 : 0.7;
      const knock = noise('lowpass', 150, 0.9, 1.1);
      const lfo = ctx.createOscillator();
      lfo.type = 'sawtooth';
      lfo.frequency.value = 31;
      const d1 = ctx.createGain();
      d1.gain.value = -0.45;
      lfo.connect(d1).connect(knock.g.gain);
      lfo.start(t);
      nodes.push(lfo);
      tuned.push([lfo, 31]);
      tuned.push([tone('sawtooth', 31, 0.07), 31], [tone('sine', 62, 0.08), 62], [tone('triangle', 93, 0.03), 93]);
      noise('bandpass', 420, 0.9, 0.12);
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1250;
      f.Q.value = 1.4;
      const pulse = ctx.createGain();
      pulse.gain.value = 0.5;
      const amt = ctx.createGain();
      amt.gain.value = 0;
      src.connect(f).connect(pulse).connect(amt).connect(out);
      src.start(t, Math.random());
      nodes.push(src);
      const clank = ctx.createOscillator();
      clank.type = 'square';
      clank.frequency.value = 9;
      const d2 = ctx.createGain();
      d2.gain.value = 0.5;
      clank.connect(d2).connect(pulse.gain);
      clank.start(t);
      nodes.push(clank);
      tuned.push([clank, 9]);
      extra = (k, now) => amt.gain.setTargetAtTime(0.55 * Math.max(0, (k - 0.6) / 0.4), now, 0.15);
    } else if (name === 'transport') {
      // C-130 Hercules: vier Turboprops mit je vier Blättern bei 1.020 Umdrehungen pro Minute wie beim echten
      // T56-Triebwerk, die Blätter schlagen also 68-mal pro Sekunde (die Motoren laufen nie ganz gleich, daher die
      // Schwebung); darüber das typische Heulen der Turbinen, darunter das Rauschen der Luft
      vol = position ? 2.2 : 0.8;
      noise('lowpass', 240, 0.7, 1.0);
      noise('bandpass', 700, 0.8, 0.22);
      tuned.push([tone('sawtooth', 68, 0.05), 68], [tone('sawtooth', 68.6, 0.05), 68.6], [tone('triangle', 136, 0.05), 136], [tone('sine', 204, 0.025), 204]);
      tuned.push([tone('triangle', 3600, 0.008), 3600], [tone('triangle', 3630, 0.008), 3630]);
      noise('highpass', 2600, 0.6, 0.06);
    } else if (name === 'wind') {
      // Fahrtwind beim Absprung (set: 1 = Sturzflug, 0 = am Fallschirm): Rauschen, das mit dem Tempo heller und
      // lauter wird, dazu flattert die Kleidung
      vol = 0.9;
      const roar = noise('lowpass', 900, 0.6, 1.0);
      const hiss = noise('bandpass', 2400, 0.7, 0.35);
      const flap = noise('bandpass', 260, 1.2, 0.5);
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 11;
      const depth = ctx.createGain();
      depth.gain.value = 0.3;
      lfo.connect(depth).connect(flap.g.gain);
      lfo.start(t);
      nodes.push(lfo);
      extra = (k, now) => {
        roar.f.frequency.setTargetAtTime(500 + 900 * k, now, 0.3);
        roar.g.gain.setTargetAtTime(0.15 + 0.85 * k, now, 0.3);
        hiss.g.gain.setTargetAtTime(0.05 + 0.4 * k, now, 0.3);
        flap.g.gain.setTargetAtTime(0.12 + 0.45 * k, now, 0.3);
      };
    } else if (name === 'drone') {
      vol = 0.5;
      tuned.push([tone('sawtooth', 182, 0.12), 182], [tone('sawtooth', 187, 0.12), 187], [tone('triangle', 366, 0.12), 366]);
      noise('bandpass', 1900, 1.4, 0.16);
    } else {
      // Feuer: Prasseln aus Rauschen, dessen Lautstärke flackert
      vol = 0.9;
      noise('lowpass', 480, 0.6, 0.7);
      const crackle = noise('bandpass', 2400, 0.9, 0.22);
      const lfo = ctx.createOscillator();
      lfo.type = 'sawtooth';
      lfo.frequency.value = 13.7;
      const depth = ctx.createGain();
      depth.gain.value = 0.2;
      lfo.connect(depth).connect(crackle.g.gain);
      lfo.start(t);
      nodes.push(lfo);
    }
    out.gain.setTargetAtTime(vol, t, 0.25);
    let stopped = false;
    return {
      /** Ort nachführen */
      move: (p) => {
        if (!panner || stopped) return;
        const now = ctx.currentTime;
        panner.positionX.setTargetAtTime(p.x, now, 0.03);
        panner.positionY.setTargetAtTime(p.y, now, 0.03);
        panner.positionZ.setTargetAtTime(p.z, now, 0.03);
      },
      /** Drehzahl (um 0,7 normal): höher und lauter */
      set: (k) => {
        if (stopped) return;
        for (const [o, f] of tuned) o.frequency.setTargetAtTime(f * (0.72 + 0.4 * k), ctx.currentTime, 0.2);
        out.gain.setTargetAtTime(vol * (0.7 + 0.4 * k), ctx.currentTime, 0.2);
        extra?.(k, ctx.currentTime);
      },
      /** Turm dreht sich (nur bei der Aufnahme zu hören) */
      turn: () => {},
      stop: () => {
        if (stopped) return;
        stopped = true;
        const now = ctx.currentTime;
        out.gain.setTargetAtTime(0.0001, now, 0.12);
        for (const n of nodes) n.stop(now + 0.7);
        setTimeout(() => head.disconnect(), 900);
      },
    };
  }

  /** eine Schleife (SCHLEIFE) endlos abspielen: Quelle und Regler, ab Zeit t */
  _ring(name, dest, t, gain, rate) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.samples[name];
    src.loop = true;
    src.loopStart = SCHLEIFE_AB;
    src.loopEnd = SCHLEIFE_AB + SCHLEIFE[name];
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(dest);
    // nicht immer an derselben Stelle: Zwei Hubschrauber liefen sonst im Gleichschritt
    src.start(t, SCHLEIFE_AB + Math.random() * SCHLEIFE[name]);
    return { src, g };
  }

  // Dauergeräusch aus Aufnahmen (MOTOR in klaenge.js); null, solange eine davon fehlt
  _loopSample(name, position, ref) {
    const M = MOTOR[name];
    const seat = position ? 'aussen' : 'innen';
    const parts = M && (M.spuren || M.je[seat]);
    if (!parts || !parts.every(([n]) => this.hasSample(n)) || (M.turm && !this.hasSample(M.turm))) return null;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const vol = M.vol[seat];
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    // Klangfarbe: mit der Entfernung dumpfer (die Luft schluckt die Höhen), beim Fahrtwind mit dem Tempo heller
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = 0.4;
    out.connect(tone);
    let head = tone;
    let panner = null;
    let dist = 0;
    const dull = () => Math.max(700, 18000 * Math.exp(-dist / M.fern));
    if (position) {
      dist = this._dist(position);
      tone.frequency.value = dull();
      panner = ctx.createPanner();
      panner.panningModel = this.hrtf ? 'HRTF' : 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = ref;
      panner.rolloffFactor = 1.1;
      panner.positionX.value = position.x;
      panner.positionY.value = position.y;
      panner.positionZ.value = position.z;
      tone.connect(panner);
      head = panner;
    } else {
      tone.frequency.value = M.hell ? M.hell(M.k) : 20000;
    }
    head.connect(this.loopBus);
    let k = M.k, doppler = 1, movedAt = t, stopped = false;
    const tracks = parts.map(([n, gain, rate]) => ({ gain, rate, ...this._ring(n, out, t, gain(k), rate(k)) }));
    const turret = M.turm ? this._ring(M.turm, out, t, 0, 0.8) : null;
    const pitch = (now) => { for (const x of tracks) x.src.playbackRate.setTargetAtTime(x.rate(k) * doppler, now, 0.15); };
    out.gain.setTargetAtTime(vol, t, 0.25);
    return {
      /** Ort nachführen */
      move: (p) => {
        if (!panner || stopped) return;
        const now = ctx.currentTime;
        panner.positionX.setTargetAtTime(p.x, now, 0.03);
        panner.positionY.setTargetAtTime(p.y, now, 0.03);
        panner.positionZ.setTargetAtTime(p.z, now, 0.03);
        // Klangfarbe und Dopplereffekt: 10-mal pro Sekunde reicht
        const dt = now - movedAt;
        if (dt < 0.1) return;
        const d = this._dist(p);
        const speed = (d - dist) / dt;
        dist = d;
        movedAt = now;
        tone.frequency.setTargetAtTime(dull(), now, 0.1);
        // ein Sprung der Kamera (Kill-Cam) ist keine Bewegung
        doppler = Math.abs(speed) < 300 && dt < 0.5 ? Math.min(1.3, Math.max(0.78, SOUND_SPEED / (SOUND_SPEED + speed))) : 1;
        pitch(now);
      },
      /** Drehzahl (um 0,7 normal) oder Tempo: höher und lauter */
      set: (v) => {
        if (stopped) return;
        k = v;
        const now = ctx.currentTime;
        for (const x of tracks) x.g.gain.setTargetAtTime(x.gain(k), now, 0.2);
        if (M.hell) tone.frequency.setTargetAtTime(M.hell(k), now, 0.2);
        pitch(now);
      },
      /** Turm: v = wie schnell er sich dreht (0 bis 1) */
      turn: (v) => {
        if (stopped || !turret) return;
        const now = ctx.currentTime;
        turret.g.gain.setTargetAtTime(v > 0.02 ? TURRET[seat] * (0.35 + 0.65 * v) : 0, now, v > 0.02 ? 0.05 : 0.09);
        turret.src.playbackRate.setTargetAtTime(0.7 + 0.4 * v, now, 0.12);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        const now = ctx.currentTime;
        out.gain.setTargetAtTime(0.0001, now, 0.12);
        for (const x of tracks) x.src.stop(now + 0.7);
        turret?.src.stop(now + 0.7);
        setTimeout(() => head.disconnect(), 900);
      },
    };
  }

  /**
   * Umgebung der Karte (leise Schleife: Wind, Wasser, Halle): map = MAP.id oder null für aus, level = Anteil (im
   * Flugzeug hört man sie kaum), winter: ohne Vögel und Grillen. Darf in jedem Bild aufgerufen werden.
   */
  ambience(map, level = 1, winter = false) {
    if (!this.ctx) return;
    if (map && map !== this._roomMap) this._setRoom(map);
    const entry = UMGEBUNG[map];
    const now = this.ctx.currentTime;
    const a = this._ambience;
    if (a && a.map === map) {
      const v = entry[1] * level;
      if (Math.abs(v - a.level) > 0.001) {
        a.level = v;
        a.g.gain.setTargetAtTime(v, now, 0.8);
      }
      return;
    }
    if (a) {
      this._ambience = null;
      a.g.gain.setTargetAtTime(0, now, 0.4);
      a.src.stop(now + 2.5);
    }
    if (!entry) return;
    const [name, gain] = entry;
    if (!this.hasSample(name)) {
      this._asked ||= new Set();
      if (this._asked.has(name)) return;
      this._asked.add(name);
      this._load(name);
      return;
    }
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = winter ? 1400 : 20000;
    f.connect(this.loopBus);
    const r = this._ring(name, f, now, 0, 1);
    r.g.gain.setTargetAtTime(gain * level, now, 1.2);
    this._ambience = { map, level: gain * level, ...r };
  }

  /** außerhalb der Zone (Battle Royale): Rauschen und Brummen, solange man draußen ist */
  zone(on) {
    if (!on === !this._zone) return;
    if (on) this._zone = this.loop('zone');
    else {
      this._zone.stop();
      this._zone = null;
    }
  }

  /** Kugel von from nach to: Fliegt sie dicht am Ohr vorbei, zischt es dort */
  passBy(from, to) {
    if (!this.ctx || this.lx == null || this.ctx.currentTime - (this._whizzAt ?? -1) < WHIZZ.gap) return;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < WHIZZ.far) return;
    const along = ((this.lx - from.x) * dx + (this.ly - from.y) * dy + (this.lz - from.z) * dz) / len;
    // sie muss an einem vorbei sein und nicht vorher oder in einem einschlagen
    if (along < WHIZZ.far || along > len - 0.6) return;
    const p = { x: from.x + (dx * along) / len, y: from.y + (dy * along) / len, z: from.z + (dz * along) / len };
    const d = this._dist(p);
    if (d > WHIZZ.near) return;
    this._whizzAt = this.ctx.currentTime;
    this.play('whizz', { position: p, volume: 1 - 0.6 * (d / WHIZZ.near) });
  }

  // Klang aus der Tabelle KLANG abspielen; false, solange die Aufnahme fehlt. set: andere Fassungen als die der
  // Tabelle (genaue Datei), rate: Abspieltempo, len: höchstens so lange
  _record(name, t, pos, vol, { file = null, rate = 1, len = Infinity, release = 0.05 } = {}) {
    const K = KLANG[name];
    const at = file ? (this.hasSample(file) ? file : null) : this._pick(K.set);
    if (!at) return false;
    const o = this._out(K.lokal ? null : pos, vol, K.hall ?? 0, K.ref ?? 2.5, !!K.air);
    return this._hit(o, t, at, { rate: K.fest ? rate : rate * (0.96 + Math.random() * 0.08), len, gain: K.gain, release });
  }

  // Alles, was aus Aufnahmen kommt: true, wenn der Klang läuft (sonst spielt play() den erzeugten)
  _recorded(name, opt, t, pos, vol) {
    switch (name) {
      case 'impact': {
        let s = opt.surface || 'stone';
        if (s === 'bell') return false;
        // der Boden jeder Karte zählt als 'sand': in Halle und Hafen ist er aus Beton
        if (s === 'sand' && this.floor(pos) === 'stone') s = 'stone';
        const key = IMPACT[s] || 'impactStone';
        if (!this._record(key, t, pos, vol)) return false;
        const every = RICOCHET.every[key];
        if (every && Math.random() * every < 1 && t - (this._ricochetAt ?? -1) > RICOCHET.gap) {
          this._ricochetAt = t;
          this._record('ricochet', t + 0.01, pos, vol);
        }
        return true;
      }
      // Tonhöhe über das Abspieltempo: die Aufnahmen sind auf 880 und 2.800 Hz gestimmt
      case 'beep': return this._record(name, t, pos, vol, { rate: (opt.freq || 880) / 880 });
      case 'bombBeep': return this._record(name, t, pos, vol, { rate: (opt.freq || 2800) / 2800 });
      case 'medal': return this._record(name, t, pos, vol, { file: `medaille-${Math.min(5, Math.max(2, opt.n || 2)) - 1}` });
      case 'caseWin': return this._record(name, t, pos, vol, { file: `kiste-gewinn-${TIER[opt.tier] || 1}` });
      // Vorbeiflug: am lautesten nach 2 s der Aufnahme, im Spiel nach gut der Hälfte der Dauer
      case 'jet': return this._record(name, t, pos, vol, { rate: Math.min(1.25, Math.max(0.85, 2 / ((opt.duration || 2.6) * 0.55))) });
      // Marke fliegt in den Zähler (pitch: Tonhöhe, 1 = normal)
      case 'muenzeRein':
        if (t - (this._coinAt ?? -1) < COIN_GAP) return true;
        this._coinAt = t;
        return this._record(name, t, pos, vol, { rate: opt.pitch || 1 });
      case 'lockTone': return this._seeker(t, !!opt.locked, vol);
      default: return !!KLANG[name] && this._record(name, t, pos, vol);
    }
  }

  // Suchkopf der Lenkrakete: knurrt beim Suchen, fester Dauerton, sobald aufgeschaltet
  _seeker(t, locked, vol) {
    if (!locked) {
      if (!this.hasSample('suchkopf-suche')) return false;
      return this._hit(this._out(null, vol, 0), t, 'suchkopf-suche', { gain: SEEKER.search });
    }
    if (!this.hasSample('suchkopf-fest')) return false;
    let s = this._seek;
    if (!s || s.end < t) {
      const o = this._out(null, vol, 0);
      s = this._seek = this._ring('suchkopf-fest', o, t, 0, 1);
      s.g.gain.setTargetAtTime(SEEKER.locked, t, 0.008);
    }
    s.end = t + LOCK_HOLD;
    s.g.gain.cancelScheduledValues(t);
    s.g.gain.setTargetAtTime(SEEKER.locked, t, 0.008);
    s.g.gain.setTargetAtTime(0, s.end - 0.05, 0.012);
    s.src.stop(s.end);
    return true;
  }

  /** Schuss; mit position (Gegner) räumlich und mit mehr Hall */
  shot(profile, position = null) {
    if (!this.ctx) return;
    const p = GUN[profile] || GUN.rifle;
    const t = this.ctx.currentTime;
    const pitch = 0.95 + Math.random() * 0.1;
    // fremde Schüsse: wenig Hall (vorher 1,3), denn der Hall kommt von überall und hat die Richtung zugedeckt
    // (Finn, 14.12.2026: „hören, aus welcher Richtung die Schüsse kommen“), dafür etwas lauter und mit Luftdämpfung
    const s = SHOT[profile];
    const hall = (s?.room && this.room) || this.reverb;
    const out = position ? this._out(position, p.gain * 1.3, 0.55, 14, true, hall) : this._out(null, p.gain, 0.9, 2.5, false, hall);
    const name = s && this._pick(s.set, profile);
    if (name) {
      this._hit(out, t, name, { rate: s.rate * (0.97 + Math.random() * 0.06), len: s.len, gain: s.gain, release: s.len * 0.45 });
      if (s.boom) this._tone(out, t, { type: 'sine', freq: p.thump * 2.2 * pitch, freqEnd: p.thump * 0.6, gain: s.boom, decay: p.thumpDecay });
      return;
    }
    this._noise(out, t, { type: 'bandpass', freq: p.crack * pitch, q: 0.7, gain: 1.0, decay: p.crackDecay });
    this._noise(out, t, { type: 'lowpass', freq: p.body * 2.2 * pitch, freqEnd: p.body * 0.5, q: 0.8, gain: 1.1, decay: p.bodyDecay });
    this._tone(out, t, { type: 'sine', freq: p.thump * 2.2 * pitch, freqEnd: p.thump * 0.6, gain: 1.0, decay: p.thumpDecay });
    this._noise(out, t + 0.012, { type: 'lowpass', freq: 900, freqEnd: 300, q: 0.5, gain: 0.22, attack: 0.02, decay: p.tail });
    this._noise(out, t, { type: 'highpass', freq: 5000, q: 0.5, gain: 0.35, decay: 0.012 });
  }

  play(name, opt = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + (opt.delay || 0);
    const pos = opt.position || null;
    const vol = opt.volume ?? 1;
    if (this._recorded(name, opt, t, pos, vol)) return;
    switch (REPLACE[name] || name) {
      case 'dry': {
        const o = this._out(pos, 0.5 * vol, 0.1);
        this._noise(o, t, { type: 'bandpass', freq: 3200, q: 4, gain: 1, decay: 0.03 });
        break;
      }
      // Nachladen: Finns Aufnahme nur bei Gewehren (opt.rifle), Pistolen haben seit 25.12.2026 eine eigene (earshot)
      case 'magOut': {
        if (opt.rifle && this._sample(this._out(pos, 0.5 * vol, 0.12), t, 'nachladen', { offset: 0.2, duration: 0.4 })) break;
        const o = this._out(pos, 0.45 * vol, 0.15);
        if (!opt.rifle && this._hit(o, t, 'pistole-magazin-raus', { gain: PISTOL_GAIN.raus })) break;
        this._noise(o, t, { type: 'bandpass', freq: 2600, q: 3, gain: 1, decay: 0.03 });
        this._noise(o, t + 0.03, { type: 'bandpass', freq: 1500, q: 2, gain: 0.6, decay: 0.12 });
        break;
      }
      // leeres Magazin fällt auf den Boden: zwei metallische Aufschläge
      case 'magDrop': {
        const o = this._out(pos, 0.35 * vol, 0.25);
        this._noise(o, t, { type: 'bandpass', freq: 2300, q: 4, gain: 0.9, decay: 0.05 });
        this._tone(o, t, { freq: 1650 + Math.random() * 300, gain: 0.12, decay: 0.12 });
        this._noise(o, t + 0.09, { type: 'bandpass', freq: 3100, q: 5, gain: 0.5, decay: 0.04 });
        this._noise(o, t, { type: 'lowpass', freq: 500, q: 1, gain: 0.4, decay: 0.05 });
        break;
      }
      case 'magIn': {
        if (opt.rifle && this._sample(this._out(pos, 0.5 * vol, 0.12), t, 'nachladen', { offset: 0.86, duration: 0.17 })) break;
        const o = this._out(pos, 0.55 * vol, 0.15);
        if (!opt.rifle && this._hit(o, t, 'pistole-magazin-rein', { gain: PISTOL_GAIN.rein })) break;
        this._noise(o, t, { type: 'bandpass', freq: 1800, q: 2, gain: 1, decay: 0.05 });
        this._noise(o, t, { type: 'lowpass', freq: 400, q: 1, gain: 0.8, decay: 0.06 });
        this._tone(o, t, { freq: 2200, gain: 0.08, decay: 0.08 });
        break;
      }
      case 'rack': {
        if (opt.mag && opt.rifle && this._sample(this._out(pos, 0.5 * vol, 0.12), t, 'nachladen', { offset: 1.02, duration: 0.49 })) break;
        const o = this._out(pos, 0.5 * vol, 0.15);
        if (opt.mag && !opt.rifle && this._hit(o, t, 'pistole-verschluss', { gain: PISTOL_GAIN.verschluss })) break;
        this._noise(o, t, { type: 'bandpass', freq: 2200, q: 3, gain: 0.8, decay: 0.04 });
        this._noise(o, t + 0.11, { type: 'bandpass', freq: 2800, q: 3, gain: 1, decay: 0.05 });
        this._tone(o, t + 0.11, { freq: 1900, gain: 0.08, decay: 0.12 });
        break;
      }
      case 'pump': {
        const o = this._out(pos, 0.6 * vol, 0.2);
        this._noise(o, t, { type: 'bandpass', freq: 700, freqEnd: 1400, q: 1.5, gain: 0.7, attack: 0.02, decay: 0.1 });
        this._noise(o, t + 0.1, { type: 'bandpass', freq: 2200, q: 3, gain: 1, decay: 0.05 });
        this._noise(o, t + 0.2, { type: 'bandpass', freq: 1400, freqEnd: 700, q: 1.5, gain: 0.6, attack: 0.02, decay: 0.08 });
        this._noise(o, t + 0.29, { type: 'bandpass', freq: 2600, q: 3, gain: 1, decay: 0.05 });
        this._tone(o, t + 0.29, { freq: 1500, gain: 0.08, decay: 0.12 });
        break;
      }
      case 'shellIn': {
        const o = this._out(pos, 0.45 * vol, 0.1);
        this._noise(o, t, { type: 'bandpass', freq: 1600, q: 2, gain: 0.8, decay: 0.04 });
        this._noise(o, t + 0.05, { type: 'bandpass', freq: 2400, q: 3, gain: 0.7, decay: 0.03 });
        break;
      }
      case 'bolt': {
        const o = this._out(pos, 0.5 * vol, 0.15);
        this._noise(o, t, { type: 'bandpass', freq: 1400, q: 2, gain: 0.6, decay: 0.05 });
        this._noise(o, t + 0.18, { type: 'bandpass', freq: 2400, q: 3, gain: 0.8, decay: 0.06 });
        this._noise(o, t + 0.36, { type: 'bandpass', freq: 2000, q: 3, gain: 0.9, decay: 0.05 });
        this._tone(o, t + 0.36, { freq: 1700, gain: 0.07, decay: 0.12 });
        break;
      }
      case 'draw': {
        const o = this._out(pos, 0.35 * vol, 0.1);
        this._noise(o, t, { type: 'bandpass', freq: 1200, q: 0.6, gain: 0.5, attack: 0.04, decay: 0.16 });
        this._noise(o, t + 0.14, { type: 'bandpass', freq: 2600, q: 3, gain: 0.8, decay: 0.035 });
        break;
      }
      case 'scope': {
        const o = this._out(null, 0.3 * vol, 0.05);
        this._noise(o, t, { type: 'bandpass', freq: 3500, q: 5, gain: 1, decay: 0.03 });
        break;
      }
      case 'step': {
        const s = opt.surface || 'sand';
        const o = this._out(pos, 0.34 * vol, 0.12);
        const set = STEP[s === 'sand' ? this.floor(pos) : s];
        const name = set && this._pick(set);
        if (name) {
          this._hit(o, t, name, { rate: 0.93 + Math.random() * 0.14, gain: STEP_GAIN[set] * (0.85 + Math.random() * 0.3) });
          break;
        }
        if (s === 'metal' || s === 'tank') {
          this._noise(o, t, { type: 'bandpass', freq: 1100, q: 7, gain: 0.8, decay: 0.16 });
          this._noise(o, t, { type: 'bandpass', freq: 2900, q: 9, gain: 0.4, decay: 0.12 });
        } else if (s === 'wood') {
          this._noise(o, t, { type: 'lowpass', freq: 900, q: 2, gain: 0.9, decay: 0.07 });
          this._tone(o, t, { freq: 190, freqEnd: 140, gain: 0.35, decay: 0.08 });
        } else if (s === 'sand') {
          this._noise(o, t, { type: 'lowpass', freq: 1500, q: 0.7, gain: 0.8, decay: 0.06 });
          this._noise(o, t + 0.02, { type: 'bandpass', freq: 3200, q: 1, gain: 0.35, decay: 0.06 });
        } else {
          this._noise(o, t, { type: 'bandpass', freq: 2200, q: 1.2, gain: 0.7, decay: 0.045 });
          this._noise(o, t, { type: 'lowpass', freq: 500, q: 1, gain: 0.5, decay: 0.05 });
        }
        break;
      }
      // Rutschen: Schleifen über den Boden, wird dunkler und leiser
      case 'slide': {
        const o = this._out(pos, 0.42 * vol, 0.12);
        this._noise(o, t, { type: 'lowpass', freq: 2400, freqEnd: 380, q: 0.8, gain: 0.9, attack: 0.03, decay: 0.6 });
        this._noise(o, t, { type: 'bandpass', freq: 3600, freqEnd: 1400, q: 1.1, gain: 0.35, attack: 0.02, decay: 0.45 });
        this._noise(o, t, { type: 'lowpass', freq: 300, q: 1, gain: 0.5, decay: 0.1 });
        break;
      }
      // Hochziehen: Griff an die Kante, Stoff scheuert, Stiefel setzen auf
      case 'mantle': {
        const o = this._out(pos, 0.45 * vol, 0.12);
        this._noise(o, t, { type: 'lowpass', freq: 900, q: 0.8, gain: 0.8, decay: 0.07 });
        this._noise(o, t + 0.08, { type: 'bandpass', freq: 1500, freqEnd: 700, q: 0.8, gain: 0.45, attack: 0.05, decay: 0.24 });
        this._noise(o, t + 0.4, { type: 'lowpass', freq: 420, q: 1, gain: 0.8, decay: 0.09 });
        break;
      }
      case 'land': {
        const o = this._out(pos, 0.5 * vol, 0.15);
        this._noise(o, t, { type: 'lowpass', freq: 350, q: 1, gain: 1, decay: 0.12 });
        this._noise(o, t, { type: 'lowpass', freq: 1500, q: 0.7, gain: 0.4, decay: 0.08 });
        break;
      }
      case 'impact': {
        const s = opt.surface || 'stone';
        if (s === 'bell') {
          this._bell(pos, vol, t, !opt.replay);
          break;
        }
        const o = this._out(pos, 0.35 * vol, 0.2);
        if (s === 'metal') {
          this._tone(o, t, { freq: 2400 + Math.random() * 1200, gain: 0.25, decay: 0.18 });
          this._noise(o, t, { type: 'highpass', freq: 3000, q: 1, gain: 0.8, decay: 0.03 });
        } else if (s === 'wood') {
          this._noise(o, t, { type: 'lowpass', freq: 1200, q: 2, gain: 1, decay: 0.05 });
        } else {
          this._noise(o, t, { type: 'bandpass', freq: 3500, q: 0.8, gain: 1, decay: 0.035 });
          this._noise(o, t, { type: 'lowpass', freq: 700, q: 1, gain: 0.5, decay: 0.06 });
        }
        break;
      }
      case 'ding':
      case 'dingHead': {
        const f = (name === 'dingHead' ? 1350 : 780) * (0.97 + Math.random() * 0.06);
        const o = this._out(pos, 0.55 * vol, 0.5);
        this._tone(o, t, { freq: f, gain: 0.8, decay: 0.55 });
        this._tone(o, t, { freq: f * 2.76, gain: 0.35, decay: 0.3 });
        this._tone(o, t, { freq: f * 5.4, gain: 0.15, decay: 0.15 });
        this._noise(o, t, { type: 'highpass', freq: 4000, q: 1, gain: 0.6, decay: 0.02 });
        if (name === 'dingHead') {
          const u = this._out(null, 0.25 * vol, 0);
          this._tone(u, t + 0.02, { freq: 2600, gain: 0.5, decay: 0.12 });
        }
        break;
      }
      case 'targetUp': {
        const o = this._out(pos, 0.45 * vol, 0.3);
        this._noise(o, t, { type: 'bandpass', freq: 500, freqEnd: 1200, q: 2, gain: 0.5, attack: 0.05, decay: 0.25 });
        this._noise(o, t + 0.3, { type: 'bandpass', freq: 1400, q: 3, gain: 0.9, decay: 0.06 });
        this._tone(o, t + 0.3, { freq: 600, gain: 0.2, decay: 0.2 });
        break;
      }
      case 'targetDown': {
        const o = this._out(pos, 0.6 * vol, 0.4);
        this._tone(o, t + 0.28, { freq: 420, gain: 0.5, decay: 0.45 });
        this._tone(o, t + 0.28, { freq: 1130, gain: 0.25, decay: 0.3 });
        this._noise(o, t + 0.28, { type: 'lowpass', freq: 600, q: 1, gain: 1, decay: 0.15 });
        break;
      }
      case 'swing': {
        const o = this._out(pos, 0.4 * vol, 0.1);
        this._noise(o, t, { type: 'bandpass', freq: 500, freqEnd: 2200, q: 1.5, gain: 0.8, attack: 0.08, decay: 0.14 });
        break;
      }
      // Messer nach dem Hochwerfen wieder gefangen: Klatschen in den Handschuh, leises Klicken
      case 'knifeCatch': {
        const o = this._out(pos, 0.4 * vol, 0.1);
        this._noise(o, t, { type: 'lowpass', freq: 900, q: 1, gain: 0.9, decay: 0.05 });
        this._noise(o, t + 0.01, { type: 'bandpass', freq: 3400, q: 4, gain: 0.5, decay: 0.03 });
        break;
      }
      case 'knifeHit': {
        const o = this._out(pos, 0.7 * vol, 0.3);
        this._noise(o, t, { type: 'lowpass', freq: 800, q: 2, gain: 1, decay: 0.08 });
        this._tone(o, t, { freq: 620, gain: 0.35, decay: 0.3 });
        break;
      }
      case 'pin': {
        const o = this._out(pos, 0.4 * vol, 0.05);
        this._tone(o, t, { freq: 3200, gain: 0.3, decay: 0.06 });
        this._tone(o, t + 0.05, { freq: 4600, gain: 0.25, decay: 0.08 });
        break;
      }
      case 'throw': {
        const o = this._out(pos, 0.4 * vol, 0.1);
        this._noise(o, t, { type: 'bandpass', freq: 400, freqEnd: 1400, q: 1.2, gain: 0.8, attack: 0.05, decay: 0.2 });
        break;
      }
      case 'bounce': {
        const o = this._out(pos, 0.45 * vol, 0.2);
        this._tone(o, t, { freq: 1700 + Math.random() * 500, gain: 0.5, decay: 0.09 });
        this._tone(o, t, { freq: 3300 + Math.random() * 600, gain: 0.3, decay: 0.06 });
        this._noise(o, t, { type: 'lowpass', freq: 900, q: 1, gain: 0.5, decay: 0.04 });
        break;
      }
      case 'explosion': {
        const o = this._out(pos, 1.6 * vol, 1.2);
        if (this._boom(o, t, pos, false, opt.heavy)) break;
        this._noise(o, t, { type: 'lowpass', freq: 1400, freqEnd: 120, q: 0.7, gain: 1.4, decay: 1.4 });
        this._noise(o, t, { type: 'bandpass', freq: 1600, q: 0.6, gain: 1, decay: 0.12 });
        this._tone(o, t, { freq: 70, freqEnd: 28, gain: 1.4, decay: 0.8 });
        this._noise(o, t + 0.15, { type: 'highpass', freq: 2500, q: 0.5, gain: 0.15, attack: 0.1, decay: 0.8 });
        break;
      }
      // Feuerwerk nach dem Sieg: dumpfer Knall, danach Knistern
      case 'firework': {
        const o = this._out(pos, 0.55 * vol, 1, 30);
        this._noise(o, t, { type: 'lowpass', freq: 900, freqEnd: 150, q: 0.7, gain: 1.1, decay: 0.5 });
        this._tone(o, t, { freq: 95, freqEnd: 40, gain: 0.8, decay: 0.3 });
        for (let i = 0; i < 9; i++) this._noise(o, t + 0.25 + Math.random() * 0.8, { type: 'highpass', freq: 3500 + Math.random() * 2500, q: 0.7, gain: 0.16, decay: 0.03 });
        break;
      }
      // Abschuss einer Rakete: Fauchen, das sich entfernt
      case 'rocketLaunch': {
        const o = this._out(pos, 0.9 * vol, 0.6, 14);
        this._noise(o, t, { type: 'bandpass', freq: 500, freqEnd: 2600, q: 0.8, gain: 1, attack: 0.02, decay: 0.55 });
        this._noise(o, t, { type: 'lowpass', freq: 900, freqEnd: 200, q: 0.7, gain: 0.9, decay: 0.7 });
        break;
      }
      // Suchkopf des Habicht: tief beim Suchen, hoch, sobald aufgeschaltet
      case 'lockTone': {
        const o = this._out(null, 0.16 * vol, 0);
        this._tone(o, t, { type: 'square', freq: opt.locked ? 1320 : 880, gain: 0.5, decay: opt.locked ? 0.07 : 0.05 });
        break;
      }
      // Täuschkörper (Kampfhubschrauber): dumpfe Ausstoß-Schläge, paarweise nacheinander, dazu das Zischen der Fackeln
      case 'flare': {
        const o = this._out(pos, 0.8 * vol, 0.6, 14);
        const n = Math.ceil((opt.count || 6) / 2);
        for (let i = 0; i < n; i++) {
          const at = t + i * 0.11;
          this._noise(o, at, { type: 'bandpass', freq: 900, q: 0.9, gain: 0.9, decay: 0.07 });
          this._tone(o, at, { freq: 150, freqEnd: 60, gain: 0.7, decay: 0.1 });
        }
        this._noise(o, t + 0.05, { type: 'highpass', freq: 2800, q: 0.5, gain: 0.3, attack: 0.1, decay: 1.8 });
        break;
      }
      // Absprung aus der Rampe: kurzer Windstoß
      case 'jumpOut': {
        const o = this._out(null, 0.8 * vol, 0);
        this._noise(o, t, { type: 'bandpass', freq: 600, freqEnd: 1800, q: 0.6, gain: 0.9, attack: 0.05, decay: 0.7 });
        this._noise(o, t, { type: 'lowpass', freq: 300, q: 0.7, gain: 0.7, attack: 0.02, decay: 0.5 });
        break;
      }
      // Fallschirm geht auf: Stoff raschelt und flattert aus dem Packsack, dann der Ruck, wenn sich die Kappe füllt
      case 'chute': {
        const o = this._out(pos, 0.9 * vol, 0.2, 10);
        for (let i = 0; i < 7; i++) this._noise(o, t + i * 0.07, { type: 'bandpass', freq: 900 + Math.random() * 900, q: 1.1, gain: 0.45, decay: 0.08 });
        this._noise(o, t + 0.55, { type: 'lowpass', freq: 420, freqEnd: 120, q: 0.9, gain: 1.1, attack: 0.01, decay: 0.35 });
        this._tone(o, t + 0.55, { freq: 110, freqEnd: 55, gain: 0.6, decay: 0.25 });
        break;
      }
      // Kampfhubschrauber: Ein Gegner zielt mit einer Lenkrakete auf einen (Raketenwarner, ruhiger als missileWarn)
      case 'lockWarn': {
        const o = this._out(null, 0.2 * vol, 0);
        for (let i = 0; i < 4; i++) this._tone(o, t + i * 0.26, { type: 'square', freq: 980, gain: 0.5, attack: 0.01, decay: 0.13 });
        break;
      }
      // Kampfhubschrauber abgeschossen: Warnton im Cockpit, hoch und tief im Wechsel, immer tiefer (der Rotor verliert
      // Drehzahl)
      case 'heliAlarm': {
        const o = this._out(null, 0.2 * vol, 0);
        for (let i = 0; i < 12; i++) {
          const f = (i % 2 ? 640 : 900) * (1 - i * 0.02);
          this._tone(o, t + i * 0.19, { type: 'square', freq: f, freqEnd: f * 0.96, gain: 0.5, attack: 0.01, decay: 0.16 });
        }
        break;
      }
      // im Bomber: eine Lenkrakete kommt
      case 'missileWarn': {
        const o = this._out(null, 0.22 * vol, 0);
        for (let i = 0; i < 6; i++) this._tone(o, t + i * 0.16, { type: 'square', freq: i % 2 ? 1500 : 1150, gain: 0.5, decay: 0.08 });
        break;
      }
      case 'flashbang': {
        const o = this._out(pos, 1.3 * vol, 1.0);
        this._noise(o, t, { type: 'highpass', freq: 700, q: 0.6, gain: 1.4, decay: 0.3 });
        this._tone(o, t, { freq: 110, freqEnd: 40, gain: 1, decay: 0.4 });
        break;
      }
      case 'tinnitus': {
        const dur = opt.duration || 2;
        const o = this._out(null, 0.14 * vol, 0);
        this._tone(o, t, { freq: 3520, gain: 1, attack: 0.05, decay: dur });
        this._tone(o, t, { freq: 3585, gain: 0.6, attack: 0.05, decay: dur * 0.8 });
        break;
      }
      case 'smoke': {
        const o = this._out(pos, 0.5 * vol, 0.3);
        this._noise(o, t, { type: 'bandpass', freq: 2600, q: 0.6, gain: 1, attack: 0.08, decay: 3.2 });
        this._noise(o, t, { type: 'lowpass', freq: 500, q: 1, gain: 0.6, decay: 0.3 });
        break;
      }
      // Munitionskiste: Riegel springt auf, Deckel klappt hoch
      case 'ammoLid': {
        const o = this._out(pos, 0.32 * vol, 0.12);
        this._noise(o, t, { type: 'bandpass', freq: 2500, q: 5, gain: 0.8, decay: 0.03 });
        this._tone(o, t, { freq: 1550, gain: 0.07, decay: 0.07 });
        this._noise(o, t + 0.06, { type: 'bandpass', freq: 900, q: 1.5, gain: 0.45, decay: 0.09 });
        break;
      }
      // Munition aus der Kiste: Patronen klimpern, dann rastet ein Magazin ein
      // Heilitems und Schutzplatten (Battle Royale, seit 14.12.2026): Folie aufreißen, Verband angelegt,
      // Klettverschluss der Plattentasche, Platte rastet ein
      case 'healStart': {
        const o = this._out(null, 0.4 * vol, 0.1);
        for (let i = 0; i < 7; i++) {
          this._noise(o, t + i * 0.035 + Math.random() * 0.012, { type: 'bandpass', freq: 3000 + Math.random() * 2500, q: 1.6, gain: 0.55, decay: 0.03 });
        }
        this._noise(o, t + 0.28, { type: 'highpass', freq: 2500, q: 0.7, gain: 0.25, attack: 0.02, decay: 0.25 });
        break;
      }
      case 'healDone': {
        const o = this._out(null, 0.35 * vol, 0.15);
        this._noise(o, t, { type: 'lowpass', freq: 1200, q: 0.7, gain: 0.35, attack: 0.03, decay: 0.18 });
        this._tone(o, t + 0.05, { freq: 660, gain: 0.12, decay: 0.25 });
        this._tone(o, t + 0.16, { freq: 990, gain: 0.12, decay: 0.35 });
        break;
      }
      case 'plateStart': {
        const o = this._out(null, 0.45 * vol, 0.1);
        for (let i = 0; i < 12; i++) {
          this._noise(o, t + i * 0.022 + Math.random() * 0.008, { type: 'bandpass', freq: 1800 + i * 160, q: 2.5, gain: 0.5, decay: 0.02 });
        }
        break;
      }
      case 'plateIn': {
        const o = this._out(null, 0.6 * vol, 0.12);
        this._noise(o, t, { type: 'lowpass', freq: 320, q: 1, gain: 1, decay: 0.09 });
        this._tone(o, t, { freq: 140, freqEnd: 90, gain: 0.3, decay: 0.12 });
        this._noise(o, t + 0.05, { type: 'bandpass', freq: 1300, q: 3, gain: 0.6, decay: 0.05 });
        break;
      }
      case 'ammoPickup': {
        const o = this._out(null, 0.42 * vol, 0.15);
        for (let i = 0; i < 8; i++) {
          const d = 0.015 + i * 0.032 + Math.random() * 0.018;
          this._tone(o, t + d, { type: 'triangle', freq: 2400 + Math.random() * 2200, gain: 0.08, decay: 0.05 + Math.random() * 0.04 });
          this._noise(o, t + d, { type: 'bandpass', freq: 3600 + Math.random() * 1800, q: 6, gain: 0.3, decay: 0.025 });
        }
        this._noise(o, t + 0.31, { type: 'bandpass', freq: 1800, q: 2, gain: 0.9, decay: 0.05 });
        this._noise(o, t + 0.31, { type: 'lowpass', freq: 420, q: 1, gain: 0.7, decay: 0.06 });
        this._tone(o, t + 0.31, { freq: 2200, gain: 0.08, decay: 0.08 });
        break;
      }
      // neue Munitionskiste steht da (nur in der Nähe zu hören): dumpfes Aufsetzen
      case 'ammoBack': {
        const o = this._out(pos, 0.45 * vol, 0.2);
        this._tone(o, t, { type: 'sine', freq: 150, freqEnd: 70, gain: 0.8, decay: 0.14 });
        this._noise(o, t, { type: 'lowpass', freq: 900, q: 1, gain: 0.5, decay: 0.08 });
        this._noise(o, t + 0.04, { type: 'bandpass', freq: 2600, q: 5, gain: 0.25, decay: 0.03 });
        break;
      }
      case 'buy': {
        const o = this._out(null, 0.25 * vol, 0);
        this._tone(o, t, { type: 'triangle', freq: 1320, gain: 0.8, decay: 0.08 });
        this._tone(o, t + 0.07, { type: 'triangle', freq: 1760, gain: 0.8, decay: 0.14 });
        break;
      }
      case 'deny': {
        const o = this._out(null, 0.2 * vol, 0);
        this._tone(o, t, { type: 'square', freq: 170, gain: 0.5, decay: 0.16 });
        break;
      }
      case 'beep': {
        const o = this._out(null, 0.22 * vol, 0);
        this._tone(o, t, { freq: opt.freq || 880, gain: 0.8, decay: 0.12 });
        break;
      }
      case 'roundStart': {
        const o = this._out(null, 0.25 * vol, 0.2);
        this._tone(o, t, { type: 'triangle', freq: 660, gain: 0.8, decay: 0.15 });
        this._tone(o, t + 0.15, { type: 'triangle', freq: 990, gain: 0.8, decay: 0.3 });
        break;
      }
      case 'roundWin': {
        const o = this._out(null, 0.22 * vol, 0.3);
        [523, 659, 784, 1046].forEach((f, i) => this._tone(o, t + i * 0.11, { type: 'triangle', freq: f, gain: 0.8, decay: 0.35 }));
        break;
      }
      case 'roundLose': {
        const o = this._out(null, 0.22 * vol, 0.3);
        [392, 330, 262].forEach((f, i) => this._tone(o, t + i * 0.16, { type: 'triangle', freq: f, gain: 0.8, decay: 0.4 }));
        break;
      }
      case 'hurt': {
        const o = this._out(null, 0.5 * vol, 0.1);
        this._noise(o, t, { type: 'lowpass', freq: 500, q: 1, gain: 1, decay: 0.15 });
        break;
      }
      // Rückmeldung für den Schützen: dumpfer Körpertreffer, heller Helmtreffer
      case 'hitBody': {
        const o = this._out(null, 0.5 * vol, 0.05);
        this._noise(o, t, { type: 'lowpass', freq: 700, q: 1.2, gain: 1, decay: 0.07 });
        this._tone(o, t, { freq: 180, freqEnd: 90, gain: 0.5, decay: 0.08 });
        break;
      }
      // Kopftreffer: lauter, klingender "Dink" wie in CS (Metall mit unharmonischen Obertönen),
      // klar anders als jeder Körpertreffer
      case 'hitHead': {
        const o = this._out(null, 0.75 * vol, 0.25);
        const f = 1900 + Math.random() * 120;
        this._tone(o, t, { type: 'triangle', freq: f, gain: 0.7, decay: 0.34 });
        this._tone(o, t, { freq: f * 2.76, gain: 0.35, decay: 0.22 });
        this._tone(o, t, { freq: f * 4.1, gain: 0.16, decay: 0.12 });
        this._noise(o, t, { type: 'highpass', freq: 5000, q: 0.8, gain: 0.7, decay: 0.025 });
        this._noise(o, t, { type: 'lowpass', freq: 700, q: 1, gain: 0.8, decay: 0.07 });
        break;
      }
      // Abschuss mit Kopftreffer: hervorgehoben, drei helle Töne nach oben und ein Glitzern
      case 'headshotKill': {
        const o = this._out(null, 0.34 * vol, 0.35);
        [1175, 1568, 2349].forEach((f, i) => {
          this._tone(o, t + i * 0.06, { type: 'triangle', freq: f, gain: 0.7, decay: i === 2 ? 0.45 : 0.14 });
          this._tone(o, t + i * 0.06, { freq: f * 2, gain: 0.16, decay: 0.12 });
        });
        this._noise(o, t + 0.12, { type: 'highpass', freq: 6000, q: 0.7, gain: 0.35, attack: 0.02, decay: 0.4 });
        break;
      }
      case 'chat': {
        const o = this._out(null, 0.2 * vol, 0.05);
        this._tone(o, t, { type: 'sine', freq: 1047, gain: 0.7, decay: 0.09 });
        this._tone(o, t + 0.07, { type: 'sine', freq: 1397, gain: 0.6, decay: 0.12 });
        break;
      }
      // Markierung eines Mitspielers: helles Klingen nach oben; Gegner: zweimal kurz und drängender
      case 'ping': {
        const o = this._out(null, 0.22 * vol, 0.05);
        this._tone(o, t, { type: 'triangle', freq: 1568, gain: 0.7, decay: 0.08 });
        this._tone(o, t + 0.06, { type: 'triangle', freq: 2093, gain: 0.6, decay: 0.18 });
        break;
      }
      case 'pingFoe': {
        const o = this._out(null, 0.22 * vol, 0.05);
        for (const d of [0, 0.11]) {
          this._tone(o, t + d, { type: 'square', freq: 1319, gain: 0.3, decay: 0.07 });
          this._tone(o, t + d, { type: 'sine', freq: 2637, gain: 0.25, decay: 0.08 });
        }
        break;
      }
      // Treffer auf einen Gegner mit Spawn-Schutz: heller, abprallender Klang
      case 'shield': {
        const o = this._out(null, 0.3 * vol, 0.1);
        this._tone(o, t, { type: 'triangle', freq: 1900, freqEnd: 1300, gain: 0.6, decay: 0.12 });
        this._noise(o, t, { type: 'highpass', freq: 5000, q: 1, gain: 0.3, decay: 0.03 });
        break;
      }
      // Weste zerbricht: harte Platte knackt, Splitter rieseln nach
      // mobile Deckung: aufklappen und einrasten, umfallen
      case 'coverUp': {
        const o = this._out(null, 0.6 * vol, 0.15);
        for (const [d, f] of [[0, 900], [0.09, 1250]]) this._noise(o, t + d, { type: 'bandpass', freq: f, q: 2.5, gain: 0.8, decay: 0.05 });
        this._noise(o, t + 0.17, { type: 'lowpass', freq: 380, q: 1, gain: 1, decay: 0.12 });
        this._tone(o, t + 0.17, { type: 'triangle', freq: 210, freqEnd: 120, gain: 0.4, decay: 0.14 });
        break;
      }
      case 'coverFall': {
        const o = this._out(opt.position, 0.9 * vol, 0.25);
        this._noise(o, t, { type: 'bandpass', freq: 1500, freqEnd: 600, q: 1, gain: 0.6, decay: 0.12 });
        this._noise(o, t + 0.42, { type: 'lowpass', freq: 420, q: 0.8, gain: 1.2, decay: 0.22 });
        this._tone(o, t + 0.42, { type: 'triangle', freq: 260, freqEnd: 90, gain: 0.5, decay: 0.2 });
        break;
      }
      case 'vestBreak': {
        const o = this._out(null, 0.42 * vol, 0.12);
        this._noise(o, t, { type: 'bandpass', freq: 1700, freqEnd: 700, q: 1.2, gain: 1, decay: 0.09 });
        this._tone(o, t, { type: 'triangle', freq: 620, freqEnd: 240, gain: 0.5, decay: 0.1 });
        for (let i = 0; i < 4; i++) this._noise(o, t + 0.05 + i * 0.035, { type: 'highpass', freq: 3800 + i * 500, q: 1, gain: 0.32 - i * 0.05, decay: 0.03 });
        break;
      }
      // Mehrfachschlag: kurzer Aufstieg, mit jedem weiteren Abschuss (n) ein Ton höher
      case 'medal': {
        const o = this._out(null, 0.26 * vol, 0.2);
        const n = opt.n || 2;
        for (let i = 0; i < n; i++) {
          this._tone(o, t + i * 0.055, { type: 'triangle', freq: 660 * Math.pow(2, [0, 4, 7, 12, 16][i] / 12), gain: 0.55, decay: i === n - 1 ? 0.35 : 0.09 });
        }
        break;
      }
      case 'kill': {
        const o = this._out(null, 0.3 * vol, 0.1);
        this._tone(o, t, { type: 'triangle', freq: 880, gain: 0.7, decay: 0.12 });
        this._tone(o, t + 0.09, { type: 'triangle', freq: 1320, gain: 0.7, decay: 0.2 });
        break;
      }
      // ---------- Bombe ----------
      // Tastendruck beim Legen (auch beim Gegner zu hören)
      case 'plantKey': {
        const o = this._out(pos, 0.35 * vol, 0.1, 3);
        this._noise(o, t, { type: 'bandpass', freq: 2600, q: 5, gain: 0.7, decay: 0.02 });
        this._tone(o, t + 0.01, { type: 'square', freq: 1800 + Math.random() * 400, gain: 0.12, decay: 0.07 });
        break;
      }
      case 'bombBeep': {
        const o = this._out(pos, 0.5 * vol, 0.25, 6);
        this._tone(o, t, { type: 'sine', freq: opt.freq || 2800, gain: 0.8, decay: 0.08 });
        this._tone(o, t, { type: 'square', freq: (opt.freq || 2800) / 2, gain: 0.05, decay: 0.06 });
        break;
      }
      case 'bombPlanted': {
        const o = this._out(null, 0.3 * vol, 0.2);
        [988, 988, 1318].forEach((f, i) => this._tone(o, t + i * 0.12, { type: 'square', freq: f, gain: 0.35, decay: 0.09 }));
        this._tone(o, t + 0.36, { type: 'triangle', freq: 660, gain: 0.7, decay: 0.45 });
        break;
      }
      case 'defuseTick': {
        const o = this._out(pos, 0.4 * vol, 0.1, 3);
        this._noise(o, t, { type: 'bandpass', freq: 3200, q: 6, gain: 0.8, decay: 0.025 });
        this._noise(o, t + 0.04, { type: 'bandpass', freq: 1900, q: 4, gain: 0.4, decay: 0.03 });
        break;
      }
      // goldene Banane taucht auf: aufsteigendes Glitzern mit hellem Glockenton
      case 'bananaSpawn': {
        const o = this._out(null, 0.28 * vol, 0.35);
        [784, 988, 1175, 1568, 1976].forEach((f, i) => this._tone(o, t + i * 0.07, { type: 'triangle', freq: f, gain: 0.6, decay: 0.35 }));
        this._tone(o, t + 0.38, { type: 'sine', freq: 2637, gain: 0.5, attack: 0.01, decay: 1.1 });
        break;
      }
      // goldene Banane eingesammelt: Münz-Klang, zwei Töne nach oben
      case 'banana': {
        const o = this._out(null, 0.32 * vol, 0.25);
        this._tone(o, t, { type: 'square', freq: 988, gain: 0.35, decay: 0.08 });
        this._tone(o, t + 0.08, { type: 'square', freq: 1319, gain: 0.35, decay: 0.5 });
        this._tone(o, t + 0.08, { type: 'triangle', freq: 2637, gain: 0.3, decay: 0.6 });
        break;
      }
      case 'bombDefused': {
        const o = this._out(pos, 0.5 * vol, 0.3, 8);
        this._tone(o, t, { type: 'sine', freq: 1500, freqEnd: 260, gain: 0.6, attack: 0.01, decay: 0.7 });
        this._noise(o, t, { type: 'bandpass', freq: 2400, q: 3, gain: 0.8, decay: 0.05 });
        break;
      }
      case 'bombExplode': {
        const o = this._out(pos, 2.4 * vol, 1.6, 30);
        if (this._boom(o, t, pos, true)) break;
        this._noise(o, t, { type: 'lowpass', freq: 1100, freqEnd: 50, q: 0.7, gain: 1.6, attack: 0.005, decay: 3.2 });
        this._noise(o, t, { type: 'bandpass', freq: 1400, q: 0.5, gain: 1.2, decay: 0.2 });
        this._tone(o, t, { freq: 55, freqEnd: 18, gain: 1.8, attack: 0.01, decay: 2.2 });
        this._noise(o, t + 0.3, { type: 'highpass', freq: 2200, q: 0.5, gain: 0.2, attack: 0.2, decay: 2.4 });
        break;
      }
      // ---------- Luftschlag ----------
      case 'specialReady': {
        const o = this._out(null, 0.22 * vol, 0.2);
        [660, 880, 1320].forEach((f, i) => this._tone(o, t + i * 0.09, { type: 'triangle', freq: f, gain: 0.8, decay: 0.3 }));
        break;
      }
      // Funkspruch: kurzes Rauschen, dann Bestätigungston
      case 'radio': {
        const o = this._out(null, 0.3 * vol, 0.05);
        this._noise(o, t, { type: 'bandpass', freq: 1800, q: 0.8, gain: 0.6, attack: 0.01, decay: 0.25 });
        this._tone(o, t + 0.28, { type: 'square', freq: 1046, gain: 0.25, decay: 0.12 });
        this._tone(o, t + 0.42, { type: 'square', freq: 1568, gain: 0.25, decay: 0.16 });
        break;
      }
      // Warnung im Zielgebiet: schnelles Piepen
      case 'airWarn': {
        const o = this._out(null, 0.2 * vol, 0);
        for (let i = 0; i < 6; i++) this._tone(o, t + i * 0.16, { type: 'square', freq: i % 2 ? 740 : 988, gain: 0.5, decay: 0.1 });
        break;
      }
      // Überflug: anschwellendes Dröhnen, das am höchsten Punkt vorbeizieht
      case 'jet': {
        const dur = opt.duration || 2.6;
        const o = this._out(null, 0.9 * vol, 0.6);
        this._noise(o, t, { type: 'bandpass', freq: 260, freqEnd: 900, q: 0.6, gain: 1, attack: dur * 0.55, decay: dur * 0.45 });
        this._noise(o, t, { type: 'lowpass', freq: 500, freqEnd: 120, q: 0.7, gain: 0.8, attack: dur * 0.6, decay: dur * 0.6 });
        this._tone(o, t, { type: 'sawtooth', freq: 150, freqEnd: 95, gain: 0.05, attack: dur * 0.55, decay: dur * 0.4 });
        break;
      }
      // Bordkanone: so schnelle Schussfolge, dass sie zu einem ratternden "Drrrrrt" verschwimmt
      case 'cannon': {
        this._cannon(t, opt.duration || 1.2, pos, vol);
        break;
      }
      // Granate der Bordkanone schlägt ein: harter Knall mit dumpfem Nachdröhnen
      case 'cannonHit': {
        const o = this._out(pos, 0.9 * vol, 0.6, 8);
        this._noise(o, t, { type: 'bandpass', freq: 1500 + Math.random() * 400, q: 0.7, gain: 1, decay: 0.07 });
        this._noise(o, t, { type: 'lowpass', freq: 650, freqEnd: 120, q: 0.8, gain: 1, decay: 0.28 });
        this._tone(o, t, { freq: 95, freqEnd: 40, gain: 0.7, decay: 0.18 });
        break;
      }
      // ---------- Panzer ----------
      // Kanone: harter Knall mit tiefem Wumms und langem Nachhall
      case 'tankFire': {
        const o = this._out(pos, 2.2 * vol, 1.2, 40);
        this._noise(o, t, { type: 'bandpass', freq: 900, q: 0.6, gain: 1, decay: 0.09 });
        this._noise(o, t, { type: 'lowpass', freq: 520, freqEnd: 90, q: 0.8, gain: 1.3, decay: 0.55 });
        this._tone(o, t, { type: 'sine', freq: 70, freqEnd: 28, gain: 1.2, decay: 0.45 });
        this._noise(o, t + 0.05, { type: 'lowpass', freq: 600, freqEnd: 140, q: 0.5, gain: 0.5, attack: 0.03, decay: 1.6 });
        break;
      }
      // Kugel prallt an der Panzerung ab: helles Klingen
      case 'tankHit': {
        const o = this._out(pos, 0.55 * vol, 0.25, 6);
        this._tone(o, t, { type: 'triangle', freq: 1900 + Math.random() * 500, freqEnd: 1300, gain: 0.5, decay: 0.12 });
        this._noise(o, t, { type: 'bandpass', freq: 3800, q: 2.5, gain: 0.6, decay: 0.04 });
        break;
      }
      // Luke: schweres Metall schlägt zu
      case 'tankHatch': {
        const o = this._out(pos, 0.6 * vol, 0.3, 4);
        this._noise(o, t, { type: 'bandpass', freq: 700, q: 3, gain: 0.9, decay: 0.12 });
        this._tone(o, t, { type: 'triangle', freq: 210, freqEnd: 160, gain: 0.4, decay: 0.22 });
        this._noise(o, t, { type: 'bandpass', freq: 2300, q: 6, gain: 0.35, decay: 0.08 });
        break;
      }
      // Baum bricht: Knacken im Stamm, Rauschen der Krone, dumpfer Aufschlag
      case 'treeFall': {
        const o = this._out(pos, 1.1 * vol, 0.5, 9);
        for (const d of [0, 0.07, 0.19, 0.3]) this._noise(o, t + d, { type: 'bandpass', freq: 1300 + Math.random() * 900, q: 3, gain: 0.8, decay: 0.05 });
        this._tone(o, t, { type: 'triangle', freq: 180, freqEnd: 90, gain: 0.35, decay: 0.2 });
        this._noise(o, t + 0.25, { type: 'highpass', freq: 2200, q: 0.4, gain: 0.32, attack: 0.55, decay: 0.7 });
        break;
      }
      case 'treeLand': {
        const o = this._out(pos, 1.1 * vol, 0.5, 9);
        this._noise(o, t, { type: 'lowpass', freq: 420, freqEnd: 90, q: 0.7, gain: 1.1, decay: 0.32 });
        this._noise(o, t, { type: 'highpass', freq: 2600, q: 0.4, gain: 0.35, decay: 0.45 });
        break;
      }
      // Mauer bricht: Krachen, dann rieselnde Steine
      case 'wallBreak': {
        const o = this._out(pos, 1.1 * vol, 0.5, 9);
        this._noise(o, t, { type: 'bandpass', freq: 700, q: 0.6, gain: 1, decay: 0.14 });
        this._noise(o, t, { type: 'lowpass', freq: 380, freqEnd: 100, q: 0.8, gain: 1, decay: 0.35 });
        for (let i = 0; i < 7; i++) this._noise(o, t + 0.12 + Math.random() * 0.55, { type: 'bandpass', freq: 900 + Math.random() * 1500, q: 4, gain: 0.35, decay: 0.05 });
        break;
      }
      // Holz splittert: Zaun, Kiste
      case 'woodBreak': {
        const o = this._out(pos, 0.8 * vol, 0.35, 6);
        for (const d of [0, 0.05, 0.13]) this._noise(o, t + d, { type: 'bandpass', freq: 1100 + Math.random() * 1200, q: 2.5, gain: 0.9, decay: 0.07 });
        this._tone(o, t, { type: 'triangle', freq: 240, freqEnd: 120, gain: 0.4, decay: 0.12 });
        break;
      }
      // Blech und Stahl werden zusammengedrückt: Kreischen, dumpfer Schlag, nachklingende Platten
      case 'metalCrush': {
        const o = this._out(pos, 1.05 * vol, 0.5, 9);
        this._noise(o, t, { type: 'bandpass', freq: 950, freqEnd: 420, q: 1.4, gain: 1, decay: 0.26 });
        this._noise(o, t, { type: 'lowpass', freq: 300, freqEnd: 90, q: 0.8, gain: 1, decay: 0.3 });
        for (const d of [0.05, 0.16, 0.31]) this._noise(o, t + d, { type: 'bandpass', freq: 1700 + Math.random() * 1300, q: 9, gain: 0.5, decay: 0.14 });
        this._tone(o, t + 0.04, { type: 'triangle', freq: 170, freqEnd: 105, gain: 0.35, decay: 0.45 });
        break;
      }
      // Container schrammt über den Boden
      case 'metalScrape': {
        const o = this._out(pos, 0.6 * vol, 0.35, 8);
        this._noise(o, t, { type: 'bandpass', freq: 620 + Math.random() * 260, freqEnd: 480, q: 2.2, gain: 0.8, attack: 0.09, decay: 0.36 });
        this._noise(o, t, { type: 'bandpass', freq: 2100 + Math.random() * 700, q: 7, gain: 0.22, attack: 0.12, decay: 0.3 });
        break;
      }
      // eine Hütte stürzt ein: Grollen und nachrutschender Schutt
      case 'collapse': {
        const o = this._out(pos, 1.25 * vol, 0.6, 11);
        this._noise(o, t, { type: 'lowpass', freq: 260, freqEnd: 70, q: 0.7, gain: 1.2, attack: 0.12, decay: 1.1 });
        for (let i = 0; i < 12; i++) this._noise(o, t + 0.1 + Math.random() * 1.1, { type: 'bandpass', freq: 500 + Math.random() * 1500, q: 2.5, gain: 0.45, decay: 0.07 });
        break;
      }
      case 'bushCrush': {
        const o = this._out(pos, 0.45 * vol, 0.2, 5);
        this._noise(o, t, { type: 'highpass', freq: 1900, q: 0.5, gain: 0.6, attack: 0.05, decay: 0.3 });
        break;
      }
      // ---------- Spähdrohne ----------
      case 'droneUp': {
        const o = this._out(pos, 0.6 * vol, 0.2, 5);
        this._tone(o, t, { type: 'sawtooth', freq: 90, freqEnd: 190, gain: 0.3, attack: 0.5, decay: 0.5 });
        this._noise(o, t, { type: 'bandpass', freq: 900, freqEnd: 2000, q: 1.2, gain: 0.3, attack: 0.5, decay: 0.5 });
        break;
      }
      // Suchlauf: heller Ton, der nach unten gleitet, mit Echo
      case 'scan': {
        const o = this._out(pos, 0.5 * vol, 0.7, 16);
        for (const [d, g] of [[0, 0.6], [0.16, 0.25], [0.32, 0.1]]) {
          this._tone(o, t + d, { type: 'sine', freq: 1760, freqEnd: 1180, gain: g, attack: 0.01, decay: 0.28 });
        }
        break;
      }
      case 'scanned': {
        const o = this._out(null, 0.16 * vol, 0.05);
        for (const d of [0, 0.09, 0.18]) this._tone(o, t + d, { type: 'square', freq: 1480, gain: 0.35, decay: 0.06 });
        break;
      }
      case 'droneDown': {
        const o = this._out(pos, 1.0 * vol, 0.8, 10);
        this._noise(o, t, { type: 'bandpass', freq: 1500, q: 0.7, gain: 1, decay: 0.18 });
        this._noise(o, t, { type: 'lowpass', freq: 900, freqEnd: 120, q: 0.8, gain: 1, decay: 0.6 });
        this._tone(o, t + 0.05, { type: 'sawtooth', freq: 420, freqEnd: 70, gain: 0.3, decay: 0.7 });
        break;
      }
      // ---------- Bomber und Atombombe ----------
      // Atombombe verdient: tiefer, bedrohlicher Akkord, der anschwillt
      case 'nukeReady': {
        const o = this._out(null, 0.34 * vol, 0.5);
        [110, 165, 220, 277].forEach((f, i) => this._tone(o, t + i * 0.05, { type: 'sawtooth', freq: f, gain: 0.16, attack: 0.35, decay: 1.2 }));
        [880, 1109, 1319].forEach((f, i) => this._tone(o, t + 0.45 + i * 0.12, { type: 'triangle', freq: f, gain: 0.5, decay: 0.5 }));
        break;
      }
      case 'planeHit': {
        const o = this._out(null, 0.6 * vol, 0.2);
        this._noise(o, t, { type: 'bandpass', freq: 900 + Math.random() * 500, q: 2.5, gain: 1, decay: 0.12 });
        this._tone(o, t, { freq: 310, freqEnd: 120, gain: 0.5, decay: 0.16 });
        break;
      }
      // Haken auf, die Bombe fällt: metallischer Schlag
      case 'bombRelease': {
        const o = this._out(null, 0.6 * vol, 0.3);
        this._noise(o, t, { type: 'bandpass', freq: 1300, q: 3, gain: 1, decay: 0.09 });
        this._tone(o, t, { freq: 180, freqEnd: 90, gain: 0.8, decay: 0.25 });
        break;
      }
      // Blitz der Atombombe ohne Aufnahme: kurzes Zischen, danach ist es einen Moment still
      case 'nukeFlash': {
        const o = this._out(null, 0.5 * vol, 0.4);
        this._noise(o, t, { type: 'highpass', freq: 3200, q: 0.5, gain: 0.8, attack: 0.005, decay: 0.5 });
        this._tone(o, t, { freq: 3520, gain: 0.12, attack: 0.02, decay: 1.4 });
        break;
      }
      // die Druckwelle kommt an: gewaltiger Schlag, langes Grollen, darunter ein tiefer Ton
      case 'nukeBlast': {
        // Aufnahme: Knall und langes Grollen (knapp 19 s)
        if (this._sample(this._out(null, 1.25 * vol, 0.3), t, 'atom-knall', { fade: 0.01 })) break;
        const o = this._out(null, 1.5 * vol, 1.4);
        this._noise(o, t, { type: 'lowpass', freq: 2400, freqEnd: 60, q: 0.6, gain: 1.6, attack: 0.01, decay: 4.2 });
        this._noise(o, t, { type: 'bandpass', freq: 900, q: 0.5, gain: 1.3, decay: 0.35 });
        this._tone(o, t, { freq: 48, freqEnd: 16, gain: 1.8, attack: 0.02, decay: 4.5 });
        this._tone(o, t + 0.1, { type: 'triangle', freq: 82, freqEnd: 24, gain: 0.9, attack: 0.02, decay: 2.4 });
        this._noise(o, t + 0.6, { type: 'lowpass', freq: 260, freqEnd: 90, q: 0.7, gain: 1.1, attack: 0.8, decay: 6 });
        this._noise(o, t + 1.2, { type: 'bandpass', freq: 520, freqEnd: 180, q: 0.5, gain: 0.35, attack: 1, decay: 5 });
        break;
      }
      // Brandgranate zerspringt und fängt Feuer
      case 'ignite': {
        const o = this._out(pos, 1.0 * vol, 0.5, 5);
        this._noise(o, t, { type: 'highpass', freq: 3600, q: 0.8, gain: 0.9, decay: 0.09 });
        this._noise(o, t + 0.02, { type: 'lowpass', freq: 500, freqEnd: 1500, q: 0.7, gain: 1, attack: 0.12, decay: 0.7 });
        this._tone(o, t, { freq: 95, freqEnd: 45, gain: 0.7, decay: 0.3 });
        break;
      }
      // ---------- Kisten ----------
      // die Rolle tickt von Karte zu Karte
      case 'caseTick': {
        const o = this._out(null, 0.16 * vol, 0);
        this._noise(o, t, { type: 'bandpass', freq: 2600, q: 5, gain: 1, decay: 0.02 });
        this._tone(o, t, { type: 'square', freq: 1250, gain: 0.1, decay: 0.03 });
        break;
      }
      // Verschluss springt auf, der Deckel schwingt hoch
      case 'caseOpen': {
        const o = this._out(null, 0.4 * vol, 0.2);
        this._noise(o, t, { type: 'bandpass', freq: 2400, q: 3, gain: 1, decay: 0.04 });
        this._tone(o, t, { freq: 1700, gain: 0.1, decay: 0.1 });
        this._noise(o, t + 0.07, { type: 'lowpass', freq: 300, freqEnd: 1400, q: 0.8, gain: 0.5, attack: 0.12, decay: 0.2 });
        break;
      }
      // Gewinn: je seltener, desto mehr Töne nach oben
      case 'caseWin': {
        const steps = { selten: [523, 784], episch: [523, 659, 988], spezial: [587, 740, 880, 1175], legendaer: [523, 659, 784, 1047, 1319] }[opt.tier] || [523, 784];
        const o = this._out(null, 0.26 * vol, 0.3);
        steps.forEach((f, i) => this._tone(o, t + i * 0.08, { type: 'triangle', freq: f, gain: 0.7, decay: i === steps.length - 1 ? 0.7 : 0.25 }));
        if (opt.tier === 'legendaer') this._tone(o, t + 0.4, { type: 'sine', freq: 2637, gain: 0.35, attack: 0.01, decay: 0.9 });
        break;
      }
      // Jackpot: Fanfare nach oben, gehaltener Akkord, darüber klimpern Münzen
      case 'jackpot': {
        const o = this._out(null, 0.3 * vol, 0.4);
        [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this._tone(o, t + i * 0.09, { type: 'square', freq: f, gain: 0.3, decay: 0.22 }));
        for (const f of [1047, 1319, 1568, 2093]) this._tone(o, t + 0.56, { type: 'triangle', freq: f, gain: 0.4, attack: 0.01, decay: 1.6 });
        for (let i = 0; i < 16; i++) {
          this._tone(o, t + 0.7 + i * 0.11 + Math.random() * 0.05, { type: 'sine', freq: 2400 + Math.random() * 1800, gain: 0.22, decay: 0.12 });
        }
        break;
      }
      default:
        break;
    }
  }
}
