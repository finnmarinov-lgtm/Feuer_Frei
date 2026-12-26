import * as THREE from 'three';
import { clamp01, seeded } from './zufall.js';
import { windMaterial } from './wind.js';
import { ZUR_SONNE } from './look.js';

// Bausteine für Pflanzen: gemalte Blätterbilder, Blätterkarten, Äste, gemeinsames Laubmaterial. Genutzt von
// baeume.js und buesche.js.

// ---------- Texturen ----------

/**
 * Blätterbild als Textur mit eigenen Mipmaps: in den kleineren Stufen wird der Alphakanal verstärkt,
 * sonst würden Büsche aus der Ferne durchsichtig (der Mittelwert fällt unter die Schwelle). Bildpunkte
 * ohne Blatt bekommen die mittlere Blattfarbe, sonst gäbe es schwarze Ränder beim Filtern.
 */
export function leafTexture({ size = 256, count, spread, len, palette, seed, needles = false }) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const r = seeded(seed);
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.7) * spread * (size / 2);
    const px = size / 2 + Math.cos(a) * d, py = size / 2 + Math.sin(a) * d;
    const L = len * (0.7 + 0.6 * r()) * (size / 256);
    const col = palette[Math.floor(r() * palette.length)];
    const k = 0.72 + 0.45 * r();
    const rgb = `rgb(${Math.round(Math.min(1, col[0] * k) * 255)},${Math.round(Math.min(1, col[1] * k) * 255)},${Math.round(Math.min(1, col[2] * k) * 255)})`;
    x.save();
    x.translate(px, py);
    x.rotate(needles ? a + (r() - 0.5) * 0.8 : r() * Math.PI * 2);
    if (needles) {
      // Nadelbüschel: feine Striche von einem Punkt aus
      x.strokeStyle = rgb;
      x.lineWidth = Math.max(1, size / 160);
      for (let n = 0; n < 7; n++) {
        const b = (n / 6 - 0.5) * 1.1;
        x.beginPath();
        x.moveTo(0, 0);
        x.lineTo(Math.cos(b) * L, Math.sin(b) * L);
        x.stroke();
      }
    } else {
      const W = L * (0.3 + 0.14 * r());
      x.fillStyle = rgb;
      x.beginPath();
      x.moveTo(-L / 2, 0);
      x.quadraticCurveTo(0, -W, L / 2, 0);
      x.quadraticCurveTo(0, W, -L / 2, 0);
      x.fill();
      x.strokeStyle = 'rgba(235, 240, 200, 0.22)';
      x.lineWidth = Math.max(1, W * 0.12);
      x.beginPath();
      x.moveTo(-L * 0.42, 0);
      x.lineTo(L * 0.42, 0);
      x.stroke();
    }
    x.restore();
  }
  const img = x.getImageData(0, 0, size, size).data;
  // mittlere Blattfarbe für die leeren Stellen
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < img.length; i += 4) {
    if (img[i + 3] > 200) {
      sr += img[i];
      sg += img[i + 1];
      sb += img[i + 2];
      n++;
    }
  }
  const fill = n ? [sr / n, sg / n, sb / n] : [60, 80, 40];
  const base = new Uint8Array(img.length);
  for (let i = 0; i < img.length; i += 4) {
    const a = img[i + 3] / 255;
    base[i] = Math.round(img[i] * a + fill[0] * (1 - a));
    base[i + 1] = Math.round(img[i + 1] * a + fill[1] * (1 - a));
    base[i + 2] = Math.round(img[i + 2] * a + fill[2] * (1 - a));
    base[i + 3] = img[i + 3];
  }
  const mips = [{ data: base, width: size, height: size }];
  let prev = base, w = size, level = 0;
  while (w > 1) {
    const h = w >> 1;
    const out = new Uint8Array(h * h * 4);
    level++;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < h; i++) {
        const o = (j * h + i) * 4;
        for (let ch = 0; ch < 4; ch++) {
          const s = prev[((2 * j) * w + 2 * i) * 4 + ch] + prev[((2 * j) * w + 2 * i + 1) * 4 + ch]
            + prev[((2 * j + 1) * w + 2 * i) * 4 + ch] + prev[((2 * j + 1) * w + 2 * i + 1) * 4 + ch];
          // Alpha je Stufe um 30 % kräftiger: aus der Ferne ein dichter Busch statt Fransen
          out[o + ch] = ch === 3 ? Math.min(255, Math.round((s / 4) * 1.3)) : Math.round(s / 4);
        }
      }
    }
    mips.push({ data: out, width: h, height: h });
    prev = out;
    w = h;
  }
  const tex = new THREE.DataTexture(base, size, size, THREE.RGBAFormat);
  tex.mipmaps = mips;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Rinde: Längsrillen in Braun-Grau */
