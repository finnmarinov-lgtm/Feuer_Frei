import * as THREE from 'three';
import { acc, geometry } from './laub.js';

const CHUNK = 64;

/**
 * Viele kleine Pflanzen oder Steine in wenige große Meshes: pro Gebiet (64 x 64 m) eins je Material. Das spart
 * Aufrufe, und die Kamera lässt weg, was nicht im Bild ist. Merkt sich auch, welche Ecken zu welchem Ding gehören,
 * damit ein Panzer es umfahren kann (breakables.js).
 */
export class Gebiete {
  constructor(arena, mats) {
    this.arena = arena;
    this.mats = mats;
    this.chunks = new Map();
    this.pending = [];
    this.breakables = arena.map?.tanks ? arena.breakables : null;
  }

  /** Sammelstelle für Ecken ({ pos, nrm, uv, col, idx }) am Ort x, z */
  at(x, z, kind) {
    const key = `${kind}|${Math.floor(x / CHUNK)}|${Math.floor(z / CHUNK)}`;
    let o = this.chunks.get(key);
    if (!o) this.chunks.set(key, (o = Object.assign(acc(), { kind })));
    return o;
  }

  /** vor dem Bauen eines Dings aufrufen, das Ergebnis danach an add() geben */
  mark(x, z, kinds) {
    return kinds.map((kind) => {
      const o = this.at(x, z, kind);
      return { o, from: o.pos.length / 3, i0: o.idx.length };
    });
  }

  /** ein umwerfbares Ding (siehe Breakables.add), marks aus mark() */
  add(thing, marks) {
    const parts = marks.map((m) => ({ ...m, to: m.o.pos.length / 3, i1: m.o.idx.length })).filter((m) => m.to > m.from);
    this.pending.push({ ...thing, parts });
  }

  build() {
    const { arena, mats } = this;
    for (const o of this.chunks.values()) {
      if (!o.idx.length) continue;
      const m = mats[o.kind];
      const mesh = new THREE.Mesh(geometry(o), m);
      mesh.name = `Insel_${o.kind}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (m.alphaTest) {
        // Schatten mit Blattlücken (auch wenn die sparsame Grafik ein anderes Material zeigt)
        mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: m.map, alphaTest: 0.5, side: THREE.DoubleSide });
        arena.materials.push(mesh.customDepthMaterial);
      }
      arena.group.add(mesh);
      o.mesh = mesh;
    }
    if (!this.breakables) return;
    for (const b of this.pending) this.breakables.add({ ...b, parts: b.parts.map(({ o, from, to, i0, i1 }) => ({ mesh: o.mesh, from, to, i0, i1 })) });
  }
}
