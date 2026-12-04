// Leistung messen (nur Entwicklung): startet ein eigenes Chrome auf dem gewünschten Grafikchip, spielt
// eine feste Szene und misst Bilder pro Sekunde und Zeit auf der Grafikkarte.
// Aufruf (der Entwicklungsserver muss laufen):
//   node scripts/testlauf/leistung.mjs --gpu=intel --map=hafen --quality=niedrig --scale=1 --size=1920x1080
//   (dazu --bomber für die Luftansicht aus dem Bomber, --atom für die Explosion von weitem,
//   --menu für das Hauptmenü: einmal mit der eigenen Figur in der Mitte, einmal ohne)
import { launch } from './chrome.mjs';

const opt = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const gpu = opt.gpu || 'intel';
const size = (opt.size || '1920x1080').split('x').map(Number);
const maps = (opt.map || 'hof,hafen').split(',');
const qualities = (opt.quality || 'niedrig').split(',');
const scales = (opt.scale || '1').split(',').map((v) => (v === 'auto' ? v : Number(v)));
const secs = Number(opt.secs || 6);
const url = opt.url || 'http://localhost:5173/';

const browser = await launch({ gpu, size, uncapped: opt.vsync ? false : true });
const page = await browser.page();
try {
  await page.goto(url);
  if (!(await page.until('!!window.__game && !document.getElementById("menu").hidden', 90000))) throw new Error(`Spiel lädt nicht\n${page.logs.join('\n')}`);
  console.log('Grafik:', await page.eval(`(() => { const gl = __game.renderer.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })()`));
  // feste Szene: Training, Kamera an festen Punkten, Bild für Bild so schnell wie möglich
  await page.eval(`
    window.__mess = async (secs) => {
      const g = __game;
      const gl = g.renderer.renderer.getContext();
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const qs = [];
      const gpuMs = [];
      let frames = 0, cpu = 0;
      const render = g.renderer.render.bind(g.renderer);
      g.renderer.render = (s) => {
        const t = performance.now();
        let q = null;
        if (ext && qs.length < 60) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
        render(s);
        if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); qs.push(q); }
        while (qs.length && gl.getQueryParameter(qs[0], gl.QUERY_RESULT_AVAILABLE)) {
          const r = qs.shift();
          if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpuMs.push(gl.getQueryParameter(r, gl.QUERY_RESULT) / 1e6);
          gl.deleteQuery(r);
        }
        cpu += performance.now() - t;
      };
      const times = [];
      const t0 = performance.now();
      await new Promise((done) => {
        let last = performance.now();
        const step = () => {
          const now = performance.now();
          times.push(now - last);
          last = now;
          frames++;
          if (now - t0 > secs * 1000) done();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      g.renderer.render = render;
      const dur = (performance.now() - t0) / 1000;
      const sort = (l) => [...l].sort((a, b) => a - b);
      const q = (l, f) => l.length ? Math.round(sort(l)[Math.min(l.length - 1, Math.floor(l.length * f))] * 100) / 100 : null;
      const info = g.renderer.renderer.info;
      return { fps: Math.round(frames / dur * 10) / 10, bildMedian: q(times, 0.5), bildP95: q(times, 0.95), gpuMedian: q(gpuMs, 0.5), gpuP95: q(gpuMs, 0.95), n: gpuMs.length,
        zeichnenCpu: Math.round(cpu / Math.max(1, frames) * 100) / 100, puffer: [g.renderer.renderer.domElement.width, g.renderer.renderer.domElement.height], scale: g.renderer.renderScale, q: g.renderer.qualityKey };
    };
    true`);
  // --menu: im Hauptmenü bleiben (die Kamera kreist über der Karte), erst mit der Figur messen, dann
  // ohne sie (Vorschau aus: kein zweiter Zeichendurchgang)
  if (opt.menu) {
    for (const map of maps) {
      for (const quality of qualities) {
        for (const scale of scales) {
          await page.eval(`__game.settings.quality = ${JSON.stringify(quality)}; __game.settings.renderScale = ${JSON.stringify(scale)}; __game.applySettings(); __game.settings.fullscreen = false;`);
          await page.eval(`document.querySelector('#menu-map [data-v="${map}"]').click(); 1`);
          await page.sleep(3500);
          await page.eval(`__game.showcase.visible = true; 1`);
          const mit = await page.eval(`await __mess(${secs})`, secs * 1000 + 30000);
          await page.eval(`__game.showcase.visible = false; 1`);
          const ohne = await page.eval(`await __mess(${secs})`, secs * 1000 + 30000);
          await page.eval(`__game.showcase.visible = true; 1`);
          console.log(`Menü ${map} ${quality} ${scale} mit Figur: `, JSON.stringify(mit));
          console.log(`Menü ${map} ${quality} ${scale} ohne Figur:`, JSON.stringify(ohne));
        }
      }
    }
  }
  for (const map of opt.menu ? [] : maps) {
    for (const quality of qualities) {
      for (const scale of scales) {
        await page.eval(`__game.settings.quality = ${JSON.stringify(quality)}; __game.settings.renderScale = ${JSON.stringify(scale)}; __game.applySettings(); __game.settings.fullscreen = false;`);
        await page.eval(`__game.state === 'playing' || document.getElementById('btn-start').click(); 1`).catch(() => {});
        await page.until('__game.state === "playing"', 15000);
        await page.eval(`if (__game.arena.mapId !== ${JSON.stringify(map)}) { __game.startMatch(${JSON.stringify(map)}); } document.getElementById('click-resume').hidden = true; 1`);
        await page.sleep(2500);
        // Blick quer über die Karte
        await page.eval(`(() => { const g = __game; g.state = 'playing'; g.player.yaw = -1.2; g.player.pitch = -0.03; return 1; })()`);
        // --bomber: im Bomber über der Umgebung (Luftansicht), --atom: dazu die Explosion von weitem
        if (opt.bomber || opt.atom) {
          await page.eval(`__game.flight.begin(); 1`);
          await page.sleep(2500);
        }
        if (opt.atom) {
          await page.eval(`(() => { const f = __game.flight; f.pos.set(-260, 300, 30); f.yaw = f.aimYaw = f.camYaw = Math.atan2(f.pos.x, f.pos.z); f._drop(); return 1; })()`);
          // auf den Einschlag warten statt einer festen Zeit: Im Test-Chrome läuft die Spielzeit bei langen
          // Bildern (über 0,1 s) hinter der Uhr her, nach 9 s war die Bombe am Hafen noch nicht unten
          if (!(await page.until('__game.nuke.cine', 20000))) console.log('Achtung: kein Einschlag nach 20 s');
          await page.sleep(2500);
        }
        if (opt.bomber || opt.atom) {
          console.log('Luftansicht:', await page.eval(`JSON.stringify({ flug: __game.flight.state, luft: __game.aerial, atom: __game.nuke.cine, aufrufe: __game.renderer.renderer.info.render.calls, dreiecke: __game.renderer.renderer.info.render.triangles })`));
        }
        const r = await page.eval(`await __mess(${secs})`, secs * 1000 + 30000);
        console.log(`${map} ${quality} ${scale}:`, JSON.stringify(r));
      }
    }
  }
  const err = page.logs.filter((l) => /error|exception/i.test(l));
  if (err.length) console.log('Fehler:', err.slice(0, 5).join('\n'));
} finally {
  page.close();
  await browser.close();
}
