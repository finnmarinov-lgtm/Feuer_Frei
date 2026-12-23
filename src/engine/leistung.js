import { QUALITY } from '../settings.js';

// Passende Grafik für jeden Rechner, vor allem für schwache (Schul-Laptops mit eingebauter Grafik):
// - Beim Laden zeichnet das Spiel ein paar Probebilder und misst, wie lange die Grafikkarte dafür
//   braucht (probe). Daraus folgen Grafikstufe ("Automatisch") und Startauflösung. Vorher fing jeder
//   mit voller Auflösung an und es ging erst nach vielen ruckelnden Sekunden Stufe für Stufe herunter.
// - Beim Spielen passt sich die Auflösung laufend an (AutoScale): schnell herunter, wenn es eng wird,
//   langsam wieder hoch, wenn Luft ist. Wo der Browser es kann (Chrome, Edge), wird dafür die Zeit auf
//   der Grafikkarte gemessen (GpuTimer); sonst zählen die Bilder pro Sekunde.
// - Das Ergebnis merkt sich der Browser, beim nächsten Mal geht es gleich richtig los.

const KEY = 'feuer-frei-leistung';
// hochzählen, wenn sich die Kosten der Grafikstufen ändern (dann wird neu gemessen)
const VERSION = 1;

// Auflösungsstufen (Anteil der Bildschirmauflösung je Kante)
export const STEPS = [1, 0.92, 0.85, 0.77, 0.7, 0.62, 0.55, 0.48, 0.42, 0.36, 0.3];
// so lange (ms) darf die Grafikkarte pro Bild rechnen: bei 60 Bildern pro Sekunde sind es 16,7 ms, der
// Rest bleibt für den Browser selbst, für Rauch und Explosionen
const TARGET = 10.5;
const TOO_SLOW = 13;
const ROOM = 8;
// Niedrig wird nur genommen, wenn es wenigstens in dieser Auflösung flüssig läuft, sonst Sehr niedrig
const MIN_SCALE_LOW = 0.8;
// so viel billiger ist ein Bildpunkt auf "Sehr niedrig" (gemessen auf Intel UHD, 30.11.2026: Hof 2,5
// statt 6,7 ms, Hafen 2,6 statt 9,8 ms in Full HD)
const SIMPLE_FACTOR = 0.35;
// Probebilder zeigen weniger als eine Partie (Waffe, Gegner, Effekte)
const PLAY_FACTOR = 1.25;

const median = (l) => {
  const s = [...l].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** Name des Grafikchips (leer, wenn der Browser ihn nicht verrät) */
export function gpuName(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '';
  } catch {
    return '';
  }
}

/**
 * Eigene Grafikkarte (nach dem Namen)? Die braucht keine Probebilder: Laptops schlafen mit ihr bis zur
 * ersten richtigen Last, die Messung beim Laden wäre viel zu schlecht. Wird es doch einmal eng, regelt
 * die Auflösung beim Spielen nach.
 */
export const strongName = (n) => /geforce|rtx|gtx|quadro|radeon (rx|pro)|apple m\d|arc\(tm\)/i.test(n);

export function loadResult() {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || 'null');
    return r && r.v === VERSION && typeof r.gpu === 'string' ? r : null;
  } catch {
    return null;
  }
}

export function saveResult(r) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...r, v: VERSION }));
  } catch {
    // dann wird beim nächsten Mal neu gemessen
  }
}

/**
 * Vor dem Anlegen der Leinwand: lieber der sparsame Weg (ohne "desynchronized", direkt auf die
 * Leinwand gezeichnet)? Ja, wenn das letzte Mal so gemessen wurde oder der Chip nicht als stark
 * bekannt ist.
 */
export function preferSimpleContext() {
  const r = loadResult();
  if (r) return !!r.weak;
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
    if (!gl) return true;
    const weak = !strongName(gpuName(gl));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return weak;
  } catch {
    return true;
  }
}

/** Zeit auf der Grafikkarte messen, ohne auf sie zu warten (Ergebnisse kommen ein paar Bilder später) */
export class GpuTimer {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.free = [];
    this.pending = [];
    this.cur = null;
    this.frame = 0;
  }

  get works() {
    return !!this.ext;
  }

  /** jedes zweite Bild messen; nie mehr als vier offene Messungen */
  begin() {
    if (!this.ext || this.cur || this.frame++ % 2 || this.pending.length > 3) return;
    this.cur = this.free.pop() || this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.cur);
  }

  end() {
    if (!this.cur) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.cur);
    this.cur = null;
  }

  /** fertige Messungen abholen (ms) */
  take() {
    const out = [];
    if (!this.ext) return out;
    const gl = this.gl;
    while (this.pending.length && gl.getQueryParameter(this.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.pending.shift();
      const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT) && ms > 0 && ms < 500) out.push(ms);
      this.free.push(q);
    }
    return out;
  }
}

