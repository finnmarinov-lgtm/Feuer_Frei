"""Kampfhubschrauber der Abschussserie nach dem AH-64D Apache Longbow (seit 27.12.2026 mit eigener Haut, Finns Wunsch: „den
Helikopter wie einen Apache“, so detailliert wie die C-130 und die F-22). Hier steht die Form, gemalt wird in apache_textur.py.

Echte Maße in Metern: Hauptrotor 14,63, Heckrotor 2,79, Rumpf 15,06 lang, Stummelflügel 5,23, Spur 2,03, Radstand 10,59,
Rotorkopf 3,86 und Radarkuppel 4,95 über dem Boden. Vorne = +Y, oben = +Z, der Mast steht bei y = 0,1, die Räder bei z = -1,36.

Zwei Fassungen aus demselben Bau: Die feine zeigt das Spiel nur ganz nah auf Hoch und Ultra, die grobe sonst überall. Beide
teilen sich EIN Material und EINE Haut (die grobe lässt Kleinteile weg und nimmt weniger Reihen, die Texturkoordinaten bleiben).
packen, Tragflächen und Netz kommen aus hercules.py.

Im Spiel gesuchte Namen (src/game/heli.js): HeliFein, HeliGrob (Rumpf), HeliGlas (Scheiben), HeliLamp (Blinklichter),
Rotor mit KopfFein, KopfGrob, RotorBlades; TailRotor mit TailBlades; Turret mit KanoneFein, KanoneGrob, Muzzle; Smoke (Rauch),
RocketL, RocketR (Mitte der Behälter vorn; die Rohre stehen in ROHRE, im Spiel in TUBES).
"""
import math
from contextlib import contextmanager
import bmesh
import bpy
import numpy as np
from lib import empty, join_meshes, parent_all, pbr_mat, sphere
from hercules import Netz, kurve, oval, tragflaeche

MAST = 0.1                                  # y des Rotormasts
KOPF = 2.5                                  # Höhe des Rotorkopfs
KANONE = (0.0, 3.3, -0.84)                  # Drehpunkt der Kanone
LAUF = -0.9                                 # Höhe des Laufs
MUENDUNG = 5.15
HECKNABE = (-0.36, -8.7, 1.6)               # Heckrotor, links an der Flosse
POD = (1.5, 1.24, -0.3)                     # Mitte des Raketenbehälters vorn
AUSSEN = 2.3                                # Träger der Lenkraketen
RAD, SPUR, ACHSE = 0.33, 1.015, 2.55        # Hauptrad: Halbmesser, halbe Spur, y
SPORN = (-8.04, -1.17, 0.19)                # Heckrad: y, z, Halbmesser

# Rumpf, rechte Hälfte quer zu Y: Oberkante, Oberkante der Avionik-Backe innen, außen, ihre Unterkante außen, Bauchkante,
# Kiel. Spalten: y | zt wt | w1 z1 | w2 z2 | w3 z3 | wb zb | zk
VORN = np.array([
    (5.34, 0.04, 0.13, 0.19, -0.02, 0.22, -0.12, 0.22, -0.32, 0.14, -0.42, -0.44),
    (5.14, 0.16, 0.22, 0.29, 0.06, 0.33, -0.07, 0.33, -0.40, 0.24, -0.52, -0.55),
    (4.94, 0.24, 0.29, 0.37, 0.12, 0.42, -0.02, 0.42, -0.45, 0.30, -0.57, -0.60),
    (4.72, 0.30, 0.35, 0.44, 0.15, 0.52, 0.01, 0.52, -0.46, 0.34, -0.59, -0.63),
    (4.45, 0.36, 0.41, 0.48, 0.17, 0.69, 0.05, 0.69, -0.46, 0.39, -0.60, -0.64),
    (4.15, 0.41, 0.45, 0.50, 0.19, 0.83, 0.07, 0.83, -0.44, 0.43, -0.60, -0.64),
    (3.20, 0.52, 0.50, 0.54, 0.21, 0.86, 0.10, 0.86, -0.42, 0.46, -0.60, -0.64),
    (2.00, 0.66, 0.53, 0.56, 0.23, 0.86, 0.11, 0.86, -0.42, 0.47, -0.60, -0.64),
    (1.30, 0.72, 0.545, 0.57, 0.24, 0.85, 0.11, 0.85, -0.42, 0.47, -0.60, -0.64),
    (0.95, 0.735, 0.55, 0.575, 0.25, 0.73, 0.10, 0.73, -0.42, 0.47, -0.60, -0.64),
])
HINTEN = np.array([
    (0.95, 1.50, 0.34, 0.575, 0.25, 0.73, 0.10, 0.73, -0.42, 0.47, -0.60, -0.64),
    (0.55, 1.61, 0.36, 0.575, 0.28, 0.60, 0.06, 0.59, -0.42, 0.46, -0.60, -0.64),
    (0.10, 1.65, 0.37, 0.57, 0.30, 0.58, 0.05, 0.57, -0.42, 0.46, -0.59, -0.63),
    (-0.60, 1.60, 0.36, 0.55, 0.32, 0.56, 0.06, 0.55, -0.40, 0.43, -0.56, -0.60),
    (-1.40, 1.44, 0.33, 0.52, 0.34, 0.52, 0.11, 0.50, -0.31, 0.38, -0.47, -0.51),
    (-2.20, 1.19, 0.28, 0.46, 0.38, 0.46, 0.20, 0.43, -0.13, 0.31, -0.28, -0.33),
    (-3.00, 0.99, 0.22, 0.37, 0.44, 0.37, 0.32, 0.34, 0.07, 0.22, -0.07, -0.12),
    (-4.20, 0.87, 0.19, 0.31, 0.46, 0.31, 0.36, 0.29, 0.15, 0.18, 0.03, -0.01),
    (-6.00, 0.74, 0.15, 0.23, 0.46, 0.23, 0.38, 0.215, 0.24, 0.13, 0.14, 0.11),
    (-7.60, 0.64, 0.11, 0.17, 0.45, 0.17, 0.39, 0.16, 0.30, 0.10, 0.22, 0.20),
    (-8.40, 0.58, 0.07, 0.11, 0.44, 0.11, 0.40, 0.10, 0.33, 0.06, 0.28, 0.26),
])
RUND = (0.035, 0.03, 0.045, 0.06, 0.06)      # Rundung der fünf Ecken
YV = (5.34, 5.24, 5.14, 5.04, 4.94, 4.83, 4.72, 4.58, 4.45, 4.3, 4.15, 3.7, 3.2, 2.6, 2.0, 1.65, 1.3, 1.12, 0.95)
YV_GROB = (0, 2, 4, 6, 8, 10, 12, 16, 18)
YH = (0.95, 0.75, 0.55, 0.1, -0.35, -0.8, -1.2, -1.6, -2.0, -2.4, -2.8, -3.2, -3.8, -4.6, -5.5, -6.5, -7.4, -8.0, -8.4)
YH_GROB = (0, 2, 3, 5, 7, 9, 11, 13, 15, 18)

# Kanzel aus ebenen Scheiben: (y, Breite und Höhe unten, Breite und Höhe oben); vorn der Schütze, dahinter höher der Pilot
KANZEL = ((4.72, 0.35, 0.31, 0.23, 0.35), (3.98, 0.465, 0.435, 0.275, 1.10), (3.02, 0.507, 0.545, 0.295, 1.20),
          (2.66, 0.518, 0.585, 0.315, 1.575), (1.35, 0.543, 0.72, 0.315, 1.61), (0.955, 0.55, 0.735, 0.31, 1.50))

# Rohre eines Behälters (19 Stück, x und z ab der Mitte, Halbmesser), in dieser Reihenfolge abgefeuert
ROHR_R = 0.034
ROHRE = [(0.0, 0.0)] + [(0.079 * math.cos(k * math.pi / 3), 0.079 * math.sin(k * math.pi / 3)) for k in range(6)] + \
        [(0.153 * math.cos(k * math.pi / 6 + math.pi / 12), 0.153 * math.sin(k * math.pi / 6 + math.pi / 12)) for k in range(12)]
POD_R, POD_L = 0.205, 1.66


def station(y):
    t = VORN if y >= 0.95 else HINTEN
    return kurve(t, y)[0]


def haelfte(y, hinten=False):
    """rechte Hälfte des Rumpfquerschnitts von oben Mitte bis unten Mitte: 17 Punkte (x, z), Ecken gerundet"""
    zt, wt, w1, z1, w2, z2, w3, z3, wb, zb, zk = kurve(HINTEN if hinten or y < 0.95 else VORN, y)[0]
    E = np.array([(0, zt), (wt, zt), (w1, z1), (w2, z2), (w3, z3), (wb, zb), (0, zk)])
    out = [E[0]]
    for i in range(1, 6):
        a, b = E[i - 1] - E[i], E[i + 1] - E[i]
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        r = min(RUND[i - 1], 0.42 * la, 0.42 * lb)
        A, B = E[i] + a / max(la, 1e-6) * r, E[i] + b / max(lb, 1e-6) * r
        out += [A, 0.25 * A + 0.5 * E[i] + 0.25 * B, B]
    return np.array(out + [E[6]])


