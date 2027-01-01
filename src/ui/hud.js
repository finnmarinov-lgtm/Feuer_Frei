import * as THREE from 'three';
import { BOMB, DROP, HELI, NUKE, QUICK_CHAT, RARITY, ROCKETS, STREAKS, STREAK_IDS, TANK, WEAPONS, rarityOf } from '../config.js';
import { HEADSHOT_ICON, slotIcon, streakIcon, weaponIcon } from './icons.js';
import { LOCKER, isDone, nextTaskFor, onDaily, onProgress, stat, TASKS } from '../game/cosmetics.js';
import { FINISHES } from '../weapons/finishes.js';
import { TEAM_NAMES, otherTeam } from '../game/sides.js';
import { medalIcon, medalName } from '../game/medaillen.js';
import { Radar } from './radar.js';
import { opticSvg } from './optik.js';
import { angaben, geld, t } from '../i18n.js';

// Geräusche um das Fadenkreuz (hud.sound): Reichweite in Metern und wie lange ein Zeichen steht (Sekunden).
// Schritte hört man nur aus der Nähe, Schüsse und Explosionen weit.
const SOUND_MARKS = { shot: { range: 150, life: 1.4 }, step: { range: 22, life: 0.7 }, boom: { range: 220, life: 2 }, radar: { range: 400, life: 2.2 } };
// eigene Zeichen (viewBox 24 x 24): Patrone, zwei Schuhabdrücke, Explosionsstern, Ring mit Punkt (grobe Ortung)
const SOUND_ICONS = {
  shot: 'M12 1.5c1.4 0 2.8 2.4 2.8 5.6V9H9.2V7.1C9.2 3.9 10.6 1.5 12 1.5zM9.2 10.2h5.6v9.6H9.2zM8.6 21h6.8v1.8H8.6z',
  step: 'M8 9.5c1.8 0 2.9 1.9 2.9 4.3 0 2.3-1 4-2.7 4S5.3 16.3 5.3 14c0-2.5.9-4.5 2.7-4.5zM6.4 19h3.4v3H6.4zM16 2c1.8 0 2.9 1.9 2.9 4.3 0 2.3-1 4-2.7 4s-2.9-1.5-2.9-3.8C13.3 4 14.2 2 16 2zM14.4 11.5h3.4v3h-3.4z',
  boom: 'M12 2L13.7 7.8 19.1 4.9 16.2 10.3 22 12 16.2 13.7 19.1 19.1 13.7 16.2 12 22 10.3 16.2 4.9 19.1 7.8 13.7 2 12 7.8 10.3 4.9 4.9 10.3 7.8z',
  radar: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2.6a7.4 7.4 0 1 1 0 14.8 7.4 7.4 0 0 1 0-14.8zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z',
};
const _fwd = new THREE.Vector3();
const TARGET_NAME = Object.fromEntries(LOCKER.map((l) => [l.id, l.name]));
const _tk = new THREE.Vector3();
const skinName = (t) => (t.weapon ? `Neue Waffe: ${WEAPONS[t.weapon].name}` : `${TARGET_NAME[t.reward[0]]}: ${FINISHES[t.reward[1]].name}`);

const $ = (id) => document.getElementById(id);
const fmtMoney = geld;
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Verbindungsart und Ping als kurzer Text */
export function netText(net) {
  if (net.bot) return `KI-Gegner, ${net.levelName}`;
  // Team-Spiel: alle zusammen (der langsamste Weg zählt)
  if (!net.partner && net.group) {
    if (!net.group.size) return 'Nur mit KI';
    const lost = [...net.group].filter((id) => net.lostPeer(id)).length;
    if (lost) return `${lost} Mitspieler ohne Verbindung`;
    const ms = net.ping ? `, ${Math.round(net.ping)} ms` : '';
    return net.mode === 'server' ? `Teils über Server${ms}` : `Direkt verbunden${ms}`;
  }
  if (net.lost) return 'Verbindung unterbrochen …';
  const ms = net.ping ? `, ${Math.round(net.ping)} ms` : '';
  if (net.mode === 'direkt') return `Direkt verbunden${ms}`;
  if (net.mode === 'server') return `Über Server${ms}`;
  return 'Verbindung unterbrochen …';
}
/** Leben als Punkte: voll = übrig, leer = verloren */
export function pips(n, total) {
  return '●'.repeat(Math.max(0, n)) + '○'.repeat(Math.max(0, total - n));
}

const fmtTime = (s) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
// so lange (Sekunden) steht eine Markierung; ein Gegner ist schneller woanders
const PING_TIME = 6;
const PING_FOE_TIME = 4;

// Steuerungshinweise der Fahrzeuge: jeder Teil für sich, damit er beim Umbrechen zusammenbleibt
const hinweise = (html) => html.split(' · ').map((teil) => `<span>${teil}</span>`).join('');

export class Hud {
  constructor(game) {
    this.g = game;
    this.radar = new Radar(game);
    this.el = {
      root: $('hud'), cross: $('crosshair'), hit: $('hitmarker'), dmgLayer: $('damage-layer'),
      round: $('hud-round'), timer: $('hud-timer'), phase: $('hud-phase'), targets: $('hud-targets'),
      money: $('hud-money'), moneyDelta: $('money-delta'), buyhint: $('buyhint'), buyhintTime: $('buyhint-time'),
      health: $('hud-health'), armor: $('hud-armor'), helmet: $('hud-helmet'), lives: $('hud-lives'), livesBox: $('lives-box'),
      ammo: $('ammo'), weapon: $('hud-weapon'), mag: $('hud-mag'), reserve: $('hud-reserve'),
      ammoGain: $('ammo-gain'), pickup: $('pickup'),
      slots: $('slots'), killfeed: $('killfeed'), center: $('center-msg'), roundEnd: $('round-end'),
      stats: $('stats-panel'), fps: $('fps'), scope: $('scope'), optic: $('optic'), vignette: $('vignette'), flash: $('flash'),
      duelbar: $('duelbar'), duelMe: $('duel-me'), duelThem: $('duel-them'), duelScore: $('duel-score'),
      livesMe: $('lives-me'), livesThem: $('lives-them'), net: $('net-status'), dmgdir: $('dmgdir'),
      protect: $('protect'), chatMenu: $('chat-menu'), chatLog: $('chat-log'), zoneWarn: $('zone-warn'),
      usebar: $('usebar'), usebarLabel: $('usebar-label'), usebarFill: $('usebar-fill'), useprompt: $('useprompt'),
      waypoint: $('waypoint'), waypointText: $('waypoint-text'), bombBadge: $('bomb-badge'),
      special: $('special'), specialList: $('special-list'), specialHint: $('special-hint'),
      streakMenu: $('streak-menu'), scanned: $('scanned'), located: $('located'), readyHint: $('ready-hint'), nukeWarn: $('nuke-warn'),
      flight: $('flight-hud'), flNose: $('fl-nose'), flAim: $('fl-aim'), flGoal: $('fl-goal'), flGoalText: $('fl-goal-text'),
      flState: $('fl-state'), flSpeed: $('fl-speed'), flAlt: $('fl-alt'), flHp: $('fl-hp'), flTime: $('fl-time'), flHint: $('fl-hint'), flSight: $('fl-sight'),
      heli: $('heli-hud'), hcCross: $('hc-cross'), hcState: $('hc-state'), hcSpeed: $('hc-speed'), hcAlt: $('hc-alt'),
      hcHp: $('hc-hp'), hcTime: $('hc-time'), hcHint: $('hc-hint'), hcSight: $('hc-sight'), hcRk: $('hc-rk'),
      hcGun: $('hc-gun'), hcFx: $('hc-fx'),
      drop: $('drop-hud'), drTitle: $('dr-title'), drState: $('dr-state'), drSpeed: $('dr-speed'), drSpeedLabel: $('dr-speed-label'), drAlt: $('dr-alt'),
      drWarn: $('dr-warn'), drHint: $('dr-hint'),
      tank: $('tank-hud'), tkCross: $('tk-cross'), tkGun: $('tk-gun'), tkState: $('tk-state'), tkSpeed: $('tk-speed'),
      tkLoad: $('tk-load'), tkHp: $('tk-hp'), tkHint: $('tk-hint'), tkSight: $('tk-sight'),
      spectate: $('spectate'), specTag: $('spec-tag'), specWho: $('spec-who'), specHint: $('spec-hint'),
      specLeft: $('spec-left'), specInfo: $('spec-info'), killbars: $('killbars'),
      killNote: $('kill-note'), crack: $('vest-crack'),
      tasks: $('tasks-hud'), toast: $('task-toast'), tags: $('name-tags'), pings: $('pings'),
    };
    // Team-Spiel: Namensschild pro Mitspieler (Kennung -> Element), Markierungen pro Spieler
    this.tags = new Map();
    this.pings = new Map();
    this.spectating = false;
    // Aufgaben: Fortschritt live mitzählen, neue Skins kurz einblenden
    this.recent = null;
    this.toastT = 0;
    this.tasksT = 0;
    onProgress(({ task, done }) => {
      // bei mehreren Aufgaben auf einmal die, die am nächsten am Ziel ist
      if (this.recent && this.recent.t > 3.9 && this.recent.task.goal < task.goal && !done) return;
      this.recent = { task, t: 4, flash: 0.6 };
      this.tasksT = 0;
      if (done) this._toast(task);
    });
    // Tagesaufgaben: ebenso kurz links oben, geschafft als Einblendung mit den Marken
    this.daily = null;
    onDaily((a) => {
      this.daily = { a, t: a.fresh ? 5 : 4, flash: 0.6 };
      this.tasksT = 0;
      if (a.fresh) this._toastText('Tagesaufgabe geschafft!', `${a.text} · +${a.coins} Marken`);
    });
    // Abschussserien: je ein Symbol mit Strich (Fortschritt), gelb, sobald sie bereit ist
    this.el.specialList.innerHTML = STREAK_IDS.map((id) => `<span class="sk" data-id="${id}" title="${STREAKS[id].name}">${streakIcon(id)}<em data-roh></em></span>`).join('');
    this.streakEls = [...this.el.specialList.children];
    this.streaksOpen = false;
    this.streaksKey = '';
    // erfasste Gegner (Spähdrohne): Zeichen an der Stelle, auch durch Wände
    this.spots = new Map();
    // Bomber am Himmel: Zeichen mit Entfernung und Trefferpunkten (Figur -> Element)
    this.planes = new Map();
    // Kampfhubschrauber ebenso
    this.helis = new Map();
    this.scanT = this.locateT = 0;
    this.roundEndT = 0;
    this.cineOn = false;
    this.refreshKeys();
    this.chatOpen = false;
    this.chatT = 0;
    this.chats = [];
    this.mode = 'training';
    this.dirT = 0;
    this.dirFrom = new THREE.Vector3();
    // Geräusche um das Fadenkreuz (sound): je Zeichen { el, kind, src, x, z, life, loud }
    this.sounds = [];
    this.soundBox = null;
    this.hitT = 0;
    this.noteT = 0;
    this.crackT = 0;
    this.centerT = 0;
    this.moneyT = 0;
    this.flashT = 0;
    this.flashDur = 0;
    this.flashAmt = 0;
    this.hurtT = 0;
    this.numbers = [];
    this.kills = [];
    this.fpsFrames = 0;
    this.fpsTime = 0;
  }

