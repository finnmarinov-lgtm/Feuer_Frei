"""Atombomber für die Abschussserie Atombombe: Nurflügler nach dem B-2 Spirit (seit 26.12.2026 mit eigener Haut, Finns
Wunsch: so detailliert wie die F-22 und die C-130). Hier steht die Form, gemalt wird in bomber_textur.py.

Maße: 34 m Spannweite statt 52,4 m, also das Original im Maßstab 0,65; so passen Trefferkästen, Berührungspunkte und Kamera
in src/game/flight.js. Alle Kanten laufen wie beim Vorbild in nur zwei Richtungen (Vorderkante links und rechts), auch die
Zacken an Einläufen, Auslässen und Klappen. Vorne = +Y, oben = +Z, Einheit Meter.

Ober- und Unterseite sind Höhenfelder (oben, unten): Flügel, Rumpfbuckel und Abgasrinnen gehen dadurch weich ineinander
über. Rumpf und Klappen teilen sich EIN Material und EINE Haut; packen und Netz kommen aus hercules.py.

Im Spiel gesuchte Namen: DoorL, DoorR (Gelenke der Schachtklappen, daran DoorPanelL, DoorPanelR), Drop (Abwurfstelle),
EngL, EngR (Glühen in den Auslässen), BomberLightL, BomberLightR, BomberBeacon.
"""
import math
import bmesh
import bpy
import numpy as np
from lib import empty, parent_all, pbr_mat, sphere
from hercules import Netz, kurve
from hercules_textur import smax

NASE = 7.0
PF = 0.67                                  # Pfeilung: so viel geht die Vorderkante je Meter nach hinten (34 Grad)
CF = 1 / math.hypot(1, PF)
SF = PF * CF
# Hinterkante als doppeltes W, außen gleich tiefer Flügel, Spitze schräg abgeschnitten; alles unter dem Winkel PF
HK = ((0.0, -5.75), (3.2, -3.606), (6.3, -5.683), (9.257, -3.702), (13.642, -6.64), (17.0, -4.39))
INNEN = 6.3                                # bis hier das Mittelstück, außen der Flügel (dort Stoß in der Haut)
SCHACHT = 1.12                             # halbe Breite des Bombenschachts
DECKE = 0.64
GONDEL = 3.75                              # Mitte der Triebwerke

# (x, Wert): Flügeltiefe geglättet, Dicke über und unter der Sehne, Auslauf der Unterseite
TIEFE = ((0, 11.5), (3.2, 9.3), (6.3, 7.2), (9.25, 5.2), (13.6, 4.5), (17, 3.4))
DICKE_O = ((0, 0.66), (2.0, 0.64), (3.75, 0.58), (6.3, 0.45), (9.25, 0.34), (13.6, 0.24), (17, 0.1))
DICKE_U = ((0, 1.06), (1.4, 1.06), (2.4, 0.98), (3.75, 0.82), (5.2, 0.6), (6.3, 0.47), (9.25, 0.3), (13.6, 0.2), (17, 0.08))
AUSLAUF_U = ((0, 2.7), (1.4, 2.7), (2.4, 3.2), (3.75, 3.5), (6.3, 3.0), (9.25, 2.0), (17, 1.6))
# (y, Wert): Höhe der Mittellinie, halbe Breite des Buckels
MITTE = ((7.0, -0.16), (6.7, 0.02), (6.2, 0.24), (5.6, 0.53), (5.1, 0.93), (4.6, 1.26), (4.1, 1.5), (3.4, 1.7), (2.4, 1.78), (1.0, 1.72),
         (-0.6, 1.5), (-2.0, 1.13), (-3.4, 0.68), (-4.6, 0.32), (-5.4, 0.1), (-5.75, 0.0))
BREITE = ((6.4, 1.1), (5.2, 1.5), (4.2, 1.85), (2.6, 2.2), (0.0, 2.25), (-2.0, 1.95), (-4.0, 1.4), (-5.75, 0.9))
# Gondeln: (y, Höhe über dem Flügel), (y, halbe Breite)
GONDEL_H = ((3.0, 0.55), (2.2, 0.58), (1.0, 0.57), (0.0, 0.51), (-1.2, 0.39), (-2.0, 0.31), (-2.8, 0.27))
GONDEL_B = ((3.0, 1.42), (1.0, 1.42), (-1.0, 1.3), (-2.6, 1.2))


