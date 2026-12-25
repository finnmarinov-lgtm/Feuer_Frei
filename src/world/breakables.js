import * as THREE from 'three';

// Was ein Panzer umfahren und eine Granate wegsprengen kann (Insel, seit 22.12.2026, Finns Wunsch vom 14.12.:
// „mit dem Panzer Gebäude oder zumindest Bäume und Mauern gleich umfahren können, und auf jeden Fall Bäume“).
//
// Bäume, Büsche, Mauern und Zäune stecken in wenigen großen Meshes (map.js, flora.js). Beim Bauen merkt sich
// jedes Ding, welche Ecken ihm darin gehören. Umfahren heißt dann nur: genau diese Ecken verschieben.
// - Baum: Er kippt als eigenes Mesh in Fahrtrichtung um; liegt er, wandern seine Ecken liegend zurück ins große
//   Mesh. So kostet ein Wald aus gefällten Bäumen beim Zeichnen nicht mehr als ein stehender.
// - Mauerstück, Sandsäcke, Zaunfeld, Heuballen: fällt zu einem flachen Schutthaufen zusammen.
// - Kiste, Fass (Instanzen): platt gedrückt.
// - Busch: niedergewalzt, danach versteckt er niemanden mehr.
// Häuser bleiben stehen: Man kann hineingehen, auf den Dächern liegt Beute, und die Wege der KI führen hindurch.
//
// restore() stellt vor jeder Partie alles wieder hin.

const UP = new THREE.Vector3(0, 1, 0);
const _ax = new THREE.Vector3(), _v = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

// Endlage der Bäume (Grad aus der Senkrechten, die Krone hält sie etwas hoch) und Fallzeit (s)
const FALL = { olive: [74, 0.85], pinie: [79, 1.35], zypresse: [86, 1.0] };

export class Breakables {
  constructor() {
    this.list = [];
    this.falling = [];
    this.group = new THREE.Group();
    this.group.name = 'Umgefahren';
    // für game.js: feste Schatten neu zeichnen
    this.shadowDirty = false;
  }

  /**
   * kind: 'tree' | 'bush' | 'wall' | 'fence' | 'sand' | 'straw' | 'prop'; x, z Mitte, hx, hz halbe Maße, h Höhe;
   * parts: [{ mesh, from, to }] (Ecken) oder [{ mesh, index }] (Instanzen); colliders: Kollisionskörper.
   * Statt parts geht auch pose(q, k): Das Ding stellt sich selbst (Instanzen mit mehreren Feinheitsstufen). Bäume
   * bekommen in jedem Bild ihre Neigung um den Fuß des Stamms (Quaternion), Büsche die Fallrichtung { x, z } und sind
   * platt; pose(null) stellt alles wieder hin.
   */
  add(o) {
    this.list.push({ down: false, saved: null, colliders: [], parts: [], r: Math.hypot(o.hx, o.hz), ...o });
  }

  /** alles, was der gedrehte Kasten (Mitte x, z, Gierwinkel yaw, halbe Maße hw quer, hl längs) berührt */
  touching(x, z, yaw, hw, hl, out = []) {
    out.length = 0;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const R = Math.hypot(hw, hl);
    for (const b of this.list) {
      if (b.down) continue;
      const dx = b.x - x, dz = b.z - z;
      if (dx * dx + dz * dz > (R + b.r) * (R + b.r)) continue;
      // Trennachsen: beide Achsen des Panzers (quer: c, -s; längs: s, c), dann x und z
      const qx = Math.abs(dx * c - dz * s), qz = Math.abs(dx * s + dz * c);
      const ac = Math.abs(c), as = Math.abs(s);
      if (qx > hw + b.hx * ac + b.hz * as || qz > hl + b.hx * as + b.hz * ac) continue;
      if (Math.abs(dx) > b.hx + hw * ac + hl * as || Math.abs(dz) > b.hz + hw * as + hl * ac) continue;
      out.push(b);
    }
    return out;
  }

  /** alles im Umkreis r (Explosion); Büsche und Bäume nur, wenn sie nah genug dran sind */
  near(p, r, out = []) {
    out.length = 0;
    for (const b of this.list) {
      if (b.down || p.y > (b.y || 0) + b.h + r) continue;
      const dx = Math.max(0, Math.abs(p.x - b.x) - b.hx), dz = Math.max(0, Math.abs(p.z - b.z) - b.hz);
      if (dx * dx + dz * dz < r * r) out.push(b);
    }
    return out;
  }

