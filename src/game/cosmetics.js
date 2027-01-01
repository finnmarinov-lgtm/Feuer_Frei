import { heute, zaehle } from './tagesaufgaben.js';
import { FINISHES } from '../weapons/finishes.js';
import { LOADOUT, PISTOLS, STREAKS } from '../config.js';

// Skins und Aufgaben: Jede Waffe (und das Messer) hat drei Skins, dazu gibt es Spieler-Skins.
// Freigeschaltet wird jeder Skin durch eine Aufgabe (Abschüsse, Kopfschüsse, Bomben, Siege …).
// Weitere Skins gibt es nur aus Kisten (siehe "Kisten" unten); die kosten Marken, die man beim
// Spielen verdient.
// Der Fortschritt zählt im 1 gegen 1 (gegen die KI oder einen Freund), manche Aufgaben im Training.
// Alles steht im Browser-Speicher; welche Skins man trägt, steht in den Einstellungen (looks).

const KEY = 'feuer-frei-aufgaben';
// gesetzt nach dem Abmelden: ohne Konto gibt es auf diesem Gerät kein Startguthaben mehr
const NO_START_KEY = 'feuer-frei-kein-startgeld';
// alter Speicher des Regenbogen-Messers (Easter Egg vor den Aufgaben)
const OLD_GIFT_KEY = 'feuer-frei-geschenke';

// Welche Teile einer Waffe den Skin bekommen (Materialnamen aus Blender); kleine Teile wie Visier,
// Lauf, Gummi und Stifte bleiben
export const PAINT = {
  natter: ['SlideNitride', 'FramePolymer', 'GripStipple'],
  kobra: ['Steel', 'GunDark'],
  falke: ['Gunmetal', 'Polymer', 'GunDark'],
  keiler: ['Wood', 'ShotgunReceiver', 'Gunmetal'],
  wolf: ['Gunmetal', 'Wood', 'GunDark'],
  luchs: ['Anodized', 'Polymer', 'GunDark'],
  adler: ['OliveStock', 'Gunmetal', 'GunDark'],
  hornisse: ['HornetBody', 'Polymer', 'GunDark'],
  karambit: ['KarambitSteel'],
  butterfly: ['ButterflySteel'],
};
// Ärmel in der Ego-Ansicht tragen den Spieler-Skin
export const SLEEVE = ['Sleeve'];

// Die Waffen mit ihren Skins in der Reihenfolge der Waffenkammer
export const LOCKER = [
  { id: 'natter', name: 'Natter', skins: ['wueste', 'kirsch', 'neon'] },
  { id: 'kobra', name: 'Kobra', skins: ['nacht', 'gold', 'lava'] },
  { id: 'hornisse', name: 'Hornisse', skins: ['wueste', 'nacht', 'neon'] },
  { id: 'falke', name: 'Falke', skins: ['wald', 'ozean', 'galaxie'] },
  { id: 'keiler', name: 'Keiler', skins: ['wald', 'kupfer', 'lava'] },
  { id: 'wolf', name: 'Wolf', skins: ['arktis', 'gold', 'regenbogen'] },
  { id: 'luchs', name: 'Luchs', skins: ['nacht', 'chrom', 'neon'] },
  { id: 'adler', name: 'Adler', skins: ['arktis', 'kupfer', 'galaxie'] },
  { id: 'messer', name: 'Messer', skins: ['gold', 'galaxie', 'regenbogen'] },
  { id: 'spieler', name: 'Spieler', skins: ['wueste', 'wald', 'nacht', 'arktis', 'kupfer', 'galaxie', 'gold', 'strahlung'] },
];