SP_GROB = (0, 2, 5, 8, 11, 14, 16)          # Spalten der groben Fassung: je Ecke ein Punkt


class Bau(Netz):
    """Netz, das sich merkt, zu welchem beweglichen Teil eine Fläche gehört, und das je nach Fassung Reihen weglässt"""

    def __init__(self, fein, felder=None):
        super().__init__()
        self.fein, self.teil, self.teile = fein, 'rumpf', []
        self.zeilen = self.spalten = None
        self.stumm = False
        self.dreh = None
        if felder:
            self.felder = felder

    def s(self, fein, grob):
        return fein if self.fein else grob

    @contextmanager
    def nur_fein(self):
        """Kleinteile, die es in der groben Fassung nicht gibt"""
        alt, self.stumm = self.stumm, self.stumm or not self.fein
        yield
        self.stumm = alt

    @contextmanager
    def reihen(self, zeilen=None, spalten=None):
        """nur diese Zeilen und Spalten jedes Gitters"""
        alt = self.zeilen, self.spalten
        self.zeilen, self.spalten = zeilen, spalten
        yield
        self.zeilen, self.spalten = alt

    def grob(self, zeilen=None, spalten=None):
        """dasselbe, aber nur in der groben Fassung"""
        return self.reihen(*((None, None) if self.fein else (zeilen, spalten)))

    @contextmanager
    def gedreht(self, M, c):
        """alles darin um c drehen (M: 3 x 3)"""
        alt, self.dreh = self.dreh, (np.asarray(M, float), np.asarray(c, float))
        yield
        self.dreh = alt

    @contextmanager
    def bewegt(self, teil):
        alt, self.teil = self.teil, teil
        yield
        self.teil = alt

    def gitter(self, P, UV, feld, nach=None, innen=False, weg=None, spiegel=False, links=None):
        if self.stumm:
            return
        P, UV = np.asarray(P, float), np.asarray(UV, float)
        for ax, wahl in ((0, self.zeilen), (1, self.spalten)):
            if wahl is not None:
                wahl = np.unique(np.minimum(wahl, P.shape[ax] - 1))
                P, UV = np.take(P, wahl, ax), np.take(UV, wahl, ax)
                if weg is not None:                 # ein grobes Viereck fehlt, wenn sein erstes feines fehlt
                    weg = np.take(np.asarray(weg), wahl[:-1], ax)
        alt = len(self.ecken)
        super().gitter(P, UV, feld, nach=nach, innen=innen, weg=weg, spiegel=spiegel, links=links)
        if self.dreh:
            M, c = self.dreh
            for i in range(alt, len(self.ecken)):
                self.ecken[i] = (self.ecken[i] - c) @ M.T + c
        self.teile += [self.teil] * (len(self.flaechen) - len(self.teile))


def weg(P):
    """Weg entlang der ersten Richtung"""
    P = np.asarray(P, float)
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1))])


def rund(n, c, achse, prof, segs, feld, nach=None, innen=False, spiegel=False, links=None, von=0.0, bis=2 * math.pi, start=0.0, r_uv=None):
    """Drehkörper um eine Achse (0 x, 1 y, 2 z) durch c: prof = Punkte (Stelle auf der Achse, Halbmesser)"""
    A = np.array(prof, float)
    a = np.linspace(von, bis, segs + 1)
    e1, e2 = ((1, 2), (2, 0), (0, 1))[achse]
    P = np.zeros((len(A), segs + 1, 3))
    P[..., achse] = A[:, :1]
    P[..., e1], P[..., e2] = A[:, 1:] * np.cos(a + start), A[:, 1:] * np.sin(a + start)
    UV = np.zeros((len(A), segs + 1, 2))
    UV[..., 0], UV[..., 1] = weg(A)[:, None], (a - von) * (r_uv or A[:, 1].max())
    n.gitter(P + np.asarray(c, float), UV, feld, nach=nach, innen=innen, spiegel=spiegel, links=links)


def kugel(n, c, r, segs, reihen, feld, spiegel=False, az=(0, 2 * math.pi), hoch=(-math.pi / 2, math.pi / 2)):
    """Kugel oder Ausschnitt davon (Halbmesser je Achse), Winkel ab +X"""
    a, b = np.linspace(*az, segs + 1), np.linspace(*hoch, reihen + 1)
    P = np.stack([np.cos(b)[:, None] * np.cos(a), np.cos(b)[:, None] * np.sin(a), np.broadcast_to(np.sin(b)[:, None], (reihen + 1, segs + 1))], -1)
    UV = np.stack(np.broadcast_arrays((b * r[2])[:, None], (a * r[0])[None]), -1)
    n.gitter(P * r + np.asarray(c, float), UV, feld, nach=None, spiegel=spiegel)


