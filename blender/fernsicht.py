"""Fernsicht der drei Arenen (Hof, Halle, Hafen): alles ab 95 m als Rundbild mit Alpha, mit Cycles gerechnet.

Grundlage ist der Plan des Spiels (world/landplan.js: Orte, Strassen, Felder, Baeume, Hoehen), damit Rundbild und
Luftansicht dieselbe Gegend zeigen. Er wird mit blender/fernsicht_plan.mjs aus dem laufenden Spiel geholt. Hier kommen
dazu: ausgewaschene Berge (Tropfen-Erosion auf einem Hoehenfeld), eine zweite, hoehere Kette dahinter, Haeuser mit
Fenstern, Laeden und Ziegeldach, Strassen mit Rand und Leitpfosten, Strommasten, Mauern, Bergdoerfer, Wald, Schiffe.
Licht und Dunst wie im Spiel (Werte aus dem Export), gespeichert wird wie frueher die Aufnahme im Spiel: Wurzel der
Helligkeit durch PANO_MAX (panorama.js).

  blender --background --factory-startup --python blender/fernsicht.py -- karte=hof daten=<Ordner> aus=<Ordner>
          [schnee=1] [breite=8192] [proben=48]
          tiefe=1: nur die Entfernungen, mit aus=<Ordner>/tiefe proben=4 (fern_bilder.py legt danach den Dunst darueber)
          relief=1: statt des Rundbilds die Berge von oben (Farbe und Rinnen) fuer die Luftansicht
"""
import bpy, json, math, os, subprocess, sys, time
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import fernlib
from fernlib import *  # noqa

O = dict(a.split('=', 1) for a in sys.argv[sys.argv.index('--') + 1:])
KARTE, DATEN, AUS = O['karte'], O['daten'], O['aus']
SCHNEE = float(O.get('schnee', 0))
fernlib.TIEFE = 'tiefe' in O
BREITE = int(O.get('breite', 8192))
PROBEN = int(O.get('proben', 48))
AUGE = 3.0
UNTEN, OBEN = -8.0, 18.0
NAH = 95.0
T0 = time.time()
sag = lambda *a: print(f'[{time.time() - T0:5.0f} s]', *a, flush=True)

D = json.load(open(f'{DATEN}/{KARTE}.json'))
P, K = D['plan'], D['K']
ART = D['kind']
lies = lambda n, t=np.float32: np.fromfile(f'{DATEN}/{KARTE}-{n}.bin', t)
rng = np.random.default_rng(K['seed'])

# ---------------------------------------------------------------- Hoehenfeld
N, HALB = 1281, 3840.0
CELL = 2 * HALB / (N - 1)
ax = np.linspace(-HALB, HALB, N, dtype=np.float32)
GX, GZ = np.meshgrid(ax, ax)
GR = np.hypot(GX, GZ)
h0 = lies('h').reshape(1025, 1025)
m0 = lies('m').reshape(1025, 1025)
w0 = lies('w').reshape(257, 257)
plan_h = lambda x, z: bilinear(h0, (x + 1800) / 3600 * 1024, (z + 1800) / 3600 * 1024)
plan_m = lambda x, z: bilinear(m0, (x + 1800) / 3600 * 1024, (z + 1800) / 3600 * 1024)
wald = lambda x, z: bilinear(w0, (x + 1800) / 3600 * 256, (z + 1800) / 3600 * 256)

