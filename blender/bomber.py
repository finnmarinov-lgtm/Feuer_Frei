"""Atombomber für die Abschussserie Atombombe: B-52H Stratofortress (seit 27.12.2026, Finns Wunsch: „nicht nur vom Aussehen
von außen realistischer, sondern auch den Aufbau, am besten wie eine B-52“). Hier steht die Form, gemalt wird in
bomber_textur.py.

Gebaut wird in echten Metern (48,5 m lang, 56,4 m Spannweite), am Ende schrumpft alles mit MASS auf 36 m Spannweite, damit
Kamera, Trefferkästen und Größe am Himmel im Spiel passen. Vorne = +Y, oben = +Z. s = Meter hinter der Nase, y = BUG - s;
der Ursprung liegt etwa im Schwerpunkt.

Aufbau: schmaler, fast eckiger Rumpf mit den zwei Sichtkuppeln unter der Nase, Cockpit mit echten Scheiben, dahinter Sitze,
Instrumente und zwei Piloten, Bombenschacht mit Klappen, Spanten und Aufhängung, Schulterdecker mit 35 Grad Pfeilung und
hochgebogenen Spitzen, acht Triebwerke in vier Doppelgondeln an schrägen Pylonen, Zusatztanks, hohes Leitwerk.

Zwei Fassungen in einer Datei, beide mit derselben Haut: HautFein (nur Hoch und Ultra, aus der Nähe) und HautGrob mit
gemalten Scheiben. Weitere Namen, die das Spiel sucht: Scheiben (Glas), DoorL, DoorR (Gelenke der Schachtklappen, daran
DoorPanelL, DoorPanelR), Haken (dort hängt die Bombe), Drop (Abwurfstelle), Eng0 bis Eng7 (Auslässe), LichtR, LichtL,
LichtO, LichtU, LichtH (Positionslichter).
"""
import math
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt
from lib import empty, parent_all, pbr_mat
from hercules import Netz, kurve, oval

SPANN = 28.2                               # halbe Spannweite
MASS = 18.0 / SPANN
BUG = 23.0                                 # y der Nasenspitze


def tab(zeilen):
    """Tabelle (s, Wert ...) nach y umrechnen"""
    return np.array([(BUG - z[0], *z[1:]) for z in zeilen], float)


# ---------- Rumpf ----------
# (s, Oberkante, Unterkante, halbe Breite, Form des Querschnitts: 2 = Ellipse, größer = eckiger)
RUMPF = tab([
    (0.0, -0.55, -0.55, 0.0, 2.0), (0.07, -0.23, -0.87, 0.34, 2.0), (0.28, 0.05, -1.14, 0.62, 2.05), (0.7, 0.34, -1.4, 0.88, 2.1), (1.3, 0.62, -1.61, 1.08, 2.2),
    (2.1, 0.92, -1.76, 1.25, 2.35), (2.85, 1.15, -1.83, 1.35, 2.5), (3.85, 1.79, -1.87, 1.42, 2.75), (4.3, 1.87, -1.87, 1.445, 2.85), (5.2, 1.9, -1.87, 1.47, 3.0),
    (7.5, 1.9, -1.87, 1.5, 3.3), (9.0, 1.9, -1.87, 1.5, 3.4), (32.0, 1.9, -1.87, 1.5, 3.4), (36.0, 1.89, -1.66, 1.46, 3.2), (40.0, 1.84, -1.1, 1.3, 2.95),
    (43.5, 1.74, -0.45, 1.06, 2.7), (46.0, 1.62, 0.02, 0.84, 2.5), (47.4, 1.5, 0.25, 0.68, 2.3), (48.1, 1.36, 0.42, 0.5, 2.15), (48.4, 1.17, 0.6, 0.3, 2.05), (48.5, 0.9, 0.9, 0.0, 2.0),
])


def quer(ys, n=260, out=0.0):
    """rechte Hälfte des Rumpfs von oben nach unten: x, z und Weg entlang der Haut, je y eine Zeile"""
    o, u, b, p = kurve(RUMPF, ys).T[:, :, None]
    a = np.linspace(math.pi / 2, -math.pi / 2, n)[None]
    c, s = np.cos(a), np.sin(a)
    x = np.abs(c) ** (2 / p) * np.maximum(b + out, 0)
    z = (o + u) / 2 + np.sign(s) * np.abs(s) ** (2 / p) * np.maximum((o - u) / 2 + out, 0)
    w = np.concatenate([np.zeros((len(x), 1)), np.cumsum(np.hypot(np.diff(x, axis=1), np.diff(z, axis=1)), 1)], 1)
    return x, z, w


def halb(ys):
    """halber Umfang"""
    return quer(ys)[2][:, -1]


def haut_punkt(y, w, out=0.0):
    """Punkte auf der Haut: y und Weg w ab der Mitte oben (Felder gleicher Form)"""
    y, w = np.broadcast_arrays(np.asarray(y, float), np.asarray(w, float))
    x, z, s = quer(y.ravel(), out=out)
    P = np.empty((y.size, 3))
    for i, q in enumerate(w.ravel()):
        # nach innen versetzt: gleicher Anteil am Umfang
        P[i] = np.interp(q, s[i], x[i]), y.ravel()[i], np.interp(q, s[i], z[i])
    return P.reshape(*y.shape, 3)


def weg_bei(y, x=None, z=None):
    """Weg w zu einem x (obere Hälfte) oder z (Seite)"""
    X, Z, S = (q[0] for q in quer([y]))
    if x is not None:
        k = len(X) // 2
        return float(np.interp(x, X[:k], S[:k]))
    return float(np.interp(-z, -Z, S))


# ---------- Cockpitscheiben ----------
# rechte Seite, Ecken als (s, 'x' oder 'z', Wert): Mitte, Pilot, schräge Ecke, zwei an der Seite, zwei im Dach
FENSTER = [
    [(2.86, 'x', 0.0), (2.86, 'x', 0.38), (3.72, 'x', 0.33), (3.72, 'x', 0.0)],
    [(2.9, 'x', 0.5), (3.13, 'x', 1.02), (3.86, 'x', 0.96), (3.74, 'x', 0.45)],
    [(3.22, 'x', 1.12), (4.02, 'z', 0.72), (4.02, 'z', 1.37), (3.94, 'x', 1.06)],
    [(4.14, 'z', 0.7), (4.92, 'z', 0.72), (4.92, 'z', 1.37), (4.14, 'z', 1.38)],
    [(5.04, 'z', 0.76), (5.6, 'z', 0.88), (5.6, 'z', 1.27), (5.04, 'z', 1.36)],
    [(4.08, 'x', 0.5), (4.08, 'x', 0.96), (4.66, 'x', 1.0), (4.66, 'x', 0.5)],
    [(4.8, 'x', 0.52), (4.8, 'x', 1.0), (5.28, 'x', 0.98), (5.28, 'x', 0.56)],
]
KANZEL_S = (2.6, 6.0)                      # fein gemaltes Feld um die Scheiben
ANTEIL = [0, 0.065, 0.125, 0.18, 0.225, 0.265, 0.31, 0.375, 0.45, 0.53, 0.61, 0.68, 0.73, None, 0.845, 0.92, 1.0]   # Spalten (None: Schachtkante)
KANZEL_K = 8                               # bis zu dieser Spalte (Anteil 0,45) reicht das Feld


def _ecken2():
    """Ecken der Scheiben in der Ebene (y, w)"""
    return [np.array([(BUG - s, weg_bei(BUG - s, **{a: v})) for s, a, v in F]) for F in FENSTER]


ECKEN = _ecken2()


def rund(P, r=0.06, k=3, mitte=False):
    """Vieleck mit gerundeten Ecken; mitte: Ecken auf w = 0 bleiben spitz (dort geht die Scheibe drüben weiter)"""
    out = []
    n = len(P)
    for i in range(n):
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        if mitte and b[1] < 1e-6:
            out.append(b)
            continue
        u, v = (a - b) / np.linalg.norm(a - b), (c - b) / np.linalg.norm(c - b)
        for t in np.linspace(0, 1, k):
            out.append(b + (1 - t) ** 2 * r * u + t ** 2 * r * v)
    return np.array(out)


