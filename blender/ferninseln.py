"""Ferne Inseln rund um die Insel-Karte: acht Inseln und ein Stueck Festland im Dunst, einzeln mit Cycles von der Mitte der
Karte aus aufgenommen und in ein Blatt mit Alpha gepackt. Im Spiel stehen sie als gebogene Tafeln an ihrer Kueste im
Meer (world/fernsicht.js): So verschieben sie sich beim Laufen und Fliegen richtig gegeneinander und schweben auch aus
der Luft nicht ueber dem Horizont.

  blender --background --factory-startup --python blender/ferninseln.py -- daten=<Ordner> aus=<Ordner> [fein=44] [proben=48] [nur=0,3]
"""
import json, math, os, sys, time
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from fernlib import *  # noqa

O = dict(a.split('=', 1) for a in sys.argv[sys.argv.index('--') + 1:])
DATEN, AUS = O['daten'], O['aus']
FEIN, PROBEN = float(O.get('fein', 44)), int(O.get('proben', 48))
AUGE = 6.0
D = json.load(open(f'{DATEN}/hafen.json'))
K = D['K']
T0 = time.time()
# Winkel (wie atan2(z, x)), Abstand, Halbmesser, Hoehe, Felswand (0 bis 1), Dorf (Haeuser), Wald
INSELN = [
    (0.35, 1250, 420, 250, 0.35, 46, 0.6), (0.72, 1500, 260, 135, 0.2, 14, 0.7), (1.75, 1050, 200, 78, 0.95, 5, 0.2), (2.60, 1450, 520, 310, 0.35, 34, 0.75),
    (3.05, 1300, 210, 105, 0.7, 0, 0.35), (4.05, 1150, 340, 128, 0.12, 40, 0.95), (4.90, 1500, 380, 235, 0.5, 18, 0.6), (5.45, 950, 105, 52, 1.0, 0, 0.0),
]
c3 = lambda *v: np.array(v, np.float32)
laeden = [(0.05, 0.20, 0.27), (0.09, 0.19, 0.11), (0.25, 0.13, 0.07), (0.33, 0.33, 0.31)]


def leeren():
    for o in list(bpy.data.objects):
        if o.name != 'Sonne':
            bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes):
        if m.users == 0:
            bpy.data.meshes.remove(m)