H = plan_h(GX, GZ)
berg = np.clip(H - 12, 0, None) * smooth(700, 900, GR)
# Land gibt es am Hafen nur zu beiden Seiten der Mole
land = np.ones_like(H) if ART != 'kueste' else smooth(0.55, 0.95, np.abs(GX) / (np.abs(GZ) + 1) + 0.25 * (fbm(GX / 500, GZ / 500, 5) - 0.5))
warp = lambda s, a: (fbm(GX / 380, GZ / 380, s) - 0.5) * a
ux, uz = GX + warp(61, 260), GZ + warp(62, 260)
grat = grate(ux / 430, uz / 430, K['seed'] + 5, 6)
hoch = {'wueste': 0.92, 'gruen': 1.05, 'kueste': 1.0}[ART]
H = H + berg * (hoch - 1) + smooth(20, 90, berg) * (grat - 0.42) * {'wueste': 95, 'gruen': 120, 'kueste': 105}[ART]
# zweite Kette dahinter: hoeher, blasser, schliesst die Taeler ab
kette = smooth(1750, 2650, GR) * land
hinten = grate(ux / 1150 + 3.3, uz / 1150 - 1.7, K['seed'] + 17, 5)
lang = 0.55 + 0.9 * fbm(GX / 1500, GZ / 1500, K['seed'] + 23)
H2 = kette * (60 + hinten ** 1.25 * {'wueste': 520, 'gruen': 760, 'kueste': 600}[ART] * lang)
# am Hafen ist ringsum Meer, wo kein Land liegt
boden0 = 0.0 if ART != 'kueste' else np.where(land > 0.02, 0.0, -14.0) * (1 - smooth(0.02, 0.2, land))
H = np.where(GR > 1650, np.maximum(H, boden0) + H2, H)
maske = np.clip(smooth(8, 50, berg) + smooth(30, 120, H2), 0, 1)
if ART == 'kueste':
    maske *= smooth(2, 14, H)
vor = H.copy()
H = tropfen(H, CELL, maske, rng, runden=int(O.get('runden', 14)), n=90000, schritte=56)
H = hang(H, CELL, 1.2 if ART == 'wueste' else 1.0, 40, maske)
# Baenke im Gestein: Steilstufen und Absaetze an den Haengen
stufe = {'wueste': 34.0, 'gruen': 46.0, 'kueste': 38.0}[ART]
q = (H + 26 * fbm(GX / 300, GZ / 300, 91)) / stufe
f = q - np.floor(q)
bank = (smooth(0.25, 0.75, f) - f) * stufe
H = H + bank * maske * 0.55 * smooth(0.3, 0.6, fbm(GX / 340, GZ / 340, 77))
abtrag = np.clip((vor - H) / 14, -1, 1) * maske
sag('Hoehenfeld', H.min().round(), H.max().round())

ix = lambda x: (x + HALB) / CELL
hoehe_grob = lambda x, z: bilinear(H, ix(x), ix(z))


def hoehe(x, z):
    """Boden, wie er gezeichnet ist: in der Ebene genau wie im Spiel, an den Bergen das ausgewaschene Feld"""
    x, z = np.asarray(x, np.float32), np.asarray(z, np.float32)
    r = np.hypot(x, z)
    w = smooth(690, 760, r)
    ist = plan_h(x, z) * (1 - w) + hoehe_grob(x, z) * w
    return ist


# ---------------------------------------------------------------- Gelaende als Netz in Ringen
Na = 3200 if BREITE > 5000 else 2048
rr = [17.0]
while rr[-1] < 3830:
    r = rr[-1]
    rr.append(r + (max(1.4, r * 0.022) if r < 700 else 5.6 if r < 1700 else 13))
rr = np.array(rr, np.float32)
aa = np.arange(Na, dtype=np.float32) / Na * 2 * math.pi
R, W = np.meshgrid(rr, aa, indexing='ij')
X, Z = np.cos(W) * R, np.sin(W) * R
RELIEF = 'relief' in O
if RELIEF:
    # dieselben Farben auf einem quadratischen Raster von oben (Luftansicht, landscape.js)
    zz = (np.arange(1024, dtype=np.float32) + 0.5) / 1024 * 3600 - 1800
    X, Z = np.meshgrid(zz, zz)
    R = np.hypot(X, Z)