def zug(n, pts, segs, feld, quer=(1, 0, 0), form=2.0, innen=False, spiegel=False, links=None, kappen=''):
    """Schlauch entlang von Punkten (Ort, halbe Breite, halbe Höhe): die Breite liegt in Richtung quer. kappen: a Anfang, e Ende"""
    C = np.array([p[0] for p in pts], float)
    T = np.gradient(C, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    q = np.asarray(quer, float)
    a = np.linspace(0, 2 * math.pi, segs + 1)
    P = np.zeros((len(pts), segs + 1, 3))
    umf = max(math.pi * (p[1] + p[2]) for p in pts)
    for i, (c, t, (_, rb, rh)) in enumerate(zip(C, T, pts)):
        s = q - t * (q @ t)
        s /= np.linalg.norm(s)
        u, v = oval(a, 0.0, rb, rh, form)
        P[i] = c + u[:, None] * s + v[:, None] * np.cross(s, t)
    UV = np.stack(np.broadcast_arrays(weg(C)[:, None], (a / (2 * math.pi) * umf)[None]), -1)
    n.gitter(P, UV, feld, innen=innen, spiegel=spiegel, links=links)
    for wo, i, s in (('a', 0, -1), ('e', -1, 1)):
        if wo in kappen:
            K = np.array([P[i], np.broadcast_to(C[i], P[i].shape)])
            U = np.array([UV[i], UV[i] - (s * 0.02, 0)])
            n.gitter(K, U, feld, nach=T[i] * s, spiegel=spiegel, links=links)
    return P


def platte(n, umriss, dick, feld, ebene='yz', bei=0.0, spiegel=False, links=None):
    """flaches Teil: Umriss (konvex) in einer Ebene, dick quer dazu; die Kante übernimmt die Farbe des Rands"""
    U = np.array(umriss, float)
    ax = {'yz': 0, 'xz': 1, 'xy': 2}[ebene]
    o = [k for k in range(3) if k != ax]
    R = np.concatenate([U, U[:1]])
    M = np.broadcast_to(U.mean(0), R.shape)

    def raum(q, h):
        P = np.zeros(q.shape[:-1] + (3,))
        P[..., o[0]], P[..., o[1]], P[..., ax] = q[..., 0], q[..., 1], bei + h
        return P
    for s in (1, -1):
        w = np.zeros(3)
        w[ax] = s
        q = np.array([R, M])
        n.gitter(raum(q, s * dick / 2), q, feld, nach=w, spiegel=spiegel, links=links)
    n.gitter(np.array([raum(R, -dick / 2), raum(R, dick / 2)]), np.array([R, R * 0.999]), feld, spiegel=spiegel, links=links)


# ---------- Rumpf ----------
def bau_rumpf(n):
    for tab, ys, felder, zeilen in ((VORN, YV, ('bugR', 'bugL'), YV_GROB), (HINTEN, YH, ('heckR', 'heckL'), YH_GROB)):
        H = [haelfte(y, tab is HINTEN) for y in ys]
        P = np.array([np.column_stack([h[:, 0], np.full(17, y), h[:, 1]]) for y, h in zip(ys, H)])
        V = np.array([weg(h) for h in H])
        UV = np.stack(np.broadcast_arrays(np.array(ys)[:, None], V), -1)
        offen = np.zeros((len(ys) - 1, 16), bool)
        if tab is VORN:
            offen[:, :2] = (np.array(ys)[:-1] <= 4.73)[:, None]     # über der Kanzel ist der Rumpf offen
        # dieselbe Richtung für alle Flächen: vom Rumpfinneren weg
        with n.grob(zeilen, SP_GROB):
            n.gitter(P, UV, felder[0], weg=offen, nach=None, spiegel=True, links=felder[1])
    # Bugspitze und Heck schließen
    for y, h, s in ((YV[0], haelfte(YV[0]), 1), (YH[-1], haelfte(YH[-1], True), -1)):
        P = np.column_stack([h[:, 0], np.full(17, y), h[:, 1]])
        M = np.column_stack([np.zeros(17), np.full(17, y), h[:, 1]])
        n.gitter(np.array([P, M]), np.array([P, M])[..., [0, 2]], 'blech', nach=(0, s, 0), spiegel=True)


# ---------- Kanzel ----------
def kanzel_bei(y):
    return [float(np.interp(-y, [-k[0] for k in KANZEL], [k[i] for k in KANZEL])) for i in range(1, 5)]


def bau_rahmen(n):
    seg = n.s(4, 3)
    for i, (y, xb, zb, xt, zt) in enumerate(KANZEL):
        dick = 0.036 if i in (2, 3) else 0.026
        a, b = (xb, y, zb), (xt, y, zt)
        if i < 5:
            n.stab(a, b, dick, 'rahmen', segs=seg, spiegel=True)
        n.stab((-xt, y, zt), (xt, y, zt), dick, 'rahmen', segs=seg)
        with n.nur_fein():
            n.kasten((xt - 0.004, y, zt - 0.004), (0.042, 0.042, 0.042), 'rahmen', spiegel=True)      # Knoten: schließt die Stoßstellen
            if i in (0, 5):
                n.kasten((xb - 0.004, y, zb - 0.004), (0.046, 0.046, 0.046), 'rahmen', spiegel=True)
        if i:
            y0, xb0, zb0, xt0, zt0 = KANZEL[i - 1]
            n.stab((xt0, y0, zt0), (xt, y, zt), 0.024, 'rahmen', segs=seg, spiegel=True)
            n.stab((xb0, y0, zb0), (xb, y, zb), 0.03, 'rahmen', segs=seg, spiegel=True)
    with n.nur_fein():
        # Mittelholm im Dach des Piloten, Griffe und Scharniere rechts, Scheibenwischer
        xb, zb, xt, zt = kanzel_bei(2.0)
        n.stab((xb, 2.0, zb), (xt, 2.0, zt), 0.016, 'rahmen', segs=4, spiegel=True)
        for y in (3.5, 1.95):
            xb, zb, xt, zt = kanzel_bei(y)
            n.kasten((xt + 0.012, y, zt + 0.012), (0.03, 0.12, 0.03), 'metall')
            n.kasten((-xb - 0.02, y, zb + 0.03), (0.03, 0.1, 0.035), 'metall')
        n.stab((0.05, 4.68, 0.40), (0.14, 4.2, 0.93), 0.008, 'gummi', segs=4)
        n.stab((0.05, 2.99, 1.25), (0.15, 2.72, 1.53), 0.008, 'gummi', segs=4)


def bau_glas():
    """ebene Scheiben als eigenes, durchsichtiges Netz"""
    bm = bmesh.new()

    def scheibe(*p):
        f = bm.faces.new([bm.verts.new(q) for q in p])
        f.normal_update()
        m = sum((np.array(q) for q in p), np.zeros(3)) / len(p)
        if np.dot(np.array(f.normal), m - (0, m[1], 0.4)) < 0:
            f.normal_flip()
    for (y0, xb0, zb0, xt0, zt0), (y1, xb1, zb1, xt1, zt1) in zip(KANZEL, KANZEL[1:]):
        for s in (1, -1):
            scheibe((xb0 * s, y0, zb0), (xt0 * s, y0, zt0), (xt1 * s, y1, zt1), (xb1 * s, y1, zb1))
        scheibe((-xt0, y0, zt0), (xt0, y0, zt0), (xt1, y1, zt1), (-xt1, y1, zt1))
    me = bpy.data.meshes.new('HeliGlas')
    bm.to_mesh(me)
    bm.free()
    me.materials.append(pbr_mat('HeliGlas', (0.05, 0.065, 0.06), rough=0.06, metal=0.6))
    o = bpy.data.objects.new('HeliGlas', me)
    bpy.context.scene.collection.objects.link(o)
    return o


VB, HB = -0.2, 0.17                         # Boden vorn (Schütze) und hinten (Pilot)


def bau_cockpit(n):
    # Wanne: Wände vom Süllrand zum Boden, Böden, Wand zwischen den Plätzen
    for ys, boden in (((4.62, 4.2, 3.6, 2.98), VB), ((2.98, 2.4, 1.6, 0.96), HB)):
        P = []
        for y in ys:
            xb, zb, _, _ = kanzel_bei(y)
            P.append([(xb, y, zb), (xb - 0.05, y, zb + 0.004), (xb - 0.055, y, zb - 0.05), (0.41, y, boden)])
        P = np.array(P)
        UV = np.stack(np.broadcast_arrays(P[..., 1], np.array([weg(p) for p in P])), -1)
        n.gitter(P, UV, 'wanne', nach=(-1, 0, 0.4), spiegel=True)
        x = np.array([-0.41, 0.41])
        P = np.array([[(q, ys[0], boden), (q, ys[-1], boden)] for q in x])
        n.gitter(P, P[..., :2], 'boden', nach=(0, 0, 1))
    P = np.array([[(x, 2.98, z) for x in (-0.5, 0.5)] for z in (VB, 0.62)])
    n.gitter(P, P[..., [0, 2]], 'schott', nach=(0, 1, 0))
    # Rückwand hinter dem Piloten bis hinauf zum Triebwerksdeck
    h = haelfte(0.95, True)[:5]
    P = np.array([np.column_stack([h[:, 0], np.full(5, 0.94), h[:, 1]]), np.column_stack([h[:, 0], np.full(5, 0.94), np.full(5, HB)])])
    n.gitter(P, P[..., [0, 2]], 'schott', nach=(0, 1, 0), spiegel=True)
    # Blenden über den Gerätebrettern, Gerätebretter
    for feld, kante, unten in (('brettV', ((4.70, 0.31, 0.33), (4.42, 0.47, 0.37), (4.14, 0.62, 0.35), (4.11, 0.585, 0.35)), 0.02),
                               ('brettH', ((2.96, 1.03, 0.27), (2.75, 1.1, 0.3), (2.53, 1.09, 0.31), (2.5, 1.05, 0.31)), 0.5)):
        P = np.array([[(x, y, z) for x in (-b, b)] for y, z, b in kante])
        n.gitter(P, np.stack([P[..., 0], P[..., 1]], -1), 'blende', nach=(0, 0, 1))
        y, z, b = kante[-1]
        P = np.array([[(x, y + 0.02, z), (x, y + 0.05, unten)] for x in (-b, b)])
        n.gitter(P, P[..., [0, 2]], feld, nach=(0, -1, 0))
        with n.nur_fein():
            # Seiten unter der Blende
            P = np.array([[(b, yy, zz), (b, yy, unten)] for yy, zz, _ in kante[1:]])
            n.gitter(P, P[..., [1, 2]], 'blende', nach=(1, 0, 0), spiegel=True)
    with n.nur_fein():
        # Zieloptik des Schützen: Säule mit Bildschirm und zwei Handgriffen; Steuerknüppel und Blattverstellhebel
        n.kasten((0, 4.04, 0.42), (0.2, 0.1, 0.16), 'geraet', uvs={'y': 'schirm'})
        n.kasten((0, 4.07, 0.2), (0.12, 0.08, 0.3), 'geraet')
        n.stab((0.15, 4.03, 0.42), (0.15, 3.96, 0.33), 0.018, 'gummi', segs=6, spiegel=True)
        n.stab((0.1, 4.05, 0.42), (0.15, 4.03, 0.42), 0.012, 'metall', segs=5, spiegel=True)
        n.stab((0, 2.38, HB), (0, 2.3, HB + 0.42), 0.014, 'metall', segs=6)
        n.stab((0, 2.3, HB + 0.4), (0, 2.28, HB + 0.54), 0.024, 'gummi', segs=6)
        n.stab((-0.31, 1.9, HB + 0.3), (-0.31, 2.2, HB + 0.42), 0.014, 'metall', segs=6)
        n.stab((-0.31, 2.17, HB + 0.41), (-0.31, 2.3, HB + 0.46), 0.022, 'gummi', segs=6)
        for y0, y1, z in ((4.05, 3.15, 0.30), (2.45, 1.2, 0.5)):       # Seitenkonsolen
            n.kasten((0.4, (y0 + y1) / 2, z - 0.1), (0.13, y0 - y1, 0.22), 'geraet', uvs={'Z': 'konsole'}, spiegel=True, seiten='xYyZ')
    for y, z in ((3.42, 0.1), (1.8, 0.5)):
        bau_sitz(n, y, z)
        bau_mensch(n, y, z + 0.03)


def bau_sitz(n, y, z):
    n.kasten((0, y + 0.02, z - 0.05), (0.44, 0.46, 0.1), 'sitz', seiten='xXYZ')
    n.kasten((0, y - 0.25, z + 0.33), (0.46, 0.06, 0.74), 'sitz', dreh=0.1, uvs={'y': 'panzer'}, seiten='xXyYZ')
    with n.nur_fein():
        n.kasten((0, y - 0.25, z + 0.76), (0.24, 0.07, 0.18), 'sitz', dreh=0.1)
        # gepanzerte Seitenflügel
        platte(n, ((y - 0.27, z - 0.02), (y + 0.12, z - 0.02), (y + 0.06, z + 0.32), (y - 0.13, z + 0.52), (y - 0.3, z + 0.52)), 0.025, 'panzer', bei=0.25, spiegel=True)


def bau_mensch(n, y, z):
    """Besatzung mit Helm und Visier, Hände am Steuer"""
    zug(n, [((0, y - 0.02, z), 0.17, 0.115), ((0, y - 0.05, z + 0.22), 0.175, 0.125), ((0, y - 0.08, z + 0.42), 0.205, 0.135),
            ((0, y - 0.08, z + 0.54), 0.19, 0.11), ((0, y - 0.06, z + 0.6), 0.09, 0.075), ((0, y - 0.05, z + 0.68), 0.065, 0.07)],
        n.s(12, 7), 'weste', form=2.4)
    k = (0, y - 0.02, z + 0.8)
    kugel(n, k, (0.125, 0.145, 0.145), n.s(14, 8), n.s(8, 4), 'helm')
    kugel(n, (0, y - 0.012, z + 0.79), (0.128, 0.147, 0.135), n.s(8, 4), n.s(3, 2), 'visier', az=(math.radians(18), math.radians(162)), hoch=(-0.5, 0.42))
    arme = n.s(8, 4)
    for s in (1, -1):
        vor = 0.42 if s > 0 else 0.36
        hand = (0.13 * s if s > 0 else -0.27, y + vor, z + 0.3)
        ell = (0.3 * s, y + 0.1, z + 0.24)
        sch = (0.21 * s, y - 0.07, z + 0.5)
        zug(n, [(sch, 0.06, 0.06), (tuple((np.array(sch) + ell) / 2), 0.055, 0.055), (ell, 0.045, 0.045), (tuple((np.array(ell) + hand) / 2), 0.045, 0.045), (hand, 0.033, 0.033)],
            arme, 'kombi', quer=(0, 0.3, 1), kappen='a')
        with n.nur_fein():
            kugel(n, hand, (0.042, 0.055, 0.045), 8, 4, 'gummi')
        knie = (0.15 * s, y + 0.44, z + 0.17)
        fuss = (0.13 * s, y + 0.66, z - 0.2)
        zug(n, [((0.09 * s, y, z + 0.05), 0.085, 0.08), (tuple((np.array((0.09 * s, y, z + 0.05)) + knie) / 2), 0.082, 0.075), (knie, 0.066, 0.066), (fuss, 0.05, 0.05)],
            arme, 'kombi', quer=(1, 0, 0), kappen='')
        with n.nur_fein():
            n.kasten((0.13 * s, y + 0.71, z - 0.25), (0.09, 0.24, 0.08), 'gummi', dreh=0.35)
    with n.nur_fein():
        # Anzeige vor dem rechten Auge und Mikrofon
        n.stab((0.125, y + 0.03, z + 0.76), (0.075, y + 0.145, z + 0.77), 0.012, 'geraet', segs=5)
        n.kasten((0.055, y + 0.155, z + 0.785), (0.05, 0.035, 0.05), 'geraet')
        n.stab((-0.11, y + 0.05, z + 0.71), (-0.02, y + 0.14, z + 0.69), 0.006, 'gummi', segs=4)


# ---------- Nase: Zieloptik (unten) und Nachtsicht des Piloten (oben) ----------
def bau_nase(n):
    y, z = 5.5, -0.3
    rund(n, (0, y, 0), 2, ((0.0, 0.0), (0.0, 0.13), (-0.03, 0.17), (-0.52, 0.17), (-0.56, 0.14), (-0.575, 0.0)), n.s(14, 8), 'optik')
    for s, feld in ((1, 'optikR'), (-1, 'optikL')):
        A = [(0.1 * s, 0.0), (0.1 * s, 0.235), (0.13 * s, 0.25), (0.37 * s, 0.25), (0.415 * s, 0.215), (0.43 * s, 0.14), (0.43 * s, 0.0)]
        rund(n, (0, y + 0.02, z), 0, A, n.s(16, 9), 'optik')
        # Fensterkasten vor der Trommel
        n.kasten((0.258 * s, y + 0.2, z), (0.25, 0.16, 0.3), 'optik', uvs={'Y': feld}, seiten='xXzZY')
        with n.nur_fein():
            for dx, dz, b, h in ((0, 0.155, 0.28, 0.022), (0, -0.155, 0.28, 0.022), (0.13, 0, 0.022, 0.29), (-0.13, 0, 0.022, 0.29)):
                n.kasten(((0.258 + dx) * s, y + 0.275, z + dz), (b, 0.035, h), 'optik', seiten='xXYzZ')
    # Nachtsicht: kleiner Drehturm mit einem Fenster
    rund(n, (0, 5.28, 0), 2, ((0.02, 0.16), (0.1, 0.16), (0.12, 0.135), (0.2, 0.135), (0.245, 0.105), (0.262, 0.0)), n.s(14, 8), 'optik')
    n.kasten((0, 5.4, 0.165), (0.15, 0.07, 0.12), 'optik', uvs={'Y': 'nacht'}, seiten='xXzZY')


# ---------- Triebwerke ----------
GONDEL = ((1.0, 0.98, 0.26, 0.26, 2.0), (0.95, 0.98, 0.31, 0.32, 2.4), (0.8, 0.985, 0.355, 0.385, 2.9), (0.3, 0.99, 0.37, 0.40, 3.3),
          (-0.9, 1.0, 0.37, 0.40, 3.3), (-1.45, 1.0, 0.34, 0.37, 3.2), (-1.8, 1.0, 0.30, 0.32, 3.0))
GX = 0.93
AUSLASS = (((0.95, -1.74, 1.0), 0.29, 0.31), ((0.965, -2.0, 1.025), 0.285, 0.285), ((0.99, -2.23, 1.1), 0.285, 0.25), ((1.03, -2.41, 1.24), 0.29, 0.22),
           ((1.07, -2.51, 1.42), 0.30, 0.2), ((1.09, -2.55, 1.6), 0.305, 0.195))


def bau_triebwerk(n):
    ys = n.s((1.0, 0.975, 0.93, 0.8, 0.3, -0.9, -1.25, -1.55, -1.8), (1.0, 0.8, 0.3, -0.9, -1.8))
    n.rohr(GONDEL, ys, n.s(22, 10), 'gondel', x0=GX, spiegel=True)
    c = (GX, 0, 0.98)
    # Einlauf: runde Lippe, dunkler Kanal, davor die Verkleidung des Getriebes
    rund(n, c, 1, ((1.0, 0.26), (1.03, 0.25), (1.04, 0.235), (1.03, 0.22), (1.0, 0.21)), n.s(18, 10), 'lippe', nach=(0, 1, 0), spiegel=True)
    rund(n, c, 1, ((1.0, 0.21), (0.55, 0.19), (0.55, 0.0)), n.s(16, 8), 'kanal', innen=True, spiegel=True)
    rund(n, c, 1, ((0.56, 0.1), (0.92, 0.095), (1.04, 0.08), (1.1, 0.045), (1.12, 0.0)), n.s(12, 6), 'blech', spiegel=True)
    with n.nur_fein():
        for k in range(3):
            a = math.pi / 2 + k * 2 * math.pi / 3
            n.stab((GX + 0.1 * math.cos(a), 0.86, 0.98 + 0.1 * math.sin(a)), (GX + 0.215 * math.cos(a), 0.86, 0.98 + 0.215 * math.sin(a)), 0.016, 'blech', segs=4, spiegel=True)
    # Brandschott zwischen Gondel und Rumpf
    n.kasten((0.5, -0.42, 1.0), (0.32, 2.3, 0.52), 'blech', spiegel=True, seiten='yYzZ')
    # Auslass: Kanal, der nach oben und außen abbiegt, innen heiß und dunkel, zwei Leitbleche
    zeilen = n.s(None, (0, 2, 4, 5))
    P = [AUSLASS[i] for i in zeilen] if zeilen else AUSLASS
    zug(n, P, n.s(16, 8), 'auslass', form=3.2, spiegel=True)
    e = np.array(AUSLASS[-1][0])
    innen = [(tuple(e + (0, 0, 0.0)), 0.305, 0.195), (tuple(e + (0, -0.003, 0.012)), 0.29, 0.18), (tuple(e - (0.0, 0.0, 0.0)), 0.275, 0.165)]
    rim = [zug_ring(n, *q, form=3.2, segs=n.s(16, 8)) for q in innen]
    tief = [((1.07, -2.51, 1.42), 0.268, 0.165), ((1.03, -2.41, 1.24), 0.26, 0.18), ((1.0, -2.26, 1.12), 0.12, 0.1)]
    rim += [zug_ring(n, *q, form=3.2, segs=n.s(16, 8)) for q in tief]
    R = np.array(rim)
    UV = np.stack(np.broadcast_arrays(weg(R[:, 0])[:, None], np.linspace(0, 1.5, R.shape[1])[None]), -1)
    n.gitter(R, UV, 'heiss', innen=True, spiegel=True)
    with n.nur_fein():
        for k in (-0.1, 0.1):
            n.kasten((1.08 + k, -2.52, 1.47), (0.012, 0.33, 0.2), 'heiss', dreh=-0.2, spiegel=True)


def zug_ring(n, c, rb, rh, form=2.0, segs=16):
    """einzelner Querschnitt des Auslasses quer zu dessen Mittellinie"""
    C = np.array([p[0] for p in AUSLASS], float)
    i = int(np.argmin(np.linalg.norm(C - np.array(c), axis=1)))
    t = np.gradient(C, axis=0)[i]
    t /= np.linalg.norm(t)
    s = np.array((1.0, 0, 0)) - t * t[0]
    s /= np.linalg.norm(s)
    u, v = oval(np.linspace(0, 2 * math.pi, segs + 1), 0.0, rb, rh, form)
    return np.array(c) + u[:, None] * s + v[:, None] * np.cross(s, t)


# ---------- Stummelflügel mit Waffen ----------
FLUEGEL = ((0.5, 1.0, -0.14, 0.27, 0.19), (0.75, 0.97, -0.12, 0.262, 0.175), (2.5, 0.86, 0.02, 0.21, 0.115), (2.58, 0.83, 0.04, 0.208, 0.1), (2.615, 0.75, 0.1, 0.207, 0.06))


def bau_fluegel(n):
    with n.grob(spalten=(0, 2, 4, 6, 9, 12)):
        tragflaeche(n, FLUEGEL if n.fein else (FLUEGEL[0], FLUEGEL[2], FLUEGEL[4]), ('fluegelO', 'fluegelU'))
    for x, z in ((POD[0], 0.17), (AUSSEN, 0.155)):
        platte(n, ((0.98, z - 0.02), (0.86, z + 0.04), (0.0, z + 0.04), (-0.12, z - 0.06), (0.02, z - 0.2), (0.82, z - 0.2), (0.96, z - 0.12)), 0.085, 'pylon', bei=x, spiegel=True)
    bau_behaelter(n)
    bau_lenkraketen(n)


def bau_behaelter(n):
    """Raketenbehälter mit 19 einzeln offenen Rohren"""
    x, y, z = POD
    seg = n.s(20, 10)
    rund(n, (x, 0, z), 1, ((y - POD_L, 0.17), (y - POD_L + 0.02, 0.185), (y - POD_L + 0.18, POD_R), (y - 0.03, POD_R), (y, POD_R - 0.008)), seg, 'behaelter', spiegel=True, start=math.pi / 2)
    rund(n, (x, 0, z), 1, ((y, POD_R - 0.008), (y - 0.025, POD_R - 0.02), (y - 0.025, 0.0)), seg, 'rohrplatte', nach=(0, 1, 0), spiegel=True, start=math.pi / 2, r_uv=0.19)
    rund(n, (x, 0, z), 1, ((y - POD_L, 0.17), (y - POD_L + 0.02, 0.16), (y - POD_L + 0.02, 0.0)), seg, 'rohrheck', nach=(0, -1, 0), spiegel=True, start=math.pi / 2, r_uv=0.17)
    with n.nur_fein():
        for a, b in ROHRE:
            c = (x + a, 0, z + b)
            rund(n, c, 1, ((y - 0.021, ROHR_R), (y - 0.16, 0)), 8, 'rohr', nach=(0, 1, 0), spiegel=True)
        for q in (0.24, 0.62):                                        # Aufhängungen
            n.kasten((x, q, z + 0.235), (0.07, 0.09, 0.09), 'metall', spiegel=True, seiten='xXyY')


LENK = ((-0.135, -0.24), (0.135, -0.24), (-0.135, -0.5), (0.135, -0.5))


def bau_lenkraketen(n):
    """Träger mit vier Schienen und vier Lenkraketen (1,63 m lang, 18 cm dick) mit Suchkopf und Flossen"""
    x = AUSSEN
    platte(n, ((0.98, -0.12), (1.02, -0.3), (0.95, -0.56), (-0.32, -0.56), (-0.38, -0.3), (-0.3, -0.05), (0.86, -0.05)), 0.07, 'pylon', bei=x, spiegel=True)
    r = 0.089
    for dx, z in LENK:
        s = 1 if dx > 0 else -1
        with n.nur_fein():
            n.kasten((x + s * 0.045, 0.33, z), (0.05, 1.32, 0.05), 'metall', spiegel=True, seiten='yYzZ')
        prof = ((-0.43, 0.0), (-0.43, 0.07), (-0.4, r), (0.98, r), (1.02, r), (1.1, r * 0.92), (1.16, r * 0.72), (1.195, r * 0.4), (1.205, 0.0))
        rund(n, (x + dx, 0, z), 1, prof[:4] + prof[5:] if n.fein else prof[1:4] + prof[5:7] + prof[8:], n.s(12, 7), 'lenkrakete', spiegel=True)
        with n.nur_fein():
            for c in (x + dx, -x - dx):                                # Flossen: vorn kleine, hinten große, über Kreuz
                for k in range(4):
                    a = math.pi / 4 + k * math.pi / 2
                    with n.gedreht(((math.cos(a), 0, -math.sin(a)), (0, 1, 0), (math.sin(a), 0, math.cos(a))), (c, 0, z)):
                        for ya, yb, h, d in ((-0.42, -0.2, 0.1, 0.05), (0.62, 0.72, 0.055, 0.03)):
                            for s in (1, -1):
                                P = np.array([[(c + s * 0.006, ya, z + r * 0.9), (c + s * 0.006, yb, z + r * 0.9)], [(c, ya, z + r + h), (c, yb - d, z + r + h)]])
                                n.gitter(P, P[..., 1:], 'flosse', nach=(s, 0, 0))


# ---------- Kanone ----------
def bau_kanone(n):
    x, y, z = KANONE
    # Drehkranz am Rumpf: bleibt stehen
    rund(n, (0, y, 0), 2, ((-0.6, 0.36), (-0.65, 0.36), (-0.69, 0.32), (-0.705, 0.2), (-0.705, 0.0)), n.s(18, 9), 'kranz')
    with n.bewegt('kanone'):
        rund(n, (0, y, z), 0, ((-0.17, 0.0), (-0.17, 0.09), (-0.15, 0.12), (0.15, 0.12), (0.17, 0.09), (0.17, 0.0)), n.s(14, 7), 'waffe')
        n.kasten((0, y - 0.02, LAUF), (0.16, 0.72, 0.17), 'verschluss', uvs={'y': 'waffe', 'Y': 'waffe'})
        n.kasten((0, y + 0.42, LAUF), (0.2, 0.2, 0.19), 'verschluss', uvs={'y': 'waffe', 'Y': 'waffe'})
        m = MUENDUNG
        lauf = ((y + 0.5, 0.0), (y + 0.5, 0.07), (y + 0.74, 0.066), (y + 0.76, 0.048), (y + 1.1, 0.044), (m - 0.27, 0.037), (m - 0.26, 0.05), (m - 0.02, 0.053), (m, 0.046), (m, 0.02), (m - 0.2, 0.018))
        rund(n, (0, 0, LAUF), 1, lauf if n.fein else tuple(lauf[i] for i in (1, 3, 5, 6, 8)) + ((m, 0.0),), n.s(14, 6), 'lauf')
        with n.nur_fein():
            # Rücklaufdämpfer, Antriebsmotor, Bügel, Munitionszuführung aus Gliedern
            for s in (1, -1):
                rund(n, (0.085 * s, 0, LAUF - 0.02), 1, ((y + 0.4, 0.0), (y + 0.4, 0.034), (y + 0.7, 0.034), (y + 0.71, 0.018), (y + 0.86, 0.018)), 6, 'metall')
            rund(n, (0.13, 0, LAUF + 0.03), 1, ((y - 0.32, 0.0), (y - 0.32, 0.05), (y - 0.3, 0.058), (y + 0.06, 0.058), (y + 0.08, 0.05), (y + 0.08, 0.0)), 9, 'waffe')
            n.kasten((0, y - 0.42, LAUF), (0.12, 0.1, 0.12), 'waffe')
            rund(n, (0, 0, LAUF), 1, ((y + 0.9, 0.044), (y + 0.902, 0.058), (y + 0.938, 0.058), (y + 0.94, 0.044)), 10, 'metall')
        gurt = [((-0.12, y - 0.02, -0.62), 0.12, 0.045), ((-0.2, y - 0.02, -0.68), 0.12, 0.045), ((-0.235, y - 0.02, -0.78), 0.12, 0.045), ((-0.2, y - 0.02, -0.88), 0.12, 0.045), ((-0.09, y - 0.02, -0.92), 0.12, 0.045)]
        zug(n, gurt if n.fein else gurt[::2], n.s(10, 4), 'gurt', quer=(0, 1, 0), form=4)


# ---------- Fahrwerk ----------
def bau_rad(n, c, r, b, spiegel):
    """Reifen mit Rillen und Felge, Achse quer"""
    x, y, z = c
    h = b / 2
    prof = ((x - h * 0.9, r * 0.55), (x - h, r * 0.72), (x - h * 0.86, r * 0.93), (x - h * 0.45, r), (x + h * 0.45, r), (x + h * 0.86, r * 0.93), (x + h, r * 0.72), (x + h * 0.9, r * 0.55))
    rund(n, (0, y, z), 0, prof if n.fein else (prof[0], prof[2], prof[5], prof[7]), n.s(20, 10), 'reifen', spiegel=spiegel, r_uv=0.33)
    for s in ((1,) if spiegel else (1, -1)):         # innen verdeckt die Schwinge die Felge
        rund(n, (0, y, z), 0, ((x + s * h * 0.9, r * 0.55), (x + s * h * 0.55, r * 0.5), (x + s * h * 0.6, r * 0.22), (x + s * h * 0.95, r * 0.18), (x + s * h * 0.95, 0.0)), n.s(12, 7), 'felge',
             nach=(s, 0, 0), spiegel=spiegel, r_uv=0.18)


def bau_fahrwerk(n):
    a = (SPUR, ACHSE, RAD - 1.36)
    bau_rad(n, a, RAD, 0.21, True)
    seg = n.s(10, 5)
    # Schwinge nach hinten, Federbein nach oben zum Rumpf
    zug(n, [((0.6, 3.22, -0.5), 0.075, 0.09), ((0.72, 2.98, -0.68), 0.07, 0.08), ((0.86, 2.68, -0.95), 0.06, 0.07), ((0.87, 2.53, -1.03), 0.055, 0.06)], seg, 'bein', spiegel=True, kappen='e')
    n.stab((0.62, 3.2, -0.5), (0.3, 3.2, -0.52), 0.07, 'metall', segs=seg, spiegel=True)
    n.stab((0.84, 2.55, -1.03), (0.95, 2.55, -1.03), 0.05, 'metall', segs=seg, spiegel=True)
    n.stab((0.83, 2.24, 0.02), (0.845, 2.42, -0.6), 0.062, 'bein', segs=seg, spiegel=True)
    n.stab((0.845, 2.42, -0.6), (0.85, 2.52, -0.98), 0.036, 'chrom', segs=seg, spiegel=True)
    with n.nur_fein():
        rund(n, (0, ACHSE, a[2]), 0, ((0.9, 0.0), (0.9, 0.17), (0.94, 0.19)), 10, 'metall', spiegel=True)                       # Bremse
        n.stab((0.78, 2.76, -0.86), (0.84, 2.36, -0.5), 0.012, 'gummi', segs=5, spiegel=True)                                      # Bremsleitung
        for p, q in (((0.845, 2.42, -0.62), (0.9, 2.62, -0.78)), ((0.9, 2.62, -0.78), (0.87, 2.6, -0.96))):
            n.stab(p, q, 0.02, 'bein', segs=5, spiegel=True)
        n.kasten((0.62, 3.2, -0.5), (0.08, 0.26, 0.24), 'metall', spiegel=True)
    # Heckrad: zwei Lenker, Federbein, Gabel
    y, z, r = SPORN
    bau_rad(n, (0, y, z), r, 0.12, False)
    zug(n, [((0, -7.5, 0.18), 0.05, 0.06), ((0, -7.72, -0.3), 0.045, 0.055), ((0, y + 0.1, -0.86), 0.05, 0.05), ((0, y + 0.02, -0.95), 0.085, 0.045)], seg, 'bein', kappen='e')
    n.stab((0, -8.18, 0.24), (0, -8.02, -0.3), 0.05, 'bein', segs=seg)
    n.stab((0, -8.02, -0.3), (0, -7.92, -0.82), 0.03, 'chrom', segs=seg)
    n.stab((0.09, y + 0.02, -0.93), (0.085, y, z), 0.022, 'metall', segs=n.s(6, 4), spiegel=True)
    with n.nur_fein():
        n.stab((-0.11, y, z), (0.11, y, z), 0.028, 'metall', segs=8)


# ---------- Leitwerk ----------
FLOSSE = ((0.22, -7.5, -8.72, 0.0, 0.13), (0.5, -7.42, -8.84, 0.0, 0.17), (0.72, -7.62, -8.9, 0.0, 0.17), (1.0, -7.78, -8.95, 0.0, 0.165), (1.6, -8.1, -9.05, 0.0, 0.15),
          (2.08, -8.36, -9.16, 0.0, 0.11), (2.17, -8.44, -9.18, 0.0, 0.085), (2.21, -8.55, -9.16, 0.0, 0.04))
HOEHE = ((0.05, -8.02, -9.0, 0.32, 0.1), (0.9, -8.1, -8.98, 0.32, 0.09), (1.6, -8.17, -8.95, 0.32, 0.07), (1.68, -8.22, -8.93, 0.32, 0.055), (1.7, -8.32, -8.86, 0.32, 0.03))


def bau_leitwerk(n):
    with n.grob(spalten=(0, 2, 4, 6, 9, 12)):
        tragflaeche(n, FLOSSE if n.fein else tuple(FLOSSE[i] for i in (0, 2, 4, 5, 7)), ('flosseR', 'flosseL'), spiegel=False, hoch=True)
        tragflaeche(n, HOEHE if n.fein else (HOEHE[0], HOEHE[2], HOEHE[4]), ('hoeheO', 'hoeheU'))
    # Antriebswelle auf dem Ausleger unter ihrer Verkleidung, Zwischengetriebe, Heckgetriebe mit Nabe
    tab = [(y, station(y)[0] - 0.005, r, r * 1.05, 2.4) for y, r in ((-2.3, 0.02), (-2.6, 0.09), (-3.0, 0.1), (-5.0, 0.085), (-7.2, 0.075), (-7.4, 0.07))]
    ys = n.s((-2.3, -2.6, -3.0, -4.0, -5.0, -6.0, -7.4), (-2.3, -3.0, -5.0, -7.4))
    n.rohr(tab, ys, n.s(10, 5), 'welle')
    x, y, z = HECKNABE
    rund(n, (0, -7.55, 0.68), 0, ((-0.12, 0.0), (-0.12, 0.1), (-0.09, 0.15), (0.09, 0.15), (0.12, 0.1), (0.12, 0.0)), n.s(10, 6), 'blech')
    rund(n, (0, y, z), 0, ((0.09, 0.0), (0.09, 0.09), (0.05, 0.14), (-0.13, 0.15), (-0.18, 0.11), (-0.24, 0.1), (-0.26, 0.06), (x + 0.03, 0.055)), n.s(12, 6), 'blech')
    rund(n, (0, y, z), 0, ((x + 0.05, 0.055), (x + 0.05, 0.11), (x + 0.02, 0.12), (x - 0.03, 0.12), (x - 0.05, 0.1), (x - 0.06, 0.05), (x - 0.12, 0.045), (x - 0.13, 0.0)), n.s(12, 6), 'metall')
    with n.nur_fein():
        # Rücklicht, Warnempfänger, Antennen am Heck
        rund(n, (0, 0, 2.02), 1, ((-9.1, 0.03), (-9.2, 0.03), (-9.23, 0.0)), 7, 'klarglas')
        for s in (1, -1):
            rund(n, (s * 0.09, 0, 0.36), 1, ((-8.35, 0.05), (-8.47, 0.05), (-8.51, 0.0)), 8, 'optik')
        n.stab((0, -8.9, 2.2), (0, -9.12, 2.62), 0.006, 'gummi', segs=4)
        n.stab((1.55, -8.93, 0.32), (1.55, -9.12, 0.31), 0.005, 'gummi', segs=4, spiegel=True)


def bau_heckrotor(n):
    """vier Blätter in X-Form (wie eine Schere), drehen sich um die Querachse"""
    with n.bewegt('heckblatt'):
        x, y, z = HECKNABE
        for k, grad in enumerate((-29, 29, 151, 209)):
            a = math.radians(grad)
            M = ((1, 0, 0), (0, math.cos(a), -math.sin(a)), (0, math.sin(a), math.cos(a)))
            dx = x + (0.028 if k % 2 else -0.028)
            with n.gedreht(M, (x, y, z)), n.reihen(spalten=(0, 3, 6, 9, 12)):
                tragflaeche(n, tuple((z + r, y + v, y + h, dx, d) for r, v, h, d in ((0.1, 0.045, -0.05, 0.035), (0.3, 0.05, -0.08, 0.035), (0.42, 0.075, -0.175, 0.035), (1.36, 0.075, -0.175, 0.026), (1.395, 0.05, -0.16, 0.012))),
                            ('heckblatt', 'heckblatt'), spiegel=False, hoch=True)


# ---------- Hauptrotor ----------
def bau_mast(n):
    c = (0, MAST, 0)
    # Verkleidung am Fuß des Masts, stehendes Rohr zur Radarkuppel, Kuppel (dreht sich nicht mit)
    rund(n, c, 2, ((1.56, 0.48), (1.68, 0.4), (1.78, 0.27), (1.88, 0.21), (1.96, 0.19), (1.96, 0.0)), n.s(18, 9), 'mastfuss')
    rund(n, c, 2, ((2.55, 0.06), (2.94, 0.06), (3.0, 0.2), (3.03, 0.24)), n.s(10, 6), 'metall')
    dom = ((3.02, 0.0), (3.03, 0.3), (3.06, 0.5), (3.115, 0.585), (3.2, 0.62), (3.37, 0.62), (3.465, 0.585), (3.53, 0.5), (3.575, 0.3), (3.59, 0.0))
    rund(n, c, 2, dom if n.fein else tuple(dom[i] for i in (0, 2, 4, 5, 7, 9)), n.s(26, 12), 'kuppel')


def bau_kopf(n):
    c = (0, MAST, 0)
    with n.bewegt('kopf'):
        z = KOPF
        rund(n, c, 2, ((1.9, 0.105), (z - 0.14, 0.105)), n.s(10, 6), 'metall')
        rund(n, c, 2, ((2.0, 0.11), (2.0, 0.27), (2.02, 0.315), (2.08, 0.315), (2.1, 0.28), (2.1, 0.11)), n.s(18, 9), 'taumel')     # Taumelscheibe
        rund(n, c, 2, ((z - 0.15, 0.0), (z - 0.15, 0.22), (z - 0.12, 0.27), (z - 0.075, 0.27), (z - 0.07, 0.17), (z + 0.07, 0.17), (z + 0.075, 0.27), (z + 0.12, 0.25), (z + 0.14, 0.17), (z + 0.145, 0.0))
             if n.fein else ((z - 0.15, 0.0), (z - 0.15, 0.24), (z + 0.12, 0.24), (z + 0.145, 0.0)), n.s(18, 8), 'nabe')
        for k in range(4):
            a = k * math.pi / 2 + math.pi / 4
            M = ((math.cos(a), -math.sin(a), 0), (math.sin(a), math.cos(a), 0), (0, 0, 1))
            with n.gedreht(M, c):
                y = MAST
                # Blattgriff und Anschluss des Blatts, dazwischen das Schwenkgelenk
                griff = [((0.2, y, z), 0.07, 0.055), ((0.36, y, z), 0.095, 0.068), ((0.8, y, z), 0.105, 0.07), ((1.02, y, z), 0.095, 0.06), ((1.16, y, z), 0.085, 0.035)]
                zug(n, griff if n.fein else [griff[0], griff[2], griff[4]], n.s(10, 5), 'griff', quer=(0, 1, 0), form=3.2, kappen=n.s('e', ''))
                wurzel = [((1.08, y, z + 0.012), 0.08, 0.022), ((1.3, y, z + 0.012), 0.11, 0.024), ((1.5, y - 0.08, z + 0.012), 0.2, 0.026), ((1.68, y - 0.12, z + 0.012), 0.24, 0.028)]
                zug(n, wurzel if n.fein else [wurzel[0], wurzel[3]], n.s(8, 4), 'griff', quer=(0, 1, 0), form=4)
                with n.nur_fein():
                    for r in (1.12, 1.36, 1.56):                        # Bolzen
                        rund(n, (r, y - (0.06 if r > 1.5 else 0), 0), 2, ((z - 0.05, 0.03), (z + 0.055, 0.03), (z + 0.062, 0.0)), 6, 'metall')
                    for s in (1, -1):                                   # Dämpfer der Schwenkbewegung
                        n.stab((0.3, y + 0.17 * s, z + 0.01), (0.66, y + 0.165 * s, z + 0.01), 0.034, 'gummi', segs=7)
                        n.stab((0.66, y + 0.165 * s, z + 0.01), (1.06, y + 0.11 * s, z + 0.01), 0.017, 'chrom', segs=5)
                        n.kasten((0.27, y + 0.17 * s, z), (0.08, 0.06, 0.12), 'nabe')
                    # Steuerhorn mit Bolzen, Stoßstange zur Taumelscheibe
                    zug(n, [((0.58, y + 0.08, z - 0.02), 0.05, 0.045), ((0.52, y + 0.2, z - 0.04), 0.035, 0.03), ((0.46, y + 0.27, z - 0.05), 0.03, 0.028)], 8, 'griff', quer=(1, 0, 0), form=3, kappen='e')
                    n.kasten((0.62, y, z - 0.09), (0.2, 0.08, 0.05), 'metall')
                n.stab((0.46, y + 0.27, z - 0.05), (0.2, y + 0.2, 2.05), 0.018, 'chrom', segs=n.s(7, 3))
        with n.nur_fein():
            # Mitnehmer der Taumelscheibe
            for a in (0.0, math.pi):
                M = ((math.cos(a), -math.sin(a), 0), (math.sin(a), math.cos(a), 0), (0, 0, 1))
                with n.gedreht(M, c):
                    n.stab((0.12, MAST, 2.3), (0.3, MAST, 2.22), 0.02, 'metall', segs=5)
                    n.stab((0.3, MAST, 2.22), (0.26, MAST, 2.08), 0.018, 'metall', segs=5)


BLATT = ((1.62, 0.1, -0.35, 0.05), (1.9, 0.133, -0.4, 0.056), (4.4, 0.133, -0.4, 0.052), (6.78, 0.133, -0.4, 0.046), (7.18, -0.0, -0.43, 0.035), (7.315, -0.09, -0.44, 0.02))


def bau_blaetter(n):
    with n.bewegt('blatt'):
        for k in range(4):
            a = k * math.pi / 2 + math.pi / 4
            M = ((math.cos(a), -math.sin(a), 0), (math.sin(a), math.cos(a), 0), (0, 0, 1))
            with n.gedreht(M, (0, MAST, 0)), n.reihen(spalten=(0, 2, 4, 6, 9, 12)):
                # im Stand hängen die Blätter leicht durch
                tragflaeche(n, tuple((r, MAST + v, MAST + h, KOPF + 0.012 - 0.004 * (r - 1.6) ** 2, d) for r, v, h, d in BLATT), ('blattO', 'blattU'), spiegel=False)


# ---------- Anbauteile ----------
def bau_anbau(n):
    # Störsender gegen Lenkraketen hinter dem Mast, Täuschkörperwerfer am Ausleger
    c = (0, -1.05, 0)
    rund(n, c, 2, ((1.44, 0.14), (1.62, 0.11), (1.65, 0.14), (1.68, 0.15)), n.s(10, 6), 'blech')
    rund(n, c, 2, ((1.68, 0.13), (1.86, 0.13), (1.88, 0.15), (1.92, 0.15), (1.95, 0.0)), n.s(10, 6), 'spiegelglas')
    n.kasten((0.34, -3.5, 0.26), (0.12, 0.34, 0.24), 'werfer', uvs={'X': 'werferX'}, spiegel=True)
    with n.nur_fein():
        # Kabelkappen über der Kanzel und vor der Kanone
        platte(n, ((2.86, 1.6), (2.62, 1.6), (2.68, 1.83), (2.74, 1.86)), 0.014, 'blech')
        platte(n, ((3.98, -0.62), (3.72, -0.62), (3.78, -0.86), (3.86, -0.9)), 0.014, 'blech')
        # Antennen: Schwerter unter dem Bauch und auf dem Ausleger, Stab, Landescheinwerfer
        for y, z, h, l in ((1.75, -0.64, -0.24, 0.2), (0.3, -0.64, -0.2, 0.24), (-4.7, 0.92, 0.3, 0.24)):
            platte(n, ((y + l / 2, z), (y + l * 0.1, z + h), (y - l * 0.35, z + h), (y - l / 2, z)), 0.02, 'blech')
        n.stab((0.12, -1.75, 1.36), (0.12, -2.05, 1.86), 0.006, 'gummi', segs=4)
        rund(n, (0.0, 0, -0.66), 1, ((2.62, 0.0), (2.62, 0.05), (2.66, 0.085), (2.74, 0.09), (2.755, 0.08), (2.755, 0.0)), 9, 'klarglas')
        # Luftdatensonden, Griffe und Tritte an der Seite, Positionslichter an den Flügelenden
        n.stab((0.5, 4.32, 0.27), (0.62, 4.4, 0.3), 0.011, 'metall', segs=5, spiegel=True)
        n.stab((0.62, 4.4, 0.3), (0.62, 4.62, 0.3), 0.009, 'metall', segs=5, spiegel=True)
        for y, z, w in ((3.05, 0.42, 0.545), (1.5, 0.52, 0.562)):
            for a, b in (((w, y - 0.1, z), (w + 0.05, y - 0.1, z)), ((w + 0.05, y - 0.1, z), (w + 0.05, y + 0.1, z)), ((w + 0.05, y + 0.1, z), (w, y + 0.1, z))):
                n.stab(a, b, 0.01, 'blech', segs=4, spiegel=True)
        for y in (3.55, 1.95):
            n.kasten((0.87, y, -0.3), (0.05, 0.22, 0.05), 'metall', spiegel=True)
        # Leitungen am Triebwerk, Haken am Deck
        for y in (0.35, -0.55, -1.15):
            n.kasten((0.3, y, station(y)[0] + 0.01), (0.05, 0.11, 0.03), 'metall', spiegel=True)
    for s, feld in ((1, 'lichtR'), (-1, 'lichtL')):
        rund(n, (2.6 * s, 0.62, 0.21), 0, ((0.0, 0.03), (0.035 * s, 0.028), (0.05 * s, 0.015), (0.053 * s, 0.0)), n.s(8, 4), feld, nach=(s, 0, 0))


BEWEGT = ('kopf', 'kanone', 'blatt', 'heckblatt')
MASSSTAB = {k: 1.7 * v for k, v in {
    'bugR': 1.0, 'bugL': 1.0, 'heckR': 0.9, 'heckL': 0.9, 'blech': 0.5, 'rahmen': 0.7, 'metall': 0.6, 'chrom': 0.4, 'gummi': 0.4, 'geraet': 0.7,
    'wanne': 0.55, 'boden': 0.4, 'schott': 0.55, 'blende': 0.55, 'brettV': 1.5, 'brettH': 1.5, 'schirm': 1.3, 'konsole': 1.0, 'sitz': 0.6, 'panzer': 0.5,
    'weste': 1.0, 'helm': 1.1, 'visier': 0.9, 'kombi': 0.6, 'optik': 0.75, 'optikR': 1.6, 'optikL': 1.6, 'nacht': 1.6, 'gondel': 0.85, 'lippe': 0.6, 'kanal': 0.4,
    'auslass': 0.8, 'heiss': 0.6, 'fluegelO': 0.95, 'fluegelU': 0.8, 'kante': 0.8, 'pylon': 0.8, 'behaelter': 0.85, 'rohrplatte': 1.0, 'rohrheck': 0.8, 'rohr': 0.9,
    'lenkrakete': 0.95, 'flosse': 0.6, 'kranz': 0.6, 'waffe': 0.7, 'verschluss': 1.0, 'lauf': 0.8, 'gurt': 0.9, 'reifen': 0.7, 'felge': 1.0, 'bein': 0.9,
    'flosseR': 0.95, 'flosseL': 0.95, 'hoeheO': 0.8, 'hoeheU': 0.7, 'welle': 0.6, 'klarglas': 0.7, 'heckblatt': 0.6, 'mastfuss': 0.7, 'kuppel': 0.62, 'taumel': 0.7,
    'nabe': 0.9, 'griff': 0.9, 'blattO': 0.55, 'blattU': 0.45, 'spiegelglas': 0.9, 'werfer': 0.7, 'werferX': 1.4, 'lichtR': 0.8, 'lichtL': 0.8,
}.items()}


def bau(n):
    bau_rumpf(n)
    bau_rahmen(n)
    bau_cockpit(n)
    bau_nase(n)
    bau_triebwerk(n)
    bau_fluegel(n)
    bau_kanone(n)
    bau_fahrwerk(n)
    bau_leitwerk(n)
    bau_mast(n)
    bau_kopf(n)
    bau_anbau(n)
    if n.fein:
        bau_heckrotor(n)
        bau_blaetter(n)
    return n


def _teil(n, name, material, N, teile, gelenk=None):
    """eigenes Objekt aus den Flächen dieser beweglichen Teile; gelenk: Knoten, an dem es hängt"""
    t = Netz()
    t.ecken, t.felder = n.ecken, n.felder
    for f, uv, feld, teil in zip(n.flaechen, n.uv, n.feld, n.teile):
        if teil in teile:
            t.flaechen.append(f)
            t.uv.append(uv)
            t.feld.append(feld)
    o = t.objekt(name, material, N, kante=52)           # auch siebeneckige Kleinteile wirken rund und sparen Ecken
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data)
    bm.free()
    w = o.modifiers.new('Flach', 'WEIGHTED_NORMAL')     # ebene Bleche bleiben eben, nur die Rundungen sind weich
    w.keep_sharp = True
    w.weight = 100
    if gelenk:
        o.location = [-q for q in gelenk.location]
        o.parent = gelenk
    return o


