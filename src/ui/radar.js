import * as THREE from 'three';
import { BOMB, GRENADES, SPECIAL } from '../config.js';
import { BUY_ZONES, MAP } from '../world/map.js';
import { otherTeam } from '../game/sides.js';
import { t } from '../i18n.js';

// Radar oben links wie in CS: die Karte von oben (Boden hell, Wände dunkel, Kisten und halbhohe
// Mauern dazwischen), darauf man selbst als Pfeil in Blickrichtung, die Mitspieler als Punkte und
// Gegner nur, solange jemand aus dem eigenen Team sie sieht (Rauch versteckt sie). Danach verblasst
// der Punkt an der Stelle, an der der Gegner zuletzt zu sehen war. Dazu die Startbereiche in den
// Teamfarben, im Bombenmodus der Bombenplatz der Runde und die gelegte Bombe, im Training die Ziele.
// Beim Zielen für den Luftschlag wird die Karte groß: darauf schiebt man das Zielkreuz (Maus) oder
// tippt das Ziel an (Handy). Laufende Luftschläge stehen als roter Kreis darauf.

// Größe in CSS-Pixeln (Seitenverhältnis wie die Karten, 3 : 2; auf großen Bildschirmen mal --g aus hud.css)
// und Rand um die Karte in Metern;
// beim Luftschlag bis zu BIG-mal so groß (höchstens ein Teil des Fensters)
const W = 216;
const H = 150;
const BIG = 2.8;
const PAD = 1.5;
const FLOOR = 'rgba(190, 185, 172, 0.78)';
const LOW = 'rgba(96, 98, 104, 0.92)';
const STAIR = 'rgba(152, 148, 138, 0.92)';
const WALL = 'rgba(24, 26, 31, 0.96)';
// Insel von oben: Wiese und Erde (mal der Tönung aus MAP.groundColor)
const MEADOW = [118, 140, 96];
const EARTH = [186, 158, 122];
const SEA = 'rgba(58, 96, 128, 0.82)';
const BUSH = 'rgba(92, 128, 70, 0.75)';
const TREE = 'rgba(48, 82, 40, 0.9)';
const TEAM_COLOR = { rot: '#ff6d57', blau: '#6fa8ff', host: '#ff6d57', guest: '#6fa8ff' };
const ZONE_COLOR = { rot: 'rgba(255, 109, 87, 0.2)', blau: 'rgba(111, 168, 255, 0.2)' };
const ZONE_COLOR_DUEL = { host: ZONE_COLOR.rot, guest: ZONE_COLOR.blau };
const ME = '#ffd24a';
// Blickfeld beim Entdecken (halber Winkel) und größte Entfernung
const SPOT_FOV = (80 * Math.PI) / 180;
const SPOT_RANGE = 90;
// so lange bleibt ein Gegner nach dem letzten Sehen noch als verblassender Punkt stehen (Sekunden)
const FADE = 2.5;

const _eye = new THREE.Vector3();
const _head = new THREE.Vector3();
const _chest = new THREE.Vector3();

/** kleinster Abstand von p zur Strecke a-b */
function segDist(a, b, p) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2));
  return Math.hypot(a.x + abx * t - p.x, a.y + aby * t - p.y, a.z + abz * t - p.z);
}

export class Radar {
  constructor(game) {
    this.g = game;
    this.el = document.getElementById('radar');
    this.ctx = this.el.getContext('2d');
    // Karte als Hintergrund, einmal pro Karte gezeichnet
    this.bg = document.createElement('canvas');
    this.mapId = null;
    this.dpr = 0;
    // Gegner -> { t, x, z }: wann und wo zuletzt gesehen
    this.seen = new Map();
    this.spotT = 0;
    this.time = 0;
    // aktuelle Größe (CSS-Pixel) und Maßstab der Zeichen darauf
    this.w = W;
    this.h = H;
    this.u = 1;
    this.big = false;
    // Größe der Anzeige (--g in hud.css) und das Fenster, zu dem sie gehört
    this.g1 = 1;
    this.g1Key = 0;
    // so oft wird es gezeichnet (Sekunden); groß beim Zielen in jedem Bild
    this.every = 1 / 30;
    this.drawT = 0;
  }

  /** neue Partie: nichts mehr als gesehen merken */
  reset() {
    this.seen.clear();
    this.located = null;
    this.spotT = 0;
  }

  /** Gegner, den die Spähdrohne des eigenen Teams gerade erfasst hat */
  spotted(f) {
    this.seen.set(f, { t: this.time, x: f.root.position.x, z: f.root.position.z });
  }

