// Tabelle der Klänge, die seit 27.12.2026 aus Aufnahmen kommen statt aus erzeugten Tönen (audio.js spielt sie ab).
// Gebaut mit earshot aus Einzelklängen, siehe public/lizenzen/klaenge.txt. Fehlt eine Datei oder ist sie noch nicht
// geladen, spielt audio.js den früheren erzeugten Klang.

/** Fassungen je Aufnahme: bei 1 heißt die Datei wie die Aufnahme, sonst name-1.mp3 bis name-n.mp3 */
export const SATZ = {
  'abzug-leer': 2, 'magazin-faellt': 2, pumpe: 2, 'patrone-rein': 3, repetieren: 2, ziehen: 2,
  zielfernrohr: 1, rutschen: 2, hochziehen: 2, landen: 3, 'messer-schwung': 3, 'messer-fang': 1,
  'messer-treffer': 2, 'granate-stift': 2, 'granate-wurf': 3, 'granate-aufprall': 4, blendgranate: 2, rauchgranate: 1,
  brandgranate: 2, 'treffer-koerper': 4, 'treffer-weste': 3, 'treffer-kopf': 3, 'kopf-abschuss': 1, abschuss: 1,
  verletzt: 3, 'weste-bruch': 2, schutz: 1, 'einschlag-stein': 4, 'einschlag-metall': 4, 'einschlag-holz': 3,
  'einschlag-erde': 4, querschlaeger: 4, vorbeizischen: 4, 'rakete-start': 3, taeuschkoerper: 1, 'warn-erfasst': 1,
  'warn-rakete': 1, 'heli-absturz': 1, 'rumpf-treffer': 3, 'bombe-los': 1, 'panzer-schuss': 2, 'panzer-treffer': 4,
  'panzer-luke': 2, 'panzer-anstoss': 1, 'baum-bruch': 3, 'baum-aufschlag': 2, 'mauer-bruch': 3, 'holz-bruch': 3,
  'metall-bruch': 2, busch: 2, jet: 2, bordkanone: 1, 'kanonen-einschlag': 3, 'drohne-start': 1,
  'drohne-absturz': 1, 'drohne-suchlauf': 1, entdeckt: 1, absprung: 1, fallschirm: 1, luftwarnung: 1,
  funk: 1, 'zone-warnung': 1, 'munition-deckel': 2, 'munition-nehmen': 2, 'munition-neu': 1, 'heilen-start': 1,
  'heilen-fertig': 1, 'platte-start': 1, 'platte-rein': 1, 'deckung-auf': 1, 'deckung-faellt': 1, kaufen: 1,
  nein: 1, piep: 1, chat: 1, ping: 1, 'ping-gegner': 1, 'runde-start': 1,
  'runde-gewonnen': 1, 'runde-verloren': 1, 'serie-bereit': 1, 'atombombe-bereit': 1, medaille: 4, feuerwerk: 3,
  'bombe-taste': 3, 'bombe-piep': 1, 'bombe-gelegt': 1, 'entschaerfen-tick': 3, entschaerft: 1, 'ziel-treffer': 3,
  'ziel-kopf': 2, 'ziel-hoch': 1, 'ziel-runter': 1, 'banane-da': 1, banane: 1, 'kiste-tick': 2,
  'kiste-auf': 1, 'kiste-gewinn': 4, jackpot: 1, 'menue-klick': 2, 'menue-zurueck': 1, muenzeRein: 3,
  muenzenFertig: 1, 'schritt-metall': 4, 'schuss-rakete': 2, 'heli-mg': 4, 'suchkopf-suche': 1,
};

/**
 * Klang im Spiel (audio.play) -> Aufnahme. gain: Lautstärke, gemessen an den früheren Klängen (wer mit Schritten und
 * Handgriffen zu tun hat, ist gleich laut geblieben: wie weit man sie hört, gehört zum Spiel); hall: Anteil im Hall;
 * ref: Abstand in Metern, ab dem es leiser wird; air: mit der Entfernung auch dumpfer; lokal: ohne Ort, überall gleich
 * laut; fest: Tonhöhe schwankt nicht (Töne, Melodien, Warntöne)
 */