  /** umwerfen in Richtung (dx, dz), muss nicht normiert sein */
  knock(b, dx, dz) {
    if (b.down) return;
    b.down = true;
    for (const c of b.colliders) c.setEnabled(false);
    if (b.bush) for (const k of b.bush) k.flat = true;
    this._save(b);
    const l = Math.hypot(dx, dz) || 1;
    b.dx = dx / l;
    b.dz = dz / l;
    if (b.pose) {
      if (b.kind === 'tree') this._startFall(b);
      else b.pose({ x: b.dx, z: b.dz });
    } else if (b.kind === 'tree') this._startFall(b);
    else if (b.kind === 'prop') this._crushProp(b);
    else if (b.kind === 'bush') this._map(b, (p) => {
      p.x = b.x + (p.x - b.x) * 1.2 + b.dx * p.y * 0.5;
      p.z = b.z + (p.z - b.z) * 1.2 + b.dz * p.y * 0.5;
      p.y *= 0.2;
    });
    else this._rubble(b);
    this.shadowDirty = true;
  }

  update(dt) {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t = Math.min(1, f.t + dt / f.time);
      // erst langsam, dann immer schneller, am Boden federt er einmal leicht nach
      const k = f.t < 0.86 ? Math.pow(f.t / 0.86, 2.3) : 1 - 0.035 * Math.sin(((f.t - 0.86) / 0.14) * Math.PI);
      if (f.t >= 0.86 && !f.hit) {
        f.hit = true;
        this.onLand?.(f.b);
      }
      if (f.pivot) f.pivot.quaternion.setFromAxisAngle(f.axis, f.angle * k);
      else f.b.pose(_q.setFromAxisAngle(f.axis, f.t < 1 ? f.angle * k : f.angle));
      if (f.t < 1) continue;
      if (f.pivot) this._endFall(f);
      else this.shadowDirty = true;
      this.falling.splice(i, 1);
    }
  }

  /** alles wieder heil hinstellen (neue Partie) */
  restore() {
    for (const f of this.falling) this._drop(f);
    this.falling.length = 0;
    for (const b of this.list) {
      if (!b.down) continue;
      b.down = false;
      for (const c of b.colliders) c.setEnabled(true);
      if (b.bush) for (const k of b.bush) k.flat = false;
      b.pose?.(null);
      for (const s of b.saved || []) {
        if (s.matrix) {
          s.part.mesh.setMatrixAt(s.part.index, s.matrix);
          s.part.mesh.instanceMatrix.needsUpdate = true;
          continue;
        }
        const { mesh, from } = s.part;
        const { position, normal } = mesh.geometry.attributes;
        position.array.set(s.pos, from * 3);
        normal.array.set(s.nrm, from * 3);
        this._upload(s.part);
      }
      b.saved = null;
      this.shadowDirty = true;
    }
  }

  // ---------- intern ----------
  _save(b) {
    b.saved = b.parts.map((part) => {
      if (part.index !== undefined) {
        const matrix = new THREE.Matrix4();
        part.mesh.getMatrixAt(part.index, matrix);
        return { part, matrix };
      }
      const { position, normal } = part.mesh.geometry.attributes;
      return { part, pos: position.array.slice(part.from * 3, part.to * 3), nrm: normal.array.slice(part.from * 3, part.to * 3) };
    });
  }

  // nur die geänderten Ecken an die Grafikkarte schicken
  _upload({ mesh, from, to }) {
    for (const a of [mesh.geometry.attributes.position, mesh.geometry.attributes.normal]) {
      a.addUpdateRange(from * 3, (to - from) * 3);
      a.needsUpdate = true;
    }
  }

  /** jede Ecke eines Dings verschieben: fn(p, n) ändert Lage und Normale */
  _map(b, fn) {
    for (const part of b.parts) {
      const P = part.mesh.geometry.attributes.position.array, N = part.mesh.geometry.attributes.normal.array;
      for (let i = part.from * 3; i < part.to * 3; i += 3) {
        _p.set(P[i], P[i + 1], P[i + 2]);
        _v.set(N[i], N[i + 1], N[i + 2]);
        fn(_p, _v);
        P[i] = _p.x; P[i + 1] = _p.y; P[i + 2] = _p.z;
        N[i] = _v.x; N[i + 1] = _v.y; N[i + 2] = _v.z;
      }
      this._upload(part);
    }
  }

  // Mauerstück: ein flacher, etwas breiterer Haufen, an den Ecken verschieden hoch
  _rubble(b) {
    const low = b.kind === 'fence' ? 0.05 : b.kind === 'straw' ? 0.16 : 0.13;
    const wide = b.kind === 'fence' ? 0.5 : 0.35;
    this._map(b, (p) => {
      const e = Math.sin(p.x * 12.9 + p.z * 78.2) * 43758.5;
      const j = e - Math.floor(e);
      const top = Math.min(1, p.y / Math.max(0.1, b.h));
      const sx = Math.sign(p.x - b.x), sz = Math.sign(p.z - b.z);
      // unten breiter als oben, in Fahrtrichtung verstreut
      const out = wide * (1.1 - top) * (0.5 + j * 0.8);
      p.x += (b.hx < b.hz ? sx * out : 0) + b.dx * wide * top;
      p.z += (b.hz <= b.hx ? sz * out : 0) + b.dz * wide * top;
      p.y = top * (low + low * 1.3 * j);
    });
  }

  _crushProp(b) {
    for (const { mesh, index } of b.parts) {
      mesh.getMatrixAt(index, _m);
      // um den Boden platt drücken und etwas in die Breite
      const k = 0.07;
      const e = _m.elements;
      for (let c = 0; c < 4; c++) {
        e[c * 4 + 1] = c === 3 ? 0.02 + (e[13] - b.y) * k : e[c * 4 + 1] * k;
        if (c < 3) {
          e[c * 4] *= 1.12;
          e[c * 4 + 2] *= 1.12;
        }
      }
      mesh.setMatrixAt(index, _m);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // Baum aus den großen Meshes lösen: eigenes Mesh um den Fuß des Stamms, im großen auf einen Punkt zusammengezogen
  _startFall(b) {
    const [deg, time] = FALL[b.tree] || FALL.olive;
    const axis = new THREE.Vector3(b.dz, 0, -b.dx);
    const fall = { b, pivot: null, axis, angle: (deg * Math.PI) / 180, time, t: 0, hit: false };
    this.falling.push(fall);
    if (b.pose) return;
    const pivot = (fall.pivot = new THREE.Group());
    pivot.position.set(b.x, 0, b.z);
    b.saved.forEach(({ part, pos, nrm }) => {
      const src = part.mesh.geometry;
      const g = new THREE.BufferGeometry();
      const local = pos.slice();
      for (let i = 0; i < local.length; i += 3) {
        local[i] -= b.x;
        local[i + 2] -= b.z;
      }
      g.setAttribute('position', new THREE.BufferAttribute(local, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(src.attributes.uv.array.slice(part.from * 2, part.to * 2), 2));
      g.setAttribute('color', new THREE.BufferAttribute(src.attributes.color.array.slice(part.from * 3, part.to * 3), 3));
      const idx = src.index.array.slice(part.i0, part.i1);
      for (let i = 0; i < idx.length; i++) idx[i] -= part.from;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const mesh = new THREE.Mesh(g, part.mesh.material);
      mesh.customDepthMaterial = part.mesh.customDepthMaterial;
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      // die Krone kippt weit weg vom Fuß
      mesh.frustumCulled = false;
      pivot.add(mesh);
    });
    this._map(b, (p) => p.set(b.x, -3, b.z));
    this.group.add(pivot);
  }

  _endFall(f) {
    const b = f.b;
    _q.setFromAxisAngle(f.axis, f.angle);
    b.saved.forEach(({ part, pos, nrm }) => {
      const { position, normal } = part.mesh.geometry.attributes;
      for (let i = 0; i < pos.length; i += 3) {
        _p.set(pos[i] - b.x, pos[i + 1], pos[i + 2] - b.z).applyQuaternion(_q);
        // Zweige, die im Boden steckten, liegen platt darauf
        position.array.set([_p.x + b.x, Math.max(0.03 + (i % 7) * 0.012, _p.y), _p.z + b.z], part.from * 3 + i);
        _v.set(nrm[i], nrm[i + 1], nrm[i + 2]).applyQuaternion(_q);
        normal.array.set([_v.x, _v.y, _v.z], part.from * 3 + i);
      }
      this._upload(part);
      // der Baum liegt vielleicht über den Rand seines Gebiets hinaus: Hülle für die Kamera vergrößern
      const s = part.mesh.geometry.boundingSphere;
      _s.set(b.x, 0, b.z);
      if (s) s.radius = Math.max(s.radius, s.center.distanceTo(_s) + b.h + 2);
    });
    this._drop(f);
    this.shadowDirty = true;
  }

  _drop(f) {
    if (!f.pivot) return;
    this.group.remove(f.pivot);
    for (const m of f.pivot.children) m.geometry.dispose();
  }

  clear() {
    for (const f of this.falling) this._drop(f);
    this.falling.length = 0;
    this.list.length = 0;
  }
}