  show(on) {
    this.el.root.hidden = !on;
  }

  /** Tastenhinweise an die eigene Tastenbelegung anpassen (nach dem Umbelegen erneut aufrufen) */
  refreshKeys() {
    const input = this.g.input;
    const key = (a) => escapeHtml(input.label(a));
    this.el.buyhint.querySelector('kbd').textContent = input.label('buy');
    this.el.readyHint.querySelector('kbd').textContent = input.label('ready');
    this.el.special.querySelector('kbd').textContent = input.label('special');
    this.el.chatMenu.innerHTML = '<div class="head">Schnellnachricht</div>' +
      QUICK_CHAT.map((t, i) => `<div data-chat="${i}"><kbd>${key('slot' + (i + 1))}</kbd>${escapeHtml(t)}</div>`).join('');
    // dynamische Hinweise beim nächsten Anzeigen neu aufbauen
    this.el.useprompt._html = null;
    this.el.specialHint._touch = null;
    this.streaksKey = '';
  }

  /** 'training' oder 'duel': Punktestand, Leben und Verbindung nur im Duell */
  setMode(mode) {
    this.mode = mode;
    const duel = mode === 'duel';
    this.el.duelbar.hidden = !duel;
    this.el.net.hidden = !duel;
    this.el.targets.hidden = duel;
    this.el.protect.hidden = true;
  }

  /** Zuschauer: ohne eigenes Geld, Leben, Munition, Luftschlag und Radar (siehe body.spectator) */
  setSpectator(on) {
    document.body.classList.toggle('spectator', on);
  }

  /** Liste der Schnellnachrichten zeigen oder verstecken (schließt sich nach 5 s von selbst) */
  toggleChat(open) {
    this.chatOpen = open;
    this.chatT = 5;
    this.el.chatMenu.hidden = !open;
  }

  /** Nachricht im Verlauf links unten, verschwindet nach ein paar Sekunden */
  chatLine(name, text, mine) {
    const el = document.createElement('div');
    el.className = 'chat' + (mine ? ' mine' : '');
    el.innerHTML = `<b>${escapeHtml(name)}:</b> ${escapeHtml(text)}`;
    this._chatEl(el);
  }

  /** kurzer Hinweis im Verlauf (z. B. wer das Spiel verlassen hat) */
  notice(text) {
    const el = document.createElement('div');
    el.className = 'chat note';
    el.textContent = text;
    this._chatEl(el);
  }

  _chatEl(el) {
    this.el.chatLog.appendChild(el);
    this.chats.push({ el, t: 6 });
    if (this.chats.length > 4) this.chats.shift().el.remove();
  }

  /** Roter Bogen am Bildschirmrand in Richtung der Schadensquelle */
  /**
   * Geräusch eines anderen als Zeichen um das Fadenkreuz (Finns Wunsch vom 14.12.2026: „sowas wie in Fortnite
   * angezeigt bekommen, aus welcher Richtung die Schüsse kommen oder auch Schritte“). kind: 'shot', 'step' oder
   * 'boom'; src: wer (Schüsse und Schritte derselben Figur teilen sich ein Zeichen, das nur aufgefrischt wird)
   */
  sound(kind, pos, src = null) {
    if (!this.g.settings.sounds) return;
    const S = SOUND_MARKS[kind];
    const c = this.g.camera.position;
    const d = Math.hypot(pos.x - c.x, pos.z - c.z);
    if (d > S.range || d < 1) return;
    let mk = src ? this.sounds.find((s) => s.life > 0 && s.kind === kind && s.src === src) : null;
    if (!mk) mk = this.sounds.find((s) => s.life <= 0);
    if (!mk && this.sounds.length < 14) mk = this._soundMark();
    if (!mk) mk = this.sounds.reduce((a, b) => (a.life < b.life ? a : b));
    if (mk.kind !== kind) {
      mk.el.className = `snd ${kind}`;
      mk.icon.setAttribute('d', SOUND_ICONS[kind]);
      mk.kind = kind;
    }
    mk.src = src;
    mk.x = pos.x;
    mk.z = pos.z;
    mk.life = S.life;
    // nah deutlich, an der Grenze der Reichweite blass
    mk.loud = 0.35 + 0.65 * Math.pow(1 - d / S.range, 1.4);
  }

  _soundMark() {
    if (!this.soundBox) {
      this.soundBox = document.createElement('div');
      this.soundBox.id = 'sounds';
      document.getElementById('hud').appendChild(this.soundBox);
    }
    const el = document.createElement('div');
    el.className = 'snd';
    el.innerHTML = '<svg class="arc" viewBox="0 0 64 16" aria-hidden="true"><path d="M4 12 Q32 5.5 60 12"/></svg>'
      + '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path/></svg>';
    this.soundBox.appendChild(el);
    const mk = { el, icon: el.querySelector('.ico path'), kind: null, src: null, x: 0, z: 0, life: 0, loud: 0, on: false };
    this.sounds.push(mk);
    return mk;
  }

  // Zeichen drehen sich um die Bildmitte: oben = vor einem, rechts = rechts, unten = hinter einem (Kamera, damit
  // es auch im Panzer und im Hubschrauber stimmt)
  _soundMarks(dt, camera) {
    if (!this.sounds.length) return;
    camera.getWorldDirection(_fwd);
    const ahead = Math.atan2(_fwd.x, _fwd.z);
    const c = camera.position;
    for (const s of this.sounds) {
      if (s.life <= 0) {
        if (s.on) {
          s.on = false;
          this._set(s.el.style, 'opacity', '0');
        }
        continue;
      }
      s.life -= dt;
      s.on = true;
      const deg = ((ahead - Math.atan2(s.x - c.x, s.z - c.z)) * 180) / Math.PI;
      this._setVar(s.el, '--a', `${deg.toFixed(1)}deg`);
      this._set(s.el.style, 'opacity', (s.loud * Math.min(1, s.life / 0.35)).toFixed(2));
    }
  }

  hitFrom(pos) {
    this.dirFrom.copy(pos);
    this.dirT = 1.2;
  }

  // DOM nur anfassen, wenn sich der Wert ändert (spart dem Browser Layout-Arbeit pro Bild)
  _text(el, v) {
    if (el._v !== v) {
      el._v = v;
      el.textContent = v;
    }
  }

  _set(style, prop, v) {
    if (style[prop] !== v) style[prop] = v;
  }

  _setVar(el, name, v) {
    const key = '_var' + name;
    if (el[key] !== v) {
      el[key] = v;
      el.style.setProperty(name, v);
    }
  }

  /**
   * Kill-Cam und Gegner-Sicht: Schriftzug unten, in der Kill-Cam Kinobalken; null = aus.
   * info: { view ('replay', 'live', 'death'), tag, who, hint, left }
   */
  spectate(info) {
    const el = this.el;
    const on = !!info;
    if (this.spectating !== on) {
      this.spectating = on;
      el.root.classList.toggle('spectating', on);
    }
    this._show(el.killbars, on && info.view === 'replay');
    this._show(el.spectate, on && !!(info.tag || info.hint || info.left));
    if (!on) return;
    el.spectate.classList.toggle('live', info.view === 'live');
    this._show(el.specTag.parentElement, !!info.tag);
    this._text(el.specTag, info.tag);
    this._text(el.specWho, info.who);
    this._text(el.specHint, info.hint);
    this._text(el.specLeft, info.left);
    this._show(el.specLeft, !!info.left);
    this._show(el.specHint, !!info.hint);
    // Lebenspunkte (und Leben) dessen, der einen erwischt hat
    this._text(el.specInfo, info.info || '');
    this._show(el.specInfo, !!info.info);
  }

  // neuer Skin: Einblendung oben mit Klang
  _toast(task) {
    this._toastText(task.weapon ? 'Waffe freigeschaltet!' : 'Skin freigeschaltet!',
      `${task.weapon ? WEAPONS[task.weapon].name : skinName(task)} · ${task.text}`);
  }

  _toastText(title, sub) {
    const el = this.el.toast;
    el.querySelector('.title').textContent = title;
    el.querySelector('.sub').innerHTML = angaben(sub);
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    this.toastT = 4.5;
    this.g.audio.play('specialReady');
  }