/** größte Auflösungsstufe, die höchstens f mal so viele Bildpunkte hat wie die Stufe from */
function stepFor(f, from = 0) {
  const limit = STEPS[from] * Math.sqrt(Math.max(0, f));
  for (let i = 0; i < STEPS.length; i++) if (STEPS[i] <= limit + 0.005) return i;
  return STEPS.length - 1;
}

/**
 * Auflösung "Automatisch" beim Spielen. Mit Messung auf der Grafikkarte (gpu) geht es gezielt auf die
 * passende Stufe, auch wieder hoch. Ohne Messung nach Bildern pro Sekunde: Hilft eine Stufe weniger
 * nicht (der Rechner hängt am Prozessor, oder der Browser zeigt im Stromsparmodus ohnehin nur 30
 * Bilder), geht es zurück.
 */
export class AutoScale {
  constructor(step = 0) {
    this.step = Math.min(STEPS.length - 1, Math.max(0, step));
    this.reset();
    this.upAfter = 0;
    this.clock = 0;
    this.backoff = 6;
    this.fpsBefore = 0;
    this.capped = false;
    this.tooWeak = false;
    this.tooStrong = false;
  }

  get scale() {
    return STEPS[this.step];
  }

  setStep(step) {
    this.step = Math.min(STEPS.length - 1, Math.max(0, step));
    this.reset();
  }

  /** neu anfangen zu messen (nicht im Spiel, nach einem Wechsel) */
  reset(wait = 0.5) {
    this.wait = wait;
    this.time = 0;
    this.frames = 0;
    this.gpu = [];
    this.calm = 0;
  }

  /** pro Bild beim Spielen; gpu: neue Messungen in ms. Liefert die neue Stufe, wenn sie sich ändert, sonst null */
  update(dt, gpu = null) {
    this.clock += dt;
    if (this.wait > 0) {
      this.wait -= dt;
      return null;
    }
    this.time += dt;
    this.frames++;
    if (gpu?.length) this.gpu.push(...gpu);
    return gpu ? this._byGpu() : this._byFps();
  }

  _byGpu() {
    if (this.time < 0.5 || this.gpu.length < 8) return null;
    const ms = median(this.gpu);
    const fps = this.frames / this.time;
    this.time = this.frames = 0;
    this.gpu = [];
    if (ms > TOO_SLOW) {
      this.calm = 0;
      if (this.step === STEPS.length - 1) {
        // schon ganz unten und immer noch zu langsam: die Grafikstufe ist zu teuer
        this.tooWeak = ms > 18;
        return null;
      }
      this.upAfter = this.clock + this.backoff;
      this.backoff = Math.min(60, this.backoff * 1.6);
      this.step = Math.max(this.step + 1, stepFor(TARGET / ms, this.step));
      this.reset(0.35);
      return this.scale;
    }
    if (this.step === 0) {
      this.calm = ms < 3.2 && fps > 50 ? this.calm + 1 : 0;
      this.tooStrong = this.calm > 20;
      return null;
    }
    const next = STEPS[this.step - 1] / STEPS[this.step];
    if (ms < ROOM && ms * next * next < TARGET && this.clock > this.upAfter) this.calm++;
    else this.calm = 0;
    if (this.calm < 5) return null;
    this.step--;
    this.reset(0.35);
    return this.scale;
  }

