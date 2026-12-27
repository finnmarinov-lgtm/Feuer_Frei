import * as THREE from 'three';
import { KILLERS, TANK, TICK } from '../config.js';
import { flattenParts } from '../engine/merge.js';
import { GROUP, STATIC, groups } from '../engine/physics.js';
import { MAP } from '../world/map.js';

// Kampfpanzer auf der Insel (Battle Royale und Training, Finns Wunsch vom 11.12.2026: „vielleicht auch ein oder
// zwei Panzer, die man fahren kann“). Mit E steigt man ein und aus. W und S fahren vor und zurück, A und D drehen
// die Wanne (auch im Stand), die Maus zielt: Turm und Kanone drehen sich mit ihrer eigenen Geschwindigkeit zum
// Punkt unter dem Fadenkreuz, ein kleiner Kreis zeigt, wohin das Rohr gerade wirklich zeigt. Linksklick feuert
// eine Granate (fliegt schnell und fast gerade, explodiert wie eine Rakete, siehe weapons/rockets.js Typ
// 'panzer'), danach lädt er nach. Rechtsklick holt heran (Zielfernrohr am Turm), C gehalten sieht sich um.
// Kugeln richten wegen der Panzerung nur TANK.bullet aus, Explosionen den vollen Schaden. Zerstört brennt er aus
// und bleibt als Wrack stehen (im Training steht er nach TANK.respawn Sekunden wieder an seinem Platz), wer drin
// saß, wird herausgeschleudert und verletzt. Wer ihm beim Fahren im Weg steht, wird überrollt.
//
// Den Panzer gibt es nur im Spiel für sich allein (Training und Battle Royale gegen die KI auf der Insel), nichts
// davon geht übers Netz. Der eigene Körper sitzt so lange im Panzer (Füße in seiner Mitte, ohne Kollision): Radar,
// Zone und KI finden einen dort. Die KI sieht den Panzer selbst (bot.js _canSee), ihre Kugeln treffen seine Hülle
// und gehen in der Zone 'tank' an den Fahrer (teams.js _onHit), Explosionen kommen über game.blast hierher.
//
// Das Modell ist dem Leopard 2A6 nachgebaut (blender/fahrzeuge.py, seit 14.12.2026). Die Ketten laufen richtig:
// Je Seite liegen etwa 84 Kettenglieder auf dem Weg um Antriebsrad, Laufrollen, Leitrad und Stützrollen und
// wandern mit der wirklichen Fahrt weiter, die Räder drehen sich mit. Beim Lenken läuft die äußere Kette
// schneller, auf der Stelle laufen beide gegeneinander (Finns Wunsch: „die Ketten sollen sich richtig drehen“).

const DEG = Math.PI / 180;
// Hülle für Kugeln, Granaten und Figuren (halbe Maße): Wanne mit Ketten und darüber der Turm (dreht sich nicht
// mit, er ist ungefähr so lang wie breit)
const HULL = { x: 1.85, y: 0.74, z: 3.8, cy: 0.86 };
const TOP = { x: 1.6, y: 0.45, z: 2.3, cy: 2.05 };
// für das eigene Fahren etwas kleiner und erst ab 0,5 m über dem Boden (über Kanten und Steine fährt er drüber)
const BODY = { x: 1.66, y: 0.55, z: 3.6, cy: 1.05 };
// Abstand von der Hülle, aus dem man einsteigen kann
const REACH = 1.6;
const PIVOT = 2.7;
const CAM_BACK = 10.5;
const CAM_UP = 2.4;
const FOV = 75;
const FOV_SIGHT = 24;
const RANGE = 400;
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Vector3();
const _o = new THREE.Vector3();
const _p = new THREE.Vector3();
const _ao = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _mat = new THREE.Matrix4();
const _hits = [];

// Laufwerk: Mitte der Kettenglieder 3 cm außerhalb der Räder, Teilung wie beim Leopard 2 (18,4 cm); der Weg der
// Kette ist in Schritten von etwa 1 cm vorberechnet. Weiter weg als GEAR_FAR stehen die Glieder still (man sähe
// sie dort ohnehin nicht laufen), der Weg wird trotzdem mitgezählt.
const TRACK_OUT = 0.03;
const PITCH = 0.184;
const STEP = 0.01;
const GEAR_FAR = 140;
// Die Lage der Glieder und Räder steht in drei Puffern, die sich Bild für Bild abwechseln: Schreibt man in den
// Puffer, den die Grafikkarte gerade noch liest, wartet der Browser auf sie (auf einem Intel-Chip kostete das
// beim Fahren ein Viertel der Bilder pro Sekunde, gemessen am 14.12.2026).
const GEAR_BUFFERS = 3;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const dirOf = (out, pitch, yaw) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
// höchstens step weiter in Richtung want (Winkel)
const turnTo = (a, want, step) => a + clamp(wrap(want - a), -step, step);

/** Vorlage des Laufwerks: ein Knoten des Modells (im Ursprung) wird eine Geometrie mit einem Material */
function bakeTemplate(model, name) {
  const o = model.getObjectByName(name);
  if (!o) return null;
  _mat.copy(model.matrixWorld).invert().multiply(o.matrixWorld);
  o.removeFromParent();
  _mat.decompose(o.position, o.quaternion, o.scale);
  const grp = new THREE.Group();
  grp.add(o);
  flattenParts(grp);
  const mesh = grp.children.find((k) => k.isMesh);
  return mesh ? { geometry: mesh.geometry, material: mesh.material } : null;
}

/**
 * Laufwerk aus dem Modell holen, bevor der Rest zusammengefasst wird: die Vorlagen (Kettenglied, Laufrolle,
 * Leitrad, Antriebsrad) und wo die Räder der rechten Seite sitzen (Platzhalter, Größe = Radius). Im Raum des
 * Modells: x nach rechts, y nach oben, z nach hinten. Ohne Laufwerk im Modell: null.
 */
function gearOf(model) {
  model.updateWorldMatrix(true, true);
  const inv = model.matrixWorld.clone().invert();
  const mark = (name) => {
    const o = model.getObjectByName(name);
    if (!o) return null;
    _mat.multiplyMatrices(inv, o.matrixWorld).decompose(_p, _q, _v);
    o.removeFromParent();
    return { x: _p.x, y: _p.y, z: _p.z, r: _v.x };
  };
  const list = (prefix) => {
    const out = [];
    for (;;) {
      const w = mark(prefix + out.length);
      if (!w) return out;
      out.push(w);
    }
  };
  const road = list('GearRoad');
  const back = list('GearReturn');
  const idler = mark('GearIdler');
  const sprocket = mark('GearSprocket');
  const tpl = {
    link: bakeTemplate(model, 'TplLink'),
    road: bakeTemplate(model, 'TplRoad'),
    idler: bakeTemplate(model, 'TplIdler'),
    sprocket: bakeTemplate(model, 'TplSprocket'),
  };
  if (!road.length || !idler || !sprocket || Object.values(tpl).some((v) => !v)) return null;
  const path = beltPath([...road, ...back, idler, sprocket].map((w) => ({ z: w.z, y: w.y, r: w.r + TRACK_OUT })));
  return { x: road[0].x, road, idler, sprocket, tpl, path, n: Math.round(path.length / PITCH) };
}

