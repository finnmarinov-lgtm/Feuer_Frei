// Holt aus dem laufenden Spiel, was blender/fernsicht.py und blender/ferninseln.py brauchen: den Plan der drei Arenen
// (Orte, Straßen, Felder, Bäume), ihre Höhen, das gemalte Luftbild, die besonderen Bauten und die Bäume als Dreiecke.
//   npm run dev                                        (Entwicklungsserver, hier http://localhost:5173/)
//   node blender/fernsicht_plan.mjs <Ordner> [Adresse]
// Danach: blender --background --factory-startup --python blender/fernsicht.py -- karte=hof daten=<Ordner> aus=<Ordner> [schnee=1] [relief=1]
//         blender ... --python blender/ferninseln.py -- daten=<Ordner> aus=<Ordner>
//         blender ... --python blender/fern_bilder.py -- aus=<Ordner>       (packt alles nach public/assets/textures/fern)
// Nur nötig, wenn sich landplan.js, landpaint.js oder die Höhen in landscape.js geändert haben.
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from '../scripts/testlauf/chrome.mjs';

const [ziel, adresse = 'http://localhost:5173/'] = process.argv.slice(2);
mkdirSync(ziel, { recursive: true });
const chrome = await launch({ gpu: 'nvidia', size: [640, 360], port: 9344 });
const p = await chrome.page();
const start = async (karte) => {
  await p.goto(adresse);
  await p.until('!!window.__game');
  await p.eval(`__game.settings.quality='niedrig'; __game.applySettings(); __game.startMatch('${karte}'); 1`);
  await p.until('__game.state === "playing" && !__game.compiling');
};

for (const karte of ['hof', 'halle', 'hafen']) {
  await start(karte);
  const info = JSON.parse(await p.eval(`await (async () => {
      const T = await import('/node_modules/.vite/deps/three.js').catch(() => null);
      const l = __game.landscape, u = l.mats.solid.uniforms, P = l.plan; const v = (x) => x && (x.isColor ? [x.r, x.g, x.b] : x.toArray());
      const licht = {}; for (const k of ['uSunDir','uSunColor','uAmb0','uAmbX','uAmbY','uAmbZ','uGlare']) licht[k] = v((u[k] || l.mats.land.uniforms[k]).value);
      licht.haze = v(__game.env.sky.material.uniforms.uHaze.value); licht.sonne = v(l.sun);
      const plan = {}; for (const k of Object.keys(P)) { try { plan[k] = k === 'roads' ? P[k].map((r) => ({ pts: [...r], w: r.w, near: r.near })) : JSON.parse(JSON.stringify(P[k])); } catch (e) { plan[k] = String(e); } }
      window.__netze = [];
      const G = new l.group.constructor(); const F = l._part((x, z) => Math.hypot(x, z) >= 95); l._buildings({ ...F, houses: [] }, G); l._things((await import('/src/world/landplan.js')).KIND[l.kind], F, G);
      const netze = [];
      for (const o of G.children) { const g = o.geometry, a = g.attributes; const e = { name: o.name, n: a.position.count, idx: !!g.index, inst: o.count || 0 };
        window.__netze.push([a.position.array, a.color ? a.color.array : new Float32Array(0), g.index ? new Uint32Array(g.index.array) : new Uint32Array(0), o.isInstancedMesh ? o.instanceMatrix.array : new Float32Array(0), o.instanceColor ? o.instanceColor.array : new Float32Array(0)]); netze.push(e); }
      const N = 1025, H = 1800; const h = new Float32Array(N * N), m = new Float32Array(N * N); const K = (await import('/src/world/landplan.js')).KIND[l.kind];
      for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) { const x = -H + 2 * H * k / (N - 1), z = -H + 2 * H * j / (N - 1); h[i] = l.height(x, z); m[i] = l._mount(x, z, K); }
      window.__h = h; window.__m = m;
      const { woodAt } = await import('/src/world/landplan.js'); const w = new Float32Array(257 * 257); for (let j = 0, i = 0; j < 257; j++) for (let k = 0; k < 257; k++, i++) w[i] = K.woods ? woodAt(-H + 2 * H * k / 256, -H + 2 * H * j / 256, K) : 0; window.__w = w;
      window.__b64 = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
      const c = l.over.image; let bild = ''; try { bild = c.toDataURL('image/png').split(',')[1]; } catch (e) { bild = ''; }
      return JSON.stringify({ kind: l.kind, K, size: __game.map?.size, licht, plan, netze, overArt: c?.constructor?.name, overB: [c?.width, c?.height], bild, sea: P.ships?.length });
    })()`));
  const { bild, ...rest } = info;
    if (bild) writeFileSync(`${ziel}/${karte}-luftbild.png`, Buffer.from(bild, 'base64'));
    writeFileSync(`${ziel}/${karte}.json`, JSON.stringify(rest));
    for (const k of ['h', 'm', 'w']) writeFileSync(`${ziel}/${karte}-${k}.bin`, Buffer.from(await p.eval(`__b64(window.__${k})`), 'base64'));
    for (const [i, n] of rest.netze.entries()) for (const [j, k] of ['pos', 'col', 'idx', 'mat', 'icol'].entries()) writeFileSync(`${ziel}/${karte}-netz${i}-${k}.bin`, Buffer.from(await p.eval(`__b64(window.__netze[${i}][${j}])`), 'base64'));
  console.log(karte, rest.plan.houses.length, 'Häuser', rest.plan.trees.length, 'Bäume');
}
const r = JSON.parse(await p.eval(`await (async () => {
    const { baumVorlagen } = await import('/src/world/baumvorlagen.js'); const v = baumVorlagen(__game.landscape.assets);
    const b64 = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
    const bild = (im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); return c.toDataURL('image/png').split(',')[1]; };
    const out = { arten: {}, zweige: bild(v.zweige), fern: bild(v.fern), groesse: [v.zweige.width, v.zweige.height, v.fern.width] };
    const geo = (g) => ({ pos: b64(g.attributes.position.array), uv: b64(g.attributes.uv.array), nor: b64(g.attributes.normal.array), col: b64(g.attributes.color.array), idx: b64(new Uint32Array(g.index.array)) });
    for (const [k, l] of Object.entries(v.arten)) out.arten[k] = l.slice(0, 2).map((s) => { const st = s.stufen[Math.min(1, s.stufen.length - 1)]; return { hoehe: s.hoehe, breit: s.breit, laub: geo(st.laub), rinde: geo(st.rinde), n: st.laub.index.count / 3 }; });
    return JSON.stringify(out); })()`));
  writeFileSync(`${ziel}/zweige.png`, Buffer.from(r.zweige, 'base64')); writeFileSync(`${ziel}/fern.png`, Buffer.from(r.fern, 'base64'));
  writeFileSync(`${ziel}/baeume.json`, JSON.stringify(r.arten));
await chrome.close();
