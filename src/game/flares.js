import * as THREE from 'three';
import { HELI } from '../config.js';
import { sparkTexture } from '../effects/textures.js';
import { seeded } from '../world/flora.js';
import { MAP } from '../world/map.js';

// Täuschkörper (Flares) des Kampfhubschraubers (game/heli.js, Taste F, seit 13.12.2026). Wie beim echten Apache
// stößt er sie zu beiden Seiten des Hecks aus: Magnesiumfackeln, die heißer brennen als die Triebwerke. Eine
// Lenkrakete, die auf den Hubschrauber zufliegt, folgt dann einer Fackel (weapons/rockets.js decoy), und solange
// sie brennen, lässt er sich nicht aufschalten (weapons.js _tickLock, Fliegerfaust der KI in ai/bot.js).
// Jedes Spiel lässt die Fackeln selbst fallen, mit dem Zufall aus der Nachricht (duel.js flareFx): So sehen alle
// dieselben.

const _v = new THREE.Vector3();

export class Flares {
  constructor(game) {
    this.g = game;
    // { key, pos, vel, t, life, sprite, puffT, size }; t < 0: noch nicht ausgestoßen
    this.list = [];
    // ohne Nebel: hell, auch von weitem (wie der Hubschrauber selbst)
    this.material = new THREE.SpriteMaterial({
      map: sparkTexture(), color: 0xfff2cf, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    // zum Vorübersetzen der Shader beim Laden (game.js)
    this.template = new THREE.Sprite(this.material);
  }

  /**
   * Salve aus dem Hubschrauber von key: pos = Auswurf am Heck, vel = sein Tempo, yaw = seine Richtung,
   * seed = Zufall (bei allen gleich)
   */
  salvo(key, pos, vel, yaw, seed) {
    const g = this.g;
    const cfg = HELI.flares;
    const rnd = seeded(seed);
    // rechts und vorn vom Hubschrauber aus
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (let i = 0; i < cfg.per; i++) {
      const side = i % 2 ? 1 : -1;
      const n = Math.floor(i / 2);
      const out = 12 + rnd() * 6;
      const back = 3 + rnd() * 4;
      const v = new THREE.Vector3(
        vel.x * 0.85 + side * rx * out - fx * back,
        vel.y * 0.5 - 3 - rnd() * 4 + n * 1.2,
        vel.z * 0.85 + side * rz * out - fz * back,
      );
      const sprite = new THREE.Sprite(this.material);
      sprite.visible = false;
      g.scene.add(sprite);
      this.list.push({
        key, pos: pos.clone(), vel: v,
        // paarweise nacheinander ausgestoßen (links und rechts zugleich)
        t: -n * 0.11, life: cfg.burn * (0.85 + rnd() * 0.3), sprite, puffT: 0, size: 1.4 + rnd() * 0.5,
      });
    }
  }

  /** brennende Fackel des Hubschraubers key (die jüngste), sonst null: Ihr folgt eine Lenkrakete */
  decoyFor(key) {
    let best = null;
    for (const f of this.list) {
      if (f.key !== key || f.t < 0 || f.t > f.life - 0.4) continue;
      if (!best || f.t < best.t) best = f;
    }
    return best;
  }

  /** brennen gerade Fackeln des Hubschraubers key? (dann lässt er sich nicht aufschalten) */
  burning(key) {
    for (const f of this.list) if (f.key === key && f.t >= 0 && f.t < f.life) return true;
    return false;
  }

  /** pro Simulationsschritt: Flug der Fackeln */
  tick(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.t += dt;
      if (f.t < 0) continue;
      // ausgebrannt oder im Wasser erloschen
      if (f.t > f.life || (MAP.water !== undefined && f.pos.y < MAP.water)) {
        f.t = f.life + 1;
        this.g.scene.remove(f.sprite);
        this.list.splice(i, 1);
        continue;
      }
      // die Luft bremst den Auswurf, dann sinken sie langsam (sie sind leicht)
      const drag = Math.exp(-1.8 * dt);
      f.vel.x *= drag;
      f.vel.z *= drag;
      f.vel.y = Math.max(-11, (f.vel.y - 9.8 * dt) * Math.exp(-0.6 * dt));
      f.pos.addScaledVector(f.vel, dt);
    }
  }

  /** pro Bild: Leuchten flackern lassen, weiße Rauchspur und Funken */
  update(dt) {
    const fx = this.g.effects;
    for (const f of this.list) {
      const on = f.t >= 0;
      f.sprite.visible = on;
      if (!on) continue;
      // hell am Anfang, zum Ende hin schwächer, dabei unruhig
      const k = 1 - Math.max(0, (f.t - f.life * 0.6) / (f.life * 0.4));
      f.sprite.position.copy(f.pos);
      f.sprite.scale.setScalar(f.size * 2.4 * (0.6 + 0.4 * k) * (0.85 + Math.random() * 0.3));
      f.puffT -= dt;
      if (f.puffT > 0) continue;
      f.puffT = 0.07;
      const c = 0.86 + Math.random() * 0.1;
      _v.set(Math.random() - 0.5, Math.random() * 0.3, Math.random() - 0.5).multiplyScalar(0.8);
      fx.dust.spawn(f.pos, _v, { color: [c, c, c], life: 2, size0: 0.5, size1: 2.6, alpha: 0.5 * k, drag: 1.2, gravity: -0.25 });
      if (Math.random() < 0.6) {
        _v.set(Math.random() - 0.5, -Math.random(), Math.random() - 0.5).multiplyScalar(4);
        fx.sparks.spawn(f.pos, _v, { color: [4, 3, 1.6], life: 0.25 + Math.random() * 0.2, size0: 0.35, size1: 0.05, drag: 2 });
      }
    }
  }

  clear() {
    for (const f of this.list) {
      f.t = f.life + 1;
      this.g.scene.remove(f.sprite);
    }
    this.list = [];
  }
}
