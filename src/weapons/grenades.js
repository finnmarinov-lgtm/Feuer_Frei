import * as THREE from 'three';
import { GRENADES, WEAPONS } from '../config.js';
import { GROUP, groups } from '../engine/physics.js';
import { mergeByMaterial, worldMaterial } from '../engine/merge.js';
import { sparkTexture } from '../effects/textures.js';
import { GLUT_GLSL, RAUCHLICHT_GLSL, achteck, atlasTexture } from '../effects/sprites.js';
import { LIGHT } from '../world/simple.js';
import { MAP } from '../world/map.js';

const DOWN = { x: 0, y: -1, z: 0 };
const PUFFS = 38;

/**
 * Wie stark blendet eine Blendgranate (0 bis 1)? d: Abstand in Metern, dot: Blickrichtung mal
 * Richtung zur Granate (1 = genau hingesehen). Gilt für einen selbst und für die KI. Weggedreht
 * blendet sie immer noch ein wenig, aus der Nähe auch dann noch spürbar.
 */
export function flashAmount(d, dot) {
  const cfg = GRENADES.flash;
  if (d > cfg.radius) return 0;
  const angle = dot > 0.8 ? 1 : dot > 0.3 ? 0.85 : dot > -0.3 ? 0.55 : 0.25;
  const dist = d <= cfg.full ? 1 : Math.pow(1 - (d - cfg.full) / (cfg.radius - cfg.full), 0.6);
  return angle * dist;
}
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _fwd = new THREE.Vector3();

