const KEY = 'feuer-frei-einstellungen';
// Stand der gespeicherten Einstellungen. Ab Version 2 startet das Spiel auf niedriger Grafik, ab
// Version 3 mit automatischer Auflösung, ab Version 4 mit automatischer Grafikstufe (Niedrig oder
// Sehr niedrig, je nach Rechner).
const VERSION = 4;

// staticShadows: Schatten der Arena nur einmal berechnen, Bewegliches wirft dann keinen Schatten
// shadowSize: Schattenkarte der Umgebung, farSize: feste Karte für alles dahinter (auf der Insel mit festen Schatten die
// einzige), near: Umkreis der nahen Karte auf der Insel in m, softShadows: Halbschatten werden mit dem Abstand breiter,
// clouds: Stärke der Wolkenschatten
// minRatio: mindestens so viele Bildpunkte je Bildschirmpunkt (feiner als der Bildschirm, damit Blätter und Zäune nicht
// flimmern), sharp: Nachschärfen, rays: Sonnenstrahlen
// aniso: Texturfilterung für schräg gesehene Flächen (Boden)
// simple: sparsame Oberflächen der Arena (nur Farbe, Sonne und Schatten, siehe world/simple.js), kein
// Licht von Mündungsfeuer und Explosionen, weniger Partikel: gut halb so teuer wie Niedrig
// bloom: Leuchten um sehr helle Stellen (Feuer, Mündungsfeuer, Explosionen), in diesem Anteil der Auflösung
// Jede Stufe setzt das Bild erst im Hintergrund zusammen und gibt es dann in einem Stück aus:
// die Leinwand zeigt Zwischenstände sonst sichtbar an (Flackern, siehe renderer.js).
export const QUALITY = {
  sehrniedrig: { label: 'Sehr niedrig', pixelRatio: 1, shadowSize: 1024, farSize: 2048, ao: false, msaa: 0, staticShadows: true, aniso: 1, simple: true },
  niedrig: { label: 'Niedrig', pixelRatio: 1, shadowSize: 2048, farSize: 4096, ao: false, msaa: 0, staticShadows: true, aniso: 2 },
  mittel: { label: 'Mittel', pixelRatio: 1, shadowSize: 2048, farSize: 4096, near: 30, ao: false, msaa: 2, staticShadows: false, aniso: 4 },
  hoch: { label: 'Hoch', pixelRatio: 1.5, sharp: 0.1, shadowSize: 4096, farSize: 4096, near: 34, clouds: 0.5, ao: true, msaa: 4, staticShadows: false, aniso: 8, bloom: 0.5 },
  // für starke Grafikkarten (Wunsch eines Zuschauers, 04.11.2026): volle Auflösung auch auf 4K-Bildschirmen, feinere
  // Schatten und Verdeckung, dichteres Gras
  ultra: { label: 'Ultra', pixelRatio: 2, minRatio: 1.3, sharp: 0.16, rays: 0.24, shadowSize: 6144, farSize: 8192, near: 38, softShadows: true, clouds: 0.6, ao: true, fineAo: true, msaa: 4, staticShadows: false, aniso: 16, bloom: 0.5 },
};
/** Grafikstufe als Zahl: 0 sehr niedrig, 1 niedrig, 2 mittel, 3 hoch, 4 Ultra */
export const LEVEL = Object.fromEntries(Object.keys(QUALITY).map((k, i) => [k, i]));

// Anteil der Bildschirmauflösung, in dem gezeichnet wird (hilft schwachen Grafikchips am meisten);
// 'auto': passend zum Rechner, schon beim Start, und beim Spielen nachgeregelt (siehe engine/leistung.js)
export const RENDER_SCALES = ['auto', 1, 0.85, 0.7, 0.5, 0.35];

// Mausempfindlichkeit (wie in CS): der Regler ist logarithmisch, damit der übliche Bereich um 2 in
// der Mitte liegt und sich fein einstellen lässt, und reicht trotzdem bis 20 (vorher höchstens 8)
export const SENSITIVITY = { min: 0.2, max: 20 };

const DEFAULTS = {
  sensitivity: 2.0,
  fov: 74,
  viewmodelFov: 54,
  volume: 0.7,
  // 'auto': Niedrig, auf schwachen Rechnern Sehr niedrig (gemessen beim Laden, siehe engine/leistung.js)
  quality: 'auto',
  renderScale: 'auto',
  crosshairColor: '#5cff7a',
  showFps: false,
  // Radar oben links (kleine Karte mit Mitspielern und entdeckten Gegnern)
  radar: true,
  // Schnee auf der Karte Hof von Dezember bis Februar (world/winter.js)
  winter: true,
  // Geräusche anderer (Schüsse, Schritte, Explosionen) als Zeichen um das Fadenkreuz, seit 14.12.2026
  sounds: true,
  fullscreen: true,
  adsToggle: false,
  // versteckten Mauszeiger in der Mitte halten (engine/input.js, _request): hilft gegen Fenster, die immer obenauf
  // liegen; dafür wirkt die Zeigerbeschleunigung von Windows, deshalb normalerweise aus
  centerPointer: false,
  // Touch-Steuerung: 'auto' (an auf Handy und Tablet), 'an' oder 'aus'; Empfindlichkeit beim Wischen
  touch: 'auto',
  touchSens: 1,
  // eigene Tastenbelegung (Aktion -> Tasten), null = Standard
  keys: null,
  // Taste links neben der 1 (^): wechselt sofort zu einem weißen Notizblatt
  bossKey: 'Backquote',
  // getragene Skins { weapons: { wolf: 'gold', messer: 'regenbogen', … }, player: 'wald' },
  // nur freigeschaltete (siehe game/cosmetics.js)
  looks: null,
};

export function loadSettings() {
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    stored = {};
  }
  const s = { ...DEFAULTS, ...stored };
  const version = stored.version || 1;
  if (version < VERSION) {
    // früher war "hoch" voreingestellt: einmalig auf niedrig, danach gilt die eigene Wahl
    if (version < 2) s.quality = 'niedrig';
    // früher waren 100 % voreingestellt: einmalig auf automatisch, danach gilt die eigene Wahl
    if (version < 3 && s.renderScale === 1) s.renderScale = 'auto';
    // bis 30.11.2026 war Niedrig voreingestellt: einmalig auf automatisch (auf guten Rechnern bleibt es
    // bei Niedrig, auf schwachen wird es Sehr niedrig)
    if (version < 4 && s.quality === 'niedrig') s.quality = 'auto';
    s.version = VERSION;
    saveSettings(s);
  }
  if (s.quality !== 'auto' && !QUALITY[s.quality]) s.quality = DEFAULTS.quality;
  if (!RENDER_SCALES.includes(s.renderScale)) s.renderScale = DEFAULTS.renderScale;
  if (!['auto', 'an', 'aus'].includes(s.touch)) s.touch = DEFAULTS.touch;
  if (!(s.sensitivity >= SENSITIVITY.min && s.sensitivity <= SENSITIVITY.max)) s.sensitivity = DEFAULTS.sensitivity;
  if (!(s.touchSens >= 0.3 && s.touchSens <= 2.5)) s.touchSens = DEFAULTS.touchSens;
  if (s.keys !== null && (typeof s.keys !== 'object' || Array.isArray(s.keys))) s.keys = null;
  return s;
}

export function saveSettings(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // ohne Speicher gelten die Einstellungen nur für diese Sitzung
  }
}