  /**
   * Live-Fortschritt links oben: die nächste Aufgabe zur Waffe in der Hand (im Training die
   * Klappziele), dazu kurz die Aufgabe, bei der sich gerade etwas getan hat.
   */
  _tasks(dt) {
    const el = this.el;
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) el.toast.hidden = true;
    }
    if (this.recent) {
      this.recent.t -= dt;
      this.recent.flash -= dt;
      if (this.recent.t <= 0) this.recent = null;
    }
    if (this.daily) {
      this.daily.t -= dt;
      this.daily.flash -= dt;
      if (this.daily.t <= 0) this.daily = null;
    }
    this.tasksT -= dt;
    if (this.tasksT > 0) return;
    this.tasksT = 0.25;
    const g = this.g;
    const list = [];
    let focus = null;
    if (g.mode === 'duel') {
      focus = g.weapons.active?.id;
      const t = focus && nextTaskFor(focus);
      if (t) list.push(t);
    } else {
      const t = TASKS.find((x) => x.stat === 'targets');
      if (t && !isDone(t)) list.push(t);
      focus = 'spieler';
    }
    // dazu kurz, was sich gerade woanders getan hat (z. B. Bombe gelegt, Luftschlag), sonst reicht
    // die Aufgabe der Waffe in der Hand
    const r = this.recent?.task;
    if (r && r.reward[0] !== focus && !list.includes(r)) list.push(r);
    const day = this.daily?.a;
    const dayHtml = day ? `<div class="trk tag${this.daily.flash > 0 ? ' hot' : ''}${day.done ? ' done' : ''}"><b>Tagesaufgabe</b>`
      + `<span>${escapeHtml(day.text)}</span><div class="prog"><i style="width:${Math.round((day.value / day.goal) * 100)}%"></i></div>`
      + `<em>${day.done ? '✓' : `${day.value} / ${day.goal}`}</em></div>` : '';
    const html = dayHtml + list.map((t) => {
      const v = Math.min(t.goal, stat(t.stat));
      const done = isDone(t);
      const pct = Math.round((v / t.goal) * 100);
      const hot = this.recent?.task === t && this.recent.flash > 0;
      return `<div class="trk${hot ? ' hot' : ''}${done ? ' done' : ''}"><b>${escapeHtml(skinName(t))}</b>`
        + `<span>${escapeHtml(t.text)}</span><div class="prog"><i style="width:${pct}%"></i></div><em>${done ? '✓' : `${v} / ${t.goal}`}</em></div>`;
    }).join('');
    if (el.tasks._html !== html) {
      el.tasks._html = html;
      el.tasks.innerHTML = html;
    }
    this._show(el.tasks, !!list.length && !this.spectating);
  }

  reset() {
    this.spectate(null);
    this.radar.reset();
    this.recent = null;
    this.toastT = 0;
    this.el.toast.hidden = true;
    this.el.roundEnd.hidden = true;
    for (const k of ['usebar', 'useprompt', 'waypoint', 'bombBadge', 'specialHint']) this.el[k].hidden = true;
    this.el.flash.style.opacity = 0;
    this.flashT = this.hurtT = this.dirT = 0;
    for (const s of this.sounds) s.life = 0;
    for (const n of this.numbers) n.el.remove();
    this.numbers = [];
    this.el.killfeed.innerHTML = '';
    // „+2.000 $“ vom Ende der letzten Partie nicht in die neue mitnehmen
    this.moneyT = 0;
    this.el.moneyDelta.classList.remove('show');
    this.noteT = this.crackT = 0;
    this.el.killNote.classList.remove('show');
    this.kills = [];
    this.el.chatLog.innerHTML = '';
    this.chats = [];
    this.toggleChat(false);
    this.el.tags.innerHTML = '';
    this.tags.clear();
    this.el.pings.innerHTML = '';
    // das Zielkästchen hing mit in dieser Ebene: beim nächsten Aufschalten neu anlegen (sonst fehlt es ab der zweiten Partie)
    this.lockEl = null;
    this.pings.clear();
    this.spots.clear();
    this.planes.clear();
    this.helis.clear();
    this.toggleStreaks(false);
    this.el.scanned.hidden = true;
    this.scanT = this.locateT = 0;
    this.roundEndT = 0;
    this.flight(null);
    this.cine(false);
  }

  // ---------- Abschussserien ----------
  /** Liste der Serien, die man gerade einsetzen kann (Zahlentasten bzw. antippen) */
  toggleStreaks(open) {
    if (this.streaksOpen === open) return;
    this.streaksOpen = open;
    this.el.streakMenu.hidden = !open;
    this.streaksKey = '';
    if (open) this._streakMenu();
  }

  _streakMenu() {
    const m = this.g.match;
    const opts = m.streakOptions();
    const key = opts.map((o) => o.id).join();
    if (key === this.streaksKey) return;
    this.streaksKey = key;
    const touch = this.g.input.touch;
    this.el.streakMenu.innerHTML = '<div class="head">Abschussserie wählen</div>' + opts.map((o, i) => (
      `<div class="row" data-streak="${o.id}">${touch ? '' : `<kbd>${escapeHtml(this.g.input.label(`slot${i + 1}`))}</kbd>`}${streakIcon(o.id)}<b>${STREAKS[o.id].name}</b>`
      + `<small>${STREAKS[o.id].info}</small></div>`)).join('');
  }

  /** Serie verdient */
  streakReady(id) {
    const touch = this.g.input.touch;
    this.message(`${STREAKS[id].name} bereit!`, touch ? 'Tippe auf den Serien-Knopf' : `${this.g.input.label('special')} drücken zum Einsetzen`, id === 'atombombe' ? 3.5 : 2.4);
  }

  /** eine feindliche Spähdrohne hat einen erfasst */
  scanned() {
    this.scanT = 1.3;
    this.g.audio.play('scanned');
  }

  /** grobe Ortung des Gegners: Richtung am Fadenkreuz, beim ersten Mal auch als Text */
  located(pos, first) {
    this.sound('radar', pos);
    if (first) this.locateT = 2.2;
  }

  /** Gegner (oder Klappziel), den die eigene Spähdrohne gerade gesehen hat: Zeichen an der Stelle */
  spot(key, pos) {
    let sp = this.spots.get(key);
    if (!sp) {
      const el = document.createElement('div');
      el.className = 'spot';
      el.innerHTML = '<i></i>';
      this.el.pings.appendChild(el);
      sp = { el, pos: new THREE.Vector3() };
      this.spots.set(key, sp);
    }
    sp.pos.copy(pos);
    sp.t = 1.9;
  }

  _spots(dt, camera) {
    const w = window.innerWidth, h = window.innerHeight;
    for (const [key, sp] of this.spots) {
      sp.t -= dt;
      if (sp.t <= 0 || key.alive === false) {
        sp.el.remove();
        this.spots.delete(key);
        continue;
      }
      _p.copy(sp.pos).project(camera);
      const on = _p.z < 1 && Math.abs(_p.x) < 1 && Math.abs(_p.y) < 1 && !this.spectating;
      this._set(sp.el.style, 'opacity', on ? String(Math.min(1, sp.t / 0.7)) : '0');
      if (on) this._set(sp.el.style, 'transform', `translate(${Math.round((_p.x * 0.5 + 0.5) * w)}px, ${Math.round((-_p.y * 0.5 + 0.5) * h)}px)`);
    }
  }

  // Bomber und Kampfhubschrauber der anderen: Zeichen auf dem Bildschirm (am Rand, wenn er woanders ist),
  // rot = Gegner. Im eigenen Hubschrauber sieht man sie auch.
  _planes(camera) {
    const g = this.g;
    const off = (g.aerial && !g.heli.flying) || g.nuke.falling;
    this._aircraft(camera, g.flight.others, this.planes, 'luftschlag', NUKE.hp, off);
    this._aircraft(camera, g.heli.others, this.helis, 'hubschrauber', HELI.hp, off);
  }

  // list: Figur -> Fluggerät, tags: Figur -> Zeichen, icon: Symbol, full: volle Trefferpunkte
  _aircraft(camera, list, tags, icon, full, off) {
    for (const [r, tag] of tags) {
      if (list.has(r) && !off) continue;
      tag.el.remove();
      tags.delete(r);
    }
    if (off) return;
    const w = window.innerWidth, h = window.innerHeight;
    for (const [r, o] of list) {
      let tag = tags.get(r);
      if (!tag) {
        const el = document.createElement('div');
        el.className = `plane-tag${o.enemy ? ' foe' : ''}`;
        el.innerHTML = `${streakIcon(icon)}<span data-roh></span><div><i></i></div>`;
        this.el.pings.appendChild(el);
        tag = { el, text: el.children[1], bar: el.querySelector('i') };
        tags.set(r, tag);
      }
      const p = o.root.position;
      const d = camera.position.distanceTo(p);
      _p.copy(p).project(camera);
      if (_p.z > 1) {
        _p.x = -_p.x;
        _p.y = 1;
      }
      const x = Math.min(w - 60, Math.max(60, (_p.x * 0.5 + 0.5) * w));
      const y = Math.min(h - 120, Math.max(70, (-_p.y * 0.5 + 0.5) * h));
      this._set(tag.el.style, 'transform', `translate(${Math.round(x)}px, ${Math.round(y)}px)`);
      this._text(tag.text, `${Math.round(d / 10) * 10} m`);
      this._set(tag.bar.style, 'width', `${Math.round(Math.max(0, (o.hp ?? full) / full) * 100)}%`);
    }
  }

  /** Raketenwerfer voll im Anschlag (def) oder null: Rand und Fadenkreuz der Optik (ui/optik.js) */
  _optic(def) {
    const el = this.el.optic;
    const on = !!def;
    if (this._opticOn !== on) {
      this._opticOn = on;
      el.classList.toggle('on', on);
      this.el.root.classList.toggle('optic', on);
    }
    if (!on) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const fov = 2 * Math.atan(Math.tan((this.g.settings.fov * Math.PI) / 360) / def.ads.zoom);
    const key = `${def.rocket}|${w}|${h}|${fov.toFixed(5)}`;
    if (this._opticKey === key) return;
    this._opticKey = key;
    el.innerHTML = opticSvg(def.rocket, w, h, fov);
  }

  /**
   * Habicht: im Anschlag ein Kreis, in dem der Suchkopf Ziele findet. Um das Ziel ein rotes Kästchen: gestrichelt
   * beim Aufschalten (es zieht sich dabei zusammen), durchgezogen, sobald es aufgeschaltet ist, und es bleibt am
   * Ziel, solange die eigene Lenkrakete ihm folgt (seit 14.12.2026, Finn: „immer so ein rotes Kästchen um ein
   * gelocktes Ziel“; vorher gelb beim Aufschalten und weg nach dem Abschuss)
   */
  _lock(camera) {
    const g = this.g;
    const ws = g.weapons;
    const def = ws.active?.def;
    if (!this.lockEl) {
      const box = document.createElement('div');
      box.className = 'lock-box';
      box.innerHTML = '<span></span>';
      const ring = document.createElement('div');
      ring.className = 'lock-ring';
      box.hidden = ring.hidden = true;
      this.el.pings.append(box, ring);
      this.lockEl = { box, text: box.firstChild, ring };
    }
    const { box, text, ring } = this.lockEl;
    const away = this.spectating || g.piloting || !g.player.alive;
    const h = window.innerHeight;
    const seek = !!def?.lock && ws.ads > 0.5 && !away;
    this._show(ring, seek);
    if (seek) {
      const cone = ROCKETS[def.rocket].lockCone;
      const size = `${Math.round((Math.tan((cone * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360)) * h)}px`;
      this._set(ring.style, 'width', size);
      this._set(ring.style, 'height', size);
    }
    const l = ws.lock;
    let pos = null, state = 'seek', k = 1;
    if (!away && l) {
      pos = l.pos;
      if (l.locked) state = 'locked';
      else if (def?.lock) k = Math.min(1, l.t / ROCKETS[def.rocket].lockTime);
    } else if (!away) {
      // die eigene Lenkrakete ist unterwegs: das Kästchen bleibt an ihrem Ziel (nicht an Täuschkörpern)
      const r = g.rockets.list.find((x) => !x.ghost && !x.bot && x.owner === g.myKey && x.tpos && x.target && x.target.kind !== 'flare');
      if (r) {
        pos = r.tpos;
        state = 'chase';
      }
    }
    let on = !!pos;
    if (on) {
      _p.copy(pos).project(camera);
      on = _p.z < 1;
    }
    this._show(box, on);
    if (!on) return;
    const w = window.innerWidth;
    this._set(box.style, 'transform', `translate(${Math.round((_p.x * 0.5 + 0.5) * w)}px, ${Math.round((-_p.y * 0.5 + 0.5) * h)}px)`);
    // Beim Aufschalten zieht sich das Kästchen von weit außen auf das Ziel zusammen (mitwachsend mit dem Bildschirm).
    // Am Ende umschließt es das Ziel so groß, wie man es gerade sieht.
    const u = Math.min(2.6, Math.max(0.75, h / 900));
    const span = l && g.drones.list.includes(l.ref) ? 1.6 : l && g.heli.others.has(l.ref) ? 13 : l ? 40 : 0;
    const seen = (span / Math.max(1, camera.position.distanceTo(pos)) / Math.tan((camera.fov * Math.PI) / 360)) * (h / 2);
    const end = Math.min(190, Math.max(64, (seen * 1.1) / u));
    const size = `${Math.round((state === 'seek' ? end + (270 - end) * (1 - k) ** 1.5 : end) * u)}px`;
    this._setVar(box, '--u', u.toFixed(2));
    this._set(box.style, 'width', size);
    this._set(box.style, 'height', size);
    if (box._state !== state) {
      box._state = state;
      box.classList.toggle('locked', state !== 'seek');
      box.classList.toggle('chase', state === 'chase');
    }
    this._text(text, state === 'chase' ? 'Rakete folgt' : state === 'locked' ? 'Aufgeschaltet' : 'Aufschalten …');
  }

  /** Anzeige im Bomber (f = game.flight) oder null = aus */
  flight(f) {
    const el = this.el;
    const on = !!f;
    this._show(el.flight, on);
    if (document.body.classList.contains('flying') !== on) document.body.classList.toggle('flying', on);
    if (!on) return;
    const g = this.g;
    const cam = g.camera;
    const w = window.innerWidth, h = window.innerHeight;
    const put = (node, p) => {
      _p.copy(p).project(cam);
      const vis = _p.z < 1;
      this._set(node.style, 'opacity', vis ? '1' : '0');
      if (vis) this._set(node.style, 'transform', `translate(${Math.round((_p.x * 0.5 + 0.5) * w)}px, ${Math.round((-_p.y * 0.5 + 0.5) * h)}px)`);
    };
    const sight = f.sight > 0.5;
    this._show(el.flSight, sight);
    this._show(el.flAim, !sight);
    this._show(el.flNose, !sight);
    if (!sight) {
      put(el.flAim, f.aimPoint(_q));
      put(el.flNose, f.nosePoint(_q));
    }
    // Ziel: Kartenmitte, am Rand festgehalten, wenn es außerhalb des Bilds liegt
    _p.set(0, 14, 0).project(cam);
    if (_p.z > 1) {
      _p.x = -_p.x;
      _p.y = -1;
    }
    const x = Math.min(w - 50, Math.max(50, (_p.x * 0.5 + 0.5) * w));
    const y = Math.min(h - 90, Math.max(90, (-_p.y * 0.5 + 0.5) * h));
    this._set(el.flGoal.style, 'transform', `translate(${Math.round(x)}px, ${Math.round(y)}px)`);
    this._text(el.flGoalText, `${Math.round(f.distance / 10) * 10} m`);
    this._text(el.flSpeed, `${Math.round(f.speedKmh / 5) * 5} km/h`);
    this._text(el.flAlt, `${Math.round(f.altitude / 5) * 5} m`);
    this._set(el.flHp.style, 'width', `${Math.round(Math.max(0, f.hp / NUKE.hp) * 100)}%`);
    const left = Math.max(0, NUKE.flyTime - f.t);
    this._set(el.flTime.style, 'width', `${Math.round((left / NUKE.flyTime) * 100)}%`);
    const state = f.lowWarn ? 'low' : f.inZone ? 'go' : f.farWarn ? 'far' : 'wait';
    if (el.flight._state !== state) {
      el.flight._state = state;
      el.flight.className = state;
      this._text(el.flState, {
        low: 'Zu tief! Zieh hoch', go: 'Jetzt abwerfen!', far: 'Kehr um, das Ziel liegt hinter dir', wait: 'Flieg über das Ziel',
      }[state]);
    }
    // Steuerungshinweis nur am Anfang
    this._set(el.flHint.style, 'opacity', f.t < 9 ? '1' : '0');
    const touch = g.input.touch;
    const key = touch ? 'touch' : g.input.label('forward') + g.input.label('crouch', 'KeyC');
    if (el.flHint._key !== key) {
      el.flHint._key = key;
      const k = (a, prefer) => `<kbd>${escapeHtml(g.input.label(a, prefer))}</kbd>`;
      el.flHint.innerHTML = hinweise(touch
        ? '<span>Wischen lenkt</span> · <span>Stick: Schub und Kurve</span> · <span>roter Knopf wirft ab</span>'
        : `<span>Maus lenkt</span> · ${k('forward')}${k('back')} <span>Schub</span> · <kbd>${t('Linksklick')}</kbd> <span>Abwurf</span> · <kbd>${t('Rechtsklick')}</kbd> <span>Visier</span> · ${k('crouch', 'KeyC')} <span>umsehen (halten)</span>`);
    }
  }

  /** Anzeige im Kampfhubschrauber (h = game.heli) oder null = aus */
  heli(h) {
    const el = this.el;
    const on = !!h;
    this._show(el.heli, on);
    if (!on) return;
    const g = this.g;
    this._show(el.hcSight, h.sight > 0.5);
    // Fadenkreuz: der Ring füllt sich mit der Hitze des MG
    this._setVar(el.hcCross, '--h', h.heat.toFixed(2));
    this._text(el.hcSpeed, `${Math.round(h.speedKmh / 5) * 5} km/h`);
    this._text(el.hcAlt, `${Math.round(h.altitude)} m`);
    this._text(el.hcRk, String(h.rockets));
    this._set(el.hcRk.parentElement.style, 'opacity', h.rockets > 0 ? '1' : '0.45');
    this._text(el.hcFx, String(h.flares));
    this._set(el.hcFx.parentElement.style, 'opacity', h.flares > 0 ? '1' : '0.45');
    // kleiner Kreis: dorthin zeigt das MG gerade (der Turm schwenkt langsamer, als man zielt, und wackelt)
    _tk.copy(h.gunAim).project(g.camera);
    const vis = _tk.z < 1 && Math.abs(_tk.x) < 1.1 && Math.abs(_tk.y) < 1.1;
    this._show(el.hcGun, vis);
    if (vis) {
      this._set(el.hcGun.style, 'left', `${((_tk.x + 1) * 50).toFixed(2)}%`);
      this._set(el.hcGun.style, 'top', `${((1 - _tk.y) * 50).toFixed(2)}%`);
    }
    this._set(el.hcHp.style, 'width', `${Math.round(Math.max(0, h.hp / HELI.hp) * 100)}%`);
    const left = Math.max(0, HELI.time - h.t);
    this._set(el.hcTime.style, 'width', `${Math.round((left / HELI.time) * 100)}%`);
    const state = h.hot ? 'hot' : h.stopT > 0.25 || h.edgeT > 0 ? 'stop' : h.farWarn ? 'far' : left < 8 ? 'fuel' : 'ok';
    if (el.heli._state !== state) {
      el.heli._state = state;
      el.heli.className = state;
      this._text(el.hcState, { hot: 'MG überhitzt', stop: 'Kanone am Anschlag', far: 'Zu weit draußen, kehr um', fuel: 'Sprit fast alle', ok: '' }[state]);
    }
    // Steuerungshinweis nur am Anfang
    this._set(el.hcHint.style, 'opacity', h.t < 9 ? '1' : '0');
    const touch = g.input.touch;
    const keys = ['forward', 'left', 'back', 'right', 'jump', 'sprint'];
    const key = touch ? 'touch' : keys.map((a) => g.input.label(a)).join('') + g.input.label('crouch', 'KeyC') + g.input.label('reload') + g.input.label('inspect');
    if (el.hcHint._key !== key) {
      el.hcHint._key = key;
      const k = (a, prefer) => `<kbd>${escapeHtml(g.input.label(a, prefer))}</kbd>`;
      el.hcHint.innerHTML = hinweise(touch
        ? '<span>Wischen zielt</span> · <span>Stick fliegt</span> · <span>Pfeile: hoch und runter</span> · <span>Feuerknopf schießt</span> · <span>Raketen-Knopf feuert Raketen</span> · <span>Flare-Knopf wirft Täuschkörper</span>'
        : `<span>Maus zielt</span> · ${k('forward')}${k('left')}${k('back')}${k('right')} <span>fliegen</span> · ${k('jump')}${k('sprint')} <span>hoch, runter</span> · <kbd>${t('Linksklick')}</kbd> <span>schießen</span> · ${k('reload')} <span>Raketen</span> · ${k('inspect')} <span>Flares</span> · <kbd>${t('Rechtsklick')}</kbd> <span>heranholen</span> · ${k('crouch', 'KeyC')} <span>umsehen (halten)</span>`);
    }
  }

  /** Absprung im Battle Royale (game/drop.js); null blendet die Anzeige aus */
  drop(d) {
    const el = this.el;
    this._show(el.drop, !!d);
    if (!d) return;
    const g = this.g;
    const plane = d.state === 'plane';
    const live = g.match.phase === 'live';
    // Licht an der Rampe (rot, dann grün), im Freifall gelb, sobald der Fallschirm geht, danach am Schirm
    const state = plane ? (live ? 'green' : 'red') : d.state === 'sky' ? (d.agl < DROP.chute.manual ? 'pull' : 'sky') : 'chute';
    const touch = g.input.touch;
    const key = state + (touch ? 'touch' : ['forward', 'left', 'back', 'right', 'jump'].map((a) => g.input.label(a)).join(''));
    if (el.drop._key !== key) {
      el.drop._key = key;
      el.drop.className = state;
      this._text(el.drSpeedLabel, plane ? 'Tempo' : 'Fallen');
      const k = (a) => `<kbd>${escapeHtml(g.input.label(a))}</kbd>`;
      const pull = `Fallschirm unter ${DROP.chute.manual} m`;
      const hints = touch ? {
        red: '<span>Wischen: umsehen</span> · <span>Springen erst bei grünem Licht</span>',
        green: '<span>Sprung-Knopf: springen</span> · <span>Wischen: umsehen</span>',
        sky: `<span>Wischen: Blickrichtung</span> · <span>Stick: gleiten</span> · <span>Sprung-Knopf: ${pull}</span>`,
        chute: '<span>Wischen lenkt</span> · <span>Stick: schneller, langsamer</span>',
      } : {
        red: '<span>Maus: umsehen</span> · <span>Springen erst bei grünem Licht</span>',
        green: `${k('jump')} <span>springen</span> · <span>Maus: umsehen</span>`,
        sky: `<span>Maus: Blickrichtung</span> · ${k('forward')} <span>gleiten, nach unten schauen: Sturzflug</span> · ${k('back')} <span>bremsen</span> · ${k('left')}${k('right')} <span>seitwärts</span> · ${k('jump')} <span>${pull}</span>`,
        chute: `<span>Maus lenkt</span> · ${k('forward')} <span>schneller</span> · ${k('back')} <span>langsamer</span> · ${k('left')}${k('right')} <span>drehen</span>`,
      };
      hints.pull = hints.sky;
      el.drHint.innerHTML = hinweise(hints[state]);
    }
    const left = Math.ceil(d.leftInPlane);
    this._text(el.drTitle, d.second ? 'Zweite Chance' : 'C-130 Hercules');
    this._text(el.drState, {
      red: 'Rotes Licht', green: `Grünes Licht – noch ${left} s`, sky: 'Freifall', pull: 'Fallschirm ziehen!', chute: 'Fallschirm offen',
    }[state]);
    this._text(el.drSpeed, `${Math.round((plane ? DROP.speed : Math.max(0, -d.vel.y)) * 3.6)} km/h`);
    this._text(el.drAlt, `${Math.round(plane ? d.planePos.y : d.agl)} m`);
    this._text(el.drWarn, d.edgeT > 0 ? 'Zu weit draußen, der Wind treibt dich zurück' : '');
  }

  /** Anzeige im Panzer (game/tank.js); null blendet sie aus */
  tank(tk) {
    const el = this.el;
    const v = tk?.mine;
    this._show(el.tank, !!v);
    if (!v) return;
    const g = this.g;
    this._show(el.tkSight, tk.sight > 0.5);
    // Fadenkreuz: der Ring füllt sich beim Nachladen
    const ready = v.reload > 0 ? 1 - v.reload / TANK.reload : 1;
    this._setVar(el.tkCross, '--h', ready.toFixed(2));
    // kleiner Kreis: dorthin zeigt das Rohr gerade (Turm und Kanone drehen sich langsamer als der Blick)
    _tk.copy(tk.gunAim).project(g.camera);
    const vis = _tk.z < 1 && Math.abs(_tk.x) < 1.1 && Math.abs(_tk.y) < 1.1;
    this._show(el.tkGun, vis);
    if (vis) {
      this._set(el.tkGun.style, 'left', `${((_tk.x + 1) * 50).toFixed(2)}%`);
      this._set(el.tkGun.style, 'top', `${((1 - _tk.y) * 50).toFixed(2)}%`);
    }
    this._text(el.tkSpeed, `${Math.round(Math.abs(v.speed) * 3.6)} km/h`);
    this._text(el.tkLoad, v.reload > 0 ? `${v.reload.toFixed(1)} s` : t('bereit'));
    this._set(el.tkHp.style, 'width', `${Math.round(Math.max(0, v.hp / TANK.hp) * 100)}%`);
    const state = v.hp < TANK.hp * 0.3 ? 'low' : v.reload > 0 ? 'load' : 'ok';
    if (el.tank._state !== state) {
      el.tank._state = state;
      el.tank.className = state;
      this._text(el.tkState, state === 'low' ? 'Panzer schwer beschädigt' : '');
    }
    // Steuerungshinweis nur am Anfang
    this._set(el.tkHint.style, 'opacity', tk.t < 9 ? '1' : '0');
    const touch = g.input.touch;
    const key = touch ? 'touch' : ['forward', 'back', 'left', 'right', 'use'].map((a) => g.input.label(a)).join('') + g.input.label('crouch', 'KeyC');
    if (el.tkHint._key !== key) {
      el.tkHint._key = key;
      const k = (a, prefer) => `<kbd>${escapeHtml(g.input.label(a, prefer))}</kbd>`;
      el.tkHint.innerHTML = hinweise(touch
        ? '<span>Stick fährt</span> · <span>Wischen zielt</span> · <span>Feuerknopf schießt</span> · <span>Knopf „Aussteigen“</span>'
        : `${k('forward')}${k('back')} <span>fahren</span> · ${k('left')}${k('right')} <span>lenken</span> · <span>Maus zielt</span> · <kbd>${t('Linksklick')}</kbd> <span>schießen</span> · <kbd>${t('Rechtsklick')}</kbd> <span>heranholen</span> · ${k('use')} <span>aussteigen</span> · ${k('crouch', 'KeyC')} <span>umsehen (halten)</span>`);
    }
  }

  /** Explosion von weitem: alles außer Meldungen ausblenden, Kinobalken oben und unten */
  cine(on) {
    if (this.cineOn === on) return;
    this.cineOn = on;
    document.body.classList.toggle('cine', on);
    if (!this.spectating || !on) this._show(this.el.killbars, on);
  }

  /**
   * Markierung eines Mitspielers (oder die eigene): Zeichen an der Stelle, auch durch Wände, mit
   * Entfernung, dazu eine Zeile im Verlauf. Pro Spieler eine, eine neue ersetzt die alte.
   */
  ping(key, name, pos, foe, mine) {
    let mk = this.pings.get(key);
    if (!mk) {
      const el = document.createElement('div');
      el.className = 'ping';
      // der Text ändert sich mit jedem Meter: schon übersetzt hineinschreiben (data-roh), Namen bleiben
      el.dataset.roh = '';
      el.innerHTML = '<i></i><span></span>';
      this.el.pings.appendChild(el);
      mk = { el, text: el.lastChild, pos: new THREE.Vector3() };
      this.pings.set(key, mk);
    }
    mk.pos.copy(pos);
    mk.foe = foe;
    mk.t = foe ? PING_FOE_TIME : PING_TIME;
    mk.label = foe ? t('Gegner') : mine ? t(name) : name;
    mk.el.classList.toggle('foe', foe);
    // Puls neu starten
    mk.el.classList.remove('pulse');
    void mk.el.offsetWidth;
    mk.el.classList.add('pulse');
    this.chatLine(name, foe ? 'Gegner gesichtet!' : 'Hier hin!', mine);
  }

  /** eigenes Ziel im Battle Royale (game._mark): bleibt, bis man da ist */
  mark(pos) {
    this.unmark();
    const el = document.createElement('div');
    el.className = 'ping ziel pulse';
    el.dataset.roh = '';
    el.innerHTML = '<i></i><span></span>';
    this.el.pings.appendChild(el);
    this.pings.set('ziel', { el, text: el.lastChild, pos: pos.clone(), foe: false, own: true, t: Infinity, label: t('Dein Ziel') });
  }

  unmark() {
    this.pings.get('ziel')?.el.remove();
    this.pings.delete('ziel');
  }

  // Markierungen auf dem Bildschirm (am Rand, wenn sie außerhalb liegen), zum Schluss verblassend
  _pings(dt, camera) {
    const w = window.innerWidth, h = window.innerHeight;
    for (const [key, mk] of this.pings) {
      mk.t -= dt;
      // eigenes Ziel erreicht (nicht im Flug darüber)
      const p = this.g.player;
      if (mk.own && (!p.alive || (!this.g.airborne && Math.hypot(p.feet.x - mk.pos.x, p.feet.z - mk.pos.z) < 4))) mk.t = 0;
      if (mk.t <= 0) {
        mk.el.remove();
        this.pings.delete(key);
        continue;
      }
      const d = camera.position.distanceTo(mk.pos);
      _p.copy(mk.pos).y += 0.25;
      _p.project(camera);
      // hinter der Kamera: an den unteren Rand, auf die richtige Seite
      if (_p.z > 1) {
        _p.x = -_p.x;
        _p.y = -1;
      }
      const x = Math.min(w - 40, Math.max(40, (_p.x * 0.5 + 0.5) * w));
      const y = Math.min(h - 70, Math.max(50, (-_p.y * 0.5 + 0.5) * h));
      this._set(mk.el.style, 'transform', `translate(${Math.round(x)}px, ${Math.round(y)}px)`);
      this._set(mk.el.style, 'opacity', String(Math.min(1, mk.t / 0.6)));
      this._text(mk.text, `${mk.label}, ${Math.round(d)} m`);
    }
  }

  setCrosshairColor(c) {
    document.documentElement.style.setProperty('--cross', c);
  }

  // Waffenleiste unten rechts (Finns Wunsch: „nach unten“ und „so ähnlich wie in Fortnite“):
  // je Platz ein Bildchen, die Taste und der Name, unter dem gewählten ein dicker Strich
  onWeaponChange() {
    const g = this.g;
    const inv = g.weapons.inv;
    // im Battle Royale (fünf freie Plätze, inventory.js) zeigt die Farbe die Seltenheit, die Zahl oben rechts,
    // wie viele Granaten auf dem Platz liegen
    this.el.slots.innerHTML = inv.keys.map((k, i) => {
      const w = inv.slots[k];
      const tint = inv.royale && w && k !== 'knife';
      const cls = ['slot', inv.current === k ? 'active' : '', w ? '' : 'empty', tint ? 'rar' : ''].join(' ');
      const style = tint ? ` style="--rar:${RARITY[rarityOf(w.id)].color}"` : '';
      const key = escapeHtml(g.input.label(`slot${i + 1}`));
      const n = w && (w.count ?? 1) > 1 ? `<span class="cnt">${w.count}</span>` : '';
      return `<div class="${cls}"${style}><span class="key">${key}</span>${n}${w ? slotIcon(w, g.viewmodel.knifeSkin) : ''}<span class="nm">${w ? w.def.short || w.def.name : ''}</span></div>`;
    }).join('');
    this.onAmmo();
  }

  onAmmo() {
    const w = this.g.weapons.active;
    if (!w) return;
    this.el.weapon.textContent = this.g.weaponName(w.def);
    const hasAmmo = !!w.def.mag;
    this.el.mag.textContent = hasAmmo ? w.mag : (w.count ?? 1) > 1 ? `×${w.count}` : '';
    this.el.reserve.textContent = hasAmmo ? w.reserve : '';
    this.el.ammo.classList.toggle('empty', hasAmmo && w.mag === 0);
  }

  onMoney(delta) {
    this.el.money.textContent = fmtMoney(this.g.match.money);
    if (!delta) return;
    const d = this.el.moneyDelta;
    d.textContent = `${delta > 0 ? '+' : '−'}${fmtMoney(Math.abs(delta))}`;
    d.classList.toggle('neg', delta < 0);
    d.classList.add('show');
    this.moneyT = 1.6;
    this.g.buyMenu?.refresh();
  }

  /** Munitionskiste aufgenommen: "+N" über dem Munitionszähler, der kurz grün aufleuchtet */
  ammoGain(n) {
    const el = this.el.ammoGain;
    el.textContent = `+${n}`;
    for (const e of [el, this.el.ammo]) {
      e.classList.remove('gain');
      void e.offsetWidth;
      e.classList.add('gain');
    }
  }

  /**
   * Hinweis unter dem Fadenkreuz: an einer Munitionskiste 'ready', 'full' oder 'wait' (mit Sekunden), 'loot' an
   * einer Beutekiste, 'tank' am Panzer, 'item' an Beute am Boden (item = { text, ok, color, tag, count }, drops.js)
   */
  pickup(kind, secs = 0, item = null) {
    const el = this.el.pickup;
    const key = kind ? `${kind}${secs}${item ? item.text + item.ok + item.count : ''}` : '';
    if (el._key === key) return;
    el._key = key;
    el.hidden = !kind;
    if (!kind) return;
    el.className = kind === 'item' && !item.ok ? 'item no' : kind;
    el.replaceChildren();
    if ((kind === 'ready' || kind === 'loot' || kind === 'tank' || (kind === 'item' && item.ok)) && !this.g.input.touch) {
      const k = document.createElement('kbd');
      k.textContent = this.g.input.label('use');
      el.append(k);
    }
    if (kind === 'item') {
      // die Seltenheit in ihrer Farbe vor dem Text
      const r = document.createElement('b');
      r.className = 'rar';
      r.style.color = item.color;
      r.textContent = item.tag;
      el.append(r);
    }
    const s = document.createElement('span');
    s.textContent = kind === 'item' ? item.text : kind === 'tank' ? 'Panzer fahren' : kind === 'loot' ? 'Beutekiste öffnen' : kind === 'ready' ? 'Munition aufnehmen' : kind === 'full' ? 'Munition ist voll' : `Neue Kiste in ${secs} s`;
    el.append(s);
    if (kind === 'item' && item.count > 1) {
      const n = document.createElement('span');
      n.className = 'cnt';
      n.textContent = `×${item.count}`;
      el.append(n);
    }
  }

  /** shield: Gegner hat Spawn-Schutz, der Treffer zählt nicht */
  hitmarker(head, kill, shield = false) {
    this.el.hit.classList.toggle('shield', shield);
    this.el.hit.classList.toggle('head', head && !shield);
    this.el.hit.style.transform = kill ? 'scale(1.35)' : 'scale(1)';
    this.hitT = kill ? 0.35 : 0.22;
  }

  /** eigener Abschuss: Name unter dem Fadenkreuz (ohne Namen beim Klappziel), darunter die Medaillen (game/medaillen.js) */
  killNote(name, medals) {
    const el = this.el.killNote;
    el.innerHTML = (name ? `<div class="who"><b data-roh>${escapeHtml(name)}</b> <span>ausgeschaltet</span></div>` : '')
      + (medals.length ? `<div class="row">${medals.map((id) => `<div>${medalIcon(id)}<span>${medalName(id)}</span></div>`).join('')}</div>` : '');
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    this.noteT = medals.length ? 2.6 : 1.8;
  }

  /** Weste des Gegners zerbrochen: Zeichen neben dem Fadenkreuz */
  vestCracked() {
    this.crackT = 0.9;
  }

  /** eigene Weste zerbrochen: Klang und das Feld der Weste blinkt */
  vestBroke() {
    this.g.audio.play('vestBreak');
    const box = this.el.armor.parentElement;
    box.classList.remove('broke');
    void box.offsetWidth;
    box.classList.add('broke');
  }

  /** vest: ein Teil ging in die Weste (blaue Zahl) */
  damageNumber(point, amount, head, vest = false) {
    if (amount <= 0) return;
    const el = document.createElement('div');
    el.className = 'dmg' + (head ? ' head' : vest ? ' vest' : '');
    el.textContent = amount;
    this.el.dmgLayer.appendChild(el);
    this.numbers.push({ el, pos: point.clone(), t: 0, dx: (Math.random() - 0.5) * 30 });
    if (this.numbers.length > 24) this.numbers.shift().el.remove();
  }

  /**
   * Eintrag im Kill-Feed: Schütze, Waffen-Symbol (dazu das Kopfschuss-Zeichen), Opfer.
   * weapon: Waffen-Id bzw. 'karambit', 'butterfly', 'luftschlag', 'bombe'; label: Name der Waffe (Tooltip);
   * killerTeam/victimTeam: 'host' (Rot) oder 'guest' (Blau) für die Namensfarbe;
   * mine: eigener Abschuss oder eigener Tod (hervorgehoben)
   */
  killfeed({ weapon, label = '', head = false, reward = 0, killer = 'Du', victim = 'Ziel', mine = true, killerTeam = null, victimTeam = null }) {
    const el = document.createElement('div');
    el.className = 'kill' + (mine ? '' : ' other');
    const who = (s, team) => `<b${team ? ` class="t-${team}"` : ''}>${escapeHtml(s)}</b>`;
    const icon = weaponIcon(weapon, escapeHtml(label)) + (head ? HEADSHOT_ICON : '');
    const line = killer === victim
      ? `${who(killer, killerTeam)}${icon}<span class="self">${killer === 'Du' ? 'selbst erwischt' : 'hat sich selbst erwischt'}</span>`
      : `${who(killer, killerTeam)}${icon}${who(victim, victimTeam)}`;
    el.innerHTML = line + (reward ? `<span class="m">+${fmtMoney(reward)}</span>` : '');
    this.el.killfeed.prepend(el);
    this.kills.push({ el, t: 6 });
    if (this.kills.length > 5) this.kills.shift().el.remove();
  }

  /** kleiner Hinweis unten in der Mitte (z. B. warum ein Heilitem gerade nichts bringt), für secs Sekunden */
  useNote(text, secs = 1.8) {
    this.noteText = text;
    this.noteUntil = performance.now() + secs * 1000;
  }

  message(title, sub, duration = 2.5) {
    this.el.center.querySelector('.title').textContent = title;
    this.el.center.querySelector('.sub').innerHTML = sub ? angaben(sub) : '';
    this.el.center.classList.add('show');
    this.centerT = duration;
  }

  /** Rundenende; wait: erst nach so vielen Sekunden zeigen (Explosion der Atombombe) */
  roundEnd(won, reason, bonus, last, draw = false, wait = 0) {
    const r = this.el.roundEnd;
    r.className = won ? 'win' : draw ? 'draw' : 'loss';
    r.querySelector('.title').textContent = won ? 'Runde gewonnen' : draw ? 'Unentschieden' : 'Runde verloren';
    r.querySelector('.sub').innerHTML = angaben(reason + (last ? ' · Gleich kommt die Auswertung' : ''));
    r.querySelector('.bonus').textContent = `+${fmtMoney(bonus)} ${won ? 'Siegprämie' : 'Niederlagenbonus'}`;
    this.roundEndT = wait;
    r.hidden = wait > 0;
    this.el.center.classList.remove('show');
  }

  /** Ende im Battle Royale: Sieg oder Platz statt Runde gewonnen/verloren, ohne Prämie */
  royaleEnd(won, title, sub, wait = 0) {
    const r = this.el.roundEnd;
    r.className = won ? 'win gross' : 'loss';
    r.querySelector('.title').textContent = title;
    r.querySelector('.sub').innerHTML = angaben(won ? sub : `${sub} · Gleich kommt die Auswertung`);
    r.querySelector('.bonus').textContent = '';
    this.roundEndT = wait;
    r.hidden = wait > 0;
    this.el.center.classList.remove('show');
  }

  flashbang(duration, amount) {
    // zweite Granate während der ersten: nichts wird schwächer oder kürzer
    this.flashAmt = Math.max(this.flashT > 0 ? this.flashAmt : 0, Math.min(1, amount * 1.6));
    this.flashDur = Math.max(this.flashT, duration);
    this.flashT = this.flashDur;
  }

  hurt(amount) {
    this.hurtT = Math.min(1, this.hurtT + amount / 40);
  }

  showStats(on) {
    const el = this.el.stats;
    if (!on) {
      if (!el.hidden) el.hidden = true;
      return;
    }
    const m = this.g.match;
    const s = m.stats;
    const acc = s.shots ? Math.round((s.hits / s.shots) * 100) : 0;
    const hs = s.kills ? Math.round((s.heads / s.kills) * 100) : 0;
    const html = m.royale ? this._royaleBoard(m, acc, hs) : m.teamMode ? this._board(m, acc, hs) : m.duel
      ? `<h3>1 gegen 1 <small>Runde ${m.round} gegen ${escapeHtml(m.names[m.them])}</small></h3>
      <div class="row"><span>Rundensiege</span><b>${m.wins[m.me]} : ${m.wins[m.them]}</b></div>
      <div class="row"><span>Ausgeschaltet / Tode</span><b>${s.kills} / ${s.deaths}</b></div>
      <div class="row"><span>Treffergenauigkeit</span><b>${acc} %</b></div>
      <div class="row"><span>Kopfschüsse</span><b>${hs} %</b></div>
      <div class="row"><span>Schaden</span><b>${s.damage}</b></div>
      <div class="row"><span>Verbindung</span><b>${netText(m.net)}</b></div>`
      : `<h3>Freies Training <small data-roh>${fmtTime(m.time || 0)}</small></h3>
      <div class="row"><span>Ziele umgelegt</span><b>${s.kills}</b></div>
      <div class="row"><span>Treffergenauigkeit</span><b>${acc} %</b></div>
      <div class="row"><span>Kopfschüsse</span><b>${hs} %</b></div>
      <div class="row"><span>Schaden</span><b>${s.damage}</b></div>
      <div class="row"><span>Granaten geworfen</span><b>${s.grenades}</b></div>
      <div class="row"><span>Luftschläge</span><b>${s.airstrikes}</b></div>`;
    if (el._html !== html) {
      el._html = html;
      el.innerHTML = html;
    }
    if (el.hidden) el.hidden = false;
  }

  /** Tabelle im Battle Royale (Tab): wer noch lebt, dann die anderen nach Platz */
  _royaleBoard(m, acc, hs) {
    const rows = m.boardRows();
    const alive = rows.filter((r) => !r.out).length;
    const body = rows.map((r) => `<tr class="${r.me ? 'me' : ''}${r.out ? ' dead' : ''}"><td class="n">${r.out ? r.place : ''}</td>`
      + `<td>${escapeHtml(r.me ? `${r.name} (Du)` : r.name)}</td><td class="n">${r.kills}</td></tr>`).join('');
    return `<h3>Battle Royale <small>noch ${alive} von ${rows.length}</small></h3>
      <table class="board royale-board"><tbody><tr><th class="n">Platz</th><th>Spieler</th><th class="n">Abschüsse</th></tr>${body}</tbody></table>
      <div class="row"><span>Treffergenauigkeit / Kopfschüsse</span><b>${acc} % / ${hs} %</b></div>
      <div class="row"><span>Kisten geöffnet</span><b>${m.stats.crates || 0}</b></div>`;
  }

  /** Battle Royale oben: wie viele noch übrig sind, eigene Abschüsse */
  _royaleBar(m) {
    const el = this.el;
    this._text(el.duelMe, 'Übrig');
    this._text(el.duelScore, String(m.aliveKeys().length));
    this._text(el.duelThem, `${m.stats.kills} Abschüsse`);
    this._text(el.livesMe, '');
    this._text(el.livesThem, '');
    for (const side of [el.duelMe.parentElement, el.duelThem.parentElement]) {
      if (side._team) {
        side._team = null;
        side.classList.remove('t-rot', 't-blau');
      }
    }
  }

  /** Tabelle im Team-Spiel (Tab): beide Teams mit Abschüssen, Toden und Ping */
  _board(m, acc, hs) {
    const rows = m.boardRows();
    const mine = m.myTeam;
    const table = (team) => {
      const list = rows.filter((r) => r.team === team);
      const body = list.map((r) => {
        const tags = [r.host ? 'Host' : '', r.left ? 'weg' : ''].filter(Boolean).join(', ');
        const ping = r.ping ? `${r.ping} ms` : r.bot ? 'KI' : '';
        return `<tr class="${r.me ? 'me' : ''}${r.alive ? '' : ' dead'}"><td>${escapeHtml(r.me ? `${r.name} (Du)` : r.name)}${tags ? `<small>${tags}</small>` : ''}</td>`
          + `<td class="n">${r.kills}</td><td class="n">${r.deaths}</td><td class="n">${ping}</td></tr>`;
      }).join('');
      return `<tbody class="t-${team}"><tr><th class="tname">${TEAM_NAMES[team]} <b data-roh>${m.wins[team]}</b></th><th class="n">Abschüsse</th><th class="n">Tode</th><th class="n">Ping</th></tr>${body}</tbody>`;
    };
    return `<h3>Team-Spiel <small>Runde ${m.round}</small></h3><table class="board">${table(mine)}${table(otherTeam(mine))}</table>
      <div class="row"><span>Treffergenauigkeit / Kopfschüsse</span><b>${acc} % / ${hs} %</b></div>
      <div class="row"><span>Verbindung</span><b>${netText(m.net)}</b></div>`;
  }

  // Team-Spiel: Teams oben mit Rundensiegen, darunter ein Punkt pro Spieler (voll = lebt)
  _team(m) {
    const el = this.el;
    const mine = m.myTeam;
    const their = otherTeam(mine);
    this._text(el.duelMe, TEAM_NAMES[mine]);
    this._text(el.duelThem, TEAM_NAMES[their]);
    this._text(el.duelScore, `${m.wins[mine]} : ${m.wins[their]}`);
    const pips = (team) => m.members(team).map((e) => (m.isAlive(e.key) ? '●' : '○')).join('');
    this._text(el.livesMe, pips(mine));
    this._text(el.livesThem, pips(their));
    for (const [side, team] of [[el.duelMe.parentElement, mine], [el.duelThem.parentElement, their]]) {
      if (side._team !== team) {
        side._team = team;
        side.classList.remove('t-rot', 't-blau');
        side.classList.add(`t-${team}`);
      }
    }
  }

  // Namen über den Mitspielern (auch durch Wände, damit man sie nicht verwechselt)
  _nameTags(m, camera) {
    const el = this.el;
    const w = window.innerWidth, h = window.innerHeight;
    const seen = new Set();
    if (m.teamMode && !this.spectating) {
      for (const r of this.g.others) {
        if (r.team !== m.myTeam || !r.alive || r.hidden || r.firstPerson || r.pilot || this.g.aerial) continue;
        r.headPosition(_p).y += 0.32;
        const d = camera.position.distanceTo(_p);
        _p.project(camera);
        if (_p.z > 1 || Math.abs(_p.x) > 1.05 || Math.abs(_p.y) > 1.05) continue;
        let tag = this.tags.get(r.key);
        if (!tag) {
          tag = document.createElement('div');
          tag.className = `tag t-${r.team}`;
          tag.textContent = r.name;
          el.tags.appendChild(tag);
          this.tags.set(r.key, tag);
        }
        seen.add(r.key);
        const x = Math.round((_p.x * 0.5 + 0.5) * w);
        const y = Math.round((-_p.y * 0.5 + 0.5) * h);
        this._set(tag.style, 'transform', `translate(-50%, -100%) translate(${x}px, ${y}px)`);
        this._set(tag.style, 'opacity', String(d > 40 ? 0.55 : 0.95));
        if (tag.hidden) tag.hidden = false;
      }
    }
    for (const [key, tag] of this.tags) if (!seen.has(key) && !tag.hidden) tag.hidden = true;
  }

  // Punktestand, Leben (Punkte unter den Namen) und Verbindung
  _duel(m) {
    const el = this.el;
    if (m.royale) this._royaleBar(m);
    else if (m.teamMode) this._team(m);
    else {
      this._text(el.duelMe, m.names[m.me]);
      this._text(el.duelThem, m.names[m.them]);
      this._text(el.duelScore, `${m.wins[m.me]} : ${m.wins[m.them]}`);
      this._text(el.livesMe, m.cfg.lives > 1 ? pips(m.lives[m.me], m.cfg.lives) : '');
      this._text(el.livesThem, m.cfg.lives > 1 ? pips(m.lives[m.them], m.cfg.lives) : '');
      for (const side of [el.duelMe.parentElement, el.duelThem.parentElement]) {
        if (side._team) {
          side._team = null;
          side.classList.remove('t-rot', 't-blau');
        }
      }
    }
    this._text(el.net, netText(m.net));
    el.net.classList.toggle('bad', m.net.lost || m.net.mode === 'getrennt');
    el.net.classList.toggle('server', m.net.mode === 'server');
    // eigener Spawn-Schutz mit Restzeit
    const guarded = m.phase === 'live' && m.protectT > 0 && this.g.player.alive;
    if (el.protect.hidden !== !guarded) el.protect.hidden = !guarded;
    if (guarded) this._text(el.protect, `Spawn-Schutz: ${m.protectT.toFixed(1).replace('.', ',')} s`);
  }

  _show(el, on) {
    if (el.hidden !== !on) el.hidden = !on;
  }

  // Bombenmodus: Fortschritt beim Legen/Entschärfen, Hinweis "E halten", Wegmarke, Bomben-Symbol
  _bomb(m, camera) {
    const el = this.el;
    const g = this.g;
    const on = !!m.bombMode;
    const busy = on && m.busy;
    // Heilitems und Schutzplatten (Battle Royale, weapons.js): derselbe Balken, grün beim Heilen, grau bei Platten
    const use = !busy && g.player.alive && !g.piloting ? g.weapons.using : null;
    // ein alter Hinweis („schon voll“) soll nach dem Heilen nicht noch einmal aufblitzen
    if (use) this.noteUntil = 0;
    this._show(el.usebar, busy || !!use);
    if (busy) {
      const planting = m.plantT > 0;
      this._text(el.usebarLabel, planting ? 'Bombe wird gelegt …' : 'Bombe wird entschärft …');
      const k = planting ? m.plantT / BOMB.plantTime : m.defuseT / BOMB.defuseTime;
      this._set(el.usebarFill.style, 'width', `${Math.min(100, k * 100).toFixed(1)}%`);
      el.usebar.classList.toggle('defuse', !planting);
      el.usebar.classList.remove('heal', 'plate');
    } else if (use) {
      this._text(el.usebarLabel, use.def.doing);
      this._set(el.usebarFill.style, 'width', `${Math.min(100, (use.t / use.def.time) * 100).toFixed(1)}%`);
      el.usebar.classList.remove('defuse');
      el.usebar.classList.toggle('heal', use.def.use === 'heal');
      el.usebar.classList.toggle('plate', use.def.use !== 'heal');
    }
    const action = on && !busy ? m.useAction : null;
    const note = !action && !busy && !use && this.noteUntil > performance.now() ? this.noteText : null;
    this._show(el.useprompt, !!action || !!note);
    if (action || note) {
      const what = action === 'plant' ? 'Bombe legen' : 'Bombe entschärfen';
      const html = note ? escapeHtml(note) : g.input.touch ? `Knopf halten: ${what}` : `<kbd>${escapeHtml(g.input.label('use'))}</kbd> halten: ${what}`;
      if (el.useprompt._html !== html) {
        el.useprompt._html = html;
        el.useprompt.innerHTML = html;
        el.useprompt.classList.toggle('note', !!note);
      }
    }
    const p = g.player;
    this._show(el.bombBadge, on && m.attacking && !m.bomb && p.alive && (m.phase === 'freeze' || m.phase === 'live'));

    // Wegmarke: zur gelegten Bombe, sonst zum Bombenplatz dieser Runde
    let target = null;
    let label = '';
    if (on && (m.phase === 'freeze' || m.phase === 'live')) {
      if (m.bomb && !m.bomb.done) {
        target = m.bomb.pos;
        label = 'Bombe';
      } else if (!m.bomb) {
        target = m.site;
        label = m.attacking ? 'Bombenplatz' : 'Dein Platz';
      }
    }
    // Battle Royale: außerhalb des sicheren Kreises zeigt sie zu ihm
    if (!target && m.royale) {
      const wp = m.waypoint;
      if (wp) {
        target = wp.pos;
        label = wp.label;
      }
    }
    let visible = false;
    if (target) {
      const d = Math.hypot(target.x - p.feet.x, target.z - p.feet.z);
      _p.copy(target).y += 1.3;
      _p.project(camera);
      if (d > 3.5 && _p.z < 1 && Math.abs(_p.x) < 1.1 && Math.abs(_p.y) < 1.1) {
        visible = true;
        const w = window.innerWidth, h = window.innerHeight;
        const x = Math.min(w - 40, Math.max(40, (_p.x * 0.5 + 0.5) * w));
        const y = Math.min(h - 60, Math.max(60, (-_p.y * 0.5 + 0.5) * h));
        this._set(el.waypoint.style, 'transform', `translate(${Math.round(x)}px, ${Math.round(y)}px)`);
        this._text(el.waypointText, `${label}, ${Math.round(d)} m`);
        el.waypoint.classList.toggle('armed', !!m.bomb);
      }
    }
    this._show(el.waypoint, visible);
  }

  // Abschussserien: Strich unter jeder Serie, die man gerade sammelt (in einer Partie die aus der Ausrüstung, im
  // Training alle), füllt sich mit den Abschüssen und leuchtet, wenn sie bereit ist. Dazu der Hinweis beim
  // Zielen für den Luftschlag
  _special(m) {
    const el = this.el;
    let any = false;
    const ids = m.streakIds();
    for (const e of this.streakEls) {
      const id = e.dataset.id;
      const ready = m.earned[id] > 0;
      this._show(e, ids.includes(id));
      any ||= ready;
      const k = ready ? 1 : ids.includes(id) ? Math.min(1, m.streak / m.needFor(id)) : 0;
      this._setVar(e, '--p', `${Math.round(k * 100)}%`);
      if (e._ready !== ready) {
        e._ready = ready;
        e.classList.toggle('ready', ready);
      }
    }
    if (el.special._any !== any) {
      el.special._any = any;
      el.special.classList.toggle('ready', any);
    }
    const targeting = this.g.airstrikes.targeting;
    // dieselbe Zeile erklärt auch die große Karte im Battle Royale
    const map = !targeting && !!this.g.mapView;
    this._show(el.specialHint, targeting || map);
    const touch = this.g.input.touch;
    const kind = `${touch}${map}`;
    if ((targeting || map) && el.specialHint._touch !== kind) {
      el.specialHint._touch = kind;
      el.specialHint.innerHTML = map ? (touch ? angaben('Karte: Ziel antippen · daneben tippen schließt')
        : hinweise(`<kbd>Linksklick</kbd> Ziel setzen · <kbd>Rechtsklick</kbd> Ziel löschen · <kbd>${escapeHtml(this.g.input.label('map'))}</kbd> schließen`)) : touch
        ? angaben('Luftschlag: Ziel auf der Karte antippen · roter Knopf bestätigt · Flugzeug bricht ab')
        : hinweise(`Luftschlag: Ziel mit der Maus auf der Karte wählen · <kbd>Linksklick</kbd> bestätigen · <kbd>Rechtsklick</kbd> oder <kbd>${escapeHtml(this.g.input.label('special'))}</kbd> abbrechen`);
    }
  }

  update(dt, camera, fps) {
    const g = this.g;
    const m = g.match;
    const p = g.player;
    const ws = g.weapons;
    const el = this.el;

    this._text(el.round, m.roundLabel);
    this._tasks(dt);
    if (m.duel) this._duel(m);
    this._nameTags(m, camera);
    this._pings(dt, camera);
    this._spots(dt, camera);
    this._soundMarks(dt, camera);
    this._planes(camera);
    this._lock(camera);
    this.radar.update(dt);
    this._bomb(m, camera);
    this._special(m);
    let phase = '', time = m.timer;
    // liegt die Bombe, zeigt die Uhr ihre Restzeit
    const ticking = m.phase === 'live' && m.bomb && !m.bomb.done;
    // Battle Royale: was die Zone tut und wie lange noch (in der letzten Zone keine Uhr)
    const royale = m.royale && (m.phase === 'freeze' || m.phase === 'live');
    if (royale) {
      phase = m.zoneText;
      time = m.phase === 'live' && m.zone.state === 'done' ? NaN : m.zoneTime;
    } else if (m.phase === 'freeze') phase = 'Kaufzeit';
    else if (ticking) {
      phase = 'Bombe tickt';
      time = m.bomb.t;
    } else if (m.phase === 'live') phase = m.free ? 'Keine Zeitgrenze' : m.bombMode ? (m.attacking ? 'Angriff' : 'Verteidigung') : 'Runde läuft';
    else if (m.phase === 'end') phase = 'Rundenende';
    this._text(el.phase, phase);
    this._text(el.timer, Number.isFinite(time) ? fmtTime(time) : royale ? '' : '∞');
    // außerhalb der Zone: Warnung und bläulicher Rand
    const out = !!m.royale && m.zoneOut;
    this._show(el.zoneWarn, out);
    if (document.body.classList.contains('zone-out') !== out) document.body.classList.toggle('zone-out', out);
    el.timer.classList.toggle('low', ticking || (m.phase === 'live' && time <= 10));
    this._text(el.targets, m.free ? `Umgelegt: ${m.stats.kills}` : m.phase === 'live' || m.phase === 'end'
      ? `Ziele: ${g.targets.total - g.targets.remaining} / ${g.targets.total}` : '');
    this._text(el.health, String(Math.ceil(p.health)));
    el.health.parentElement.classList.toggle('hurt', p.health <= 25);
    this._text(el.armor, String(Math.ceil(p.armor)));
    if (el.armor._leer !== p.armor <= 0) {
      el.armor._leer = p.armor <= 0;
      el.armor.parentElement.classList.toggle('leer', el.armor._leer);
    }
    if (el.helmet.hidden !== !p.helmet) el.helmet.hidden = !p.helmet;
    // eigene Leben in dieser Runde (nur bei mehreren Leben): volle Punkte = übrig
    const lives = m.duel && m.cfg?.lives > 1 && !m.spectator;
    this._show(el.livesBox, lives);
    if (lives) this._text(el.lives, pips(m.lives[m.me] ?? 0, m.cfg.lives));
    el.ammo.classList.toggle('reloading', ws.reloading);

    const canBuy = m.canBuy;
    const hideHint = !canBuy || g.buyMenu.open;
    if (el.buyhint.hidden !== hideHint) el.buyhint.hidden = hideHint;
    this._show(el.readyHint, !!m.canReady && !g.buyMenu.open);
    if (canBuy) this._text(el.buyhintTime, Number.isFinite(m.buyTimeLeft) ? `noch ${Math.ceil(m.buyTimeLeft)} s` : 'jederzeit, alles gratis');

    // Fadenkreuz spreizt sich mit der echten Streuung
    const def = ws.active?.def;
    // Kill-Cam und Gegner-Sicht: sein Zielfernrohr, sonst ein ruhiges Fadenkreuz
    const kc = g.killcam;
    const spec = this.spectating;
    const scoped = spec ? kc.scoped : ws.scoped;
    // Granate: nur ein Punkt in der Mitte, damit man sieht, wohin man wirft
    const grenade = !spec && def?.anim === 'grenade';
    if (el.cross._dotOnly !== grenade) {
      el.cross._dotOnly = grenade;
      el.cross.classList.toggle('dot-only', grenade);
    }
    const showCross = spec ? kc.firstPerson && !scoped && kc.ads < 0.5 : !!def && !scoped && (grenade || ws.ads < 0.5);
    this._set(el.cross.style, 'display', showCross ? '' : 'none');
    if (showCross && (grenade || spec)) {
      if (spec) this._setVar(el.cross, '--gap', '6px');
      this._set(el.cross.style, 'opacity', '1');
    } else if (showCross) {
      const px = Math.tan(ws.spread / 1000) * (window.innerHeight / 2) / Math.tan((camera.fov * Math.PI) / 360);
      this._setVar(el.cross, '--gap', `${Math.round(4 + Math.min(px, 90))}px`);
      this._set(el.cross.style, 'opacity', String(1 - ws.ads * 2));
    }
    // Raketenwerfer: eigene Optik statt des Zielfernrohrs
    const opticDef = !scoped ? null : spec ? kc.optic : def?.optic ? def : null;
    el.scope.classList.toggle('on', scoped && !opticDef);
    this._optic(opticDef);

    if (this.noteT > 0) {
      this.noteT -= dt;
      if (this.noteT <= 0) el.killNote.classList.toggle('show', false);
    }
    this.crackT = Math.max(0, this.crackT - dt);
    this._set(el.crack.style, 'opacity', this.crackT > 0 ? Math.min(1, this.crackT * 3).toFixed(2) : '0');
    this.hitT -= dt;
    this._set(el.hit.style, 'opacity', this.hitT > 0 ? String(Math.min(1, this.hitT * 6)) : '0');

    for (let i = this.numbers.length - 1; i >= 0; i--) {
      const n = this.numbers[i];
      n.t += dt;
      _p.copy(n.pos).project(camera);
      if (n.t > 0.9 || _p.z > 1) {
        n.el.remove();
        this.numbers.splice(i, 1);
        continue;
      }
      const x = (_p.x * 0.5 + 0.5) * window.innerWidth + n.dx * n.t;
      const y = (-_p.y * 0.5 + 0.5) * window.innerHeight - 50 * n.t;
      n.el.style.left = `${x}px`;
      n.el.style.top = `${y}px`;
      n.el.style.opacity = String(1 - Math.max(0, (n.t - 0.5) / 0.4));
    }
    for (let i = this.kills.length - 1; i >= 0; i--) {
      const k = this.kills[i];
      k.t -= dt;
      k.el.style.opacity = String(Math.min(1, k.t));
      if (k.t <= 0) {
        k.el.remove();
        this.kills.splice(i, 1);
      }
    }
    for (let i = this.chats.length - 1; i >= 0; i--) {
      const c = this.chats[i];
      c.t -= dt;
      c.el.style.opacity = String(Math.min(1, c.t));
      if (c.t <= 0) {
        c.el.remove();
        this.chats.splice(i, 1);
      }
    }
    if (this.chatOpen) {
      this.chatT -= dt;
      if (this.chatT <= 0) this.toggleChat(false);
    }

    // nur schreiben, was sich ändert: classList.remove und hidden = true schreiben das Attribut
    // auch, wenn es schon so ist, und der Browser prüft dann in jedem Bild die Darstellung neu
    // (toggle mit false tut nichts, wenn die Klasse schon fehlt)
    this.centerT -= dt;
    if (this.centerT <= 0) el.center.classList.toggle('show', false);
    if (m.phase !== 'end') {
      this.roundEndT = 0;
      if (!el.roundEnd.hidden) el.roundEnd.hidden = true;
    } else if (this.roundEndT > 0) {
      this.roundEndT -= dt;
      if (this.roundEndT <= 0) el.roundEnd.hidden = false;
    }
    if (this.scanT > 0) this.scanT -= dt;
    this._show(el.scanned, this.scanT > 0);
    if (this.locateT > 0) this.locateT -= dt;
    this._show(el.located, this.locateT > 0 && this.scanT <= 0);
    // Atombombe fällt: wer noch am Boden ist, sieht die Sekunden bis zum Einschlag
    const left = g.nuke.left;
    this._show(el.nukeWarn, left > 0 && !(g.aerial && !g.heli.flying));
    if (left > 0) this._text(el.nukeWarn.lastElementChild, String(Math.ceil(left)));
    if (this.streaksOpen) this._streakMenu();
    this.moneyT -= dt;
    if (this.moneyT <= 0) el.moneyDelta.classList.toggle('show', false);

    // Blendung: die erste Hälfte voll weiß, dann weich ausblenden
    if (this.flashT > 0) {
      this.flashT -= dt;
      const k = Math.min(1, Math.max(0, this.flashT / this.flashDur) * 2);
      this._set(el.flash.style, 'opacity', (this.flashAmt * k * k * (3 - 2 * k)).toFixed(3));
    } else {
      this._set(el.flash.style, 'opacity', '0');
    }
    this.hurtT = Math.max(0, this.hurtT - dt * 0.8);
    this._set(el.vignette.style, 'opacity', String(Math.max(this.hurtT, p.health < 30 && p.alive ? 0.35 : 0)));

    // Schadensrichtung relativ zur Blickrichtung (0 = vorne, im Uhrzeigersinn)
    if (this.dirT > 0) {
      this.dirT -= dt;
      const dx = this.dirFrom.x - p.feet.x;
      const dz = this.dirFrom.z - p.feet.z;
      const angle = Math.atan2(-dx, -dz) - p.yaw;
      this._set(el.dmgdir.style, 'transform', `translate(-50%, -50%) rotate(${(-angle * 180) / Math.PI}deg)`);
      this._set(el.dmgdir.style, 'opacity', String(Math.min(1, this.dirT * 1.5)));
    } else {
      this._set(el.dmgdir.style, 'opacity', '0');
    }

    if (el.fps.hidden !== !g.settings.showFps) el.fps.hidden = !g.settings.showFps;
    if (g.settings.showFps) {
      this.fpsFrames++;
      this.fpsTime += dt;
      if (this.fpsTime >= 0.5) {
        this._text(el.fps, `${Math.round(this.fpsFrames / this.fpsTime)} FPS`);
        this.fpsFrames = 0;
        this.fpsTime = 0;
      }
    }
  }
}
