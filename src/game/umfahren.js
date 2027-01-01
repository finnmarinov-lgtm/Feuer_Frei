import * as THREE from 'three';
import { STATIC } from '../engine/physics.js';
import { MAP } from '../world/map.js';
import { shadeHeil, shadeWeg } from '../world/shade.js';

// Der Panzer fährt alles um (Insel, 27.12.2026, Finns Wunsch: dass er „alles umfährt“). Wie die Dinge fallen, steht in
// world/breakables.js. Hier steht, was sie auslöst und was danach stimmen muss:
// - was er berührt, fällt (stossen), Container und andere Panzer schiebt er weg
// - Klang, Staub und Splitter passend zum Material
// - Munitions- und Beutekisten rutschen zur Seite und bleiben benutzbar; stand eine auf etwas Umgefahrenem, fällt sie herunter
// - danach stimmen die Wege der KI, die Karte und die Schattierung (folgen)

const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Vector3(), _o = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const streu = (a) => (Math.random() - 0.5) * 2 * a;

// Kasten des Panzers, der schiebt (halbe Maße, etwas größer als der, mit dem tank.js prüft)
const BREIT = 1.69, LANG = 3.63;
// Hülle für Panzer gegen Panzer
const HUELLE = [1.85, 3.8];
// Raketen und Granaten reißen Mauern, Bäume und Kisten um; das hier schafft nur die Panzerkanone, der Luftschlag und die Bombe
const SCHWER = new Set(['panzer', 'luftschlag', 'bombe']);
// so weit rutscht eine Kiste höchstens je Schritt (m)
const RUTSCH = 0.3;

const stoff = (b) => {
  if (b.kind === 'tree' || b.kind === 'fence' || b.surface === 'wood' || b.stoff === 'bretter') return 'holz';
  if (['mast', 'turm', 'kasten', 'poller'].includes(b.kind) || b.surface === 'metal' || b.stoff === 'sheet') return 'metall';
  return { bush: 'laub', straw: 'stroh', sand: 'sand', markise: 'tuch' }[b.kind] || 'stein';
};
const KLANG = { holz: 'woodBreak', metall: 'metalBreak', stroh: 'woodBreak', laub: 'bushCrush', tuch: 'bushCrush', sand: 'wallBreak', stein: 'wallBreak' };
const SPLITTER = { holz: [0.3, 0.2, 0.11], metall: [0.24, 0.26, 0.23], stroh: [0.6, 0.48, 0.22], laub: [0.1, 0.16, 0.05], tuch: [0.4, 0.36, 0.3], sand: [0.45, 0.38, 0.25], stein: [0.62, 0.55, 0.44] };

/** ein großer Brocken: hält eine Rakete aus, und ein geschobener Container bleibt davor stehen */
const gross = (b) => ['haus', 'turm', 'kasten', 'brunnen', 'treppe', 'mast'].includes(b.kind) || (b.kind === 'wall' && b.h > 2.6) || (b.kind === 'fels' && b.h > 1.2);

/** so viel seiner Fahrt behält der Panzer, wenn er hindurchfährt */
function rest(b) {
  if (b.kind === 'wall') return b.h > 2.6 ? 0.6 : b.h > 1.6 ? 0.72 : 0.8;
  if (b.kind === 'fels') return clamp(1.02 - 0.27 * b.h, 0.5, 0.92);
  return { tree: 0.72, sand: 0.88, prop: 0.94, tafel: 0.75, pfosten: 0.75, mast: 0.65, turm: 0.5, treppe: 0.62, brunnen: 0.6, haus: 0.5, kasten: 0.6, poller: 0.9, schutt: 0.85, fence: 0.97 }[b.kind] ?? 1;
}

