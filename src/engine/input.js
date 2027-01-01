import { sprache } from '../i18n.js';

// Tastatur, Maus und Pointer Lock, auf dem Handy dazu die Touch-Steuerung (touch.js).
// Aktionen statt Tastencodes: jede Aktion hat bis zu zwei Tasten, die man in der Steuerung
// selbst belegen kann (auch die Maustasten 3 bis 5). Schießen, Zielen, Mausrad und Esc sind fest.
export const ACTIONS = [
  { id: 'forward', label: 'Vorwärts', keys: ['KeyW'] },
  { id: 'back', label: 'Rückwärts', keys: ['KeyS'] },
  { id: 'left', label: 'Links', keys: ['KeyA'] },
  { id: 'right', label: 'Rechts', keys: ['KeyD'] },
  { id: 'jump', label: 'Springen', keys: ['Space'] },
  { id: 'crouch', label: 'Ducken (genauer, leiser) · im Bomber halten: umsehen', keys: ['ControlLeft', 'KeyC'] },
  { id: 'sprint', label: 'Sprinten (nur vorwärts, dabei ducken = rutschen)', keys: ['ShiftLeft'] },
  { id: 'walk', label: 'Schleichen (lautlos, genauer)', keys: ['AltLeft'] },
  { id: 'reload', label: 'Nachladen · im Hubschrauber: Raketen', keys: ['KeyR'] },
  { id: 'slot1', label: 'Hauptwaffe', keys: ['Digit1'] },
  { id: 'slot2', label: 'Pistole', keys: ['Digit2'] },
  { id: 'slot3', label: 'Messer', keys: ['Digit3'] },
  { id: 'slot4', label: 'Extra 1 (Granate)', keys: ['Digit4'] },
  { id: 'slot5', label: 'Extra 2 (Granate)', keys: ['Digit5'] },
  { id: 'slot6', label: 'Raketenwerfer · 6. Schnellnachricht (bei offener Liste)', keys: ['Digit6'] },
  { id: 'lastWeapon', label: 'Letzte Waffe', keys: ['KeyQ'] },
  { id: 'buy', label: 'Kaufmenü (im Spawn, in der Kaufzeit)', keys: ['KeyB'] },
  { id: 'ready', label: 'Bereit: Runde sofort starten (gegen KI)', keys: ['Enter'] },
  { id: 'use', label: 'Bombe legen / entschärfen (halten)', keys: ['KeyE'] },
  { id: 'special', label: 'Abschussserie (Drohne, Luftschlag, Atombombe)', keys: ['KeyX'] },
  { id: 'inspect', label: 'Waffe begutachten · im Hubschrauber: Flares', keys: ['KeyF'] },
  { id: 'scores', label: 'Statistik (halten)', keys: ['Tab'] },
  { id: 'chat', label: 'Schnellnachrichten öffnen (1 gegen 1)', keys: ['KeyT'] },
  { id: 'map', label: 'Große Karte mit Zielwahl (Battle Royale)', keys: ['KeyM'] },
  { id: 'ping', label: 'Markieren (fürs Team, im Battle Royale eigenes Ziel)', keys: ['Mouse3', 'KeyV'] },
];

// Tasten, mit denen der Browser zusammen mit Strg zoomt (deutsche Tastatur: + ist BracketRight, - ist Slash)
const ZOOM_KEYS = new Set(['Equal', 'Minus', 'BracketRight', 'Slash', 'Digit0', 'NumpadAdd', 'NumpadSubtract', 'Numpad0']);

// Felder, in die man tippt (Notizblock, Name, Lobby-Code, Konto): dort gehören die Tasten dem Text
const TEXT_FIELD = 'textarea, input:not([type]), input[type=text], input[type=password]';

// Maustasten, die man belegen kann (0 = links und 2 = rechts sind Schießen und Zielen)
const MOUSE_CODES = { 1: 'Mouse3', 3: 'Mouse4', 4: 'Mouse5' };