Y = hoehe(X, Z)
mk = bilinear(maske, ix(X), ix(Z))
fein = grate(X / 46, Z / 46, 301, 4) - 0.45
Y = Y + mk * (fein * 9 + (fbm(X / 13, Z / 13, 302, 3) - 0.5) * 5)
# in der Ebene nur leicht und eher nach unten, sonst schweben Strassen und Mauern
Y = Y + (1 - mk) * smooth(110, 260, R) * (fbm(X / 24, Z / 24, 303, 3) - 0.66) * 0.3
# Steigung aus dem Netz
if RELIEF:
    dr, dw = np.gradient(Y, 3600 / 1024)
else:
    dr = np.gradient(Y, axis=0) / np.gradient(R, axis=0)
    dw = (np.roll(Y, -1, 1) - np.roll(Y, 1, 1)) / (R * 2 * (aa[1] - aa[0]))
steil = np.hypot(dr, dw)

# Farbe des Bodens
n1 = fbm(X / 120, Z / 120, K['seed'] + 9)[..., None]
n2 = fbm(X / 9, Z / 9, 40, 3)[..., None]
n3 = fbm(X / 34, Z / 34, 41, 4)[..., None]
c = lambda *v: np.array(v, np.float32)
fleck = lambda a, b, n: smooth(a, b, n)
if ART == 'wueste':
    boden = mix(c(0.40, 0.28, 0.165), c(0.50, 0.37, 0.23), n1)
    boden = mix(boden, c(0.35, 0.225, 0.13), fleck(0.5, 0.72, n3) * 0.6)
    boden = mix(boden, c(0.17, 0.165, 0.08), fleck(0.56, 0.7, n2) * fleck(0.42, 0.6, n3) * 0.75)
    fels = mix(c(0.235, 0.135, 0.078), c(0.40, 0.262, 0.155), fbm(X / 200, (Y * 4 + Z) / 90, 7)[..., None])
    schutt = c(0.41, 0.265, 0.155)
elif ART == 'gruen':
    boden = mix(c(0.135, 0.165, 0.062), c(0.205, 0.21, 0.092), n1)
    boden = mix(boden, c(0.27, 0.24, 0.12), fleck(0.5, 0.75, n3) * 0.45)
    fels = mix(c(0.215, 0.205, 0.188), c(0.35, 0.335, 0.305), fbm(X / 160, (Y * 4 + Z) / 80, 7)[..., None])
    schutt = c(0.40, 0.385, 0.35)
else:
    boden = mix(c(0.17, 0.175, 0.08), c(0.30, 0.265, 0.145), n1)
    boden = mix(boden, c(0.085, 0.105, 0.045), fleck(0.46, 0.6, n2) * 0.8)
    boden = mix(boden, c(0.42, 0.34, 0.21), fleck(0.56, 0.74, n3) * 0.5)
    fels = mix(c(0.235, 0.21, 0.175), c(0.385, 0.35, 0.295), fbm(X / 160, (Y * 4 + Z) / 80, 7)[..., None])
    schutt = c(0.33, 0.30, 0.245)
S = steil[..., None]
farbe = boden * (0.82 + 0.36 * n2)
hoch_n = smooth(150, 330, Y + (n3[..., 0] - 0.5) * 120)[..., None] * mk[..., None]
farbe = mix(farbe, boden * c(1.05, 1.0, 0.95), hoch_n * 0.6)
fw = smooth(*{'wueste': (0.5, 0.9), 'gruen': (0.86, 1.25), 'kueste': (0.66, 1.05)}[ART], S + (n2 - 0.5) * 0.5 + (n3 - 0.5) * 0.3) * mk[..., None]
if ART == 'wueste':
    fw = np.maximum(fw, smooth(0.34, 0.75, S + (n2 - 0.5) * 0.35) * mk[..., None])