def insel(nr, a, d, R, H, wand, dorf, wald):
    rng = np.random.default_rng(100 + nr)
    s = nr * 13 + 5
    N = 720
    half = 1.45 * R
    cell = 2 * half / (N - 1)
    ax = np.linspace(-half, half, N, dtype=np.float32)
    x, z = np.meshgrid(ax, ax)
    # Umriss mit Buchten und Landzungen, laenger als breit (quer zur Blickrichtung)
    q = a + math.pi / 2
    u, v = x * math.cos(q) + z * math.sin(q), -x * math.sin(q) + z * math.cos(q)
    v = v * 1.25
    e = np.hypot(u, v) / R + (fbm(x / (R * 0.5), z / (R * 0.5), s) - 0.5) * 0.85 + (fbm(x / (R * 0.16), z / (R * 0.16), s + 3) - 0.5) * 0.22
    k = smooth(1.02, 0.12, e)
    wx, wz = x + (fbm(x / (R * 0.4), z / (R * 0.4), s + 1) - 0.5) * R * 0.45, z + (fbm(x / (R * 0.4), z / (R * 0.4), s + 2) - 0.5) * R * 0.45
    g = grate(wx / (R * 0.62), wz / (R * 0.62), s + 5, 6)
    h = H * (k ** 1.35 * (0.55 + 0.7 * g)) + 9 * smooth(1.0, 0.8, e) * fbm(x / 70, z / 70, s + 6)
    # Felswand an einem Teil der Kueste
    w = wand * smooth(0.35, 0.65, fbm(x / (R * 0.7) + 9, z / (R * 0.7), s + 8) + wand * 0.35 - 0.1)
    h += w * smooth(1.0, 0.93, e) * (10 + 26 * fbm(x / (R * 0.3), z / (R * 0.3), s + 9)) * min(1.6, H / 90)
    h -= 14 * smooth(0.98, 1.12, e) + 1.5
    maske = smooth(6, 30, h)
    vor = h.copy()
    h = tropfen(h, cell, maske, rng, runden=6, n=60000, schritte=56)
    h = hang(h, cell, 0.62 + 0.5 * wand, 60, maske * (1 - 0.85 * w))
    st = 24.0
    t = (h + 18 * fbm(x / 150, z / 150, s + 11)) / st
    f = t - np.floor(t)
    h += (smooth(0.2, 0.8, f) - f) * st * maske * 0.6 * smooth(0.35, 0.6, fbm(x / 170, z / 170, s + 12))
    h += maske * ((grate(x / 24, z / 24, s + 13, 4) - 0.45) * 5 + (fbm(x / 7, z / 7, s + 14, 3) - 0.5) * 2.4)
    gz, gx = np.gradient(h, cell)
    steil = np.hypot(gx, gz)
    n2, n3 = fbm(x / 6, z / 6, 40, 3), fbm(x / 26, z / 26, 41, 4)
    N1 = fbm(x / 90, z / 90, s + 20)[..., None]
    col = mix(c3(0.20, 0.195, 0.09), c3(0.34, 0.29, 0.155), N1)
    macchia = smooth(0.34, 0.50, n2 * 0.55 + n3 * 0.45 + (wald - 0.5) * 0.14) * (1 - smooth(0.95, 1.4, steil))
    col = mix(col, c3(0.085, 0.108, 0.045), macchia[..., None] * 0.85)
    fels = mix(c3(0.255, 0.225, 0.185), c3(0.42, 0.38, 0.32), fbm(x / 80, (h * 4 + z) / 40, 7)[..., None])
    if nr in (3, 5):
        fels = fels * c3(1.02, 0.88, 0.78)
    band = 0.76 + 0.38 * noise((h + 9 * fbm(x / 60, z / 60, 5)) / 4.2, x / 200, 78)
    fw = smooth(0.9, 1.35, steil + (n2 - 0.5) * 0.5 + (n3 - 0.5) * 0.4)
    col = mix(col, fels * (band * (0.75 + 0.5 * n2))[..., None], fw[..., None])
    ab = np.clip((h - vor) / 9, 0, 1) * smooth(0.3, 0.55, steil)
    col = mix(col, c3(0.36, 0.32, 0.25), (ab * 0.5)[..., None])
    # Strand, darunter nasser Sand, an Felskuesten dunkler Rand
    sand = (1 - smooth(1.2, 4.2, h + (n3 - 0.5) * 3)) * (1 - smooth(0.35, 0.7, steil))
    col = mix(col, c3(0.66, 0.56, 0.41), sand[..., None])
    col = mix(col, c3(0.16, 0.13, 0.10), ((1 - smooth(0.2, 2.2, h)) * smooth(0.4, 0.8, steil) * 0.7)[..., None])
    ox, oz = math.cos(a) * d, math.sin(a) * d
    m = {'boden': stoff('Boden', koernung=(0.9, 0.28), fels=0.45, hoeckerig=0.4), 'putz': stoff('Putz', koernung=(1.4, 0.14)), 'dach': stoff('Dach', ziegel=True, koernung=(0.9, 0.3)),
         'glas': stoff('Glas'), 'ding': stoff('Ding', koernung=(2, 0.1)), 'weg': stoff('Weg', koernung=(1, 0.2))}
    netz_ringe('Insel', x + ox, h, z + oz, col, m['boden'], zu=False)
    H_ = lambda px, pz: bilinear(h, (np.asarray(px, np.float32) - ox + half) / cell, (np.asarray(pz, np.float32) - oz + half) / cell)
    # Blick frei? Der Weg zur Mitte der Karte darf nicht hinter einem Berg liegen
    rx, rz = -math.cos(a), -math.sin(a)

    def frei(px, pz, py):
        l = np.linspace(8, 2 * R, 60)
        qx, qz = px + rx * l, pz + rz * l
        gut = (np.abs(qx - ox) < half * 0.98) & (np.abs(qz - oz) < half * 0.98)
        return not np.any((H_(qx, qz) > py + (AUGE - py) * l / d + 1) & gut)
    B = Bau()
    if dorf:
        vorn = (x * rx + z * rz) > 0.1 * R
        kand = np.flatnonzero(vorn & (h > 5) & (h < 45) & (steil < 0.45))
        mitte = None
        for _ in range(300):
            if not len(kand):
                break
            j = rng.choice(kand)
            px, pz = float(x.flat[j]) + ox, float(z.flat[j]) + oz
            if frei(px, pz, float(h.flat[j])):
                mitte = (px, pz)
                break
        if mitte:
            belegt = []
            for i in range(dorf * 7):
                w_, r_ = rng.random() * 6.283, 10 + 75 * rng.random() ** 0.75 * (dorf / 40) ** 0.5
                px, pz = mitte[0] + math.cos(w_) * r_, mitte[1] + math.sin(w_) * r_
                y = float(H_(px, pz))
                if y < 3 or y > 95 or len(belegt) >= dorf or any(math.hypot(px - p, pz - q_) < 11.5 for p, q_ in belegt):
                    continue
                belegt.append((px, pz))
                weiss = rng.random() < 0.6
                wd = [0.80, 0.785, 0.74] if weiss else [v_ * 0.95 for v_ in K['walls'][rng.integers(len(K['walls']))]]
                hh = {'x': px, 'z': pz, 'w': 9 + 4 * rng.random(), 'd': 7 + 2 * rng.random(), 'yaw': a + math.pi / 2 + rng.normal() * 0.3, 'h': 3.4 * int(rng.integers(1, 4)), 'wall': wd,
                      'roof': 'flat' if rng.random() < 0.25 else 'gable', 'par': 0.7, 'pitch': 0.5, 'top': K['roofs'][rng.integers(len(K['roofs']))]}
                haus(B, hh, y - 3, rng, laeden, 'kueste')
            kirche(B, mitte[0], mitte[1], float(H_(*mitte)) - 1, a, K, 'kueste')
            # Mole und Boote unten am Wasser
            l = np.linspace(0, R, 200)
            yy = H_(mitte[0] + rx * l, mitte[1] + rz * l)
            ufer = l[np.argmax(yy < 0.5)] if np.any(yy < 0.5) else None
            if ufer:
                px, pz = mitte[0] + rx * (ufer + 12), mitte[1] + rz * (ufer + 12)
                B.kasten('putz', px, -3, pz, 26, 3, 4.2, a, [0.5, 0.47, 0.41])
                for i in range(9):
                    t_ = rng.normal() * 45
                    bx, bz = px - math.sin(a) * t_, pz + math.cos(a) * t_
                    B.kasten('ding', bx, -1.2, bz, 3.4, 1.1, 1.5, a + rng.random() * 3, [0.75, 0.75, 0.73] if i % 3 else [0.08, 0.2, 0.36])
                    if i % 2:
                        B.kasten('ding', bx, 0, bz, 0.09, 0.09, 8, 0, [0.7, 0.7, 0.68])
            # Strasse vom Dorf in Kehren den Hang hinauf
            p, (px, pz) = [], mitte
            for i in range(int(150 * H / 250)):
                y = float(H_(px, pz))
                gxx, gzz = float(H_(px + 6, pz) - H_(px - 6, pz)), float(H_(px, pz + 6) - H_(px, pz - 6))
                ln = math.hypot(gxx, gzz) + 1e-6
                seite = 1 if (i // 17) % 2 else -1
                hin = (gxx / ln * 0.3 - gzz / ln * seite, gzz / ln * 0.3 + gxx / ln * seite)
                px, pz = px + hin[0] * 5, pz + hin[1] * 5
                p.append((px, pz))
            p = np.array(p, np.float32)
            band_legen(B, p, H_(p[:, 0], p[:, 1]), H_(p[:, 0], p[:, 1]) > 4, -2.6, 2.6, 0.7, [0.5, 0.44, 0.35], 'weg', H_)
    if nr in (2, 4):
        # Leuchtturm auf der vorderen Klippe
        j = np.argmax((x * rx + z * rz) * (h > 14) - np.abs(x * rz - z * rx) * 0.4)
        px, pz, y = float(x.flat[j]) + ox - rx * 6, float(z.flat[j]) + oz - rz * 6, 0
        y = float(H_(px, pz))
        for i, r in enumerate((2.6, 2.4, 2.2, 2.0, 1.85)):
            B.kasten('putz', px, y + i * 4 - 1, pz, r, r, 4, a + i * 0.0, [0.85, 0.84, 0.8] if i % 2 == 0 else [0.5, 0.08, 0.05])
        B.kasten('glas', px, y + 19, pz, 1.4, 1.4, 2.2, a, [0.05, 0.05, 0.05], [0.4, 0.07, 0.05])
    B.bauen(m)
    # Baeume und Buesche
    fern = fernbaeume(0)
    dichte = macchia * smooth(3, 9, h) * (1 - fw)
    for name, abst, gr0, gr1, n in (('fernlaub', 30 / max(0.05, wald), 4.5, 5, 12000), ('busch', 9, 1.8, 2.4, 26000)):
        z_ = dichte * (smooth(0.45, 0.6, fbm(x / 60, z / 60, s + 30)) if name == 'fernlaub' else 1) * cell * cell / abst
        wo = np.flatnonzero(rng.random(z_.shape) < z_ * min(1, n / max(1, z_.sum())))
        jx, jz = x.flat[wo] + ox, z.flat[wo] + oz
        for i in range(3):
            sl = slice(i, None, 3)
            streuen(f'{name}{i}', [fern[name][i]], jx[sl], h.flat[wo][sl] - 0.4, jz[sl], (gr0 + gr1 * rng.random(len(wo)))[sl], rng.random(len(wo))[sl] * 6.28)
    # Bloecke vor der Kueste
    kand = np.flatnonzero((h > -6) & (h < 2.5) & (w > 0.4))
    if len(kand):
        j = rng.choice(kand, min(260, len(kand)), replace=False)
        for i, o in enumerate(felsen(m['boden'], c3(0.30, 0.265, 0.215))):
            sl = slice(i, None, 3)
            streuen(f'fels{i}', [o], x.flat[j][sl] + ox, h.flat[j][sl], z.flat[j][sl] + oz, (3 + 12 * rng.random(len(j)) ** 3)[sl], rng.random(len(j))[sl] * 6.28)


def festland():
    """langer Kuestenstreifen weit weg, fast nur noch Umriss im Dunst"""
    a0, a1 = 5.62, 6.45
    rr = np.linspace(5200, 11000, 260, dtype=np.float32)
    aa = np.linspace(a0, a1, 1400, dtype=np.float32)
    R, W = np.meshgrid(rr, aa, indexing='ij')
    x, z = np.cos(W) * R, np.sin(W) * R
    rand = smooth(0, 0.22, (W - a0) / (a1 - a0)) * smooth(1, 0.8, (W - a0) / (a1 - a0))
    h = (grate(x / 2600, z / 2600, 5, 6) * 620 + grate(x / 700, z / 700, 9, 4) * 130) * smooth(5300, 8000, R + (fbm(x / 900, z / 900, 3) - 0.5) * 900) * rand - 6
    n = fbm(x / 160, z / 160, 4)[..., None]
    col = mix(c3(0.13, 0.15, 0.07), c3(0.40, 0.36, 0.29), smooth(0.4, 0.65, n))
    netz_ringe('Festland', x, h, z, col, stoff('Boden', koernung=(0.02, 0.3)), zu=False)


welt(D['licht'])
teile = []
nur = [int(v) for v in O['nur'].split(',')] if 'nur' in O else list(range(9))
for nr in nur:
    leeren()
    for mm in list(bpy.data.materials):
        bpy.data.materials.remove(mm)
    if nr < 8:
        a, d, R, H = INSELN[nr][:4]
        insel(nr, *INSELN[nr])
        w = math.degrees(math.asin(min(0.95, 1.36 * R / d)))
        fein, vorn = FEIN, d - 0.72 * R
    else:
        festland()
        a, w, fein, vorn = (5.62 + 6.45) / 2, math.degrees(0.415), FEIN / 3, 1540
    see(-1.0)
    top = 8.0 if nr == 8 else 1.5 + math.degrees(math.atan(H * 1.35 / (d - 0.3 * R)))
    breit, hoch = int(2 * w * fein), int((top + 1.0) * fein)
    f = f'{AUS}/ferninsel{nr}.exr'
    rundbild(AUGE, -1.0, top, breit, hoch, PROBEN, f, -w, w, dreh=a + math.pi / 2)
    A = exr_lesen(f)
    # leeren Rand abschneiden
    zl, sp = np.flatnonzero(A[..., 3].max(1) > 0.02), np.flatnonzero(A[..., 3].max(0) > 0.02)
    y0, y1, x0, x1 = max(0, int(zl[0]) - 2), min(hoch, int(zl[-1]) + 3), max(0, int(sp[0]) - 2), min(breit, int(sp[-1]) + 3)
    A = A[y0:y1, x0:x1]
    np.save(f.replace('.exr', '.npy'), A.astype(np.float16))
    lat = lambda y: math.radians(top - y / fein)
    lon = lambda x_: a + math.radians(-w + x_ / fein)
    teile.append({'nr': nr, 'von': lon(x0), 'bis': lon(x1), 'oben': lat(y0), 'unten': lat(y1), 'weit': vorn, 'mass': [x1 - x0, y1 - y0]})
    json.dump(teile[-1], open(f'{AUS}/ferninsel{nr}.json', 'w'))
    vorschau(A, f.replace('.exr', '-vorschau.jpg'), A.shape[1])
    print(f'[{time.time() - T0:5.0f} s] Insel {nr}: {x1 - x0} x {y1 - y0}', flush=True)