  /** Gegner irgendwo in diesem Kreis (grobe Ortung, duel.js), life: so lange zu sehen */
  locate(x, z, r, life) {
    this.located = { x, z, r, life, t: this.time };
  }

  /** ist gerade ein Gegner im Blick (oder durch einen Schuss verraten)? */
  seesNow() {
    for (const s of this.seen.values()) if (this.time - s.t < 0.5) return true;
    return false;
  }

  // Weltkoordinaten -> Pixel: Norden (-z) ist oben, Westen links. Große Karten (Insel, MAP.radarSpan:
  // so viele Meter breit ist der Ausschnitt) zeigt das kleine Radar nur um den Spieler herum: der
  // Grundriss wird einmal ganz gemalt (bw x bh) und dann unter dem Ausschnitt verschoben (update).
  _layout() {
    const b = MAP.bounds;
    const x0 = b.x0 - PAD, x1 = b.x1 + PAD, z0 = b.z0 - PAD, z1 = b.z1 + PAD;
    if (this._local()) {
      this.k = this.w / MAP.radarSpan;
      this.bw = (x1 - x0) * this.k;
      this.bh = (z1 - z0) * this.k;
      this.ox = -x0 * this.k;
      this.oz = -z0 * this.k;
    } else {
      this.k = Math.min(this.w / (x1 - x0), this.h / (z1 - z0));
      this.bw = this.w;
      this.bh = this.h;
      this.ox = (this.w - (x1 - x0) * this.k) / 2 - x0 * this.k;
      this.oz = (this.h - (z1 - z0) * this.k) / 2 - z0 * this.k;
    }
    this.bgOx = this.ox;
    this.bgOz = this.oz;
  }

  /** nur ein Ausschnitt um den Spieler (große Karte, kleines Radar)? */
  _local() {
    return !!MAP.radarSpan && !this.big;
  }