ab = bilinear(abtrag, ix(X), ix(Z))[..., None]
# Schuttkegel, wo die Tropfen abgelagert haben
farbe = mix(farbe, schutt * (0.8 + 0.4 * n2), smooth(0.05, 0.5, -ab) * smooth(0.25, 0.5, S) * 0.7 * mk[..., None])
# Baender im Fels
band = 0.70 + 0.5 * noise((Y + 14 * fbm(X / 90, Z / 90, 5)) / 6.5, X / 300, 78)[..., None]
farbe = mix(farbe, fels * band * (0.75 + 0.5 * n2), fw)
# Wald an den Haengen (Boden darunter dunkel, die Baeume selbst stehen unten)
wd = np.zeros_like(Y)
if ART == 'gruen':
    wd = np.maximum(smooth(0.46, 0.52, wald(X, Z)), smooth(0.45, 0.55, fbm(X / 230, Z / 230, 71)) * (R > 850)) * smooth(4, 16, mk * 60) * (1 - smooth(210, 300, Y + (n3[..., 0] - 0.5) * 120))
elif ART == 'kueste':
    wd = smooth(0.44, 0.56, fbm(X / 170, Z / 170, 71) + 0.25 * (n2[..., 0] - 0.5)) * mk * (1 - smooth(170, 330, Y)) * 0.95
wd = wd * (1 - smooth(0.95, 1.3, steil))
farbe = mix(farbe, c(0.05, 0.075, 0.034), wd[..., None] * 0.85)
if K.get('beach'):
    farbe = mix(farbe, c(0.62, 0.52, 0.36), (1 - smooth(0.6, 2.8, Y + (n3[..., 0] - 0.5) * 2))[..., None])

# Luftbild des Spiels (Felder, Hoefe, Wege, Flussbett) auf dem flachen Boden, Farben etwas gedeckt
lb = bild_lesen(f'{DATEN}/{KARTE}-luftbild.png')
lu = (X + 1450) / 2900 * lb.shape[1] - 0.5
lv = (Z + 1450) / 2900 * lb.shape[0] - 0.5
L = np.stack([bilinear(lb[..., k], np.clip(lu, 0, 2046), np.clip(lv, 0, 2046)) for k in range(4)], -1)
L[(np.abs(X) > 1448) | (np.abs(Z) > 1448)] = 0
al = L[..., 3:4] * (1 - smooth(0.3, 0.6, S))
g = (L[..., :3] @ c(0.25, 0.65, 0.1))[..., None]
lf = mix(g * c(1.06, 1.0, 0.8), L[..., :3], 0.55) * 1.5
farbe = mix(farbe, lf * (0.8 + 0.4 * n2), al)
if RELIEF:
    # Licht der Rinnen und Grate, geteilt durch das Licht der glatten Berge, die das Spiel als Dreiecke zeichnet
    sonne = D['licht']['uSunDir']

    def hell(gz, gx):
        n = np.sqrt(1 + gx * gx + gz * gz)
        return 0.62 + 2.1 * np.maximum(0, (-gx * sonne[0] + sonne[1] - gz * sonne[2]) / n)
    ha, hb = hell(dr, dw), hell(*np.gradient(plan_h(X, Z), 3600 / 1024))
    farbe = farbe * np.clip(ha / hb, 0.3, 1.7)[..., None]
    np.save(f'{AUS}/{KARTE}-relief.npy', np.concatenate([farbe, (smooth(0.05, 0.6, mk) * (1 - smooth(1640, 1760, R)))[..., None]], -1).astype(np.float16))
    sag('Relief')
    sys.exit(0)
sag('Netz', len(rr), 'x', Na)

welt(D['licht'])
M = {
    'boden': stoff('Boden', schnee=SCHNEE, koernung=(0.55, 0.3), fels=0.5, hoeckerig=0.45),
    'putz': stoff('Putz', schnee=SCHNEE, koernung=(1.4, 0.16)),
    'dach': stoff('Dach', schnee=SCHNEE * 1.1, ziegel=True, koernung=(0.9, 0.35)),
    'glas': stoff('Glas', rauh=0.15, schnee=0),
    'weg': stoff('Weg', schnee=SCHNEE * 0.25, koernung=(1.1, 0.22)),
    'ding': stoff('Ding', schnee=SCHNEE, koernung=(2.0, 0.12)),
}
netz_ringe('Gelaende', X, Y, Z, farbe, M['boden'])