// ---------- Kisten ----------
// Skins, die es nur aus Kisten gibt (Oberflächen mit tier in finishes.js). Eine Kiste kostet
// Marken; die verdient man beim Spielen (COIN_FOR). Echtes Geld gibt es nirgends.
export const CASE_SKINS = {
  natter: ['mint', 'rosa', 'karbon', 'plasma', 'diamant'],
  kobra: ['schwarz', 'titan', 'rubin', 'blutmond', 'diamant'],
  hornisse: ['orange', 'titan', 'tiger', 'plasma', 'diamant'],
  falke: ['orange', 'violett', 'stadt', 'gift', 'diamant'],
  keiler: ['titan', 'mint', 'zebra', 'blutmond', 'diamant'],
  wolf: ['schwarz', 'orange', 'karbon', 'tiger', 'plasma', 'diamant'],
  luchs: ['rosa', 'violett', 'bonbon', 'gift', 'diamant'],
  adler: ['titan', 'schwarz', 'stadt', 'smaragd', 'plasma', 'diamant'],
  messer: ['violett', 'mint', 'rubin', 'zebra', 'blutmond', 'diamant'],
  spieler: ['schwarz', 'rosa', 'stadt', 'bonbon', 'tiger', 'gift', 'diamant'],
};
for (const l of LOCKER) l.skins.push(...CASE_SKINS[l.id]);
const LOCKER_BY_ID = Object.fromEntries(LOCKER.map((l) => [l.id, l]));

/** Seltenheitsstufen von häufig nach selten: chance = Anteil beim Öffnen, refund = Marken für ein Doppeltes */
export const TIERS = {
  selten: { name: 'Selten', chance: 0.5, refund: 50 },
  episch: { name: 'Episch', chance: 0.26, refund: 100 },
  // Atombombe und die Waffe, die es nicht einfach so zu kaufen gibt (beide für immer); hat man beide schon,
  // gibt es dafür Marken
  spezial: { name: 'Spezial', chance: 0.12, refund: 150 },
  legendaer: { name: 'Legendär', chance: 0.1, refund: 250 },
  jackpot: { name: 'Jackpot', chance: 0.02, refund: 0 },
};
/**
 * price = Preis einer Kiste, start = Startguthaben (eine Kiste geschenkt), account = Geschenk fürs
 * Konto (zählt, solange man angemeldet ist), jackpotCoins = Marken zusätzlich zum Diamant-Skin,
 * jackpotAll = Marken, wenn man schon alle Diamant-Skins hat
 */
export const CASE = { price: 250, start: 250, account: 1000, jackpotCoins: 1000, jackpotAll: 2500 };
// Spezial: weight = wie oft im Verhältnis zu den anderen. 'serie': Abschussserie, 'waffe': Waffe, beide für immer
// freigeschaltet (Finns Wunsch vom 11.12.2026; vorher gab es Serien als Gutschein zum einmaligen Einsetzen).
// Was man schon hat, kommt nicht noch einmal; hat man alles, gibt es Marken.
const SPECIALS = [
  { kind: 'waffe', target: 'hornisse', weight: 60 },
  { kind: 'serie', target: 'atombombe', weight: 40 },
];
/** alles, was in der Kiste steckt: { kind ('skin', 'serie', 'waffe'), target, skin, tier, id } */
export const CASE_ITEMS = [
  ...LOCKER.flatMap((l) => CASE_SKINS[l.id].map((skin) => (
    { kind: 'skin', target: l.id, skin, tier: FINISHES[skin].tier, id: `k:${l.id}:${skin}` }))),
  ...SPECIALS.map((s) => ({ ...s, skin: 'standard', tier: 'spezial', id: `${s.kind === 'waffe' ? 'w' : 's'}:${s.target}` })),
];
const CASE_IDS = new Set(CASE_ITEMS.filter((i) => i.kind === 'skin').map((i) => i.id));
// Marken fürs Spielen, nach Zähler (Anfang des Namens); Training (targets) gibt nichts
const COIN_FOR = [['kill:', 10], ['head:', 5], ['plant', 15], ['defuse', 15], ['wins', 100], ['banane', 100000], ['drohne', 15], ['nuke', 250]];
/**
 * Abschüsse und Siege zählen je nach Gegner verschieden viel: gegen die KI nach ihrer Stärke,
 * gegen Menschen doppelt (mit dem Grundwert aus COIN_FOR malgenommen)
 */