def _ebenen():
    """je Scheibe eine Ebene (Punkt, Normale) und ihre Ecken darin"""
    out = []
    for i, E in enumerate(ECKEN):
        P = haut_punkt(E[:, 0], E[:, 1])
        Q = np.concatenate([P, P * (-1, 1, 1)]) if i == 0 else P
        m = Q.mean(0)
        n = np.linalg.svd(Q - m)[2][2]
        n = n * np.sign((n * (m - (0, m[1] - 0.6, 0.2))).sum())
        out.append((m, n, P - ((P - m) @ n)[:, None] * n))
    return out


EBENEN = _ebenen()


def in_vieleck(q, P):
    """Abstand zum Rand eines Vielecks in der Ebene, innen negativ"""
    d, drin = np.full(len(q), 1e9), np.zeros(len(q), bool)
    for a, b in zip(P, np.roll(P, -1, 0)):
        e, f = b - a, q - a
        t = np.clip((f @ e) / max(e @ e, 1e-12), 0, 1)
        d = np.minimum(d, np.linalg.norm(f - t[:, None] * e, axis=1))
        c = (a[1] > q[:, 1]) != (b[1] > q[:, 1])
        with np.errstate(divide='ignore', invalid='ignore'):
            drin ^= c & (q[:, 0] < (b[0] - a[0]) * (q[:, 1] - a[1]) / (b[1] - a[1]) + a[0])
    return np.where(drin, -d, d)


def eben(P):
    """Haut um die Scheiben herum in deren Ebenen ziehen: echte Scheiben sind flach, der Bug bekommt dadurch Facetten"""
    P = P.copy()
    q = P.reshape(-1, 3)
    summe, weg = np.zeros(len(q)), np.zeros((len(q), 3))
    for m, n, E in EBENEN:
        u = E[1] - E[0]
        u = u / np.linalg.norm(u)
        v = np.cross(n, u)
        h = (q - m) @ n
        d = in_vieleck(np.stack([(q - m) @ u, (q - m) @ v], -1), np.stack([(E - m) @ u, (E - m) @ v], -1))
        g = np.clip((0.12 - d) / 0.1, 0, 1) * (np.abs(h) < 0.25)
        summe += g
        weg -= (g * h)[:, None] * n
    q += weg / np.maximum(summe, 1)[:, None]
    return P


# ---------- Tragflächen ----------
def vk(x):
    """Vorderkante des Flügels, 35 Grad an der Viertellinie"""
    return 9.0 - (np.abs(x) - 1.5) * 0.7536


def hk(x):
    return -0.12 - (np.abs(x) - 1.5) * 0.5524


def fl_mitte(x, y):
    """Mittelfläche: im Flug nach oben gebogen, innen 5 Grad angestellt, außen 1"""
    ax = np.abs(x)
    zq = np.interp(ax, (0, 3, 7, 10.6, 14.5, 18.3, 21, 23.5, 26, 28.2), (1.12, 1.13, 1.2, 1.33, 1.57, 1.92, 2.25, 2.62, 3.05, 3.48))
    return zq + (y - (vk(ax) * 0.75 + hk(ax) * 0.25)) * np.tan(np.radians(np.interp(ax, (0, 28.2), (5.0, 1.0))))


def fl_dicke(x):
    return np.interp(np.abs(x), (0, 1.5, 10.6, 18.3, 28.2), (1.5, 1.42, 1.0, 0.7, 0.36))


# Anteil der Tiefe, Anteil der Dicke
OBEN = np.array([(0, 0), (0.002, 0.05), (0.008, 0.105), (0.025, 0.19), (0.06, 0.29), (0.12, 0.39), (0.21, 0.475), (0.32, 0.52), (0.45, 0.515), (0.6, 0.42), (0.74, 0.285), (0.88, 0.13), (1.0, 0.01)])
UNTEN = np.array([(0, 0), (0.002, 0.045), (0.008, 0.09), (0.03, 0.17), (0.09, 0.27), (0.2, 0.37), (0.34, 0.42), (0.5, 0.39), (0.66, 0.27), (0.82, 0.13), (1.0, 0.01)])
_dicht = np.concatenate([[0, 0.001, 0.002, 0.004, 0.008], np.linspace(0.014, 1, 90)])


def flaeche(n, stationen, felder, stellen, spiegel=True, hoch=False, ueber=()):
    """Tragfläche: Stationen (Weg außen, Vorderkante, Hinterkante, Dicke, Mitte als Zahl oder Funktion von y), felder
    (oben, unten), stellen: Teilung in der Tiefe, ueber: weitere Stationen nur für die Oberseite. In der Haut: u = Weg
    außen, v = Weg ab der Vorderkante."""
    for prof, feld, sg in ((OBEN, felder[0], 1), (UNTEN if not hoch else OBEN, felder[1], -1)):
        P, UV = [], []
        for w, le, te, dicke, mitte in ([*ueber, *stationen] if sg > 0 else stationen):
            f = mitte if callable(mitte) else (lambda y, m=mitte: np.full_like(y, m))
            punkt = lambda c: (le + (te - le) * c, f(le + (te - le) * c) + sg * dicke * np.interp(c, prof[:, 0], prof[:, 1]))
            y, z = punkt(_dicht)
            bogen = np.concatenate([[0], np.cumsum(np.hypot(np.diff(y), np.diff(z)))])
            y, z = punkt(np.asarray(stellen, float))
            o = np.full_like(y, w)
            P.append(np.stack([z, y, o] if hoch else [o, y, z], -1))
            UV.append(np.stack([o, np.interp(stellen, _dicht, bogen)], -1))
        n.gitter(P, UV, feld, nach=(sg, 0, 0) if hoch else (0, 0, sg), spiegel=spiegel and not hoch)
    # Außenkante schließen
    w, le, te, dicke, mitte = stationen[-1]
    f = mitte if callable(mitte) else (lambda y, m=mitte: np.full_like(y, m))
    c = np.asarray(stellen, float)
    y = le + (te - le) * c
    R = [f(y) + g * dicke * np.interp(c, p[:, 0], p[:, 1]) for g, p in ((1, OBEN), (-1, UNTEN if not hoch else OBEN))]
    P = [np.stack([z, y, np.full_like(y, w)] if hoch else [np.full_like(y, w), y, z], -1) for z in R]
    n.gitter(P, [[(0.02 * i, 0.05 * j) for i in range(len(c))] for j in (0, 1)], 'kante', nach=(0, 0, 1) if hoch else (1, 0, 0), spiegel=spiegel and not hoch)


FEIN_C = (0, 0.002, 0.009, 0.026, 0.06, 0.12, 0.21, 0.33, 0.46, 0.6, 0.74, 0.87, 1.0)
GROB_C = (0, 0.012, 0.08, 0.3, 0.62, 1.0)


def fluegel(n, fein):
    xs = (1.2, 1.7, 3.6, 6.0, 8.4, 10.6, 13.0, 15.7, 18.3, 20.7, 23.0, 25.2, 26.9) if fein else (1.2, 6.0, 10.6, 14.5, 18.3, 21.5, 24.5)
    station = lambda x: (x, float(vk(x)), float(hk(x)), float(fl_dicke(x)), lambda y: fl_mitte(x, y))
    st = [station(x) for x in xs]
    # runde Spitze
    for x, a, b, d in ((27.7, 0.0, 0.0, 0.37), (28.0, 0.16, 0.1, 0.3), (28.14, 0.42, 0.3, 0.2), (28.2, 0.9, 0.7, 0.07)) if fein else ((27.8, 0.0, 0.0, 0.36), (28.2, 0.7, 0.5, 0.1)):
        st.append((x, float(vk(x)) - a, float(hk(x)) + b, d, lambda y, x=x: fl_mitte(x, y)))
    flaeche(n, st, ('fluegelO', 'fluegelU'), FEIN_C if fein else GROB_C, ueber=[station(0.0)])


FLOSSE = np.array([   # von oben nach unten: (Höhe, Vorderkante, Hinterkante, Dicke)
    (8.72, -21.9, -24.0, 0.06), (8.68, -21.55, -24.14, 0.16), (8.55, -21.2, -24.18, 0.26), (8.3, -20.86, -24.18, 0.32), (6.5, -19.3, -23.96, 0.48), (4.6, -17.66, -23.73, 0.64),
    (3.2, -16.4, -23.56, 0.76), (2.6, -15.75, -23.5, 0.8), (2.25, -15.1, -23.45, 0.78), (2.0, -14.2, -23.42, 0.6), (1.85, -13.3, -23.4, 0.4), (1.4, -13.0, -23.36, 0.4),
])


