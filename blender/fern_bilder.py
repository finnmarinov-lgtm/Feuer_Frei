"""Packt die Rundbilder und das Inselblatt fuer das Spiel: public/assets/textures/fern/<karte>[-winter][_fein].webp und
src/world/ferninseln.json. Laeuft mit Blenders Python (numpy) und ffmpeg:
  blender --background --factory-startup --python blender/fern_bilder.py -- aus=<Ordner mit den .npy> [nur=hof,insel] [q=72]
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from fernlib import roh, PANO_MAX

O = dict(a.split('=', 1) for a in sys.argv[sys.argv.index('--') + 1:])
AUS = O['aus']
Q = O.get('q', '72')
ZIEL = os.path.join(os.path.dirname(__file__), '../public/assets/textures/fern')
os.makedirs(ZIEL, exist_ok=True)


def wurzel(A):
    A = A.astype(np.float32)
    a = np.clip(A[..., 3:4], 0, 1)
    return np.concatenate([np.sqrt(np.clip(A[..., :3] / np.maximum(a, 0.02) / PANO_MAX, 0, 1)) * (a > 0.004), a], -1)


def halb(A):
    A = A.astype(np.float32)
    h, w = A.shape[0] // 2 * 2, A.shape[1] // 2 * 2
    A = A[:h, :w]
    return (A[::2, ::2] + A[1::2, ::2] + A[::2, 1::2] + A[1::2, 1::2]) / 4


def sichern(A, name, q):
    f = os.path.join(ZIEL, name)
    roh(wurzel(A), f, q)
    print(name, A.shape[1], 'x', A.shape[0], round(os.path.getsize(f) / 1024), 'KB', flush=True)


nur = O.get('nur', 'hof,hof-winter,halle,hafen,insel,hof-relief,halle-relief,hafen-relief').split(',')
for k in nur:
    if k == 'insel':
        continue
    A = np.load(f'{AUS}/{k}.npy')
    if k.endswith('-relief'):
        # Farbe des Bodens (0 bis 1), auch als Wurzel; Alpha: wo Berge sind
        A = A.astype(np.float32)
        f = os.path.join(ZIEL, f'{k}.webp')
        roh(np.concatenate([np.sqrt(np.clip(A[..., :3], 0, 1)) * (A[..., 3:4] > 0), A[..., 3:4]], -1), f, 62)
        print(k, round(os.path.getsize(f) / 1024), 'KB', flush=True)
        continue
    if A.shape[1] > 5000:
        sichern(A, f'{k}_fein.webp', Q)
        A = halb(A)
    else:
        sichern(A, f'{k}_fein.webp', Q)
    sichern(A, f'{k}.webp', int(Q) + 6)
if 'insel' in nur:
    T = [json.load(open(f'{AUS}/ferninsel{n}.json')) for n in range(9) if os.path.exists(f'{AUS}/ferninsel{n}.json')]
    B = {t['nr']: np.load(f"{AUS}/ferninsel{t['nr']}.npy").astype(np.float32) for t in T}
    # Zeilen fuellen, hohe Tafeln zuerst; 4 Bildpunkte Abstand
    breit = int(O.get('breite', 4096))
    x = y = zeile = 0
    lage = {}
    for t in sorted(T, key=lambda t: -t['mass'][1]):
        w, h = t['mass']
        if x + w + 4 > breit:
            x, y, zeile = 0, y + zeile + 4, 0
        lage[t['nr']] = (x, y)
        x, zeile = x + w + 4, max(zeile, h)
    hoch = (y + zeile + 7) // 8 * 8
    A = np.zeros((hoch, breit, 4), np.float32)
    for t in T:
        (x, y), (w, h) = lage[t['nr']], t['mass']
        A[y:y + h, x:x + w] = B[t['nr']]
        t['uv'] = [round(v, 5) for v in ((x + 0.5) / breit, (y + 0.5) / hoch, (x + w - 0.5) / breit, (y + h - 0.5) / hoch)]
    sichern(A, 'insel_fein.webp', Q)
    sichern(halb(A), 'insel.webp', int(Q) + 6)
    with open(os.path.join(os.path.dirname(__file__), '../src/world/ferninseln.json'), 'w', newline='\n') as f:
        f.write('[\n' + ',\n'.join('  ' + json.dumps({k: (round(t[k], 5) if isinstance(t[k], float) else t[k]) for k in ('von', 'bis', 'oben', 'unten', 'weit', 'uv')}) for t in T) + '\n]\n')