export const COIN_RATE = { anfaenger: 0.5, leicht: 1, mittel: 1.5, schwer: 2.5, mensch: 2 };
/** Marken für einen Zähler bei diesem Faktor (für Anzeigen) */
export const coinsFor = (key, rate = 1) => Math.round(coinFor(key) * rate);
const coinFor = (key) => COIN_FOR.find(([start]) => key === start || (start.endsWith(':') && key.startsWith(start)))?.[1] || 0;
// Zähler im Fortschritt: verdiente und ausgegebene Marken, geöffnete Kisten. Beide Marken-Zähler
// wachsen nur, so führt das Konto sie wie alle Zähler zusammen (der größere Wert gilt).
const PLUS = 'm:plus';
const MINUS = 'm:minus';
const OPENED = 'kisten';

// Aufgaben: stat = Zähler, goal = Ziel, reward = [Waffe/'messer'/'spieler', Skin]
// Zähler: kill:<waffe>, head:<waffe>, kill:luftschlag, plant, defuse, wins, win:<modus>, win:schwer, targets,
// banane (goldene Banane eingesammelt, siehe banana.js), drohne (feindliche Spähdrohne abgeschossen),
// nuke (Atombombe gezündet), pistolen (Abschüsse mit Natter und Kobra zusammen)
const k = (w, goal, skin, name) => ({ id: `${w}-${skin}`, stat: `kill:${w}`, goal, reward: [w, skin], text: `${goal} Abschüsse mit ${name}` });
const h = (w, goal, skin, name) => ({ id: `${w}-${skin}`, stat: `head:${w}`, goal, reward: [w, skin], text: `${goal} Kopfschüsse (Abschüsse) mit ${name}` });
export const TASKS = [
  k('natter', 5, 'wueste', 'der Natter'), h('natter', 3, 'kirsch', 'der Natter'), k('natter', 25, 'neon', 'der Natter'),
  k('kobra', 5, 'nacht', 'der Kobra'), h('kobra', 5, 'gold', 'der Kobra'),
  { id: 'kobra-lava', stat: 'win:pistolen', goal: 1, reward: ['kobra', 'lava'], text: 'Gewinne eine Partie bei „Nur Pistolen“' },
  // schaltet eine Waffe frei (weapon), die es sonst nur aus Kisten gibt
  { id: 'w:hornisse', stat: 'pistolen', goal: 25, reward: ['hornisse', 'waffe'], weapon: 'hornisse', text: '25 Abschüsse mit Pistolen' },
  k('hornisse', 8, 'wueste', 'der Hornisse'), h('hornisse', 5, 'nacht', 'der Hornisse'),
  { id: 'hornisse-neon', stat: 'drohne', goal: 3, reward: ['hornisse', 'neon'], text: 'Schieße 3 feindliche Spähdrohnen ab' },
  k('falke', 10, 'wald', 'der Falke'), h('falke', 5, 'ozean', 'der Falke'), k('falke', 40, 'galaxie', 'der Falke'),
  k('keiler', 5, 'wald', 'der Keiler'), k('keiler', 15, 'kupfer', 'der Keiler'), k('keiler', 40, 'lava', 'der Keiler'),
  k('wolf', 10, 'arktis', 'dem Wolf'), h('wolf', 10, 'gold', 'dem Wolf'), k('wolf', 50, 'regenbogen', 'dem Wolf'),
  k('luchs', 10, 'nacht', 'dem Luchs'), h('luchs', 8, 'chrom', 'dem Luchs'), k('luchs', 40, 'neon', 'dem Luchs'),
  k('adler', 3, 'arktis', 'dem Adler'), k('adler', 15, 'kupfer', 'dem Adler'),
  { id: 'adler-galaxie', stat: 'win:adler', goal: 1, reward: ['adler', 'galaxie'], text: 'Gewinne eine Partie bei „Scharfschützen“' },
  k('messer', 3, 'gold', 'dem Messer'), k('messer', 10, 'galaxie', 'dem Messer'),
  { id: 'messer-regenbogen', stat: 'win:schwer', goal: 1, reward: ['messer', 'regenbogen'], text: 'Besiege die KI auf „Schwer“' },
  { id: 'spieler-wueste', stat: 'wins', goal: 3, reward: ['spieler', 'wueste'], text: 'Gewinne 3 Partien im 1 gegen 1 (KI oder Freund)' },
  { id: 'spieler-wald', stat: 'plant', goal: 5, reward: ['spieler', 'wald'], text: 'Lege 5 Bomben' },
  { id: 'spieler-nacht', stat: 'defuse', goal: 3, reward: ['spieler', 'nacht'], text: 'Entschärfe 3 Bomben' },
  { id: 'spieler-arktis', stat: 'targets', goal: 100, reward: ['spieler', 'arktis'], text: 'Lege im Training 100 Klappziele um' },
  { id: 'spieler-kupfer', stat: 'kill:luftschlag', goal: 3, reward: ['spieler', 'kupfer'], text: 'Schalte 3 Gegner mit dem Luftschlag aus' },
  { id: 'spieler-galaxie', stat: 'win:online', goal: 3, reward: ['spieler', 'galaxie'], text: 'Gewinne 3 Partien online gegen einen Freund' },
  // Gold gibt es nur über die goldene Banane, die selten mitten in einer Runde auftaucht (bis
  // 14.10.2026 gab es Gold für 3 Luftschlag-Abschüsse; wer es so bekommen hat, behält es)
  { id: 'spieler-strahlung', stat: 'nuke', goal: 1, reward: ['spieler', 'strahlung'], text: 'Zünde eine Atombombe' },
  { id: 'spieler-gold', stat: 'banane', goal: 1, reward: ['spieler', 'gold'], text: 'Schnapp dir die goldene Banane (taucht ganz selten mitten in einer Runde auf)' },
];
const TASK_BY_REWARD = Object.fromEntries(TASKS.map((t) => [t.reward.join(':'), t]));

