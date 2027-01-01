import { medalIcon, medalName } from './game/medaillen.js';
import { Renderer } from './engine/renderer.js';
import { preferSimpleContext } from './engine/leistung.js';
import { Physics } from './engine/physics.js';
import { loadAssets } from './engine/assets.js';
import { ACTIONS, Input, keyLabel } from './engine/input.js';
import { Audio } from './engine/audio.js';
import { Game } from './game/game.js';
import { Lobby } from './ui/lobby.js';
import { TouchControls, wantsTouch } from './ui/touch.js';
import { LEVELS } from './ai/bot.js';
import { BotNet } from './ai/botnet.js';
import { OfflineNet, royaleRoster } from './game/royale.js';
import { parseCode } from './net/net.js';
import { maskUrl, session, setUrlLobby } from './net/session.js';
import { loadSettings, saveSettings, QUALITY, SENSITIVITY } from './settings.js';
import {
  CASE, COIN_RATE, LOCKER, cleanLoadout, cleanLooks, coins, coinsFor, dailyTasks, emptyLooks, mergeProgress, onDaily, onProgress, onProgressSaved, progressSnapshot,
  resetProgress, setAccountBonus, skinOf, takeCoinGain, withPistol,
} from './game/cosmetics.js';
import { Konto } from './net/konto.js';
import { rude } from './names.js';
import { FINISHES } from './weapons/finishes.js';
import { Locker } from './ui/locker.js';
import { Muenzen } from './ui/muenzen.js';
import { Kisten } from './ui/kisten.js';
import { ARMS, ROYALE } from './config.js';
import { MAP, MAPS, setMap } from './world/map.js';
import { TEAM_NAMES, otherTeam } from './game/sides.js';
import { zaehleAufruf } from './net/zaehler.js';
import { Online } from './net/online.js';
import { angaben, geld, locale, setSprache, sprache, starteUebersetzung, t } from './i18n.js';
import { starteFehleranzeige, zeigeFehler, zeigeGrafikAusfall } from './ui/fehler.js';
import { initBewertung } from './ui/bewertung.js';
import { initKlicks } from './ui/klicks.js';

starteUebersetzung();
starteFehleranzeige();
zaehleAufruf();

const $ = (id) => document.getElementById(id);
const SCREENS = ['loading', 'menu', 'lobby', 'bots', 'royale', 'locker', 'kisten', 'konto', 'bewerten', 'pause', 'settings', 'results', 'click-resume'];
const BOT_KEY = 'feuer-frei-ki';
const MAP_KEY = 'feuer-frei-karte';
const BOT_INFO = {
  anfaenger: 'Reagiert sehr langsam, trifft kaum, kauft keine Gewehre und fordert keine Luftschläge an. Zum Üben.',
  leicht: 'Reagiert langsam, trifft selten und läuft beim Schießen herum. Gut zum Reinkommen.',
  mittel: 'Solider Gegner: bleibt zum Schießen stehen, hört deine Schritte, fordert Luftschläge an.',
  schwer: 'Reagiert blitzschnell, trifft oft den Kopf und spielt die Bombe klug. Wer sie besiegt, bekommt eine Überraschung.',
};
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtMoney = geld;
const nextFrame = () => new Promise((r) => setTimeout(r, 0));

// Vorschau (Waffe oder Figur, die sich rechts dreht) nur dort, wo sie hingehört; im Hauptmenü steht
// stattdessen die eigene Figur in der Mitte
const SHOWCASE_SCREENS = new Set(['locker', 'kisten']);
let onShow = null;
// Marken-Zähler im Hauptmenü (setupMenus legt ihn an); aus diesem Knopf fliegen die Marken der letzten Partie
let muenzen = null;
let gespielt = 'btn-duel';

// Bilder der Menüs und des Kaufmenüs erst holen, wenn das Hauptmenü steht: Sie sollen den Start nicht aufhalten
function ladeBilder() {
  setTimeout(() => {
    for (const img of document.querySelectorAll('img[data-bild]')) {
      img.src = img.dataset.bild;
      delete img.dataset.bild;
    }
  }, 60);
}

function show(name) {
  for (const s of SCREENS) $(s).hidden = s !== name;
  // Die Bögen decken nur die linke Seite ab: rechts daneben soll keine halbe Spielanzeige stehen
  document.body.classList.toggle('im-menue', !!name && name !== 'click-resume');
  document.body.classList.toggle('klick', name === 'click-resume');
  onShow?.(name);
}

const settings = loadSettings();
// zuletzt gewählte Karte (für Hauptmenü und Training)
try {
  setMap(localStorage.getItem(MAP_KEY) || 'hof');
} catch {
  // ohne Speicher gilt der Hof
}
// früher gab es nur das Regenbogen-Messer (knifeFinish): in die Skins übernehmen
if (settings.knifeFinish && settings.knifeFinish !== 'standard' && !settings.looks) {
  settings.looks = { weapons: { messer: settings.knifeFinish } };
}
delete settings.knifeFinish;
// nur freigeschaltete Skins tragen
settings.looks = cleanLooks(settings.looks, true);

async function boot() {
  // schwacher Grafikchip (bekannt oder vermutet): sparsamer Weg zum Bildschirm (siehe engine/leistung.js)
  const renderer = new Renderer($('game'), { simple: preferSimpleContext() });
  const bar = $('load-bar');
  const text = $('load-text');
  const physics = await Physics.create();
  const assets = await loadAssets(renderer.renderer, (f) => { bar.style.width = `${Math.round(f * 100)}%`; });
  text.textContent = 'Baue Arena …';
  await nextFrame();
  const input = new Input(renderer.canvas);
  input.centerPointer = settings.centerPointer;
  input.setKeys(settings.keys);
  const audio = new Audio();
  audio.setVolume(settings.volume);
  initKlicks(audio);
  const game = new Game({ renderer, physics, assets, input, audio, settings });
  onShow = (name) => {
    if (name === 'menu') muenzen?.los();
    else muenzen?.stopp();
    // Hauptmenü: die eigene Figur mit ihrem Skin groß in der Mitte (im Feld #menu-figur)
    if (name === 'menu') game.setShowcase({ target: 'spieler', skin: skinOf(game.looks, 'spieler'), stage: $('menu-figur') });
    else if (!SHOWCASE_SCREENS.has(name)) game.setShowcase(null);
  };
  text.textContent = 'Bereite Grafik vor …';
  await nextFrame();
  // meldet ein Grafiktreiber nie "fertig übersetzt", nach 10 s trotzdem weiter (dann ruckelt höchstens
  // das erste Bild)
  await Promise.race([game.warmup(), new Promise((r) => setTimeout(r, 10000))]);
  // messen, was der Rechner schafft: passende Grafikstufe und Auflösung von Anfang an
  try {
    await game.tune();
  } catch (err) {
    console.warn('Messung der Grafik ging nicht:', err);
  }
  // Fenstergröße: game.frame prüft sie in jedem Bild und zeichnet gleich danach. Ein eigener
  // resize-Listener leerte die Leinwand außerhalb des Bilds (kurz schwarz, und danach gleich noch einmal).
  // Grafik vom Gerät zurückgesetzt (Treiberproblem, zu wenig Speicher): Three.js baut sie wieder auf,
  // wenn sie zurückkommt; bis dahin steht das Bild, also Bescheid sagen
  renderer.canvas.addEventListener('webglcontextlost', () => zeigeGrafikAusfall(true));
  renderer.canvas.addEventListener('webglcontextrestored', () => {
    renderer.needsShadowBake = true;
    zeigeGrafikAusfall(false);
  });

  const { lobby, touch, konto } = setupMenus(game, input, audio);

  let last = performance.now();
  const loop = (now) => {
    // das nächste Bild zuerst anfordern: Sonst hielte ein einziger Fehler das ganze Spiel an (das Bild
    // stünde, nichts reagierte mehr), und niemand sähe, warum
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    try {
      // now: Zeitstempel des Bilds vom Browser, passt genau zu dt (Zeitstempel fürs Netz)
      game.frame(dt, now);
      touch.update();
    } catch (err) {
      zeigeFehler(err);
    }
  };
  requestAnimationFrame(loop);

  // Spieler online: im Hauptmenü, sobald außer einem selbst noch jemand spielt
  const online = new Online();
  online.onChange = ({ online: n, spiel }) => {
    $('menu-online').hidden = n < 2;
    const de = sprache() === 'de';
    let text = `${n} online`;
    if (spiel) text += de ? `, ${spiel} ${spiel === 1 ? 'spielt' : 'spielen'} gerade` : `, ${spiel} in a match`;
    $('menu-online-text').textContent = text;
  };
  setInterval(() => online.setWhere(game.state === 'menu' ? 'menu' : 'spiel'), 2000);

  show('menu');
  ladeBilder();
  // Einladungslink (…?lobby=CODE): gleich der Lobby beitreten
  const params = new URLSearchParams(location.search);
  const code = parseCode(params.get('lobby'));
  if (code) lobby.open(code);
  if (import.meta.env.DEV) {
    window.__game = game;
    window.__lobby = lobby;
    window.__touch = touch;
    window.__konto = konto;
  }
}