export class Umfahren {
  constructor(game, tanks) {
    this.g = game;
    this.tanks = tanks;
    // Treffer je Tiefe: Ein geschobener Container schiebt vielleicht den nächsten
    this.treffer = [[], [], [], []];
    // Kollisionskörper der Container: Der Panzer schiebt sie, statt an ihnen zu stehen
    this.lose = new Set();
    this.umwerfbar = new Set();
    this.fallend = [];
    this.felder = [];
    this.warteNetz = this.warteKarte = 0;
    this.kratzT = 0;
    // Filter für die Physik: fest, was da ist und sich nicht schieben lässt
    this.fest = (c) => c.isEnabled() && !this.lose.has(c.handle) && !this.g.supply?.list.some((d) => d.collider?.handle === c.handle);
  }

  get br() {
    return this.g.arena.breakables;
  }

  /** neue Karte */
  build() {
    const { br } = this, { physics } = this.g;
    this.lose.clear();
    this.umwerfbar.clear();
    this.fallend.length = this.felder.length = 0;
    for (const b of br.list) {
      for (const c of b.colliders) {
        this.umwerfbar.add(c.handle);
        if (b.kind === 'kasten') this.lose.add(c.handle);
      }
    }
    br.onLand = (b) => this._schlag(b);
    // worauf ein Mast fallen kann: nur was selbst stehen bleibt
    const ray = new physics.R.Ray({ x: 0, y: 40, z: 0 }, { x: 0, y: -1, z: 0 });
    const steht = (c) => c.isEnabled() && !this.umwerfbar.has(c.handle);
    br.hoehe = (x, z) => {
      ray.origin.x = x;
      ray.origin.z = z;
      const hit = physics.world.castRay(ray, 45, true, undefined, STATIC, undefined, undefined, steht);
      return hit ? 40 - hit.timeOfImpact : 0;
    };
  }

  /** neue Partie: alles steht wieder, die Kisten sind zurück an ihrem Platz */
  heil() {
    const { g, br } = this;
    const nav = g.navs?.[MAP.id];
    br.restore();
    if (br.neu.length || nav?.heil) g.hud.radar?.neuMalen();
    br.neu.length = this.felder.length = this.fallend.length = 0;
    this.warteNetz = this.warteKarte = 0;
    nav?.heilen();
    shadeHeil();
    for (const halter of [g.ammo, g.loot]) {
      for (const k of halter?.list || []) {
        if (!k.heim) continue;
        halter.move(k, k.heim.x, k.heim.y, k.heim.z);
        k.heim = null;
      }
    }
  }

  // ---------- Fahren ----------
  /**
   * alles Umwerfbare an dieser Stelle fällt in Fahrtrichtung (dir: 1 vor, -1 zurück, 0 beim Drehen: vom Panzer weg);
   * Container und andere Panzer werden geschoben
   */
  stossen(t, x, z, yaw, dir, dt) {
    const v0 = Math.abs(t.speed);
    let v = v0;
    for (const b of this.br.touching(x, z, yaw, BREIT + 0.11, LANG + 0.11, this.treffer[0])) {
      let dx = -Math.sin(yaw) * dir, dz = -Math.cos(yaw) * dir;
      if (!dir) {
        dx = b.x - x;
        dz = b.z - z;
      }
      if (b.kind === 'kasten') {
        const { x: ax, z: az } = b;
        if (this._schieben(t, b, x, z, yaw, BREIT, LANG, 1)) {
          b.klemmt = 0;
          if (b.x === ax && b.z === az) continue;
          v = Math.max(Math.min(v, 3), v - 14 * dt);
          this._kratzen(b);
          continue;
        }
        // er kann nicht weiter (Hauswand, Ufer): Der Panzer drückt ihn nach einem Augenblick platt
        b.klemmt = (b.klemmt || 0) + dt;
        v = Math.min(v, 1.5);
        if (b.klemmt < 0.4) continue;
        b.klemmt = 0;
      }
      this.umwerfen(b, dx, dz, { x, z });
      const k = rest(b);
      v *= k;
      if (k < 0.9) this.g.shake(b.kind === 'haus' || b.kind === 'turm' ? 0.45 : 0.22);
    }
    v = this._panzer(t, x, z, yaw, v);
    // ganz stehen bleibt er dabei nie
    if (v < v0) t.speed = Math.sign(t.speed) * Math.max(v, Math.min(v0, 1.6));
  }