/** Aufgabe, die einen Skin freischaltet */
export const taskFor = (target, skin) => TASK_BY_REWARD[`${target}:${skin}`] || null;

// ---------- Fortschritt ----------

let state = load();
const listeners = new Set();

function load() {
  let s = { stats: {}, done: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') {
      s = { stats: raw.stats && typeof raw.stats === 'object' ? raw.stats : {}, done: Array.isArray(raw.done) ? raw.done : [] };
    }
    // wer das Regenbogen-Messer schon als Geschenk hatte, behält es
    const old = JSON.parse(localStorage.getItem(OLD_GIFT_KEY) || '[]');
    if (Array.isArray(old) && old.includes('regenbogen') && !s.done.includes('messer-regenbogen')) {
      s.done.push('messer-regenbogen');
      s.stats['win:schwer'] = Math.max(1, s.stats['win:schwer'] || 0);
    }
    // Abschüsse mit Pistolen von früher zählen für die Hornisse mit
    if (s.stats.pistolen === undefined) s.stats.pistolen = (s.stats['kill:natter'] || 0) + (s.stats['kill:kobra'] || 0);
    // Aufgaben, deren Ziel der Zähler schon erreicht hat (neu dazugekommen oder umgestellt, z. B.
    // Kupfer für 3 Luftschlag-Abschüsse): gleich als geschafft zählen
    for (const t of TASKS) if (!s.done.includes(t.id) && (s.stats[t.stat] || 0) >= t.goal) s.done.push(t.id);
  } catch {
    // ohne Speicher gilt der Fortschritt nur bis zum Neuladen
  }
  return s;
}

// nach jedem Speichern (für das Konto: Fortschritt auch dort sichern)
const savedListeners = new Set();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // egal
  }
  for (const fn of savedListeners) fn();
}

/** Zuhören: fn() nach jeder Änderung des Fortschritts */
export function onProgressSaved(fn) {
  savedListeners.add(fn);
  return () => savedListeners.delete(fn);
}

/** Fortschritt für das Konto */
export const progressSnapshot = () => ({ stats: { ...state.stats }, done: [...state.done] });

/**
 * Fortschritt aus dem Konto dazunehmen: je Zähler der größere Wert, geschaffte Aufgaben alle.
 * Liefert die dabei neu geschafften Aufgaben (deren Skins kommen dazu).
 */