# ---------------------------------------------------------------- Haeuser
B = Bau()
laeden = {'wueste': [(0.10, 0.22, 0.25), (0.23, 0.13, 0.07), (0.16, 0.24, 0.13)], 'gruen': [(0.10, 0.17, 0.09), (0.22, 0.10, 0.06), (0.30, 0.28, 0.24)],
          'kueste': [(0.05, 0.20, 0.27), (0.09, 0.19, 0.11), (0.25, 0.13, 0.07), (0.33, 0.33, 0.31)]}[ART]


def fuss(x, z, w, d, yaw):
    cs, sn = math.cos(yaw), math.sin(yaw)
    e = [(-w, -d), (w, -d), (w, d), (-w, d)]
    return float(min(hoehe(np.array([x + u * cs - v * sn for u, v in e]), np.array([z + u * sn + v * cs for u, v in e]))))


for h in P['houses']:
    if math.hypot(h['x'], h['z']) >= NAH and not h.get('plain'):
        haus(B, h, h.get('base') if h.get('base') is not None else fuss(h['x'], h['z'], h['w'] / 2, h['d'] / 2, h['yaw']) - 0.4, rng, laeden, ART)
    elif math.hypot(h['x'], h['z']) >= NAH:
        haus(B, h, fuss(h['x'], h['z'], h['w'] / 2, h['d'] / 2, h['yaw']) - 0.4, rng, laeden, ART, fenster=False)

# Bergdoerfer an den Haengen: flache, vom Spielfeld aus sichtbare Stellen
horizont = np.maximum.accumulate(np.arctan2(Y - AUGE, R), axis=0)
sicht = np.arctan2(Y - AUGE + 4, R) >= horizont - 1e-4
frei = (R > 820) & (R < 1650) & (steil < 0.42) & (Y > 18) & (Y < 190) & sicht & (wd < 0.3)
doerfer = []
kand = np.flatnonzero(frei)
for _ in range(4000):
    if len(doerfer) >= {'wueste': 5, 'gruen': 6, 'kueste': 5}[ART] or not len(kand):
        break
    k = rng.choice(kand)
    x, z = float(X.flat[k]), float(Z.flat[k])
    if all(math.hypot(x - a, z - b) > 480 for a, b in doerfer):
        doerfer.append((x, z))
for x, z in doerfer:
    orient = math.atan2(z, x)
    belegt = []
    for i in range(60):
        rad = 8 + 62 * rng.random() ** 0.7
        w = rng.random() * 2 * math.pi
        hx, hz = x + math.cos(w) * rad * 1.3, z + math.sin(w) * rad
        if any(math.hypot(hx - a, hz - b) < 13 for a, b in belegt) or len(belegt) > 22:
            continue
        ecke = hoehe(np.array([hx - 7, hx + 7, hx, hx]), np.array([hz, hz, hz - 7, hz + 7]))
        if ecke.max() - ecke.min() > 7:
            continue
        belegt.append((hx, hz))
        wand = [v * (0.9 + 0.2 * rng.random()) for v in K['walls'][rng.integers(len(K['walls']))]]
        flach = ART == 'wueste' or (ART == 'kueste' and rng.random() < 0.2)
        hh = {'x': hx, 'z': hz, 'w': 9 + 4 * rng.random(), 'd': 7 + 2 * rng.random(), 'yaw': orient + math.pi / 2 + rng.normal() * 0.25, 'h': 3.4 * rng.integers(1, 4), 'wall': wand,
              'roof': 'flat' if flach else 'gable', 'par': 0.8, 'pitch': 0.5, 'top': K['roofs'][rng.integers(len(K['roofs']))]}
        haus(B, hh, fuss(hx, hz, 5, 4, hh['yaw']) - 1.5, rng, laeden, ART)
    kirche(B, x, z, fuss(x, z, 5, 5, orient) - 1, orient, K, ART)
sag('Bergdoerfer', len(doerfer))

