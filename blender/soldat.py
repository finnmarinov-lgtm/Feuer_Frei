"""Spielfigur (soldier.glb): Mensch in Einsatzkleidung, aus Formeln gebaut, Stofffalten aus einer Simulation.

  blender --background --factory-startup --python blender/soldat.py -- [falten] [probe] [bild=vorn,kopf]
    falten    Stoffsimulation neu rechnen (sonst blender/soldat/falten.npz)
    probe     schneller Bau mit gröberen Bildern
    bild=     danach Vorschaubilder nach blender/preview (auch ohne neuen Bau: nur-bild)

Vorbild ist heutige Ausrüstung allgemein, ohne Marken und Abzeichen: Helm mit Stoffüberzug, Schienen und Nachtsicht-
halter, Schutzbrille, Schlauchschal, Hörschutz mit Mikrofon, Plattenträger mit Schlaufenbändern und Klappentaschen,
Funkgerät, Gürtel, Holster mit Beingurten, Knieschützer, Stiefel. Die Hose ist geschnitten wie eine echte: zwei
Schläuche, die oben an der Mittelnaht zusammenkommen. Drei Stoffe, ein gemeinsames Bildblatt: Uniform (Tarnmuster in
Grau, das Spiel färbt es in der Teamfarbe), Helmet (Helmüberzug und Armbinden, kräftige Teamfarbe), Ausruestung.
Gelenke stehen in Ruhelage ohne Drehung, die Gewichte je Ecke liegen im Modell (src/game/figur.js macht daraus die
bewegliche Figur). Aufbau der Flächen und Bilder: soldat_netz.py.
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import soldat_netz as S  # noqa: E402
from soldat_netz import Kissen, Riemen, Rohr, TAU, hexfarbe, kurve, misch, norm, rausch, stufe, weich  # noqa: E402

HIER = os.path.dirname(os.path.abspath(__file__))
ORDNER = os.path.join(HIER, 'soldat')
ZIEL = os.path.join(HIER, '..', 'public', 'assets', 'models', 'soldier.glb')
BLATT = 1024          # Kantenlänge des Bildblatts
SS = 1 if 'probe' in sys.argv else 2   # so viel feiner wird gerechnet und danach verkleinert (probe: schnell)
RAND = 3              # Rand um jedes Rechteck in Bildpunkten

V3 = lambda *a: np.array(a, float)

# ---------- Gelenke ----------
OBER_R, UNTER_R, OBER_L, UNTER_L = 0.285, 0.255, 0.300, 0.270


def ellbogen(s, w, l1, l2, pol):
    """Ellbogen zwischen Schulter und Handgelenk (Knick in Richtung pol)"""
    d = w - s
    c = min(np.linalg.norm(d), (l1 + l2) * 0.995)
    e = d / np.linalg.norm(d)
    x = (l1 * l1 - l2 * l2 + c * c) / (2 * c)
    p = pol - e * pol.dot(e)
    return s + e * x + p / np.linalg.norm(p) * math.sqrt(max(0, l1 * l1 - x * x))


def hand(griff, a, n, weit, tief):
    """Hand um einen Griff: a = Handgelenk zu Knöcheln, n = Handfläche, Ergebnis: Handgelenk und Achsen"""
    a = a / np.linalg.norm(a)
    n = n - a * n.dot(a)
    n = n / np.linalg.norm(n)
    return griff - a * weit - n * tief, a, n


SCHULTER_R, SCHULTER_L = V3(0.180, 0.0, 1.410), V3(-0.178, 0.022, 1.410)
GRIFF_R = V3(0.1, 0.293, 1.303)
HG_R, AR, NR = hand(GRIFF_R, V3(-0.24, 0.95, -0.12), V3(-0.95, -0.24, 0.0), 0.068, 0.034)
ELL_R = ellbogen(SCHULTER_R, HG_R, OBER_R, UNTER_R, V3(0.35, -0.25, -1))
GRIFF_L = V3(0.055, 0.50, 1.315)
HG_L, AL, NL = hand(GRIFF_L, V3(0.80, 0.58, 0.16), V3(-0.22, 0.03, 1.0), 0.068, 0.036)
ELL_L = ellbogen(SCHULTER_L, HG_L, OBER_L, UNTER_L, V3(-0.35, 0.0, -1))
FUSS = V3(0.12, -0.012, 0.095)

KNOTEN = [('Soldier', None, (0, 0, 0)), ('Hips', 'Soldier', (0, 0, 0.95)), ('Spine', 'Hips', (0, 0, 1.03)), ('Head', 'Spine', (0, 0, 1.53)),
          ('WeaponAnchor', 'Spine', (0.1, 0.3, 1.365)),
          ('ThighL', 'Hips', (-0.1, 0, 0.93)), ('ShinL', 'ThighL', (-0.1, 0.01, 0.5)), ('FootL', 'ShinL', (-FUSS[0], FUSS[1], FUSS[2])),
          ('ThighR', 'Hips', (0.1, 0, 0.93)), ('ShinR', 'ThighR', (0.1, 0.01, 0.5)), ('FootR', 'ShinR', tuple(FUSS)),
          ('OberarmR', 'Spine', tuple(SCHULTER_R)), ('UnterarmR', 'OberarmR', tuple(ELL_R)), ('FaustR', 'UnterarmR', tuple(HG_R)),
          ('OberarmL', 'Spine', tuple(SCHULTER_L)), ('UnterarmL', 'OberarmL', tuple(ELL_L)), ('FaustL', 'UnterarmL', tuple(HG_L))]
KNOCHEN = [k[0] for k in KNOTEN if k[0] not in ('Soldier', 'WeaponAnchor')]
NR_ = {n: i for i, n in enumerate(KNOCHEN)}


def gew(P, **teile):
    """Gewichte je Punkt aus benannten Anteilen"""
    w = np.zeros(P.shape[:-1] + (len(KNOCHEN),))
    for n, t in teile.items():
        w[..., NR_[n]] += t
    return w


def fest(name):
    return lambda P: gew(P, **{name: 1.0})


def g_bein(P):
    """Hose: oben Hüfte, dann Oberschenkel, Unterschenkel. An der Mittelnaht bleibt der Stoff bei der Hüfte."""
    x, z = np.abs(P[..., 0]), P[..., 2]
    seite = 'R' if P[..., 0].mean() > 0 else 'L'
    ob = (1 - stufe(z, 0.83, 0.985)) * np.clip(stufe(x, 0.0, 0.06) + 1 - stufe(z, 0.72, 0.82), 0, 1)
    un = 1 - stufe(z, 0.5 - 0.055, 0.5 + 0.055)
    fu = 1 - stufe(z, 0.09, 0.15)
    return gew(P, Hips=1 - ob, **{f'Thigh{seite}': ob * (1 - un), f'Shin{seite}': ob * un * (1 - fu), f'Foot{seite}': ob * un * fu})


def g_rumpf(P):
    z = P[..., 2]
    s, k = stufe(z, 0.97, 1.09), stufe(z, 1.495, 1.565)
    return gew(P, Hips=1 - s, Spine=s * (1 - k), Head=s * k)


def g_arm(seite):
    s, e, w = (SCHULTER_R, ELL_R, HG_R) if seite == 'R' else (SCHULTER_L, ELL_L, HG_L)
    d1, d2 = norm(e - s), norm(w - e)
    mitte = norm(d1 + d2)

    def f(P):
        ob = stufe((P - s).dot(d1), -0.075, 0.03)
        un = stufe((P - e).dot(mitte), -0.045, 0.045)
        ha = stufe((P - w).dot(d2), -0.03, 0.01)
        return gew(P, Spine=1 - ob, **{f'Oberarm{seite}': ob * (1 - un), f'Unterarm{seite}': ob * un * (1 - ha), f'Faust{seite}': ob * un * ha})
    return f


# ---------- Körperformen ----------
Z_HOSE = np.array([1.045, 1.00, 0.95, 0.90, 0.85, 0.80, 0.74, 0.66, 0.58, 0.50, 0.42, 0.34, 0.28, 0.24, 0.212])
BX = kurve(Z_HOSE, [0.098, 0.098, 0.098, 0.099, 0.100, 0.101, 0.102, 0.105, 0.108, 0.111, 0.115, 0.118, 0.120, 0.121, 0.121])
BY = kurve(Z_HOSE, [0, 0, 0, 0, -0.002, 0.0, 0.003, 0.007, 0.011, 0.014, 0.002, -0.010, -0.012, -0.010, -0.008])
RX = kurve(Z_HOSE, [0.10, 0.10, 0.10, 0.099, 0.098, 0.098, 0.095, 0.088, 0.081, 0.076, 0.077, 0.079, 0.079, 0.074, 0.063])
RY = kurve(Z_HOSE, [0.10, 0.11, 0.115, 0.118, 0.118, 0.113, 0.106, 0.098, 0.090, 0.083, 0.088, 0.090, 0.086, 0.079, 0.067])
PX = kurve([1.05, 1.0, 0.95, 0.9, 0.85, 0.8], [0.158, 0.166, 0.180, 0.190, 0.194, 0.196])
PV = kurve([1.05, 1.0, 0.95, 0.9, 0.85, 0.8], [0.103, 0.106, 0.110, 0.110, 0.106, 0.104])
PH = kurve([1.05, 1.0, 0.95, 0.9, 0.85, 0.8], [0.100, 0.112, 0.128, 0.134, 0.126, 0.112])


def bein(u, z, enger=0.0, drall=0.0):
    """Rechtes Hosenbein. u 0 = innen, 0,25 = vorn, 0,5 = außen, 0,75 = hinten. Über dem Schritt läuft die Innenseite in der Mitte."""
    w = math.pi - TAU * u
    cs, sn = np.cos(w), np.sin(w)
    ex = 2 / 2.25
    c, s = np.sign(cs) * np.abs(cs) ** ex, np.sign(sn) * np.abs(sn) ** ex
    e = enger
    lx, ly = BX(z) + (RX(z) - e) * c, BY(z) + (RY(z) - e) * s
    py = np.where(s > 0, (PV(z) - e) * s, (PH(z) - e) * s)
    # Gesäß: hinten je Seite eine Rundung, dazwischen etwas flacher
    px = np.maximum(cs, 0) ** (2 / 2.5) * (PX(z) - e)
    py = py * np.where(s < 0, 1 + 0.06 * np.sin(np.clip(px / 0.19, 0, 1) * math.pi), 1)
    t = 1 - stufe(z, 0.765, 0.875)
    x, y = misch(px, lx, t), misch(py, ly, t)
    return np.stack([np.maximum(x, 0), y, z * np.ones_like(x)], -1)


def rumpf_ringe(e=0.0):
    r = [(0.99, 0.166, 0.110, -0.004), (1.06, 0.160, 0.106, -0.003), (1.15, 0.166, 0.110, -0.003), (1.25, 0.180, 0.117, -0.002),
         (1.33, 0.194, 0.120, -0.002), (1.39, 0.206, 0.116, -0.006), (1.425, 0.204, 0.103, -0.010), (1.448, 0.178, 0.089, -0.014), (1.468, 0.126, 0.077, -0.017),
         (1.482, 0.088, 0.070, -0.014), (1.497, 0.071, 0.067, -0.010)]
    return [((0, y, z), a - e, b - e, 2.5) for z, a, b, y in r]


RUMPF = Rohr(rumpf_ringe(), start=-math.pi / 2)


def arm_ringe(s, e, w, k=1.0):
    d1, d2 = norm(e - s), norm(w - e)
    l1, l2 = np.linalg.norm(e - s), np.linalg.norm(w - e)
    p = lambda t: s + d1 * l1 * t
    q = lambda t: e + d2 * l2 * t
    a, b = p(0.80), q(0.20)
    bz = lambda t: (1 - t) ** 2 * a + 2 * t * (1 - t) * e + t * t * b
    # Schulter: flacher Bogen, der in den Rumpf übergeht (keine Kugel). Am Handgelenk ist der Saum nach innen umgeschlagen,
    # der Handschuh steckt darin.
    r = [(s - d1 * 0.036, 0.0, 0.0), (s - d1 * 0.033, 0.026, 0.025), (s - d1 * 0.022, 0.044, 0.042), (s - d1 * 0.002, 0.056, 0.054), (p(0.16), 0.062, 0.060),
         (p(0.35), 0.061, 0.063), (p(0.6), 0.058, 0.061), (a, 0.057, 0.059), (bz(0.33), 0.056, 0.058), (bz(0.66), 0.056, 0.057), (b, 0.056, 0.056),
         (q(0.45), 0.055, 0.055), (q(0.7), 0.050, 0.050), (q(0.86), 0.0455, 0.0455), (q(0.945), 0.0425, 0.0420), (q(0.965), 0.0405, 0.0400), (q(0.95), 0.0335, 0.0335)]
    return [(c, x * k, y * k) for c, x, y in r]


def spiegel(P):
    return P * V3(-1, 1, 1)


# ---------- Stoffsimulation ----------
NU_B, NV_B, NU_A, NV_A, NU_T, NV_T = 81, 150, 57, 110, 121, 70


def wand(P):
    """Flächen der Hose, die innen auf der Mitte liegen, gibt es nicht"""
    m = np.abs(P[..., 0]) < 1e-4
    return ~(m[:-1, :-1] & m[:-1, 1:] & m[1:, 1:] & m[1:, :-1])


def falten(neu=False):
    pfad = os.path.join(ORDNER, 'falten.npz')
    if os.path.exists(pfad) and not neu:
        with np.load(pfad) as d:
            return {k: d[k].astype(np.float32) / 32767 * 2 for k in d.files}
    u, v = np.meshgrid(np.linspace(0, 1, NU_B), np.linspace(0, 1, NV_B))
    z = 1.045 + (0.212 - 1.045) * v
    R = bein(u, z)
    L = spiegel(R)
    # etwas Unordnung, damit die Falten nicht spiegelgleich werden
    unruhe = lambda P, seed: P + (np.stack([rausch(P, 14, seed + k, 2) for k in range(3)], -1) - 0.5) * 0.006
    halt = np.maximum(stufe(z, 0.985, 1.01), 1 - stufe(z, 0.228, 0.245))
    mitte = (np.abs(R[..., 0]) < 1e-4)[..., None]
    R2, L2 = np.where(mitte, unruhe(R, 3), unruhe(R, 5)), np.where(mitte, unruhe(R, 3), unruhe(L, 9))
    R2[..., 0] = np.where(mitte[..., 0], 0, np.maximum(R2[..., 0], 0.0006))
    L2[..., 0] = np.where(mitte[..., 0], 0, np.minimum(L2[..., 0], -0.0006))
    R2, L2 = np.where(halt[..., None] >= 1, R, R2), np.where(halt[..., None] >= 1, L, L2)
    ku, kv = np.meshgrid(np.linspace(0, 1, 41), np.linspace(0, 1, 80))
    kz = 1.05 + (0.19 - 1.05) * kv
    eng = np.interp(kz, [0.19, 0.24, 0.34, 0.5, 0.7, 0.9, 1.05], [0.006, 0.012, 0.026, 0.017, 0.012, 0.007, 0.004])
    KR = bein(ku, kz, eng)
    out = {}
    # Die Hose ist länger als das Bein und wird über dem Stiefel zusammengeschoben
    lang = lambda P: np.concatenate([P[..., :2], np.where(P[..., 2:] < 0.985, 0.985 + (P[..., 2:] - 0.985) * 1.062, P[..., 2:])], -1)
    a = S.stoff([(lang(R2), halt, wand(R), R2), (lang(L2), halt, wand(L), L2)], [KR, spiegel(KR)], bilder=40, wachs=0.05, biegung=0.9, zug=10)
    for P, alt in zip(a, (R, L)):
        # Innenwand über dem Schritt (dort gibt es keinen Stoff): gerade zwischen vorn und hinten
        for j in range(NV_B):
            m = np.nonzero(np.abs(alt[j, :, 0]) < 1e-4)[0]
            if len(m) > 3:
                vorn, hinten = m[m <= NU_B // 2].max(), m[m > NU_B // 2].min()
                n = NU_B - 1 - hinten + vorn
                for i in list(range(0, vorn)) + list(range(hinten + 1, NU_B)):
                    t = ((i - hinten) if i > hinten else (NU_B - 1 - hinten + i)) / n
                    P[j, i] = misch(P[j, hinten], P[j, vorn], t)
    out['hoseR'], out['hoseL'] = a
    u, v = np.meshgrid(np.linspace(0, 1, NU_A), np.linspace(0, 1, NV_A))
    for t, (s, e, w) in (('R', (SCHULTER_R, ELL_R, HG_R)), ('L', (SCHULTER_L, ELL_L, HG_L))):
        P = Rohr(arm_ringe(s, e, w))(u, v)
        K = Rohr(arm_ringe(s, e, w, 0.76))(*np.meshgrid(np.linspace(0, 1, 25), np.linspace(0.02, 1, 50)))
        halt = np.maximum(1 - stufe(v, 0.08, 0.15), stufe(v, 0.925, 0.955))
        Q = np.where(halt[..., None] >= 1, P, unruhe(P, 21 if t == 'R' else 31))
        out['arm' + t] = S.stoff([(Q, halt, None)], [K], bilder=30, wachs=0.07, biegung=0.9, zug=10)[0]
    os.makedirs(ORDNER, exist_ok=True)
    np.savez_compressed(pfad, **{k: np.round(a / 2 * 32767).astype(np.int16) for k, a in out.items()})
    return falten()


# ---------- Stücke ----------

class Stueck:
    def __init__(s, name, stoff, flaeche, gewicht, malen, breit, hoch, fein, grob, dichte=1.0, zu=False, maske=None, kopien=(), glatt=0.3, sinn=None,
                 schatten='alle', auf_fein=True):
        s.__dict__.update(name=name, stoff=stoff, flaeche=flaeche, gewicht=gewicht, malen=malen, breit=breit, hoch=hoch, fein=fein, grob=grob, dichte=dichte, zu=zu,
                          maske=maske, kopien=kopien, glatt=glatt, sinn=sinn, schatten=schatten)


STUECKE = []


def stueck(*a, **k):
    s = Stueck(*a, **k)
    STUECKE.append(s)
    return s


def gitter(nu, nv):
    return np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)


def kissen(name, stoff, basis, b, h, d, gewicht, malen, n=(2, 2), g=(1, 1), dichte=1.0, **k):
    opt = {x: k.pop(x) for x in ('r', 'ecke', 'umriss', 'dicke', 'r2') if x in k}
    f = Kissen(basis, b, h, d, **opt)
    return stueck(name, stoff, f, gewicht, malen, f.gu, f.gv, f.linien(*n), f.linien(*g, fein=False) if g else None, dichte, glatt=0, **k)


def eben(mitte, quer, hoch, rund=None):
    """Grundfläche: Ebene, quer gebogen mit Radius rund (Körper dahinter)"""
    m, q, h = np.array(mitte, float), norm(np.array(quer, float)), norm(np.array(hoch, float))
    n = np.cross(q, h)

    def f(a, b):
        if rund is None:
            return m + q * a[..., None] + h * b[..., None], np.broadcast_to(n, a.shape + (3,))
        w = a / rund
        nn = q * np.sin(w)[..., None] + n * np.cos(w)[..., None]
        return m - n * rund + nn * rund + h * b[..., None], nn
    return f


def um_leib(rx, ry, cy, phi, z0, p=2.6, plus=0.0):
    """Grundfläche rund um den Leib: phi = Mitte in Grad (0 = rechts, 90 = vorn), rx, ry als Funktion der Höhe"""
    m = math.radians(phi)

    def ort(w, z):
        e = 2 / p
        c, s = np.cos(w), np.sin(w)
        return np.stack([np.sign(c) * np.abs(c) ** e * (rx(z) + plus), cy + np.sign(s) * np.abs(s) ** e * (ry(z) + plus), z], -1)
    # Winkel nach Bogenlänge
    ws = np.linspace(m - 1.9, m + 1.9, 400)
    q = ort(ws, np.full(400, z0))
    bogen = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    bogen -= np.interp(m, ws, bogen)

    def f(a, b):
        # quer nach rechts, wenn man auf den Träger schaut
        w = np.interp(-a, bogen, ws)
        z = z0 + b
        P = ort(w, z)
        t = ort(w - 0.02, z) - ort(w + 0.02, z)
        hz = ort(w, z + 0.01) - ort(w, z - 0.01)
        return P, norm(np.cross(t, hz))
    return f


def auf(P, u0, v0, lang_u, lang_v, zu=True, sinn=1, glatt=8, dreh=0.0):
    """Grundfläche auf einem fertigen Stück (Feld P): Tasche liegt auf dem Stoff"""
    Q = weich(P, glatt, zu)
    N = weich(S.normalen(Q, zu, sinn), 4, zu)
    c, s = math.cos(dreh), math.sin(dreh)

    def f(a, b):
        a, b = a * c - b * s, a * s + b * c
        u, v = u0 + a / lang_u, v0 - b / lang_v
        u = np.mod(u, 1) if zu else u
        return S.tupfen(Q, u, v), norm(S.tupfen(N, u, v))
    return f


# ---------- Malen ----------
F = {k: hexfarbe(v) for k, v in dict(weste='#6f6a55', tasche='#676149', gurt='#575242', polster='#3d3c36', handschuh='#3f3d38', handleder='#6a5d47', stiefel='#7d6c53',
                                     sohle='#2b2825', schal='#4d4c42', haut='#a88067', schwarz='#232427', metall='#5b5b58', klett='#45433a', reiss='#33322c').items()}


class Blick:
    """Was ein Malprogramm sieht: Lage in Metern (a, b von der Mitte), Punkt im Raum, Normale; es füllt farbe, h, rau, met."""

    def __init__(s, st, P, N, U, V):
        s.P, s.N, s.U, s.V, s.breit, s.hoch = P, N, U, V, st.breit, st.hoch
        # Kissen zählen v von unten nach oben, Schläuche von oben nach unten
        s.a, s.b = (U - 0.5) * st.breit, (0.5 - V) * st.hoch * (-1 if isinstance(st.flaeche, Kissen) else 1)
        f = U.shape
        s.farbe, s.h, s.rau, s.met = np.ones(f + (3,), np.float32), np.zeros(f, np.float32), np.full(f, 0.9, np.float32), np.zeros(f, np.float32)
        s.eigen = np.ones(f, np.float32)

    def grund(s, farbe, rau=0.88, fleck=0.16, korn=0.10):
        n = rausch(s.P, 22, 5, 3) - 0.5
        k = rausch(s.P, 420, 8) - 0.5
        s.farbe[:] = np.asarray(farbe) * (1 + 2 * fleck * n + korn * 2 * k)[..., None]
        s.rau[:] = rau + n * 0.08
        s.h += k * 0.00012

    def ton(s, maske, farbe):
        s.farbe[:] = misch(s.farbe, np.asarray(farbe), np.clip(maske, 0, 1)[..., None])

    def dunkel(s, maske, wie=0.6):
        s.farbe *= (1 - (1 - wie) * np.clip(maske, 0, 1))[..., None]

    def rille(s, d, tief=0.0009, breit=0.0016, wie=0.6):
        m = np.exp(-(d / breit) ** 2)
        s.h -= tief * m
        s.dunkel(m, wie)

    def naht(s, d, lauf, abstand=0.0042, wie=0.62):
        """Naht bei d = 0 mit Steppstichen auf einer Seite (lauf = Weg entlang der Naht)"""
        s.rille(d, 0.0010, 0.0017, wie)
        st = np.exp(-((np.abs(d) - abstand) / 0.0011) ** 2) * (np.mod(lauf, 0.0065) < 0.0043)
        s.h += 0.0003 * st
        s.farbe *= (1 + 0.22 * st)[..., None]

    def saum(s, rand=0.006, wie=0.75):
        """Steppnaht rundum, parallel zur Kante"""
        d = np.minimum(s.breit / 2 - np.abs(s.a), s.hoch / 2 - np.abs(s.b))
        lauf = np.where(s.breit / 2 - np.abs(s.a) < s.hoch / 2 - np.abs(s.b), s.b, s.a)
        st = np.exp(-((d - rand) / 0.0012) ** 2) * (np.mod(lauf, 0.0065) < 0.0043)
        s.h -= 0.0004 * np.exp(-((d - rand) / 0.0022) ** 2)
        s.farbe *= (1 + 0.28 * st)[..., None]
        s.dunkel(np.exp(-((d - rand) / 0.003) ** 2), 0.88)

    def kiste(s, a0, b0, w, h, weichheit=0.0012):
        d = np.maximum(np.abs(s.a - a0) - w / 2, np.abs(s.b - b0) - h / 2)
        return 1 - stufe(d, -weichheit, weichheit)

    def schlaufen(s, maske=1.0, b0=0.0, a0=0.0, raster=0.038, farbe=None):
        """Schlaufenbänder: 25 mm breite Gurtreihen, alle 38 mm quer abgenäht"""
        t = np.abs(np.mod((s.b - b0) / raster, 1) - 0.5) * raster
        m = (1 - stufe(t, 0.0112, 0.0132)) * maske
        q = np.abs(np.mod((s.a - a0) / raster, 1) - 0.5) * raster
        n = np.exp(-(q / 0.0022) ** 2) * m
        s.h += 0.0021 * m - 0.0016 * n
        s.ton(m, (F['gurt'] if farbe is None else farbe) * 1.15)
        s.farbe *= (1 - 0.35 * n + 0.05 * m * np.sin(s.b * TAU / 0.004))[..., None]
        s.dunkel(np.exp(-((t - 0.0135) / 0.0016) ** 2) * maske, 0.62)

    def klett(s, m, farbe=None):
        k = rausch(s.P, 700, 3) - 0.5
        s.ton(m, (F['klett'] if farbe is None else farbe))
        s.farbe *= (1 + 0.5 * k * m)[..., None]
        s.h += m * (0.0010 + 0.0006 * k)
        s.rau[:] = misch(s.rau, 1.0, m)

    def staub(s, m):
        n = rausch(s.P, 30, 44, 3)
        t = np.clip(m * (0.35 + 1.1 * n), 0, 1)
        s.ton(t * 0.6, hexfarbe('#a08e72'))
        s.rau[:] = np.maximum(s.rau, t * 0.95)


def tarnung(k, staerke=1.0):
    """Tarnmuster in Grautönen (das Spiel färbt es ein): große Flächen, darüber Zweige und helle Flecken, quer gestreckt"""
    P = k.P * V3(1, 1, 1.45)
    zack = (rausch(P, 60, 71, 2) - 0.5) * 0.10
    a = rausch(P, 8.5, 11, 3) + zack
    b = rausch(P, 11, 23, 3) + zack
    c = rausch(P, 15, 37, 3) + zack * 1.3
    ton = np.ones(k.U.shape + (3,)) * V3(0.74, 0.74, 0.735)
    ton = misch(ton, V3(0.50, 0.505, 0.49), stufe(a, 0.505, 0.525)[..., None])
    ton = misch(ton, V3(1.0, 0.985, 0.94), stufe(b, 0.575, 0.593)[..., None])
    ton = misch(ton, V3(0.30, 0.30, 0.295), stufe(c, 0.60, 0.614)[..., None])
    k.farbe[:] = misch(V3(0.78, 0.78, 0.77), ton, staerke)
    n = rausch(k.P, 26, 5, 3) - 0.5
    kn = rausch(k.P, 480, 8) - 0.5
    k.farbe *= (1 + 0.22 * n + 0.16 * kn)[..., None]
    k.h += kn * 0.00015
    k.rau[:] = 0.93


def m_hose(k):
    tarnung(k)
    z = k.P[..., 2]
    lang = k.V * k.hoch
    um = lambda u0: (np.mod(k.U - u0 + 0.5, 1) - 0.5) * 0.58
    k.naht(um(0.5), lang)                                   # Seitennaht außen
    k.naht(um(0.0) + 0.004, lang)
    for z0 in (0.60, 0.395):                                # Knieverstärkung vorn
        k.naht((z - z0) + 100 * np.maximum(0, np.abs(um(0.25)) - 0.105), k.U * 0.58)
    knie = (1 - stufe(np.abs(z - 0.4975), 0.10, 0.104)) * (1 - stufe(np.abs(um(0.25)), 0.103, 0.107))
    k.h += 0.0009 * knie
    # Abnutzung: Knie und Gesäß heller
    n = rausch(k.P, 18, 90, 3)
    ab = knie * 0.5 + np.exp(-((z - 0.87) / 0.06) ** 2) * (k.P[..., 1] < -0.05) * 0.5
    k.farbe *= (1 + 0.28 * ab * n)[..., None]
    # Reißverschluss vorn in der Mitte, Taschenschlitze schräg an der Hüfte
    schritt = np.exp(-((np.abs(k.P[..., 0]) - 0.024) / 0.0016) ** 2) * (k.P[..., 1] > 0.05) * stufe(z, 0.86, 0.875)
    k.h -= 0.0008 * schritt
    k.dunkel(schritt, 0.7)
    d = (np.abs(k.P[..., 0]) - 0.150) + (z - 0.93) * 0.42
    k.rille(np.where((z > 0.87) & (z < 0.995) & (k.P[..., 1] > 0), d, 1), 0.0016, 0.0024, 0.5)
    unten = 1 - stufe(z, 0.22, 0.42)
    k.ton(unten * 0.35 * rausch(k.P, 25, 77, 3), V3(1.0, 0.96, 0.88))


def m_hemd(k):
    tarnung(k)
    n = rausch(k.P * V3(1, 1, 2.6), 9, 81, 2)
    k.h += 0.0060 * (1 - np.abs(np.sin(n * 13 + k.P[..., 2] * 34))) ** 2 * stufe(k.P[..., 2], 1.03, 1.06)
    k.naht((np.mod(k.U + 0.25, 0.5) - 0.25) * 1.0, k.V * k.hoch)


def m_kragen(k):
    tarnung(k)
    k.naht(k.b - k.hoch * 0.32, k.U * k.breit)


def m_arm(seite):
    def f(k):
        tarnung(k)
        um = (np.mod(k.U - 0.02 + 0.5, 1) - 0.5) * 0.36
        lang = k.V * k.hoch
        k.naht(um, lang)
        k.naht(lang - 0.082, k.U * 0.36)                      # Schulternaht
        d = np.abs(lang - 0.345) + 100 * np.maximum(0, np.abs((np.mod(k.U - 0.5 + 0.5, 1) - 0.5) * 0.36) - 0.075)
        k.naht(d - 0.065, k.U * 0.36)                        # Ellbogenbesatz
        k.naht(lang - (k.hoch - 0.045), k.U * 0.36)          # Bündchen
        # Klettfeld am Oberarm
        u0 = 0.62 if seite == 'R' else 0.38
        kl = (1 - stufe(np.abs((np.mod(k.U - u0 + 0.5, 1) - 0.5) * 0.40), 0.037, 0.039)) * (1 - stufe(np.abs(lang - 0.127), 0.033, 0.035))
        k.klett(kl, V3(0.42, 0.42, 0.41))
        k.naht(np.where(kl > 0, 1, 1), lang)
    return f


def m_helm(k):
    k.farbe[:] = 0.86
    n = rausch(k.P, 16, 4, 3) - 0.5
    kn = rausch(k.P, 520, 9) - 0.5
    k.farbe *= (1 + 0.42 * n + 0.20 * kn)[..., None]
    k.h += kn * 0.00025
    k.rau[:] = 0.92
    P = k.P
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    au = k.V > 0.10
    # Bahnen des Überzugs: Mittelstreifen und Quernaht, Gummizug am Rand
    k.naht(np.where(au, np.abs(x) - 0.046, 1), y + z)
    k.naht(np.where(au & (np.abs(x) > 0.046), y + 0.012, 1), x + z)
    k.rille(np.where(au, (k.V - 0.165) * k.hoch, 1), 0.0010, 0.0022, 0.75)
    falt = np.sin(k.U * TAU * 58 + rausch(P, 40, 2) * 4) * np.exp(-((k.V - 0.12) / 0.045) ** 2) * au
    k.h += 0.0006 * falt
    # Klettfelder oben und hinten, leer
    kl = (1 - stufe(np.abs(x), 0.031, 0.033)) * (1 - stufe(np.abs(y + 0.018), 0.052, 0.054)) * (z > 1.72)
    kl = np.maximum(kl, (1 - stufe(np.abs(x), 0.036, 0.038)) * (1 - stufe(np.abs(z - 1.655), 0.016, 0.018)) * (y < -0.09))
    k.klett(kl, V3(0.55, 0.55, 0.55))
    # Innenseite dunkel
    k.dunkel(1 - stufe(k.V, 0.05, 0.085), 0.25)
    k.farbe *= (1 + 0.25 * stufe(rausch(P, 34, 61, 3), 0.55, 0.7) * au)[..., None]


def m_binde(k):
    k.farbe[:] = 1.0
    kn = rausch(k.P, 500, 9) - 0.5
    k.farbe *= (1 + 0.16 * kn + 0.2 * (rausch(k.P, 30, 6, 2) - 0.5))[..., None]
    for d in (0.010, -0.010):
        k.naht(k.b - d, k.U * k.breit)


def m_stoff(farbe, rau=0.9, saum=0.006):
    def f(k):
        k.grund(F[farbe] if isinstance(farbe, str) else farbe, rau)
        if saum:
            k.saum(saum)
    return f


def m_platte(vorn):
    def f(k):
        k.grund(F['weste'])
        k.saum(0.007)
        if vorn:
            k.schlaufen((k.b < -0.035) & (np.abs(k.a) < 0.142), b0=-0.0365 - 0.019)
            m = k.kiste(0, 0.075, 0.17, 0.088)
            k.klett(m)
            k.rille(np.where(np.abs(k.a) < 0.13, k.b - 0.026, 1), 0.0010, 0.002)
        else:
            k.schlaufen((np.abs(k.b) < 0.15) & (np.abs(k.a) < 0.142), b0=0.0)
    return f


def m_bauchgurt(k):
    k.grund(F['weste'])
    k.schlaufen(np.abs(k.b) < k.hoch / 2 - 0.02)
    for s in (-1, 1):
        k.naht(k.b - s * (k.hoch / 2 - 0.012), k.U * k.breit)


def m_magazin(k):
    """Magazintasche mit Klappe: Klappe steht vor, Druckknopf und Zuglasche, seitlich Gummizug"""
    k.grund(F['tasche'])
    klappe = stufe(k.b, 0.006, 0.0085)
    k.h += 0.0022 * klappe
    k.dunkel(np.exp(-((k.b - 0.004) / 0.004) ** 2), 0.45)
    st = np.exp(-((k.b - 0.015) / 0.0012) ** 2) * (np.mod(k.a, 0.0065) < 0.0043)
    k.farbe *= (1 + 0.28 * st)[..., None]
    band = k.kiste(0, -0.004, 0.024, 0.060)
    k.h += 0.0014 * band
    k.ton(band, F['gurt'] * 1.1)
    k.dunkel(np.exp(-((np.abs(k.a) - 0.0125) / 0.0014) ** 2) * (np.abs(k.b + 0.004) < 0.031), 0.6)
    r = np.hypot(k.a, k.b + 0.018)
    k.h += 0.0012 * (1 - stufe(r, 0.0055, 0.0068))
    k.ton(1 - stufe(r, 0.0055, 0.0066), F['schwarz'] * 1.4)
    k.rau[:] = np.where(r < 0.006, 0.45, k.rau)
    k.saum(0.012)
    # Beulen der Magazine darunter
    k.h += 0.0012 * np.cos(np.clip(k.a / 0.024, -1.5, 1.5) * math.pi) * (k.b < 0)


def m_admin(k):
    k.grund(F['tasche'])
    k.saum(0.006)
    k.klett(k.kiste(0, -0.012, 0.115, 0.036))
    z = k.b - 0.022
    k.rille(np.where(np.abs(k.a) < 0.068, z, 1), 0.0016, 0.0024, 0.35)
    zahn = (np.abs(z) < 0.0022) & (np.abs(k.a) < 0.068) & (np.mod(k.a, 0.0034) < 0.0018)
    k.h += 0.0007 * zahn
    k.ton(zahn * 0.8, F['metall'])
    s = k.kiste(0.060, 0.014, 0.006, 0.018)
    k.h += 0.0016 * s
    k.ton(s, F['schwarz'])


def m_ruecken(k):
    k.grund(F['tasche'], fleck=0.2)
    k.saum(0.008)
    k.schlaufen((np.abs(k.a) < 0.095) & (k.b < 0.0) & (k.b > -0.135), b0=-0.0165)
    bogen = np.hypot(k.a / 1.0, (k.b - 0.035) / 1.0)
    d = np.maximum(np.abs(k.a) - 0.092, k.b - 0.140)
    d = np.where(k.b > 0.02, d, 1)
    k.rille(d, 0.0018, 0.0026, 0.35)
    k.ton((np.abs(d) < 0.0018) * (np.mod(k.a + k.b, 0.0034) < 0.0018) * 0.6, F['metall'])
    # Gummischnur über Kreuz
    for s in (-1, 1):
        t = np.abs(np.mod((k.b - 0.02) / 0.05 + s * k.a / 0.12 + 0.5, 1) - 0.5) * 0.05
        m = np.exp(-(t / 0.0022) ** 2) * (k.b > 0.02) * (k.b < 0.122) * (np.abs(k.a) < 0.066)
        k.h += 0.0024 * m
        k.ton(m, F['schwarz'] * 1.3)
    _ = bogen


def m_schulter(k):
    k.grund(F['weste'])
    d = k.breit / 2 - np.abs(k.a)
    k.dunkel(np.exp(-((d - 0.019) / 0.002) ** 2), 0.7)
    k.h += 0.0012 * np.sin(k.V * k.hoch / 0.034 * TAU) * (np.abs(k.a) < 0.02)
    m = (np.abs(k.a) < 0.013)
    k.h += 0.0016 * m
    k.ton(m * 1.0, F['gurt'])


def m_guertel(k):
    k.grund(F['gurt'] * 0.92)
    k.h += 0.0004 * np.sin(k.b * TAU / 0.005)
    for s in (-1, 1):
        k.naht(k.b - s * 0.016, k.U * k.breit)
    k.schlaufen(np.abs(k.b) < 0.013, raster=0.03, b0=0.0)


def m_gurt(k):
    k.grund(F['gurt'] * 0.8)
    k.farbe *= (1 + 0.10 * np.sin(k.a * TAU / 0.004))[..., None]
    d = k.breit / 2 - np.abs(k.a)
    k.dunkel(1 - stufe(d, 0.002, 0.006), 0.75)


def m_hart(farbe, rau=0.5, fleck=0.12):
    def f(k):
        k.grund(F[farbe] if isinstance(farbe, str) else farbe, rau, fleck, 0.04)
        k.eigen[:] = 1.0
        k.farbe *= (1 + 0.35 * stufe(rausch(k.P, 90, 12, 3), 0.62, 0.72))[..., None]
    return f


def m_funk(k):
    m_hart('schwarz', 0.55)(k)
    k.rille(k.b - 0.030, 0.0012, 0.0016, 0.5)
    for i in range(5):
        k.rille(np.where(np.abs(k.a) < 0.018, k.b + 0.008 + i * 0.006, 1), 0.0010, 0.0013, 0.5)
    t = k.kiste(0, -0.047, 0.03, 0.012)
    k.h += 0.001 * t
    b = np.abs(np.abs(k.b - 0.006) - 0.020)
    k.ton(np.exp(-(k.b / 0.012) ** 2) * 0.0, F['gurt'])
    _ = b


def m_schnalle(k):
    m_hart('schwarz', 0.45)(k)
    k.rille(np.abs(k.a) - 0.008, 0.0012, 0.0014, 0.5)
    k.h -= 0.0012 * k.kiste(0, 0, 0.010, 0.02)


def m_knie(k):
    k.grund(F['tasche'] * 0.9)
    r = np.hypot(k.a / 0.052, (k.b - 0.004) / 0.066) + 0.12 * np.maximum(0, np.abs(k.a) / 0.052 - 0.6)
    m = 1 - stufe(r, 0.96, 1.0)
    k.h += 0.0045 * m
    k.ton(m, F['polster'])
    n = rausch(k.P, 70, 15, 3)
    k.ton(m * stufe(n, 0.56, 0.72) * 0.6 * np.exp(-(r / 0.8) ** 4), hexfarbe('#77725f'))
    k.rau[:] = misch(k.rau, 0.58, m)
    k.dunkel(np.exp(-((r - 1.02) / 0.05) ** 2), 0.45)
    for b0 in (-0.030, 0.0, 0.030):
        k.rille(np.where(r < 0.72, k.b - b0 - 0.10 * k.a ** 2 / 0.05, 1), 0.0016, 0.0022, 0.6)
    k.saum(0.006)


def m_stiefel(k):
    """u: 0 = hinten, 0,5 = vorn; v: 0 = Schaftrand, 1 = Spitze"""
    k.grund(F['stiefel'], 0.86, 0.18, 0.14)
    P = k.P
    vorn = (np.mod(k.U, 1) - 0.5) * k.breit
    lang = k.V * k.hoch
    z = P[..., 2]
    spitze = P[..., 1]
    # Lasche mit Schnürung über Schaft und Spann
    feld = (1 - stufe(np.abs(vorn), 0.021, 0.0225)) * (1 - stufe(lang, 0.205, 0.215)) * stufe(lang, 0.004, 0.008)
    k.h -= 0.0024 * feld
    k.dunkel(feld, 0.62)
    k.dunkel(np.exp(-((np.abs(vorn) - 0.0225) / 0.0022) ** 2) * (lang < 0.21), 0.6)
    rast = 0.0165
    t = np.mod(lang / rast, 1)
    bogen = np.abs(vorn) / 0.026
    s1 = np.abs(t - 0.5 + 0.38 * (vorn / 0.026)) * rast
    s2 = np.abs(t - 0.5 - 0.38 * (vorn / 0.026)) * rast
    m = np.maximum(np.exp(-(s1 / 0.0019) ** 2), np.exp(-(s2 / 0.0019) ** 2)) * (bogen < 1) * (lang < 0.205) * (lang > 0.012)
    k.h += 0.0030 * m
    k.ton(m, F['schal'] * 0.55)
    oe = np.exp(-((np.hypot(np.abs(vorn) - 0.0275, (t - 0.5) * rast)) / 0.0024) ** 2) * (lang < 0.205) * (lang > 0.012)
    k.h += 0.0010 * oe
    k.ton(oe, F['metall'])
    # Nähte: Vorderkappe, Ferse, Schaft
    k.naht(np.where(z > 0.02, spitze - 0.108 - 0.25 * np.maximum(0, 0.06 - z), 1), vorn)
    k.naht(np.where(spitze < 0.05, z - 0.075 - 0.4 * np.maximum(0, spitze + 0.02), 1), vorn)
    k.naht(np.where(np.abs(vorn) > 0.03, lang - 0.052, 1), vorn)
    k.naht((np.abs(vorn) - k.breit / 2), lang)
    # Gehfalten über dem Ballen
    f = np.sin((spitze - 0.10) * TAU / 0.012 + rausch(P, 50, 3) * 3) * np.exp(-((spitze - 0.105) / 0.016) ** 2) * (z > 0.045)
    k.h += 0.0009 * f
    fa = np.sin(z * TAU / 0.026 + rausch(P, 40, 7) * 5) * np.exp(-((z - 0.13) / 0.022) ** 2) * (np.abs(vorn) > 0.03)
    k.h += 0.0011 * fa
    k.staub(1 - stufe(z, 0.02, 0.12))


def m_sohle(k):
    k.grund(F['sohle'], 0.92)
    P = k.P
    seite = k.V < 0.62
    lauf = k.U * k.breit
    st = (np.abs(np.mod(lauf / 0.021, 1) - 0.5) < 0.17) & (k.V > 0.30) & seite
    k.h -= 0.0045 * weich(st.astype(np.float32), 1.0)
    k.dunkel(weich(st.astype(np.float32), 1.0), 0.45)
    k.rille((k.V - 0.24) * k.hoch, 0.0014, 0.0018, 0.5)
    pro = (np.abs(np.mod(P[..., 1] / 0.024 + np.abs(P[..., 0] - 0.12) / 0.05, 1) - 0.5) < 0.16) & ~seite
    k.dunkel(pro, 0.4)
    k.staub(np.where(k.V < 0.3, 0.9, 0.55))


def m_schal_kopf(k):
    """Kopf: Schlauchschal bis über die Nase, darüber Haut mit Nasenrücken, Lidern und Brauen"""
    P = k.P
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    vorn = y > 0.0
    e = kante(x)
    haut = stufe(z - e, -0.0006, 0.0006) * vorn * (1 - stufe(np.abs(x), 0.071, 0.074)) * (z < 1.70)
    k.grund(F['schal'], 0.95, 0.14, 0.18)
    # Maschen des Schals und Naht am Rand
    k.h += 0.00006 * np.sin(z * TAU / 0.004) * (1 - haut)
    k.rille(np.where(vorn, z - e + 0.006, 1), 0.0006, 0.0013, 0.75)
    f = F['haut'] * (1 + 0.16 * (rausch(P, 60, 4, 3) - 0.5) + 0.05 * (rausch(P, 600, 4) - 0.5))[..., None]
    rot = np.exp(-(((np.abs(x) - 0.040) / 0.02) ** 2 + ((z - 1.628) / 0.012) ** 2)) + 0.7 * np.exp(-((x / 0.012) ** 2 + ((z - 1.628) / 0.012) ** 2))
    f = f * (1 + rot[..., None] * V3(0.10, -0.10, -0.12))
    k.farbe[:] = misch(k.farbe, f, haut[..., None])
    k.rau[:] = misch(k.rau, 0.55, haut)
    k.h -= 0.0016 * haut
    braue = np.exp(-(((np.abs(x) - 0.031) / 0.017) ** 4 + ((z - 1.6655 + ((np.abs(x) - 0.028) / 0.03) ** 2 * 0.004) / 0.0036) ** 2)) * haut
    k.ton(braue * 0.85, hexfarbe('#3a2a1f'))
    k.dunkel(stufe(z, 1.672, 1.685) * haut, 0.35)            # Schatten unter dem Helmrand


WULST = Rohr([((0, -0.006, 1.496), 0.070, 0.064), ((0, -0.004, 1.505), 0.0815, 0.0745), ((0, -0.002, 1.522), 0.0865, 0.0810), ((0, 0.002, 1.540), 0.0825, 0.0790),
              ((0, 0.004, 1.552), 0.0740, 0.0720), ((0, 0.004, 1.556), 0.062, 0.060)], start=-math.pi / 2)


def schalwulst(U, V):
    """Schlauchschal, am Hals zusammengeschoben: Wülste laufen schräg herum"""
    P = WULST(U, V)
    ph = V * 2.3 + 0.30 * np.sin(TAU * U + 0.6) + 0.12 * np.sin(TAU * 2 * U + 2.0)
    r = norm(P * V3(1, 1, 0))
    d = 0.0062 * (np.abs(np.sin(math.pi * ph)) - 0.62) * np.sin(math.pi * np.clip(V, 0, 1)) ** 0.7
    return P + r * d[..., None] + V3(0, 0, 1) * (0.004 * np.sin(TAU * U + 2.2) * np.sin(math.pi * V))[..., None]


def m_wulst(k):
    k.grund(F['schal'], 0.95, 0.14, 0.18)
    n = rausch(k.P * V3(1, 1, 2.0), 30, 61, 2)
    k.h += 0.0016 * (1 - np.abs(np.sin(n * 11 + k.V * 6 + 2 * np.sin(TAU * k.U)))) ** 2


def auge(k, x, z):
    """Augenpartie hinter dem Glas: Lid, Augapfel, Iris, Brauenschatten"""
    f = np.ones(x.shape + (3,)) * F['haut'] * 0.8
    ax = np.abs(x) - 0.0315
    oben = 0.0038 - 7.5 * ax ** 2
    unten = -0.0036 + 6.0 * ax ** 2
    h = z - 1.6445
    f = f * (1 - 0.45 * np.exp(-((h - 0.0095) / 0.0050) ** 2) * np.exp(-(ax / 0.02) ** 4))[..., None]
    offen = stufe(oben - h, 0, 0.0007) * stufe(h - unten, 0, 0.0007) * (np.abs(ax) < 0.0155)
    f = misch(f, V3(0.40, 0.37, 0.34), offen[..., None])
    r = np.hypot(ax * 1.0, h - 0.0006)
    f = misch(f, hexfarbe('#5b4630'), (offen * (1 - stufe(r, 0.0052, 0.0060)))[..., None])
    f = misch(f, V3(0.01, 0.01, 0.01), (offen * (1 - stufe(r, 0.0024, 0.0030)))[..., None])
    lid = np.exp(-((h - oben) / 0.0011) ** 2) * (np.abs(ax) < 0.017)
    f = f * (1 - 0.88 * lid)[..., None]
    f = f * (1 - 0.35 * np.exp(-((h - unten) / 0.0011) ** 2) * (np.abs(ax) < 0.016))[..., None]
    braue = np.exp(-((ax / 0.018) ** 4 + ((h - 0.0195 + (ax / 0.03) ** 2 * 0.004) / 0.0034) ** 2))
    f = misch(f, hexfarbe('#33251b'), (braue * 0.9)[..., None])
    nase = np.exp(-(x / 0.009) ** 2)
    return f * (1 + 0.10 * nase - 0.30 * np.exp(-((np.abs(x) - 0.013) / 0.005) ** 2) * (h > -0.012))[..., None]


def m_glas(k):
    x, z = k.P[..., 0], k.P[..., 2]
    oben, unten = glas_rand(k.a)
    d = np.minimum(oben - z, z - unten)
    d = np.minimum(d, k.breit / 2 - np.abs(k.a))
    bild = auge(k, x, z)
    # leicht getöntes Glas: von oben dunkler, am Rand grünlich
    t = stufe(z, 1.628, 1.668)
    k.farbe[:] = bild * misch(V3(0.26, 0.265, 0.245), V3(0.085, 0.09, 0.09), t[..., None])
    k.rau[:] = 0.07
    k.met[:] = 0.0
    rahmen = 1 - stufe(d, 0.0022, 0.0032)
    rahmen = np.maximum(rahmen, 1 - stufe(oben - z, 0.0048, 0.0060))
    k.ton(rahmen, F['schwarz'] * 0.8)
    k.rau[:] = misch(k.rau, 0.45, rahmen)
    k.h += 0.0010 * rahmen


def m_hand(k):
    """Handschuh: Rücken Stoff mit Knöchelschutz, Innenseite Leder"""
    k.grund(F['handschuh'], 0.86, 0.16, 0.16)
    innen = stufe(np.cos((k.U - 0.25) * TAU), 0.05, 0.25)       # u = 0,25 ist die Handfläche
    k.ton(innen, F['handleder'])
    lang = k.V * k.hoch
    aussen = 1 - innen
    kn = (np.mod(k.U - 0.75 + 0.5, 1) - 0.5) * k.breit
    ku = aussen * np.exp(-((lang - 0.079) / 0.0085) ** 2) * (0.6 + 0.4 * np.cos(kn / 0.0205 * TAU / 1.0 + math.pi))
    k.h += 0.0040 * ku * (np.abs(kn) < 0.043)
    k.ton(ku * 0.8 * (np.abs(kn) < 0.043), F['polster'] * 0.8)
    for x in (-0.0205, 0, 0.0205):
        k.rille(np.where((aussen > 0.5) & (lang > 0.02) & (lang < 0.068), kn - x * (0.55 + lang * 6), 1), 0.0009, 0.0016, 0.7)
    k.naht(np.where(aussen > 0.5, np.abs(kn) - 0.047, 1), lang)
    k.h += 0.0006 * np.sin(lang * TAU / 0.016 + rausch(k.P, 60, 4) * 4) * innen


def m_finger(k):
    k.grund(F['handschuh'], 0.86, 0.14, 0.16)
    innen = stufe(np.cos((k.U - 0.25) * TAU), 0.1, 0.3)
    k.ton(innen, F['handleder'])
    lang = k.V
    k.rille((np.mod(k.U, 1) - 0.5) * 0.0, 0, 1, 1)
    k.naht(np.where(innen < 0.5, (np.abs(np.mod(k.U - 0.75 + 0.5, 1) - 0.5) - 0.17) * k.breit, 1), lang * k.hoch)
    for v0 in (0.40, 0.70):
        k.rille((lang - v0) * k.hoch, 0.0011, 0.0030, 0.72)
        k.rille((lang - v0 - 0.035) * k.hoch, 0.0007, 0.0020, 0.85)
    k.h += 0.0015 * np.exp(-((lang - 0.18) / 0.09) ** 2) * (1 - innen)


def m_stulpe(k):
    k.grund(F['handschuh'], 0.86)
    m = np.abs(k.b + 0.004) < 0.011
    k.h += 0.0014 * m
    k.ton(m * 1.0, F['gurt'] * 0.75)
    k.rille((np.mod(k.U - 0.7 + 0.5, 1) - 0.5) * k.breit, 0.0016, 0.002, 0.5)
    k.naht(k.b - 0.016, k.U * k.breit)


def m_holster(k):
    m_hart('schwarz', 0.5)(k)
    k.rille(np.abs(k.a) - 0.020, 0.0014, 0.0020, 0.6)
    k.h += 0.0015 * k.kiste(0, 0.02, 0.022, 0.07)
    for b0 in (-0.05, 0.055):
        for a0 in (-0.022, 0.022):
            r = np.hypot(k.a - a0, k.b - b0)
            k.ton(1 - stufe(r, 0.0032, 0.0040), F['metall'])


def m_hoerer(k):
    m_hart('schwarz', 0.55)(k)
    k.farbe[:] = misch(k.farbe, F['weste'] * 0.75, 0.8 * (1 - stufe(np.hypot(k.a / 0.022, k.b / 0.030), 0.98, 1.02))[..., None])
    k.rille((np.hypot(k.a / 0.022, k.b / 0.030) - 1) * 0.025, 0.0016, 0.0018, 0.5)
    k.dunkel(1 - stufe(k.breit / 2 - np.abs(k.a), 0.006, 0.012), 0.7)


def m_ifak(k):
    k.grund(F['tasche'] * 1.02)
    k.saum(0.007)
    k.klett(k.kiste(0, 0.012, 0.06, 0.036))
    k.rille(np.where(np.abs(k.a) < 0.05, k.b + 0.022, 1), 0.0016, 0.0024, 0.4)
    k.ton(k.kiste(0.045, -0.022, 0.006, 0.02), F['schwarz'])


def m_tasche_hose(k):
    """Beintasche der Hose: Klappe mit zwei Knöpfen, Balgfalte"""
    tarnung(k)
    klappe = stufe(k.b, 0.030, 0.0325)
    k.h += 0.0018 * klappe
    k.dunkel(np.exp(-((k.b - 0.0285) / 0.0035) ** 2), 0.5)
    k.saum(0.0085)
    k.rille(np.where(k.b < 0.03, np.abs(k.a) - 0.018, 1), 0.0014, 0.0024, 0.7)
    k.naht(np.where(k.b > 0.03, k.b - 0.038, 1), k.a)
    n = (rausch(k.P, 30, 8, 3) - 0.5) * 0.006
    k.h += n * (k.b < 0.03)


# ---------- Kopf und Helm ----------
KA = kurve([1.45, 1.50, 1.53, 1.55, 1.575, 1.60, 1.63, 1.66, 1.70, 1.725], [0.068, 0.060, 0.060, 0.063, 0.069, 0.0735, 0.0775, 0.080, 0.080, 0.077])
KV = kurve([1.45, 1.49, 1.518, 1.536, 1.549, 1.564, 1.585, 1.60, 1.62, 1.645, 1.662, 1.69, 1.725],
           [0.052, 0.050, 0.054, 0.066, 0.086, 0.094, 0.0935, 0.093, 0.0925, 0.088, 0.097, 0.097, 0.086])
KH = kurve([1.45, 1.50, 1.54, 1.57, 1.60, 1.64, 1.68, 1.725], [0.076, 0.068, 0.067, 0.076, 0.089, 0.098, 0.100, 0.094])
NASE = kurve([1.590, 1.598, 1.606, 1.613, 1.624, 1.640, 1.654, 1.665], [0, 0.50, 0.95, 1.0, 0.76, 0.42, 0.14, 0])


def kante(x):
    """Oberkante des Schals: über dem Nasenrücken hoch, zu den Ohren leicht steigend"""
    return 1.6225 + 0.007 * np.exp(-(x / 0.016) ** 2) + 0.018 * stufe(np.abs(x), 0.045, 0.078)


def kopf(U, V):
    z = 1.452 + (1.722 - 1.452) * V
    w = -math.pi + TAU * U
    s, c = np.sin(w), np.cos(w)
    p = 2 / 2.15
    x = np.sign(s) * np.abs(s) ** p * KA(z)
    y = np.where(c > 0, KV(z), KH(z)) * np.sign(c) * np.abs(c) ** p
    vorn = np.maximum(c, 0)
    bx = 0.0090 + 0.0062 * (1 - stufe(z, 1.602, 1.645))
    y = y + 0.027 * NASE(z) * np.exp(-(x / bx) ** 2) * (c > 0)
    y = y - 0.0085 * np.exp(-(((np.abs(x) - 0.031) / 0.015) ** 2 + ((z - 1.6445) / 0.0095) ** 2)) * vorn
    y = y + 0.0045 * np.exp(-(((np.abs(x) - 0.047) / 0.016) ** 2 + ((z - 1.620) / 0.014) ** 2)) * vorn
    y = y - 0.0030 * np.exp(-((x / 0.022) ** 2 + ((z - 1.577) / 0.004) ** 2)) * vorn
    P = np.stack([x, y + 0.004, z * np.ones_like(x)], -1)
    # Falten des Schals: am Hals gestaucht, von der Nase zu den Wangen gespannt
    d = z - kante(x) * (c > 0) - 1.66 * (c <= 0)
    n = rausch(P * V3(1, 1, 3.4), 13, 50, 2)
    f = (np.sin((z * 150 + n * 9) + 1.6 * np.cos(w * 1 + 0.7) + 0.9 * np.sin(w * 2))) * 0.0032 * (1 - stufe(z, 1.535, 1.565)) * stufe(z, 1.455, 1.48)
    span = np.sin(np.arctan2(z - 1.605, np.abs(x) + 0.004) * 9 + n * 3) * 0.0011 * np.exp(-((np.hypot(x, z - 1.60) - 0.035) / 0.02) ** 2) * (d < 0) * vorn
    out = P * V3(1, 1, 0) + 0
    r = norm(out + V3(0, 0, 0))
    return P + r * (f + span)[..., None]


HM, HR = V3(0, -0.004, 1.632), V3(0.121, 0.142, 0.129)
HRAND = kurve(np.radians([0, 35, 65, 85, 100, 118, 138, 160, 180]), [1.135, 1.15, 1.20, 1.265, 1.30, 1.50, 1.80, 1.925, 1.95])


def helm_ort(w, pol):
    """w: 0 = vorn, im Kreis; pol: Winkel vom Scheitel"""
    s = np.abs(np.sin(pol)) ** 0.88
    return HM + np.stack([HR[0] * s * np.sin(w), HR[1] * s * np.cos(w), HR[2] * np.cos(pol)], -1)


def helm(U, V):
    w = math.pi - TAU * U
    r = HRAND(np.abs(w))
    V = np.asarray(V, float)
    pol = np.where(V < 0.09, r * np.interp(V, [0, 0.035, 0.065, 0.09], [0.93, 0.995, 1.012, 1.0]), r * (1 - (V - 0.09) / 0.91))
    rein = np.interp(V, [0, 0.035, 0.065, 0.09], [0.013, 0.011, 0.004, 0.0])
    P = helm_ort(w, pol)
    n = norm((P - HM) / HR ** 2)
    return P - n * rein[..., None]


def auf_helm(w0, pol0, dreh=0.0):
    w0, pol0 = math.radians(w0), math.radians(pol0)

    def f(a, b):
        a, b = a * math.cos(dreh) - b * math.sin(dreh), a * math.sin(dreh) + b * math.cos(dreh)
        pol = pol0 - b / 0.132
        w = w0 - a / (0.132 * math.sin(pol0))
        P = helm_ort(w, pol)
        return P, norm((P - HM) / HR ** 2)
    return f


def glas_rand(a):
    a = np.abs(a)
    return 1.6685 - 0.010 * stufe(a, 0.03, 0.10), 1.6215 + 0.0135 * np.exp(-(a / 0.0125) ** 2) + 0.020 * stufe(a, 0.045, 0.10)


def glas(U, V):
    B = 0.184
    a = (U - 0.5) * B
    oben, unten = glas_rand(a)
    e = np.minimum(np.minimum(U, 1 - U) * B, np.minimum(V, 1 - V) * 0.046)
    z = misch(oben, unten, V)
    w = a / 0.0905
    vor = 0.0035 * stufe(e, 0, 0.0016)
    # um die Augen gebogen, unten etwas näher am Gesicht
    r = 0.0905 - 0.004 * V + vor
    return np.stack([r * np.sin(w) * 0.99, 0.0245 + r * np.cos(w) * 0.985, z], -1)


# ---------- Hände ----------

def rahmen_hand(hg, a, n, seite):
    s = np.cross(a, n) * (1 if seite == 'R' else -1)
    return lambda q: hg + a * q[..., 0:1] + s * q[..., 1:2] + n * q[..., 2:3]


HANDFLAECHE = Rohr([((-0.012, 0, 0), 0.0285, 0.0235, 2.2), ((0.012, 0, 0), 0.033, 0.0225, 2.3), ((0.035, 0, 0.0), 0.041, 0.0215, 2.5), ((0.06, 0, 0.001), 0.0435, 0.0200, 2.6),
                    ((0.08, 0, 0.002), 0.0430, 0.0180, 2.6), ((0.094, 0, 0.005), 0.0400, 0.0145, 2.4), ((0.101, 0, 0.007), 0.034, 0.0075, 2.2), ((0.103, 0, 0.008), 0, 0)],
                   seite=(0, 1, 0))


def finger(basis, richtung, laengen, winkel, r0, r1, spreiz=0.0):
    """Finger als Schlauch: winkel in Grad je Gelenk, gebogen zur Handfläche (n)"""
    d = np.array(richtung, float)
    d = d / np.linalg.norm(d)
    n = V3(0, 0, 1)
    p = [np.array(basis, float)]
    w = 0
    pts, rad = [p[0] - d * 0.012], [r0 * 0.9]
    for i, (l, g) in enumerate(zip(laengen, winkel)):
        w += math.radians(g)
        ri = d * math.cos(w) + n * math.sin(w)
        ri = ri / np.linalg.norm(ri)
        a = p[-1]
        b = a + ri * l
        r = misch(r0, r1, (i + 0.5) / len(laengen))
        pts += [misch(a, b, 0.12), misch(a, b, 0.55)]
        rad += [r * 1.06, r * 0.98]
        p.append(b)
    ri = p[-1] - p[-2]
    ri = ri / np.linalg.norm(ri)
    pts += [p[-1] - ri * 0.004, p[-1] + ri * 0.0035, p[-1] + ri * 0.006]
    rad += [r1 * 0.95, r1 * 0.55, 0]
    ringe = [(q, r, r * 0.96, 2.2) for q, r in zip(pts, rad)]
    return Rohr(ringe, seite=np.cross(n, d) if np.linalg.norm(np.cross(n, d)) > 0.2 else (0, 1, 0))


GRIFF = {  # Beugung je Finger (Zeige-, Mittel-, Ring-, kleiner Finger, Daumen)
    'R': [(10, 26, 20), (48, 72, 42), (52, 74, 42), (56, 74, 40), (8, 26, 22)],
    'L': [(56, 44, 40), (58, 46, 42), (60, 46, 42), (60, 48, 42), (4, 30, 30)],
}


def hand_finger(seite):
    g = GRIFF[seite]
    maße = [(0.0305, (0.040, 0.026, 0.021), 0.0108), (0.0100, (0.045, 0.029, 0.022), 0.0110), (-0.0105, (0.041, 0.027, 0.021), 0.0106), (-0.0300, (0.032, 0.021, 0.018), 0.0098)]
    out = []
    for i, (s, l, r) in enumerate(maße):
        sp = (s * 0.7) if seite == 'L' else s * (0.6 if i else 1.6)
        out.append(finger((0.088 - 0.006 * abs(i - 1), s, 0.004), (1, sp, 0), l, g[i], r, r * 0.84))
    if seite == 'R':
        out.append(finger((0.030, 0.030, 0.008), (0.80, 0.42, 0.42), (0.040, 0.031, 0.024), g[4], 0.0130, 0.0104))
    else:
        out.append(finger((0.030, 0.030, 0.008), (0.62, 0.62, 0.48), (0.040, 0.031, 0.024), g[4], 0.0130, 0.0104))
    return out


# ---------- Stiefel ----------
STIEFEL_O = [(0.050, 0.262), (0.049, 0.22), (0.050, 0.18), (0.056, 0.147), (0.070, 0.123), (0.087, 0.110), (0.107, 0.0985), (0.130, 0.088), (0.155, 0.077), (0.178, 0.064), (0.193, 0.050), (0.198, 0.040)]
STIEFEL_U = [(-0.064, 0.262), (-0.062, 0.22), (-0.061, 0.18), (-0.064, 0.135), (-0.073, 0.085), (-0.077, 0.045), (-0.055, 0.020), (0.010, 0.016), (0.080, 0.016), (0.135, 0.017), (0.172, 0.024), (0.196, 0.036)]
STIEFEL_B = [0.057, 0.054, 0.050, 0.047, 0.046, 0.0455, 0.045, 0.0465, 0.050, 0.047, 0.034, 0.004]


def stiefel(U, V):
    n = len(STIEFEL_B)
    o, u, b = np.array(STIEFEL_O), np.array(STIEFEL_U), np.array(STIEFEL_B)
    # gleichmäßig nach Weg auf der Mittellinie
    m = (o + u) / 2
    lo = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(o, axis=0), axis=1) + 0.25 * np.linalg.norm(np.diff(m, axis=0), axis=1))])
    lo /= lo[-1]
    V = np.asarray(V, float)
    O, UU, B = kurve(lo, o)(V), kurve(lo, u)(V), kurve(lo, b)(V)
    w = TAU * U
    c, s = np.cos(w), np.sin(w)          # u = 0 unten/hinten, 0,5 oben/vorn
    p = 2 / 2.35
    mi, hb = (O + UU) / 2, (O - UU) / 2
    q = -np.sign(c) * np.abs(c) ** p
    x = np.sign(s) * np.abs(s) ** p * B
    yz = mi + hb * q[..., None]
    return dreh_fuss(np.stack([x, yz[..., 0], np.maximum(yz[..., 1], 0.012)], -1))


def dreh_fuss(P):
    """Fuß leicht nach außen drehen und an seinen Platz stellen (nur unten, der Schaft bleibt gerade)"""
    g = math.radians(-9)
    x, y = P[..., 0], P[..., 1]
    return np.stack([FUSS[0] + x * math.cos(g) - y * math.sin(g), -0.002 + x * math.sin(g) + y * math.cos(g), P[..., 2]], -1)


def sohle(U, V):
    """Umriss der Sohle als Ring: v 0 = Oberkante am Leder, 0,6 = Kante am Boden, 1 = Mitte unten"""
    w = TAU * U
    s, c = np.sin(w), np.cos(w)
    y = 0.064 + 0.140 * np.sign(c) * np.abs(c) ** 0.92
    br = kurve([-0.08, -0.05, -0.01, 0.04, 0.10, 0.14, 0.18, 0.21], [0.036, 0.042, 0.039, 0.038, 0.049, 0.050, 0.040, 0.026])(y)
    x = np.sign(s) * np.abs(s) ** 0.75 * br - 0.004 * stufe(y, 0.05, 0.12)
    V = np.asarray(V, float)
    r = np.interp(V, [0, 0.10, 0.22, 0.60, 0.66, 1.0], [0.93, 1.03, 1.05, 1.05, 0.98, 0.0])
    z = np.interp(V, [0, 0.10, 0.22, 0.60, 0.66, 1.0], [0.032, 0.033, 0.026, 0.004, 0.0, 0.0]) + 0.010 * stufe(y, 0.13, 0.205) * (V < 0.7) + 0.004 * stufe(y, 0.15, 0.205)
    return dreh_fuss(np.stack([x * r, 0.060 + (y - 0.060) * r, z], -1))


# ---------- Zusammenbau ----------
GURT_KNIE, GURT_BEIN, BINDE = (0.565, 0.418), (0.795, 0.705), 0.385

def bauen(falt):
    STUECKE.clear()
    ph = lambda A, n, m: S.groesser(A, n, m, True)
    hv = lambda z: (1.045 - z) / 0.833
    falt = dict(falt)
    for t in 'RL':
        gurte = [(hv(z), 0.024) for z in GURT_KNIE] + ([(hv(z), 0.028) for z in GURT_BEIN] if t == 'R' else [])
        gurte.append((hv(0.224), 0.044))                 # Gummizug am Saum über dem Stiefel
        falt['hose' + t] = schnueren(falt['hose' + t], gurte, 0.84)
        falt['arm' + t] = schnueren(falt['arm' + t], [(BINDE, 0.046)], 0.60)

    # Uniform
    for t in 'RL':
        A = falt['hose' + t]
        stueck(f'Hose{t}', 'Uniform', A, g_bein, m_hose, 0.60, 0.88, gitter(28, 48), gitter(16, 26), 1.0, zu=True, maske='mitte', glatt=0.22)
    stueck('Hemd', 'Uniform', RUMPF, g_rumpf, m_hemd, 1.0, 0.52, gitter(28, 12), gitter(16, 7), 0.55, zu=True)
    stueck('Kragen', 'Uniform', Rohr([((0, -0.012, 1.470), 0.087, 0.075), ((0, -0.010, 1.490), 0.080, 0.071), ((0, -0.008, 1.510), 0.077, 0.069), ((0, -0.008, 1.516), 0.074, 0.066),
                                      ((0, -0.008, 1.508), 0.069, 0.062)], start=-math.pi / 2), g_rumpf, m_kragen, 0.46, 0.065, (np.linspace(0, 1, 21), [0, 0.35, 0.68, 0.84, 1]),
           (np.linspace(0, 1, 11), [0, 0.7, 1]), 0.7, zu=True)
    for t, q in (('R', (SCHULTER_R, ELL_R, HG_R)), ('L', (SCHULTER_L, ELL_L, HG_L))):
        # Zeilen genau auf dem Umschlag am Handgelenk, sonst wird der Saum zackig
        ve = Rohr(arm_ringe(*q)).s[-2]
        zeilen = lambda n: np.concatenate([np.linspace(0, ve, n), [(ve + 1) / 2, 1]])
        stueck(f'Aermel{t}', 'Uniform', falt['arm' + t], g_arm(t), m_arm(t), 0.36, 0.60, (np.linspace(0, 1, 21), zeilen(38)), (np.linspace(0, 1, 13), zeilen(21)), 1.0, zu=True, glatt=0.22, schatten='arm')
    # Beintaschen außen
    for t in 'RL':
        A = ph(falt['hose' + t], 420, 300)
        s = 1 if t == 'R' else -1
        v0 = (1.045 - 0.715) / (1.045 - 0.212) if t == 'L' else (1.045 - 0.655) / (1.045 - 0.212)
        if t == 'L':
            kissen(f'Beintasche{t}', 'Uniform', auf(A, 0.5, v0, 0.62 * s * -1, 0.84, sinn=sinn_von(A)), 0.135, 0.165, 0.022, g_bein, m_tasche_hose, (3, 3), (1, 1), 1.0, r=0.010, ecke=0.012)

    # Helm und Armbinden (Teamfarbe)
    stueck('Helm', 'Helmet', helm, fest('Head'), m_helm, 0.76, 0.24, (np.linspace(0, 1, 33), np.concatenate([[0, 0.035, 0.065, 0.09], np.linspace(0.09, 1, 11)[1:]])),
           (np.linspace(0, 1, 19), np.concatenate([[0, 0.05], np.linspace(0.09, 1, 6)])), 1.0, zu=True, glatt=0)
    for t in 'RL':
        A = ph(falt['arm' + t], 420, 200)
        stueck(f'Binde{t}', 'Helmet', umring(A, BINDE, 0.046, 0.0028, 0.60), g_arm(t), m_binde, 0.40, 0.052, (np.linspace(0, 1, 19), [0, 0.07, 0.36, 0.64, 0.93, 1]),
               (np.linspace(0, 1, 11), [0, 0.09, 0.91, 1]), 0.9, zu=True, schatten='arm', glatt=0)

    # Kopf
    A = 'Ausruestung'
    stueck('Kopf', A, kopf, g_rumpf, m_schal_kopf, 0.52, 0.27, (kopf_u(16, 14), np.concatenate([np.linspace(0, 0.33, 5), np.linspace(0.33, 0.83, 13)[1:], [0.92, 1]])),
           (kopf_u(8, 7), np.array([0, 0.16, 0.30, 0.37, 0.47, 0.55, 0.60, 0.66, 0.74, 0.82, 1])), 1.55, zu=True, glatt=0)
    stueck('Schal', A, schalwulst, g_rumpf, m_wulst, 0.50, 0.085, (np.linspace(0, 1, 25), np.linspace(0, 1, 12)), (np.linspace(0, 1, 13), np.linspace(0, 1, 6)), 1.0, zu=True, glatt=0)
    stueck('Glas', A, glas, fest('Head'), m_glas, 0.184, 0.046, (np.concatenate([[0, 0.012], np.linspace(0.012, 0.988, 15)[1:-1], [0.988, 1]]), [0, 0.04, 0.35, 0.65, 0.96, 1]),
           (np.array([0, 0.012, 0.2, 0.38, 0.5, 0.62, 0.8, 0.988, 1]), [0, 0.04, 0.96, 1]), 2.3, glatt=0)
    m2 = [spiegel]
    kissen('Hoerer', A, eben((0.0835, -0.004, 1.618), (0, 1, 0.05), (0.10, 0, 1)), 0.066, 0.082, 0.026, fest('Head'), m_hoerer, (2, 3), (2, 2), 1.0, r=0.012, ecke=0.032, kopien=m2)
    kissen('Schiene', A, auf_helm(-90, 66, 0.12), 0.115, 0.022, 0.010, fest('Head'), m_hart('schwarz', 0.5), (3, 1), (1, 1), 0.8, r=0.004, ecke=0.008, kopien=m2)
    kissen('Nachtsicht', A, auf_helm(0, 52), 0.048, 0.050, 0.012, fest('Head'), m_schnalle, (2, 2), (1, 1), 1.0, r=0.004, ecke=0.010)
    kissen('Gegengewicht', A, auf_helm(180, 78), 0.075, 0.048, 0.020, fest('Head'), m_stoff('tasche', saum=0.006), (2, 2), (1, 1), 0.9, r=0.008, ecke=0.012)
    kissen('Lampe', A, auf_helm(-150, 40, 0.3), 0.024, 0.042, 0.013, fest('Head'), m_hart('schwarz', 0.45), (1, 2), None, 0.9, r=0.005, ecke=0.009)
    # Kinnriemen: vom Helm vor dem Ohr zum Kinn
    kr = [(0.092, 0.045, 1.676), (0.0835, 0.052, 1.64), (0.0745, 0.0625, 1.60), (0.062, 0.071, 1.572), (0.040, 0.0885, 1.552), (0.0, 0.1035, 1.5525)]
    kn = [(1, 0.4, 0), (1, 0.45, -0.1), (1, 0.6, -0.2), (0.85, 0.7, -0.35), (0.5, 0.9, -0.35), (0, 1, -0.2)]
    pf = kr + [(-x, y, z) for x, y, z in kr[-2::-1]]
    nn = kn + [(-x, y, z) for x, y, z in kn[-2::-1]]
    r = Riemen(pf, nn, 0.015, 0.003)
    stueck('Kinnriemen', A, r, fest('Head'), m_gurt, 0.020, r.lang, ([0, 0.2, 0.8, 1], np.linspace(0, 1, 17)), ([0, 0.2, 0.8, 1], np.linspace(0, 1, 7)), 0.7, glatt=0)
    mi = Rohr([((-0.103, 0.020, 1.600), 0.0032, 0.0032), ((-0.100, 0.060, 1.578), 0.0030, 0.0030), ((-0.078, 0.092, 1.568), 0.0030, 0.0030), ((-0.050, 0.108, 1.568), 0.0032, 0.0032),
               ((-0.046, 0.110, 1.568), 0.0075, 0.0075), ((-0.028, 0.116, 1.569), 0.0080, 0.0080), ((-0.024, 0.1165, 1.569), 0, 0)])
    stueck('Mikrofon', A, mi, fest('Head'), m_hart('schwarz', 0.75), 0.03, 0.12, (np.linspace(0, 1, 7), np.array([0, 0.25, 0.5, 0.70, 0.76, 0.93, 1])), (np.linspace(0, 1, 4), [0, 0.4, 0.75, 1]), 0.5, zu=True, glatt=0)

    # Plattenträger
    vy = 0.121
    vorn = eben((0, vy, 1.262), (-1, 0, 0), (0, -0.05, 1), 0.24)
    hint = eben((0, -0.118, 1.262), (1, 0, 0), (0, 0.04, 1), 0.27)
    schnitt = lambda t: 1 - 0.30 * stufe(t, 0.45, 1.0) - 0.05 * stufe(-t, 0.6, 1.0)
    kissen('PlatteV', A, vorn, 0.292, 0.345, 0.034, fest('Spine'), m_platte(True), (6, 6), (4, 4), 1.0, r=0.016, ecke=0.03, umriss=schnitt)
    kissen('PlatteH', A, hint, 0.300, 0.355, 0.032, fest('Spine'), m_platte(False), (6, 5), (4, 3), 0.8, r=0.016, ecke=0.03, umriss=schnitt)
    bg = Rohr([((0, 0.001, 1.092), 0.166, 0.108, 2.6), ((0, 0.001, 1.094), 0.181, 0.122, 2.6), ((0, 0.002, 1.16), 0.185, 0.127, 2.6), ((0, 0.002, 1.23), 0.193, 0.129, 2.6), ((0, 0.002, 1.262), 0.198, 0.129, 2.6),
               ((0, 0.002, 1.264), 0.184, 0.116, 2.6)], start=-math.pi / 2)
    stueck('Bauchgurt', A, bg, g_rumpf_vest, m_bauchgurt, 1.05, 0.20, (np.linspace(0, 1, 33), [0, bg.s[1], 0.35, 0.65, bg.s[4], 1]), (np.linspace(0, 1, 17), [0, bg.s[1], bg.s[4], 1]), 0.62, zu=True, glatt=0)
    for x, n in ((0.0, 'M'), (0.088, 'R'), (-0.088, 'L')):
        pass
    tv = lambda x, z: tasche_vorn(vorn, x, z)
    kissen('Magazin', A, tv(0.0, -0.108), 0.080, 0.128, 0.038, fest('Spine'), m_magazin, (3, 4), (2, 1), 1.0, r=0.010, ecke=0.006, dicke=klappe,
           kopien=[um_setzen(tv(0.0, -0.108), tv(0.0865, -0.108)), um_setzen(tv(0.0, -0.108), tv(-0.0865, -0.108))])
    kissen('Verwaltung', A, tv(0.0, 0.012), 0.150, 0.082, 0.020, fest('Spine'), m_admin, (3, 2), (2, 1), 1.0, r=0.008, ecke=0.008)
    kissen('Sprechtaste', A, tv(0.082, 0.095), 0.030, 0.046, 0.016, fest('Spine'), m_schnalle, (1, 1), None, 0.9, r=0.005, ecke=0.006)
    sr = [(0.092, 0.137, 1.345), (0.097, 0.133, 1.392), (0.103, 0.112, 1.436), (0.108, 0.062, 1.470), (0.110, 0.0, 1.483), (0.108, -0.062, 1.468), (0.103, -0.112, 1.432), (0.097, -0.134, 1.385), (0.092, -0.138, 1.340)]
    sn = [(0.35, 1, 0.05), (0.35, 0.95, 0.3), (0.25, 0.8, 0.75), (0.2, 0.4, 1), (0.22, 0, 1), (0.2, -0.4, 1), (0.25, -0.8, 0.75), (0.3, -0.95, 0.3), (0.3, -1, 0.05)]
    r = Riemen(sr, sn, 0.064, 0.016, ende=0.010)
    stueck('Schultergurt', A, r, fest('Spine'), m_schulter, 0.088, r.lang, ([0, 0.18, 0.3, 0.7, 0.82, 1], r.linien(13)), ([0, 0.25, 0.75, 1], r.linien(10)), 0.8, kopien=m2, glatt=0)
    kissen('Rucksack', A, tasche_hinten(hint, 0, -0.012), 0.228, 0.290, 0.050, fest('Spine'), m_ruecken, (5, 5), (3, 3), 0.9, r=0.022, ecke=0.03)
    seit = um_leib(lambda z: np.interp(z, [1.09, 1.23, 1.4], [0.185, 0.196, 0.2]), lambda z: 0.129 + 0 * z, 0.002, 183, 1.205)
    kissen('Funktasche', A, seit, 0.066, 0.115, 0.034, fest('Spine'), m_ifak, (2, 2), (1, 1), 0.8, r=0.008, ecke=0.008)
    seit2 = um_leib(lambda z: np.interp(z, [1.09, 1.23, 1.4], [0.189, 0.200, 0.204]), lambda z: 0.133 + 0 * z, 0.002, 183, 1.282)
    kissen('Funk', A, seit2, 0.052, 0.075, 0.026, fest('Spine'), m_funk, (1, 2), (1, 1), 0.9, r=0.006, ecke=0.006)
    an = Rohr([((-0.214, -0.012, 1.315), 0.0062, 0.0062), ((-0.215, -0.014, 1.345), 0.0058, 0.0058), ((-0.216, -0.016, 1.350), 0.0026, 0.0026), ((-0.221, -0.040, 1.50), 0.0024, 0.0024), ((-0.232, -0.085, 1.640), 0.0020, 0.0020)])
    stueck('Antenne', A, an, fest('Spine'), m_hart('schwarz', 0.6), 0.03, 0.33, (np.linspace(0, 1, 6), an.s), (np.linspace(0, 1, 4), [0, 0.12, 1]), 0.35, zu=True, glatt=0)
    ka = Rohr([((-0.082, 0.172, 1.378), 0.0032, 0.0032), ((-0.096, 0.162, 1.415), 0.0032, 0.0032), ((-0.126, 0.110, 1.470), 0.0032, 0.0032), ((-0.118, 0.050, 1.508), 0.0032, 0.0032), ((-0.101, 0.012, 1.550), 0.0032, 0.0032),
               ((-0.099, 0.0, 1.590), 0.0032, 0.0032)])
    stueck('Kabel', A, ka, g_rumpf, m_hart('schwarz', 0.6), 0.02, 0.30, (np.linspace(0, 1, 5), np.linspace(0, 1, 15)), None, 0.35, zu=True, glatt=0)

    # Gürtel, Taschen, Holster
    gu = Rohr([((0, -0.002, 0.992), 0.164, 0.106, 2.5), ((0, -0.002, 0.993), 0.176, 0.119, 2.5), ((0, -0.002, 1.040), 0.172, 0.116, 2.5), ((0, -0.002, 1.041), 0.158, 0.103, 2.5)], start=-math.pi / 2)
    stueck('Guertel', A, gu, fest('Hips'), m_guertel, 0.95, 0.072, (np.linspace(0, 1, 29), gu.s), (np.linspace(0, 1, 17), gu.s), 0.6, zu=True, glatt=0)
    lx, ly = (lambda z: 0.174 + 0 * z), (lambda z: 0.117 + 0 * z)
    kissen('Schnalle', A, um_leib(lx, ly, -0.002, 90, 1.017), 0.058, 0.040, 0.012, fest('Hips'), m_schnalle, (2, 1), (1, 1), 0.9, r=0.004, ecke=0.006)
    kissen('Verband', A, um_leib(lx, ly, -0.002, 232, 1.002), 0.115, 0.098, 0.046, fest('Hips'), m_ifak, (3, 2), (1, 1), 0.8, r=0.012, ecke=0.012)
    kissen('Pistolenmagazin', A, um_leib(lx, ly, -0.002, 128, 0.995), 0.038, 0.082, 0.028, fest('Hips'), m_magazin_klein, (1, 2), (1, 1), 0.8, r=0.007, ecke=0.005,
           kopien=[um_setzen(um_leib(lx, ly, -0.002, 128, 0.995), um_leib(lx, ly, -0.002, 142, 0.995))])
    kissen('Abwurftasche', A, um_leib(lambda z: PX(z) + 0.004, lambda z: PH(z) + 0.004, 0, 188, 0.935, p=2.5), 0.110, 0.150, 0.030, g_haenge, m_stoff('tasche', saum=0.008), (2, 3), (1, 1), 0.7, r=0.014, ecke=0.03)
    AR_ = ph(falt['hoseR'], 420, 300)
    ho = eben((0.184, 0.004, 0.765), (0, 1, 0), (-0.045, 0, 1), 0.10)
    hw = g_bein
    kissen('Holsterplatte', A, ho, 0.098, 0.165, 0.010, hw, m_stoff('polster', 0.6, 0.006), (3, 2), (1, 1), 0.7, r=0.005, ecke=0.02)
    ho2 = eben((0.1925, 0.006, 0.757), (0, 1, 0.06), (-0.03, 0, 1))
    kissen('Holster', A, ho2, 0.060, 0.150, 0.030, hw, m_holster, (2, 2), (1, 1), 0.9, r=0.009, ecke=0.014)
    kissen('Pistolengriff', A, eben((0.199, -0.018, 0.853), (0, 1, 0.25), (-0.02, -0.25, 1)), 0.036, 0.070, 0.020, hw, m_hart('schwarz', 0.5), (1, 1), (1, 1), 0.8, r=0.007, ecke=0.008)
    r = Riemen([(0.176, 0.004, 1.000), (0.186, 0.004, 0.95), (0.191, 0.004, 0.90), (0.191, 0.004, 0.84)], [(1, 0, 0.1), (1, 0, 0.1), (1, 0, 0), (1, 0, 0)], 0.036, 0.004)
    stueck('Haengegurt', A, r, hw, m_gurt, 0.044, r.lang, ([0, 0.14, 0.86, 1], np.linspace(0, 1, 7)), ([0, 0.14, 0.86, 1], np.linspace(0, 1, 4)), 0.6, glatt=0)
    for i, z in enumerate(GURT_BEIN):
        stueck(f'Beingurt{i}', A, umring(AR_, (1.045 - z) / 0.833, 0.028, 0.0035, 0.84), hw, m_gurt_quer, 0.60, 0.034, (np.linspace(0, 1, 25), [0, 0.09, 0.91, 1]), (np.linspace(0, 1, 13), [0, 0.09, 0.91, 1]), 0.5, zu=True, glatt=0)

    # Knieschützer mit Gurten
    for t, s in (('R', 1), ('L', -1)):
        B = ph(falt['hose' + t], 420, 300)
        if t == 'R':
            knie = eben((s * 0.111, 0.096, 0.492), (-1, 0, 0), (0, 0.03, 1), 0.086)
            kissen('Knieschuetzer', A, knie, 0.140, 0.178, 0.016, g_knie, m_knie, (6, 6), (4, 3), 1.0, r=0.009, ecke=0.045, kopien=m2, umriss=lambda b: 1 - 0.18 * stufe(-b, 0.2, 1))
        for i, z in enumerate(GURT_KNIE):
            stueck(f'Kniegurt{t}{i}', A, umring(B, (1.045 - z) / 0.833, 0.024, 0.0035, 0.84), g_bein, m_gurt_quer, 0.54, 0.030, (np.linspace(0, 1, 21), [0, 0.09, 0.91, 1]), (np.linspace(0, 1, 11), [0, 0.09, 0.91, 1]), 0.45,
                   zu=True, glatt=0)

    # Stiefel
    stueck('Stiefel', A, stiefel, g_bein, m_stiefel, 0.36, 0.36, (np.linspace(0, 1, 19), np.linspace(0, 1, 19)), (np.linspace(0, 1, 11), np.array([0, 0.18, 0.32, 0.42, 0.52, 0.64, 0.76, 0.88, 0.95, 1])), 1.0,
           zu=True, kopien=m2, glatt=0)
    stueck('Sohle', A, sohle, g_bein, m_sohle, 0.66, 0.085, (np.linspace(0, 1, 27), [0, 0.10, 0.22, 0.60, 0.66, 1]), (np.linspace(0, 1, 13), [0, 0.2, 0.62, 1]), 0.75, zu=True, kopien=m2, glatt=0)

    # Hände: Fläche und Finger je einmal gemalt, an beiden Händen benutzt
    fr, fl = rahmen_hand(HG_R, AR, NR, 'R'), rahmen_hand(HG_L, AL, NL, 'L')
    stueck('Hand', A, lambda U, V: fr(HANDFLAECHE(U, V)), fest('FaustR'), m_hand, 0.21, 0.125, (np.linspace(0, 1, 15), np.array([0, 0.15, 0.32, 0.5, 0.66, 0.79, 0.9, 0.96, 1])), (np.linspace(0, 1, 9), [0, 0.3, 0.6, 0.85, 1]), 1.3,
           zu=True, glatt=0, schatten='arm', kopien=[(lambda U, V: fl(HANDFLAECHE(U, V)), fest('FaustL'), True)])
    liste = [(fr, f, 'FaustR', False) for f in hand_finger('R')] + [(fl, f, 'FaustL', True) for f in hand_finger('L')]
    wege = [((lambda U, V, r=r, f=f: r(f(U, V))), fest(b), m) for r, f, b, m in liste]
    fv = np.array([0, 0.12, 0.24, 0.36, 0.46, 0.58, 0.68, 0.80, 0.90, 0.96, 1])
    stueck('Finger', A, wege[0][0], wege[0][1], m_finger, 0.068, 0.105, (np.linspace(0, 1, 9), fv), (np.linspace(0, 1, 6), [0, 0.26, 0.46, 0.68, 0.92, 1]), 1.35, zu=True, glatt=0, schatten='arm', kopien=wege[1:])
    for t, e, w in (('R', ELL_R, HG_R), ('L', ELL_L, HG_L)):
        d = norm(w - e)
        st = Rohr([(w - d * 0.040, 0.0300, 0.0300), (w - d * 0.0385, 0.0335, 0.0335), (w - d * 0.012, 0.0350, 0.0345), (w + d * 0.004, 0.0360, 0.0315), (w + d * 0.018, 0.0345, 0.0265)])
        if t == 'R':
            erst = st
            stueck('Stulpe', A, st, g_arm('R'), m_stulpe, 0.25, 0.062, (np.linspace(0, 1, 15), [0, st.s[1], 0.4, 0.75, 1]), (np.linspace(0, 1, 9), [0, st.s[1], 0.6, 1]), 0.9, zu=True, glatt=0, schatten='arm', kopien=[])
        else:
            STUECKE[-1].kopien = [(st, g_arm('L'), False)]
    return STUECKE


def m_magazin_klein(k):
    k.grund(F['tasche'])
    k.saum(0.006)
    kl = stufe(k.b, 0.012, 0.0145)
    k.h += 0.0020 * kl
    k.dunkel(np.exp(-((k.b - 0.0105) / 0.003) ** 2), 0.45)


def m_gurt_quer(k):
    k.grund(F['gurt'] * 0.8)
    d = k.hoch / 2 - np.abs(k.b)
    k.dunkel(1 - stufe(d, 0.002, 0.006), 0.7)
    k.farbe *= (1 + 0.10 * np.sin(k.b * TAU / 0.004))[..., None]
    um = (np.mod(k.U - 0.36 + 0.5, 1) - 0.5) * k.breit
    m = (np.abs(um) < 0.019)
    k.h += 0.003 * m
    k.ton(m * 1.0, F['schwarz'])


def g_rumpf_vest(P):
    return gew(P, Spine=1.0)


def g_haenge(P):
    o = 0.35 * (1 - stufe(P[..., 2], 0.86, 0.98))
    return gew(P, Hips=1 - o, ThighL=o)


def g_knie(P):
    """Schützer: sitzt am Unterschenkel, oben geht er ein Stück mit dem Oberschenkel mit"""
    s = 'R' if P[..., 0].mean() > 0 else 'L'
    o = 0.45 * stufe(P[..., 2], 0.5, 0.58)
    return gew(P, **{f'Thigh{s}': o, f'Shin{s}': 1 - o})


def klappe(a, b):
    """Profil der Magazintasche: Klappe oben dicker, unten leicht bauchig"""
    return 0.90 + 0.10 * stufe(b, 0.05, 0.14) + 0.05 * np.cos(np.clip(b, -1, 0) * math.pi)


def tasche_vorn(platte, x, z, tief=0.034):
    def f(a, b):
        p, n = platte(-x + a, z + b)
        return p + n * (tief - 0.002), n
    return f


def tasche_hinten(platte, x, z):
    def f(a, b):
        p, n = platte(x + a, z + b)
        return p + n * 0.030, n
    return f


def um_setzen(von, nach):
    """Kopie einer Tasche an einer anderen Stelle: starre Bewegung zwischen den beiden Grundflächen"""
    def achsen(f):
        e = 0.005
        q = np.array([0.0, e, 0.0])
        r = np.array([0.0, 0.0, e])
        p, n = f(q, r)
        x = norm(p[1] - p[0])
        z = norm(n[0])
        y = np.cross(z, x)
        return p[0], np.stack([x, y, z], 1)
    p0, m0 = achsen(von)
    p1, m1 = achsen(nach)
    R = m1 @ m0.T
    return lambda P: (P - p0) @ R.T + p1


def sinn_von(P):
    """Vorzeichen, mit dem die Normale nach außen zeigt"""
    n = S.normalen(P, True, 1)
    m = P.mean(axis=1, keepdims=True)
    return 1 if np.sum(n * (P - m)) > 0 else -1


def schnueren(A, stellen, lang):
    """Stoff unter Gurten glatt und eingedrückt, darüber und darunter bauscht er sich; stellen = [(v, Breite)]"""
    v = np.linspace(0, 1, A.shape[0])[:, None, None]
    Q = weich(weich(A, 6, True, (0,)), 2.2, True, (1,))
    N = weich(S.normalen(Q, True, sinn_von(A)), 4, True)
    for v0, b in stellen:
        d = np.abs(v - v0) * lang
        t = 1 - stufe(d, b * 0.5, b * 0.5 + 0.016)
        A = misch(A, Q - N * 0.0025, t) + N * 0.0025 * np.exp(-((d - b * 0.5 - 0.022) / 0.012) ** 2)
    return A.astype(np.float32)


def umring(A, v0, breite, dicke, lang):
    """Gurt rund um ein Hosenbein oder einen Ärmel: folgt dem geglätteten Stoff"""
    Q = weich(weich(A, 3, True, (0,)), 2.2, True, (1,))
    N = S.normalen(Q, True, sinn_von(A))
    N = weich(N, 5, True)
    # ringsum fast ein Oval: Falten unter dem Gurt sind gedrückt
    def f(U, V):
        b = np.interp(V, [0, 0.09, 0.91, 1], [-breite / 2, -breite / 2, breite / 2, breite / 2])
        d = np.interp(V, [0, 0.09, 0.91, 1], [-0.004, dicke, dicke, -0.004]) + 0.0012
        v = v0 + b / lang
        return S.tupfen(Q, U, v) + norm(S.tupfen(N, U, v)) * d[..., None]
    return f


def kopf_u(vorn, hinten):
    """Spalten am Kopf: im Gesicht dicht, hinten weit"""
    a = np.linspace(0.27, 0.73, vorn + 1)
    h = hinten // 2
    return np.concatenate([np.linspace(0, 0.27, h + 1)[:-1], a, np.linspace(0.73, 1, h + 1)[1:]])


# ---------- Ausrechnen ----------

def rechnen():
    import time
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    t0 = time.time()
    falt = falten('falten' in sys.argv)
    st = bauen(falt)
    # Maßstab so wählen, dass alles aufs Blatt passt
    lo, hi = 200, 900
    for _ in range(14):
        m = (lo + hi) / 2
        gr = [(max(6, int(round(s.breit * m * s.dichte))) + 2 * RAND, max(6, int(round(s.hoch * m * s.dichte))) + 2 * RAND) for s in st]
        if S.packen(gr, BLATT)[1] <= BLATT and max(g[0] for g in gr) <= BLATT:
            lo = m
        else:
            hi = m
    m = lo
    gr = [(max(6, int(round(s.breit * m * s.dichte))) + 2 * RAND, max(6, int(round(s.hoch * m * s.dichte))) + 2 * RAND) for s in st]
    platz, _ = S.packen(gr, BLATT)
    print(f'Blatt: {m:.0f} Bildpunkte je Meter, belegt {sum(a * b for a, b in gr) / BLATT ** 2:.0%}', flush=True)
    for s, g, p in zip(st, gr, platz):
        w, h = (g[0] - 2 * RAND) * SS, (g[1] - 2 * RAND) * SS
        s.ort, s.pw, s.ph = p, w, h
        u, v = np.linspace(0, 1, w), np.linspace(0, 1, h)
        U, V = np.meshgrid(u, v)
        if isinstance(s.flaeche, np.ndarray):
            P = S.groesser(s.flaeche, h, w, True).astype(np.float64)
        else:
            P = s.flaeche(U, V)
        if s.sinn is None:
            n = S.normalen(P, s.zu, 1)
            mi = P.mean(axis=1, keepdims=True) if s.zu else P.reshape(-1, 3).mean(0)
            s.sinn = 1 if np.sum(n * (P - mi)) > 0 else -1
        N = S.normalen(P, s.zu, s.sinn)
        k = Blick(s, P, N, U, V)
        s.malen(k)
        if s.zu:
            k.h[:, -1] = k.h[:, 0]
        s.k = k
        # Kanten (Kissen) nicht über den Rand hinaus versetzen
        s.P1 = P + N * k.h[..., None]
        s.N1 = S.normalen(s.P1, s.zu, s.sinn).astype(np.float32)
        s.P1 = s.P1.astype(np.float32)
        # Speicher freigeben: gebraucht werden nur noch Bilder und feine Form
        for x in ('P', 'N', 'U', 'V', 'a', 'b', 'eigen'):
            delattr(k, x)
    # Netze
    for s in st:
        s.netz = {}
        for art, g in (('fein', s.fein), ('grob', s.grob)):
            if g is None:
                continue
            us, vs = np.asarray(g[0], float), np.asarray(g[1], float)
            du = np.median(np.diff(us)) * s.pw
            sig = s.glatt * min(du, np.median(np.diff(vs)) * s.ph)
            Q = weich(s.P1, sig, s.zu) if sig > 0.5 else s.P1
            NN = S.normalen(weich(s.P1, max(2.0, sig), s.zu), s.zu, s.sinn) if s.glatt else weich(s.N1, 1.6 * SS, s.zu)
            uu, vv = np.meshgrid(us, vs)
            s.netz[art] = [us, vs, S.tupfen(Q, uu, vv), norm(S.tupfen(NN, uu, vv))]
    # Mittelnaht der Hose: beide Seiten bekommen dieselbe Normale und dieselbe Lage
    hr, hl = (next(s for s in st if s.name == n) for n in ('HoseR', 'HoseL'))
    for art in ('fein', 'grob'):
        a, b = hr.netz[art], hl.netz[art]
        z = 1.045 - 0.833 * a[1]
        for j in np.nonzero(z > 0.80)[0]:
            for i in (len(a[0]) // 4, 3 * (len(a[0]) // 4)):
                p, n = (a[2][j, i] + b[2][j, i]) / 2, norm(a[3][j, i] + b[3][j, i])
                p[0] = 0
                a[2][j, i] = b[2][j, i] = p
                n[0] = 0
                a[3][j, i] = b[3][j, i] = norm(n)
    # Umgebungsverdeckung: Strahlen vom Netz gegen die feinen Netze (Arme zählen nur für sich, sie bewegen sich)
    def baum(filter_):
        vs, fs, off = [], [], 0
        for s in st:
            if not filter_(s):
                continue
            for P, *_ in netz_kopien(s, 'fein'):
                i = np.arange(P.shape[0] * P.shape[1]).reshape(P.shape[:2]) + off
                vs.append(P.reshape(-1, 3))
                fs.append(np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4))
                off += P.shape[0] * P.shape[1]
        return BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(fs).tolist())
    b1, b2 = baum(lambda s: s.schatten != 'arm'), baum(lambda s: s.schatten == 'arm' or s.name == 'Hemd')
    rng = np.random.default_rng(4)
    n = 40
    z = np.sqrt((np.arange(n) + 0.5) / n)
    w = np.arange(n) * 2.399963
    ku = np.stack([np.sqrt(1 - z * z) * np.cos(w), np.sqrt(1 - z * z) * np.sin(w), z], -1)
    weit = 0.16
    for s in st:
        gw, gh = max(6, s.pw // 9), max(5, s.ph // 9)
        uu, vv = np.meshgrid(np.linspace(0, 1, gw), np.linspace(0, 1, gh))
        Q, M = S.tupfen(weich(s.P1, 3, s.zu), uu, vv), norm(S.tupfen(weich(s.N1, 4, s.zu), uu, vv))
        b = b2 if s.schatten == 'arm' else b1
        h = np.where(np.abs(M[..., 2:3]) < 0.9, V3(0, 0, 1), V3(1, 0, 0))
        t1 = norm(np.cross(h, M))
        t2 = np.cross(M, t1)
        ao = np.zeros((gh, gw))
        for j in range(gh):
            for i in range(gw):
                o = Vector(Q[j, i] + M[j, i] * 0.004)
                d = ku @ np.stack([t1[j, i], t2[j, i], M[j, i]])
                x = 0
                for r in d:
                    q = b.ray_cast(o, r, weit)[3]
                    if q is not None:
                        x += 1 - (q / weit) ** 1.2
                ao[j, i] = 1 - x / n
        if s.zu:
            ao[:, 0] = ao[:, -1] = (ao[:, 0] + ao[:, -1]) / 2
        s.ao = np.clip(S.groesser(weich(ao, 0.7, s.zu)[..., None], s.ph, s.pw, s.zu)[..., 0], 0, 1)
    print(f'gerechnet nach {time.time() - t0:.0f} s', flush=True)
    return st


def netz_kopien(s, art):
    """Netz eines Stücks und seiner Kopien: (P, N, Gewicht-Funktion, gespiegelt)"""
    us, vs, P, N = s.netz[art]
    out = [(P, N, s.gewicht, False)]
    for k in s.kopien:
        if k is spiegel:
            out.append((spiegel(P), spiegel(N), s.gewicht, True))
        elif isinstance(k, tuple):
            f, g, m = k
            U, V = np.meshgrid(np.linspace(0, 1, 160), np.linspace(0, 1, 240))
            D = f(U, V)
            n = S.normalen(D, s.zu, 1)
            mi = D.mean(axis=1, keepdims=True)
            si = 1 if np.sum(n * (D - mi)) > 0 else -1
            uu, vv = np.meshgrid(us, vs)
            out.append((S.tupfen(D, uu, vv), norm(S.tupfen(weich(n * si, 3, s.zu), uu, vv)), g, si != s.sinn))
        else:
            o = k(np.zeros((1, 3)))
            out.append((k(P.reshape(-1, 3)).reshape(P.shape), norm((k((P + N).reshape(-1, 3)) - k(P.reshape(-1, 3))).reshape(P.shape)), s.gewicht, False))
            _ = o
    return out


def ausgeben(st):
    A = BLATT * SS
    farbe, nor, orm = np.zeros((A, A, 3), np.float32), np.zeros((A, A, 3), np.float32), np.ones((A, A, 3), np.float32)
    nor[:] = (0.5, 0.5, 1)
    for s in st:
        k = s.k
        # Vertiefungen und Kanten aus der feinen Form (zwei Größen: Naht und Falte)
        tief = 0
        for sig, st_ in ((2.2 * SS, 200), (7 * SS, 75)):
            d = np.sum((weich(s.P1, sig, s.zu) - s.P1) * s.N1, -1)
            tief = tief + np.clip(d * st_, -0.35, 0.65)
        us, vs, Pl, Nl = s.netz['fein']
        U, V = np.meshgrid(np.linspace(0, 1, s.pw), np.linspace(0, 1, s.ph))
        gu, gv = np.interp(U, us, np.linspace(0, 1, len(us))), np.interp(V, vs, np.linspace(0, 1, len(vs)))
        PL, NL_ = S.tupfen(Pl, gu, gv), norm(S.tupfen(Nl, gu, gv))
        pu, pv = S.ableitung(PL, False)
        T = norm(pu - NL_ * np.sum(pu * NL_, -1, keepdims=True))
        B = norm(pv - NL_ * np.sum(pv * NL_, -1, keepdims=True))
        n = np.stack([np.sum(s.N1 * T, -1), -np.sum(s.N1 * B, -1), np.maximum(np.sum(s.N1 * NL_, -1), 0.15)], -1)
        # höchstens 60 Grad Neigung, sonst flimmert es
        q = np.maximum(1, np.hypot(n[..., 0], n[..., 1]) / (1.7 * n[..., 2]))
        n[..., :2] /= q[..., None]
        n = norm(n)
        ao = 0.2 + 0.8 * np.clip(s.ao, 0, 1) ** 1.25 * np.clip(1 - np.maximum(tief, 0), 0.25, 1)
        # gemaltes Licht: von oben heller, Kanten abgegriffen, damit die Form auch ohne Normalmap zu sehen ist
        licht = 1 + 0.30 * (s.N1[..., 2] - NL_[..., 2]) + 0.35 * np.clip(-tief, 0, 0.5)
        glas_ = s.name == 'Glas'
        c = k.farbe * (misch(0.42, 1.0, ao) * (1 if glas_ else 1) * np.clip(licht, 0.6, 1.4))[..., None]
        o = np.stack([ao, np.clip(k.rau, 0.05, 1), np.clip(k.met, 0, 1)], -1)
        x, y = s.ort[0] * SS, s.ort[1] * SS
        r = RAND * SS
        for ziel, bild in ((farbe, c), (nor, n * 0.5 + 0.5), (orm, o)):
            b = np.pad(bild, ((r, r), (0, 0), (0, 0)), 'edge')
            b = np.pad(b, ((0, 0), (r, r), (0, 0)), 'wrap' if s.zu else 'edge')
            ziel[y:y + b.shape[0], x:x + b.shape[1]] = b
    halb = lambda a: a.reshape(BLATT, SS, BLATT, SS, 3).mean((1, 3))
    farbe, orm = halb(farbe), halb(orm)
    nor = norm(halb(nor) * 2 - 1) * 0.5 + 0.5
    pf = [os.path.join(HIER, 'preview', f'soldat_{n}.webp') for n in ('farbe', 'relief', 'orm')]
    S.webp(S.srgb(farbe), pf[0], 82)
    S.webp(nor, pf[1], 84)
    S.webp(orm, pf[2], 74)
    print('Bilder:', ', '.join(f'{os.path.basename(p)} {os.path.getsize(p) // 1024} KB' for p in pf))
    netze, zahl = [], {}
    stoffe = ['Uniform', 'Helmet', 'Ausruestung']
    for art in ('fein', 'grob'):
        for mi, stoff in enumerate(stoffe):
            VV, NN, TT, JJ, WW, II, off = [], [], [], [], [], [], 0
            for s in st:
                if s.stoff != stoff or art not in s.netz:
                    continue
                us, vs = s.netz[art][:2]
                uu, vv = np.meshgrid(us, vs)
                x0, y0 = s.ort[0] + RAND, s.ort[1] + RAND
                w, h = s.pw / SS, s.ph / SS
                uv = np.stack([(x0 + 0.5 / SS + uu * (w - 1 / SS)) / BLATT, (y0 + 0.5 / SS + vv * (h - 1 / SS)) / BLATT], -1)
                for P, N, g, gesp in netz_kopien(s, art):
                    i = np.arange(P.shape[0] * P.shape[1]).reshape(P.shape[:2])
                    a, b, c, d = i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]
                    p = P.reshape(-1, 3)
                    # Viereck an der kürzeren Diagonale teilen
                    kurz = np.linalg.norm(p[a] - p[c], axis=-1) <= np.linalg.norm(p[b] - p[d], axis=-1)
                    t1 = np.where(kurz[..., None], np.stack([a, b, c], -1), np.stack([a, b, d], -1))
                    t2 = np.where(kurz[..., None], np.stack([a, c, d], -1), np.stack([b, c, d], -1))
                    t = np.concatenate([t1.reshape(-1, 3), t2.reshape(-1, 3)])
                    if (s.sinn < 0) != gesp:
                        t = t[:, ::-1]
                    # entartete Dreiecke (Pole) und die Innenwand der Hose weglassen
                    fl = np.linalg.norm(np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), axis=1) > 2e-8
                    if s.maske == 'mitte':
                        u_ = uu.reshape(-1)[t].mean(1)
                        z_ = p[t][:, :, 2].min(1)
                        fl &= ~((np.abs(p[t][:, :, 0]).max(1) < 0.0035) & (z_ > 0.80) & ((u_ < 0.25) | (u_ > 0.75)))
                    t = t[fl]
                    W = g(P).reshape(-1, len(KNOCHEN))
                    o = np.argsort(-W, axis=1)[:, :4]
                    wq = np.take_along_axis(W, o, 1)
                    wq = np.round(wq / wq.sum(1, keepdims=True) * 255).astype(int)
                    wq[:, 0] += 255 - wq.sum(1)
                    # nur benutzte Ecken
                    be, t = np.unique(t, return_inverse=True)
                    t = t.reshape(-1, 3)
                    VV.append(p[be]); NN.append(N.reshape(-1, 3)[be]); TT.append(uv.reshape(-1, 2)[be]); JJ.append(np.where(wq > 0, o, 0)[be]); WW.append(wq[be]); II.append(t + off)
                    off += len(be)
            V, I = np.concatenate(VV), np.concatenate(II)
            zahl[f'{stoff}_{art}'] = (len(I), len(V))
            netze.append((f'{stoff}_{art}', mi, V, np.concatenate(NN), np.concatenate(TT), np.concatenate(JJ), np.concatenate(WW), I))
    tex = {'normalTexture': {'index': 1}, 'occlusionTexture': {'index': 2}}
    farb = {'Uniform': [0.33, 0.29, 0.205, 1], 'Helmet': [0.36, 0.33, 0.25, 1], 'Ausruestung': [1, 1, 1, 1]}
    mats = [{'name': n, **tex, 'pbrMetallicRoughness': {'baseColorFactor': farb[n], 'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 2}, 'metallicFactor': 1, 'roughnessFactor': 1}} for n in stoffe]
    gr = S.glb(ZIEL, KNOTEN, netze, mats, pf, {'FaustL': {'a': AL, 'n': NL}, 'FaustR': {'a': AR, 'n': NR}})
    for a in ('fein', 'grob'):
        print(a, 'Dreiecke', sum(v[0] for k, v in zahl.items() if k.endswith(a)), 'Ecken', sum(v[1] for k, v in zahl.items() if k.endswith(a)), {k: v for k, v in zahl.items() if k.endswith(a)})
    print(f'soldier.glb {gr / 1024:.0f} KB', flush=True)


# ---------- Vorschau ----------
ANSICHT = {'vorn': (20, 3.0, 0.95, 0.95, 60), 'seite': (95, 3.0, 0.95, 0.95, 60), 'hinten': (200, 3.0, 1.0, 0.95, 60), 'links': (-50, 3.0, 1.0, 0.95, 60), 'kopf': (25, 0.9, 1.62, 1.60, 60), 'kopfs': (80, 0.9, 1.62, 1.6, 60),
           'brust': (35, 1.3, 1.35, 1.22, 60), 'bein': (25, 1.5, 0.6, 0.48, 60), 'hand': (-35, 0.9, 1.4, 1.30, 60), 'stiefel': (35, 0.9, 0.4, 0.14, 60), 'handr': (60, 0.8, 1.35, 1.28, 60)}


def bild(namen, art='fein', groesse=(520, 760), proben=16):
    import bpy
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=ZIEL)
    for o in bpy.data.objects:
        if o.type == 'MESH' and not o.name.endswith(art):
            o.hide_render = True
    for m in bpy.data.materials:
        if m.name in ('Uniform', 'Helmet') and m.node_tree:
            pass
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = proben
    sc.cycles.use_denoising = True
    sc.render.threads_mode, sc.render.threads = 'FIXED', 4
    sc.render.resolution_x, sc.render.resolution_y = groesse
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('W')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.42, 0.50, 0.62, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.75
    ld = bpy.data.lights.new('Sonne', 'SUN')
    ld.energy, ld.angle = 4.0, 0.02
    lo = bpy.data.objects.new('Sonne', ld)
    sc.collection.objects.link(lo)
    cd = bpy.data.cameras.new('K')
    ca = bpy.data.objects.new('K', cd)
    sc.collection.objects.link(ca)
    sc.camera = ca
    from mathutils import Vector
    lo.rotation_euler = (Vector((0, 0, 0)) - Vector((0.7, 0.9, 1.3))).to_track_quat('-Z', 'Y').to_euler()
    aus = os.path.join(HIER, 'preview')
    os.makedirs(aus, exist_ok=True)
    for n in namen:
        w_, d, h, z, f = ANSICHT[n]
        a = math.radians(w_)
        cd.lens = f
        ca.location = (math.sin(a) * d * 1.35, math.cos(a) * d * 1.35, h)
        ca.rotation_euler = (Vector((0, 0.06 if n not in ('hand', 'handr') else 0.35, z)) - ca.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(aus, f'soldat_{n}.jpg')
        sc.render.image_settings.file_format = 'JPEG'
        bpy.ops.render.render(write_still=True)


def main():
    import bpy
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    arg = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if 'nur-falten' in arg:
        falten(True)
        return
    if 'nur-bild' not in arg:
        ausgeben(rechnen())
    for a in arg:
        if a.startswith('bild='):
            bild(a[5:].split(','), 'grob' if 'grob' in arg else 'fein')


if __name__ == '__main__':
    main()
