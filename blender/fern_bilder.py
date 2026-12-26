"""Packt die Rundbilder und das Inselblatt fuer das Spiel: public/assets/textures/fern/<karte>[-winter][_fein].webp und
src/world/ferninseln.json. Legt dabei den Dunst nach der Entfernung darueber (<aus>/tiefe/<karte>.npy, fernsicht.py tiefe=1)
und beruhigt Wald und Fels. Laeuft mit Blenders Python (numpy) und ffmpeg:
  blender --background --factory-startup --python blender/fern_bilder.py -- aus=<Ordner mit den .npy> [nur=hof,insel] [q=72]
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from fernlib import roh, PANO_MAX, HAZE, LUFT

O = dict(a.split('=', 1) for a in sys.argv if '=' in a)
AUS = O['aus']
Q = O.get('q', '72')
ZIEL = os.path.join(os.path.dirname(__file__), '../public/assets/textures/fern')
os.makedirs(ZIEL, exist_ok=True)


def wurzel(A):
    A = A.astype(np.float32)
    a = np.clip(A[..., 3:4], 0, 1)
    return np.concatenate([np.sqrt(np.clip(A[..., :3] / np.maximum(a, 0.02) / PANO_MAX, 0, 1)) * (a > 0.004), a], -1)


H = np.array(HAZE, np.float32)
# Farbe des zusaetzlichen Dunstes: etwas blauer als der Himmel am Horizont
BLAU = H * np.array((0.93, 1.0, 1.09), np.float32)
hell = lambda C: C @ np.array((0.25, 0.65, 0.1), np.float32)


def weich(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def wisch(F, rx, ry):
    """dreimal Kasten = fast Gauss; waagerecht laeuft das Bild rundum"""
    for _ in range(3):
        for r, ax in ((rx, 1), (ry, 0)):
            pad = [(0, 0)] * F.ndim
            pad[ax] = (r + 1, r)
            c = np.cumsum(np.pad(F, pad, mode='wrap' if ax else 'edge'), ax, dtype=np.float64)
            n = F.shape[ax]
            F = ((c[:, 2 * r + 1:2 * r + 1 + n] - c[:, :n]) if ax else (c[2 * r + 1:2 * r + 1 + n] - c[:n])).astype(np.float32) / (2 * r + 1)
    return F


def dunst(A, weit, hoehe, wald=0.0, winter=False):
    """weit: Entfernung je Bildpunkt (m), hoehe: 0 am Horizont bis 1 am Gipfel"""
    A = A.astype(np.float32)
    a = np.clip(A[..., 3:4], 0, 1)
    C = A[..., :3] / np.maximum(a, 0.02)
    # der Dunst aus Blender heraus, damit Wald und Fels unverfaelscht sind
    t0 = np.exp(-np.maximum(weit[..., None] - 120, 0) / np.array(LUFT, np.float32))
    U = np.maximum(C - H * (1 - t0), 0.004) / t0
    berg = (weich(520, 700, weit) * a[..., 0])[..., None]
    # am Berg ist nichts leuchtend blau: vereinzelte Rechenfehler an fernen Kanten (Schiffe und Kraene am Hafen bleiben)
    if wald == 1:
        U[..., 2] = np.where(berg[..., 0] > 0, np.minimum(U[..., 2], U[..., 1] * 1.3), U[..., 2])
    if wald:
        # Baeume einzeln auf hellem Fels lesen sich wie ein Tarnmuster: dichter Bestand wird geschlossen, einzelne treten zurueck
        L = hell(U)
        baum = (weich(1.06, 1.22, U[..., 1] / np.maximum(U[..., 0], 0.01)) * weich(0.2, 0.11, L))[..., None] * berg
        r = max(3, A.shape[1] // 400)
        nb, ng = wisch(baum, r, r // 2), wisch(berg, r, r // 2)
        dicht = weich(0.16, 0.42, nb / np.maximum(ng, 0.02))
        FB = wisch(U * baum, r, r) / np.maximum(wisch(baum, r, r), 0.01)
        FF = wisch(U * (berg - baum), r, r) / np.maximum(wisch(berg - baum, r, r), 0.01)
        korn = (L / np.maximum(hell(wisch(U * berg, r // 2, r // 2) / np.maximum(wisch(berg, r // 2, r // 2), 0.02)), 0.02))[..., None]
        W = FB * (0.86 + 0.32 * np.clip(korn, 0.4, 1.8)) * 1.18
        fels = np.minimum(U, FF * 1.35) * np.array((0.80, 0.83, 0.81), np.float32)
        fels = fels * (1 - baum * 0.55) + FF * 0.62 * baum * 0.55
        neu = fels * (1 - dicht) + (U * baum * 1.18 + W * (1 - baum)) * dicht
        U = U + (neu - U) * berg * wald
    if winter:
        L = hell(U)[..., None]
        rost = weich(0.12, 0.35, (U[..., 0:1] - U[..., 2:3]) / np.maximum(U[..., 0:1], 0.02)) * berg
        U = U + (L * np.array((1.24, 1.13, 1.05), np.float32) - U) * rost * 0.58
    # Anteil Dunst nach Entfernung, am Fuss mehr als am Gipfel
    t = np.interp(weit, (150, 450, 750, 1050, 1500, 2100, 2800, 3800), (0.0, 0.05, 0.19, 0.27, 0.42, 0.56, 0.62, 0.66)).astype(np.float32)
    t = np.clip(t * (1.22 - 0.42 * np.clip(hoehe, 0, 1)), 0, 0.72)[..., None]
    C = U * (1 - t) + BLAU * t
    # halb durchsichtige Raender: Farbe der Nachbarschaft, sonst blitzen dort einzelne Punkte
    voll = weich(0.5, 0.95, a)
    nah = wisch(C * voll, 2, 2) / np.maximum(wisch(voll, 2, 2), 1e-3)
    C = np.where(wisch(voll, 2, 2) > 0.01, nah + (C - nah) * voll, np.minimum(C, BLAU))
    return np.concatenate([C * a, a], -1)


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
    T = np.load(f'{AUS}/tiefe/{k.split("-")[0]}.npy').astype(np.float32)
    weit = T[..., 0] / np.maximum(T[..., 3], 0.02) * 4000
    if weit.shape != A.shape[:2]:
        weit = weit[np.arange(A.shape[0]) * weit.shape[0] // A.shape[0]][:, np.arange(A.shape[1]) * weit.shape[1] // A.shape[1]]
    grad = 18 - (np.arange(A.shape[0], dtype=np.float32) + 0.5) / A.shape[0] * 26
    A = dunst(A, weit, np.broadcast_to((grad / 12)[:, None], weit.shape), {'halle': 1.0, 'hafen': 0.7}.get(k, 0.0), 'winter' in k)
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
        # eine Tafel, eine Entfernung; das Festland liegt weit hinten
        f = 3000.0 if t['nr'] == 8 else (t['weit'] + 1250) / 2
        C = B[t['nr']]
        A[y:y + h, x:x + w] = dunst(C, np.full(C.shape[:2], f, np.float32), np.broadcast_to(1 - (np.arange(h, dtype=np.float32)[:, None] + 0.5) / h, C.shape[:2]))
        t['uv'] = [round(v, 5) for v in ((x + 0.5) / breit, (y + 0.5) / hoch, (x + w - 0.5) / breit, (y + h - 0.5) / hoch)]
    sichern(A, 'insel_fein.webp', Q)
    sichern(halb(A), 'insel.webp', int(Q) + 6)
    with open(os.path.join(os.path.dirname(__file__), '../src/world/ferninseln.json'), 'w', newline='\n') as f:
        f.write('[\n' + ',\n'.join('  ' + json.dumps({k: (round(t[k], 5) if isinstance(t[k], float) else t[k]) for k in ('von', 'bis', 'oben', 'unten', 'weit', 'uv')}) for t in T) + '\n]\n')