def leitwerk(n, fein):
    F = FLOSSE[::-1] if fein else FLOSSE[[11, 9, 6, 3, 0]]
    flaeche(n, [(z, le, te, d, 0.0) for z, le, te, d in F], ('flosseR', 'flosseL'), FEIN_C if fein else GROB_C, hoch=True)
    st = [(0.6, -17.0, -23.15, 0.58), (2.6, -18.74, -23.56, 0.5), (5.2, -20.95, -24.08, 0.37), (7.2, -22.65, -24.48, 0.25)] + (
        [(7.65, -23.1, -24.55, 0.2), (7.85, -23.45, -24.5, 0.12), (7.92, -23.8, -24.4, 0.05)] if fein else [(7.92, -23.4, -24.5, 0.12)])
    flaeche(n, [(x, a, b, d, 0.62 + 0.012 * x) for x, a, b, d in st], ('hoeheO', 'hoeheU'), FEIN_C[::2] if fein else GROB_C)


# ---------- Triebwerke ----------
PYLONE = (10.6, 18.3)
DOPPEL = 0.87                              # halber Abstand der beiden Triebwerke einer Gondel
HAUBE = ((0.0, 0.7), (0.03, 0.752), (0.1, 0.792), (0.32, 0.828), (0.95, 0.84), (1.7, 0.808), (2.24, 0.756))
KERN = ((2.2, 0.655), (2.9, 0.64), (3.9, 0.565), (4.9, 0.45), (5.5, 0.375))
FANTIEFE, FANR = 0.72, 0.665


def gondel_ort(x0):
    """Lippe vorn (y) und Achse (z) einer Doppelgondel"""
    return float(vk(x0)) + 4.35, float(fl_mitte(x0, vk(x0))) - 1.78


def rohr(n, zeilen, segs, feld, x0, y0, z0, u0=0.0, innen=False, neig=0.0):
    """Drehkörper um eine Achse in Flugrichtung aus (Weg nach hinten, Radius); v = Umfang ab oben"""
    d, r = np.array(zeilen, float).T
    w = np.linspace(0, 2 * math.pi, segs + 1)
    P = np.stack([x0 + r[:, None] * np.sin(w), np.broadcast_to(y0 - d[:, None], (len(d), segs + 1)), z0 - neig * d[:, None] + r[:, None] * np.cos(w)], -1)
    L = np.concatenate([[0], np.cumsum(np.hypot(np.diff(d), np.diff(r)))]) + u0
    UV = np.stack([np.broadcast_to(L[:, None], P.shape[:2]), r[:, None] * (w - math.pi)], -1)
    n.gitter(P, UV, feld, innen=innen, spiegel=True)


def scheibe(n, r, x0, y, z0, feld, segs, nach, loch=0.0):
    w = np.linspace(0, 2 * math.pi, segs + 1)
    R = np.array((loch, r))[:, None]
    P = np.stack([x0 + R * np.sin(w), np.full((2, segs + 1), y), z0 + R * np.cos(w)], -1)
    n.gitter(P, np.stack([R * np.sin(w), R * np.cos(w)], -1), feld, nach=(0, nach, 0), spiegel=True)


def gondel(n, x0, fein):
    y0, z0 = gondel_ort(x0)
    seg, sk = (20, 16) if fein else (10, 8)
    nein = n.zweit
    for k, e in enumerate((-DOPPEL, DOPPEL)):
        x = x0 + e
        n.zweit = nein or k > 0
        H = HAUBE if fein else [HAUBE[i] for i in (0, 2, 4, 6)]
        rohr(n, H, seg, 'haube', x, y0, z0)
        # Einlauf
        rohr(n, ((0.0, 0.7), (0.04, 0.665), (0.25, 0.648), (FANTIEFE, FANR)) if fein else ((0.0, 0.7), (0.06, 0.66), (0.55, 0.65)), seg, 'einlauf', x, y0, z0, innen=True)
        scheibe(n, FANR, x, y0 - FANTIEFE - 0.09 if fein else y0 - 0.55, z0, 'fan', seg, 1)
        if fein:
            schaufeln(n, x, y0 - FANTIEFE, z0)
            rohr(n, ((FANTIEFE - 0.34, 0.0), (FANTIEFE - 0.31, 0.06), (FANTIEFE - 0.2, 0.13), (FANTIEFE + 0.02, 0.2)), 10, 'nabe', x, y0, z0)
        # Spalt des Fanstroms, dahinter die schmalere Verkleidung bis zum Auslass
        scheibe(n, HAUBE[-1][1], x, y0 - HAUBE[-1][0], z0, 'spalt', seg, -1, loch=0.6)
        rohr(n, KERN if fein else [KERN[i] for i in (0, 2, 4)], sk, 'kern', x, y0, z0)
        ende = KERN[-1][0]
        if not fein:
            scheibe(n, 0.375, x, y0 - ende, z0, 'heiss2', sk, -1)
        else:
            rohr(n, ((ende - 0.42, 0.335), (ende, 0.352)), sk, 'heiss', x, y0, z0, innen=True)
            scheibe(n, 0.375, x, y0 - ende, z0, 'heiss2', sk, -1, loch=0.352)
            scheibe(n, 0.335, x, y0 - ende + 0.42, z0, 'heiss2', sk, -1)
            rohr(n, ((ende - 0.42, 0.17), (ende - 0.1, 0.13), (ende + 0.12, 0.0)), 10, 'heiss', x, y0, z0)
    n.zweit = nein
    # Verkleidung zwischen den beiden Triebwerken, darüber der nach vorn geneigte Pylon
    T = np.array([(y0 - d, z0 + z, a, b, 2.6) for d, z, a, b in ((0.62, 0.1, 0.0, 0.0), (0.72, 0.1, 0.1, 0.24), (1.1, 0.1, 0.24, 0.46), (1.9, 0.12, 0.36, 0.6), (3.2, 0.14, 0.42, 0.62), (4.4, 0.16, 0.3, 0.46),
                                                                (5.2, 0.2, 0.12, 0.24), (5.6, 0.22, 0.0, 0.0))])
    ys = [y0 - d for d in ((0.62, 0.66, 0.74, 1.0, 1.5, 2.2, 3.2, 4.0, 4.7, 5.2, 5.6) if fein else (0.62, 0.8, 1.6, 3.2, 4.8, 5.6))]
    n.rohr(T, ys, 10 if fein else 6, 'strebe', x0=x0, spiegel=True, u=ys)
    le = float(vk(x0))
    zl = float(fl_mitte(x0, le))
    stufen = ((z0 + 0.42, le + 3.35, le - 1.15), (z0 + 0.95, le + 2.35, le - 1.9), (zl - 0.42, le + 1.1, le - 2.7), (zl - 0.05, le + 0.12, le - 3.6), (zl + 0.0, le - 0.25, le - 3.7))
    if not fein:
        stufen = (stufen[0], stufen[2], stufen[4])
    form = ((0, 0), (0.025, 0.36), (0.1, 0.75), (0.3, 1.0), (0.65, 0.75), (1, 0)) if fein else ((0, 0), (0.08, 0.75), (0.35, 1.0), (1, 0))
    for sg in (1, -1):
        P = [[(x0 + sg * 0.19 * q, a + (b - a) * c, z) for c, q in form] for z, a, b in stufen]
        n.gitter(P, [[(p[1] - le, p[2] - zl) for p in r] for r in P], 'pylon', nach=(sg, 0, 0), spiegel=True)


def schaufeln(n, x0, y, z0, zahl=19):
    """Fan: verdrehte Schaufeln vor der dunklen Scheibe"""
    R = (0.17, 0.42, FANR - 0.012)
    P, UV, F = [], [], []
    for k in range(zahl):
        a = 2 * math.pi * k / zahl
        b = len(P)
        for r, da, dy in zip(R, (0.12, 0.125, 0.12), (0.075, 0.055, 0.035)):
            for sg in (-1, 1):
                q = a + sg * da
                P.append((x0 + r * math.sin(q), y - 0.02 - sg * dy, z0 + r * math.cos(q)))
                UV.append((r, 0.06 * sg))
        F += [(b, b + 1, b + 3, b + 2), (b + 2, b + 3, b + 5, b + 4)]
    n.vielecke(P, UV, F, 'schaufel', nach=(0, 1, 0), spiegel=True)