/**
 * Weg der Kette außen um die Räder (Kreise mit z, y, r), in der Seitenansicht gegen den Uhrzeigersinn mit z nach
 * rechts und y nach oben: unten läuft er nach hinten, so wie die Kette bei Vorwärtsfahrt unter dem Panzer. Liefert
 * Punkte im gleichen Abstand (step): Lage (z, y) und die Drehung um x, die ein Kettenglied mit der Außenseite nach
 * außen legt (als Kosinus c und Sinus s).
 */
function beltPath(circles) {
  // die Kreise als dichte Punkte, darum die konvexe Hülle (Andrew): erst die untere Hälfte, dann die obere zurück
  const pts = [];
  for (const c of circles) {
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      pts.push([c.z + c.r * Math.cos(a), c.y + c.r * Math.sin(a)]);
    }
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  const hull = [...half(pts), ...half([...pts].reverse())];
  const m = hull.length;
  const acc = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = hull[i], b = hull[(i + 1) % m];
    acc[i + 1] = acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = acc[m];
  const count = Math.ceil(length / STEP);
  const step = length / count;
  const z = new Float32Array(count), y = new Float32Array(count);
  for (let i = 0, j = 0; i < count; i++) {
    const u = i * step;
    while (acc[j + 1] < u) j++;
    const a = hull[j], b = hull[(j + 1) % m];
    const f = (u - acc[j]) / Math.max(1e-9, acc[j + 1] - acc[j]);
    z[i] = a[0] + (b[0] - a[0]) * f;
    y[i] = a[1] + (b[1] - a[1]) * f;
  }
  // Richtung aus den Nachbarn 4 cm davor und dahinter (glättet die Ecken der Hülle); außen liegt rechts der
  // Laufrichtung, und die Drehung um x bringt die Außenseite des Glieds (+y) dorthin
  const c = new Float32Array(count), s = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = (i - 4 + count) % count, b = (i + 4) % count;
    const tz = z[b] - z[a], ty = y[b] - y[a];
    const l = Math.hypot(tz, ty) || 1;
    c[i] = -tz / l;
    s[i] = ty / l;
  }
  return { length, count, step, z, y, c, s };
}

// Lage mit einer Drehung um x (Kettenglieder und Räder) direkt in die Matrix eines Exemplars
function setRotX(arr, i, x, y, z, c, s) {
  const o = i * 16;
  arr[o] = 1; arr[o + 1] = 0; arr[o + 2] = 0; arr[o + 3] = 0;
  arr[o + 4] = 0; arr[o + 5] = c; arr[o + 6] = s; arr[o + 7] = 0;
  arr[o + 8] = 0; arr[o + 9] = -s; arr[o + 10] = c; arr[o + 11] = 0;
  arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
}

/**
 * Modell: Wanne, Turm und Kanone je ein Zeichenaufruf; Turm und Kanone bleiben beweglich. Das Laufwerk (gear)
 * kommt vorher heraus, jeder Panzer bekommt dafür eigene InstancedMeshes (siehe Tanks._tracks).
 */
function tankModel(src) {
  const model = src.clone();
  const gear = gearOf(model);
  const turret = model.getObjectByName('Turret');
  const gun = model.getObjectByName('Gun');
  // Teile eines Gelenks zu einem Mesh zusammenfassen (in seinem eigenen Raum), die Gelenke darin bleiben
  const flat = (node, keep) => {
    const grp = new THREE.Group();
    for (const k of [...node.children]) if (!keep.includes(k.name)) grp.add(k);
    flattenParts(grp);
    for (const k of [...grp.children]) node.add(k);
  };
  flat(gun, ['Muzzle']);
  flat(turret, ['Gun']);
  // flattenParts leert die Knoten, die es behält: den Turm samt Kanone vorher abnehmen und danach wieder anhängen
  const kids = [...turret.children];
  for (const k of kids) k.removeFromParent();
  flattenParts(model, [], ['Turret', 'Smoke']);
  const t = model.getObjectByName('Turret');
  for (const k of kids) t.add(k);
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  const root = new THREE.Group();
  root.name = 'Panzer';
  root.rotation.order = 'YXZ';
  root.add(model);
  return { root, gear };
}

/** bewegliche Teile eines Exemplars */
function partsOf(root) {
  const gun = root.getObjectByName('Gun');
  return {
    turret: root.getObjectByName('Turret'),
    gun,
    // das Rohr fährt beim Schuss zurück
    barrel: gun?.children.find((k) => k.isMesh) || null,
    muzzle: root.getObjectByName('Muzzle'),
    smoke: root.getObjectByName('Smoke'),
  };
}

// ausgebrannt: alle Teile dunkel und stumpf
let burntMat = null;
function burnt() {
  burntMat ||= new THREE.MeshStandardMaterial({ color: 0x161512, roughness: 0.95, metalness: 0.15 });
  return burntMat;
}

export class Tanks {
  constructor(game) {
    this.g = game;
    this.template = null;
    this.gear = null;
    this._probe = null;
    this.list = [];
    // der Panzer, den man fährt, und der, in den man einsteigen könnte
    this.mine = null;
    this.near = null;
    this.aimYaw = 0;
    this.aimPitch = 0;
    this.sight = 0;
    this.hitT = 0;
    this.fireT = 0;
    this.t = 0;
    this.engine = null;
    // Punkt unter dem Fadenkreuz und Punkt, auf den das Rohr gerade zeigt
    this.aim = new THREE.Vector3();
    this.gunAim = new THREE.Vector3();
    this.moveShape = null;
    this.exitShape = null;
  }

  get driving() {
    return this.mine !== null;
  }

  /** Hinweis „Panzer fahren“ (ammo.js update) */
  get prompt() {
    return this.mine === null && this.near !== null;
  }

  // ---------- Karte ----------
  /** Modell und Laufwerk einmal vorbereiten */
  _prepare() {
    if (this.template || !this.g.assets.models.panzer) return;
    const { root, gear } = tankModel(this.g.assets.models.panzer);
    this.template = root;
    this.gear = gear;
  }