  /** passt der Panzer wegen eines Containers oder eines anderen Panzers nicht an diese Stelle? */
  sperrt(t, x, z, yaw) {
    for (const b of this.br.touching(x, z, yaw, BREIT - 0.03, LANG - 0.03, this.treffer[0])) if (b.kind === 'kasten') return true;
    for (const o of this.tanks.list) {
      if (o === t || !this._druck(o, x, z, yaw)) continue;
      // voneinander weg geht immer
      if (Math.hypot(o.pos.x - x, o.pos.z - z) < Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z) + 0.001) return true;
    }
    return false;
  }

  _druck(o, x, z, yaw) {
    if (Math.hypot(o.pos.x - x, o.pos.z - z) > 8.6) return null;
    return this.br._druck({ x: o.pos.x, z: o.pos.z, yaw: o.yaw, hx: HUELLE[0], hz: HUELLE[1] }, x, z, yaw, ...HUELLE);
  }

  // leere Panzer und Wracks schiebt er langsam vor sich her; liefert das Tempo danach
  _panzer(t, x, z, yaw, v) {
    for (const o of this.tanks.list) {
      if (o === t || o === this.tanks.mine) continue;
      const n = this._druck(o, x, z, yaw);
      if (!n) continue;
      const nx = o.pos.x + n.x * (n.tief + 0.01), nz = o.pos.z + n.z * (n.tief + 0.01);
      for (const b of this.br.touching(nx, nz, o.yaw, BREIT, LANG, this.treffer[1])) {
        if (b.kind === 'kasten') this._schieben(o, b, nx, nz, o.yaw, BREIT, LANG, 2);
        else this.umwerfen(b, n.x, n.z);
      }
      if (this.tanks._free(o, nx, nz, o.yaw)) {
        o.pos.x = nx;
        o.pos.z = nz;
        this.tanks._settle(o, 0.02);
        this.tanks._sync(o, false);
        o.fire?.move?.(o.pos);
        this._kratzen(o.pos);
      }
      v = Math.min(v, 2.5);
    }
    return v;
  }

  // ---------- Container ----------
  _schieben(t, b, x, z, yaw, hw, hl, tiefe) {
    if (!this.br.schieben(b, x, z, yaw, hw, hl, (k) => this._platz(k, t, tiefe))) return false;
    // wer dahinter steht, kommt unter den Container
    for (const bot of this.g.match.squad?.bots.values() || []) {
      const f = bot.body.feet, dx = f.x - b.x, dz = f.z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      if (f.y < b.h && Math.abs(dx * c - dz * s) < b.hx + 0.2 && Math.abs(dx * s + dz * c) < b.hz + 0.2) this.tanks._ueberrollt(bot);
    }
    this._raeumen(b.x, b.z, b.yaw, b.hx, b.hz);
    return true;
  }

  /** kann der Container dort stehen? Was leicht ist, geht mit, der nächste Container wird weitergeschoben */
  _platz(k, t, tiefe) {
    const { physics } = this.g, c = Math.cos(k.yaw), s = Math.sin(k.yaw);
    for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const lx = k.hx * u, lz = k.hz * v;
      if (MAP.bounds?.inside && !MAP.bounds.inside(k.x + lx * c + lz * s, k.z + lz * c - lx * s)) return false;
    }
    for (const o of this.tanks.list) if (o !== t && this.br._druck(k, o.pos.x, o.pos.z, o.yaw, ...HUELLE)) return false;
    for (const o of this.br.touching(k.x, k.z, k.yaw, k.hx, k.hz, this.treffer[tiefe])) {
      if (o === k) continue;
      if (o.kind === 'kasten') {
        if (tiefe > 2 || !this._schieben(t, o, k.x, k.z, k.yaw, k.hx, k.hz, tiefe + 1)) return false;
      } else if (gross(o)) return false;
      else this.umwerfen(o, o.x - k.x || 0.01, o.z - k.z);
    }
    k.form3 ||= new physics.R.Cuboid(k.hx - 0.05, k.h / 2 - 0.12, k.hz - 0.05);
    _q.setFromAxisAngle(UP, k.yaw);
    return !physics.overlaps(k.form3, _o.set(k.x, k.h / 2 + 0.1, k.z), STATIC, _q, this.fest);
  }

  // Blech schrammt über den Boden
  _kratzen(p) {
    const now = this.g.time;
    if (now < this.kratzT) return;
    this.kratzT = now + 0.42;
    this.g.audio.play('metalScrape', { position: _c.set(p.x, 0.4, p.z) });
    this.g.shake(0.1);
  }

  // ---------- Umwerfen ----------
  /** ein Ding umwerfen, mit Klang, Staub und Splittern; von: wo der Panzer steht oder die Granate einschlug { x, z } */
  umwerfen(b, dx, dz, von = null) {
    const { g, br } = this;
    if (b.down) return;
    br.knock(b, dx, dz, von);
    for (const o of br.bund(b)) this.umwerfen(o, b.dx, b.dz, von);
    // was darauf steht, geht mit (Kistenstapel)
    if (b.kind === 'prop') {
      for (const o of br.list) {
        if (o.down || o.kind !== 'prop' || o.y <= b.y || Math.hypot(o.x - b.x, o.z - b.z) >= 0.9) continue;
        br.knock(o, dx, dz);
        this._darauf(o);
      }
    }
    this._darauf(b);
    _c.set(b.x, (b.y || 0) + Math.min(1, b.h * 0.5), b.z);
    const m = stoff(b), haus = b.kind === 'haus', near = g.camera.position.distanceTo(_c) < 90;
    g.audio.play(b.kind === 'tree' ? 'treeFall' : ['turm', 'mast', 'kasten'].includes(b.kind) || (haus && m === 'metall') ? 'metalBreak' : KLANG[m], { position: _c });
    if (haus) g.audio.play('collapse', { position: _c });
    if (!near) return;
    this._splitter(_c, b, haus || b.kind === 'turm' ? 34 : b.kind === 'bush' ? 8 : m === 'holz' ? 12 : 18, SPLITTER[m]);
    if (b.kind === 'bush' || b.kind === 'tree' || b.kind === 'markise') return;
    this._staub(b, haus ? 22 : 7, haus ? b.h : 0.9, haus ? 1.5 : 1);
  }

  // Splitter aus der Mitte, in Umfallrichtung geschleudert
  _splitter(p, b, n, color) {
    const hx = Math.min(4, b.hx), hz = Math.min(4, b.hz);
    for (let i = 0; i < n; i++) {
      _o.set(p.x + streu(hx), p.y + streu(0.3), p.z + streu(hz));
      _v.set(b.dx * 2.5 + streu(2), 1.5 + Math.random() * 3, b.dz * 2.5 + streu(2));
      const k = 0.7 + Math.random() * 0.5;
      this.g.effects.chips.spawn(_o, _v, { color: [color[0] * k, color[1] * k, color[2] * k], life: 0.9 + Math.random() * 0.5, size0: 0.09 + Math.random() * 0.12, gravity: 9.8, drag: 0.4, spin: 9 });
    }
  }

  _staub(b, n, hoch, gross = 1) {
    for (let i = 0; i < n; i++) {
      _o.set(b.x + streu(b.hx), 0.3 + Math.random() * hoch * 0.7, b.z + streu(b.hz));
      const k = 0.5 + Math.random() * 0.15;
      this.g.effects.dust.spawn(_o, _v.set(streu(0.8 * gross), 0.5 + Math.random() * 0.7, streu(0.8 * gross)), {
        color: [k * 1.06, k, k * 0.88], life: 1.6 * gross, size0: 0.7 * gross, size1: 2.6 * gross, alpha: 0.4, drag: 1.6, gravity: -0.05,
      });
    }
  }

  // es liegt: Aufschlag am Ende des Falls (breakables.js)
  _schlag(b) {
    const { g } = this, weit = b.kind === 'tree' || b.kind === 'mast' || b.kind === 'turm' ? 0.6 : 0.2;
    _c.set(b.x + b.dx * b.h * weit, 0.5, b.z + b.dz * b.h * weit);
    g.audio.play(b.kind === 'mast' || b.kind === 'turm' ? 'metalCrush' : 'treeLand', { position: _c });
    const d = g.camera.position.distanceTo(_c);
    g.shake(Math.max(0, (b.kind === 'haus' ? 0.45 : 0.25) - d / 120));
    if (b.kind === 'haus') shadeWeg(b.x - b.hx, b.x + b.hx, b.z - b.hz, b.z + b.hz);
    if (b.kind !== 'tree' && d < 90) this._staub({ ...b, x: _c.x, z: _c.z }, b.kind === 'haus' ? 26 : 8, 0.9, b.kind === 'haus' ? 1.7 : 1.1);
  }

  /** Explosion: Schwere Treffer (Raketen, Panzergranaten, Luftschlag) reißen um, was dort steht, vom Einschlag weg */
  sprengen(center, radius, weapon) {
    for (const b of [...this.br.near(center, Math.min(2.2, radius * 0.35), this.treffer[0])]) {
      if (gross(b) && !SCHWER.has(weapon)) continue;
      // Container hält auch die Panzergranate aus
      if (b.kind === 'kasten' && weapon === 'panzer') continue;
      this.umwerfen(b, b.x - center.x || 0.01, b.z - center.z, center);
    }
  }

  // ---------- Kisten ----------
  // Munitionskiste, Beutekiste oder Beute auf etwas, das gerade umgefallen ist: fällt herunter
  _darauf(b) {
    const { g } = this;
    for (const halter of [g.ammo, g.loot, g.drops]) {
      for (const k of halter?.list || []) {
        const p = k.pos;
        if (p.y < b.y + 0.15 || p.y > b.y + b.h + 0.4 || Math.abs(p.x - b.x) > b.hx + 0.3 || Math.abs(p.z - b.z) > b.hz + 0.3) continue;
        if (!this.fallend.some((f) => f.k === k)) this.fallend.push({ halter, k, v: 0 });
      }
    }
  }

  _fallen(dt) {
    for (let i = this.fallend.length - 1; i >= 0; i--) {
      const f = this.fallend[i], p = f.k.pos;
      const hit = f.halter.list.includes(f.k) ? this.g.physics.raycast(_o.set(p.x, p.y + 0.25, p.z), DOWN, 20, STATIC) : null;
      const boden = hit ? p.y + 0.25 - hit.distance + (f.halter === this.g.drops ? 0.012 : 0) : 0;
      f.v += 9.8 * dt;
      const y = Math.max(boden, p.y - f.v * dt);
      if (hit) f.halter.move(f.k, p.x, y, p.z);
      if (!hit || (y <= boden + 0.001 && f.v > 0.3)) this.fallend.splice(i, 1);
    }
  }

  /** Kisten aus der Spur schieben: vorn und hinten nimmt der Panzer sie ein Stück mit, dabei rutschen sie zur Seite weg */
  raeumen(t) {
    if (Math.abs(t.speed) > 0.05 || t.dreht) this._raeumen(t.pos.x, t.pos.z, t.yaw, 1.85, 3.75);
  }

  _raeumen(x, z, yaw, hw, hl) {
    const { g } = this, s = Math.sin(yaw), c = Math.cos(yaw), R = Math.hypot(hw, hl) + 1.4;
    for (const halter of [g.ammo, g.loot]) {
      for (const k of halter?.list || []) {
        const dx = k.pos.x - x, dz = k.pos.z - z;
        if (dx * dx + dz * dz > R * R || k.pos.y > 0.9) continue;
        const r = k.supply ? 0.95 : 0.5, lx = dx * c - dz * s, lz = dx * s + dz * c;
        const ex = hw + r - Math.abs(lx), ez = hl + r - Math.abs(lz);
        if (ex <= 0 || ez <= 0) continue;
        const sx = Math.sign(lx) || 1, sz = Math.sign(lz) || 1;
        const setze = (u, v) => {
          const nx = x + u * c + v * s, nz = z + v * c - u * s;
          if (!this._frei(nx, nz, r)) return false;
          halter.move(k, nx, k.pos.y, nz);
          // die Versorgungskiste ist fest: Wer davorsteht, steckte sonst in ihr
          if (k.supply) {
            for (const bot of g.match.squad?.bots.values() || []) {
              const f = bot.body.feet;
              if (f.y < 1.1 && Math.hypot(f.x - nx, f.z - nz) < 1.25) this.tanks._ueberrollt(bot);
            }
          }
          return true;
        };
        const seite = Math.min(ex, RUTSCH), vor = Math.min(ez, RUTSCH);
        if (ex < ez ? setze(lx + sx * seite, lz) || setze(lx, lz + sz * vor) : setze(lx + sx * Math.min(ex, 0.1), lz + sz * vor) || setze(lx - sx * 0.1, lz + sz * vor) || setze(lx + sx * seite, lz)) continue;
        // eingeklemmt: nächster freier Platz neben dem Panzer
        let fertig = false;
        for (let d = 0.2; d < 5 && !fertig; d += 0.6) {
          for (const [u, v] of [[sx * (hw + r + d), lz], [-sx * (hw + r + d), lz], [sx * (hw + r + d), lz - sz * 2], [-sx * (hw + r + d), lz - sz * 2]]) {
            if ((fertig = setze(u, v))) break;
          }
        }
      }
    }
  }

  _frei(x, z, r) {
    const { physics } = this.g;
    if (!this.tanks._onMap(x, z)) return false;
    for (const b of this.br.touching(x, z, 0, r * 0.85, r * 0.85, this.treffer[3])) if (b.kind !== 'bush') return false;
    for (const o of this.tanks.list) if (this.tanks._edge(o, _v.set(x, 0, z)) < r * 0.5 && o !== this.tanks.mine) return false;
    this.kiste ||= new physics.R.Cylinder(0.3, 0.42);
    return !physics.overlaps(this.kiste, _o.set(x, 0.45, z), STATIC, undefined, this.fest);
  }

  // ---------- was danach stimmen muss ----------
  tick(dt) {
    if (this.fallend.length) this._fallen(dt);
  }

  /** pro Bild: Wegenetz der KI und Karte nachführen, in kleinen Stücken, damit kein Bild hängt */
  folgen(dt) {
    const { g, br, felder } = this;
    if (br.neu.length) {
      for (const [x0, x1, z0, z1] of br.neu) {
        for (let x = x0; x < x1; x += 3) for (let z = z0; z < z1; z += 3) felder.push([x, Math.min(x1, x + 3), z, Math.min(z1, z + 3)]);
      }
      br.neu.length = 0;
      // die Physik kennt den neuen Stand erst nach ihrem nächsten Schritt
      this.warteNetz = 0.2;
      this.warteKarte = 1.2;
    }
    if (felder.length && (this.warteNetz -= dt) <= 0) {
      const nav = g.navs?.[MAP.id];
      for (let i = 0; i < 3 && felder.length; i++) nav?.neu(...felder.shift());
    }
    if (this.warteKarte > 0 && (this.warteKarte -= dt) <= 0) g.hud.radar?.neuMalen();
  }
}