// Beschriftung für die deutsche Tastatur (KeyboardEvent.code folgt der US-Belegung)
const KEY_NAMES = {
  Backquote: '^', Minus: 'ß', Equal: '´', BracketLeft: 'Ü', BracketRight: '+', Semicolon: 'Ö',
  Quote: 'Ä', Backslash: '#', IntlBackslash: '<', Comma: ',', Period: '.', Slash: '-', KeyZ: 'Y', KeyY: 'Z',
  Space: 'Leertaste', Enter: 'Enter', Backspace: 'Rücktaste', CapsLock: 'Feststell', Tab: 'Tab',
  ShiftLeft: 'Shift', ShiftRight: 'Shift rechts', ControlLeft: 'Strg', ControlRight: 'Strg rechts',
  AltLeft: 'Alt', AltRight: 'Alt Gr', Insert: 'Einfg', Delete: 'Entf', Home: 'Pos1', End: 'Ende',
  PageUp: 'Bild auf', PageDown: 'Bild ab', ArrowUp: 'Pfeil hoch', ArrowDown: 'Pfeil runter',
  ArrowLeft: 'Pfeil links', ArrowRight: 'Pfeil rechts', Pause: 'Pause', ScrollLock: 'Rollen',
  Mouse3: 'Maus 3', Mouse4: 'Maus 4', Mouse5: 'Maus 5',
};
// auf Englisch: Namen der Sondertasten und die US-Tastatur (Firefox kennt die echte Belegung nicht)
const KEY_NAMES_EN = {
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';',
  Quote: "'", Backslash: '\\', IntlBackslash: '\\', Comma: ',', Period: '.', Slash: '/',
  Space: 'Space', Enter: 'Enter', Backspace: 'Backspace', CapsLock: 'Caps Lock', Tab: 'Tab',
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl',
  AltLeft: 'Alt', AltRight: 'Alt Gr', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End',
  PageUp: 'Page Up', PageDown: 'Page Down', ArrowUp: 'Up', ArrowDown: 'Down',
  ArrowLeft: 'Left', ArrowRight: 'Right', Pause: 'Pause', ScrollLock: 'Scroll Lock',
  Mouse3: 'Mouse 3', Mouse4: 'Mouse 4', Mouse5: 'Mouse 5',
};

// echte Beschriftung der Tastatur, falls der Browser sie kennt (Chrome, Edge)
let layoutMap = null;
navigator.keyboard?.getLayoutMap?.().then((m) => { layoutMap = m; }).catch(() => {});