  /** für die Shader-Vorübersetzung (game.precompile): Kettenglieder als InstancedMesh, heil und ausgebrannt */
  get probe() {
    this._prepare();
    if (!this.gear) return null;
    if (!this._probe) {
      const { geometry, material } = this.gear.tpl.link;
      this._probe = new THREE.Group();
      for (const m of [material, burnt()]) {
        const mesh = new THREE.InstancedMesh(geometry, m, 1);
        mesh.castShadow = mesh.receiveShadow = true;
        this._probe.add(mesh);
      }
    }
    return this._probe;
  }

  /** neue Karte: Panzer auf ihre Plätze (MAP.tanks), sonst keine */
  build() {
    this.clear();
    if (!MAP.tanks?.length) return;
    // der gefällte Baum schlägt auf
    this.g.arena.breakables.onLand = (b) => {
      this.g.audio.play('treeLand', { position: _c.set(b.x + b.dx * b.h * 0.6, 0.5, b.z + b.dz * b.h * 0.6) });
      this.g.shake(Math.max(0, 0.25 - this.g.camera.position.distanceTo(_c) / 120));
    };
    this._prepare();
    if (!this.template) return;
    const R = this.g.physics.R;
    this.moveShape ||= new R.Cuboid(BODY.x, BODY.y, BODY.z);
    this.exitShape ||= new R.Capsule(0.5, 0.42);
    for (const [x, z, yaw] of MAP.tanks) this.list.push(this._make(x, z, yaw));
  }