export function barkTexture() {
  const W = 64, H = 128;
  const data = new Uint8Array(W * H * 4);
  const r = seeded(91);
  const cols = new Float32Array(W);
  for (let i = 0; i < W; i++) cols[i] = 0.75 + 0.35 * r();
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const groove = 0.5 + 0.5 * Math.sin((i / W) * Math.PI * 2 * 7 + Math.sin(j / 9) * 0.8);
      const k = cols[i] * (0.62 + 0.38 * groove) * (0.9 + 0.2 * r());
      const o = (j * W + i) * 4;
      data[o] = Math.round(Math.min(1, 0.42 * k) * 255);
      data[o + 1] = Math.round(Math.min(1, 0.37 * k) * 255);
      data[o + 2] = Math.round(Math.min(1, 0.31 * k) * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// ---------- Geometrie ----------

export const acc = () => ({ pos: [], nrm: [], uv: [], col: [], idx: [] });
const _u = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
const _p = new THREE.Vector3(), _c = new THREE.Vector3();

/**
 * Blätterkarten in einer Ellipse um (cx, cy, cz), Halbachsen rx, ry, rz. size: Kantenlänge einer Karte,
 * tint: Farbe, mit der das Blätterbild eingefärbt wird, shell: wie weit außen die Karten sitzen (0..1).
 */
export function leaves(o, r, n, cx, cy, cz, rx, ry, rz, size, tint, shell = 0.55) {
  for (let k = 0; k < n; k++) {
    // Richtung: gleichmäßig auf der Kugel, etwas nach oben gezogen (unten sind Büsche lichter)
    const z0 = r() * 2 - 1, phi = r() * Math.PI * 2;
    const s0 = Math.sqrt(1 - z0 * z0);
    _u.set(Math.cos(phi) * s0, z0 * 0.85 + 0.12, Math.sin(phi) * s0).normalize();
    const t = shell + (1 - shell) * Math.sqrt(r());
    _c.set(cx + _u.x * rx * t, cy + _u.y * ry * t, cz + _u.z * rz * t);
    // Karte steht ungefähr quer zur Richtung nach außen, mit Zufall
    _n.set(_u.x + (r() - 0.5) * 1.2, _u.y + (r() - 0.5) * 1.2, _u.z + (r() - 0.5) * 1.2).normalize();
    _a.set(0, 1, 0);
    if (Math.abs(_n.y) > 0.95) _a.set(1, 0, 0);
    _a.cross(_n).normalize();
    _b.copy(_n).cross(_a).normalize();
    const rot = r() * Math.PI * 2;
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const half = (size * (0.75 + 0.5 * r())) / 2;
    const base = o.pos.length / 3;
    for (const [su, sv, uu, vv] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
      const du = (su * ca - sv * sa) * half, dv = (su * sa + sv * ca) * half;
      _p.copy(_c).addScaledVector(_a, du).addScaledVector(_b, dv);
      o.pos.push(_p.x, _p.y, _p.z);
      // Normale der Ellipse an dieser Stelle, etwas nach oben: weich und rund beleuchtet
      const nx = (_p.x - cx) / (rx * rx), ny = (_p.y - cy) / (ry * ry), nz = (_p.z - cz) / (rz * rz);
      const l = Math.hypot(nx, ny, nz) || 1;
      _n.set(nx / l, ny / l + 0.25, nz / l).normalize();
      o.nrm.push(_n.x, _n.y, _n.z);
      o.uv.push(uu, vv);
      // innen und unten dunkler (Blätter verdecken sich gegenseitig)
      const out = clamp01((Math.hypot((_p.x - cx) / rx, (_p.y - cy) / ry, (_p.z - cz) / rz) - 0.25) / 0.85);
      const up = clamp01(((_p.y - cy) / ry + 1) / 2);
      const ao = 0.42 + 0.58 * out * (0.62 + 0.38 * up);
      o.col.push(tint[0] * ao, tint[1] * ao, tint[2] * ao);
    }
    o.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/** Stamm oder Ast: Kegelstumpf von a nach b (Radien r0, r1), sides Seiten, Rinde längs */
export function limb(o, ax, ay, az, bx, by, bz, r0, r1, sides, tint) {
  _u.set(bx - ax, by - ay, bz - az);
  const len = _u.length();
  _u.normalize();
  _a.set(1, 0, 0);
  if (Math.abs(_u.x) > 0.9) _a.set(0, 0, 1);
  _a.cross(_u).normalize();
  _b.copy(_u).cross(_a).normalize();
  const base = o.pos.length / 3;
  for (let ring = 0; ring < 2; ring++) {
    const rr = ring ? r1 : r0;
    const cx = ring ? bx : ax, cy = ring ? by : ay, cz = ring ? bz : az;
    for (let s = 0; s <= sides; s++) {
      const t = (s / sides) * Math.PI * 2;
      const nx = _a.x * Math.cos(t) + _b.x * Math.sin(t);
      const ny = _a.y * Math.cos(t) + _b.y * Math.sin(t);
      const nz = _a.z * Math.cos(t) + _b.z * Math.sin(t);
      o.pos.push(cx + nx * rr, cy + ny * rr, cz + nz * rr);
      o.nrm.push(nx, ny, nz);
      o.uv.push((s / sides) * 2, (ring ? len : 0) / 1.2);
      const k = ring ? 1 : 0.8;
      o.col.push(tint[0] * k, tint[1] * k, tint[2] * k);
    }
  }
  for (let s = 0; s < sides; s++) {
    const a = base + s, b = base + s + 1, c = base + sides + 1 + s, d = c + 1;
    o.idx.push(a, c, b, b, c, d);
  }
}

export function geometry(o) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
  g.setIndex(o.idx);
  g.computeBoundingSphere();
  return g;
}

/** Laub beidseitig, aber ohne die Normalen der Rückseite umzudrehen (sonst wären halbe Büsche schwarz) */
export function foliageMaterial(map, extra = {}) {
  const m = new THREE.MeshStandardMaterial({
    name: 'leaves', map, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.86, metalness: 0, ...extra,
  });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/g, ''),
    );
  };
  m.customProgramCacheKey = () => 'laub';
  return m;
}