// Rauchschwaden als Instanzen einer Fläche, im Shader zur Kamera gedreht: eine Wolke ist ein Zeichenaufruf statt 38
// einzelner Sprites. Die Ballen kommen aus der Gas-Simulation (effects/sprites.js) und werden von der Sonne der Karte
// beleuchtet. Größe, Dichte und Dauer sind auf jeder Grafikstufe gleich: Die Wolke verdeckt überall dasselbe.
const SMOKE_VERT = /* glsl */ `
attribute vec3 iPos;
attribute float iSize;
attribute float iRot;
attribute float iShade;
attribute vec3 iBild;
uniform float uBoden;
uniform float uSonne;
varying vec4 vUv;
varying vec3 vWege;
varying vec3 vSonne;
varying vec3 vHimmel;
varying vec2 vRest;
${RAUCHLICHT_GLSL}
#include <fog_pars_vertex>
vec2 zelle(float n, vec2 p) { return (vec2(mod(n, 8.0), floor(n / 8.0)) + p) / 8.0; }
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
  float c = cos(iRot), s = sin(iRot);
  mvPosition.xy += vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iSize;
  gl_Position = projectionMatrix * mvPosition;
  vec2 q = clamp(vec2(position.x * iBild.z, -position.y) + 0.5, 0.004, 0.996);
  // iBild.y läuft über die Bilder der Folge hin und her (0 bis 7)
  float f = 7.0 - abs(mod(iBild.y, 14.0) - 7.0);
  vUv = vec4(zelle(iBild.x + floor(f), q), zelle(iBild.x + min(floor(f) + 1.0, 7.0), q));
  vec3 welt = (vec4(mvPosition.xyz - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz;
  // unmittelbar über dem Boden weich auslaufen, sonst schneidet er die Schwaden mit einer harten Linie ab
  vRest = vec2(fract(f), (welt.y - uBoden) / 0.14);
  vec3 l = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
  vWege = rauchLicht(vec3((l.x * c + l.y * s) * iBild.z, l.y * c - l.x * s, l.z));
  vSonne = uSunColor * uSonne * iShade;
  vHimmel = uAmb0 * (0.4 + 0.6 * iShade);
  #include <fog_vertex>
}`;
const SMOKE_FRAG = /* glsl */ `
uniform sampler2D map;
uniform float opacity;
varying vec4 vUv;
varying vec3 vWege;
varying vec3 vSonne;
varying vec3 vHimmel;
varying vec2 vRest;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv.xy);
  #ifdef FEIN
  t = mix(t, texture2D(map, vUv.zw), vRest.x);
  #endif
  vec3 col = (vSonne * dot(t.rgb, vWege) + vHimmel * (0.42 + 0.62 * t.b)) * RAUCHWEISS;
  // DICHTE gleicht die Ballen an die frühere Wolke an (gemessen: gleich viel Durchblick)
  gl_FragColor = vec4(col, min(1.0, t.a * DICHTE) * clamp(vRest.y, 0.0, 1.0) * opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// Flammen der Brandgranate: aufrechte Flächen, die sich nur um die Hochachse zur Kamera drehen; die 16
// Bilder kommen aus einer Gas-Simulation und laufen ohne Sprung im Kreis. Ein Feuer ist ein Zeichenaufruf.
const FLAMES = 30;
const FIRE_VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iShape;
uniform float uTime;
uniform float uPower;
uniform float uReach;
varying vec4 vUv;
#include <fog_pars_vertex>
void main() {
  // Zeile 5 im Atlas: 16 schmale Bilder; jede Flamme beginnt woanders, jede zweite ist gespiegelt
  float f = uTime * 15.0 * (0.88 + 0.24 * iShape.z) + iShape.z * 97.0;
  float u = fract(iShape.z * 7.0) > 0.5 ? uv.x : 1.0 - uv.x;
  vec2 q = vec2(clamp(u, 0.01, 0.99), 5.0 + clamp(1.0 - uv.y, 0.004, 0.996)) / vec2(16.0, 8.0);
  vUv = vec4(q.x + mod(floor(f), 16.0) / 16.0, q.y, q.x + mod(floor(f) + 1.0, 16.0) / 16.0, fract(f));
  // die Flammen außen gehen erst an, wenn sich das Feuer bis dorthin ausgebreitet hat
  float on = smoothstep(0.0, 0.5, uReach - iShape.y) * uPower;
  float flick = 0.82 + 0.18 * sin(uTime * 9.0 + iShape.z * 40.0) * sin(uTime * 5.3 + iShape.z * 17.0);
  vec3 to = vec3(cameraPosition.x - iPos.x, 0.0, cameraPosition.z - iPos.z);
  vec3 side = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-5, 0.0, 0.0));
  float w = iShape.x * 1.05 * (0.6 + 0.4 * on);
  float h = iShape.x * 1.6 * on * flick;
  vec3 p = iPos + side * position.x * w + vec3(0.0, (position.y + 0.5) * h - 0.04, 0.0);
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FIRE_FRAG = /* glsl */ `
uniform sampler2D map;
varying vec4 vUv;
#include <fog_pars_fragment>
${GLUT_GLSL}
void main() {
  vec4 t = texture2D(map, vUv.xy);
  #ifdef FEIN
  t = mix(t, texture2D(map, vUv.zy), vUv.w);
  #endif
  // der Fuß der Flamme leuchtet bläulich-dunkel, die Spitzen reißen rot ab
  gl_FragColor = vec4(glutFarbe(t.r) * 1.15 / max(t.a, 0.3), t.a * 0.94);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// Geworfene Granaten (Rapier-Körper) und ihre Wirkung.
export class Grenades {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.clouds = [];
    this.templates = {};
    for (const type of ['he', 'flash', 'smoke', 'brand']) {
      const t = game.assets.models[WEAPONS[type].model].clone();
      const remove = [];
      t.traverse((o) => {
        if (/^(Hand|Wrist|Sleeve|Pin)/.test(o.name)) remove.push(o);
        if (!o.isMesh) return;
        o.castShadow = true;
        o.material = worldMaterial(o.material);
      });
      for (const o of remove) o.removeFromParent();
      mergeByMaterial(t);
      this.templates[type] = t;
    }
    this.smokeQuad = achteck();
    this.nextId = 0;
    // brennende Flächen (Brandgranate) und ihr Schein auf dem Boden
    this.fires = [];
    this.fireGlow = new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: sparkTexture(), color: new THREE.Color(1.6, 0.5, 0.1), transparent: true, opacity: 0.8, depthWrite: false,
      blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }));
    this.fireGlow.renderOrder = 2;
    // Vorlage der Flammen (für das Übersetzen der Shader beim Laden und als Grundlage jedes Feuers)
    this.flameQuad = new THREE.PlaneGeometry(1, 1);
    this.fireProbe = this._flames([{ x: 0, y: -50, z: 0, r: 0 }]);
  }

  // Flammen an diesen Stellen (x, y, z, r = Abstand von der Mitte)
  _flames(spots) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = this.flameQuad.index;
    geo.setAttribute('position', this.flameQuad.attributes.position);
    geo.setAttribute('uv', this.flameQuad.attributes.uv);
    const n = Math.min(FLAMES, spots.length);
    const pos = new Float32Array(n * 3), shape = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const s = spots[Math.floor((i * spots.length) / n)];
      pos.set([s.x, s.y, s.z], i * 3);
      shape.set([0.75 + Math.random() * 0.6, s.r, Math.random()], i * 3);
    }
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 3));
    geo.setAttribute('iShape', new THREE.InstancedBufferAttribute(shape, 3));
    geo.instanceCount = n;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uPower: { value: 0 }, uReach: { value: 0 } }]);
    uniforms.map = { value: atlasTexture() };
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      name: 'Flammen', defines: this.fein ? { FEIN: 1 } : {}, uniforms, vertexShader: FIRE_VERT, fragmentShader: FIRE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return mesh;
  }

  /** Bildfolgen weich überblenden (ab Mittel); laufende Wolken und Feuer wechseln mit */
  setFein(on) {
    if (this.fein === on) return;
    this.fein = on;
    for (const m of [this.g._smokeProbe?.material, this.fireProbe.material, ...this.clouds.map((c) => c.mesh.material), ...this.fires.map((f) => f.flames.material)]) {
      if (!m) continue;
      if (on) m.defines.FEIN = 1;
      else delete m.defines.FEIN;
      m.needsUpdate = true;
    }
  }

  _smokeMaterial() {
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { opacity: { value: 0 }, uBoden: { value: -1e3 }, uSonne: { value: 1 } }]);
    uniforms.map = { value: atlasTexture() };
    for (const k of ['uSunDir', 'uSunColor', 'uAmb0', 'uAmbY']) uniforms[k] = LIGHT[k];
    const defines = { DICHTE: '1.2', RAUCHWEISS: 'vec3(0.6, 0.605, 0.61)' };
    if (this.fein) defines.FEIN = 1;
    return new THREE.ShaderMaterial({
      name: 'Rauchwolke', defines, uniforms, vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG,
      transparent: true, depthWrite: false, fog: true,
    });
  }

  /**
   * Granate werfen. ghost = Wurf eines anderen: fliegt nur zum Ansehen mit, gezündet wird sie,
   * wenn sein Spiel die Explosion meldet (remoteBoom). owner: wer geworfen hat (Rolle bzw.
   * Kennung, Standard: man selbst). Gibt die Kennung der Granate zurück.
   */
  throw(type, pos, vel, { ghost = false, id = null, owner = null } = {}) {
    const { R, world } = this.g.physics;
    // eigene Granaten prallen am Gegner ab, seine an einem selbst
    const hits = GROUP.WORLD | GROUP.STAIR | GROUP.TANK | (ghost ? GROUP.PLAYER : GROUP.OTHER);
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setLinvel(vel.x, vel.y, vel.z)
        .setAngvel({ x: Math.random() * 8 - 4, y: Math.random() * 8 - 4, z: Math.random() * 8 - 4 })
        .setCcdEnabled(true)
        .setLinearDamping(0.05)
        .setAngularDamping(1.2),
    );
    world.createCollider(
      R.ColliderDesc.ball(GRENADES.bodyRadius).setRestitution(0.42).setFriction(0.8).setDensity(2)
        .setCollisionGroups(groups(GROUP.GRENADE, hits)),
      body,
    );
    const mesh = this.templates[type].clone();
    mesh.position.copy(pos);
    this.g.scene.add(mesh);
    const gid = id ?? ++this.nextId;
    this.list.push({ id: gid, ghost, owner: owner ?? this.g.myKey, type, body, mesh, t: 0, lastVel: vel.clone(), bounceCd: 0 });
    return gid;
  }

  /** Das Spiel eines anderen (owner) meldet: seine Granate ist hier losgegangen */
  remoteBoom(id, type, pos, owner) {
    const i = this.list.findIndex((gr) => gr.ghost && gr.id === id && gr.owner === owner);
    if (i >= 0) {
      this._remove(this.list[i]);
      this.list.splice(i, 1);
    }
    if (type === 'he') this._explode(pos, owner);
    else if (type === 'flash') this._flash(pos);
    else if (type === 'brand') this._ignite(pos, owner);
    else this._smoke(pos);
  }

  clear() {
    for (const f of this.fires) this._removeFire(f);
    this.fires = [];
    for (const gr of this.list) this._remove(gr);
    this.list = [];
    for (const c of this.clouds) this._removeCloud(c);
    this.clouds = [];
  }

  _removeCloud(c) {
    this.g.scene.remove(c.mesh);
    c.mesh.geometry.dispose();
    c.mesh.material.dispose();
  }

  _remove(gr) {
    this.g.physics.world.removeRigidBody(gr.body);
    this.g.scene.remove(gr.mesh);
  }

  tick(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const gr = this.list[i];
      gr.t += dt;
      gr.bounceCd -= dt;
      // ins Wasser gefallen (Hafen): geht unter, ohne zu zünden
      const p = gr.body.translation();
      if (MAP.water !== undefined && p.y < MAP.water) {
        this._splash(p);
        this._remove(gr);
        this.list.splice(i, 1);
        continue;
      }
      const lv = gr.body.linvel();
      _v.set(lv.x, lv.y, lv.z);
      const dv = _a.subVectors(_v, gr.lastVel).length();
      if (dv > 2.2 && gr.bounceCd <= 0) {
        this.g.audio.play('bounce', { position: p, volume: Math.min(1, dv / 10) });
        gr.bounceCd = 0.08;
      }
      gr.lastVel.copy(_v);
      if (gr.ghost) {
        // kam keine Explosionsmeldung, verschwindet die Granate irgendwann still
        if (gr.t > 8) {
          this._remove(gr);
          this.list.splice(i, 1);
        }
        continue;
      }
      const cfg = GRENADES[gr.type];
      // Brandgranate: zündet beim ersten Aufschlag auf dem Boden
      const landed = gr.type === 'brand' && gr.t > 0.08 && dv > 1.2 && this._onFloor(p);
      const done = gr.type === 'smoke'
        ? (gr.t > 0.6 && _v.length() < cfg.stopSpeed) || gr.t > 3.5
        : landed || gr.t >= cfg.fuse;
      if (done) {
        this._detonate(gr);
        this.list.splice(i, 1);
      }
    }
    this._tickFires(dt);
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.t += dt;
      if (c.t > GRENADES.smoke.duration + 2.5) {
        this._removeCloud(c);
        this.clouds.splice(i, 1);
      }
    }
  }

  /** Meshes an die Physik angleichen und Rauch animieren (pro Bild) */
  update(dt) {
    for (const gr of this.list) {
      const p = gr.body.translation();
      const q = gr.body.rotation();
      gr.mesh.position.set(p.x, p.y, p.z);
      gr.mesh.quaternion.set(q.x, q.y, q.z, q.w);
    }
    this._updateFires(dt);
    const dur = GRENADES.smoke.duration;
    const cam = this.g.camera;
    cam.getWorldDirection(_fwd);
    for (const c of this.clouds) {
      const grow = 1 - Math.pow(1 - Math.min(1, c.t / 1.6), 3);
      const fade = c.t > dur ? Math.max(0, 1 - (c.t - dur) / 2.5) : 1;
      c.mesh.material.uniforms.opacity.value = Math.min(1, c.t * 3) * fade * 0.94;
      for (const p of c.puffs) {
        p.pos.lerpVectors(c.center, p.target, grow);
        p.pos.y += Math.sin(c.t * 0.3 + p.phase) * 0.15;
        p.depth = _v.subVectors(p.pos, cam.position).dot(_fwd);
      }
      // von hinten nach vorne zeichnen, damit die Schwaden richtig überblenden
      c.order.sort((a, b) => c.puffs[b].depth - c.puffs[a].depth);
      const geo = c.mesh.geometry;
      const pos = geo.attributes.iPos.array, size = geo.attributes.iSize.array;
      const rot = geo.attributes.iRot.array, shade = geo.attributes.iShade.array, bild = geo.attributes.iBild.array;
      const sun = this.g.env.sunDir;
      c.order.forEach((k, i) => {
        const p = c.puffs[k];
        pos[i * 3] = p.pos.x - c.center.x;
        pos[i * 3 + 1] = p.pos.y - c.center.y;
        pos[i * 3 + 2] = p.pos.z - c.center.z;
        size[i] = p.size * (0.4 + 0.6 * grow);
        rot[i] = p.rot + c.t * p.spin;
        // die Wolke als Ganzes: zur Sonne hin heller, auf der anderen Seite und unten im eigenen Schatten
        const zur = ((p.pos.x - c.center.x) * sun.x + (p.pos.y - c.center.y) * sun.y * 1.6 + (p.pos.z - c.center.z) * sun.z) / GRENADES.smoke.radius;
        shade[i] = p.shade * (0.86 + 0.34 * Math.max(-1, Math.min(1, zur)));
        bild[i * 3] = p.folge;
        bild[i * 3 + 1] = this.fein ? p.bild + c.t * 0.5 : Math.round(p.bild);
        bild[i * 3 + 2] = p.seite;
      });
      for (const a of ['iPos', 'iSize', 'iRot', 'iShade', 'iBild']) geo.attributes[a].needsUpdate = true;
    }
  }

  _groundBelow(p) {
    const hit = this.g.physics.raycast(p, DOWN, 2);
    return hit ? p.y - hit.distance : null;
  }

  // kleine Fontäne, wo eine Granate ins Wasser fällt
  _splash(p) {
    const g = this.g;
    _a.set(p.x, MAP.water, p.z);
    for (let i = 0; i < 8; i++) {
      _v.set((Math.random() - 0.5) * 1.6, 2 + Math.random() * 2.5, (Math.random() - 0.5) * 1.6);
      g.effects.dust.spawn(_a, _v, { color: [0.72, 0.8, 0.84], life: 0.6 + Math.random() * 0.4, size0: 0.1, size1: 0.5, alpha: 0.7, gravity: 6, drag: 1.2 });
    }
    g.audio.play('impact', { position: _a, surface: 'sand', volume: 0.6 });
  }

  _detonate(gr) {
    const p = gr.body.translation();
    const pos = new THREE.Vector3(p.x, p.y, p.z);
    this._remove(gr);
    this.g.match.boomFx?.(gr.id, gr.type, pos);
    if (gr.type === 'he') this._explode(pos, gr.owner);
    else if (gr.type === 'flash') this._flash(pos);
    else if (gr.type === 'brand') this._ignite(pos, gr.owner);
    else this._smoke(pos);
  }

  // ---------- Brandgranate ----------
  /** liegt knapp über einer waagerechten Fläche? */
  _onFloor(p) {
    const hit = this.g.physics.raycast(p, DOWN, 0.22);
    return !!hit && hit.normal.y > 0.6;
  }

  /** Feuer an dieser Stelle (auf dem Boden darunter; hoch in der Luft verpufft es) */
  _ignite(pos, owner) {
    const g = this.g;
    const cfg = GRENADES.brand;
    _a.set(pos.x, pos.y + 0.1, pos.z);
    const hit = g.physics.raycast(_a, DOWN, 6);
    g.audio.play('ignite', { position: pos });
    g.effects.explosion(_a, null, 0.55);
    if (!hit) return;
    const center = new THREE.Vector3(pos.x, _a.y - hit.distance, pos.z);
    // Flammen dort, wohin das Feuer vom Einschlag aus kommt (nicht durch Wände, nicht über Kanten)
    const spots = [];
    _b.copy(center).y += 0.4;
    for (let i = 0; i < 46; i++) {
      const r = cfg.radius * Math.sqrt((i + 0.5) / 46);
      const a = i * 2.39996;
      _v.set(Math.cos(a), 0, Math.sin(a));
      const wall = g.physics.raycast(_b, _v, r);
      if (wall && wall.distance < r - 0.1) continue;
      _a.copy(_b).addScaledVector(_v, r);
      const floor = g.physics.raycast(_a, DOWN, 1.4);
      if (!floor) continue;
      spots.push({ x: _a.x, y: _a.y - floor.distance, z: _a.z, r });
    }
    if (!spots.length) spots.push({ x: center.x, y: center.y, z: center.z, r: 0 });
    const glow = this.fireGlow.clone();
    glow.material = this.fireGlow.material.clone();
    glow.position.copy(center).y += 0.06;
    glow.scale.setScalar(0.1);
    const flames = this._flames(spots);
    g.scene.add(glow, flames);
    this.fires.push({ center, owner, spots, glow, flames, t: 0, hurtT: 0, flameT: 0, loop: g.audio.loop('fire', { position: center, ref: 3 }) });
  }

  _removeFire(f) {
    this.g.scene.remove(f.glow, f.flames);
    f.glow.material.dispose();
    f.flames.geometry.dispose();
    f.flames.material.dispose();
    f.loop?.stop();
  }

  /** so weit hat sich das Feuer schon ausgebreitet */
  _fireRadius(f) {
    const cfg = GRENADES.brand;
    return cfg.radius * Math.min(1, 0.25 + (0.75 * f.t) / cfg.spread);
  }

  _tickFires(dt) {
    const g = this.g;
    const cfg = GRENADES.brand;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.t += dt;
      // Rauch löscht das Feuer
      const smothered = f.t > 0.4 && this.clouds.some((c) => c.t > 0.5 && c.t < GRENADES.smoke.duration
        && Math.hypot(c.center.x - f.center.x, c.center.z - f.center.z) < GRENADES.smoke.radius * 0.95);
      if (smothered) g.audio.play('smoke', { position: f.center, volume: 0.6 });
      if (smothered || f.t >= cfg.duration) {
        this._removeFire(f);
        this.fires.splice(i, 1);
        continue;
      }
      f.hurtT -= dt;
      if (f.hurtT > 0) continue;
      f.hurtT = cfg.tick;
      const r = this._fireRadius(f);
      _a.copy(f.center).y += 0.4;
      const inFire = (feet) => Math.abs(feet.y - f.center.y) < cfg.height && Math.hypot(feet.x - f.center.x, feet.z - f.center.z) < r + 0.2
        && g.physics.lineOfSight(_a, _b.copy(feet).setY(feet.y + 0.5));
      const p = g.player;
      if (p.alive && !g.piloting && inFire(p.feet)) g.damagePlayer(cfg.damage, { armorPen: 1, by: f.owner, weapon: 'brand' });
      if (f.owner === g.myKey) {
        for (const t of g.targets.standing()) {
          if (!inFire(t.root.position)) continue;
          const res = g.targets.damage(t, cfg.damage);
          _b.copy(t.root.position).y += 1.2;
          g.hud.damageNumber(_b, res.damage, false);
          g.match.onHit(res.damage, false, false);
          if (res.killed) g.match.onKill(WEAPONS.brand, false);
        }
      }
      // KI-Spieler: gleicher Schaden im ganzen Umkreis (Exponent 0)
      _a.copy(f.center).y += 0.7;
      g.blast(_a, r, cfg.damage, 1, 0, f.owner, 'brand', true);
    }
  }

  // Flammen, Funken, Qualm und der flackernde Schein
  _updateFires(dt) {
    const g = this.g;
    const cfg = GRENADES.brand;
    for (const f of this.fires) {
      const r = this._fireRadius(f);
      const left = cfg.duration - f.t;
      const k = Math.min(1, left / 1.2);
      f.glow.scale.setScalar(r * 1.25);
      f.glow.material.opacity = (0.42 + 0.14 * Math.random()) * k;
      const u = f.flames.material.uniforms;
      u.uTime.value = f.t;
      u.uPower.value = k * Math.min(1, 0.35 + f.t * 2.2);
      u.uReach.value = r + 0.35;
      // Funken und dunkler Qualm darüber
      f.flameT -= dt;
      while (f.flameT <= 0) {
        f.flameT += 0.07 / Math.max(0.35, k);
        const s = f.spots[Math.floor(Math.random() * f.spots.length)];
        if (s.r > r) continue;
        _a.set(s.x, s.y + 0.4, s.z);
        _v.set((Math.random() - 0.5) * 1.2, 2 + Math.random() * 2, (Math.random() - 0.5) * 1.2);
        g.effects.sparks.spawn(_a, _v, { color: [4, 2, 0.6], life: 0.8, size0: 0.045, size1: 0.01, gravity: -0.4, drag: 0.7 });
        _a.y += 0.8;
        g.effects.dust.spawn(_a, _v.set(0, 1.5, 0), { color: [0.075, 0.07, 0.068], life: 1.7, size0: 0.6, size1: 2.2, alpha: 0.38, drag: 0.4 });
      }
    }
  }

  // owner: wer geworfen hat. Die Klappziele trifft nur die eigene Granate; Schaden am eigenen
  // Spieler rechnet jedes Spiel selbst (Granaten von Mitspielern schaden nicht, siehe damagePlayer)
  _explode(pos, owner) {
    const g = this.g;
    const cfg = GRENADES.he;
    const remote = owner !== g.myKey;
    const ground = this._groundBelow(pos);
    g.effects.explosion(pos, ground !== null && pos.y - ground < 1.2 ? ground : null);
    g.audio.play('explosion', { position: pos });
    if (remote) g.hud.sound('boom', pos);
    _a.copy(pos).y += 0.15;
    for (const t of remote ? [] : g.targets.standing()) {
      _b.copy(t.root.position).y += 1.2;
      const d = _a.distanceTo(_b);
      if (d > cfg.radius || !g.physics.lineOfSight(_a, _b)) continue;
      const dmg = Math.round(cfg.damage * Math.pow(1 - d / cfg.radius, 1.5));
      if (dmg <= 0) continue;
      const res = g.targets.damage(t, dmg);
      g.hud.damageNumber(_b, res.damage, false);
      g.match.onHit(res.damage, false, false);
      if (res.killed) g.match.onKill(WEAPONS.he, false);
    }
    const pl = g.player;
    _b.copy(pl.feet).y += 1.0;
    const d = _a.distanceTo(_b);
    if (d < cfg.radius && g.physics.lineOfSight(_a, _b)) {
      const dmg = cfg.damage * Math.pow(1 - d / cfg.radius, 1.5);
      if (dmg >= 1) g.damagePlayer(dmg, { armorPen: cfg.armorPen, from: pos, by: owner, weapon: 'he' });
    }
    // KI-Spieler: ihr Spiel läuft im selben Browser mit
    g.blast(_a, cfg.radius, cfg.damage, cfg.armorPen, 1.5, owner, 'he', true);
    g.shake(Math.max(0, 1 - d / 22));
  }

  _flash(pos) {
    const g = this.g;
    const cfg = GRENADES.flash;
    g.audio.play('flashbang', { position: pos });
    g.effects.flashBurst(pos);
    g.onFlash?.(pos);
    const eye = g.player.eyePosition(_a);
    const to = _b.subVectors(pos, eye);
    const d = to.length();
    if (d > cfg.radius || !g.physics.lineOfSight(eye, pos)) return;
    to.divideScalar(d);
    const amount = flashAmount(d, g.player.forward(_v).dot(to));
    if (amount < 0.03) return;
    const duration = cfg.maxBlind * amount;
    g.hud.flashbang(duration, amount);
    if (amount > 0.3) g.audio.play('tinnitus', { duration });
  }

  _smoke(pos) {
    const g = this.g;
    const cfg = GRENADES.smoke;
    g.audio.play('smoke', { position: pos });
    const ground = this._groundBelow(pos) ?? pos.y;
    const center = new THREE.Vector3(pos.x, ground + 1.1, pos.z);
    const puffs = [];
    for (let i = 0; i < PUFFS; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * cfg.radius;
      const target = new THREE.Vector3(Math.cos(a) * r, (Math.random() - 0.35) * 1.8, Math.sin(a) * r).add(center);
      target.y = Math.max(ground + 0.5, target.y);
      // nicht durch Wände quellen
      const dir = _v.subVectors(target, center);
      const len = dir.length();
      if (len > 0.01) {
        dir.divideScalar(len);
        const hit = g.physics.raycast(center, dir, len);
        if (hit) target.copy(center).addScaledVector(dir, Math.max(0, hit.distance - 0.6));
      }
      puffs.push({
        target, pos: center.clone(), depth: 0, shade: 0.88 + Math.random() * 0.2,
        folge: Math.random() < 0.5 ? 24 : 32, bild: Math.random() * 14, seite: Math.random() < 0.5 ? 1 : -1,
        size: 2.6 + Math.random() * 1.6, rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.08, phase: Math.random() * 6,
      });
    }
    // eigene Kopie der Fläche, damit das Aufräumen einer Wolke keine andere trifft
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = this.smokeQuad.index.clone();
    geo.setAttribute('position', this.smokeQuad.attributes.position.clone());
    for (const [name, n] of [['iPos', 3], ['iSize', 1], ['iRot', 1], ['iShade', 1], ['iBild', 3]]) {
      geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * n), n).setUsage(THREE.DynamicDrawUsage));
    }
    geo.instanceCount = PUFFS;
    const mesh = new THREE.Mesh(geo, this._smokeMaterial());
    mesh.material.uniforms.uBoden.value = ground;
    mesh.material.uniforms.uSonne.value = g.effects.sonne(_a.copy(center).setY(ground + 2));
    mesh.position.copy(center);
    mesh.frustumCulled = false;
    g.scene.add(mesh);
    this.clouds.push({ mesh, puffs, order: puffs.map((_, i) => i), center, t: 0 });
  }
}