export function mergeProgress(p) {
  if (!p || typeof p !== 'object') return [];
  let changed = false;
  if (p.stats && typeof p.stats === 'object') {
    for (const [key, v] of Object.entries(p.stats)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > (state.stats[key] || 0)) {
        state.stats[key] = v;
        changed = true;
      }
    }
  }
  const fresh = [];
  const ids = new Set(TASKS.map((t) => t.id));
  for (const id of Array.isArray(p.done) ? p.done : []) {
    if (state.done.includes(id)) continue;
    if (ids.has(id)) fresh.push(TASKS.find((t) => t.id === id));
    // Skins aus Kisten stehen als 'k:<waffe>:<skin>' in derselben Liste
    else if (!CASE_IDS.has(id)) continue;
    state.done.push(id);
    changed = true;
  }
  if (changed) save();
  return fresh;
}

/** Fortschritt vom Gerät nehmen (beim Abmelden: er bleibt im Konto) */
export function resetProgress() {
  state = { stats: {}, done: [] };
  // das Startguthaben für Kisten gibt es nur einmal, nicht nach jedem Abmelden neu (siehe coins)
  noStart = true;
  try {
    localStorage.setItem(NO_START_KEY, '1');
  } catch {
    // egal
  }
  save();
}

// Tagesaufgaben (tagesaufgaben.js): fn(aufgabe) bei jedem Fortschritt
const dailyListeners = new Set();
export function onDaily(fn) {
  dailyListeners.add(fn);
  return () => dailyListeners.delete(fn);
}
/** heutige Aufgaben mit Stand */
export const dailyTasks = () => heute(state.stats);