// ---------- Laub aus Bilddateien (Blender) ----------

/**
 * Blätterbild (webp mit Alphakanal, aus Blender) als Textur mit eigenen Mipmaps: In den kleineren Stufen wird Alpha so
 * verstärkt, dass immer derselbe Anteil über der Schwelle liegt. Mit gewöhnlichen Mipmaps würden Kronen aus der Ferne
 * durchsichtig. Leere Bildpunkte bekommen die Farbe der Blätter daneben, sonst gäbe es dunkle Ränder.
 * bild: geladenes Bild oder eine Textur daraus. halb: nur in halber Größe (schwache Stufen).
 */
export function laubTextur(bild, { schwelle = 0.5, aniso = 4, halb = false } = {}) {
  const src = bild.image || bild;
  const size = halb ? src.width >> 1 : src.width, high = halb ? src.height >> 1 : src.height;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = high;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src, 0, 0, size, high);
  const base = new Uint8Array(x.getImageData(0, 0, size, high).data.buffer);
  // Farben über den Blattrand hinaus ziehen: von der gröbsten Stufe zurück nach oben. Farbe mal Alpha, Stufe für Stufe
  // halbiert; schlichte Schleifen, denn hier laufen beim Laden viele Millionen Werte durch
  const start = new Float32Array(base.length);
  for (let k = 0; k < base.length; k += 4) {
    const v = base[k + 3], f = v / 255;
    start[k] = base[k] * f;
    start[k + 1] = base[k + 1] * f;
    start[k + 2] = base[k + 2] * f;
    start[k + 3] = v;
  }
  const chain = [{ d: start, w: size, h: high }];
  while (chain.at(-1).w > 1 && chain.at(-1).h > 1) {
    const p = chain.at(-1), q = p.d, w = p.w >> 1, h = p.h >> 1, d = new Float32Array(w * h * 4), line = p.w * 4;
    for (let j = 0, o = 0; j < h; j++) {
      for (let k = 0, a = 2 * j * line; k < w; k++, a += 8, o += 4) {
        const b = a + line;
        d[o] = (q[a] + q[a + 4] + q[b] + q[b + 4]) / 4;
        d[o + 1] = (q[a + 1] + q[a + 5] + q[b + 1] + q[b + 5]) / 4;
        d[o + 2] = (q[a + 2] + q[a + 6] + q[b + 2] + q[b + 6]) / 4;
        d[o + 3] = (q[a + 3] + q[a + 7] + q[b + 3] + q[b + 7]) / 4;
      }
    }
    chain.push({ d, w, h });
  }
  // wie viele Bildpunkte mindestens so deckend sind: einmal zählen (Schritte von 1/16), dann nur noch nachschlagen
  const zaehle = (d) => {
    const n = new Uint32Array(4082);
    for (let k = 3; k < d.length; k += 4) n[(d[k] * 16) | 0]++;
    for (let i = 4079; i >= 0; i--) n[i] += n[i + 1];
    return (f) => n[Math.min(4081, Math.ceil((schwelle * 4080) / f))] / (d.length / 4);
  };
  const want = zaehle(start)(1);
  const mips = [];
  const fill = [90, 110, 60];
  for (let m = chain.length - 1; m >= 0; m--) {
    const { d, w, h } = chain[m];
    let lo = 0.5, hi = 6;
    if (m > 0) {
      const share = zaehle(d);
      for (let k = 0; k < 9; k++) {
        const mid = (lo + hi) / 2;
        if (share(mid) < want) lo = mid;
        else hi = mid;
      }
    }
    const f = m > 0 ? (lo + hi) / 2 : 1;
    // Uint8ClampedArray rundet und begrenzt von selbst
    const out = new Uint8ClampedArray(d.length);
    const up = mips[0], ud = up?.data;
    for (let j = 0, o = 0; j < h; j++) {
      const zeile = up ? Math.min(up.height - 1, j >> 1) * up.width : 0;
      for (let k = 0; k < w; k++, o += 4) {
        // Farbe der gröberen Stufe für Stellen ohne Blatt
        const rest = 1 - d[o + 3] / 255, q = up ? (zeile + Math.min(up.width - 1, k >> 1)) * 4 : 0;
        out[o] = d[o] + (up ? ud[q] : fill[0]) * rest;
        out[o + 1] = d[o + 1] + (up ? ud[q + 1] : fill[1]) * rest;
        out[o + 2] = d[o + 2] + (up ? ud[q + 2] : fill[2]) * rest;
        out[o + 3] = d[o + 3] * f;
      }
    }
    mips.unshift({ data: new Uint8Array(out.buffer), width: w, height: h });
  }
  const t = new THREE.DataTexture(mips[0].data, size, high, THREE.RGBAFormat);
  t.mipmaps = mips;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/**
 * Laub, durch das die Sonne scheint: Die Rückseite der Blätter leuchtet warm, gegen die Sonne gesehen glühen die Ränder
 * der Krone. Beide Seiten behalten dieselbe Normale (weich von der Mitte der Krone nach außen, sonst wären halbe Kronen
 * schwarz). licht: wie stark es durchscheint (0 bis 1); wind: siehe windMaterial. Danach laubStufe() aufrufen.
 */