export const KLANG = {
  dry: { set: 'abzug-leer', gain: 0.151, hall: 0.1 },
  magDrop: { set: 'magazin-faellt', gain: 0.101, hall: 0.25 },
  pump: { set: 'pumpe', gain: 0.195, hall: 0.2 },
  shellIn: { set: 'patrone-rein', gain: 0.107, hall: 0.1 },
  bolt: { set: 'repetieren', gain: 0.116, hall: 0.15 },
  draw: { set: 'ziehen', gain: 0.107, hall: 0.1 },
  scope: { set: 'zielfernrohr', gain: 0.0966, hall: 0.05, lokal: true },
  slide: { set: 'rutschen', gain: 0.234, hall: 0.12 },
  mantle: { set: 'hochziehen', gain: 0.105, hall: 0.12 },
  land: { set: 'landen', gain: 0.0881, hall: 0.15 },
  swing: { set: 'messer-schwung', gain: 0.0813, hall: 0.1 },
  knifeCatch: { set: 'messer-fang', gain: 0.0966, hall: 0.1 },
  knifeHit: { set: 'messer-treffer', gain: 0.537, hall: 0.3 },
  pin: { set: 'granate-stift', gain: 0.138, hall: 0.05 },
  throw: { set: 'granate-wurf', gain: 0.0646, hall: 0.1 },
  bounce: { set: 'granate-aufprall', gain: 0.442, hall: 0.2 },
  flashbang: { set: 'blendgranate', gain: 1.82, hall: 1, air: true },
  smoke: { set: 'rauchgranate', gain: 1.14, hall: 0.3, air: true },
  ignite: { set: 'brandgranate', gain: 0.923, hall: 0.5, ref: 5, air: true },
  hitBody: { set: 'treffer-koerper', gain: 0.299, hall: 0.05, lokal: true },
  hitVest: { set: 'treffer-weste', gain: 0.385, hall: 0.05, lokal: true },
  hitHead: { set: 'treffer-kopf', gain: 0.733, hall: 0.25, lokal: true },
  headshotKill: { set: 'kopf-abschuss', gain: 0.219, hall: 0.2, lokal: true, fest: true },
  kill: { set: 'abschuss', gain: 0.176, hall: 0.1, lokal: true, fest: true },
  hurt: { set: 'verletzt', gain: 0.148, hall: 0.1, lokal: true },
  vestBreak: { set: 'weste-bruch', gain: 0.355, hall: 0.12, lokal: true },
  shield: { set: 'schutz', gain: 0.148, hall: 0.1, lokal: true },
  impactStone: { set: 'einschlag-stein', gain: 0.204, hall: 0.2, air: true },
  impactMetal: { set: 'einschlag-metall', gain: 0.376, hall: 0.2, air: true },
  impactWood: { set: 'einschlag-holz', gain: 0.141, hall: 0.2, air: true },
  impactSand: { set: 'einschlag-erde', gain: 0.166, hall: 0.15, air: true },
  ricochet: { set: 'querschlaeger', gain: 0.0891, hall: 0.6, ref: 4, air: true },
  whizz: { set: 'vorbeizischen', gain: 0.759, hall: 0.05, ref: 2 },
  rocketLaunch: { set: 'rakete-start', gain: 0.403, hall: 0.6, ref: 14, air: true },
  flare: { set: 'taeuschkoerper', gain: 0.841, hall: 0.6, ref: 14, air: true },
  lockWarn: { set: 'warn-erfasst', gain: 0.0631, lokal: true, fest: true },
  missileWarn: { set: 'warn-rakete', gain: 0.07, lokal: true, fest: true },
  heliAlarm: { set: 'heli-absturz', gain: 0.331, lokal: true, fest: true },
  planeHit: { set: 'rumpf-treffer', gain: 0.403, hall: 0.2, lokal: true },
  bombRelease: { set: 'bombe-los', gain: 0.596, hall: 0.3, lokal: true },
  tankFire: { set: 'panzer-schuss', gain: 2.79, hall: 1.2, ref: 40, air: true },
  tankHit: { set: 'panzer-treffer', gain: 0.437, hall: 0.25, ref: 6, air: true },
  tankHatch: { set: 'panzer-luke', gain: 0.248, hall: 0.3, ref: 4, air: true },
  tankBump: { set: 'panzer-anstoss', gain: 0.351, hall: 0.3, ref: 5, air: true },
  treeFall: { set: 'baum-bruch', gain: 0.804, hall: 0.5, ref: 9, air: true },
  treeLand: { set: 'baum-aufschlag', gain: 0.804, hall: 0.5, ref: 9, air: true },
  wallBreak: { set: 'mauer-bruch', gain: 0.596, hall: 0.5, ref: 9, air: true },
  woodBreak: { set: 'holz-bruch', gain: 0.513, hall: 0.35, ref: 6, air: true },
  metalBreak: { set: 'metall-bruch', gain: 0.49, hall: 0.4, ref: 8, air: true },
  bushCrush: { set: 'busch', gain: 0.272, hall: 0.2, ref: 5, air: true },
  jet: { set: 'jet', gain: 0.55, hall: 0.6, lokal: true, fest: true },
  cannon: { set: 'bordkanone', gain: 1.95, hall: 1.1, ref: 60, air: true, fest: true },
  cannonHit: { set: 'kanonen-einschlag', gain: 0.881, hall: 0.6, ref: 8, air: true },
  droneUp: { set: 'drohne-start', gain: 0.219, hall: 0.2, ref: 5, air: true, fest: true },
  droneDown: { set: 'drohne-absturz', gain: 0.776, hall: 0.8, ref: 10, air: true },
  scan: { set: 'drohne-suchlauf', gain: 0.166, hall: 0.7, ref: 16, fest: true },
  scanned: { set: 'entdeckt', gain: 0.055, hall: 0.05, lokal: true, fest: true },
  jumpOut: { set: 'absprung', gain: 0.417, lokal: true },
  chute: { set: 'fallschirm', gain: 0.575, hall: 0.2, ref: 10, air: true },
  airWarn: { set: 'luftwarnung', gain: 0.0692, lokal: true, fest: true },
  radio: { set: 'funk', gain: 0.075, hall: 0.05, lokal: true, fest: true },
  zoneWarn: { set: 'zone-warnung', gain: 0.324, hall: 0.3, lokal: true, fest: true },
  ammoLid: { set: 'munition-deckel', gain: 0.0923, hall: 0.12 },
  ammoPickup: { set: 'munition-nehmen', gain: 0.14, hall: 0.15, lokal: true },
  ammoBack: { set: 'munition-neu', gain: 0.389, hall: 0.2 },
  healStart: { set: 'heilen-start', gain: 0.207, hall: 0.1, lokal: true },
  healDone: { set: 'heilen-fertig', gain: 0.122, hall: 0.15, lokal: true, fest: true },
  plateStart: { set: 'platte-start', gain: 0.162, hall: 0.1, lokal: true },
  plateIn: { set: 'platte-rein', gain: 0.186, hall: 0.12, lokal: true },
  coverUp: { set: 'deckung-auf', gain: 0.216, hall: 0.15, lokal: true },
  coverFall: { set: 'deckung-faellt', gain: 0.531, hall: 0.25, air: true },
  buy: { set: 'kaufen', gain: 0.14, lokal: true, fest: true },
  deny: { set: 'nein', gain: 0.0841, lokal: true, fest: true },
  beep: { set: 'piep', gain: 0.106, lokal: true, fest: true },
  chat: { set: 'chat', gain: 0.0923, hall: 0.05, lokal: true, fest: true },
  ping: { set: 'ping', gain: 0.104, hall: 0.05, lokal: true, fest: true },
  pingFoe: { set: 'ping-gegner', gain: 0.0841, hall: 0.05, lokal: true, fest: true },
  roundStart: { set: 'runde-start', gain: 0.285, hall: 0.2, lokal: true, fest: true },
  roundWin: { set: 'runde-gewonnen', gain: 0.26, hall: 0.15, lokal: true, fest: true },
  roundLose: { set: 'runde-verloren', gain: 0.226, hall: 0.15, lokal: true, fest: true },
  specialReady: { set: 'serie-bereit', gain: 0.251, hall: 0.15, lokal: true, fest: true },
  nukeReady: { set: 'atombombe-bereit', gain: 0.282, hall: 0.4, lokal: true, fest: true },
  medal: { set: 'medaille', gain: 0.226, hall: 0.2, lokal: true, fest: true },
  firework: { set: 'feuerwerk', gain: 0.638, hall: 1, ref: 30, air: true },
  plantKey: { set: 'bombe-taste', gain: 0.0923, hall: 0.1, ref: 3 },
  bombBeep: { set: 'bombe-piep', gain: 0.18, hall: 0.25, ref: 6, fest: true },
  bombPlanted: { set: 'bombe-gelegt', gain: 0.279, hall: 0.2, lokal: true, fest: true },
  defuseTick: { set: 'entschaerfen-tick', gain: 0.0684, hall: 0.1, ref: 3 },
  bombDefused: { set: 'entschaerft', gain: 0.427, hall: 0.3, ref: 8, fest: true },
  ding: { set: 'ziel-treffer', gain: 0.668, hall: 0.5, air: true },
  dingHead: { set: 'ziel-kopf', gain: 0.617, hall: 0.5, air: true },
  targetUp: { set: 'ziel-hoch', gain: 0.151, hall: 0.3, air: true },
  targetDown: { set: 'ziel-runter', gain: 0.668, hall: 0.4, air: true },
  bananaSpawn: { set: 'banane-da', gain: 0.367, hall: 0.3, lokal: true, fest: true },
  banana: { set: 'banane', gain: 0.216, hall: 0.2, lokal: true, fest: true },
  caseTick: { set: 'kiste-tick', gain: 0.145, lokal: true },
  caseOpen: { set: 'kiste-auf', gain: 0.18, hall: 0.15, lokal: true, fest: true },
  caseWin: { set: 'kiste-gewinn', gain: 0.219, hall: 0.2, lokal: true, fest: true },
  jackpot: { set: 'jackpot', gain: 0.398, hall: 0.25, lokal: true, fest: true },
  menuClick: { set: 'menue-klick', gain: 0.122, lokal: true },
  menuBack: { set: 'menue-zurueck', gain: 0.111, lokal: true },
  muenzeRein: { set: 'muenzeRein', gain: 0.0902, lokal: true },
  muenzenFertig: { set: 'muenzenFertig', gain: 0.197, hall: 0.1, lokal: true, fest: true },
};