TANK_X, STUETZ_X = 23.4, 21.3


def aussenlasten(n, fein):
    """fester Zusatztank am kurzen Pylon, Verkleidung des Stützrads"""
    le = float(vk(TANK_X))
    zl = float(fl_mitte(TANK_X, le))
    z = zl - 0.98
    T = ((0.0, 0.0), (0.06, 0.1), (0.25, 0.21), (0.65, 0.345), (1.3, 0.45), (2.1, 0.485), (3.4, 0.485), (4.4, 0.41), (5.2, 0.25), (5.7, 0.09), (5.85, 0.0))
    rohr(n, T if fein else [T[i] for i in (0, 2, 4, 6, 8, 10)], 18 if fein else 8, 'tank', TANK_X, le + 2.1, z)
    for sg in (1, -1):
        P = [[(TANK_X + sg * 0.09 * q, a + (b - a) * c, h) for c, q in ((0, 0), (0.1, 0.8), (0.4, 1), (1, 0))] for h, a, b in ((z + 0.38, le + 0.5, le - 2.3), (zl, le - 0.35, le - 2.9))]
        n.gitter(P, [[(p[1] - le, p[2] - zl) for p in r] for r in P], 'pylon', nach=(sg, 0, 0), spiegel=True)
    # flache Wanne unter dem Flügel mit geschlossener Klappe
    y = float(vk(STUETZ_X)) - 1.5
    zu = float(fl_mitte(STUETZ_X, y)) - float(fl_dicke(STUETZ_X)) * 0.36
    n.kugel((STUETZ_X, y, zu), (0.36, 1.35, 0.24), 'wanne', 12 if fein else 6, 7 if fein else 4, unten=True, spiegel=True)


# ---------- Rumpf ----------
SCHACHT = 1.2                              # halbe Breite des Bombenschachts
SCHACHT_S = (15.4, 24.0)
DECKE = 0.8
TEILUNG = SCHACHT_S[1]                     # hier stoßen die zwei Bildfelder des Rumpfs aneinander
BOMBE_Z = -0.62


def bauch_z(x):
    """Unterseite im geraden Teil des Rumpfs"""
    X, Z, _ = (q[0] for q in quer([5.0]))
    k = len(X) // 2
    return np.interp(np.abs(x), X[k:][::-1], Z[k:][::-1])


def anteile(grob=False):
    kante = float(np.interp(-SCHACHT, -quer([5.0])[0][0][130:], quer([5.0])[2][0][130:]) / halb([5.0])[0])
    A = [kante if a is None else a for a in ANTEIL]
    return np.array([A[i] for i in (0, 2, 4, 6, 8, 11, 13, 16)] if grob else A)


ZEILEN = [0, 0.012, 0.05, 0.13, 0.26, 0.46, 0.75, 1.15, 1.65, 2.15, 2.6, 2.95, 3.3, 3.65, 3.95, 4.3, 4.8, 5.4, 6.0, 7.2, 9.0, 11.5, 13.6, SCHACHT_S[0], 18.0, 21.0, SCHACHT_S[1], 26.5, 29.5, 32, 34, 36, 38, 40, 42, 43.8,
          45.3, 46.5, 47.4, 47.95, 48.25, 48.42, 48.5]
ZEILEN_GROB = [0, 0.05, 0.26, 0.75, 1.65, 2.6, 2.95, 3.65, 4.3, 6.0, 9.0, SCHACHT_S[0], SCHACHT_S[1], 32, 36, 40, 43.8, 46.5, 48.0, 48.42, 48.5]


def rumpf(n, fein):
    s = np.array(ZEILEN if fein else ZEILEN_GROB)
    t = anteile(not fein)
    y = BUG - s
    W = t[None] * halb(y)[:, None]
    P = haut_punkt(y[:, None], W)
    kz = (s >= KANZEL_S[0] - 1e-6) & (s <= KANZEL_S[1] + 1e-6)
    P[kz] = eben(P[kz])
    UV = np.stack([np.broadcast_to(y[:, None], W.shape), W], -1)
    K = KANZEL_K if fein else 4
    m = (s[1:] + s[:-1]) / 2
    kanzel = ((m > KANZEL_S[0]) & (m < KANZEL_S[1]))[:, None] & (np.arange(len(t) - 1) < K)[None]
    offen = ((m > SCHACHT_S[0]) & (m < SCHACHT_S[1]))[:, None] & (np.arange(len(t) - 1) >= (13 if fein else 6))[None]
    aussen = P[:-1, :-1] - np.stack([np.zeros_like(W), UV[..., 0] - 0.02 * np.sign(y)[:, None], np.zeros_like(W)], -1)[:-1, :-1]
    # vorn und hinten eigene Felder: 48 m am Stück gäben auf dem Bild zu wenig Punkte je Meter
    hinten = np.broadcast_to((m > TEILUNG)[:, None], kanzel.shape)
    for tag, w in (('V', hinten), ('H', ~hinten)):
        n.gitter(P, UV, 'rumpfR' + tag, nach=aussen, weg=kanzel | offen | w)
        n.gitter(P * (-1, 1, 1), UV * (1, -1), 'rumpfL' + tag, nach=aussen * (-1, 1, 1), weg=kanzel | offen | w)
    if fein:
        kanzelnetz(n, s, t, P)
    else:
        n.gitter(P, UV, 'cockpit', nach=aussen, weg=~kanzel, spiegel=True)


def kanzelnetz(n, s, t, P):
    """Haut um die Scheiben mit echten Öffnungen: Rand wie das übrige Netz, dazwischen verbinden Dreiecke Gitter und Scheibenränder.
    Liefert nebenbei die Innenwand (dieselben Dreiecke nach innen versetzt), Laibungen und das Glas (n.glas)."""
    i0, i1 = (int(np.argmin(np.abs(s - v))) for v in KANZEL_S)
    y = BUG - s[i0:i1 + 1]
    L = halb(y)
    G = np.stack([np.broadcast_to(y[:, None], (len(y), KANZEL_K + 1)), t[None, :KANZEL_K + 1] * L[:, None]], -1)
    a, b = G.shape[:2]
    pts, kanten = [], []
    rand = [(i, 0) for i in range(a)] + [(a - 1, j) for j in range(1, b)] + [(i, b - 1) for i in range(a - 2, -1, -1)] + [(0, j) for j in range(b - 2, 0, -1)]
    nr = {}
    for q in rand:
        nr[q] = len(pts)
        pts.append(G[q])
    kanten += [(nr[p], nr[q]) for p, q in zip(rand, rand[1:] + rand[:1])]
    E = [rund(q, mitte=i == 0) for i, q in enumerate(ECKEN)]
    ab = np.min([in_vieleck(G.reshape(-1, 2), q) for q in E], 0).reshape(a, b)
    pts += [G[i, j] for i in range(1, a - 1) for j in range(1, b - 1) if ab[i, j] > 0.07]
    ringe = []
    for q in E:
        k = len(pts)
        # lange Seiten teilen, damit keine dünnen Dreiecke entstehen
        fein = []
        for p0, p1 in zip(q, np.roll(q, -1, 0)):
            m = max(1, round(np.linalg.norm(p1 - p0) / 0.45))
            fein += [p0 + (p1 - p0) * f / m for f in range(m)]
        ringe.append((k, len(fein)))
        pts += fein
        kanten += [(k + i, k + (i + 1) % len(fein)) for i in range(len(fein))]
    v, _, tri, vo, _, _ = delaunay_2d_cdt([Vector(p) for p in pts], kanten, [], 0, 1e-5)
    v = np.array([tuple(p) for p in v])
    neu = {}
    for i, o in enumerate(vo):
        for k in o:
            neu[k] = i
    m = v[np.array(tri)].mean(1)
    gut = np.min([in_vieleck(m, np.array(q)) for q in E], 0) > 0
    gut &= in_vieleck(m, np.array([G[q] for q in rand])) < 0
    tri = [f for f, g in zip(tri, gut) if g]
    R = eben(haut_punkt(v[:, 0], v[:, 1]))
    # Ränder der Scheiben genau in deren Ebene
    N = np.zeros_like(R)
    for f in tri:
        q = np.cross(R[f[1]] - R[f[0]], R[f[2]] - R[f[0]])
        N[list(f)] += q * np.sign(q @ (R[f[0]] - (0, R[f[0]][1] - 0.5, 0)))
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    for (k, z), (mi, nn, _) in zip(ringe, EBENEN):
        for i in range(k, k + z):
            j = neu[i]
            R[j] -= ((R[j] - mi) @ nn) * nn
            N[j] = nn
    N[v[:, 1] < 1e-6, 0] = 0
    aussen = lambda c: c - (0, c[1] - 0.8, 0)
    n.vielecke(R, v, tri, 'cockpit', nach=aussen, spiegel=True)
    I = R - 0.075 * N
    n.vielecke(I, v, tri, 'liner', nach=lambda c: -aussen(c), spiegel=True)
    n.glas = []
    for (k, z), (mi, nn, _) in zip(ringe, EBENEN):
        ids = [neu[i] for i in range(k, k + z)]
        Q = R[ids]
        n.glas.append(Q - 0.022 * nn)
        n.scheiben.append((Q, v[ids]))
        c = Q.mean(0)
        for i in range(z):
            j = (i + 1) % z
            if Q[i][0] < 1e-6 and Q[j][0] < 1e-6:            # Mitte: drüben geht die Scheibe weiter
                continue
            n.gitter([[Q[i], Q[j]], [I[ids[i]], I[ids[j]]]], [[(0, 0), (0.1, 0)], [(0, 0.08), (0.1, 0.08)]], 'rahmen', nach=c - (Q[i] + Q[j]) / 2, spiegel=True)