def glatt(tab, v):
    """Tabelle glatt auswerten, egal ob die erste Spalte steigt oder fällt"""
    v = np.asarray(v, float)
    t = np.array(tab, float)
    if t[0, 0] < t[-1, 0]:
        return kurve(t * (-1, 1), -v.ravel())[:, 0].reshape(v.shape)
    return kurve(t, v.ravel())[:, 0].reshape(v.shape)


def vk(x):
    return NASE - PF * np.abs(x)


def hk(x):
    return np.interp(np.abs(x), [p[0] for p in HK], [p[1] for p in HK])


def _woelbung(x, y, dicke, vorn, hinten):
    """Flügel ohne Buckel: steigt hinter der Vorderkante rund an und läuft zur Hinterkante flach aus"""
    ax = np.abs(x)
    d = np.maximum(vk(x) - y, 0)
    # hinter der Kante den Knick in der Mitte wegglätten
    d = d + PF * (ax - np.sqrt(ax * ax + 0.8) + math.sqrt(0.8)) * (1 - np.exp(-d / 0.9))
    q = np.clip(d / vorn, 0, 1)
    h = np.clip((y - hk(x)) / hinten, 0, 1)
    return glatt(dicke, ax) * (1 - (1 - q) ** 2.4) ** 0.62 * (0.45 * h + 0.55 * h * h * (3 - 2 * h))


def _nase(x, y):
    """die Nase hängt leicht nach unten wie ein Schnabel"""
    return -0.16 * np.exp(-(x * x + (0.8 * (NASE - y)) ** 2) / 2.6)


def rinne(x, y):
    """0 bis 1: Abgasrinne hinter dem Auslass"""
    q = np.clip((1.08 - np.abs(np.abs(x) - GONDEL)) / 0.13, 0, 1)
    v = np.clip((-1.2 - y) / 0.6, 0, 1)
    return q * v * v * (3 - 2 * v)


def _oben(x, y):
    """Flügel und Buckel, ohne Abgasrinnen"""
    x, y = np.asarray(x, float), np.asarray(y, float)
    t = glatt(TIEFE, np.abs(x))
    f = _nase(x, y) + _woelbung(x, y, DICKE_O, 0.34 * t, 0.42 * t)
    o = np.zeros_like(x)
    m = _nase(o, y) + _woelbung(o, y, DICKE_O, 0.34 * TIEFE[0][1], 0.42 * TIEFE[0][1])
    s = np.clip(np.abs(x) / glatt(BREITE, y), 0, 1)
    return f + np.maximum(glatt(MITTE, y) - m, 0) * (1 - s ** 2.6) ** 1.7


def oben(x, y):
    """Höhe der Oberseite (ohne die Gondeln); unter den Scheiben etwas tiefer, damit nichts durchkommt"""
    ax, y = np.abs(np.asarray(x, float)), np.asarray(y, float)
    return _oben(x, y) * (1 - 0.6 * rinne(x, y)) - 0.07 * sum(np.clip((0.03 - scheibe_d(S, ax, y)) / 0.1, 0, 1) for S in SCHEIBEN)


