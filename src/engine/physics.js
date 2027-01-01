import RAPIER from '@dimforge/rapier3d-compat';
import { TICK } from '../config.js';

// STAIR: sichtbare Treppenstufen, nur für Kugeln und Granaten
// CLIP: unsichtbare Rampen über den Treppen, nur für den Spieler
// OTHER: Körper des Gegners im 1 gegen 1 (Kugeln treffen ihn über eigene Trefferzonen)
// TANK: Hülle der Panzer (game/tank.js); sie fährt herum, das Wegenetz der KI kennt sie deshalb nicht
export const GROUP = { WORLD: 0x0001, PLAYER: 0x0002, GRENADE: 0x0004, STAIR: 0x0008, CLIP: 0x0010, OTHER: 0x0020, TANK: 0x0040 };
export const groups = (member, filter) => ((member & 0xffff) << 16) | (filter & 0xffff);

const WORLD_ONLY = groups(0xffff, GROUP.WORLD | GROUP.STAIR | GROUP.TANK);
/** nur die feste Welt ohne Panzer (Boden unter dem Panzer, wo er hinpasst, Sicht auf den Panzer selbst) */
export const STATIC = groups(0xffff, GROUP.WORLD | GROUP.STAIR);
const NO_ROT = { x: 0, y: 0, z: 0, w: 1 };
/** alles Feste inklusive der unsichtbaren Rampen (für das Wegenetz der KI) */
export const SOLID = groups(0xffff, GROUP.WORLD | GROUP.STAIR | GROUP.CLIP);

// Hilfspunkte für blastReach
const _bc = { x: 0, y: 0, z: 0 }, _bp = { x: 0, y: 0, z: 0 }, _bq = { x: 0, y: 0, z: 0 };
const at = (o, x, y, z) => { o.x = x; o.y = y; o.z = z; return o; };

export class Physics {
  static async create() {
    await RAPIER.init();
    return new Physics();
  }

  constructor() {
    this.R = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = TICK;
    this.fixed = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.surfaces = new Map();
    // Collider der Panzer -> Panzer (game/tank.js)
    this.vehicles = new Map();
    // Collider der mobilen Deckungen -> Deckung (game/deckung.js)
    this.covers = null;
    this._ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  }

  _add(desc, surface, center, quat, member = GROUP.WORLD) {
    desc.setTranslation(center.x, center.y, center.z)
      .setCollisionGroups(groups(member, 0xffff))
      .setFriction(0.8);
    if (quat) desc.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
    const c = this.world.createCollider(desc, this.fixed);
    this.surfaces.set(c.handle, surface);
    return c;
  }

  addBox(center, half, surface, quat, member) {
    return this._add(this.R.ColliderDesc.cuboid(half.x, half.y, half.z), surface, center, quat, member);
  }

  addCylinder(center, halfHeight, radius, surface) {
    return this._add(this.R.ColliderDesc.cylinder(halfHeight, radius), surface, center);
  }

  /** konvexe Hülle um Punkte in Weltkoordinaten [x, y, z, x, y, z, ...] (Felsen); null, wenn es keine gibt */
  addHull(points, surface, member) {
    const desc = this.R.ColliderDesc.convexHull(new Float32Array(points));
    return desc ? this._add(desc, surface, { x: 0, y: 0, z: 0 }, null, member) : null;
  }

  /** Strahl gegen die feste Welt samt Panzern. dir muss normiert sein. tank: getroffener Panzer oder null. */
  raycast(origin, dir, maxDist, filter = WORLD_ONLY) {
    const r = this._ray;
    r.origin = { x: origin.x, y: origin.y, z: origin.z };
    r.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = this.world.castRayAndGetNormal(r, maxDist, true, undefined, filter);
    if (!hit) return null;
    return {
      distance: hit.timeOfImpact,
      normal: hit.normal,
      surface: this.surfaces.get(hit.collider.handle) || 'stone',
      tank: this.vehicles.get(hit.collider.handle) || null,
      cover: this.covers?.get(hit.collider.handle) || null,
    };
  }

  /** true, wenn zwischen a und b nichts Festes liegt */
  lineOfSight(a, b, filter) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return true;
    const hit = this.raycast(a, { x: dx / len, y: dy / len, z: dz / len }, len, filter);
    return !hit || hit.distance >= len - 0.05;
  }

  /**
   * Wie viel einer Druckwelle (Rakete) kommt bei einem Körper an? a: Mitte der Explosion, feet: Füße,
   * tall: Größe des Körpers. 1 = frei, 0.85 = halb gedeckt (Kopf oder Beine schauen hervor),
   * 0.7 = hinter kleiner Deckung (Kiste, Mäuerchen, kurzes Wandstück: die Welle kommt darüber oder
   * seitlich herum), 0 = hinter großen Wänden, unter Decken, im Haus.
   */
  blastReach(a, feet, tall = 1.83) {
    const c = at(_bc, feet.x, feet.y + Math.min(1, tall * 0.55), feet.z);
    if (this.lineOfSight(a, c)) return 1;
    if (this.lineOfSight(a, at(_bp, feet.x, feet.y + tall - 0.15, feet.z))
      || this.lineOfSight(a, at(_bp, feet.x, feet.y + 0.3, feet.z))) return 0.85;
    // darüber hinweg: hoch, hinüber, herunter (höchstens gut 2 m über den Füßen, also nur über niedrige Hindernisse)
    const top = Math.min(Math.max(a.y, c.y) + 0.9, feet.y + 2.2);
    if (this._clearPath(a, at(_bp, a.x, top, a.z), at(_bq, c.x, top, c.z), c)) return 0.7;
    // seitlich herum, 2 m neben der direkten Linie (nur um kurze Wandstücke)
    let dx = c.x - a.x, dz = c.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.3) {
      dx /= len;
      dz /= len;
      const y = Math.max(a.y, Math.min(c.y, a.y + 0.6));
      for (const s of [2, -2]) {
        if (this._clearPath(a, at(_bp, a.x - dz * s, y, a.z + dx * s), at(_bq, c.x - dz * s, c.y, c.z + dx * s), c)) return 0.7;
      }
    }
    return 0;
  }

  /** true, wenn der Weg a → p → q → b frei ist */
  _clearPath(a, p, q, b) {
    return this.lineOfSight(a, p) && this.lineOfSight(p, q) && this.lineOfSight(q, b);
  }

  /** prüft, ob eine Form an dieser Stelle (gedreht um rot) etwas Festes überlappt; nur: (Körper) => zählt er? */
  overlaps(shape, pos, filter = WORLD_ONLY, rot = NO_ROT, nur = undefined) {
    return !!this.world.intersectionWithShape(pos, rot, shape, undefined, filter, undefined, undefined, nur);
  }

  step() {
    this.world.step();
  }
}