# ---------- Cockpit innen ----------
BODEN = 0.08
HELM_Z = 1.24                              # Kopfhöhe der Piloten: mitten im Seitenfenster


def cockpit(n):
    y = lambda s: BUG - s
    # Seitenwand unterhalb des Fensterfelds, Rückwand, Boden
    s = np.array([v for v in ZEILEN if 2.95 <= v <= KANZEL_S[1]])
    t = anteile()[KANZEL_K]
    P = []
    for q in s:
        X, Z, W = (k[0] for k in quer([y(q)], out=-0.075))
        w0 = t * W[-1]
        w1 = np.interp(-BODEN, -Z, W)
        P.append([(np.interp(w, W, X), y(q), np.interp(w, W, Z)) for w in (w0, w1)])
    n.gitter(P, [[(p[1], p[2]) for p in r] for r in P], 'liner2', nach=(-1, 0, 0), spiegel=True)
    X, Z, W = (k[0] for k in quer([y(KANZEL_S[1])], out=-0.06))
    w = np.linspace(0, np.interp(-BODEN, -Z, W), 9)
    vx, vz = np.interp(w, W, X), np.interp(w, W, Z)
    yb = y(KANZEL_S[1]) + 0.02
    n.gitter([[(0, yb, c) for c in vz], [(a, yb, c) for a, c in zip(vx, vz)]], [[(0, c) for c in vz], [(a, c) for a, c in zip(vx, vz)]], 'rueckwand', nach=(0, 1, 0), spiegel=True)
    n.gitter([[(0, y(q), BODEN), (1.36, y(q), BODEN)] for q in (3.2, 6.0)], [[(0, q), (1.36, q)] for q in (3.2, 6.0)], 'boden', nach=(0, 0, 1), spiegel=True)
    # Blendschutz vom Scheibenrand bis zum Instrumentenbrett
    P = []
    for q in (2.74, 2.85, 3.0, 3.25, 3.6):
        X, Z, _ = (k[0] for k in quer([y(q)], out=-0.06))
        z = min(1.07, Z[0] - 0.02)
        # die ebenen Scheiben liegen innerhalb der runden Haut, deshalb hinten schmaler
        P.append([(0, y(q), z), (min(float(np.interp(-z, -Z, X)), 1.3 - 0.3 * (q - 2.74)), y(q), z)])
    n.gitter(P, [[(p[0], p[1]) for p in r] for r in P], 'blende', nach=(0, 0, 1), spiegel=True)
    b = P[-1][1][0]
    n.gitter([[(0, y(3.6), 1.07), (b, y(3.6), 1.07)], [(0, y(3.64), 1.0), (b, y(3.64), 1.0)]], [[(0, 0), (b, 0)], [(0, 0.07), (b, 0.07)]], 'blende', nach=(0, -1, 0), spiegel=True)
    n.gitter([[(-b, y(3.6), 1.02), (b, y(3.6), 1.02)], [(-1.26, y(3.54), 0.38), (1.26, y(3.54), 0.38)]], [[(-b, 1.02), (b, 1.02)], [(-1.26, 0.38), (1.26, 0.38)]], 'tafel', nach=(0, -1, 0))
    # Mittelkonsole mit acht Schubhebeln, Konsolen an den Seiten, Schalttafel im Dach
    n.gitter([[(-0.2, y(3.6), 0.62), (0.2, y(3.6), 0.62)], [(-0.2, y(4.25), 0.52), (0.2, y(4.25), 0.52)], [(-0.2, y(4.95), 0.5), (0.2, y(4.95), 0.5)]],
             [[(-0.2, -0.65), (0.2, -0.65)], [(-0.2, 0.0), (0.2, 0.0)], [(-0.2, 0.7), (0.2, 0.7)]], 'konsole', nach=(0, 0, 1))
    n.gitter([[(0.2, y(q), z), (0.2, y(q), BODEN)] for q, z in ((3.6, 0.62), (4.25, 0.52), (4.95, 0.5))], [[(q, 0), (q, 0.4)] for q in (3.6, 4.25, 4.95)], 'grau', nach=(1, 0, 0), spiegel=True)
    n.gitter([[(-0.2, y(4.95), 0.5), (0.2, y(4.95), 0.5)], [(-0.2, y(4.95), BODEN), (0.2, y(4.95), BODEN)]], [[(0, 0), (0.4, 0)], [(0, 0.4), (0.4, 0.4)]], 'grau', nach=(0, -1, 0))
    for k in range(4):
        x = 0.025 + 0.042 * k
        n.stab((x, y(4.05), 0.54), (x, y(3.98), 0.72), 0.009, 'grau', segs=3, spiegel=True)
        n.kasten((x, y(3.98), 0.735), (0.032, 0.04, 0.035), 'griff', spiegel=True, seiten='xXyYZ')
    n.kasten((1.17, y(4.45), 0.4), (0.26, 1.5, 0.64), 'konsole2', spiegel=True, seiten='xyYZ')
    n.gitter([[(-0.3, y(3.95), 1.7), (0.3, y(3.95), 1.7)], [(-0.3, y(4.7), 1.74), (0.3, y(4.7), 1.74)]], [[(-0.3, 0), (0.3, 0)], [(-0.3, 0.75), (0.3, 0.75)]], 'dachtafel', nach=(0, 0, -1))
    for x in (-0.7, 0.7):
        n.zweit = x < 0
        sitz(n, x, y(4.72))
        pilot(n, x, y(4.72))
    n.zweit = False


def sitz(n, x, y):
    """Schleudersitz: Wanne, Rückenlehne mit Schienen, Kopfkissen"""
    n.kasten((x, y + 0.02, 0.27), (0.5, 0.52, 0.38), 'sitz', seiten='xXyYZ')
    n.kasten((x, y - 0.27, 0.8), (0.48, 0.13, 1.2), 'sitz', seiten='xXyYZ')
    n.kasten((x, y - 0.18, HELM_Z + 0.03), (0.3, 0.09, 0.24), 'kissen', seiten='xXYZ')
    for sg in (-1, 1):
        n.kasten((x + sg * 0.26, y - 0.3, 0.82), (0.05, 0.1, 1.46), 'grau', seiten='xXyYZ')
        n.kasten((x + sg * 0.27, y + 0.06, 0.52), (0.055, 0.4, 0.05), 'griff', seiten='xXYZ')