export function laubMaterial({ name = 'laub', map, normalMap = null, licht = 0.55, wind = null, ...extra }) {
  const m = new THREE.MeshStandardMaterial({
    name, map, normalMap, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.78, metalness: 0, ...extra,
  });
  // sparsamer Schatten (look.js, sonnenSchatten)
  m.defines.LAUB = '';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLaub = m.userData.licht;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLaub;')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/g, ''))
      .replace('#include <lights_physical_fragment>', `#ifdef LAUB_EINFACH\n${LAUB_EINFACH}\n#else\n#include <lights_physical_fragment>`)
      .replace('#include <lights_fragment_begin>', laubLicht())
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#endif');
  };
  m.userData.licht = { value: licht };
  m.customProgramCacheKey = () => 'laub-licht';
  // für "Sehr niedrig" (simple.js): auch von hinten etwas Sonne
  m.userData.simple = { ...m.userData.simple, laub: licht };
  if (wind) windMaterial(m, wind);
  return m;
}

// Bis Mittel (laubStufe): dasselbe Licht ohne Glanz. Blätter liegen in vielen Schichten übereinander, jede wird gerechnet;
// das volle Material kostete auf schwachen Karten mehr als alles andere im Bild.
const LAUB_EINFACH = /* glsl */ `
	vec3 laubFarbe = diffuseColor.rgb * RECIPROCAL_PI;
	vec3 laubUmgebung = ambientLightColor;
	#if defined( USE_LIGHT_PROBES )
	laubUmgebung += getLightProbeIrradiance( lightProbe, normal );
	#endif
	#if NUM_HEMI_LIGHTS > 0
	laubUmgebung += getHemisphereLightIrradiance( hemisphereLights[ 0 ], normal );
	#endif
	reflectedLight.indirectDiffuse += laubFarbe * laubUmgebung;
	// ein Hauch Himmel auf den Blättern, sonst wirken sie zu satt grün
	reflectedLight.indirectSpecular += 0.007 * laubUmgebung;
	#if NUM_DIR_LIGHTS > 0
	vec3 laubSonne = directionalLights[ 0 ].color;
	#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
	vec3 schattenX = dFdx( vDirectionalShadowCoord[ 0 ].xyz ), schattenY = dFdy( vDirectionalShadowCoord[ 0 ].xyz );
	#if NUM_DIR_LIGHT_SHADOWS > 1
	vec2 schattenFern = fwidth( vDirectionalShadowCoord[ 1 ].xy );
	#else
	vec2 schattenFern = vec2( 0.0 );
	#endif
	if ( receiveShadow ) laubSonne *= sonnenSchatten( schattenX, schattenY, schattenFern );
	#endif
	float auf = dot( normal, directionalLights[ 0 ].direction );
	float gegen = saturate( dot( normalize( vViewPosition ), - directionalLights[ 0 ].direction ) );
	gegen *= gegen;
	reflectedLight.directDiffuse += laubFarbe * laubSonne * ( vec3( max( auf, 0.0 ) ) + vec3( 1.15, 1.1, 0.55 ) * uLaub * ( saturate( 0.3 - 0.7 * auf ) + 1.4 * gegen * gegen ) );
	#endif
	#if NUM_POINT_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		if ( pointLights[ i ].color.r > 0.0 ) {
			IncidentLight feuer;
			getPointLightInfo( pointLights[ i ], - vViewPosition, feuer );
			reflectedLight.directDiffuse += laubFarbe * feuer.color * ( 0.3 + 0.7 * saturate( dot( normal, feuer.direction ) ) );
		}
	}
	#pragma unroll_loop_end
	#endif`;