/** Zuhören: fn({ task, value, done }) bei jedem Fortschritt einer Aufgabe */
export function onProgress(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const stat = (key) => state.stats[key] || 0;
export const isDone = (task) => state.done.includes(task.id);

/**
 * Zähler erhöhen; meldet Fortschritt und neu geschaffte Aufgaben. rate = Faktor für die Marken
 * (COIN_RATE: Stärke des Gegners)
 */
export function count(key, n = 1, rate = 1) {
  if (!(n > 0)) return;
  state.stats[key] = (state.stats[key] || 0) + n;
  const c = coinsFor(key, rate) * n;
  if (c) {
    state.stats[PLUS] = (state.stats[PLUS] || 0) + c;
    gain += c;
  }
  for (const a of zaehle(state.stats, key, n)) {
    if (a.fresh) {
      state.stats[PLUS] = (state.stats[PLUS] || 0) + a.coins;
      gain += a.coins;
    }
    for (const fn of dailyListeners) fn(a);
  }
  const fresh = [];
  for (const t of TASKS) {
    if (t.stat !== key || isDone(t)) continue;
    const value = Math.min(t.goal, state.stats[key]);
    const done = value >= t.goal;
    if (done) {
      state.done.push(t.id);
      fresh.push(t);
    }
    for (const fn of listeners) fn({ task: t, value, done });
  }
  save();
  return fresh;
}

/** Skin freigeschaltet? ('standard' immer; sonst über seine Aufgabe oder aus einer Kiste) */
export function unlocked(target, skin) {
  if (!skin || skin === 'standard') return true;
  const t = taskFor(target, skin);
  return t ? isDone(t) : state.done.includes(`k:${target}:${skin}`);
}

// ---------- Waffen und Abschussserien freischalten ----------

/** Aufgabe, die eine Waffe freischaltet (null: gibt es ohne) */
export const unlockTask = (weapon) => TASKS.find((t) => t.weapon === weapon) || null;

/** darf man diese Waffe kaufen? (besondere Waffen erst nach Aufgabe oder Kiste) */
export function weaponUnlocked(weapon) {
  const t = unlockTask(weapon);
  return !t || isDone(t);
}

/**
 * Ausrüstung: zwei verschiedene Pistolen, die man hat, und eine Abschussserie. Was fehlt oder nicht passt,
 * kommt aus der Vorgabe (LOADOUT in config.js).
 */
export function cleanLoadout(raw) {
  const ok = (id) => PISTOLS.includes(id) && weaponUnlocked(id);
  const pistols = [...new Set(Array.isArray(raw?.pistols) ? raw.pistols.filter(ok) : [])].slice(0, 2);
  for (const id of [...LOADOUT.pistols, ...PISTOLS]) if (pistols.length < 2 && ok(id) && !pistols.includes(id)) pistols.push(id);
  const streak = typeof raw?.streak === 'string' && STREAKS[raw.streak] && streakUnlocked(raw.streak) ? raw.streak : LOADOUT.streak;
  return { pistols, streak };
}

/** neu freigeschaltete Pistole gleich ins Kaufmenü: statt der Natter (die gibt es ohnehin zu jeder Runde) */
export function withPistol(raw, id) {
  const l = cleanLoadout(raw);
  if (l.pistols.includes(id) || !l.pistols.includes('natter')) return l;
  return cleanLoadout({ ...l, pistols: l.pistols.map((p) => (p === 'natter' ? id : p)) });
}

/**
 * hat man diese Abschussserie? Spähdrohne und Luftschlag immer, die Atombombe erst aus einer Kiste. Wer vor
 * dem 11.12.2026 einen Gutschein für die Atombombe aus einer Kiste gezogen hatte (Zähler g:atombombe), hat sie
 * damit auch für immer.
 */
export function streakUnlocked(id) {
  if (!STREAKS[id]?.unlock) return !!STREAKS[id];
  return state.done.includes(`s:${id}`) || (state.stats[`g:${id}`] || 0) > 0;
}

// ---------- Erkennungsmarken (im Code coins) und Kisten ----------

let gain = 0;
// Geschenk fürs Konto: Es wird nirgends gespeichert, sondern zählt einfach mit, solange man
// angemeldet ist. So gibt es das Geschenk auf jedem Gerät genau einmal, und Ab- und wieder Anmelden
// bringt nichts ein.
let accountBonus = 0;
// Geschenke für einzelne Konten, zusätzlich zu CASE.account (Name klein geschrieben; Kontonamen
// sind ohne Groß- und Kleinschreibung eindeutig, siehe supabase/konto.sql). Finns eigenes Konto.
const ACCOUNT_GIFTS = { 'finnderzerstörer': 1000000 };
// Nach dem Abmelden ist der Fortschritt vom Gerät verschwunden. Gäbe es dann wieder das
// Startguthaben, könnte man damit eine Kiste öffnen, sich anmelden und den Skin behalten, ohne
// dass das Konto dafür bezahlt hat. Im Konto selbst bleibt das Startguthaben erhalten.
let noStart = false;
try {
  noStart = localStorage.getItem(NO_START_KEY) === '1';
} catch {
  // ohne Speicher gilt das Startguthaben
}

/** angemeldet (mit welchem Namen) oder nicht (main.js meldet jede Änderung) */
export function setAccountBonus(on, name = '') {
  accountBonus = on ? CASE.account + (ACCOUNT_GIFTS[String(name || '').toLowerCase()] || 0) : 0;
}

/** Marken auf dem Konto */
export const coins = () => Math.max(0, (accountBonus ? CASE.start + accountBonus : noStart ? 0 : CASE.start)
  + (state.stats[PLUS] || 0) - (state.stats[MINUS] || 0));

/** beim Spielen verdiente Marken seit dem letzten Aufruf (für die Auswertung nach der Partie) */
export function takeCoinGain() {
  const g = gain;
  gain = 0;
  return g;
}

export const casesOpened = () => state.stats[OPENED] || 0;
export const ownsCaseItem = (item) => (item.kind === 'serie' ? streakUnlocked(item.target) : state.done.includes(item.id));

const pick = (list, rng) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

// aus einer Stufe ziehen; bei den Spezialgewinnen nach Gewicht
function pickFrom(list, rng) {
  if (!list[0]?.weight) return pick(list, rng);
  let r = rng() * list.reduce((n, i) => n + i.weight, 0);
  for (const i of list) {
    r -= i.weight;
    if (r < 0) return i;
  }
  return list[0];
}

/** Stufe auswürfeln (nach TIERS.chance) */
export function rollTier(rng = Math.random) {
  let r = rng();
  for (const [id, t] of Object.entries(TIERS)) {
    r -= t.chance;
    if (r < 0) return id;
  }
  return 'selten';
}

/** ein zufälliger Inhalt, gewichtet wie beim Öffnen (für die Rolle, die am Gewinn vorbeiläuft) */
export function rollItem(rng = Math.random) {
  const tier = rollTier(rng);
  return pickFrom(CASE_ITEMS.filter((i) => i.tier === tier), rng);
}

/**
 * Kiste öffnen: zieht den Preis ab und würfelt. Liefert null, wenn die Marken nicht reichen, sonst
 * { item, fresh, refund, bonus }: fresh = neuer Skin, Waffe oder Serie; refund = Marken für ein Doppeltes;
 * bonus = Marken aus dem Jackpot. Der Jackpot gibt immer einen Diamant-Skin, den man noch nicht hat (hat
 * man alle: item = irgendeiner davon, fresh = false und dafür mehr Marken).
 */
export function openCase(rng = Math.random) {
  if (coins() < CASE.price) return null;
  state.stats[MINUS] = (state.stats[MINUS] || 0) + CASE.price;
  state.stats[OPENED] = (state.stats[OPENED] || 0) + 1;
  const tier = rollTier(rng);
  // eine Waffe oder Serie, die man schon hat, kommt nicht noch einmal (hat man alle: Marken statt dessen)
  const all = CASE_ITEMS.filter((i) => i.tier === tier);
  const special = all.filter((i) => i.kind === 'skin' || !ownsCaseItem(i));
  const pool = special.length ? special : all;
  const open = pool.filter((i) => !ownsCaseItem(i));
  const item = pickFrom(tier === 'jackpot' && open.length ? open : pool, rng);
  const fresh = !ownsCaseItem(item);
  if (fresh) state.done.push(item.id);
  const refund = fresh ? 0 : TIERS[tier].refund;
  const bonus = tier === 'jackpot' ? (fresh ? CASE.jackpotCoins : CASE.jackpotAll) : 0;
  if (refund + bonus) state.stats[PLUS] = (state.stats[PLUS] || 0) + refund + bonus;
  save();
  return { item, fresh, refund, bonus };
}

/** nächste offene Aufgabe für eine Waffe (für die Live-Anzeige im Spiel) */
export function nextTaskFor(target) {
  const l = LOCKER_BY_ID[target];
  if (!l) return null;
  for (const skin of l.skins) {
    const t = taskFor(target, skin);
    if (t && !isDone(t)) return t;
  }
  return null;
}

// ---------- getragene Skins (looks) ----------

/** Standard: überall Stahl bzw. Teamfarben */
export const emptyLooks = () => ({ weapons: {}, player: 'standard' });

/**
 * Skins aus Einstellungen oder vom Netz prüfen: nur bekannte Namen, die zur Waffe passen.
 * mine = true: außerdem nur freigeschaltete (die eigenen); vom Gegner wird alles Gültige angezeigt.
 */
export function cleanLooks(raw, mine = false) {
  const out = emptyLooks();
  if (!raw || typeof raw !== 'object') return out;
  const ok = (target, skin) => typeof skin === 'string' && FINISHES[skin]
    && LOCKER_BY_ID[target]?.skins.includes(skin) && (!mine || unlocked(target, skin));
  if (raw.weapons && typeof raw.weapons === 'object') {
    for (const l of LOCKER) {
      if (l.id === 'spieler') continue;
      const s = raw.weapons[l.id];
      if (ok(l.id, s)) out.weapons[l.id] = s;
    }
  }
  if (ok('spieler', raw.player)) out.player = raw.player;
  return out;
}

/** Skin einer Waffe ('messer' für beide Messer) oder 'standard' */
export const skinOf = (looks, target) => (target === 'spieler' ? looks?.player : looks?.weapons?.[target]) || 'standard';