/** Länge der Schleifen in Sekunden. In der Datei steht davor und dahinter etwas mehr (SCHLEIFE_AB vorn), damit die Stille des MP3-Kodierers keine Naht hinterlässt */
export const SCHLEIFE_AB = 0.15;
export const SCHLEIFE = {
  'panzer-motor': 4.1584, 'panzer-fahrt': 4.1976, 'panzer-ketten': 3.2, 'panzer-turm': 2.5873, 'heli-aussen': 2.2763, 'heli-innen': 2.2763,
  raketenflug: 1.9504, 'suchkopf-fest': 0.6, 'bomber-aussen': 3.6064, 'bomber-innen': 3.7319, 'hercules-aussen': 4.0, 'hercules-innen': 4.0,
  drohne: 1.86, feuer: 5.0673, zone: 3.0, freifall: 4.0, 'umgebung-hof': 9.0, 'umgebung-halle': 9.0,
  'umgebung-hafen': 10.0, 'umgebung-insel': 10.0,
};

const klemm = (x) => Math.min(1, Math.max(0, x));
// Drehzahl wie bei den erzeugten Klängen: 0,7 ist normal
const drehzahl = (k) => 0.72 + 0.4 * k;

/**
 * Dauergeräusche (audio.loop). aussen: mit Ort in der Welt, innen: man sitzt selbst darin. Jede Spur: Aufnahme,
 * gain(k) und rate(k), k = Drehzahl oder Tempo (0 bis 1). vol: Lautstärke im Ganzen (im Spiel gemessen); fern: ab
 * so vielen Metern wird es deutlich dumpfer.
 */