def unten(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    return _nase(x, y) - _woelbung(x, y, DICKE_U, 0.34 * glatt(TIEFE, np.abs(x)), glatt(AUSLAUF_U, np.abs(x)))


# ---------- Kanzel ----------
# Scheiben von oben gesehen, rechte Seite: große Frontscheibe, dreieckig auslaufende Seitenscheibe
SCHEIBEN = (((0.045, 5.38), (0.76, 4.98), (0.84, 4.24), (0.045, 4.5)), ((0.93, 4.88), (1.27, 4.42), (1.25, 3.5), (1.01, 4.08)))


def _kanten(P):
    """je Kante eines Vielecks: Punkt und Normale nach außen"""
    P = np.array(P, float)
    d = np.roll(P, -1, 0) - P
    n = np.stack([d[:, 1], -d[:, 0]], -1) / np.linalg.norm(d, axis=1)[:, None]
    return P, n * np.sign((n * (P - P.mean(0))).sum(1))[:, None]


def scheibe_d(P, ax, y):
    """Abstand zum Rand einer Scheibe (innen negativ), Ecken gerundet"""
    P, n = _kanten(P)
    return smax(*[(ax - p[0]) * m[0] + (y - p[1]) * m[1] for p, m in zip(P, n)], r=0.07)


def bau_scheiben(n):
    """ebene Scheiben, etwas eingelassen in einen flachen Rahmen, der schräg auf dem Buckel ausläuft"""
    for S in SCHEIBEN:
        P, m = _kanten(S)

        def groesser(r):       # um r größer, spitze Ecken abgeschrägt
            return np.array([P[i] + r * k for i in range(4) for k in (m[i - 1], m[i])])
        # Ebene durch die Ecken, so weit angehoben, dass der Buckel nicht durchkommt (oben senkt ihn dort ab)
        M = lambda q: np.column_stack([q, np.ones(len(q))])
        e = np.linalg.lstsq(M(P), _oben(P[:, 0], P[:, 1]), rcond=None)[0]
        flaeche = lambda q: _oben(q[:, 0], q[:, 1])
        t = np.linspace(0, 1, 7)
        q = np.array([(P[0] * (1 - a) + P[1] * a) * (1 - b) + (P[3] * (1 - a) + P[2] * a) * b for a in t for b in t])
        e[2] += 0.55 * (flaeche(q) - M(q) @ e).max() + 0.012
        ring = lambda r, h: np.column_stack([groesser(r), M(groesser(r)) @ e + h])
        aussen = groesser(0.17)
        ringe = [ring(0.0, 0.0), ring(0.05, 0.0), np.column_stack([aussen, flaeche(aussen) - 0.012])]
        auf = lambda p: np.stack([p[..., 0], -p[..., 1]], -1)
        g = ring(0.0, -0.014)[::2]
        g = np.array([[g[0], g[1]], [g[3], g[2]]])
        n.gitter(g, auf(g), 'scheibe', nach=(0, 0, 1), spiegel=True)
        for a, b in zip(ringe, ringe[1:]):
            for i in range(8):
                k = np.array([[a[i], a[(i + 1) % 8]], [b[i], b[(i + 1) % 8]]])
                n.gitter(k, auf(k), 'scheibe', nach=(0, 0, 1), spiegel=True)


# ---------- Gondeln ----------
def zacken(s):
    """zwei Zacken über die Breite (s von -1 bis 1): 0 in der Kerbe, 1 an der Spitze"""
    return 1 - np.abs(np.abs(s) - 0.5) * 2


def lippe_v(s):
    return 2.3 + 0.5 * PF * 1.42 * zacken(s)


def lippe_h(s):
    return -2.1 - 0.5 * PF * 1.2 * zacken(s)


def gondel_x(s, y):
    return GONDEL + s * glatt(GONDEL_B, y)


def gondel_s(x, y):
    return (np.abs(x) - GONDEL) / glatt(GONDEL_B, y)


def gondel_z(s, y):
    """Oberseite der Gondel; am Rand taucht sie flach in den Flügel ein"""
    return _oben(gondel_x(s, y), y) + (glatt(GONDEL_H, y) + 0.03) * (1 - np.clip(np.abs(s), 0, 1) ** 3.4) ** 1.5 - 0.03


def _bogen(P):
    """Weg entlang der zweiten Richtung"""
    return np.concatenate([np.zeros((len(P), 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=-1), 1)], 1)


def bau_gondel(n):
    S = np.array([-1, -0.94, -0.86, -0.76, -0.64, -0.5, -0.32, -0.16, 0, 0.16, 0.32, 0.5, 0.64, 0.76, 0.86, 0.94, 1])
    T = np.array([0, 0.04, 0.12, 0.24, 0.38, 0.52, 0.66, 0.8, 0.92, 1])
    s, t = np.meshgrid(S, T)
    y = lippe_v(s) + (lippe_h(s) - lippe_v(s)) * t
    x = gondel_x(s, y)
    n.gitter(np.stack([x, y, gondel_z(s, y)], -1), np.stack([x - GONDEL, y], -1), 'gondel', nach=(0, 0, 1), spiegel=True)
    for vorn, kante, feld, tief, sg, dick in ((True, lippe_v, 'kanal', 1.7, 1, 0.09), (False, lippe_h, 'heiss', 1.1, -1, 0.06)):
        y = kante(S)
        x, z = gondel_x(S, y), gondel_z(S, y)
        # runde Lippe, dahinter die Decke des Kanals bis zur Rückwand
        P = np.stack([np.stack([x, y + sg * a, z - b * dick], -1) for a, b in ((0, 0), (0.035, 0.18), (0.045, 0.5), (0.03, 0.85), (0, 1.0))], 1)
        n.gitter(P, np.stack([np.broadcast_to(x[:, None], P.shape[:2]), _bogen(P)], -1), 'lippe' if vorn else 'heiss', spiegel=True)
        P = []
        for t in (0, 0.25, 0.55, 1.0):
            yy = y - sg * tief * t
            xx = gondel_x(S * (1 - 0.18 * t), yy)
            boden = oben(xx, yy)
            decke = gondel_z(S, y) - dick
            P.append(np.stack([xx, yy, decke + (boden + 0.2 * (1 - np.abs(S) ** 4) - decke) * t * t * (3 - 2 * t) * 0.8], -1))
        yy = y - sg * tief
        xx = gondel_x(S * 0.82, yy)
        P.append(np.stack([xx, yy, oben(xx, yy) - 0.05], -1))
        P = np.array(P)
        n.gitter(P, np.stack([P[..., 0], _bogen(P.transpose(1, 0, 2)).T], -1), feld, nach=(0, 0.3 * sg, -1), spiegel=True)
    # Trennblech unter dem Einlauf: gezackte Kante, darunter der Spalt für die langsame Grenzschicht
    q = S[2:-2]
    y = lippe_v(q)
    P = []
    for d, h in ((0.3, 0.075), (0.31, 0.105), (0.24, 0.125), (-0.1, 0.15), (-0.7, 0.15)):
        x = gondel_x(q, y + d)
        P.append(np.stack([x, y + d, oben(x, y + d) + h * (1 - np.abs(q) ** 6)], -1))
    P = np.array(P)
    n.gitter(P, np.stack([P[..., 0], _bogen(P.transpose(1, 0, 2)).T], -1), 'lippe', nach=(0, 0.4, 1), spiegel=True)


# ---------- Flügel und Rumpf ----------
SP = np.array([0, 0.3, 0.6, 0.9, 1.2, 1.55, 1.95, 2.35, 2.67, 2.8, 3.2, 3.75, 4.3, 4.7, 4.83, 5.25, 5.75, INNEN])
SP_U = np.array([0, 0.56, SCHACHT, 1.6, 2.1, 2.7, 3.2, 3.75, 4.3, 4.9, 5.6, INNEN])
AUSSEN = np.array([INNEN, 7.3, 8.3, 9.257, 10.4, 11.75, 12.7, 13.642, 14.6, 15.6, 16.4, 17.0])
FO = np.array([0, 0.003, 0.012, 0.03, 0.055, 0.085, 0.115, 0.145, 0.175, 0.21, 0.245, 0.285, 0.33, 0.38, 0.44, 0.5, 0.56, 0.62, 0.68, 0.74, 0.79,
               0.84, 0.88, 0.92, 0.955, 0.98, 1])
KANZEL = (5, 12, 1.55)                     # Zeilen und halbe Breite des feiner gemalten Felds um die Scheiben
BUG_O, BUG_U = 2.75, -2.9                  # Schachtöffnung in der Mitte vorn und hinten, Kanten schräg wie die Vorderkante


def schacht_v(x):
    return BUG_O - PF * np.abs(x)


def schacht_h(x):
    return BUG_U + PF * np.abs(x)


def zeilen_u(x):
    """Zeilen der Unterseite: die Schachtöffnung liegt genau auf zwei davon"""
    a = np.abs(np.asarray(x, float))
    le, te = vk(a), hk(a)
    c = vk(SCHACHT) - hk(SCHACHT)
    v = np.where(a <= SCHACHT, schacht_v(a), le - (le - te) * (vk(SCHACHT) - schacht_v(SCHACHT)) / c)
    h = np.where(a <= SCHACHT, schacht_h(a), te + (le - te) * (schacht_h(SCHACHT) - hk(SCHACHT)) / c)
    out = [le + (v - le) * f for f in (0, 0.008, 0.03, 0.08, 0.16, 0.28, 0.44, 0.62, 0.82, 1)]
    out += [v + (h - v) * f for f in (0.2, 0.4, 0.6, 0.8, 1)]
    return np.array(out + [h + (te - h) * f for f in (0.15, 0.32, 0.5, 0.7, 0.87, 1)])


def bau_flaechen(n):
    x = np.concatenate([-SP[:0:-1], SP])
    y = vk(x) + (hk(x) - vk(x)) * FO[:, None]
    X = np.broadcast_to(x, y.shape)
    P, UV = np.stack([X, y, oben(X, y)], -1), np.stack([X, -y], -1)
    r0, r1, b = KANZEL
    mitte = (np.arange(len(FO) - 1)[:, None] >= r0) & (np.arange(len(FO) - 1)[:, None] < r1) & (np.abs(x[1:] + x[:-1]) / 2 < b)
    n.gitter(P, UV, 'oben', nach=(0, 0, 1), weg=mitte)
    n.gitter(P, UV, 'kanzel', nach=(0, 0, 1), weg=~mitte)
    x = np.concatenate([-SP_U[:0:-1], SP_U])
    y = zeilen_u(x)
    X = np.broadcast_to(x, y.shape)
    offen = (np.arange(len(y) - 1)[:, None] >= 9) & (np.arange(len(y) - 1)[:, None] < 14) & (np.abs(x[1:] + x[:-1]) / 2 < SCHACHT)
    n.gitter(np.stack([X, y, unten(X, y)], -1), np.stack([X, -y], -1), 'unten', nach=(0, 0, -1), weg=offen)
    # Flügel: Textur an der Vorderkante ausgerichtet (u nach außen, v nach hinten), rechts und links eigene Felder
    X = np.broadcast_to(AUSSEN, (len(FO), len(AUSSEN)))
    y = vk(X) + (hk(X) - vk(X)) * FO[:, None]
    quer = lambda X, y: np.stack([X * CF + (NASE - y) * SF, (NASE - y) * CF - X * SF], -1)
    n.gitter(np.stack([X, y, oben(X, y)], -1), quer(X, y), 'fluegelRO', nach=(0, 0, 1), spiegel=True, links='fluegelLO')
    y = zeilen_u(AUSSEN)
    X = np.broadcast_to(AUSSEN, y.shape)
    n.gitter(np.stack([X, y, unten(X, y)], -1), quer(X, y), 'fluegelRU', nach=(0, 0, -1), spiegel=True, links='fluegelLU')
    # gespaltene Seitenruder: je eine Platte über und unter der Hinterkante, im Flug leicht aufgestellt
    x = np.array([11.85, 12.4, 13.0, 13.5])
    for z, sg in ((oben, 1), (unten, -1)):
        A, I = [], []
        for d, h in ((0.8, 0.008), (0.72, 0.02), (0.4, 0.085), (0.0, 0.17)):
            yy = hk(x) + d
            A.append(np.stack([x, yy, z(x, np.full_like(x, hk(x) + 0.8)) * (d / 0.8) + sg * h], -1))
            I.append(A[-1] - (0, 0, sg * 0.022))
        A, I = np.array(A), np.array(I)
        uv = np.stack([A[..., 0], A[..., 1] - hk(A[..., 0])], -1)
        n.gitter(A, uv, 'bremse', nach=(0, 0, sg), spiegel=True)
        n.gitter(I, uv, 'dunkel', nach=(0, 0, -sg), spiegel=True)
        n.gitter(np.array([A[-1], I[-1]]), np.array([uv[-1], uv[-1] - (0, 0.03)]), 'bremse', nach=(0, -1, 0), spiegel=True)
        for k, sx in ((0, -1), (-1, 1)):
            n.gitter(np.array([A[:, k], I[:, k]]), np.array([uv[:, k], uv[:, k] - (0.03, 0)]), 'bremse', nach=(sx, 0, 0), spiegel=True)


# ---------- Bombenschacht ----------
def bau_schacht(n):
    x = np.array([-SCHACHT, -0.56, 0, 0.56, SCHACHT])
    for kante, sg in ((schacht_v, -1), (schacht_h, 1)):
        y = kante(x)
        P = np.array([np.stack([x, y, unten(x, y)], -1), np.stack([x, y, np.full_like(x, DECKE)], -1)])
        n.gitter(P, P[..., [0, 2]], 'schott', nach=(0, sg, 0))
    y = np.linspace(schacht_v(SCHACHT), schacht_h(SCHACHT), 6)
    X = np.full_like(y, SCHACHT)
    P = np.array([np.stack([X, y, unten(X, y)], -1), np.stack([X, y, np.full_like(y, DECKE)], -1)])
    n.gitter(P, P[..., [1, 2]], 'wand', nach=(-1, 0, 0), spiegel=True)
    P = np.array([np.stack([x, k(x), np.full_like(x, DECKE)], -1) for k in (schacht_v, schacht_h)])
    n.gitter(P, P[..., :2], 'decke', nach=(0, 0, -1))
    # Spanten mit Löchern, Leitungen, Geräte
    for y in np.linspace(-1.85, 1.7, 7):
        n.kasten((SCHACHT - 0.045, y, -0.2), (0.09, 0.055, 1.68), 'spant', spiegel=True, seiten='xyY')
        n.kasten((0, y, DECKE - 0.045), (2 * SCHACHT, 0.055, 0.09), 'spant', seiten='zyY')
    for (px, pz), r, f in (((1.0, 0.42), 0.034, 'metall'), ((1.0, 0.3), 0.022, 'leitung'), ((1.0, -0.62), 0.03, 'leitung'), ((1.0, -0.74), 0.018, 'metall'),
                           ((0.72, 0.53), 0.026, 'leitung'), ((0.6, 0.545), 0.018, 'metall'), ((0.45, 0.53), 0.034, 'metall')):
        n.stab((px, 1.95, pz), (px, -2.1, pz), r, f, segs=6, spiegel=True)
    for y, z, b, h in ((1.15, -0.1, 0.42, 0.34), (-0.05, -0.18, 0.36, 0.5), (-1.25, -0.05, 0.42, 0.3)):
        n.kasten((0.99, y, z), (0.16, b, h), 'geraet', spiegel=True, seiten='xyYzZ')
    # Aufhängung: Träger mit zwei Querbalken, Haken und Stützen links und rechts der Bombe
    n.kasten((0, 0, 0.53), (0.26, 3.7, 0.18), 'traeger', seiten='xXyYz')
    for y in (-1.25, 1.25):
        n.kasten((0, y, 0.53), (2 * SCHACHT - 0.05, 0.16, 0.12), 'traeger', seiten='yYz')
    for y in (-0.62, 0.62):
        n.kasten((0, y, 0.415), (0.1, 0.14, 0.09), 'metall', seiten='xXyY')
        n.stab((0.12, y + 0.2, 0.5), (0.4, y + 0.2, 0.31), 0.03, 'metall', segs=5, spiegel=True)
        n.kasten((0.4, y + 0.2, 0.295), (0.13, 0.13, 0.035), 'metall', spiegel=True)
    # Scharnierböcke an der Öffnung
    for y in (-1.6, -0.55, 0.5, 1.55):
        n.kasten((SCHACHT - 0.05, y, -1.0), (0.08, 0.16, 0.09), 'metall', spiegel=True, seiten='xyYz')


def bau_klappen(n):
    """beide Klappen geschlossen, Außenseite genau auf der Unterseite des Rumpfs"""
    x = np.array([0.012, 0.4, 0.76, SCHACHT - 0.012])
    f = np.linspace(0, 1, 6)[:, None]
    y = (schacht_v(x) - 0.012) * (1 - f) + (schacht_h(x) + 0.012) * f
    X = np.broadcast_to(x, y.shape)
    A = np.stack([X, y, unten(X, y)], -1)
    I = A + (0, 0, 0.045)
    n.gitter(A, np.stack([X, -y], -1), 'torA', nach=(0, 0, -1), spiegel=True)
    n.gitter(I, np.stack([X, -y], -1), 'torI', nach=(0, 0, 1), spiegel=True)
    rand = lambda a, b, nach: n.gitter(np.array([a, b]), np.stack([np.stack([_bogen(a[None])[0], np.full(len(a), h)], -1) for h in (0, 0.045)]), 'torK', nach=nach, spiegel=True)
    rand(A[0], I[0], (0, 1, 0))
    rand(A[-1], I[-1], (0, -1, 0))
    rand(A[:, 0], I[:, 0], (-1, 0, 0))
    rand(A[:, -1], I[:, -1], (1, 0, 0))
    # Rippen innen
    z = float(unten(0.5, 0.0)) + 0.045
    for y in (-1.7, -0.85, 0.0, 0.85, 1.7):
        n.kasten((0.56, y, z + 0.03), (0.98, 0.05, 0.06), 'torK', spiegel=True, seiten='xXyYZ')
    n.kasten((0.56, -0.02, z + 0.025), (0.05, 3.7, 0.05), 'torK', spiegel=True, seiten='xXyYZ')


KLAPPE = ('torA', 'torI', 'torK')
MASSSTAB = {
    'oben': 1.0, 'unten': 0.8, 'fluegelRO': 0.86, 'fluegelLO': 0.86, 'fluegelRU': 0.74, 'fluegelLU': 0.74, 'kanzel': 1.9, 'scheibe': 1.9, 'gondel': 1.0, 'lippe': 0.9,
    'kanal': 0.4, 'heiss': 0.6, 'bremse': 0.9, 'schott': 0.7, 'wand': 0.7, 'decke': 0.6, 'spant': 0.4, 'leitung': 0.3, 'metall': 0.4, 'geraet': 0.8,
    'traeger': 0.6, 'torA': 0.85, 'torI': 0.8, 'torK': 0.35, 'dunkel': 0.3,
}


def _teil(n, name, material, N, wo):
    """eigenes Objekt nur aus den Flächen, für die wo(Feld, x der Mitte) stimmt; Haut und Lage bleiben gemeinsam"""
    P = np.concatenate(n.ecken)
    t = Netz()
    t.ecken, t.felder = n.ecken, n.felder
    for f, uv, feld in zip(n.flaechen, n.uv, n.feld):
        if wo(feld, float(P[f, 0].mean())):
            t.flaechen.append(f)
            t.uv.append(uv)
            t.feld.append(feld)
    o = t.objekt(name, material, N)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data)
    bm.free()
    return o