# ---------------------------------------------------------------- Strassen, Leitpfosten, Masten, Mauern
belegt = np.zeros((1450, 1450), bool)  # 2 m je Feld: hier waechst nichts


def sperren(x, z, r=1):
    i, j = np.clip(((np.asarray(z) + 1450) / 2).astype(int), 6, 1443), np.clip(((np.asarray(x) + 1450) / 2).astype(int), 6, 1443)
    for a in range(-r, r + 1):
        for b in range(-r, r + 1):
            belegt[i + a, j + b] = True


for h in P['houses']:
    sperren([h['x']], [h['z']], 4)
rand_c = [0.30, 0.25, 0.18] if ART != 'gruen' else [0.22, 0.21, 0.17]
asphalt = {'wueste': [0.20, 0.175, 0.15], 'gruen': [0.115, 0.115, 0.12], 'kueste': [0.15, 0.145, 0.14]}[ART]
for n, r in enumerate(P['roads']):
    halb = (r.get('w') or 8.5) / 2
    p = dicht(np.array(r['pts'], np.float32), 4.0)
    y = hoehe(p[:, 0], p[:, 1])
    ok = (y < 60) & (np.hypot(p[:, 0], p[:, 1]) > 30)
    if K.get('ships'):
        ok &= y > -1.6
    sperren(p[:, 0], p[:, 1], 5)
    band_legen(B, p, y, ok, -halb - 1.6, halb + 1.6, 0.05, rand_c, 'weg', hoehe)
    band_legen(B, p, y, ok, -halb, halb, 0.09, asphalt, 'weg', hoehe)
    for s in (-1, 1):
        band_legen(B, p, y, ok, s * (halb - 0.35) - 0.08, s * (halb - 0.35) + 0.08, 0.115, [0.62, 0.6, 0.56], 'weg', hoehe)
    band_legen(B, p, y, ok & (np.arange(len(p)) % 3 == 0), -0.08, 0.08, 0.115, [0.62, 0.6, 0.56], 'weg', hoehe)
    q = quer(p)
    for i in range(0, len(p), 11):
        ri = math.hypot(*p[i])
        if not ok[i] or ri > 620 or ri < NAH:
            continue
        for s in (-1, 1):
            a = p[i] + q[i] * s * (halb + 1.1)
            yy = float(hoehe(a[0], a[1]))
            B.kasten('ding', a[0], yy, a[1], 0.09, 0.09, 1.0, 0, [0.78, 0.77, 0.74])
            B.kasten('ding', a[0], yy + 0.68, a[1], 0.1, 0.1, 0.18, 0, [0.05, 0.05, 0.05])
    if n < 3 and not r.get('near'):
        masten(B, p, q, ok, halb + 9, hoehe, NAH)

mauer_c = {'wueste': [0.46, 0.35, 0.24], 'gruen': None, 'kueste': [0.44, 0.41, 0.35]}[ART]
felder = P['fields'] or [f for d in P['districts'] for f in d.get('fields', [])]
hecken = []
for f in felder:
    cs, sn = math.cos(f['yaw']), math.sin(f['yaw'])
    ri = math.hypot(f['x'], f['z'])
    for (ax0, az0, bx0, bz0) in [(-1, -1, 1, -1), (1, -1, 1, 1)]:
        if rng.random() > 0.42 or ri > 900:
            continue
        a = np.array([f['x'] + ax0 * f['hu'] * cs - az0 * f['hv'] * sn, f['z'] + ax0 * f['hu'] * sn + az0 * f['hv'] * cs], np.float32)
        b = np.array([f['x'] + bx0 * f['hu'] * cs - bz0 * f['hv'] * sn, f['z'] + bx0 * f['hu'] * sn + bz0 * f['hv'] * cs], np.float32)
        p = dicht(np.stack([a, b]), 3.0)
        if min(np.hypot(p[:, 0], p[:, 1])) < NAH + 5:
            continue
        if mauer_c:
            yy = hoehe(p[:, 0], p[:, 1])
            for i in range(len(p) - 1):
                if rng.random() < 0.06:
                    continue
                m = (p[i] + p[i + 1]) / 2
                d = p[i + 1] - p[i]
                B.kasten('putz', m[0], float(min(yy[i], yy[i + 1])) - 0.3, m[1], np.hypot(*d) / 2 + 0.1, 0.28, 1.25 + 0.2 * rng.random(), math.atan2(d[1], d[0]), [v * (0.85 + 0.3 * rng.random()) for v in mauer_c])
        else:
            hecken += [(q[0] + rng.normal() * 0.6, q[1] + rng.normal() * 0.6) for q in p if rng.random() < 0.8]