export const MOTOR = {
  tank: {
    vol: { aussen: 0.72, innen: 0.31 }, fern: 70, k: 0.55,
    // Motor im Stand, Motor unter Last und Ketten blenden mit dem Tempo ineinander; der Turm hat einen eigenen Regler
    spuren: [
      ['panzer-motor', (k) => 1 - 0.75 * klemm((k - 0.55) / 0.35), (k) => 0.96 + 0.35 * klemm((k - 0.55) / 0.45)],
      ['panzer-fahrt', (k) => klemm((k - 0.56) / 0.3), (k) => 0.8 + 0.3 * klemm((k - 0.55) / 0.45)],
      ['panzer-ketten', (k) => 0.85 * klemm((k - 0.56) / 0.44) ** 0.7, (k) => 0.62 + 0.45 * klemm((k - 0.55) / 0.45)],
    ],
    turm: 'panzer-turm',
  },
  heli: { vol: { aussen: 0.82, innen: 0.46 }, fern: 160, k: 0.7, aussen: 'heli-aussen', innen: 'heli-innen' },
  bomber: { vol: { aussen: 0.92, innen: 0.45 }, fern: 260, k: 0.7, aussen: 'bomber-aussen', innen: 'bomber-innen' },
  transport: { vol: { aussen: 0.88, innen: 0.26 }, fern: 260, k: 0.7, aussen: 'hercules-aussen', innen: 'hercules-innen' },
  rocket: { vol: { aussen: 1, innen: 1 }, fern: 80, k: 0.7, aussen: 'raketenflug', innen: 'raketenflug' },
  drone: { vol: { aussen: 0.31, innen: 0.31 }, fern: 60, k: 0.7, aussen: 'drohne', innen: 'drohne' },
  fire: { vol: { aussen: 1.2, innen: 1.2 }, fern: 60, k: 0.7, aussen: 'feuer', innen: 'feuer' },
  // Fahrtwind: 1 = Sturzflug, 0 = am Fallschirm. Mit dem Tempo lauter, höher und heller
  wind: { vol: { aussen: 1.2, innen: 1.2 }, fern: 60, k: 1, hell: (k) => 900 + 11000 * k * k, spuren: [['freifall', (k) => 0.16 + 0.84 * k, (k) => 0.72 + 0.34 * k]] },
  // außerhalb der Zone im Battle Royale
  zone: { vol: { aussen: 0.22, innen: 0.22 }, fern: 60, k: 0.7, aussen: 'zone', innen: 'zone' },
};
for (const m of Object.values(MOTOR)) {
  if (!m.spuren) m.je = { aussen: [[m.aussen, (k) => 0.7 + 0.4 * k, drehzahl]], innen: [[m.innen, (k) => 0.7 + 0.4 * k, drehzahl]] };
}

/**
 * leise Umgebung je Karte: Aufnahme und Lautstärke. So leise, dass sie Schritte nicht zudeckt (gemessen gut 10 dB darunter;
 * in der Aufnahme sind dazu die Höhen um 1,8 kHz abgesenkt, in denen Schritte liegen)
 */
export const UMGEBUNG = {
  hof: ['umgebung-hof', 0.016],
  halle: ['umgebung-halle', 0.016],
  hafen: ['umgebung-hafen', 0.016],
  insel: ['umgebung-insel', 0.033],
};