def build_bomber():
    from bomber_textur import haut
    root = empty('Bomber')
    n = Netz()
    bau_flaechen(n)
    bau_scheiben(n)
    bau_gondel(n)
    bau_schacht(n)
    bau_klappen(n)
    N = 2048
    n.packen(N, MASSSTAB)
    skin = bpy.data.materials.new('BomberSkin')
    if skin.node_tree is None:
        skin.use_nodes = True
    o = _teil(n, 'Haut', skin, N, lambda f, x: f not in KLAPPE)
    haut(n, o, skin, N)      # die Klappen gibt es hier noch nicht: sonst wäre der Schacht beim Backen dunkel
    teile = [o]
    for s, tag in ((1, 'R'), (-1, 'L')):
        g = empty('Door' + tag, (SCHACHT * s, -0.2, -1.06))
        k = _teil(n, 'DoorPanel' + tag, skin, N, lambda f, x: f in KLAPPE and x * s > 0)
        k.location = (-SCHACHT * s, 0.2, 1.06)
        k.parent = g
        teile.append(k)
    print('BOMBER Dreiecke', *(sum(len(p.vertices) - 2 for p in t.data.polygons) for t in teile))

    empty('Drop', (0, -0.2, -1.6))
    empty('EngR', (GONDEL, -2.45, 0.42))
    empty('EngL', (-GONDEL, -2.45, 0.42))
    # Positionslichter in der Vorderkante, rote Blinklichter oben und unten
    for s, tag, farbe in ((1, 'R', (0.04, 0.8, 0.15)), (-1, 'L', (0.9, 0.05, 0.03))):
        sphere('Light' + tag, 0.13, (15.9 * s, float(vk(15.9)) - 0.05, 0.02), pbr_mat('BomberLight' + tag, farbe, rough=0.4, emission=2.0), segs=8)
    rot = pbr_mat('BomberBeacon', (1.0, 0.08, 0.04), rough=0.4, emission=2.5)
    sphere('BeaconTop', 0.1, (0, -0.6, float(oben(0.0, -0.6)) + 0.02), rot, segs=8)
    sphere('BeaconBottom', 0.1, (0, 3.05, float(unten(0.0, 3.05)) - 0.02), rot, segs=8)
    parent_all(root)
    return root