# besondere Bauten aus dem Spiel (Kirche, Silos, Kraene, Hallen, Tanks)
for i, e in enumerate(D['netze']):
    if e['name'] in ('Schatten', 'Schiffe', 'Felsen'):
        continue
    p, co = lies(f'netz{i}-pos').reshape(-1, 3), lies(f'netz{i}-col').reshape(-1, 3)
    dreiecke(e['name'], p, co, M['ding'] if e['name'] != 'Dächer' else M['putz'])
# Schiffe: aus den Kaesten des Spiels werden richtige Frachter
sch = [i for i, e in enumerate(D['netze']) if e['name'] == 'Schiffe' and e['inst'] >= 7]
for i in sch:
    mm = lies(f'netz{i}-mat').reshape(-1, 4, 4)
    for k in range(0, len(mm) - 6, 7):
        m = mm[k]
        lx, lz = math.hypot(m[0, 0], m[0, 2]), math.hypot(m[2, 0], m[2, 2])
        schiff(B, float(m[3, 0]), float(m[3, 1]) + 1.0, float(m[3, 2]), lz, lx, math.atan2(m[2, 2], m[2, 0]), rng)
B.bauen(M)
sag('Bauten')

# ---------------------------------------------------------------- Baeume, Buesche, Felsen
G = baeume_lesen(DATEN, SCHNEE)
nach = {}
SORTE = {'palm': 'palme', 'leaf': 'laub', 'fir': 'tanne', 'olive': 'olive', 'pine': 'pinie'}
for t in P['trees']:
    if math.hypot(t['x'], t['z']) >= NAH:
        nach.setdefault(SORTE[t['k']], []).append((t['x'], t['z'], t['h'], t['rot']))
for k, l in nach.items():
    a = np.array(l, np.float32)
    for j, (teile, hh) in enumerate(G[k]):
        b = a[j::len(G[k])]
        streuen(f'{k}{j}', teile, b[:, 0], hoehe(b[:, 0], b[:, 1]) - 0.2, b[:, 1], b[:, 2] / hh, b[:, 3])
sag('Baeume aus dem Plan', {k: len(v) for k, v in nach.items()})

# Wald an den Haengen: einfache Kronen, dort nur noch wenige Bildpunkte gross
fern = fernbaeume(SCHNEE)
dicht_w = wd * sicht * (R > 760) * (R < 2300)
flaeche = R * np.gradient(R, axis=0) * (aa[1] - aa[0])
ziel = dicht_w * flaeche / {'gruen': 46, 'kueste': 60, 'wueste': 60}[ART]
wo = np.flatnonzero(rng.random(ziel.shape) < ziel * min(1, 42000 / max(1, ziel.sum())))
if len(wo):
    x, z = X.flat[wo] + rng.normal(size=len(wo)) * 2, Z.flat[wo] + rng.normal(size=len(wo)) * 2
    y = Y.flat[wo] - 0.8
    nadel = (fbm(x / 140, z / 140, 88) + (y - 60) / 500 + rng.normal(size=len(wo)) * 0.08 > 0.5) if ART == 'gruen' else np.zeros(len(wo), bool)
    gr = (9 + 7 * rng.random(len(wo))) * (1 if ART == 'gruen' else 0.62)
    for name, m in (('fernnadel', nadel), ('fernlaub', ~nadel)):
        for j in range(3):
            s = m & (np.arange(len(wo)) % 3 == j)
            streuen(f'{name}{j}', [fern[name][j]], x[s], y[s], z[s], gr[s], rng.random(s.sum()) * 6.28)