def pilot(n, x, y):
    """sitzende Figur: Helm mit Visier und Maske, Weste, Arme an Steuerhorn und Schubhebeln"""
    inn = -np.sign(x)
    # Rumpf: aus Querschnitten von der Hüfte bis zum Hals
    R = ((0.46, -0.02, 0.18, 0.15), (0.62, -0.05, 0.175, 0.14), (0.84, -0.08, 0.215, 0.15), (0.96, -0.09, 0.2, 0.12), (1.04, -0.09, 0.08, 0.08), (1.1, -0.08, 0.07, 0.07))
    w = np.linspace(0, 2 * math.pi, 9)
    P = [[(x + a * math.cos(q), y + dy + b * math.sin(q), z) for q in w] for z, dy, a, b in R]
    n.gitter(P, [[(0.09 * j, z) for j in range(9)] for z, *_ in R], 'weste')
    n.kugel((x, y - 0.07, HELM_Z), (0.135, 0.155, 0.15), 'helm', 10, 7)
    n.kasten((x, y + 0.1, HELM_Z - 0.075), (0.1, 0.1, 0.1), 'griff', seiten='xXyYz')
    n.stab((x, y + 0.13, HELM_Z - 0.1), (x - 0.05 * inn, y + 0.1, 0.89), 0.022, 'grau', segs=4)
    for sg in (-1, 1):
        sch = np.array((x + sg * 0.21, y - 0.08, 0.92))
        ell = np.array((x + sg * 0.27, y + 0.12, 0.68))
        hand = np.array((x + 0.42 * inn, y + 0.6, 0.74)) if sg == inn else np.array((x + sg * 0.13, y + 0.52, 0.92))
        if sg == inn:
            ell = np.array((x + inn * 0.29, y + 0.24, 0.68))
        n.stab(sch, ell, 0.065, 'anzug', segs=6, r2=0.052)
        n.stab(ell, hand, 0.052, 'anzug', segs=6, r2=0.036)
        n.kasten(hand, (0.07, 0.09, 0.07), 'griff', seiten='xXyYzZ')
        knie = (x + sg * 0.14, y + 0.52, 0.62)
        n.stab((x + sg * 0.1, y + 0.02, 0.52), knie, 0.092, 'anzug', segs=6, r2=0.07)
        n.stab(knie, (x + sg * 0.14, y + 0.78, 0.26), 0.068, 'anzug', segs=6, r2=0.05)
        n.kasten((x + sg * 0.14, y + 0.86, 0.2), (0.1, 0.26, 0.1), 'griff', seiten='xXyYZ')
    # Steuersäule mit Horn
    n.stab((x, y + 0.72, BODEN), (x, y + 0.6, 0.86), 0.028, 'grau', segs=5)
    n.kasten((x, y + 0.58, 0.9), (0.28, 0.035, 0.04), 'griff', seiten='xXyYzZ')
    for sg in (-1, 1):
        n.kasten((x + sg * 0.14, y + 0.57, 0.95), (0.035, 0.04, 0.14), 'griff', seiten='xXyYzZ')


# ---------- Bombenschacht ----------
def schacht(n, fein):
    v, h = (BUG - s for s in SCHACHT_S)
    x = np.array([-SCHACHT, -0.8, -0.4, 0, 0.4, 0.8, SCHACHT]) if fein else np.array([-SCHACHT, 0, SCHACHT])
    for y, sg in ((v, -1), (h, 1)):
        P = np.array([np.stack([x, np.full_like(x, y), bauch_z(x)], -1), np.stack([x, np.full_like(x, y), np.full_like(x, DECKE)], -1)])
        n.gitter(P, P[..., [0, 2]], 'schott', nach=(0, sg, 0))
    y = np.linspace(v, h, 7 if fein else 2)
    X, zu = np.full_like(y, SCHACHT), float(bauch_z(SCHACHT))
    P = np.array([np.stack([X, y, np.full_like(y, zu)], -1), np.stack([X, y, np.full_like(y, DECKE)], -1)])
    n.gitter(P, P[..., [1, 2]], 'wand', nach=(-1, 0, 0), spiegel=True)
    P = np.array([np.stack([x, np.full_like(x, q), np.full_like(x, DECKE)], -1) for q in (v, h)])
    n.gitter(P, P[..., :2], 'decke', nach=(0, 0, -1))
    # Spanten mit Löchern, Leitungen, Geräte
    for q in np.linspace(v - 0.45, h + 0.45, 10 if fein else 5):
        n.kasten((SCHACHT - 0.06, q, (zu + DECKE) / 2 + 0.03), (0.12, 0.08, DECKE - zu - 0.06), 'spant', spiegel=True, seiten='xyY')
        n.kasten((0, q, DECKE - 0.07), (2 * SCHACHT, 0.08, 0.14), 'spant', seiten='zyY')
    m = (v + h) / 2
    if fein:
        for (px, pz), r, f in (((1.06, 0.5), 0.05, 'metall'), ((1.06, 0.34), 0.03, 'leitung'), ((1.06, 0.24), 0.03, 'leitung'), ((1.06, -0.95), 0.045, 'leitung'), ((1.06, -1.12), 0.028, 'metall'),
                               ((0.95, 0.64), 0.04, 'leitung'), ((0.8, 0.66), 0.028, 'metall'), ((0.6, 0.64), 0.05, 'metall')):
            n.stab((px, v - 0.02, pz), (px, h + 0.02, pz), r, f, segs=6, spiegel=True)
        for q, z, b, k in ((2.6, -0.2, 0.7, 0.55), (0.75, -0.35, 0.6, 0.8), (-1.2, -0.2, 0.75, 0.5), (-3.1, -0.3, 0.6, 0.6)):
            n.kasten((1.05, m + q, z), (0.24, b, k), 'geraet', spiegel=True, seiten='xyYzZ')
    # Aufhängung: Träger mit Querbalken, Haken und Stützen links und rechts der Bombe
    n.kasten((0, m, 0.62), (0.4, 5.6, 0.26), 'traeger', seiten='xXyYz')
    for q in (-1.9, 1.9):
        n.kasten((0, m + q, 0.62), (2 * SCHACHT - 0.1, 0.24, 0.18), 'traeger', seiten='yYz')
    if fein:
        for q in (-0.95, 0.95):
            n.kasten((0, m + q, 0.42), (0.15, 0.2, 0.18), 'metall', seiten='xXyY')
            n.stab((0.18, m + q + 0.3, 0.55), (0.58, m + q + 0.3, 0.2), 0.045, 'metall', segs=5, spiegel=True)
            n.kasten((0.56, m + q + 0.3, 0.17), (0.2, 0.2, 0.05), 'metall', spiegel=True)
        # Hebel, die die Klappen bewegen
        for q in (-3.2, 0.0, 3.2):
            n.kasten((SCHACHT - 0.08, m + q, zu + 0.14), (0.12, 0.26, 0.16), 'metall', spiegel=True, seiten='xyYz')


def klappen(n):
    """beide Klappen geschlossen, Außenseite genau auf der Unterseite des Rumpfs"""
    x = np.array([0.012, 0.42, 0.8, 1.02, SCHACHT - 0.012])
    y = np.array([BUG - SCHACHT_S[0] - 0.015, BUG - sum(SCHACHT_S) / 2, BUG - SCHACHT_S[1] + 0.015])
    X = np.broadcast_to(x, (3, len(x)))
    A = np.stack([X, np.broadcast_to(y[:, None], X.shape), bauch_z(X)], -1)
    I = A + (0, 0, 0.07)
    n.gitter(A, np.stack([X, A[..., 1]], -1), 'torA', nach=(0, 0, -1), spiegel=True)
    n.gitter(I, np.stack([X, A[..., 1]], -1), 'torI', nach=(0, 0, 1), spiegel=True)
    for a, b, nach in ((A[0], I[0], (0, 1, 0)), (A[-1], I[-1], (0, -1, 0)), (A[:, 0], I[:, 0], (-1, 0, 0)), (A[:, -1], I[:, -1], (1, 0, 0))):
        w = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(a, axis=0), axis=1))])
        n.gitter([a, b], [np.stack([w, np.full(len(w), h)], -1) for h in (0, 0.07)], 'torK', nach=nach, spiegel=True)
    # Rippen innen, sie folgen der Rundung
    for q in np.linspace(y[-1] + 0.4, y[0] - 0.4, 7):
        r = np.array([0.06, 0.45, 0.85, 1.12])
        O = np.stack([r, np.full(4, q), bauch_z(r) + 0.15], -1)
        U = np.stack([r, np.full(4, q), bauch_z(r) + 0.06], -1)
        for d in (-0.035, 0.035):
            n.gitter([O + (0, d, 0), U + (0, d, 0)], [np.stack([r, np.full(4, k)], -1) for k in (0, 0.09)], 'torK', nach=(0, np.sign(d), 0), spiegel=True)
        n.gitter([O + (0, -0.035, 0), O + (0, 0.035, 0)], [np.stack([r, np.full(4, k)], -1) for k in (0, 0.07)], 'torK', nach=(0, 0, 1), spiegel=True)