  _make(x, z, yaw) {
    const g = this.g;
    const physics = g.physics;
    const R = physics.R;
    const root = this.template.clone();
    g.scene.add(root);
    const body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0, z));
    const t = {
      root, parts: partsOf(root), home: { x, z, yaw }, body, colliders: [],
      pos: new THREE.Vector3(x, 0, z), prev: new THREE.Vector3(x, 0, z), yaw, prevYaw: yaw, pitch: 0, roll: 0,
      speed: 0, turret: 0, gun: 0, hp: TANK.hp, wreck: false, respawnT: 0, reload: 0, driver: null,
      smokeT: 0, dustT: 0, fire: null, kick: 0, gear: this._tracks(root),
    };
    for (const h of [HULL, TOP]) {
      const c = physics.world.createCollider(R.ColliderDesc.cuboid(h.x, h.y, h.z).setTranslation(0, h.cy, 0)
        .setCollisionGroups(groups(GROUP.TANK, 0xffff)).setFriction(0.8), body);
      physics.surfaces.set(c.handle, 'tank');
      physics.vehicles.set(c.handle, t);
      t.colliders.push(c);
    }
    this._settle(t, 0);
    this._sync(t, true);
    this._place(t, t.pos, t.yaw);
    return t;
  }

  /** alle Panzer weg (andere Karte) */
  clear() {
    this.leave(true);
    const physics = this.g.physics;
    for (const t of this.list) {
      this.g.scene.remove(t.root);
      if (t.gear) for (const m of t.gear.meshes) m.dispose();
      for (const c of t.colliders) {
        physics.surfaces.delete(c.handle);
        physics.vehicles.delete(c.handle);
      }
      physics.world.removeRigidBody(t.body);
      t.fire?.stop();
    }
    this.list = [];
    this.near = null;
  }

  /** neue Partie, Ende der Partie: aussteigen, alle wieder heil an ihren Plätzen */
  reset() {
    this.leave(true);
    // umgefahrene Bäume und Mauern stehen wieder
    this.g.arena.breakables.restore();
    for (const t of this.list) this._respawn(t);
  }

  _respawn(t) {
    t.pos.set(t.home.x, 0, t.home.z);
    t.prev.copy(t.pos);
    t.yaw = t.prevYaw = t.home.yaw;
    t.speed = t.turret = t.gun = t.reload = t.kick = 0;
    t.hp = TANK.hp;
    t.respawnT = 0;
    t.driver = null;
    if (t.wreck) {
      t.wreck = false;
      t.root.traverse((o) => {
        if (o.isMesh && o.userData.mat) o.material = o.userData.mat;
      });
    }
    t.fire?.stop();
    t.fire = null;
    this._settle(t, 0);
    this._sync(t, true);
    this._place(t, t.pos, t.yaw);
  }

  // ---------- Laufwerk ----------
  /** Kettenglieder und Räder eines Panzers: je Vorlage ein InstancedMesh für beide Seiten */
  _tracks(root) {
    const gear = this.gear;
    if (!gear) return null;
    const bufs = [];
    const make = (name, tpl, count, shadow) => {
      const m = new THREE.InstancedMesh(tpl.geometry, tpl.material, count);
      m.name = name;
      const list = [m.instanceMatrix];
      for (let i = 1; i < GEAR_BUFFERS; i++) list.push(new THREE.InstancedBufferAttribute(new Float32Array(count * 16), 16));
      for (const b of list) b.setUsage(THREE.DynamicDrawUsage);
      bufs.push(list);
      // die Räder werfen keinen eigenen Schatten (sie liegen im Schatten der Wanne)
      m.castShadow = shadow;
      m.receiveShadow = true;
      root.add(m);
      return m;
    };
    const gr = {
      links: make('Kette', gear.tpl.link, gear.n * 2, true),
      road: make('Laufrollen', gear.tpl.road, gear.road.length * 2, false),
      idler: make('Leitraeder', gear.tpl.idler, 2, false),
      sprocket: make('Antriebsraeder', gear.tpl.sprocket, 2, false),
      // Weg der linken und der rechten Kette (m), bei Vorwärtsfahrt wachsend
      off: [0, 0],
      dirty: false,
      bufs,
      buf: 0,
    };
    gr.meshes = [gr.links, gr.road, gr.idler, gr.sprocket];
    this._placeGear(gr);
    for (const m of gr.meshes) m.computeBoundingSphere();
    return gr;
  }

  /**
   * Ketten und Räder laufen mit der wirklichen Fahrt aus dem letzten Simulationsschritt (steht er an einer Wand,
   * stehen sie auch): beim Drehen die äußere Kette schneller, auf der Stelle beide gegeneinander.
   */
  _runGear(t, dt) {
    const gr = t.gear;
    if (!gr) return;
    const sy = Math.sin(t.yaw), cy = Math.cos(t.yaw);
    const v = (-(t.pos.x - t.prev.x) * sy - (t.pos.z - t.prev.z) * cy) / TICK;
    // positiv: links herum, dann läuft die rechte Kette (x > 0) schneller
    const w = wrap(t.yaw - t.prevYaw) / TICK;
    if (Math.abs(v) > 0.01 || Math.abs(w) > 0.002) {
      gr.off[0] += (v - w * this.gear.x) * dt;
      gr.off[1] += (v + w * this.gear.x) * dt;
      gr.dirty = true;
    }
    if (!gr.dirty || t.root.position.distanceToSquared(this.g.camera.position) > GEAR_FAR * GEAR_FAR) return;
    gr.dirty = false;
    this._placeGear(gr);
  }

  /** Kettenglieder auf ihren Weg und die Räder in ihre Drehung (Abrollen: Winkel = Weg / Radius) */
  _placeGear(gr) {
    const gear = this.gear;
    const { path, n } = gear;
    const L = path.length, pitch = L / n, step = path.step, count = path.count;
    // in den nächsten der drei Puffer schreiben und ihn den Meshes geben
    gr.buf = (gr.buf + 1) % GEAR_BUFFERS;
    gr.meshes.forEach((m, k) => {
      m.instanceMatrix = gr.bufs[k][gr.buf];
      m.instanceMatrix.needsUpdate = true;
    });
    const links = gr.links.instanceMatrix.array;
    const road = gr.road.instanceMatrix.array;
    let li = 0, ri = 0;
    for (let side = 0; side < 2; side++) {
      const x = side ? gear.x : -gear.x;
      const off = gr.off[side];
      const base = ((off % L) + L) % L;
      for (let i = 0; i < n; i++) {
        let u = base + i * pitch;
        if (u >= L) u -= L;
        const k = u / step;
        let i0 = Math.floor(k);
        const f = k - i0;
        if (i0 >= count) i0 -= count;
        const i1 = i0 + 1 < count ? i0 + 1 : 0;
        setRotX(links, li++, x,
          path.y[i0] + (path.y[i1] - path.y[i0]) * f, path.z[i0] + (path.z[i1] - path.z[i0]) * f,
          path.c[i0] + (path.c[i1] - path.c[i0]) * f, path.s[i0] + (path.s[i1] - path.s[i0]) * f);
      }
      // unten läuft die Kette nach hinten: die Räder drehen sich dabei rückwärts um x
      for (const w of gear.road) setRotX(road, ri++, x, w.y, w.z, Math.cos(-off / w.r), Math.sin(-off / w.r));
      const { idler, sprocket } = gear;
      setRotX(gr.idler.instanceMatrix.array, side, x, idler.y, idler.z, Math.cos(-off / idler.r), Math.sin(-off / idler.r));
      setRotX(gr.sprocket.instanceMatrix.array, side, x, sprocket.y, sprocket.z, Math.cos(-off / sprocket.r), Math.sin(-off / sprocket.r));
    }
  }

  // ---------- Einsteigen und Aussteigen ----------
  enter(t) {
    const g = this.g;
    const p = g.player;
    this.mine = t;
    this.near = null;
    t.driver = g.myKey;
    t.speed = 0;
    this.aimYaw = t.yaw + t.turret;
    this.aimPitch = -0.06;
    this.sight = 0;
    this.t = 0;
    this.hitT = this.fireT = 0;
    this.turnV = this.spin = 0;
    // der Körper sitzt im Panzer: keine Kollision, Füße in der Mitte
    p.collider.setEnabled(false);
    p.vel.set(0, 0, 0);
    p.feet.copy(t.pos);
    p.prevFeet.copy(t.pos);
    g.weapons.ads = 0;
    g.weapons.adsToggled = false;
    g.airstrikes.cancel();
    if (g.buyMenu.open) g.closeBuyMenu();
    this.engine = g.audio.loop('tank');
    g.audio.play('tankHatch', { position: t.pos });
    document.body.classList.add('tank');
    g.hud.message('Du fährst den Panzer', g.input.touch ? 'Stick fährt · Wischen zielt · Feuerknopf schießt' : 'Maus zielt · Linksklick feuert', 2.6);
  }

  /** aussteigen (silent: ohne Klang, etwa weil man gestorben ist oder die Partie endet) */
  leave(silent = false) {
    const t = this.mine;
    if (!t) return;
    const g = this.g;
    const p = g.player;
    this.mine = null;
    t.driver = null;
    t.speed = 0;
    this.engine?.stop();
    this.engine = null;
    document.body.classList.remove('tank');
    g.hud.tank(null);
    const spot = this._exitSpot(t);
    p.feet.copy(spot);
    p.prevFeet.copy(spot);
    p.vel.set(0, 0, 0);
    p._syncCollider();
    p.collider.setEnabled(true);
    p.yaw = this.aimYaw;
    p.pitch = clamp(this.aimPitch, -1.2, 1.2);
    t.root.visible = true;
    if (!silent) g.audio.play('tankHatch', { position: spot });
  }

  // Platz neben dem Panzer: links, rechts, hinten, vorne (wo frei ist), sonst oben drauf
  _exitSpot(t) {
    const physics = this.g.physics;
    const cy = Math.cos(t.yaw), sy = Math.sin(t.yaw);
    for (const [r, f] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const dr = r * (HULL.x + 0.95), df = f * (HULL.z + 0.95);
      const x = t.pos.x - sy * df + cy * dr, z = t.pos.z - cy * df - sy * dr;
      _o.set(x, t.pos.y + 0.98, z);
      if (!physics.overlaps(this.exitShape, _o) && this._onMap(x, z)) return _o.set(x, t.pos.y + 0.05, z);
    }
    return _o.set(t.pos.x, t.pos.y + 2.6, t.pos.z);
  }

  // ---------- Simulation ----------
  /** pro Simulationsschritt (nach den Beutekisten, die gehen bei E vor; vor der Munitionskiste) */
  tick(dt, input) {
    if (!this.list.length) return;
    for (const t of this.list) {
      t.prev.copy(t.pos);
      t.prevYaw = t.yaw;
      if (t.respawnT > 0) {
        t.respawnT -= dt;
        if (t.respawnT <= 0) this._respawn(t);
      }
    }
    const t = this.mine;
    if (t) {
      if (!this.g.player.alive) this.leave(true);
      else this._drive(t, dt, input);
      return;
    }
    this._findNear();
    if (this.near && input.consume('use')) this.enter(this.near);
  }

  _findNear() {
    const g = this.g;
    const p = g.player;
    const m = g.match;
    this.near = null;
    if (!p.alive || p.busy || g.piloting || g.nuke.cine || m.spectator || m.phase !== 'live' || g.state !== 'playing') return;
    for (const t of this.list) {
      if (t.wreck || Math.abs(p.feet.y - t.pos.y) > 2.6) continue;
      if (this._edge(t, p.feet) < REACH) {
        this.near = t;
        return;
      }
    }
  }

  _drive(t, dt, input) {
    const g = this.g;
    const p = g.player;
    this.t += dt;
    this.hitT = Math.max(0, this.hitT - dt);
    this.fireT = Math.max(0, this.fireT - dt);
    t.reload = Math.max(0, t.reload - dt);
    let fwd = 0, turn = 0, fire = false;
    const live = g.state === 'playing' && g.match.phase === 'live';
    if (live) {
      // Tastatur und Stick (Touch) zusammen
      fwd = (input.isDown('forward') ? 1 : 0) - (input.isDown('back') ? 1 : 0) + input.moveY;
      turn = (input.isDown('left') ? 1 : 0) - (input.isDown('right') ? 1 : 0) - input.moveX;
      fire = input.fire;
      // aussteigen erst, wenn er fast steht
      if (input.consume('use')) {
        if (Math.abs(t.speed) < 2) {
          this.leave();
          return;
        }
        g.hud.message('Erst anhalten', 'Aussteigen geht nur, wenn der Panzer fast steht', 1.2);
      }
    }
    this.sight = clamp(this.sight + (live && input.alt ? dt : -dt) * 5, 0, 1);
    this._move(t, dt, clamp(fwd, -1, 1), clamp(turn, -1, 1));
    // Turm und Kanone zum Punkt unter dem Fadenkreuz
    this._aimPoint(this.aim, t, t.pos);
    const dx = this.aim.x - t.pos.x, dz = this.aim.z - t.pos.z;
    const before = t.turret;
    t.turret = wrap(turnTo(t.turret, Math.atan2(-dx, -dz) - t.yaw, TANK.turretSpeed * dt));
    // wie schnell er sich dreht (0 bis 1), für den Klang des Turmantriebs
    this.turnV += (Math.abs(wrap(t.turret - before)) / (TANK.turretSpeed * dt) - this.turnV) * 0.3;
    this.spin = Math.abs(clamp(turn, -1, 1));
    // Höhe vom Drehpunkt der Kanone aus (knapp 2 m über dem Boden), die Neigung der Wanne abgezogen
    const lean = t.pitch * Math.cos(t.turret) - t.roll * Math.sin(t.turret);
    const want = Math.atan2(this.aim.y - (t.pos.y + 1.95), Math.max(1, Math.hypot(dx, dz))) - lean;
    t.gun = clamp(turnTo(t.gun, want, TANK.gunSpeed * dt), TANK.gunMin * DEG, TANK.gunMax * DEG);
    this._sync(t, false);
    this._place(t, t.pos, t.yaw);
    if (fire && t.reload <= 0 && !g.match.fireBlocked) this._fire(t);
    this._crush(t);
    // der Körper fährt mit (Radar, Zone, KI), der Blick zeigt dorthin, wohin man zielt
    p.feet.copy(t.pos);
    p.prevFeet.copy(t.pos);
    p.vel.set(0, 0, 0);
    p.yaw = this.aimYaw;
  }

  // Fahren: Gas, Bremse und Ausrollen; drehen und fahren nur dorthin, wo frei ist (sonst an der Wand entlang)
  _move(t, dt, fwd, turn) {
    const want = fwd > 0 ? fwd * TANK.speed : fwd * TANK.reverse;
    const braking = t.speed !== 0 && (want === 0 || Math.sign(want) !== Math.sign(t.speed));
    const a = (braking ? TANK.brake : TANK.accel) * dt;
    t.speed += clamp(want - t.speed, -a, a);
    // im Stand dreht er auf der Stelle, schnell etwas langsamer; der Turm hält dabei seine Richtung (stabilisiert)
    const rate = TANK.turn * (1 - 0.35 * clamp(Math.abs(t.speed) / TANK.speed, 0, 1));
    const yaw = t.yaw + turn * rate * dt;
    // was dabei im Weg steht, wird umgefahren (Bäume, Mauern, Kisten, Zäune, Büsche)
    if (turn) this._plow(t, t.pos.x, t.pos.z, yaw, 0);
    if (turn && this._free(t, t.pos.x, t.pos.z, yaw)) {
      t.turret = wrap(t.turret - (yaw - t.yaw));
      t.yaw = wrap(yaw);
    }
    const step = t.speed * dt;
    if (step) {
      const fx = -Math.sin(t.yaw) * step, fz = -Math.cos(t.yaw) * step;
      this._plow(t, t.pos.x + fx, t.pos.z + fz, t.yaw, Math.sign(step));
      if (this._free(t, t.pos.x + fx, t.pos.z + fz, t.yaw)) {
        t.pos.x += fx;
        t.pos.z += fz;
      } else if (Math.abs(fx) > 0.002 && this._free(t, t.pos.x + fx, t.pos.z, t.yaw)) {
        t.pos.x += fx;
        t.speed *= 1 - 2 * dt;
      } else if (Math.abs(fz) > 0.002 && this._free(t, t.pos.x, t.pos.z + fz, t.yaw)) {
        t.pos.z += fz;
        t.speed *= 1 - 2 * dt;
      } else {
        if (Math.abs(t.speed) > 3) {
          this.g.audio.play('tankBump', { position: t.pos });
          this.g.shake(0.25);
        }
        t.speed = 0;
      }
    }
    this._settle(t, dt);
  }

  /** Umfahren: alles Umwerfbare an dieser Stelle fällt in Fahrtrichtung (dir: 1 vor, -1 zurück, 0 beim Drehen) */
  _plow(t, x, z, yaw, dir) {
    const br = this.g.arena.breakables;
    for (const b of br.touching(x, z, yaw, BODY.x + 0.14, BODY.z + 0.14, _hits)) {
      if (b.kind === 'prop' && this._carries(b)) continue;
      // beim Drehen und im Rückwärtsgang vom Panzer weg, sonst nach vorne
      let dx = -Math.sin(yaw) * dir, dz = -Math.cos(yaw) * dir;
      if (!dir) {
        dx = b.x - x;
        dz = b.z - z;
      }
      this._topple(b, dx, dz);
      const heavy = { tree: 0.72, wall: 0.8, sand: 0.88, prop: 0.94 }[b.kind] ?? 1;
      t.speed *= heavy;
      if (heavy < 0.9) this.g.shake(0.22);
    }
  }

  // liegt auf der Kiste eine Munitions- oder Beutekiste? Dann bleibt sie stehen
  _carries(b) {
    for (const l of [this.g.ammo.list, this.g.loot.list]) {
      for (const c of l || []) {
        const p = c.root?.position || c.pos || c;
        if (Math.abs(p.x - b.x) < b.hx + 0.3 && Math.abs(p.z - b.z) < b.hz + 0.3) return true;
      }
    }
    return false;
  }

  /** ein Ding umwerfen, mit Klang, Staub und Splittern */
  _topple(b, dx, dz) {
    const g = this.g;
    const br = g.arena.breakables;
    if (b.down) return;
    br.knock(b, dx, dz);
    // was darauf steht, geht mit (Kistenstapel)
    if (b.kind === 'prop') for (const o of br.list) if (!o.down && o.kind === 'prop' && o.y > b.y && Math.hypot(o.x - b.x, o.z - b.z) < 0.9) br.knock(o, dx, dz);
    const fx = g.effects;
    _c.set(b.x, (b.y || 0) + Math.min(1, b.h * 0.5), b.z);
    const near = g.camera.position.distanceTo(_c) < 90;
    if (b.kind === 'bush') {
      if (near) this._bits(_c, b, 8, [0.1, 0.16, 0.05]);
      g.audio.play('bushCrush', { position: _c });
      return;
    }
    const wood = b.kind === 'tree' || b.kind === 'fence' || b.surface === 'wood';
    g.audio.play(b.kind === 'tree' ? 'treeFall' : wood || b.kind === 'straw' ? 'woodBreak' : b.surface === 'metal' ? 'metalBreak' : 'wallBreak', { position: _c });
    if (!near) return;
    const col = wood ? [0.3, 0.2, 0.11] : b.kind === 'straw' ? [0.6, 0.48, 0.22] : b.kind === 'sand' ? [0.45, 0.38, 0.25] : [0.62, 0.55, 0.44];
    this._bits(_c, b, wood ? 12 : 18, col);
    if (b.kind === 'tree') return;
    for (let i = 0; i < 7; i++) {
      _o.set(b.x + (Math.random() - 0.5) * 2 * b.hx, 0.3 + Math.random() * 0.6, b.z + (Math.random() - 0.5) * 2 * b.hz);
      const k = 0.5 + Math.random() * 0.15;
      fx.dust.spawn(_o, _v.set((Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 1.6), {
        color: [k * 1.06, k, k * 0.88], life: 1.6, size0: 0.7, size1: 2.6, alpha: 0.4, drag: 1.6, gravity: -0.05,
      });
    }
  }

  // Splitter aus der Mitte, in Umfallrichtung geschleudert
  _bits(p, b, n, color) {
    for (let i = 0; i < n; i++) {
      _o.set(p.x + (Math.random() - 0.5) * 2 * b.hx, p.y + (Math.random() - 0.5) * 0.6, p.z + (Math.random() - 0.5) * 2 * b.hz);
      _v.set(b.dx * 2.5 + (Math.random() - 0.5) * 4, 1.5 + Math.random() * 3, b.dz * 2.5 + (Math.random() - 0.5) * 4);
      const k = 0.7 + Math.random() * 0.5;
      this.g.effects.chips.spawn(_o, _v, { color: [color[0] * k, color[1] * k, color[2] * k], life: 0.9 + Math.random() * 0.5, size0: 0.09 + Math.random() * 0.12, gravity: 9.8, drag: 0.4, spin: 9 });
    }
  }

  /** passt der Panzer an diese Stelle (feste Welt, der andere Panzer, nicht über den Rand der Insel)? */
  _free(t, x, z, yaw) {
    if (!this._onMap(x, z)) return false;
    // der Kasten neigt sich mit der Wanne (am Hang läge er sonst vorne im Boden)
    _q.setFromEuler(_e.set(t.pitch, yaw, t.roll, 'YXZ'));
    _o.set(0, BODY.cy, 0).applyQuaternion(_q);
    _o.x += x;
    _o.y += t.pos.y;
    _o.z += z;
    if (this.g.physics.overlaps(this.moveShape, _o, STATIC, _q)) return false;
    for (const o of this.list) {
      if (o !== t && Math.hypot(o.pos.x - x, o.pos.z - z) < 6.8) return false;
    }
    return true;
  }

  _onMap(x, z) {
    const b = MAP.bounds;
    return !b?.inside || b.inside(x * 1.06, z * 1.06);
  }

  // Höhe und Neigung aus vier Strahlen nach unten an den Ecken der Ketten (dt = 0: sofort, sonst weich)
  _settle(t, dt) {
    const physics = this.g.physics;
    const cy = Math.cos(t.yaw), sy = Math.sin(t.yaw);
    const h = (f, r) => {
      _o.set(t.pos.x - sy * f + cy * r, t.pos.y + 2.2, t.pos.z - cy * f - sy * r);
      const hit = physics.raycast(_o, DOWN, 5, STATIC);
      return hit ? _o.y - hit.distance : t.pos.y;
    };
    const fl = h(2.9, -1.45), fr = h(2.9, 1.45), bl = h(-2.9, -1.45), br = h(-2.9, 1.45);
    const y = Math.max((fl + fr + bl + br) / 4, Math.min(fl, fr, bl, br));
    const pitch = clamp(Math.atan2((fl + fr) / 2 - (bl + br) / 2, 5.8), -0.35, 0.35);
    const roll = clamp(Math.atan2((fr + br) / 2 - (fl + bl) / 2, 2.9), -0.35, 0.35);
    const k = dt ? 1 - Math.exp(-10 * dt) : 1;
    t.pos.y += (y - t.pos.y) * k;
    t.pitch += (pitch - t.pitch) * k;
    t.roll += (roll - t.roll) * k;
  }

  // Körper in der Physik nachführen (jump: sofort hinsetzen statt im nächsten Schritt hinbewegen)
  _sync(t, jump) {
    _q.setFromEuler(_e.set(t.pitch, t.yaw, t.roll, 'YXZ'));
    const pos = { x: t.pos.x, y: t.pos.y, z: t.pos.z };
    const rot = { x: _q.x, y: _q.y, z: _q.z, w: _q.w };
    if (jump) {
      t.body.setTranslation(pos, true);
      t.body.setRotation(rot, true);
    } else {
      t.body.setNextKinematicTranslation(pos);
      t.body.setNextKinematicRotation(rot);
    }
  }

  // ein Schuss: Granate aus der Mündung in Richtung des Rohrs
  _fire(t) {
    const g = this.g;
    const mz = t.parts.muzzle;
    if (!mz) return;
    mz.getWorldPosition(_m);
    // die Mündung zeigt entlang -Z (getWorldDirection liefert +Z)
    mz.getWorldDirection(_d).negate();
    g.rockets.fire('panzer', _m, _d, { owner: g.myKey });
    t.reload = TANK.reload;
    t.kick = 1;
    this.fireT = 0.35;
    g.match.onAttack?.();
    g.effects.muzzleFlash(_m);
    // Mündungsrauch vor dem Rohr
    for (let i = 0; i < 10; i++) {
      _v.copy(_d).multiplyScalar(2 + Math.random() * 5).add(_w.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5));
      const k = 0.55 + Math.random() * 0.2;
      g.effects.dust.spawn(_m, _v, { color: [k, k, k * 0.95], life: 1.6, size0: 0.6, size1: 3.2, alpha: 0.5, drag: 1.8, gravity: -0.1 });
    }
    g.audio.play('tankFire', { position: _m });
    g.shake(0.45);
  }

  // überrollen: wer bei Fahrt an der Hülle steht (die KI im Battle Royale)
  _crush(t) {
    if (Math.abs(t.speed) < TANK.crush) return;
    const m = this.g.match;
    const bots = m.squad?.bots;
    if (!bots) return;
    const now = this.g.time;
    for (const b of bots.values()) {
      const f = b.body.feet;
      if (!b.body.alive || (b.crushT ?? 0) > now || Math.abs(f.y - t.pos.y) > 1.5 || this._edge(t, f) > 0.45) continue;
      const r = m.remoteOf?.(b.key);
      if (!r) continue;
      b.crushT = now + 1;
      m.sendHit(500, 'body', KILLERS.panzer, _p.copy(f).setY(f.y + 1), r);
    }
  }

  // Punkt unter dem Fadenkreuz: Strahl aus der Kamera (ohne Panzer, sonst träfe er den eigenen Turm)
  _aimPoint(out, t, base) {
    const g = this.g;
    this._camPos(_ao, t, base);
    dirOf(_d, this.aimPitch, this.aimYaw);
    const world = g.physics.raycast(_ao, _d, RANGE, STATIC);
    let dist = world ? world.distance : RANGE;
    const hit = g.weapons._hitscan(_ao, _d, dist);
    if (hit) dist = hit.distance;
    return out.copy(_ao).addScaledVector(_d, dist);
  }

  // ---------- Schaden ----------
  /** Kugeln auf den eigenen Panzer: Die Panzerung schluckt das meiste. Liefert den Schaden am Panzer. */
  hurtMine(amount, by, weapon) {
    const t = this.mine;
    if (!t) return 0;
    const dealt = this.damage(t, amount * TANK.bullet, by, weapon);
    if (dealt > 0) this.g.audio.play('tankHit');
    return dealt;
  }

  damage(t, amount, by, weapon) {
    if (t.wreck || amount <= 0) return 0;
    const g = this.g;
    const dealt = Math.min(t.hp, amount);
    t.hp -= amount;
    if (t === this.mine) {
      this.hitT = 0.3;
      g.hud.hurt(Math.min(12, 2 + dealt / 10));
      const r = by && by !== g.myKey ? g.match.remoteOf?.(by) : null;
      if (r) g.hud.hitFrom(r.position);
    }
    if (t.hp <= 0) this._destroy(t, by, weapon);
    return Math.round(dealt);
  }

  /**
   * Explosion in der Nähe (alles, was game.blast meldet: Raketen, Granaten, Feuer, Luftschlag, Bombe): Schaden je
   * nach Abstand zur Hülle, eigene Granaten am eigenen Panzer nur halb, Feuer schwach
   */
  blast(center, radius, damage, armorPen, falloff, owner, weapon) {
    const g = this.g;
    // schwere Treffer (Raketen, Panzergranaten, Luftschlag) reißen auch Mauern und Bäume um, vom Einschlag weg
    if (weapon !== 'brand' && weapon !== 'he' && damage >= 80) {
      for (const b of g.arena.breakables.near(center, Math.min(2.2, radius * 0.35), _hits)) {
        if (b.kind === 'prop' && this._carries(b)) continue;
        this._topple(b, b.x - center.x || 0.01, b.z - center.z);
      }
    }
    for (const t of this.list) {
      if (t.wreck) continue;
      const d = this._box(t, center);
      if (d >= radius) continue;
      let dmg = damage * (falloff ? Math.pow(1 - d / radius, falloff) : 1);
      if (owner === g.myKey && t === this.mine) dmg *= 0.5;
      if (weapon === 'brand') dmg *= 0.3;
      this.damage(t, dmg, owner, weapon);
    }
  }

  _destroy(t, by, weapon) {
    const g = this.g;
    t.wreck = true;
    t.hp = 0;
    t.speed = 0;
    _c.copy(t.pos);
    _c.y += 1.6;
    g.effects.explosion(_c, t.pos.y, 1.6);
    g.audio.play('explosion', { position: _c, volume: 1.4, heavy: true });
    g.shake(Math.max(0, 1 - g.player.feet.distanceTo(_c) / 40));
    t.root.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.mat ||= o.material;
      o.material = burnt();
    });
    t.fire = g.audio.loop('fire', { position: _c, ref: 6 });
    // im Training kommt ein neuer, im Battle Royale bleibt das Wrack
    if (g.mode !== 'duel') t.respawnT = TANK.respawn;
    if (t === this.mine) {
      this.leave(true);
      g.hud.message('Panzer zerstört', 'Du bist herausgeschleudert worden', 2.2);
      g.damagePlayer(TANK.eject, { armorPen: 1, from: _c, by: by ?? g.myKey, weapon: weapon || 'panzer' });
    }
  }

  // ---------- Bild für Bild ----------
  update(dt) {
    if (!this.list.length) return;
    const br = this.g.arena.breakables;
    br.update(dt);
    if (br.shadowDirty) {
      br.shadowDirty = false;
      this.g.renderer.needsShadowBake = true;
    }
    for (const t of this.list) {
      t.kick = Math.max(0, t.kick - dt * 2.2);
      this._interp(t);
      this._runGear(t, dt);
      this._fx(t, dt);
    }
    const t = this.mine;
    if (!t) return;
    const g = this.g;
    // auf der Stelle drehen: Der Motor zieht an und die Ketten rasseln auch dann
    this.engine?.set(0.55 + 0.45 * clamp(Math.max(Math.abs(t.speed) / TANK.speed, this.spin * 0.4), 0, 1));
    this.engine?.turn(this.turnV);
    // wohin das Rohr gerade zeigt (für den kleinen Kreis)
    const mz = t.parts.muzzle;
    if (mz) {
      mz.getWorldPosition(_m);
      mz.getWorldDirection(_d).negate();
      const hit = g.physics.raycast(_m, _d, RANGE);
      this.gunAim.copy(_m).addScaledVector(_d, hit ? hit.distance : RANGE);
    }
    g.hud.tank(this);
  }

  // zwischen den Simulationsschritten weich weiter (wie beim Hubschrauber)
  _interp(t) {
    const alpha = clamp((this.g.acc ?? TICK) / TICK, 0, 1);
    _p.lerpVectors(t.prev, t.pos, alpha);
    this._place(t, _p, t.prevYaw + wrap(t.yaw - t.prevYaw) * alpha);
  }

  _place(t, pos, yaw) {
    const r = t.root;
    r.position.copy(pos);
    r.rotation.set(t.pitch, yaw, t.roll);
    const { turret, gun, barrel } = t.parts;
    if (turret) turret.rotation.y = t.turret;
    if (gun) gun.rotation.x = t.gun;
    // Rückstoß: das Rohr fährt ein Stück zurück und gleitet wieder vor
    if (barrel) barrel.position.z = 0.5 * t.kick * t.kick;
    r.updateMatrixWorld(true);
  }

  // Staub hinter den Ketten, Rauch bei Schaden, als Wrack Rauch und Funken
  _fx(t, dt) {
    const fx = this.g.effects;
    t.dustT -= dt;
    if (!t.wreck && Math.abs(t.speed) > 1.5 && t.dustT <= 0) {
      t.dustT = 0.07;
      const back = Math.sign(t.speed) * 3.4;
      for (const side of [-1.45, 1.45]) {
        _o.set(side, 0.15, back).applyAxisAngle(UP, t.yaw).add(t.root.position);
        const k = 0.42 + Math.random() * 0.1;
        fx.dust.spawn(_o, _v.set(Math.random() - 0.5, 0.6 + Math.random() * 0.6, Math.random() - 0.5), {
          color: [k * 1.05, k, k * 0.85], life: 1.2, size0: 0.5, size1: 2.2, alpha: 0.35, drag: 1.4, gravity: -0.05,
        });
      }
    }
    const health = t.hp / TANK.hp;
    t.smokeT -= dt;
    if (t.smokeT > 0 || (!t.wreck && health > 0.5)) return;
    t.smokeT = t.wreck ? 0.06 : 0.1;
    if (t.parts.smoke) t.parts.smoke.getWorldPosition(_o);
    else _o.copy(t.root.position).setY(t.root.position.y + 1.6);
    const k = 0.08 + Math.random() * 0.08;
    fx.dust.spawn(_o, _v.set((Math.random() - 0.5) * 0.4, 1.6, (Math.random() - 0.5) * 0.4), {
      color: [k, k, k], life: t.wreck ? 3.2 : 2.2, size0: 0.9, size1: t.wreck ? 5 : 3.5, alpha: t.wreck ? 0.75 : 0.55 * (1.2 - health), drag: 0.35,
    });
    if (t.wreck || health < 0.25) fx.flames.spawn(_o, _v.set(0, 1.4, 0), { color: [1.3, 1.2, 1.1], life: 0.6, size0: 0.7, size1: 1.35, drag: 0.5 });
  }

  // ---------- Kamera ----------
  steer(mouse, look) {
    if (!this.mine) return;
    const g = this.g;
    const fov = FOV + (FOV_SIGHT - FOV) * smooth(this.sight);
    const zoom = Math.tan((fov * DEG) / 2) / Math.tan(((g.settings.fov || 90) * DEG) / 2);
    const k = g.settings.sensitivity * 0.022 * DEG * zoom;
    this.aimYaw = wrap(this.aimYaw - mouse.x * k - look.x * DEG * zoom);
    this.aimPitch = clamp(this.aimPitch - mouse.y * k - look.y * DEG * zoom, -0.75, 0.5);
  }

  camera() {
    const t = this.mine;
    if (!t) return false;
    const g = this.g;
    const cam = g.camera;
    const s = smooth(this.sight);
    this._interp(t);
    this._camPos(cam.position, t, t.root.position);
    const fl = g.freeLook;
    if (fl.active) {
      dirOf(_d, this.aimPitch, this.aimYaw);
      _w.copy(cam.position).addScaledVector(_d, 40);
      if (s > 0.5) fl.apply(cam, cam.position, _w);
      else fl.apply(cam, _c.copy(t.root.position).setY(t.root.position.y + PIVOT), _w, 2);
    } else {
      const wob = this.hitT * 0.025 + this.fireT * 0.05;
      cam.rotation.set(this.aimPitch + (Math.random() - 0.5) * wob, this.aimYaw + (Math.random() - 0.5) * wob, 0);
    }
    // im Zielfernrohr sieht man den eigenen Panzer nicht
    t.root.visible = s < 0.6;
    g.setFov(FOV + (FOV_SIGHT - FOV) * s);
    cam.updateMatrixWorld();
    return true;
  }

  // Kamera hinter und über dem Panzer (vor Wänden); im Zielfernrohr oben am Turm (base: Lage des Panzers)
  _camPos(out, t, base) {
    const g = this.g;
    const s = smooth(this.sight);
    dirOf(_d, this.aimPitch, this.aimYaw);
    _c.copy(base);
    _c.y += PIVOT;
    _w.copy(_c).addScaledVector(_d, -CAM_BACK);
    _w.y += CAM_UP;
    _v.subVectors(_w, _c);
    const len = _v.length();
    _v.divideScalar(len);
    const hit = g.physics.raycast(_c, _v, len, STATIC);
    if (hit) _w.copy(_c).addScaledVector(_v, Math.max(1.5, hit.distance - 0.4));
    _w.y = Math.max(_w.y, base.y + 0.9);
    if (s <= 0) return out.copy(_w);
    // Zielgerät des Richtschützen: rechts vorne auf dem Turm (wie beim Leopard 2), knapp hinter seinem Glas
    _m.set(0.84, 0, -1.25).applyAxisAngle(UP, t.yaw + t.turret).add(base);
    _m.y += 2.66;
    return out.lerpVectors(_w, _m, s);
  }

  // ---------- Geometrie ----------
  /** waagerechter Abstand eines Punkts zur Hülle (0 = darin) */
  _edge(t, p) {
    const cy = Math.cos(t.yaw), sy = Math.sin(t.yaw);
    const dx = p.x - t.pos.x, dz = p.z - t.pos.z;
    const r = dx * cy - dz * sy;
    const f = -dx * sy - dz * cy;
    return Math.hypot(Math.max(0, Math.abs(r) - HULL.x), Math.max(0, Math.abs(f) - HULL.z));
  }

  /** Abstand eines Punkts zur Hülle in allen drei Richtungen (Wanne und Turm als ein Kasten bis 2,4 m) */
  _box(t, p) {
    const dy = p.y - (t.pos.y + 1.2);
    return Math.hypot(this._edge(t, p), Math.max(0, Math.abs(dy) - 1.2));
  }
}