// im Block der Sonne nach dem gewöhnlichen Licht: was durch das Blatt kommt (directLight.color enthält schon den Schatten)
function laubLicht() {
  const src = THREE.ShaderChunk.lights_fragment_begin.replace(ZUR_SONNE, '');
  const at = src.indexOf('directionalLight = directionalLights[ i ];');
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const k = src.indexOf(call, at) + call.length;
  return `${src.slice(0, k)}
		{
			float durch = saturate( 0.3 - 0.7 * dot( geometryNormal, directLight.direction ) );
			float gegen = pow( saturate( dot( geometryViewDir, - directLight.direction ) ), 4.0 );
			reflectedLight.directDiffuse += directLight.color * BRDF_Lambert( material.diffuseColor * vec3( 1.15, 1.1, 0.55 ) ) * uLaub * ( durch + 1.4 * gegen );
		}${src.slice(k)}`;
}

/** volles Licht mit Glanz ab Hoch, darunter das sparsame; dazu die Schärfe der Bilder bei schräg stehenden Zweigen */
export function laubLichtStufe(m, level) {
  const n = level < 2 ? 1 : level < 3 ? 2 : 8;
  if (m.map && m.map.anisotropy !== n) {
    m.map.anisotropy = n;
    m.map.needsUpdate = true;
  }
  const einfach = level < 3;
  if ('LAUB_EINFACH' in m.defines === einfach) return;
  if (einfach) m.defines.LAUB_EINFACH = '';
  else delete m.defines.LAUB_EINFACH;
  m.needsUpdate = true;
}

/** Laub nach Grafikstufe: weiche Blattränder, wo Kantenglättung läuft (ab Mittel), dazu laubLichtStufe */
export function laubStufe(arena, m) {
  arena.onDetail((level) => {
    laubLichtStufe(m, level);
    const weich = level >= 2;
    if (m.alphaToCoverage === weich) return;
    m.alphaToCoverage = weich;
    m.needsUpdate = true;
  });
}

/** Schatten mit Blattlücken für ein Laubmaterial (mesh.customDepthMaterial), bewegt sich im selben Wind */
export function laubSchatten(m) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: m.map, alphaTest: 0.5, side: THREE.DoubleSide });
  if (m.userData.wind) windMaterial(d, m.userData.wind);
  return d;
}

// ---------- Arten ----------

// Blätter: Farben des Blätterbilds (linear), Einfärbung pro Art
export const GREEN = [[0.16, 0.26, 0.07], [0.22, 0.33, 0.09], [0.12, 0.2, 0.06], [0.28, 0.36, 0.12]];
export const OLIVE = [[0.32, 0.36, 0.24], [0.4, 0.43, 0.3], [0.26, 0.3, 0.2], [0.46, 0.48, 0.36]];
export const PINE = [[0.12, 0.2, 0.08], [0.16, 0.25, 0.1], [0.1, 0.16, 0.07]];