def dreiecke(*objekte):
    return sum(len(p.vertices) - 2 for o in objekte for p in o.data.polygons)


def build_heli():
    from apache_textur import haut
    root = empty('Heli')
    N = 2048
    n = bau(Bau(True))
    n.packen(N, MASSSTAB)
    g = bau(Bau(False, n.felder))
    skin = bpy.data.materials.new('HeliSkin')
    if skin.node_tree is None:
        skin.use_nodes = True
    # malen und Schatten backen: mit Kanone und Rotorkopf, aber ohne die Blätter (sie lägen als Schatten auf dem Rücken)
    alles = _teil(n, 'Alles', skin, N, ('rumpf', 'kopf', 'kanone'))
    haut(n, alles, skin, N)
    bpy.data.objects.remove(alles, do_unlink=True)

    rotor = empty('Rotor', (0, MAST, KOPF))
    heck = empty('TailRotor', HECKNABE)
    turm = empty('Turret', KANONE)
    fein = [_teil(n, 'HeliFein', skin, N, ('rumpf',)), _teil(n, 'KopfFein', skin, N, ('kopf',), rotor), _teil(n, 'KanoneFein', skin, N, ('kanone',), turm)]
    grob = [_teil(g, 'HeliGrob', skin, N, ('rumpf',)), _teil(g, 'KopfGrob', skin, N, ('kopf',), rotor), _teil(g, 'KanoneGrob', skin, N, ('kanone',), turm)]
    blatt = [_teil(n, 'RotorBlades', skin, N, ('blatt',), rotor), _teil(n, 'TailBlades', skin, N, ('heckblatt',), heck)]
    glas = bau_glas()
    print('HELI Dreiecke fein', *(dreiecke(o) for o in fein), 'grob', *(dreiecke(o) for o in grob), 'Blaetter', *(dreiecke(o) for o in blatt), 'Glas', dreiecke(glas))
    empty('Muzzle', (0, MUENDUNG + 0.05, LAUF), parent=turm)
    for s, tag in ((1, 'R'), (-1, 'L')):
        empty('Rocket' + tag, (POD[0] * s, POD[1] + 0.05, POD[2]))
    empty('Smoke', (0, -2.3, 1.25))
    # rote Blinklichter: auf der Flosse und unter dem Bauch, zusammen ein Netz
    rot = pbr_mat('HeliLamp', (1.0, 0.08, 0.04), rough=0.4, emission=2.5)
    join_meshes([sphere('BeaconTop', 0.05, (0, -8.95, 2.24), rot, segs=8), sphere('BeaconBottom', 0.055, (0, -0.55, -0.61), rot, segs=8)], 'HeliLamp')
    parent_all(root)
    return root