sag('Wald', len(wo))

# Buesche in der Ebene und an den unteren Haengen
anz = {'wueste': 7000, 'gruen': 5000, 'kueste': 15000}[ART]
rad = NAH + 8 + 900 * rng.random(anz * 3) ** 0.8
w = rng.random(anz * 3) * 2 * math.pi
x, z = np.cos(w) * rad, np.sin(w) * rad
i, j = np.clip(((z + 1450) / 2).astype(int), 0, 1449), np.clip(((x + 1450) / 2).astype(int), 0, 1449)
frei = ~belegt[i, j] & (lb[np.clip(((z + 1450) / 2900 * 2048).astype(int), 0, 2047), np.clip(((x + 1450) / 2900 * 2048).astype(int), 0, 2047), 3] < 0.4)
frei &= fbm(x / 60, z / 60, 95) > {'wueste': 0.5, 'gruen': 0.55, 'kueste': 0.42}[ART]
y = hoehe(x, z)
if K.get('ships'):
    frei &= y > 1.2
x, y, z = x[frei][:anz], y[frei][:anz], z[frei][:anz]
gr = 0.6 + 1.5 * rng.random(len(x)) ** 2 + (0.5 if ART == 'kueste' else 0)
if hecken:
    hh = np.array(hecken, np.float32)
    x, z = np.concatenate([x, hh[:, 0]]), np.concatenate([z, hh[:, 1]])
    y = np.concatenate([y, hoehe(hh[:, 0], hh[:, 1])])
    gr = np.concatenate([gr, 1.8 + 1.6 * rng.random(len(hh))])
for j in range(3):
    s = np.arange(len(x)) % 3 == j
    streuen(f'busch{j}', [fern['busch'][j]], x[s], y[s] - 0.15, z[s], gr[s], rng.random(s.sum()) * 6.28)
# Felsen: die des Plans und Bloecke am Fuss der Berge
st = np.array([[r['x'], r['z'], (r['w'] + r['d']) / 2.4] for r in P['rocks'] if math.hypot(r['x'], r['z']) >= NAH], np.float32).reshape(-1, 3)
kand = np.flatnonzero((R > 700) & (R < 1700) & sicht & (steil > 0.3) & (ab[..., 0] < 0.1) & (mk > 0.1))
k = rng.choice(kand, min(1500, len(kand)), replace=False)
x, z = np.concatenate([st[:, 0], X.flat[k]]), np.concatenate([st[:, 1], Z.flat[k]])
gr = np.concatenate([st[:, 2], 1.5 + 7 * rng.random(len(k)) ** 3])
y = np.concatenate([hoehe(st[:, 0], st[:, 1]), Y.flat[k]]) - gr * 0.18
for j, o in enumerate(felsen(M['boden'], c(*(np.asarray(schutt) * 0.86)))):
    s = np.arange(len(x)) % 3 == j
    streuen(f'fels{j}', [o], x[s], y[s], z[s], gr[s], rng.random(s.sum()) * 6.28)
sag('Buesche', len(x))

# ---------------------------------------------------------------- Aufnahme
if K.get('ships'):
    see(-1.4)
hoch = int(round(BREITE * (OBEN - UNTEN) / 360 / 2)) * 2
exr = f'{AUS}/{KARTE}{"-winter" if SCHNEE else ""}.exr'
rundbild(AUGE, UNTEN, OBEN, BREITE, hoch, PROBEN, exr)
sag('gerechnet', BREITE, 'x', hoch)
A = exr_lesen(exr)
np.save(exr.replace('.exr', '.npy'), A.astype(np.float16))
vorschau(A, exr.replace('.exr', '-vorschau.jpg'))
sag('fertig')
