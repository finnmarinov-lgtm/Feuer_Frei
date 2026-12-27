// Tabelle der Klänge, die seit 27.12.2026 aus Aufnahmen kommen statt aus erzeugten Tönen (audio.js spielt sie ab).
// Gebaut mit earshot aus Einzelklängen, siehe public/lizenzen/klaenge.txt. Fehlt eine Datei oder ist sie noch nicht
// geladen, spielt audio.js den früheren erzeugten Klang.

/** Fassungen je Aufnahme: bei 1 heißt die Datei wie die Aufnahme, sonst name-1.mp3 bis name-n.mp3 */
export const SATZ = {
//SATZ//
};

/**
 * Klang im Spiel (audio.play) -> Aufnahme. gain: Lautstärke, gemessen an den früheren Klängen (wer mit Schritten und
 * Handgriffen zu tun hat, ist gleich laut geblieben: wie weit man sie hört, gehört zum Spiel); hall: Anteil im Hall;
 * ref: Abstand in Metern, ab dem es leiser wird; air: mit der Entfernung auch dumpfer; lokal: ohne Ort, überall gleich
 * laut; fest: Tonhöhe schwankt nicht (Töne, Melodien, Warntöne)
 */
export const KLANG = {
//KLANG//
};

/** Länge der Schleifen in Sekunden. In der Datei steht davor und dahinter etwas mehr (SCHLEIFE_AB vorn), damit die Stille des MP3-Kodierers keine Naht hinterlässt */
export const SCHLEIFE_AB = 0.15;
export const SCHLEIFE = {
//LAENGE//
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
