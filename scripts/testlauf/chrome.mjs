// Eigenes Chrome (ohne Fenster) für Messungen und Tests fernsteuern, ohne zusätzliche Pakete.
// Wichtig für die Leistung: gpu 'intel' zwingt Chrome auf den schwachen eingebauten Grafikchip des
// Laptops (Intel UHD), 'nvidia' auf die RTX 4060. So lässt sich messen, wie das Spiel auf schwachen
// Rechnern läuft, statt es zu schätzen.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Chrome starten. gpu: 'intel' | 'nvidia' | 'software'; size: [Breite, Höhe]; uncapped: ohne Grenze
 * durch den Bildschirm (misst den echten Durchsatz); port: Anschluss für die Fernsteuerung
 */
export async function launch({ gpu = 'intel', size = [1920, 1080], uncapped = true, port = 9333, headless = true, args = [] } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'ff-chrome-'));
  const flags = [
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${size[0]},${size[1]}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required',
    '--force-device-scale-factor=1', '--lang=de',
  ];
  if (headless) flags.push('--headless=new', '--hide-scrollbars');
  if (gpu === 'intel') flags.push('--force_low_power_gpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist');
  else if (gpu === 'nvidia') flags.push('--force_high_performance_gpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist');
  else flags.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  if (uncapped) flags.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
  flags.push(...args, 'about:blank');
  const proc = spawn(CHROME, flags, { stdio: 'ignore' });
  let version = null;
  for (let i = 0; i < 60 && !version; i++) {
    await sleep(200);
    version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null);
  }
  if (!version) throw new Error('Chrome antwortet nicht');
  const browser = {
    port,
    /** neuer Tab; liefert die Fernsteuerung dafür */
    async page(url = 'about:blank') {
      const t = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' }).then((r) => r.json());
      return connect(t.webSocketDebuggerUrl, size);
    },
    async close() {
      proc.kill();
      await sleep(500);
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // der Ordner liegt im Temp-Verzeichnis, Windows räumt ihn später auf
      }
    },
  };
  return browser;
}

async function connect(wsUrl, size) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  let id = 0;
  const pending = new Map();
  const logs = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p?.rej(new Error(m.error.message));
      else p?.res(m.result);
      return;
    }
    if (m.method === 'Runtime.consoleAPICalled') {
      logs.push(`[${m.params.type}] ${m.params.args.map((a) => a.value ?? a.description ?? a.unserializableValue ?? '').join(' ')}`.slice(0, 600));
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      logs.push(`[exception] ${d.exception?.description || d.text}`.slice(0, 900));
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id;
    pending.set(n, { res, rej });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
  const page = {
    send, logs,
    goto: (url) => send('Page.navigate', { url }),
    /** JavaScript im Tab ausführen (auch async), liefert den Wert */
    async eval(code, timeout = 60000) {
      const r = await Promise.race([
        send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true, userGesture: true, replMode: true }),
        sleep(timeout).then(() => { throw new Error(`Zeit abgelaufen: ${code.slice(0, 80)}`); }),
      ]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async until(code, ms = 60000, every = 200) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await page.eval(code).catch(() => false)) return true;
        await sleep(every);
      }
      return false;
    },
    async shot(file, quality = 80) {
      const r = await send('Page.captureScreenshot', { format: file.endsWith('.jpg') ? 'jpeg' : 'png', quality: file.endsWith('.jpg') ? quality : undefined });
      writeFileSync(file, Buffer.from(r.data, 'base64'));
      return file;
    },
    key: async (code, key = '', type = 'rawKeyDown') => send('Input.dispatchKeyEvent', { type, code, key }),
    resize: (w, h, dpr = 1, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile }),
    sleep,
    close: () => ws.close(),
  };
  return page;
}

export { sleep };