export function keyLabel(code) {
  if (!code) return '–';
  const ch = layoutMap?.get(code);
  // groß schreiben, nur das ß nicht (daraus würde sonst "SS")
  if (ch && ch.trim() && !code.startsWith('Numpad')) return ch === 'ß' ? ch : ch.toUpperCase();
  const names = sprache() === 'de' ? KEY_NAMES : KEY_NAMES_EN;
  if (names[code]) return names[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.pressed = new Set();
    this.mouseX = 0;
    this.mouseY = 0;
    this.fire = false;
    this.alt = false;
    this.firePressed = false;
    this.altPressed = false;
    this.fireReleased = false;
    this.altReleased = false;
    this.wheel = 0;
    this.locked = false;
    // seit wann gefangen (ms), und ob sie gerade neu gefangen wird (recatch)
    this.lockAt = 0;
    this.catching = false;
    // versteckten Zeiger in der Mitte halten (Einstellung, siehe _request)
    this.centerPointer = false;
    // gerade erst gefangen: die erste Bewegung zählt dann nicht (_warped)
    this.fresh = false;
    this.onLockChange = null;
    this.onEscape = null;
    this.enabled = false;
    // Touch-Steuerung: kein Pointer Lock, Stick als Achsen (-1 bis 1), Blick in Grad
    this.touch = false;
    this.moveX = 0;
    this.moveY = 0;
    this.lookX = 0;
    this.lookY = 0;
    // Notizblock-Taste und das Abfangen der nächsten Taste beim Umbelegen
    this.bossKey = null;
    this.onBossKey = null;
    this.capture = null;
    // Belegung: Aktion -> Tasten und umgekehrt
    this.setKeys(null);

    document.addEventListener('keydown', (e) => this._key(e, true));
    document.addEventListener('keyup', (e) => this._key(e, false));
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // Ausreißer mancher Browser bei Pointer Lock verwerfen
      if (Math.abs(e.movementX) > 1500 || Math.abs(e.movementY) > 1500) return;
      if (this.centerPointer && this._warped(e)) return;
      this.mouseX += e.movementX;
      this.mouseY += e.movementY;
    });
    document.addEventListener('mousedown', (e) => {
      const code = MOUSE_CODES[e.button];
      // Umbelegen: Maustaste 3 bis 5 als neue Taste übernehmen
      if (code && this.capture) {
        e.preventDefault();
        const cb = this.capture;
        this.capture = null;
        cb(code);
        return;
      }
      if (!this.locked) return;
      if (e.button === 0) { this.fire = true; this.firePressed = true; }
      if (e.button === 2) { this.alt = true; this.altPressed = true; }
      if (code) {
        e.preventDefault();
        this._press(code, true);
      }
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) { if (this.fire) this.fireReleased = true; this.fire = false; }
      if (e.button === 2) { if (this.alt) this.altReleased = true; this.alt = false; }
      const code = MOUSE_CODES[e.button];
      if (code) {
        // Seitentasten würden sonst im Browser zurück- oder vorblättern
        if (this.enabled) e.preventDefault();
        this._press(code, false);
      }
    });
    document.addEventListener('wheel', (e) => {
      // Strg ist Ducken: Strg + Mausrad (Waffe wechseln) würde sonst im Browser die ganze Seite zoomen
      if (e.ctrlKey && this.locked) e.preventDefault();
      if (this.locked) this.wheel += Math.sign(e.deltaY);
    }, { passive: false });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      // kurz losgelassen, um neu zu fangen (recatch): für das Spiel bleibt die Maus gefangen
      if (this.catching) {
        if (locked) this._caught();
        else this._request().then(() => this._catchFailed());
        return;
      }
      this.locked = locked;
      this.fresh = true;
      document.documentElement.classList.toggle('maus-weg', locked);
      this.lockAt = performance.now();
      if (!locked) this.releaseAll();
      this.onLockChange?.(locked);
    });
    window.addEventListener('blur', () => this.releaseAll());
    // Kleine Fenster, die immer obenauf liegen (Sprech-App, Overlays), nehmen dem Browser den versteckten Zeiger weg,
    // sobald er darüber gerät: Windows zeigt ihn dann wieder an, und Klicks landen dort. Pointer Lock meldet das nicht.
    // Kommt der Zeiger zurück oder das Fenster wieder nach vorn, wird die Maus neu gefangen (Finn, 26.12.2026)
    window.addEventListener('focus', () => this.recatch());
    // (bleibt der Zeiger in der Mitte, ist das nicht nötig und würde nur die Sicht verrücken)
    const back = () => this.centerPointer || this.recatch();
    document.documentElement.addEventListener('mouseenter', back);
    document.documentElement.addEventListener('mouseleave', back);
  }

  _key(e, isDown) {
    if (isDown && this.capture) {
      e.preventDefault();
      const cb = this.capture;
      this.capture = null;
      cb(e.code);
      return;
    }
    // in Eingabefeldern unter data-tippen (Name und Passwort im Konto) ist die Notizblock-Taste ein Zeichen
    if (isDown && e.code === this.bossKey && !e.target?.matches?.('[data-tippen] input, [data-tippen] textarea')) {
      e.preventDefault();
      if (!e.repeat) this.onBossKey?.();
      return;
    }
    if (e.code === 'Escape' && isDown) {
      // gehalten zählt nur einmal (sonst ginge es gleich durch mehrere Menüs zurück)
      if (!e.repeat) this.onEscape?.();
      return;
    }
    // beim Tippen (Notizblock mitten in der Partie) die belegten Tasten weder schlucken noch als Aktion
    // werten: sonst fehlen Leertaste, W, A, S, D … im Text, und ein getipptes B öffnet danach das Kaufmenü
    if (e.target?.matches?.(TEXT_FIELD)) {
      if (!isDown) this._press(e.code, false);
      return;
    }
    if (this.bindings[e.code] && this.enabled) e.preventDefault();
    // beim Ducken (Strg) aus Versehen Plus, Minus oder 0 gedrückt: nicht die Seite zoomen
    else if (isDown && e.ctrlKey && this.locked && ZOOM_KEYS.has(e.code)) e.preventDefault();
    this._press(e.code, isDown);
  }

  _press(code, isDown) {
    const action = this.bindings[code];
    if (!action) return;
    if (isDown) {
      if (!this.down.has(action)) this.pressed.add(action);
      this.down.add(action);
    } else {
      this.down.delete(action);
    }
  }

  /** Belegung setzen (Aktion -> bis zu zwei Tasten); fehlende Aktionen bekommen ihre Standardtasten */
  setKeys(keys) {
    this.keys = {};
    // neue Aktion (gespeicherte Belegung kennt sie noch nicht): ihre Standardtasten nur, wenn sie frei sind
    const used = new Set();
    for (const a of ACTIONS) if (Array.isArray(keys?.[a.id])) for (const c of keys[a.id]) used.add(c);
    for (const a of ACTIONS) {
      const k = keys?.[a.id];
      this.keys[a.id] = Array.isArray(k) ? k.filter((c) => typeof c === 'string').slice(0, 2) : a.keys.filter((c) => !used.has(c));
    }
    this.bindings = {};
    for (const [action, codes] of Object.entries(this.keys)) for (const c of codes) this.bindings[c] = action;
    this.down.clear();
  }

  /** Beschriftung der (ersten) Taste einer Aktion, z. B. für Hinweise im Spiel; prefer: diese Taste nennen, wenn sie dazugehört */
  label(action, prefer) {
    const keys = this.keys[action] || [];
    return keyLabel(prefer && keys.includes(prefer) ? prefer : keys[0]);
  }

  /** Taste gehört schon zum Spiel (Aktion oder Esc) */
  isReserved(code) {
    return code === 'Escape' || !!this.bindings[code];
  }

  releaseAll() {
    this.down.clear();
    this.pressed.clear();
    this.fire = this.alt = false;
    this.firePressed = this.altPressed = this.fireReleased = this.altReleased = false;
    this.moveX = this.moveY = 0;
    this.lookX = this.lookY = 0;
    this.onRelease?.();
  }

  /** Aktion von außen setzen (Touch-Knöpfe): halten bzw. loslassen wie eine Taste */
  setAction(action, on) {
    if (on) {
      if (!this.down.has(action)) this.pressed.add(action);
      this.down.add(action);
    } else {
      this.down.delete(action);
    }
  }

  /** Schießen bzw. rechte Maustaste von außen (Touch-Knöpfe) */
  setFire(on) {
    if (on && !this.fire) this.firePressed = true;
    if (!on && this.fire) this.fireReleased = true;
    this.fire = on;
  }

  setAlt(on) {
    if (on && !this.alt) this.altPressed = true;
    if (!on && this.alt) this.altReleased = true;
    this.alt = on;
  }

  /** Blickänderung vom Touchscreen in Grad seit dem letzten Bild */
  takeLook() {
    const d = { x: this.lookX, y: this.lookY };
    this.lookX = this.lookY = 0;
    return d;
  }

  isDown(action) {
    return this.down.has(action);
  }

  /** true genau einmal pro Tastendruck */
  consume(action) {
    if (this.pressed.has(action)) {
      this.pressed.delete(action);
      return true;
    }
    return false;
  }

  takeMouse() {
    const d = { x: this.mouseX, y: this.mouseY };
    this.mouseX = this.mouseY = 0;
    return d;
  }

  takeWheel() {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  /** Einmal-Ereignisse nach jedem Simulationsschritt verwerfen, die niemand abgeholt hat */
  endTick() {
    this.pressed.clear();
    this.firePressed = this.altPressed = this.fireReleased = this.altReleased = false;
  }

  async lock() {
    // auf dem Touchscreen gibt es keinen Mauszeiger zum Fangen
    if (this.locked || this.touch) return;
    await this._request();
  }

  /**
   * Ohne Beschleunigung (unadjustedMovement) zählt jede Mausbewegung gleich, aber Chrome lässt den versteckten Zeiger
   * unter Windows dabei frei weiterwandern, bis er zum Beispiel auf dem Fenster einer Sprech-App liegt und wieder
   * auftaucht. Mit „Zeiger in der Mitte halten“ holt Chrome ihn selbst zurück, bevor er den Rand erreicht.
   */
  async _request() {
    try {
      await this.canvas.requestPointerLock({ unadjustedMovement: !this.centerPointer });
    } catch {
      try {
        await this.canvas.requestPointerLock();
      } catch {
        // wird beim nächsten Klick erneut versucht
      }
    }
  }

  /**
   * Zeiger in der Mitte halten: Chrome rechnet die Bewegung dann aus zwei Zeigerpositionen aus. Setzt es den Zeiger vom
   * Rand in die Mitte zurück, kommt dieser Weg manchmal als Mausbewegung an, hin und gleich wieder her (Finn, 01.01.2027:
   * „springt die ganze Zeit hin und her“). Er ist immer mindestens 35 % des Fensters lang, so weit kommt keine Hand in
   * einem Bild. Auch die erste Bewegung nach dem Fangen zählt nicht, da steht der Zeiger noch woanders.
   */
  _warped(e) {
    const first = this.fresh;
    this.fresh = false;
    return first || Math.abs(e.movementX) > Math.min(innerWidth, outerWidth || innerWidth) * 0.25
      || Math.abs(e.movementY) > Math.min(innerHeight, outerHeight || innerHeight) * 0.25;
  }

  /** Maus loslassen und sofort wieder fangen: Der versteckte Zeiger springt dabei in die Mitte zurück. Ohne Pause */
  recatch() {
    if (!this.locked || this.touch || this.catching || performance.now() - this.lockAt < 1500) return;
    this.catching = true;
    document.exitPointerLock();
  }

  _caught() {
    this.catching = false;
    this.fresh = true;
    this.lockAt = performance.now();
  }

  // hat nicht geklappt: wie sonst auch, das Spiel macht Pause
  _catchFailed() {
    if (!this.catching || document.pointerLockElement === this.canvas) return;
    this.catching = false;
    this.locked = false;
    document.documentElement.classList.remove('maus-weg');
    this.releaseAll();
    this.onLockChange?.(false);
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
}
