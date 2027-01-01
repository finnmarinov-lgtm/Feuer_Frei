# Baut die Klaenge des Spiels (alles ausser Gewehrschuessen, Explosionen, Schritten, Nachladen und Atomalarm):
#   python bauen.py              alle          python bauen.py panzer-motor 'heli-*'   nur diese
# Braucht Python mit earshot 1.0.0 (rechnet nur auf diesem Rechner) und ffmpeg. Schreibt nach public/assets/sounds.
# teil_a.py: Panzer, Hubschrauber, Raketen, Flugzeuge, Drohne; teil_b.py: Waffen, Granaten, Messer, Treffer, Einschlaege, Bewegung;
# teil_p.py: Schuesse der Pistolen und Maschinenpistolen; teil_c.py: Absprung, Ausruestung, Runde, Bombe, Funk, Kisten, Oberflaeche, Training; teil_e.py: Umgebung.
# Danach python tabelle.py: schreibt src/engine/klaenge.js. gemessen.json: wie laut der frueher erzeugte und der neue Klang
# im Browser sind (gewichtet wie LUFS, lauteste Zehntelsekunde); daraus und aus dem Abstand in tabelle.txt folgt die Lautstaerke im Spiel.
import sys, os, subprocess, json, time, importlib
os.chdir(os.path.dirname(os.path.abspath(__file__)))
from dsp import *
from klang import K
for t in ('teil_a', 'teil_b', 'teil_c', 'teil_p', 'teil_e'):
    if os.path.exists(t + '.py'): importlib.import_module(t)
Z = '../../public/assets/sounds'; RAND = 0.15
def lies(f, d): return json.load(open(f, encoding='utf8')) if os.path.exists(f) else d
S_ = lies('schleifen.json', {}); M = lies('maasse.json', {})
def mp3(x, f, args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', *args, '-map_metadata', '-1', '-fflags', '+bitexact', '-id3v2_version', '0', f], input=np.asarray(x, np.float32).tobytes(), check=True)
def dumpf(x):
    """fast nichts ueber 13 kHz: dann reichen 32 kHz Abtastrate (kleinere Datei)"""
    h = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR); return h[f > 13000].sum() < h.sum() * 10 ** -3.2
def zurueck(f):
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, np.float32).astype(float)
def mass(x):
    h = np.abs(np.fft.rfft(x)) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR); i = np.argmax(np.abs(x))
    return dict(dauer=round(len(x) / SR, 2), spitze=round(20 * np.log10(np.abs(x).max()), 1), laut=round(laut(x), 1), schwer=int(np.sum(f * h) / h.sum()), hoch=round(i / SR, 3))
if __name__ == '__main__':
    w = sys.argv[1:] or list(K)
    w = [n for n in K if n in w or any(a.endswith('*') and n.startswith(a[:-1]) for a in w)]
    for n in w:
        k = K[n]; t = time.time()
        for alt in [f for f in os.listdir(Z) if f == n + '.mp3' or (f.startswith(n + '-') and f[len(n) + 1:-4].isdigit())]: os.remove(f'{Z}/{alt}')
        if k['art'] == 'schleife':
            x, L = k['f']()
            if k['fest']:
                y = runden(x, RAND); L = len(x) / SR; r = 1
            else:
                y, L, r = schleife_suche(np.asarray(x), L, 0.45, 0.2, 0.02, RAND)
            y = spitze(y, -3); f = f'{Z}/{n}.mp3'; mp3(y, f, ['-ar', '24000', '-b:a', f'{k["kbit"]}k']); S_[n] = round(L, 4)
            z = zurueck(f); a = int(RAND * SR); m = int(round(L * SR)); g = 960
            # Naht: Sprung von Ende zu Anfang im Vergleich zum ueblichen Schritt, und Pegel kurz davor und danach
            sp = abs(z[a] - z[a + m - 1]); ub = np.percentile(np.abs(np.diff(z)), 95); p = lambda q: 10 * np.log10((q ** 2).mean() + 1e-12)
            M[n] = [dict(**mass(z[a:a + m]), schleife=round(L, 3), aehnlich=round(float(r), 2), sprung=round(float(sp / ub), 2), pegel=round(p(z[a:a + g * 4]) - p(z[a + m - g * 4:a + m]), 1), kb=round(os.path.getsize(f) / 1024, 1))]
        else:
            xs = [np.asarray(x) for x in k['f']()]
            assert all(np.isfinite(x).all() and len(x) > 200 for x in xs), n
            M[n] = []
            for i, x in enumerate(satz(xs, -1.2), 1):
                f = f'{Z}/{n}-{i}.mp3' if len(xs) > 1 else f'{Z}/{n}.mp3'; mp3(fade(x, 0.0008, 0.004), f, [*(['-ar', '32000'] if dumpf(x) or len(x) > 0.5 * SR else []), '-q:a', str(k['q'] + (len(x) > 0.5 * SR) + (len(x) > 1.0 * SR))])
                M[n].append(dict(**mass(zurueck(f)), kb=round(os.path.getsize(f) / 1024, 1)))
        m = M[n]; print(f"{n}: " + ' | '.join(f"{e['dauer']}s Sp{e['spitze']} L{e['laut']} {e['schwer']}Hz {e['kb']}KB" + (f" r{e['aehnlich']} sprung{e['sprung']} pegel{e['pegel']}" if 'sprung' in e else '') for e in m), f'({time.time() - t:.1f}s)', flush=True)
        json.dump(S_, open('schleifen.json', 'w')); json.dump(M, open('maasse.json', 'w'))
    g = {}
    for n in M:
        if n in K: g[n] = sum(e['kb'] for e in M[n])
    print('zusammen', round(sum(g.values())), 'KB,', sum(len(M[n]) for n in g), 'Dateien')