  _byFps() {
    if (this.time < 1) return null;
    const fps = this.frames / this.time;
    this.time = this.frames = 0;
    if (this.fpsBefore) {
      const helped = fps > this.fpsBefore * 1.08;
      this.fpsBefore = 0;
      if (!helped) {
        this.step = Math.max(0, this.step - 2);
        this.capped = true;
        this.upAfter = this.clock + 45;
        this.reset();
        return this.scale;
      }
    }
    if (fps < 50 && !this.capped && this.step < STEPS.length - 1) {
      this.calm = 0;
      this.fpsBefore = fps;
      this.upAfter = this.clock + this.backoff * 3;
      this.backoff = Math.min(60, this.backoff * 1.6);
      // weit unter 60: gleich zwei oder drei Stufen
      this.step = Math.min(STEPS.length - 1, this.step + (fps < 28 ? 3 : 2));
      this.reset(0.4);
      return this.scale;
    }
    if (fps < 45 && this.step === STEPS.length - 1) this.tooWeak = fps < 35;
    if (fps > 57 && this.step > 0 && this.clock > this.upAfter) this.calm++;
    else this.calm = 0;
    if (this.calm < 10) return null;
    this.step--;
    this.upAfter = this.clock + 12;
    this.reset();
    return this.scale;
  }
}

/** auf die Grafikkarte warten: ein Bildpunkt wird erst zurückgelesen, wenn alles davor fertig ist */
const pix = new Uint8Array(4);
function finish(gl) {
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix);
}

/**
 * Probebilder beim Laden: draw(scale) zeichnet ein Bild in dieser Auflösung auf die Leinwand. Liefert
 * die Zeit in ms für feste Kosten (fix) und pro Bildpunkt der vollen Auflösung (full = ganzes Bild).
 * Grafikchips takten erst unter Last hoch: erst so lange zeichnen, bis es nicht mehr schneller wird
 * (höchstens 0,9 s), dann messen. Es zählen die schnellsten Bilder, Störungen machen sie nur langsamer.
 */
export async function probe(renderer, draw) {
  const gl = renderer.renderer.getContext();
  const pause = () => new Promise((r) => setTimeout(r, 0));
  const one = (scale) => {
    const t = performance.now();
    draw(scale);
    finish(gl);
    return performance.now() - t;
  };
  const fast = (l) => {
    const s = [...l].sort((a, b) => a - b);
    return median(s.slice(0, Math.max(1, Math.ceil(s.length / 2))));
  };
  const start = performance.now();
  const warm = [];
  for (;;) {
    warm.push(one(0.5));
    const t = performance.now() - start;
    if (warm.length >= 2 && t > 900) break;
    if (warm.length >= 8 && t > 220 && fast(warm.slice(-4)) > fast(warm.slice(-8, -4)) * 0.92) break;
    if (warm.length % 4 === 0) await pause();
  }
  // hoffnungslos langsam (Grafik rechnet der Prozessor): nicht weiter messen
  if (fast(warm) > 110) return { fix: 0, full: fast(warm) * 4, took: performance.now() - start };
  // zwei Auflösungen: der Unterschied sind die Kosten pro Bildpunkt (der Rest: Prozessor, Treiber)
  const run = async (scale) => {
    const l = [];
    const t0 = performance.now();
    while (l.length < 3 || (l.length < 9 && performance.now() - t0 < 300)) l.push(one(scale));
    await pause();
    return fast(l.slice(1));
  };
  const a = await run(0.35);
  const b = await run(0.7);
  const full = Math.max(0.05, (b - a) / (0.7 * 0.7 - 0.35 * 0.35));
  return { fix: Math.max(0, a - full * 0.35 * 0.35), full, took: performance.now() - start };
}

/**
 * Grafikstufe und Startauflösung aus der Messung. measured: auf welcher Stufe gemessen wurde; wish:
 * gewünschte Stufe ('auto' oder fest)
 */
export function choose(res, measured, wish) {
  // Kosten pro Bild bei voller Auflösung auf Niedrig bzw. Sehr niedrig (nur der Teil der Grafikkarte)
  const simple = QUALITY[measured]?.simple;
  const low = (simple ? res.full / SIMPLE_FACTOR : res.full) * PLAY_FACTOR;
  const cost = { sehrniedrig: low * SIMPLE_FACTOR, niedrig: low, mittel: low * 1.9, hoch: low * 4.6, ultra: low * 8 };
  // ohne die festen Kosten: die stecken zum großen Teil im Prozessor und ändern sich nicht mit der Auflösung
  const budget = Math.max(5, TARGET - Math.min(4, res.fix * 0.5));
  const scaleOf = (q) => STEPS[stepFor(budget / Math.max(0.01, cost[q]))];
  let quality = wish;
  if (wish === 'auto') quality = scaleOf('niedrig') >= MIN_SCALE_LOW ? 'niedrig' : 'sehrniedrig';
  const step = stepFor(budget / Math.max(0.01, cost[quality] ?? low));
  return { quality, step, weak: scaleOf('niedrig') < 1 };
}