  /** Bildschirm-Punkt (z. B. Finger) -> Weltkoordinaten x, z; null außerhalb der Karte */
  toWorld(clientX, clientY) {
    const r = this.el.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom || !r.width) return null;
    const px = ((clientX - r.left) * this.w) / r.width;
    const py = ((clientY - r.top) * this.h) / r.height;
    return { x: (px - this.ox) / this.k, z: (py - this.oz) / this.k };
  }

  // so groß wie die übrige Anzeige (--g in hud.css); nur bei neuer Fenstergröße nachgesehen
  _scale() {
    const key = window.innerWidth * 20000 + window.innerHeight * 2 + (this.g.input.touch ? 1 : 0);
    if (key !== this.g1Key) {
      this.g1Key = key;
      this.g1 = parseFloat(getComputedStyle(document.body).getPropertyValue('--g')) || 1;
    }
    return this.g1;
  }

  // groß beim Zielen für den Luftschlag, sonst klein; liefert true, wenn sich etwas geändert hat
  _resize(big) {
    const g = this._scale();
    const s = big ? Math.max(g, Math.min(BIG * g, (window.innerWidth * 0.62) / W, (window.innerHeight * 0.66) / H)) : g;
    const w = Math.round(W * s), h = Math.round(H * s);
    if (big === this.big && w === this.w && h === this.h) return false;
    this.big = big;
    this.w = w;
    this.h = h;
    this.u = big ? Math.max(g, Math.min(1.6 * g, Math.sqrt(s))) : g;
    this.el.classList.toggle('big', big);
    this.el.style.width = big ? `${w}px` : '';
    this.el.style.height = big ? `${h}px` : '';
    return true;
  }

  _sx(x) {
    return this.ox + x * this.k;
  }

  _sy(z) {
    return this.oz + z * this.k;
  }

  /** Boden der Insel von oben, ein Bildpunkt pro Meter (einmal pro Karte berechnet) */
  _ground() {
    if (this.groundId === MAP.id) return this.ground;
    const n = Math.ceil(MAP.radarRound * 2);
    const cv = document.createElement('canvas');
    cv.width = cv.height = n;
    const g = cv.getContext('2d');
    const img = g.createImageData(n, n);
    const s = [0, 0, 0, 0];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const c = MAP.groundColor(i + 0.5 - n / 2, j + 0.5 - n / 2, s) || s;
        const q = Math.min(1, c[3] * 1.15);
        const o = (j * n + i) * 4;
        for (let a = 0; a < 3; a++) img.data[o + a] = Math.min(235, (MEADOW[a] * (1 - q) + EARTH[a] * q) * c[a]);
        img.data[o + 3] = 235;
      }
    }
    g.putImageData(img, 0, 0);
    this.groundId = MAP.id;
    return (this.ground = cv);
  }

  // Grundriss der Karte: Boden, dann niedrige Teile, Treppen, zuletzt die hohen Wände obendrauf
  _paintMap() {
    const a = this.g.arena;
    const dpr = this.dpr;
    this._layout();
    this.el.width = Math.round(this.w * dpr);
    this.el.height = Math.round(this.h * dpr);
    this.bg.width = Math.round(this.bw * dpr);
    this.bg.height = Math.round(this.bh * dpr);
    const c = this.bg.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, this.bw, this.bh);
    const k = this.k;
    const rect = (x0, z0, x1, z1) => c.fillRect(this._sx(x0), this._sy(z0), (x1 - x0) * k, (z1 - z0) * k);
    const b = MAP.bounds;
    if (MAP.radarRound) {
      // runde Insel: ringsum Meer
      c.fillStyle = SEA;
      // (auch neben der Karte, wenn sie groß ist)
      c.fillRect(-4096, -4096, 8192, 8192);
      c.beginPath();
      c.arc(this._sx(0), this._sy(0), MAP.radarRound * k, 0, Math.PI * 2);
      c.fillStyle = FLOOR;
      c.fill();
      if (MAP.groundColor) {
        // Wiese, Wege, Felder und Strand in den Farben des Bodens
        const R = MAP.radarRound;
        c.save();
        c.clip();
        c.imageSmoothingEnabled = true;
        c.drawImage(this._ground(), this._sx(-R), this._sy(-R), 2 * R * k, 2 * R * k);
        c.restore();
      }
    } else {
      c.fillStyle = FLOOR;
      rect(b.x0, b.z0, b.x1, b.z1);
    }
    // Pflanzen und Felsen (Insel): Büsche als grüne Flecken, Bäume und Felsen als Punkte
    const flora = a.floraSpec;
    if (flora) {
      // was der Panzer umgefahren hat, ist weg (Boxen und Requisiten tragen dafür selbst eine Marke, weg)
      const weg = new Set(a.breakables.list.filter((b) => b.down).map((b) => `${b.x},${b.z}`));
      const steht = ([x, z]) => !weg.has(`${x},${z}`);
      c.fillStyle = BUSH;
      for (const [x, z, s] of flora.bushes.filter(steht)) {
        c.beginPath();
        c.arc(this._sx(x), this._sy(z), Math.max(1.2, 1.3 * s * k), 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = TREE;
      for (const [x, z] of flora.trees.filter(steht)) {
        c.beginPath();
        c.arc(this._sx(x), this._sy(z), Math.max(1.2, 1.1 * k), 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = LOW;
      for (const [x, z, w, , d] of flora.rocks.filter(steht)) {
        c.beginPath();
        c.arc(this._sx(x), this._sy(z), Math.max(1.2, 0.4 * (w + d) * k), 0, Math.PI * 2);
        c.fill();
      }
    }
    const layers = { low: [], stair: [], wall: [] };
    for (const box of a.boxes) {
      // unsichtbare Wände nur für Spieler, Boden, Sockel und alles über Kopfhöhe (Dächer) zählen nicht
      if (box.collider === 'none' || box.collider === 'clip' || box.mat === 'ground' || box.weg) continue;
      const y0 = box.min[1], y1 = box.max[1];
      if (y1 <= 0.35 || y0 >= 2.2) continue;
      layers[box.collider === 'stair' ? 'stair' : y1 < 1.4 ? 'low' : 'wall'].push(box);
    }
    c.fillStyle = LOW;
    for (const box of layers.low) rect(box.min[0], box.min[2], box.max[0], box.max[2]);
    // Kisten und Fässer (niedrige Deckung)
    for (const p of a.props) {
      if (p.top < 0.6 || p.weg) continue;
      c.save();
      c.translate(this._sx(p.x), this._sy(p.z));
      c.beginPath();
      if (p.round) c.arc(0, 0, Math.max(p.hx, p.hz) * k, 0, Math.PI * 2);
      else {
        c.rotate(-p.yaw);
        c.rect(-p.hx * k, -p.hz * k, 2 * p.hx * k, 2 * p.hz * k);
      }
      c.fill();
      c.restore();
    }
    c.fillStyle = STAIR;
    for (const box of layers.stair) rect(box.min[0], box.min[2], box.max[0], box.max[2]);
    c.fillStyle = WALL;
    for (const box of layers.wall) rect(box.min[0], box.min[2], box.max[0], box.max[2]);
    // vom Panzer verschobene Container stehen jetzt woanders
    for (const b of a.breakables.list) {
      if (!b.heim || b.down) continue;
      c.save();
      c.translate(this._sx(b.x), this._sy(b.z));
      c.rotate(-b.yaw);
      c.fillRect(-b.hx * k, -b.hz * k, 2 * b.hx * k, 2 * b.hz * k);
      c.restore();
    }
  }

  /** die Karte beim nächsten Bild neu malen (der Panzer hat etwas umgefahren) */
  neuMalen() {
    this.mapId = null;
  }

  // Gegner entdecken: wen sieht man selbst oder ein Mitspieler (Blickfeld, freie Sicht, kein Rauch)?
  _spot() {
    const g = this.g;
    const eyes = [];
    if (g.player.alive && !g.airborne) eyes.push([g.player.eyePosition(new THREE.Vector3()), g.player.yaw]);
    // aus dem Kampfhubschrauber sieht man von oben
    if (g.heli.flying) eyes.push([g.heli.pos.clone(), g.heli.aimYaw]);
    for (const r of g.others) {
      if (g.foes.includes(r) || !r.alive || r.hidden || r.pilot) continue;
      eyes.push([r.headPosition(new THREE.Vector3()), r.root.rotation.y]);
    }
    for (const f of g.foes) {
      if (!f.alive || f.hidden || f.pilot) continue;
      f.headPosition(_head);
      _chest.copy(f.root.position);
      _chest.y += 1.15;
      for (const [eye, yaw] of eyes) {
        if (this._sees(eye, yaw, _head) || this._sees(eye, yaw, _chest)) {
          this.seen.set(f, { t: this.time, x: f.root.position.x, z: f.root.position.z });
          break;
        }
      }
    }
  }

  _sees(eye, yaw, p) {
    const dx = p.x - eye.x, dz = p.z - eye.z;
    const dist = Math.hypot(dx, dz);
    if (dist > SPOT_RANGE) return false;
    // Winkel zur Blickrichtung (vorne = -z, gedreht um yaw); ganz nahe sieht man immer
    const ang = Math.atan2(-dx, -dz) - yaw;
    if (dist > 3 && Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) > SPOT_FOV) return false;
    if (!this.g.physics.lineOfSight(eye, p)) return false;
    for (const c of this.g.grenades.clouds) {
      if (c.t < 0.8 || c.t > GRENADES.smoke.duration + 1) continue;
      if (segDist(eye, p, c.center) < GRENADES.smoke.radius * 0.9) return false;
    }
    return true;
  }

  update(dt) {
    const g = this.g;
    const as = g.airstrikes;
    // beim Luftschlag gibt es die Karte auch, wenn das Radar abgeschaltet ist
    const big = as.targeting || !!g.mapView;
    const on = g.settings.radar !== false;
    if (this.el.hidden !== !(on || big)) this.el.hidden = !(on || big);
    if (document.body.classList.contains('radar') !== on) document.body.classList.toggle('radar', on);
    const resized = this._resize(big);
    if (!on && !big) return;
    this.time += dt;
    this.drawT -= dt;
    if (this.drawT > 0 && !big && !resized && g.arena.mapId === this.mapId) return;
    // seit dem letzten Mal vergangen (für die Suche nach Gegnern)
    const passed = this.every - this.drawT;
    this.drawT = this.every;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (g.arena.mapId !== this.mapId || dpr !== this.dpr || resized) {
      this.dpr = dpr;
      this.mapId = g.arena.mapId;
      this._paintMap();
    }
    const m = g.match;
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    if (this._local()) {
      // Ausschnitt: man selbst (oder der Hubschrauber, den man fliegt) in der Mitte
      const p = g.drop.busy ? g.drop.mapPos : g.heli.flying ? g.heli.rpos : g.player.feet;
      this.ox = this.w / 2 - p.x * this.k;
      this.oz = this.h / 2 - p.z * this.k;
    }
    c.drawImage(this.bg, this.ox - this.bgOx, this.oz - this.bgOz, this.bw, this.bh);
    this._strikes(c, as);
    this._fires(c);
    this._drones(c);
    this._ammo(c);
    this._loot(c);
    this._supply(c);
    this._tanks(c);
    if (m.duel) {
      this.spotT -= passed;
      if (this.spotT <= 0) {
        this.spotT = 0.1;
        this._spot();
      }
      this._zones(c, m);
      this._bomb(c, m);
      this._banana(c, m);
      this._locate(c);
      this._players(c, m);
      this._pings(c);
    } else {
      // Training: die stehenden Ziele
      c.fillStyle = '#ff9a3d';
      for (const t of g.targets.standing()) c.fillRect(this._sx(t.root.position.x) - 2, this._sy(t.root.position.z) - 2, 4, 4);
    }
    if (g.drop.active) this._drop(c, g.drop);
    if (g.player.alive && !g.airborne) this._arrow(c, g.player.feet.x, g.player.feet.z, g.player.yaw, ME, 6.5 * this.u);
    if (g.heli.flying) this._heli(c, g.heli.rpos, g.heli.aimYaw);
    if (MAP.places) this._places(c, big);
    if (as.targeting) this._cursor(c, as);
    else if (big) this._pointer(c, g.mapView);
  }

  // laufende Luftschläge: roter Kreis, solange er auch in der Welt zu sehen ist
  _strikes(c, as) {
    for (const s of as.list) {
      if (!s.marker.visible) continue;
      c.beginPath();
      c.arc(this._sx(s.point.x), this._sy(s.point.z), Math.max(4, SPECIAL.radius * this.k), 0, Math.PI * 2);
      c.fillStyle = `rgba(255, 42, 26, ${(0.22 + 0.1 * Math.sin(this.time * 9)).toFixed(2)})`;
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(255, 60, 40, 0.95)';
      c.stroke();
    }
  }

  // grobe Ortung: Kreis, in den eine Welle hineinläuft, danach verblasst er langsam
  _locate(c) {
    const o = this.located;
    if (!o) return;
    const age = this.time - o.t;
    if (age > o.life + 0.3) {
      this.located = null;
      return;
    }
    const x = this._sx(o.x), y = this._sy(o.z), r = Math.max(7, o.r * this.k);
    const a = 1 - 0.55 * Math.min(1, age / o.life);
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = `rgba(255, 70, 50, ${(0.34 * a).toFixed(2)})`;
    c.fill();
    c.lineWidth = 2 * this.u;
    c.strokeStyle = `rgba(255, 96, 74, ${a.toFixed(2)})`;
    c.stroke();
    if (age < 0.7) {
      c.beginPath();
      c.arc(x, y, r * (1 + 2.2 * (1 - age / 0.7)), 0, Math.PI * 2);
      c.stroke();
    }
  }

  // brennende Flächen (Brandgranate)
  _fires(c) {
    for (const f of this.g.grenades.fires) {
      c.beginPath();
      c.arc(this._sx(f.center.x), this._sy(f.center.z), Math.max(3, GRENADES.brand.radius * this.k), 0, Math.PI * 2);
      c.fillStyle = 'rgba(255, 120, 30, 0.45)';
      c.fill();
    }
  }

  // Spähdrohnen: Punkt mit Ring, der sich bei jedem Suchlauf ausbreitet
  _drones(c) {
    for (const d of this.g.drones.list) {
      const sx = this._sx(d.pos.x), sy = this._sy(d.pos.z);
      const color = `#${d.color.getHexString()}`;
      if (d.pulse >= 0) {
        c.beginPath();
        c.arc(sx, sy, 4 + d.pulse * 60 * this.u, 0, Math.PI * 2);
        c.globalAlpha = Math.max(0, 0.8 - d.pulse * 0.75);
        c.lineWidth = 1.4;
        c.strokeStyle = color;
        c.stroke();
        c.globalAlpha = 1;
      }
      c.beginPath();
      c.moveTo(sx - 5, sy - 5);
      c.lineTo(sx + 5, sy + 5);
      c.moveTo(sx + 5, sy - 5);
      c.lineTo(sx - 5, sy + 5);
      c.lineWidth = 2;
      c.strokeStyle = color;
      c.stroke();
    }
  }

  // Zielkreuz für den Luftschlag: Kreis so groß wie der Einschlagbereich, grau gestrichelt ohne Ziel
  _cursor(c, as) {
    const sx = this._sx(as.cursor.x), sy = this._sy(as.cursor.y);
    const r = Math.max(6, SPECIAL.radius * this.k);
    const ok = as.aimValid;
    const color = ok ? '255, 178, 61' : '230, 230, 230';
    c.beginPath();
    c.arc(sx, sy, r, 0, Math.PI * 2);
    c.fillStyle = `rgba(${color}, ${ok ? 0.28 : 0.12})`;
    c.fill();
    c.setLineDash(ok ? [] : [5, 4]);
    c.lineWidth = 2;
    c.strokeStyle = `rgb(${color})`;
    c.stroke();
    c.setLineDash([]);
    // Fadenkreuz: Striche außen am Kreis und ein Punkt in der Mitte
    c.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      c.moveTo(sx + dx * (r + 3), sy + dy * (r + 3));
      c.lineTo(sx + dx * (r + 12), sy + dy * (r + 12));
    }
    c.lineWidth = 2;
    c.stroke();
    c.beginPath();
    c.arc(sx, sy, 2.2, 0, Math.PI * 2);
    c.fillStyle = `rgb(${color})`;
    c.fill();
  }

  // Ortsnamen: groß alle, klein der, an dem man gerade ist
  _places(c, big) {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.font = `600 ${big ? Math.round(10 * this.u) : Math.round(13 * this.u)}px Bahnschrift, 'Segoe UI', Roboto, sans-serif`;
    const write = (text, x, y) => {
      c.lineWidth = 3.5;
      c.strokeStyle = 'rgba(0, 0, 0, 0.75)';
      c.strokeText(text, x, y);
      c.fillStyle = '#fff';
      c.fillText(text, x, y);
    };
    if (big) {
      for (const p of MAP.places) write(t(p.name), this._sx(p.x), this._sy(p.z));
      return;
    }
    const g = this.g;
    const f = g.drop.busy ? g.drop.mapPos : g.heli.flying ? g.heli.rpos : g.player.feet;
    const at = MAP.places.find((p) => Math.hypot(p.x - f.x, p.z - f.z) < p.r);
    if (at) write(t(at.name), this.w / 2, this.h - 11 * this.u);
  }

  // Zielkreuz auf der großen Karte
  _pointer(c, at) {
    const sx = this._sx(at.x), sy = this._sy(at.z);
    for (const [w, color] of [[4.5, 'rgba(0, 0, 0, 0.7)'], [2, '#ffffff']]) {
      c.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        c.moveTo(sx + dx * 4, sy + dy * 4);
        c.lineTo(sx + dx * 12, sy + dy * 12);
      }
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    }
  }

  // Startbereiche: der eigene in der eigenen Teamfarbe, der andere in der des Gegners
  _zones(c, m) {
    if (m.royale) {
      this._royale(c, m);
      return;
    }
    const colors = m.teamMode ? ZONE_COLOR : ZONE_COLOR_DUEL;
    const theirs = m.teamMode ? otherTeam(m.myTeam) : m.them;
    const sides = [[m.side, colors[m.myTeam]], [m.side === 'west' ? 'east' : 'west', colors[theirs]]];
    for (const [side, color] of sides) {
      const z = BUY_ZONES[side];
      if (!z || !color) continue;
      c.fillStyle = color;
      c.fillRect(this._sx(z.x0), this._sy(z.z0), (z.x1 - z.x0) * this.k, (z.z1 - z.z0) * this.k);
    }
  }

  // Bombenplatz dieser Runde und die gelegte Bombe (blinkt)
  _bomb(c, m) {
    if (!m.bombMode || !['freeze', 'live', 'end'].includes(m.phase)) return;
    const s = m.site;
    if (s) {
      c.beginPath();
      c.arc(this._sx(s.x), this._sy(s.z), Math.max(6, BOMB.siteRadius * this.k), 0, Math.PI * 2);
      c.fillStyle = 'rgba(255, 150, 60, 0.22)';
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(255, 150, 60, 0.95)';
      c.stroke();
    }
    const b = m.bomb;
    if (b && !b.done) {
      const blink = 0.55 + 0.45 * Math.sin(this.time * 9);
      c.beginPath();
      c.arc(this._sx(b.pos.x), this._sy(b.pos.z), 4, 0, Math.PI * 2);
      c.fillStyle = `rgba(255, 45, 30, ${blink.toFixed(2)})`;
      c.fill();
      c.lineWidth = 1.2;
      c.strokeStyle = '#fff';
      c.stroke();
    }
  }

  // Battle Royale: außerhalb der Zone bläulich abgedunkelt, der Kreis blau, der nächste Kreis weiß gestrichelt
  _royale(c, m) {
    const z = m.zone;
    if (!z) return;
    const cx = this._sx(z.cur.x), cz = this._sy(z.cur.z), r = Math.max(0, z.cur.r * this.k);
    c.save();
    c.beginPath();
    c.rect(0, 0, this.w, this.h);
    c.arc(cx, cz, r, 0, Math.PI * 2, true);
    c.fillStyle = 'rgba(40, 80, 200, 0.28)';
    c.fill('evenodd');
    c.beginPath();
    c.arc(cx, cz, r, 0, Math.PI * 2);
    c.lineWidth = 2 * this.u;
    c.strokeStyle = 'rgba(110, 170, 255, 0.95)';
    c.stroke();
    if (z.state !== 'done') {
      c.beginPath();
      c.arc(this._sx(z.next.x), this._sy(z.next.z), Math.max(1.5, z.next.r * this.k), 0, Math.PI * 2);
      c.setLineDash([5 * this.u, 4 * this.u]);
      c.lineWidth = 1.5 * this.u;
      c.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      c.stroke();
    }
    c.restore();
  }

  // Beutekisten (Battle Royale): goldenes Kästchen, solange sie zu ist
  // Panzer (game/tank.js): olivgrünes Rechteck in Fahrtrichtung mit Strich zum Rohr, Wracks dunkel
  _tanks(c) {
    const list = this.g.tanks.list;
    if (!list.length) return;
    const u = this.u;
    const w = Math.max(4.5 * u, 3.6 * this.k), l = Math.max(7.5 * u, 7.3 * this.k);
    c.lineWidth = 1.2 * u;
    c.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    for (const t of list) {
      c.save();
      c.translate(this._sx(t.root.position.x), this._sy(t.root.position.z));
      c.rotate(-t.yaw);
      c.fillStyle = t.wreck ? '#2e2c27' : '#6f7d4a';
      c.fillRect(-w / 2, -l / 2, w, l);
      c.strokeRect(-w / 2, -l / 2, w, l);
      if (!t.wreck) {
        c.rotate(-t.turret);
        c.fillStyle = '#d7e3a8';
        c.fillRect(-0.8 * u, -l * 0.95, 1.6 * u, l * 0.95);
      }
      c.restore();
    }
  }

  _loot(c) {
    const list = this.g.loot.list;
    if (!list.length) return;
    const s = 5 * this.u;
    c.lineWidth = 1.2 * this.u;
    c.fillStyle = '#c99a2e';
    c.strokeStyle = '#ffe28a';
    for (const l of list) {
      if (l.looted || l.supply) continue;
      const x = this._sx(l.pos.x) - s / 2;
      const y = this._sy(l.pos.z) - s / 2;
      c.fillRect(x, y, s, s);
      c.strokeRect(x, y, s, s);
    }
  }

  /** Versorgungsabwurf: oranger Punkt mit Welle, schon während er am Fallschirm hängt */
  _supply(c) {
    const u = this.u;
    for (const d of this.g.supply.open) {
      const x = this._sx(d.target.x), y = this._sy(d.target.z);
      const k = (performance.now() / 1400) % 1;
      c.lineWidth = 1.6 * u;
      c.strokeStyle = `rgba(255, 130, 40, ${0.9 * (1 - k)})`;
      c.beginPath();
      c.arc(x, y, (4 + 9 * k) * u, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#ff7a1f';
      c.strokeStyle = '#fff1e0';
      c.beginPath();
      c.arc(x, y, 3.8 * u, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }

  // Munitionskisten: olivgrünes Kästchen mit gelbem Rand wie die Kiste selbst (voll) oder nur ein
  // grauer Rahmen (die nächste kommt gleich)
  _ammo(c) {
    const w = 7 * this.u;
    const h = 5 * this.u;
    c.lineWidth = 1.5 * this.u;
    for (const a of this.g.ammo.list) {
      const x = this._sx(a.pos.x) - w / 2;
      const y = this._sy(a.pos.z) - h / 2;
      if (a.ready) {
        c.fillStyle = '#56662c';
        c.fillRect(x, y, w, h);
        c.strokeStyle = '#ffd04d';
      } else {
        c.strokeStyle = 'rgba(190, 190, 190, 0.5)';
      }
      c.strokeRect(x, y, w, h);
    }
  }

  // goldene Banane: pulsierender goldener Punkt, solange sie niemand hat
  _banana(c, m) {
    const bn = m.banana;
    if (!bn || bn.by != null || !this.g.banana.shown) return;
    const r = 3.5 + 1.5 * Math.sin(this.time * 6);
    c.beginPath();
    c.arc(this._sx(bn.pos.x), this._sy(bn.pos.z), r, 0, Math.PI * 2);
    c.fillStyle = '#ffd23a';
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = '#7a4d00';
    c.stroke();
  }

  // Mitspieler (mit Blickrichtung) und entdeckte Gegner
  _players(c, m) {
    const g = this.g;
    for (const r of g.others) {
      if (!r.alive || r.hidden || r.pilot || g.foes.includes(r)) continue;
      this._dot(c, r.root.position.x, r.root.position.z, TEAM_COLOR[r.team], '#fff', 1, r.root.rotation.y);
    }
    for (const f of g.foes) {
      const s = this.seen.get(f);
      if (!s) continue;
      const age = this.time - s.t;
      // tot oder lange nicht gesehen: weg damit
      if (!f.alive || f.pilot || age > FADE) {
        this.seen.delete(f);
        continue;
      }
      // gerade zu sehen: an der echten Stelle, sonst verblassend an der letzten
      const now = age < 0.25;
      const x = now ? f.root.position.x : s.x;
      const z = now ? f.root.position.z : s.z;
      this._dot(c, x, z, TEAM_COLOR[f.team], 'rgba(0, 0, 0, 0.8)', now ? 1 : Math.max(0.15, 1 - age / FADE));
    }
  }

  // Markierungen der Mitspieler (hud.ping): Punkt mit Ring, der sich immer wieder ausbreitet
  _pings(c) {
    for (const mk of this.g.hud.pings.values()) {
      let sx = this._sx(mk.pos.x), sy = this._sy(mk.pos.z);
      if (mk.own) {
        // eigenes Ziel: gestrichelte Linie dorthin, außerhalb des Ausschnitts am Rand
        const g = this.g;
        const f = g.drop.busy ? g.drop.mapPos : g.heli.flying ? g.heli.rpos : g.player.feet;
        c.beginPath();
        c.moveTo(this._sx(f.x), this._sy(f.z));
        c.lineTo(sx, sy);
        c.setLineDash([3 * this.u, 3 * this.u]);
        c.lineWidth = 1.2 * this.u;
        c.strokeStyle = 'rgba(242, 179, 61, 0.8)';
        c.stroke();
        c.setLineDash([]);
        sx = Math.max(6, Math.min(this.w - 6, sx));
        sy = Math.max(6, Math.min(this.h - 6, sy));
      }
      const color = mk.foe ? '255, 80, 60' : '242, 179, 61';
      const k = (this.time * 1.4) % 1;
      c.beginPath();
      c.arc(sx, sy, 3 + k * 9, 0, Math.PI * 2);
      c.lineWidth = 1.5;
      c.strokeStyle = `rgba(${color}, ${(1 - k).toFixed(2)})`;
      c.stroke();
      c.beginPath();
      c.arc(sx, sy, 3, 0, Math.PI * 2);
      c.fillStyle = `rgb(${color})`;
      c.fill();
    }
  }

  _dot(c, x, z, fill, stroke, alpha, yaw = null) {
    const sx = this._sx(x), sy = this._sy(z);
    c.globalAlpha = alpha;
    if (yaw !== null) {
      // kurzer Strich in Blickrichtung
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(sx - Math.sin(yaw) * 8, sy - Math.cos(yaw) * 8);
      c.lineWidth = 1.6;
      c.strokeStyle = fill;
      c.stroke();
    }
    c.beginPath();
    c.arc(sx, sy, 3.6 * this.u, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = stroke;
    c.stroke();
    c.globalAlpha = 1;
  }

  // Pfeil in Blickrichtung (Spitze vorne)
  // eigener Kampfhubschrauber: Pfeil im Kreis, am Rand festgehalten, wenn er außerhalb der Karte fliegt
  _heli(c, pos, yaw) {
    const m = 10 * this.u;
    const x = Math.min(this.w - m, Math.max(m, this._sx(pos.x)));
    const y = Math.min(this.h - m, Math.max(m, this._sy(pos.z)));
    c.beginPath();
    c.arc(x, y, 9 * this.u, 0, Math.PI * 2);
    c.lineWidth = 2;
    c.strokeStyle = ME;
    c.stroke();
    this._arrow(c, (x - this.ox) / this.k, (y - this.oz) / this.k, yaw, ME, 5.5 * this.u);
  }

  // Absprung (game/drop.js): Flugbahn der C-130 gestrichelt, solange man noch nicht unten ist, das Flugzeug als
  // heller Pfeil, man selbst (im Flugzeug oder in der Luft) als eigener Pfeil
  _drop(c, d) {
    if (d.busy) {
      const a = d.center, v = d.dir;
      c.save();
      c.setLineDash([5 * this.u, 4 * this.u]);
      c.lineWidth = 1.5 * this.u;
      c.strokeStyle = 'rgba(255, 255, 255, 0.7)';
      c.beginPath();
      c.moveTo(this._sx(a.x - v.x * 700), this._sy(a.z - v.z * 700));
      c.lineTo(this._sx(a.x + v.x * 700), this._sy(a.z + v.z * 700));
      c.stroke();
      c.restore();
    }
    this._arrow(c, d.planePos.x, d.planePos.z, d.planeYaw, '#e8eef2', 6 * this.u);
    if (d.busy) this._arrow(c, d.mapPos.x, d.mapPos.z, d.mapYaw, ME, 6.5 * this.u);
  }

  _arrow(c, x, z, yaw, fill, size) {
    c.save();
    c.translate(this._sx(x), this._sy(z));
    // vorne ist -z, auf dem Radar also oben; gedreht wie der Blick
    c.rotate(-yaw);
    c.beginPath();
    c.moveTo(0, -size);
    c.lineTo(size * 0.72, size * 0.75);
    c.lineTo(0, size * 0.35);
    c.lineTo(-size * 0.72, size * 0.75);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.lineWidth = 1.3;
    c.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    c.stroke();
    c.restore();
  }
}