# ---------- Anbauten ----------
KUPPEL = (0.52, BUG - 2.15, -1.68)         # die beiden Sichtkuppeln (Wärmebild und Restlicht) unter der Nase


def anbauten(n, fein):
    # Sichtkuppeln unter der Nase: vorn flache Scheibe, hinten ausgezogen
    x, y, z = KUPPEL
    T = np.array([(y + 0.5, z - 0.08, 0.27, 0.26, 2.4), (y + 0.46, z - 0.08, 0.33, 0.33, 2.4), (y + 0.3, z - 0.07, 0.4, 0.41, 2.4), (y, z - 0.05, 0.42, 0.42, 2.4), (y - 0.5, z + 0.02, 0.36, 0.34, 2.3), (y - 1.0, z + 0.1, 0.16, 0.18, 2.1),
                  (y - 1.2, z + 0.13, 0.0, 0.0, 2.0)])
    ys = [y + d for d in ((0.5, 0.47, 0.4, 0.25, 0.0, -0.3, -0.65, -1.0, -1.2) if fein else (0.5, 0.42, 0.1, -0.5, -1.2))]
    n.rohr(T, ys, 14 if fein else 7, 'kuppel', x0=x, spiegel=True, u=ys)
    w = np.linspace(0, 2 * math.pi, 15 if fein else 8)
    a, b = oval(w, z - 0.08, 0.27, 0.26, 2.4)
    n.gitter([[(x, y + 0.5, z - 0.08)] * len(w), [(x + p, y + 0.5, q) for p, q in zip(a, b)]], [[(0, 0)] * len(w), [(p, q - z + 0.08) for p, q in zip(a, b)]], 'kuppelglas', nach=(0, 1, 0), spiegel=True)
    # Beulen der Störsender an Bug und Heck
    seite = lambda s, z: float(np.interp(-z, -quer([BUG - s])[1][0], quer([BUG - s])[0][0]))
    B = [(4.9, -0.55, (0.2, 0.95, 0.34)), (43.6, 0.75, (0.22, 1.5, 0.3)), (1.55, -0.45, (0.12, 0.28, 0.2)), (45.9, 0.55, (0.16, 0.42, 0.18))]
    for s, z, r in B:
        n.kugel((seite(s, z) - 0.04, BUG - s, z), r, 'beule', 9 if fein else 6, 6 if fein else 4, spiegel=True)
    # flache Haube der Satellitenantenne auf dem Rücken, Abschluss am Heck
    n.kugel((0, BUG - 27.5, 1.84), (0.42, 1.5, 0.26), 'beule', 12 if fein else 6, 7 if fein else 4, oben=True)
    # Lufteinlässe vor der Flügelwurzel
    s = 12.2
    x = seite(s, 0.62)
    T = np.array([(BUG - s, 0.62, 0.16, 0.2, 2.8), (BUG - s - 0.25, 0.62, 0.21, 0.25, 2.8), (BUG - s - 1.4, 0.62, 0.17, 0.22, 2.6), (BUG - s - 2.2, 0.62, 0.02, 0.05, 2.2)])
    ys = [BUG - s - d for d in ((0, 0.06, 0.25, 0.9, 1.6, 2.2) if fein else (0, 0.25, 2.2))]
    k = 11 if fein else 7
    n.rohr(T, ys, k - 1, 'beule', x0=x, spiegel=True, u=ys)
    a, b = oval(np.linspace(0, 2 * math.pi, k), 0.62, 0.15, 0.19, 2.8)
    n.gitter([[(x, BUG - s - 0.03, 0.62)] * k, [(x + p, BUG - s - 0.03, q) for p, q in zip(a, b)]], [[(0, 0)] * k, [(p, q - 0.62) for p, q in zip(a, b)]], 'schwarz', nach=(0, 1, 0), spiegel=True)
    if fein:
        for x, z in ((0.26, 1.12), (0.2, 0.62)):
            n.kugel((x, BUG - 48.25, z), (0.12, 0.22, 0.12), 'kappe', 8, 5, spiegel=True)
        # Blattantennen
        for s, z, h, l, sg in ((8.4, 1.88, 0.5, 0.42, 1), (10.6, 1.88, 0.3, 0.3, 1), (31.0, 1.87, 0.42, 0.4, 1), (9.4, -1.84, 0.42, 0.36, -1), (11.2, -1.84, 0.28, 0.28, -1), (33.6, -1.76, 0.4, 0.36, -1)):
            y = BUG - s
            P = [[(d, y + l * f - q * 0.45, z + sg * q) for d, f in ((0, 0.5), (0.028 * sg, 0.1), (0, -0.45), (-0.028 * sg, 0.1), (0, 0.5))] for q in (0, h)]
            P.append([(0, y - h * 0.45 + 0.02, z + sg * (h + 0.02))] * 5)
            n.gitter(P, [[(i * 0.05, j * 0.05) for i in range(5)] for j in range(3)], 'antenne')
        # Staurohre an der Nase, Entlader an den Hinterkanten
        for z in (0.12, -0.12):
            x = seite(2.4, z)
            n.stab((x - 0.03, BUG - 2.4, z), (x + 0.16, BUG - 2.32, z), 0.024, 'dunkel', spiegel=True, segs=4)
            n.stab((x + 0.16, BUG - 2.36, z), (x + 0.16, BUG - 1.9, z), 0.02, 'metall', spiegel=True, segs=4)
        for x in (24.0, 25.2, 26.4, 27.5):
            n.stab((x, float(hk(x)) + 0.02, float(fl_mitte(x, hk(x)))), (x, float(hk(x)) - 0.3, float(fl_mitte(x, hk(x))) - 0.02), 0.014, 'dunkel', segs=3, spiegel=True)


