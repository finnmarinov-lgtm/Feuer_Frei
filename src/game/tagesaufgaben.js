// Tagesaufgaben (22.12.2026): jeden Tag drei neue, eine leichte, eine mittlere und eine schwere. Zusammen bringen sie
// genau so viele Münzen, wie eine Kiste kostet. Alle Spieler haben am selben Tag dieselben drei, das Datum legt sie fest;
// ein Server ist dafür nicht nötig.
//
// Der Stand steckt in drei gewöhnlichen Zählern des Fortschritts (cosmetics.js): 'tag:0' bis 'tag:2', jeweils
// Tagesnummer * 1000 + geschafft. So wächst der Wert immer nur, und das Konto kann ihn wie jeden anderen Zähler
// zusammenführen (der größere gilt), ohne dass alte Tage liegen bleiben.

// match: welche Zähler (count in cosmetics.js) dafür gelten; ein Name mit ':' am Ende meint alle, die so anfangen
const LEICHT = [
  { text: 'Schalte 8 Gegner aus', goal: 8, match: ['kill:'] },
  { text: 'Schaffe 3 Kopfschüsse', goal: 3, match: ['head:'] },
  { text: 'Schalte 4 Gegner mit Pistolen aus', goal: 4, match: ['kill:natter', 'kill:kobra', 'kill:hornisse'] },
  { text: 'Lege im Training 30 Klappziele um', goal: 30, match: ['targets'] },
  { text: 'Öffne 5 Beutekisten im Battle Royale', goal: 5, match: ['br:kiste'] },
  { text: 'Schalte 5 Gegner mit dem Falken aus', goal: 5, match: ['kill:falke'] },
  { text: 'Schalte 4 Gegner mit dem Keiler aus', goal: 4, match: ['kill:keiler'] },
];
const MITTEL = [
  { text: 'Schalte 15 Gegner aus', goal: 15, match: ['kill:'] },
  { text: 'Schalte 8 Gegner mit dem Wolf aus', goal: 8, match: ['kill:wolf'] },
  { text: 'Schaffe 7 Kopfschüsse', goal: 7, match: ['head:'] },
  { text: 'Komm im Battle Royale unter die besten 3', goal: 1, match: ['br:top'] },
  { text: 'Schalte 2 Gegner mit dem Messer aus', goal: 2, match: ['kill:messer'] },
  { text: 'Schalte 8 Gegner mit dem Luchs aus', goal: 8, match: ['kill:luchs'] },
  { text: 'Lege oder entschärfe 2 Bomben', goal: 2, match: ['plant', 'defuse'] },
  { text: 'Gewinne eine Partie', goal: 1, match: ['wins'] },
];
const SCHWER = [
  { text: 'Schalte 25 Gegner aus', goal: 25, match: ['kill:'] },
  { text: 'Hol dir im Battle Royale einen Versorgungsabwurf', goal: 1, match: ['br:abwurf'] },
  { text: 'Gewinne 2 Partien', goal: 2, match: ['wins'] },
  { text: 'Schalte 5 Gegner mit dem Adler aus', goal: 5, match: ['kill:adler'] },
  { text: 'Schaffe 12 Kopfschüsse', goal: 12, match: ['head:'] },
];
// Münzen je Stufe, zusammen 250 = eine Kiste (CASE.price)
const STUFEN = [[LEICHT, 60], [MITTEL, 80], [SCHWER, 110]];

const TAG = 86400000;
/** Nummer des heutigen Tages nach der Uhr des Spielers (0 = 1.1.2026) */
export function tagNr(now = new Date()) {
  return Math.max(1, Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(2026, 0, 1)) / TAG));
}

/**
 * Aufgaben eines Tages. Jede Stufe geht ihre Liste in einem festen Schritt durch, der keinen Teiler mit der Länge
 * hat: So kommen erst alle anderen dran, bevor sich eine wiederholt, und weil die Listen verschieden lang sind, kehrt
 * dieselbe Dreiergruppe erst nach 280 Tagen zurück. Zwei Aufgaben zum selben Zähler gibt es nie am selben Tag.
 */
export function aufgabenAm(tag) {
  const used = new Set();
  return STUFEN.map(([list, coins], i) => {
    let a = null;
    for (let k = 0; k < list.length; k++) {
      a = list[(tag * 3 + i + k) % list.length];
      if (!used.has(a.match[0])) break;
    }
    used.add(a.match[0]);
    return { ...a, i, key: `tag:${i}`, coins };
  });
}

const passt = (a, key) => a.match.some((m) => (m.endsWith(':') ? key.startsWith(m) : key === m));

/** Stand der heutigen Aufgaben: [{ text, goal, coins, value, done }] */
export function heute(stats, tag = tagNr()) {
  return aufgabenAm(tag).map((a) => {
    const v = stats[a.key] || 0;
    const value = Math.floor(v / 1000) === tag ? Math.min(a.goal, v % 1000) : 0;
    return { ...a, value, done: value >= a.goal };
  });
}

/**
 * Zähler key ist um n gewachsen: heutige Aufgaben weiterzählen. Liefert die, bei denen sich etwas getan hat
 * (fresh: gerade geschafft).
 */
export function zaehle(stats, key, n, tag = tagNr()) {
  const out = [];
  for (const a of heute(stats, tag)) {
    // steht dort schon ein späterer Tag (Uhr verstellt), zählt nichts mehr
    if (a.done || !passt(a, key) || Math.floor((stats[a.key] || 0) / 1000) > tag) continue;
    const value = Math.min(a.goal, a.value + n);
    stats[a.key] = tag * 1000 + value;
    out.push({ ...a, value, done: value >= a.goal, fresh: value >= a.goal });
  }
  return out;
}