function setupMenus(game, input, audio) {
  let pendingResume = false;
  // in dieser Partie freigeschaltete Skins (für die Auswertung)
  let freshSkins = [];
  let settingsBack = 'menu';
  let duelOpts = null;
  let duelNet = null;
  let teamOpts = null;
  let teamNet = null;

  const leaveGuard = (e) => {
    e.preventDefault();
    e.returnValue = '';
  };

  function enterFullscreen() {
    if (!settings.fullscreen || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      // Im Vollbild fängt Chrome damit auch Strg+W ab (Ducken + Vorwärts); auf dem Handy quer
      .then(() => (input.touch ? screen.orientation?.lock?.('landscape') : navigator.keyboard?.lock?.()))
      .catch(() => {});
  }

  async function lockOrAsk() {
    // Touchscreen: kein Mauszeiger zum Fangen, es geht einfach weiter
    if (input.touch) {
      if (pendingResume) {
        pendingResume = false;
        game.state = 'playing';
      }
      if (game.state === 'playing') show(null);
      return;
    }
    await input.lock();
    if (document.pointerLockElement !== input.canvas) {
      $('click-title').textContent = 'Klicken zum Weiterspielen';
      $('click-hint').textContent = '';
      show('click-resume');
    }
  }

  function syncFullscreenButton() {
    const off = input.touch || !!document.fullscreenElement || !document.documentElement.requestFullscreen;
    $('btn-fullscreen').hidden = off;
    $('pause-fullscreen').hidden = off;
  }

  function syncPauseTexts() {
    syncFullscreenButton();
    const duel = game.mode === 'duel';
    const online = duel && game.match.online;
    $('pause-note').hidden = !online;
    $('btn-quit').textContent = game.match.teamMode ? 'Spiel verlassen' : online ? 'Duell verlassen' : duel ? 'Spiel beenden' : 'Training beenden';
  }

  async function start() {
    freshSkins = [];
    takeCoinGain();
    audio.init();
    enterFullscreen();
    show(null);
    game.startMatch();
    input.enabled = true;
    window.addEventListener('beforeunload', leaveGuard);
    await lockOrAsk();
  }

  // Duell startet von selbst (Countdown), die Maus lässt sich aber erst nach einem Klick fangen
  function startDuel(net, opts) {
    if (!opts.resume) freshSkins = [];
    if (!opts.resume) takeCoinGain();
    duelNet = net;
    duelOpts = opts;
    audio.init();
    game.startDuel(net, opts);
    // Wiedereinstieg in eine schon beendete Partie: die Auswertung ist bereits zu sehen
    if (game.state !== 'playing') return;
    input.enabled = true;
    window.addEventListener('beforeunload', leaveGuard);
    const m = game.match;
    const tap = input.touch ? 'Tippen' : 'Klicken';
    $('click-title').textContent = opts.resume ? `Zurück im Duell – ${tap} zum Weiterspielen` : `${tap} zum Spielen`;
    const who = net.bot ? `${opts.theirName} · ${net.levelName}` : opts.theirName;
    const place = `${MAPS[m.cfg.map].name}${m.arms.allow ? ` · ${m.arms.name}` : ''}`;
    let hint = `1 gegen 1 gegen ${who} · ${place} · Kaufzeit läuft, ${game.hint('buy')}`;
    if (m.bombMode) hint = `Bombenmodus gegen ${who} · ${place} · Runde 1: ${m.attacking ? 'Du greifst an und legst die Bombe' : 'Du verteidigst deinen Bombenplatz'}`;
    if (opts.resume) hint = `Runde ${m.round} gegen ${opts.theirName}`;
    $('click-hint').innerHTML = angaben(hint);
    show('click-resume');
  }
  game.onRematch = (cfg) => startDuel(duelNet, {
    ...duelOpts, lives: cfg.lives, wins: cfg.wins, mode: cfg.mode, map: cfg.map, arms: cfg.arms, resume: null, saved: null,
  });

  // Team-Spiel (ab drei Spielern oder mit KI): startet wie das Duell, die Maus nach einem Klick
  function startTeam(net, opts) {
    if (!opts.resume) freshSkins = [];
    if (!opts.resume) takeCoinGain();
    teamNet = net;
    teamOpts = opts;
    audio.init();
    game.startTeam(net, opts);
    if (game.state !== 'playing') return;
    input.enabled = true;
    window.addEventListener('beforeunload', leaveGuard);
    const m = game.match;
    const tap = input.touch ? 'Tippen' : 'Klicken';
    if (m.spectator) {
      $('click-title').textContent = `${tap} zum Zuschauen`;
      $('click-hint').innerHTML = angaben(`Hier läuft schon eine Partie: Du schaust zu, bis sie vorbei ist, danach geht es in der Lobby weiter · ${input.touch ? 'Feuerknopf' : 'Leertaste oder Klick'}: nächster Spieler`);
      show('click-resume');
      return;
    }
    if (m.royale) {
      $('click-title').textContent = `${tap} zum Spielen`;
      $('click-hint').innerHTML = angaben(`Battle Royale auf der Insel · ${m.roster.size} Spieler · Kisten öffnen mit ${game.hint('loot')} · bleib in der Zone`);
      show('click-resume');
      return;
    }
    $('click-title').textContent = opts.resume ? `Zurück im Spiel – ${tap} zum Weiterspielen` : `${tap} zum Spielen`;
    const place = `${MAPS[m.cfg.map].name}${m.arms.allow ? ` · ${m.arms.name}` : ''}`;
    const size = `${m.members(m.team).length} gegen ${m.members(otherTeam(m.team)).length}`;
    let hint = `${size} · Du bist in ${TEAM_NAMES[m.team]} · ${place} · Kaufzeit läuft, ${game.hint('buy')}`;
    if (m.bombMode) hint = `${size} im Bombenmodus · Du bist in ${TEAM_NAMES[m.team]} · ${place} · Runde 1: ${m.attacking ? 'Ihr greift an' : 'Ihr verteidigt'}`;
    if (opts.resume) hint = `Runde ${m.round} · ${TEAM_NAMES[m.team]}`;
    $('click-hint').innerHTML = angaben(hint);
    show('click-resume');
  }
  game.onTeamRematch = (msg) => startTeam(teamNet, {
    ...teamOpts, cfg: msg.cfg, roster: msg.roster, hostPeer: game.match.hostPeer,
    startMsg: teamOpts.isHost ? msg : null, resume: null, saved: null,
  });

  const lobby = new Lobby({
    show,
    // zwei Menschen: das 1 gegen 1, sonst das Team-Spiel
    onStart: (net, opts) => {
      gespielt = 'btn-duel';
      if (opts.kind === 'team') startTeam(net, opts);
      else startDuel(net, opts);
    },
    netMode: new URLSearchParams(location.search).get('netz'),
    keyName: (action) => input.label(action),
    // eigener Messer-Skin: der Gegner soll ihn auch sehen
    looks: () => game.looks,
  });

  // ---------- Charakter: Ausrüstung, Skins und Aufgaben ----------
  // Ausrüstung (zwei Pistolen, eine Serie) speichern; im Konto reist sie bei den Skins mit
  const setLoadout = (l) => {
    settings.loadout = cleanLoadout(l);
    saveSettings(settings);
    game.setLoadout(settings.loadout);
    konto.merken('looks');
  };
  const locker = new Locker(game, {
    show,
    loadout: () => settings.loadout,
    setLoadout,
    looks: () => settings.looks,
    setLooks: (looks) => {
      settings.looks = looks;
      saveSettings(settings);
      game.setLooks(looks);
      konto.merken('looks');
    },
  });
  $('btn-locker').addEventListener('click', () => locker.open());
  // die Figur in der Mitte des Hauptmenüs anklicken: ebenfalls zum Charakter
  $('menu-figur').addEventListener('click', () => locker.open());
  $('btn-locker-back').addEventListener('click', () => {
    locker.close();
    show('menu');
  });

  // ---------- Kisten: Skins für Marken, die man beim Spielen verdient ----------
  const setLooks = (looks) => {
    settings.looks = looks;
    saveSettings(settings);
    game.setLooks(looks);
    konto.merken('looks');
  };
  const kisten = new Kisten(game, audio, {
    show, looks: () => settings.looks, setLooks,
    // Geschenk fürs Konto: nur anbieten, wenn es Konten gibt und man noch nicht angemeldet ist
    kontoOffen: () => konto.bereit && !konto.angemeldet,
    // neue Waffe aus der Kiste: gleich ins Kaufmenü (statt der Natter)
    onWeapon: (id) => setLoadout(withPistol(settings.loadout, id)),
    onKonto: () => {
      show('menu');
      kontoModus = 'neu';
      $('btn-konto').click();
    },
  });
  $('btn-kisten').addEventListener('click', () => kisten.open());
  $('btn-kisten-back').addEventListener('click', () => {
    if (kisten.back()) show('menu');
  });
  // Marken oben im Hauptmenü; nach einer Partie fliegen die verdienten aus dem gespielten Modus hinein
  muenzen = new Muenzen({ chip: $('btn-muenzen'), zahl: $('menu-coins'), quelle: () => $(gespielt), stand: coins, audio });
  $('btn-muenzen').addEventListener('click', () => kisten.open());
  if (import.meta.env.DEV) window.__muenzen = muenzen;
  const syncCoins = () => {
    muenzen.zeige();
    $('btn-kisten').classList.toggle('ready', coins() >= CASE.price);
  };
  syncCoins();
  onProgressSaved(syncCoins);

  // ---------- Tagesaufgaben: jeden Tag drei neue, zusammen so viele Marken wie eine Kiste ----------
  let dailyDone = [];
  onDaily((a) => {
    if (a.fresh) dailyDone.push(a);
  });
  let dailyKey = '';
  const syncDaily = () => {
    const list = dailyTasks();
    const key = JSON.stringify(list.map((a) => [a.text, a.value]));
    if (key === dailyKey) return;
    dailyKey = key;
    const all = list.every((a) => a.done);
    $('menu-tag-info').textContent = all ? 'Alle geschafft, morgen gibt es neue' : 'Alle drei zusammen: eine Kiste';
    $('menu-tag').classList.toggle('fertig', all);
    $('menu-tag-list').innerHTML = list.map((a) => `<li class="${a.done ? 'done' : ''}"><span>${a.text}</span>`
      + `<em data-roh>${a.done ? '✓' : `${a.value} / ${a.goal}`}</em><i class="coin"></i><b data-roh>${a.coins}</b>`
      // bis 12 Treffer: je Treffer ein Feld, darüber ein glatter Balken
      + (a.goal <= 12 ? `<div class="schritte">${Array.from({ length: a.goal }, (_, i) => `<i class="${i < a.value ? 'an' : ''}"></i>`).join('')}</div>`
        : `<div class="prog"><i style="width:${Math.round((a.value / a.goal) * 100)}%"></i></div>`) + '</li>').join('');
  };
  syncDaily();
  onProgressSaved(syncDaily);
  // nach Mitternacht stehen die neuen da, auch wenn die Seite offen geblieben ist
  setInterval(() => {
    if (!$('menu').hidden) syncDaily();
  }, 30000);
  if (import.meta.env.DEV) window.__kisten = kisten;

  // neue Skins aus Aufgaben: sofort anlegen, wo noch der Standard getragen wird, und in der
  // Auswertung zeigen
  onProgress(({ task, done }) => {
    if (!done) return;
    freshSkins.push(task);
    // Aufgabe, die eine Waffe freischaltet: gleich ins Kaufmenü (statt der Natter)
    if (task.weapon) {
      setLoadout(withPistol(settings.loadout, task.weapon));
      return;
    }
    const looks = cleanLooks(settings.looks, true);
    const [target, skin] = task.reward;
    if (skinOf(looks, target) !== 'standard') return;
    if (target === 'spieler') looks.player = skin;
    else looks.weapons[target] = skin;
    settings.looks = looks;
    saveSettings(settings);
    game.setLooks(looks);
    konto.merken('looks');
  });

  // ---------- Konto: Skins, Fortschritt und Notizen auf jedem Gerät ----------
  const konto = new Konto({
    lesen: () => ({
      fortschritt: progressSnapshot(),
      looks: { ...cleanLooks(settings.looks, true), ausruestung: cleanLoadout(settings.loadout) },
      notizen: { title: $('notes-title').value, text: $('notes-text').value },
    }),
    schreiben: ({ fortschritt, looks, notizen }) => {
      // erst der Fortschritt: davon hängt ab, welche Skins man tragen darf
      if (fortschritt) mergeProgress(fortschritt);
      if (looks) {
        settings.looks = cleanLooks(looks, true);
        if (looks.ausruestung) settings.loadout = cleanLoadout(looks.ausruestung);
        saveSettings(settings);
        game.setLooks(settings.looks);
        game.setLoadout(settings.loadout);
      }
      if (notizen) setNotes(notizen);
      if (!$('locker').hidden) locker.render();
      if (!$('kisten').hidden) kisten.render();
    },
    leeren: () => {
      resetProgress();
      settings.looks = emptyLooks();
      settings.loadout = null;
      saveSettings(settings);
      game.setLooks(settings.looks);
      game.setLoadout(null);
      setNotes(null);
    },
    onChange: () => renderKonto(),
  });
  // jeder Fortschritt (Abschüsse, Aufgaben) geht gesammelt ins Konto
  onProgressSaved(() => konto.merken('fortschritt'));
  const skinLabel = (t) => {
    const name = LOCKER.find((l) => l.id === t.reward[0]).name;
    return t.weapon ? `Neue Waffe: ${name}` : `${name}: ${FINISHES[t.reward[1]].name}`;
  };
  function showNewSkins() {
    // Marken aus dieser Partie
    const gain = takeCoinGain();
    muenzen.merke(gain);
    $('res-coins').hidden = !gain;
    $('res-coins-n').textContent = `+${gain.toLocaleString(locale())}`;
    $('res-coins-hint').textContent = coins() >= CASE.price ? 'Das reicht für eine Kiste!' : '';
    $('res-tag').hidden = !dailyDone.length;
    $('res-tag').innerHTML = dailyDone.map((a) => `<div><b>Tagesaufgabe geschafft!</b> <span>${a.text}</span> <em data-roh>+${a.coins}</em><i class="coin"></i></div>`).join('');
    dailyDone = [];
    const list = freshSkins;
    freshSkins = [];
    $('res-gift').hidden = !list.length;
    if (!list.length) return;
    const gun = list.length === 1 && list[0].weapon;
    $('res-gift-title').textContent = gun ? 'Neue Waffe freigeschaltet!' : list.length === 1 ? 'Neuer Skin freigeschaltet!' : `${list.length} neue Skins freigeschaltet!`;
    $('res-gift-text').textContent = gun ? `${skinLabel(list[0])}. Sie ist jetzt in deiner Ausrüstung (Charakter) und damit im Kaufmenü.`
      : `${list.map(skinLabel).join(', ')}. Auswählen kannst du alle Skins unter „Skins & Aufgaben“.`;
    audio.play('specialReady');
  }

  // ---------- Karte im Hauptmenü: Hintergrund und Training ----------
  function syncMenuMap() {
    for (const b of $('menu-map').children) b.classList.toggle('on', b.dataset.v === MAP.id);
    $('menu-map-info').textContent = MAP.desc;
  }
  $('menu-map').addEventListener('click', (e) => {
    const id = e.target.closest('[data-v]')?.dataset.v;
    if (!id || !MAPS[id]) return;
    game.loadMap(id);
    try {
      localStorage.setItem(MAP_KEY, id);
    } catch {
      // dann nur für diese Sitzung
    }
    syncMenuMap();
  });
  syncMenuMap();

  // ---------- Gegen KI: Einstellungen merken, dann wie ein Duell starten (die KI ist der Gast) ----------
  let botOpts = { level: null, mode: 'kampf', lives: 3, wins: 2, map: 'hof', arms: 'alle' };
  try {
    botOpts = { ...botOpts, ...JSON.parse(localStorage.getItem(BOT_KEY) || '{}') };
  } catch {
    // ohne Speicher gelten die Standardwerte
  }
  function renderBotOpts() {
    for (const seg of document.querySelectorAll('#bot-opts .seg')) {
      for (const b of seg.children) b.classList.toggle('on', b.dataset.v === String(botOpts[seg.dataset.opt]));
    }
    $('bot-arms-info').textContent = (ARMS[botOpts.arms] || ARMS.alle).info;
    // je stärker die KI, desto mehr Marken
    $('bot-coins-kill').textContent = coinsFor('kill:', COIN_RATE[botOpts.level]);
    $('bot-coins-win').textContent = coinsFor('wins', COIN_RATE[botOpts.level]);
    $('bot-level-info').textContent = (BOT_INFO[botOpts.level] || '')
      + (input.touch ? ' Auf dem Handy spielt die KI in jeder Stufe schwächer als am PC.' : '');
  }
  for (const seg of document.querySelectorAll('#bot-opts .seg')) {
    seg.addEventListener('click', (e) => {
      const raw = e.target.closest('[data-v]')?.dataset.v;
      if (!raw) return;
      const key = seg.dataset.opt;
      botOpts = { ...botOpts, [key]: key === 'lives' || key === 'wins' ? Number(raw) : raw };
      try {
        localStorage.setItem(BOT_KEY, JSON.stringify(botOpts));
      } catch {
        // egal
      }
      renderBotOpts();
    });
  }
  $('btn-bots').addEventListener('click', () => {
    // noch nichts gewählt: auf dem Handy bei den Anfängern beginnen (Zielen mit dem Finger ist schwerer)
    botOpts.level ||= input.touch ? 'anfaenger' : 'leicht';
    renderBotOpts();
    show('bots');
  });
  $('btn-bot-back').addEventListener('click', () => show('menu'));
  $('btn-bot-start').addEventListener('click', () => {
    // erst die Karte, dann die KI (sie berechnet ihr Wegenetz auf der geladenen Karte)
    if (!MAPS[botOpts.map]) botOpts.map = 'hof';
    game.loadMap(botOpts.map);
    gespielt = 'btn-bots';
    const net = new BotNet(game, botOpts.level);
    enterFullscreen();
    startDuel(net, {
      role: 'host', lives: botOpts.lives, wins: botOpts.wins, mode: botOpts.mode, map: botOpts.map, arms: botOpts.arms,
      myName: lobby.name, theirName: net.name, resume: null, saved: null,
    });
  });

  // ---------- Battle Royale: jeder gegen jeden mit der KI auf der Insel (game/royale.js) ----------
  const ROYALE_KEY = 'feuer-frei-royale';
  let royaleOpts = { level: null, bots: 9 };
  try {
    royaleOpts = { ...royaleOpts, ...JSON.parse(localStorage.getItem(ROYALE_KEY) || '{}') };
  } catch {
    // ohne Speicher gelten die Standardwerte
  }
  if (!ROYALE.bots.includes(royaleOpts.bots)) royaleOpts.bots = 9;
  function renderRoyaleOpts() {
    for (const seg of document.querySelectorAll('#royale-opts .seg')) {
      for (const b of seg.children) b.classList.toggle('on', b.dataset.v === String(royaleOpts[seg.dataset.opt]));
    }
    $('royale-coins-kill').textContent = coinsFor('kill:', COIN_RATE[royaleOpts.level]);
    $('royale-coins-win').textContent = coinsFor('wins', COIN_RATE[royaleOpts.level]);
    const n = royaleOpts.bots + 1;
    $('royale-bots-info').textContent = n > 10 ? `${n} Spieler auf der Insel, braucht einen schnellen Rechner` : `${n} Spieler auf der Insel`;
  }
  for (const seg of document.querySelectorAll('#royale-opts .seg')) {
    seg.addEventListener('click', (e) => {
      const raw = e.target.closest('[data-v]')?.dataset.v;
      if (!raw) return;
      const key = seg.dataset.opt;
      royaleOpts = { ...royaleOpts, [key]: key === 'bots' ? Number(raw) : raw };
      try {
        localStorage.setItem(ROYALE_KEY, JSON.stringify(royaleOpts));
      } catch {
        // egal
      }
      renderRoyaleOpts();
    });
  }
  $('btn-royale').addEventListener('click', () => {
    royaleOpts.level ||= input.touch ? 'anfaenger' : 'leicht';
    renderRoyaleOpts();
    show('royale');
  });
  $('btn-royale-back').addEventListener('click', () => show('menu'));
  function startRoyale() {
    // startTeam lädt die Insel, danach baut die KI ihr Wegenetz darauf
    const net = new OfflineNet(royaleOpts.level);
    gespielt = 'btn-royale';
    enterFullscreen();
    startTeam(net, {
      key: 'ich', isHost: true, hostKey: 'ich', hostPeer: net.id, royale: true,
      cfg: { lives: 1, wins: 1, mode: 'kampf', map: 'insel', arms: 'alle', level: net.level },
      roster: royaleRoster(royaleOpts.bots, lobby.name, game.looks), myName: lobby.name, resume: null, saved: null,
    });
  }
  $('btn-royale-start').addEventListener('click', startRoyale);
  // Nochmal in der Auswertung
  game.onRoyaleAgain = startRoyale;

  // Handy: Stick und Knöpfe; Pause über den Knopf oder wenn die App in den Hintergrund geht
  const touch = new TouchControls(game, { onPause: () => pause() });
  touch.setEnabled(wantsTouch(settings));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && input.touch) pause();
  });

  function pause() {
    if (game.state !== 'playing') return;
    game.state = 'paused';
    game.buyMenu.hide();
    input.unlock();
    syncPauseTexts();
    show('pause');
  }

  function resume() {
    pendingResume = true;
    // Esc hat das Vollbild verlassen (das macht der Browser immer): mit Weiter kommt es zurück
    enterFullscreen();
    show(null);
    lockOrAsk();
  }

  // nach einer Partie im Netz: zurück in dieselbe Lobby (Verbindung, Rolle und Einstellungen bleiben)
  function toLobby() {
    const net = game.leaveToLobby();
    input.enabled = false;
    input.unlock();
    window.removeEventListener('beforeunload', leaveGuard);
    duelNet = null;
    teamNet = null;
    syncMenuMap();
    lobby.returnFromMatch(net);
  }
  // der Host ist schon zurück in der Lobby: wer noch in der Auswertung steht, kommt nach
  game.onLobbyOpen = () => {
    if (game.state === 'results') toLobby();
  };

  function toMenu() {
    const wasDuel = game.mode === 'duel';
    // eine öffentliche Lobby stand während der Partie noch in der Liste (zum Zuschauen): jetzt ist sie zu
    if (wasDuel) lobby.unlist();
    game.quitToMenu();
    input.enabled = false;
    input.unlock();
    window.removeEventListener('beforeunload', leaveGuard);
    if (wasDuel) {
      duelNet = null;
      teamNet = null;
      session.clear();
      setUrlLobby(null);
    }
    // eine Partie kann auf einer anderen Karte gewesen sein
    syncMenuMap();
    // mitten in der Partie gegangen: Die Marken bis dahin zählen auch
    muenzen.merke(takeCoinGain());
    show('menu');
  }

  input.onLockChange = (locked) => {
    if (locked) {
      if (pendingResume) {
        pendingResume = false;
        game.state = 'playing';
      }
      if (game.state === 'playing') show(null);
    } else if (game.state === 'playing' && !game.buyMenu.open) {
      pause();
    }
  };
  // Esc: im Spiel erst Kaufmenü bzw. Schnellnachrichten zu, sonst Pause; in den Menüs wie der
  // Knopf, der dort zurückführt (Pause: Weiter, Auswertung: Hauptmenü)
  const ESC_BACK = {
    pause: 'btn-resume', settings: 'btn-settings-back', lobby: 'btn-lobby-back',
    bots: 'btn-bot-back', royale: 'btn-royale-back', locker: 'btn-locker-back', kisten: 'btn-kisten-back', konto: 'btn-konto-back', results: 'btn-menu',
  };
  input.onEscape = () => {
    if (notesOpen) return;
    if (game.state === 'playing') {
      if (game.buyMenu.open) game.closeBuyMenu();
      else if (game.hud.chatOpen) game.hud.toggleChat(false);
      else pause();
      return;
    }
    const back = ESC_BACK[SCREENS.find((s) => !$(s).hidden)];
    if (back) $(back).click();
  };
  // läuft das Spiel, ohne dass die Maus gefangen ist, holt sie der nächste Klick zurück, egal worauf er trifft
  document.addEventListener('mousedown', (e) => {
    if (game.state !== 'playing' || input.locked || input.touch || game.buyMenu.open || e.target.closest('.screen, button, input, textarea, select, a')) return;
    enterFullscreen();
    lockOrAsk();
  });
  // Knopf in der Pause: zurück ins Vollbild (auch wenn es beim Start ausgeschaltet ist)
  $('btn-fullscreen').addEventListener('click', () => {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  });
  document.addEventListener('fullscreenchange', syncFullscreenButton);
  $('click-resume').addEventListener('click', () => {
    if (game.state === 'paused') pendingResume = true;
    audio.init();
    enterFullscreen();
    show(null);
    lockOrAsk();
  });

  $('btn-start').addEventListener('click', start);
  $('btn-duel').addEventListener('click', () => lobby.open());
  $('btn-resume').addEventListener('click', resume);
  $('btn-quit').addEventListener('click', toMenu);
  $('btn-again').addEventListener('click', () => {
    if (game.mode !== 'duel') {
      start();
      return;
    }
    // im Netz geht es über die Lobby weiter (dort lässt sich alles neu einstellen, neue Leute kommen dazu)
    if (game.match.online) {
      toLobby();
      return;
    }
    game.match.requestAgain();
    updateRematch();
  });
  $('btn-menu').addEventListener('click', toMenu);
  // Klare Niederlage gegen die KI: eine Stufe leichter anbieten (wer neu ist, findet die Anfänger sonst kaum)
  const STUFEN = ['anfaenger', 'leicht', 'mittel', 'schwer'];
  const leichter = () => STUFEN[STUFEN.indexOf((game.match.royale ? royaleOpts : botOpts).level) - 1];
  function showEasier(clear) {
    const level = clear && !game.match.online ? leichter() : null;
    $('btn-easier').hidden = !level;
    if (level) $('btn-easier').textContent = `Nochmal auf ${LEVELS[level].name}`;
  }
  $('btn-easier').addEventListener('click', () => {
    const level = leichter();
    if (!level) return;
    const royale = !!game.match.royale;
    if (royale) royaleOpts.level = level;
    else botOpts.level = level;
    try {
      localStorage.setItem(royale ? ROYALE_KEY : BOT_KEY, JSON.stringify(royale ? royaleOpts : botOpts));
    } catch {
      // egal
    }
    if (royale) {
      startRoyale();
      return;
    }
    toMenu();
    $('btn-bot-start').click();
  });
  // Zahnrad im Hauptmenü, in der Pause zwei Knöpfe: Einstellungen und gleich der Reiter Steuerung
  $('btn-settings').addEventListener('click', () => { settingsBack = 'menu'; openSettings('allgemein'); });
  $('btn-settings2').addEventListener('click', () => { settingsBack = 'pause'; openSettings('allgemein'); });
  $('btn-controls2').addEventListener('click', () => { settingsBack = 'pause'; openSettings('steuerung'); });
  $('set-tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('button')?.dataset.v;
    if (tab) setTab(tab);
  });
  $('btn-settings-back').addEventListener('click', () => {
    stopCapture();
    show(settingsBack);
  });

  // ---------- Tastenbelegung (Steuerung) ----------
  // feste Zeilen oben und unten, dazwischen alle Aktionen mit bis zu zwei Tasten zum Anklicken
  const FIXED_TOP = [
    ['Maus', 'Umsehen'],
    ['Linksklick', 'Schießen / Messerhieb / Granate weit werfen'],
    ['Rechtsklick', 'Zielen (Kimme und Korn, Zielfernrohr) / Messerstich / Granate kurz werfen'],
    ['Mausrad', 'Waffe wechseln'],
  ];
  let binding = null;

  function renderKeys(note = '') {
    const rows = FIXED_TOP.map(([k, t]) => `<tr class="fixed"><td><kbd>${k}</kbd></td><td>${t}</td></tr>`);
    for (const a of ACTIONS) {
      const codes = input.keys[a.id];
      const btn = (slot) => {
        const code = codes[slot];
        const waiting = binding?.action === a.id && binding.slot === slot;
        const text = waiting ? 'Taste drücken …' : code ? escapeHtml(keyLabel(code)) : slot === 0 ? '–' : '+';
        const cls = ['bind', waiting ? 'waiting' : '', code ? '' : 'empty'].join(' ');
        const title = code ? 'Klicken zum Ändern' : slot === 0 ? 'Klicken zum Belegen' : 'Zweite Taste hinzufügen';
        return `<button class="${cls}" data-action="${a.id}" data-slot="${slot}" title="${title}">${text}</button>`;
      };
      rows.push(`<tr><td>${btn(0)}${codes[0] ? btn(1) : ''}</td><td><div class="angaben">${angaben(a.label)}</div></td></tr>`);
    }
    rows.push('<tr class="fixed"><td><kbd>Esc</kbd></td><td>Pause</td></tr>');
    rows.push(`<tr class="fixed"><td><kbd id="help-bosskey">${escapeHtml(keyLabel(settings.bossKey))}</kbd></td>`
      + '<td>Notizblock: sofort weißes Blatt, Spiel pausiert, Ton aus (Taste unter „Allgemein“)</td></tr>');
    $('keys-table').innerHTML = rows.join('');
    $('keys-note').textContent = note;
  }

  function stopBinding() {
    if (binding) input.capture = null;
    binding = null;
  }

  // wartet gerade eine Taste (Belegung oder Notizblock-Taste): abbrechen
  function stopCapture() {
    input.capture = null;
    binding = null;
    syncBossKey();
  }

  /** Hinweise im Spiel (Kaufmenü, Luftschlag, Schnellnachrichten …) an die Belegung anpassen */
  function refreshKeyHints() {
    game.hud.refreshKeys();
    document.querySelector('.buy-foot kbd').textContent = input.label('buy');
    $('buy-close').title = `Schließen (${input.label('buy')})`;
  }

  $('keys-table').addEventListener('click', (e) => {
    const b = e.target.closest('.bind');
    if (!b) return;
    binding = { action: b.dataset.action, slot: Number(b.dataset.slot) };
    renderKeys();
    input.capture = (code) => assignKey(code);
  });

  function assignKey(code) {
    const { action, slot } = binding;
    binding = null;
    const name = (id) => ACTIONS.find((a) => a.id === id).label;
    if (code === 'Escape') {
      renderKeys();
      return;
    }
    if (code === settings.bossKey) {
      renderKeys(`${keyLabel(code)} ist die Notizblock-Taste. Bitte eine andere wählen.`);
      return;
    }
    const keys = Object.fromEntries(Object.entries(input.keys).map(([k, v]) => [k, [...v]]));
    let note = '';
    if (code === 'Delete') {
      keys[action].splice(slot, 1);
      if (!keys[action].length) note = `„${name(action)}“ hat jetzt keine Taste.`;
    } else {
      // schon woanders belegt: dort freigeben (in derselben Aktion einfach tauschen)
      for (const [other, codes] of Object.entries(keys)) {
        const i = codes.indexOf(code);
        if (i < 0 || (other === action && i === slot)) continue;
        codes.splice(i, 1);
        if (other !== action) note = `${keyLabel(code)} war vorher bei „${name(other)}“ – dort ist sie jetzt frei.`;
      }
      if (slot < keys[action].length) keys[action][slot] = code;
      else keys[action].push(code);
    }
    input.setKeys(keys);
    settings.keys = input.keys;
    saveSettings(settings);
    refreshKeyHints();
    renderKeys(note);
  }

  $('btn-keys-reset').addEventListener('click', () => {
    stopBinding();
    input.setKeys(null);
    settings.keys = null;
    saveSettings(settings);
    refreshKeyHints();
    renderKeys('Alle Tasten sind wieder wie am Anfang.');
  });
  refreshKeyHints();

  // Einstellungen (toInput: Wert der Einstellung -> Stellung des Reglers, falls die anders zählt)
  const bind = (id, key, fmt, parse = Number, toInput = (v) => v) => {
    const el = $(id);
    const out = $(id.replace('set-', 'out-'));
    const isCheck = el.type === 'checkbox';
    const sync = () => {
      if (isCheck) el.checked = !!settings[key];
      else el.value = toInput(settings[key]);
      if (out) out.textContent = fmt(settings[key]);
    };
    el.addEventListener('input', () => {
      settings[key] = isCheck ? el.checked : parse(el.value);
      if (out) out.textContent = fmt(settings[key]);
      saveSettings(settings);
      game.applySettings();
      if (key === 'quality' || key === 'renderScale') syncAutoTexts();
    });
    return sync;
  };
  // Mausempfindlichkeit: Regler 0 bis 1000, logarithmisch von SENSITIVITY.min bis .max
  const sensSpan = Math.log(SENSITIVITY.max / SENSITIVITY.min);
  const sensOf = (pos) => Math.round(SENSITIVITY.min * Math.exp((Number(pos) / 1000) * sensSpan) * 100) / 100;
  const sensPos = (v) => Math.round((1000 * Math.log(v / SENSITIVITY.min)) / sensSpan);
  const syncs = [
    bind('set-sens', 'sensitivity', (v) => v.toFixed(2), sensOf, sensPos),
    bind('set-fov', 'fov', (v) => `${v}°`),
    bind('set-vol', 'volume', (v) => `${Math.round(v * 100)} %`),
    bind('set-quality', 'quality', (v) => v, String),
    bind('set-scale', 'renderScale', (v) => v, (v) => (v === 'auto' ? v : Number(v))),
    bind('set-cross', 'crosshairColor', (v) => v, String),
    bind('set-adstoggle', 'adsToggle', () => ''),
    bind('set-center', 'centerPointer', () => ''),
    bind('set-fullscreen', 'fullscreen', () => ''),
    bind('set-radar', 'radar', () => ''),
    bind('set-winter', 'winter', () => ''),
    bind('set-sounds', 'sounds', () => ''),
    bind('set-fps', 'showFps', () => ''),
    bind('set-touch', 'touch', (v) => v, String),
    bind('set-touchsens', 'touchSens', (v) => v.toFixed(2)),
  ];
  $('set-touch').addEventListener('input', () => touch.setEnabled(wantsTouch(settings)));

  // Sprache: wird gespeichert und die Seite neu geladen, damit alle Texte passen
  const sprachwahl = $('set-lang');
  if (sprachwahl) {
    sprachwahl.value = sprache();
    sprachwahl.addEventListener('change', () => setSprache(sprachwahl.value));
  }
  function setTab(tab) {
    stopCapture();
    if (tab === 'steuerung') renderKeys();
    for (const b of $('set-tabs').children) b.classList.toggle('on', b.dataset.v === tab);
    $('set-allgemein').hidden = tab !== 'allgemein';
    $('set-steuerung').hidden = tab !== 'steuerung';
    $('btn-keys-reset').hidden = tab !== 'steuerung';
    $('settings').scrollTop = 0;
  }

  // bei "Automatisch" steht dabei, was das Spiel gerade gewählt hat
  function syncAutoTexts() {
    const label = (id, text) => {
      const o = $(id).querySelector('option[value="auto"]');
      if (o.textContent !== text) o.textContent = text;
    };
    label('set-quality', settings.quality === 'auto' ? `Automatisch (${QUALITY[game.autoQuality].label})` : 'Automatisch');
    label('set-scale', settings.renderScale === 'auto' ? `Automatisch (${Math.round(game.autoScale.scale * 100)} %)` : 'Automatisch');
  }

  function openSettings(tab) {
    for (const s of syncs) s();
    syncAutoTexts();
    setTab(tab);
    show('settings');
  }

  // ---------- Notizblock-Taste ----------
  let notesOpen = false;
  const NOTES_KEY = 'feuer-frei-notizen';
  const bossBtn = $('set-bosskey');

  function syncBossKey() {
    bossBtn.textContent = keyLabel(settings.bossKey);
    bossBtn.classList.remove('waiting');
    const help = $('help-bosskey');
    if (help) help.textContent = keyLabel(settings.bossKey);
    $('bosskey-hint').textContent = '';
  }

  bossBtn.addEventListener('click', () => {
    bossBtn.textContent = 'Taste drücken …';
    bossBtn.classList.add('waiting');
    $('bosskey-hint').textContent = '';
    input.capture = (code) => {
      syncBossKey();
      if (code === 'Escape') return;
      if (input.isReserved(code)) {
        $('bosskey-hint').textContent = `${keyLabel(code)} braucht das Spiel selbst, bitte eine andere Taste wählen.`;
        return;
      }
      settings.bossKey = code;
      input.bossKey = code;
      saveSettings(settings);
      syncBossKey();
    };
  });

  try {
    const saved = JSON.parse(localStorage.getItem(NOTES_KEY) || 'null');
    if (saved) {
      $('notes-title').value = saved.title || t('Notizen');
      $('notes-text').value = saved.text || '';
    }
  } catch {
    // ohne Speicher bleibt das Blatt leer
  }
  const storeNotes = () => {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify({ title: $('notes-title').value, text: $('notes-text').value }));
    } catch {
      // Notizen gelten dann nur für diese Sitzung
    }
  };
  // getippt: auf dem Gerät und (angemeldet) im Konto speichern
  const saveNotes = () => {
    storeNotes();
    konto.merken('notizen');
  };
  // Notizen vom Konto (oder leer beim Abmelden)
  function setNotes(n) {
    $('notes-title').value = typeof n?.title === 'string' && n.title ? n.title : t('Notizen');
    $('notes-text').value = typeof n?.text === 'string' ? n.text : '';
    storeNotes();
    if (notesOpen) document.title = $('notes-title').value || t('Notizen');
  }
  $('notes-text').addEventListener('input', saveNotes);
  $('notes-title').addEventListener('input', () => {
    saveNotes();
    if (notesOpen) document.title = $('notes-title').value || t('Notizen');
  });

  // Adresse, die der Notizblock zeigt (nur der Teil hinter der Domain lässt sich ändern)
  const NOTES_PATH = '/notizen';
  // Neuladen mit F5 oder Strg+R, während der Notizblock offen ist: vorher die echte Adresse zurück,
  // die unauffällige gibt es auf dem Server nicht. Ebenso beim Verlassen der Seite (Tab schließen
  // und wieder öffnen); kommt sie aus dem Zwischenspeicher des Browsers zurück, wieder verstecken.
  document.addEventListener('keydown', (e) => {
    if (notesOpen && (e.code === 'F5' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyR'))) maskUrl(null);
  }, true);
  window.addEventListener('pagehide', () => maskUrl(null));
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && notesOpen) maskUrl(NOTES_PATH);
  });

  // Sofort umschalten: Spiel pausieren, Maus freigeben, Vollbild verlassen, Ton aus, Adresse unauffällig
  function toggleNotes() {
    if (!notesOpen) {
      notesOpen = true;
      // läuft die Partie: gleich in die Pause (das Blatt liegt darüber). Die Bildschirme dahinter bleiben,
      // wie sie sind: startet inzwischen die Partie aus der Lobby oder endet sie, stimmt beim Schließen,
      // was dann zu sehen ist (ein gemerkter Bildschirm lag sonst als Hauptmenü über der laufenden Runde)
      pause();
      game.buyMenu.hide();
      game.renderPaused = true;
      input.releaseAll();
      input.unlock();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      audio.mute(true);
      $('notes-date').textContent = new Date().toLocaleDateString(locale(), {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      });
      $('notes').hidden = false;
      document.title = $('notes-title').value || t('Notizen');
      maskUrl(NOTES_PATH);
      // angemeldet: Notizen von anderen Geräten holen
      syncKonto();
      $('notes-text').focus();
    } else {
      notesOpen = false;
      $('notes').hidden = true;
      document.title = 'Feuer Frei';
      maskUrl(null);
      game.renderPaused = false;
      audio.mute(false);
      document.activeElement?.blur?.();
    }
  }
  input.bossKey = settings.bossKey;
  input.onBossKey = toggleNotes;
  syncBossKey();

  // Nochmal im Duell: beide müssen zustimmen, dann startet der Host die neue Partie.
  // Im Team-Spiel startet der Host, die anderen können ihm zeigen, dass sie nochmal wollen.
  function updateRematch() {
    const m = game.match;
    if (!m.duel) return;
    // im Netz: weiter in der Lobby (der Host nimmt alle mit)
    if (m.online) {
      const hostGone = m.teamMode ? m.hostLeft : m.left && !m.isHost;
      let text;
      if (hostGone) text = 'Der Host hat das Spiel verlassen.';
      else if (m.isHost && !m.spectator) text = 'Mit „Zur Lobby“ kommen alle mit zurück in die Lobby. Dort kannst du alles neu einstellen, und neue Leute können dazukommen.';
      else text = 'Geht der Host zurück in die Lobby, kommst du automatisch mit.';
      $('res-status').textContent = text;
      $('btn-again').disabled = hostGone;
      return;
    }
    if (m.royale) {
      $('res-status').textContent = '';
      $('btn-again').disabled = false;
      return;
    }
    if (m.teamMode) {
      const host = m.name(m.hostKey);
      let text;
      if (m.hostLeft) text = 'Der Host hat das Spiel verlassen.';
      else if (m.isHost) {
        const want = [...m.again].map((k) => m.name(k));
        if (!m.canRematch) text = 'Es sind zu wenige Spieler für eine neue Partie übrig.';
        else if (want.length) text = `${want.join(', ')} ${want.length === 1 ? 'möchte' : 'möchten'} nochmal spielen!`;
        else text = 'Mit „Nochmal“ startest du die nächste Partie für alle.';
      } else text = m.again.has(m.me) ? `Warte auf ${host} (Host) …` : `${host} (Host) startet die nächste Partie.`;
      $('res-status').textContent = text;
      $('btn-again').disabled = m.left || (m.isHost ? !m.canRematch : m.again.has(m.me));
      return;
    }
    const them = m.names[m.them];
    let text = '';
    if (m.left) text = `${them} hat das Spiel verlassen.`;
    else if (m.again[m.me] && m.again[m.them]) text = 'Neue Partie startet …';
    else if (m.again[m.me]) text = `Warte auf ${them} …`;
    else if (m.again[m.them]) text = `${them} möchte nochmal spielen!`;
    $('res-status').textContent = text;
    $('btn-again').disabled = m.left || m.again[m.me];
  }

  function duelResults(r) {
    const m = game.match;
    m.onAgainChange = updateRematch;
    const acc = Math.round(r.accuracy * 100);
    const hs = Math.round(r.headshots * 100);
    const them = escapeHtml(r.opponent);
    $('res-title').innerHTML = r.forfeit
      ? `${them} ist nicht mehr da – du gewinnst`
      : r.won ? `Sieg gegen ${them}!` : `Niederlage gegen ${them}`;
    $('res-score').hidden = false;
    $('res-score').textContent = `${r.score[0]} : ${r.score[1]}`;
    const tiles = [
      [String(r.kills), 'Ausgeschaltet'],
      [String(r.deaths), 'Tode'],
      [`${acc} %`, 'Treffergenauigkeit'],
      [`${hs} %`, 'Kopfschüsse'],
      [String(r.damage), 'Schaden'],
      [fmtMoney(r.earned), 'Geld verdient'],
      r.bomb ? [String(r.planted), 'Bomben gelegt'] : [fmtMoney(r.spent), 'Geld ausgegeben'],
      r.bomb ? [String(r.defused), 'Entschärft'] : [String(r.grenades), 'Granaten'],
    ];
    $('res-grid').innerHTML = tiles.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    const why = {
      elim: 'Keine Leben mehr', 'time-lives': 'Zeit: mehr Leben', 'time-hp': 'Zeit: mehr Lebenspunkte', 'time-draw': 'Zeit: Gleichstand',
      bomb: 'Bombe explodiert', defuse: 'Bombe entschärft', 'time-bomb': 'Zeit: keine Bombe', nuke: 'Atombombe',
    };
    $('res-rounds').innerHTML = '<tr><th>Runde</th><th>Ergebnis</th><th>Wie</th><th>Ausgeschaltet</th><th>Tode</th></tr>' +
      r.rounds.map((x, i) => `<tr><td>${i + 1}</td><td class="${x.won ? 'win' : x.draw ? '' : 'loss'}">${x.won ? 'Gewonnen' : x.draw ? 'Unentschieden' : 'Verloren'}</td>` +
        `<td>${why[x.why] || ''}</td><td>${x.kills}</td><td>${x.deaths}</td></tr>`).join('');
    $('btn-again').textContent = m.online ? 'Zur Lobby' : 'Nochmal';
    showEasier(!r.won && !r.forfeit && (r.score[0] === 0 || r.kills * 2 <= r.deaths));
    updateRematch();
    showNewSkins();
    show('results');
  }

  // Team-Spiel: Ergebnis der Teams, eigene Werte und die Tabelle mit allen Spielern
  function teamResults(r) {
    const m = game.match;
    m.onAgainChange = updateRematch;
    const table = (team) => {
      const rows = r.board.filter((x) => x.team === team).map((x) => `<tr class="${x.me ? 'me' : ''}"><td>${escapeHtml(x.me ? `${x.name} (Du)` : x.name)}`
        + `${x.left ? '<small>weg</small>' : ''}</td><td class="n">${x.kills}</td><td class="n">${x.deaths}</td></tr>`).join('');
      return `<table class="board"><tbody class="t-${team}"><tr><th class="tname">${TEAM_NAMES[team]}</th><th class="n">Abschüsse</th><th class="n">Tode</th></tr>${rows}</tbody></table>`;
    };
    // Zuschauer: nur das Ergebnis der Teams und die Tabelle, keine eigenen Werte
    if (r.spectator) {
      const [rot, blau] = r.score;
      $('res-title').textContent = r.reason === 'host' ? 'Der Host ist weg – Spiel vorbei'
        : rot === blau ? 'Unentschieden' : `${TEAM_NAMES[rot > blau ? 'rot' : 'blau']} gewinnt`;
      $('res-score').hidden = false;
      $('res-score').textContent = `${rot} : ${blau}`;
      $('res-grid').hidden = true;
      $('res-rounds').hidden = true;
      $('res-board').innerHTML = table('rot') + table('blau');
      $('res-board').hidden = false;
      $('btn-again').textContent = 'Zur Lobby';
      updateRematch();
      show('results');
      return;
    }
    const acc = Math.round(r.accuracy * 100);
    const hs = Math.round(r.headshots * 100);
    const mine = TEAM_NAMES[r.myTeam];
    $('res-title').textContent = r.reason === 'host' ? 'Der Host ist weg – Spiel vorbei'
      : r.forfeit ? (r.won ? 'Die Gegner sind weg – dein Team gewinnt' : 'Dein Team ist nicht mehr da')
      : r.won ? `Sieg für ${mine}!` : `Niederlage für ${mine}`;
    $('res-score').hidden = false;
    $('res-score').textContent = `${r.score[0]} : ${r.score[1]}`;
    const tiles = [
      [String(r.kills), 'Ausgeschaltet'],
      [String(r.deaths), 'Tode'],
      [`${acc} %`, 'Treffergenauigkeit'],
      [`${hs} %`, 'Kopfschüsse'],
      [String(r.damage), 'Schaden'],
      [fmtMoney(r.earned), 'Geld verdient'],
      r.bomb ? [String(r.planted), 'Bomben gelegt'] : [fmtMoney(r.spent), 'Geld ausgegeben'],
      r.bomb ? [String(r.defused), 'Entschärft'] : [String(r.grenades), 'Granaten'],
    ];
    $('res-grid').innerHTML = tiles.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    $('res-board').innerHTML = table(r.myTeam) + table(otherTeam(r.myTeam));
    $('res-board').hidden = false;
    const why = {
      elim: 'Team ausgeschaltet', 'time-lives': 'Zeit: mehr Leben', 'time-hp': 'Zeit: mehr Lebenspunkte', 'time-draw': 'Zeit: Gleichstand',
      bomb: 'Bombe explodiert', defuse: 'Bombe entschärft', 'time-bomb': 'Zeit: keine Bombe', nuke: 'Atombombe',
    };
    $('res-rounds').innerHTML = '<tr><th>Runde</th><th>Ergebnis</th><th>Wie</th><th>Ausgeschaltet</th><th>Tode</th></tr>' +
      r.rounds.map((x, i) => `<tr><td>${i + 1}</td><td class="${x.won ? 'win' : x.draw ? '' : 'loss'}">${x.won ? 'Gewonnen' : x.draw ? 'Unentschieden' : 'Verloren'}</td>` +
        `<td>${why[x.why] || ''}</td><td>${x.kills}</td><td>${x.deaths}</td></tr>`).join('');
    $('btn-again').textContent = m.online ? 'Zur Lobby' : 'Nochmal';
    updateRematch();
    showNewSkins();
    show('results');
  }

  // Battle Royale: Platz, eigene Werte und alle Spieler nach Platz
  function royaleResults(r) {
    const m = game.match;
    m.onAgainChange = updateRematch;
    const acc = Math.round(r.accuracy * 100);
    const hs = Math.round(r.headshots * 100);
    $('res-title').textContent = r.won ? 'Sieg! Du bist der Letzte auf der Insel' : `Platz ${r.place} von ${r.players}`;
    $('res-score').hidden = false;
    $('res-score').textContent = `#${r.place}`;
    const mins = Math.floor(r.time / 60);
    const secs = String(Math.floor(r.time % 60)).padStart(2, '0');
    const tiles = [
      [String(r.kills), 'Ausgeschaltet'],
      [`#${r.place}`, 'Platz'],
      [`${acc} %`, 'Treffergenauigkeit'],
      [`${hs} %`, 'Kopfschüsse'],
      [String(r.damage), 'Schaden'],
      [String(r.crates), 'Kisten geöffnet'],
      [`${mins}:${secs}`, 'Überlebt'],
      [String(r.grenades), 'Granaten'],
    ];
    $('res-grid').innerHTML = tiles.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    const rows = r.board.map((x) => `<tr class="${x.me ? 'me' : ''}"><td class="n">${x.place ?? '–'}</td><td>${escapeHtml(x.me ? `${x.name} (Du)` : x.name)}</td>`
      + `<td class="n">${x.kills}</td></tr>`).join('');
    $('res-board').innerHTML = `<table class="board royale-board"><tbody><tr><th class="n">Platz</th><th>Spieler</th><th class="n">Abschüsse</th></tr>${rows}</tbody></table>`;
    $('res-board').hidden = false;
    $('res-rounds').hidden = true;
    $('btn-again').textContent = 'Nochmal';
    showEasier(!r.won && r.place > r.players / 2);
    updateRematch();
    showNewSkins();
    show('results');
  }

  // Auswertung
  game.onMatchOverCb = (r) => {
    input.unlock();
    input.enabled = false;
    window.removeEventListener('beforeunload', leaveGuard);
    $('btn-again').disabled = false;
    $('btn-easier').hidden = true;
    $('res-status').textContent = '';
    $('res-gift').hidden = true;
    $('res-board').hidden = true;
    $('res-grid').hidden = false;
    $('res-rounds').hidden = false;
    const won = Object.entries(game.medals.won);
    $('res-medals').hidden = !won.length || !!r.spectator;
    $('res-medals').innerHTML = won.sort((a, b) => b[1] - a[1]).map(([id, n]) => `<div>${medalIcon(id)}<span>${medalName(id)}</span>${n > 1 ? `<b data-roh>×${n}</b>` : ''}</div>`).join('');
    if (r.royale) {
      royaleResults(r);
      return;
    }
    if (r.team) {
      teamResults(r);
      return;
    }
    duelResults(r);
  };
  // ---------- Konto-Bildschirm ----------
  let kontoModus = 'anmelden';
  let kontoBusy = false;
  const KONTO_TEXT = {
    falsch: 'Name oder Passwort stimmt nicht.',
    name_vergeben: 'Diesen Namen gibt es schon.',
    name_ungueltig: 'Name: 3 bis 20 Zeichen, nur Buchstaben, Ziffern, Punkt, Strich und Unterstrich.',
    passwort_ungueltig: 'Passwort: mindestens 6 Zeichen.',
    netz: 'Keine Verbindung zum Server. Bist du online?',
    kein_sql: 'Konten sind noch nicht eingerichtet.',
  };
  const kontoFehler = (e) => (e?.code === 'gesperrt'
    ? `Zu viele falsche Versuche. In ${Math.max(1, Math.ceil((e.info?.sekunden || 600) / 60))} Minuten geht es wieder.`
    : KONTO_TEXT[e?.code] || 'Das hat nicht geklappt. Versuch es nochmal.');

  function kontoStand() {
    if (konto.status === 'speichert') return 'Wird gespeichert …';
    if (konto.status === 'offline') return 'Gerade keine Verbindung, wird später gespeichert';
    if (konto.status === 'gespeichert') {
      return `Gespeichert um ${new Date(konto.gespeichertUm).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}`;
    }
    return '';
  }

  function renderKonto() {
    // Geschenk fürs Konto: 1.000 Marken zählen mit, solange man angemeldet ist
    setAccountBonus(konto.angemeldet, konto.name);
    syncCoins();
    if (!$('kisten').hidden) kisten.render();
    // oben rechts im Hauptmenü: abgemeldet „Anmelden“, angemeldet der Name mit dem Anfangsbuchstaben im Kreis
    const btn = $('btn-konto');
    btn.hidden = !konto.bereit && !konto.angemeldet;
    const name = konto.angemeldet ? konto.name : '';
    btn.classList.toggle('an', !!name);
    $('btn-konto-text').hidden = !!name;
    $('btn-konto-name').hidden = !name;
    if ($('btn-konto-name').textContent !== name) $('btn-konto-name').textContent = name;
    const initial = name.charAt(0).toUpperCase();
    if ($('btn-konto-initial').textContent !== initial) $('btn-konto-initial').textContent = initial;
    $('konto-aus').hidden = konto.angemeldet;
    $('konto-an').hidden = !konto.angemeldet;
    if (konto.angemeldet) {
      $('konto-wer').textContent = konto.name;
      $('konto-stand').textContent = kontoStand();
      return;
    }
    for (const b of $('konto-modus').children) b.classList.toggle('on', b.dataset.v === kontoModus);
    $('konto-pass2-row').hidden = kontoModus !== 'neu';
    $('btn-konto-los').textContent = kontoModus === 'neu' ? 'Konto erstellen' : 'Anmelden';
    $('konto-pass').autocomplete = kontoModus === 'neu' ? 'new-password' : 'current-password';
  }

  async function kontoLos() {
    if (kontoBusy) return;
    const name = $('konto-name').value.trim();
    const pass = $('konto-pass').value;
    const err = $('konto-fehler');
    err.textContent = '';
    if (!/^[A-Za-z0-9ÄÖÜäöüß_.-]{3,20}$/.test(name)) {
      err.textContent = KONTO_TEXT.name_ungueltig;
      return;
    }
    if (kontoModus === 'neu') {
      if (rude(name)) {
        err.textContent = 'Bitte nimm einen anderen Namen.';
        return;
      }
      if (pass.length < 6) {
        err.textContent = KONTO_TEXT.passwort_ungueltig;
        return;
      }
      if (pass !== $('konto-pass2').value) {
        err.textContent = 'Die beiden Passwörter sind nicht gleich.';
        return;
      }
    }
    kontoBusy = true;
    $('btn-konto-los').disabled = true;
    try {
      if (kontoModus === 'neu') await konto.registrieren(name, pass);
      else await konto.anmelden(name, pass);
      $('konto-pass').value = $('konto-pass2').value = '';
    } catch (e) {
      err.textContent = kontoFehler(e);
    } finally {
      kontoBusy = false;
      $('btn-konto-los').disabled = false;
      renderKonto();
    }
  }

  $('konto-modus').addEventListener('click', (e) => {
    const v = e.target.dataset?.v;
    if (!v) return;
    kontoModus = v;
    $('konto-fehler').textContent = '';
    renderKonto();
  });
  $('btn-konto-los').addEventListener('click', kontoLos);
  for (const id of ['konto-name', 'konto-pass', 'konto-pass2']) {
    $(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') kontoLos();
    });
  }
  $('btn-konto-sync').addEventListener('click', () => konto.speichern());
  $('btn-konto-ab').addEventListener('click', () => konto.abmelden());
  $('btn-konto-pw').addEventListener('click', async () => {
    const msg = $('konto-pw-msg');
    if ($('konto-pw-neu').value.length < 6) {
      msg.textContent = KONTO_TEXT.passwort_ungueltig;
      return;
    }
    try {
      await konto.passwortAendern($('konto-pw-alt').value, $('konto-pw-neu').value);
      $('konto-pw-alt').value = $('konto-pw-neu').value = '';
      msg.textContent = 'Passwort geändert. Andere Geräte sind jetzt abgemeldet.';
    } catch (e) {
      msg.textContent = kontoFehler(e);
    }
  });
  $('btn-konto-del').addEventListener('click', async () => {
    const msg = $('konto-del-msg');
    if (!window.confirm(t('Konto wirklich löschen? Skins, Fortschritt und Notizen im Konto sind dann weg.'))) return;
    try {
      await konto.loeschen($('konto-del-pass').value);
      $('konto-del-pass').value = '';
      msg.textContent = '';
    } catch (e) {
      msg.textContent = kontoFehler(e);
    }
  });
  $('btn-konto').addEventListener('click', () => {
    $('konto-fehler').textContent = '';
    renderKonto();
    show('konto');
    syncKonto();
  });
  $('btn-konto-back').addEventListener('click', () => show('menu'));
  initBewertung({ show });

  // abgleichen (höchstens alle 10 s): beim Start, wenn der Tab wieder sichtbar wird, beim Öffnen von
  // Notizblock und Konto; dazwischen speichert das Konto selbst nach jeder Änderung
  let kontoSync = 0;
  function syncKonto() {
    if (!konto.angemeldet || Date.now() - kontoSync < 10000) return;
    kontoSync = Date.now();
    konto.speichern();
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncKonto();
  });
  konto.pruefen();
  syncKonto();
  renderKonto();

  return { lobby, touch, konto };
}

boot().catch((err) => {
  console.error(err);
  $('load-text').textContent = 'Fehler beim Laden: ' + err.message;
});