# ---------- Netz ----------
class Bau(Netz):
    """Netz mit freien Vielecken und dem Merker, welche Flächen ihr Feld nur mitbenutzen (zweites Triebwerk, linke Seite)"""

    def __init__(self):
        super().__init__()
        self.zweit, self.doppelt, self.scheiben, self.glas = False, [], [], []

    def _merken(self, vor, spiegel, links):
        neu = len(self.flaechen) - vor
        halbe = neu // 2 if spiegel else neu
        self.doppelt += [self.zweit] * halbe + [self.zweit or links is None] * (neu - halbe)

    def gitter(self, P, UV, feld, nach=None, innen=False, weg=None, spiegel=False, links=None):
        vor = len(self.flaechen)
        super().gitter(P, UV, feld, nach=nach, innen=innen, weg=weg, spiegel=spiegel, links=links)
        self._merken(vor, spiegel, links)

    def vielecke(self, P, UV, F, feld, nach, spiegel=False):
        """Flächen aus Nummern, Vorderseite in Richtung nach (oder nach(Mitte))"""
        P, vor = np.asarray(P, float), len(self.flaechen)
        for s in ((1, -1) if spiegel else (1,)):
            base = sum(len(e) for e in self.ecken)
            self.ecken.append(P * (s, 1, 1))
            for f in F:
                f = list(f)
                n = np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])
                z = nach(P[f].mean(0)) if callable(nach) else np.asarray(nach, float)
                if (n @ z < 0) == (s > 0):
                    f.reverse()
                self.flaechen.append([base + k for k in f])
                self.uv.append([tuple(UV[k]) for k in f])
                self.feld.append(feld)
        self._merken(vor, spiegel, None)

    def kugel(self, m, r, feld, segs, ringe, oben=False, unten=False, spiegel=False):
        """Ellipsoid (oder nur die obere bzw. untere Hälfte), Pole vorn und hinten"""
        von, bis = (-math.pi / 2, math.pi / 2) if oben else (math.pi / 2, 1.5 * math.pi) if unten else (0, 2 * math.pi)
        a = np.linspace(0, math.pi, ringe)[:, None]
        w = np.linspace(von, bis, segs + 1)
        P = np.stack([m[0] + r[0] * np.sin(a) * np.sin(w), np.broadcast_to(m[1] + r[1] * np.cos(a), (ringe, segs + 1)), m[2] + r[2] * np.sin(a) * np.cos(w)], -1)
        UV = np.stack([np.broadcast_to(r[1] * (1 - np.cos(a)), (ringe, segs + 1)), (r[0] + r[2]) / 2 * np.sin(a) * (w - (von + bis) / 2)], -1)
        n = P - np.asarray(m)
        self.gitter(P, UV, feld, nach=n[:-1, :-1], spiegel=spiegel)

    def teil(self, name, material, N, ids, einzeln=False):
        """eigenes Objekt aus den Flächen ids; einzeln: mitbenutzte Felder neben das Bild schieben (fürs Backen)"""
        t = Netz()
        t.ecken, t.felder = self.ecken, self.felder
        t.flaechen, t.uv, t.feld = ([l[i] for i in ids] for l in (self.flaechen, self.uv, self.feld))
        o = t.objekt(name, material, N)
        if einzeln:
            uv = o.data.uv_layers[0].data
            for p, i in zip(o.data.polygons, ids):
                if self.doppelt[i]:
                    for l in p.loop_indices:
                        uv[l].uv[0] += 1.5
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(o.data)
        bm.free()
        return o


def bauen(n, fein):
    rumpf(n, fein)
    fluegel(n, fein)
    for k, x0 in enumerate(PYLONE):
        n.zweit = k > 0
        gondel(n, x0, fein)
    n.zweit = False
    aussenlasten(n, fein)
    leitwerk(n, fein)
    schacht(n, fein)
    anbauten(n, fein)
    if fein:
        cockpit(n)


INNEN = ('liner', 'liner2', 'rueckwand', 'boden', 'blende', 'tafel', 'konsole', 'konsole2', 'dachtafel', 'grau', 'griff', 'sitz', 'kissen', 'weste', 'helm', 'anzug', 'rahmen')
# Punkte je Meter im Verhältnis zum gemeinsamen Maßstab
MASSSTAB = {
    'rumpfRV': 1.0, 'rumpfLV': 1.0, 'rumpfRH': 0.95, 'rumpfLH': 0.95, 'cockpit': 1.9, 'fluegelO': 0.92, 'fluegelU': 0.84, 'flosseR': 1.0, 'flosseL': 1.0, 'hoeheO': 0.85, 'hoeheU': 0.75, 'haube': 1.25, 'kern': 1.1, 'einlauf': 0.7,
    'fan': 1.0, 'schaufel': 1.2, 'nabe': 1.0, 'spalt': 0.4, 'heiss': 0.5, 'heiss2': 0.5, 'strebe': 0.7, 'pylon': 0.9, 'tank': 0.9, 'wanne': 0.8, 'kante': 0.4,
    'schott': 0.6, 'wand': 0.6, 'decke': 0.45, 'spant': 0.4, 'traeger': 0.35, 'metall': 0.35, 'leitung': 0.3, 'geraet': 0.7, 'torA': 0.95, 'torI': 0.55, 'torK': 0.3,
    'kuppel': 1.1, 'kuppelglas': 1.2, 'beule': 0.7, 'kappe': 0.7, 'antenne': 0.7, 'dunkel': 0.3, 'schwarz': 0.4,
    'liner': 0.55, 'liner2': 0.5, 'rueckwand': 0.7, 'boden': 0.3, 'blende': 0.4, 'tafel': 2.6, 'konsole': 1.8, 'konsole2': 1.0, 'dachtafel': 1.8, 'grau': 0.4, 'griff': 0.6, 'sitz': 0.6, 'kissen': 0.6,
    'weste': 1.4, 'helm': 1.8, 'anzug': 0.8, 'rahmen': 0.6,
}


def _punkt(name, p):
    return empty(name, tuple(float(c) * MASS for c in p))


def build_bomber():
    from bomber_textur import haut
    root = empty('Bomber')
    n = Bau()
    bauen(n, False)
    a = len(n.flaechen)
    n.scheiben, n.glas = [], []
    bauen(n, True)
    b = len(n.flaechen)
    klappen(n)
    c = len(n.flaechen)
    # Scheibenflächen nur fürs Backen der Schatten
    for Q, uv in n.scheiben:
        n.vielecke(Q, uv, [range(len(Q))], 'cockpit', nach=lambda q: q - (0, q[1] - 0.8, 0), spiegel=True)
    d = len(n.flaechen)
    N = 2048
    n.packen(N, MASSSTAB)
    skin = bpy.data.materials.new('BomberSkin')
    if skin.node_tree is None:
        skin.use_nodes = True
    # Backen: feine Fassung ohne Klappen (sonst wäre der Schacht dunkel), Öffnungen im Cockpit zu
    back = n.teil('Backen', skin, N, [*range(a, b), *range(c, d)], einzeln=True)
    haut(n, back, skin, N)
    bpy.data.objects.remove(back, do_unlink=True)
    teile = [n.teil('HautGrob', skin, N, range(a)), n.teil('HautFein', skin, N, range(a, b))]

    glas = pbr_mat('BomberGlas', (0.05, 0.07, 0.08), rough=0.05)
    me = bpy.data.meshes.new('Scheiben')
    ecken, flaechen = [], []
    for i, Q in enumerate(n.glas):
        for s in (1, -1):
            k = len(ecken)
            ecken += [tuple(p * (s, 1, 1)) for p in Q]
            f = list(range(k, k + len(Q)))
            nn = np.cross(Q[1] - Q[0], Q[2] - Q[0])
            if (nn @ (Q.mean(0) - (0, Q.mean(0)[1] - 0.8, 0)) < 0) == (s > 0):
                f.reverse()
            flaechen.append(f)
    me.from_pydata(ecken, [], flaechen)
    me.materials.append(glas)
    scheiben = bpy.data.objects.new('Scheiben', me)
    bpy.context.scene.collection.objects.link(scheiben)
    teile.append(scheiben)

    P = np.concatenate(n.ecken)
    zs = float(bauch_z(SCHACHT))
    ym = BUG - sum(SCHACHT_S) / 2
    for s, tag in ((1, 'R'), (-1, 'L')):
        k = n.teil('DoorPanel' + tag, skin, N, [i for i in range(b, c) if P[n.flaechen[i]][:, 0].mean() * s > 0])
        k.data.transform(Matrix.Translation((-SCHACHT * s, -ym, -zs)))
        g = _punkt('Door' + tag, (SCHACHT * s, ym, zs))
        k.parent = g
        teile.append(k)
    for t in teile:
        t.data.transform(Matrix.Scale(MASS, 4))
        print('BOMBER', t.name, sum(len(p.vertices) - 2 for p in t.data.polygons), 'Dreiecke')

    _punkt('Haken', (0, ym, BOMBE_Z))
    _punkt('Drop', (0, ym, -2.6))
    k = 0
    for x0 in PYLONE:
        y0, z0 = gondel_ort(x0)
        for e in (-DOPPEL, DOPPEL):
            for s in (1, -1):
                _punkt(f'Eng{k}', (s * (x0 + e), y0 - KERN[-1][0] + 0.02, z0))
                k += 1
    # Positionslichter an den Spitzen und am Heck, rote Blinklichter oben und unten
    x = SPANN - 0.12
    for s, tag in ((1, 'R'), (-1, 'L')):
        _punkt('Licht' + tag, (s * x, float(vk(x)) - 0.5, float(fl_mitte(x, vk(x) - 0.5))))
    _punkt('LichtO', (0, BUG - 24.6, 1.98))
    _punkt('LichtU', (0, BUG - 14.4, -1.95))
    _punkt('LichtH', (0, -24.2, 8.35))
    parent_all(root)
    return root
