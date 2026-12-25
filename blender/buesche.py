"""Büsche der Battle-Royale-Insel (seit 25.12.2026): Zweige der Macchia als Blätterbild und die Karten, aus denen die
Büsche wachsen.

Aufruf (Blender 5.x):
  blender --background --factory-startup --python blender/buesche.py -- zweige karten [vorschau=<Ordner>]

Teil "zweige": Acht Pflanzen der Mittelmeerinseln werden Blatt für Blatt als Geometrie gebaut und von vorn gerendert,
Farbe mit eigener Verschattung (gleichmäßiger Himmel), dazu ein Normalenbild. Ergebnis: farbe.webp (mit Alpha) und
nor.webp in public/assets/textures/buesche/. Eine Spalte (256 px) je Art, von oben nach unten: langer Zweig (512 px
hoch), Zweigspitze mit Blüten oder Früchten (240 px), Polster aus vielen Zweigen für die Ferne (240 px), Rinde (32 px).
Alle Spalten sind gleich eingeteilt, deshalb passt jede Art auf jeden Buschumriss (src/world/buesche.js schiebt nur u).

Teil "karten": je Form (rund, hecke, hoch) zwei Wuchsarten (a locker, b straff) in drei Feinheiten. Gespeichert wird nicht das
fertige Netz, sondern je Zweigkarte ein Punkt mit Spitze, Seite, Biegung und den Normalen der vier Ecken (ein Viertel der
Größe), dazu Stämmchen und dunkler Kern als Dreiecke: public/assets/models/buesche.glb. Das Spiel spannt die Karten auf.
"""
import json
import math
import os
import struct
import subprocess
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

AUS = os.path.join(lib.TEX_DIR, 'buesche')
ARTEN = ['mastix', 'myrte', 'zistrose', 'erdbeerbaum', 'lorbeer', 'rosmarin', 'ginster', 'oleander']
SP = 256                       # Pixel je Spalte, zugleich eine Längeneinheit der Zweige (im Spiel rund 24 cm)
BREIT, HOCH = SP * len(ARTEN), SP * 4
# Zellen von unten (Einheiten): Rinde, Polster, Spitze, langer Zweig
Y_RINDE, Y_POLSTER, Y_SPITZE, Y_LANG = 0.0, 0.125, 1.0625, 2.0
H_KURZ = 0.9375
Z = np.array([0.0, 0.0, 1.0])


def lin(r, g, b):
    c = np.array([r, g, b]) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def nrm(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def stufe(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------- Geometrie der Zweige ----------
class Netz:
    """sammelt Ecken, Vierecke und zwei Farben (Ober- und Unterseite); hoch: Höhe der Zelle, die niemand verlässt"""

    def __init__(self, hoch):
        self.v, self.f, self.c, self.u, self.n, self.hoch = [], [], [], [], 0, hoch

    def add(self, v, f, c, u=None):
        if v[:, 0].min() < 0.015 or v[:, 0].max() > 0.985 or v[:, 1].max() > self.hoch - 0.012 or v[:, 1].min() < -0.02:
            return False
        self.v.append(v)
        self.f.append(np.asarray(f) + self.n)
        self.c.append(c)
        self.u.append(c if u is None else u)
        self.n += len(v)
        return True

    def objekt(self, name, mat):
        me = bpy.data.meshes.new(name)
        me.from_pydata(np.concatenate(self.v).tolist(), [], np.concatenate(self.f).tolist())
        for key, col in (('Oben', self.c), ('Unten', self.u)):
            a = me.color_attributes.new(key, 'FLOAT_COLOR', 'POINT')
            rgba = np.ones((self.n, 4), np.float32)
            rgba[:, :3] = np.concatenate(col)
            a.data.foreach_set('color', rgba.ravel())
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        return o


_gitter = {}


def gitter(rows, cols):
    if (rows, cols) not in _gitter:
        _gitter[(rows, cols)] = [(i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j)
                                 for i in range(rows - 1) for j in range(cols - 1)]
    return _gitter[(rows, cols)]


def blatt(N, rng, p, d, n0, L, W, farbe, unten, rippe=None, a=0.45, k=1.5, falz=0.25, krumm=0.2, welle=0.0, nl=6, fein=True):
    """Blatt ab p in Richtung d, Oberseite nach n0; a: wo es am breitesten ist, k: wie spitz, falz: V-Falte an der Rippe"""
    d = nrm(d)
    n = nrm(n0 - d * np.dot(n0, d))
    s = np.cross(d, n)
    t = np.linspace(0, 1, nl + 1)
    w = W * 0.5 * (np.maximum(t, 1e-6) / a) ** (a * k) * (np.maximum(1 - t, 1e-6) / (1 - a)) ** ((1 - a) * k)
    q = np.array([-1, -0.17, 0, 0.17, 1.0]) if fein else np.array([-1, 0, 1.0])
    x = q[None, :] * w[:, None]
    y = np.repeat((t * L)[:, None], len(q), 1)
    z = -krumm * L * (t ** 2)[:, None] + falz * np.abs(q)[None, :] * w[:, None]
    if welle:
        z = z + welle * W * np.sin(t * 17 + rng.random() * 6)[:, None] * np.abs(q)[None, :]
    v = p + x[..., None] * s + y[..., None] * d + z[..., None] * n
    hell = ((0.84 + 0.22 * t)[:, None] * (1 - 0.08 * np.abs(q))[None, :])[..., None]
    c, u = farbe * hell, unten * hell
    if rippe is not None:
        m = len(q) // 2
        c[:, m] = c[:, m] * 0.35 + rippe * 0.65
        u[:, m] = u[:, m] * 0.4 + rippe * 0.6
    return N.add(v.reshape(-1, 3), gitter(nl + 1, len(q)), c.reshape(-1, 3), u.reshape(-1, 3))


def bogen(P, n=25):
    t = np.linspace(0, 1, n)[:, None]
    P = [np.asarray(q, float) for q in P]
    p = (1 - t) ** 2 * P[0] + 2 * t * (1 - t) * P[1] + t * t * P[2]
    return p, nrm(2 * (1 - t) * (P[1] - P[0]) + 2 * t * (P[2] - P[1]))


def rohr(N, p, d, r0, r1, farbe, rng, seiten=6):
    n = len(p)
    a = np.arange(seiten) / seiten * 2 * math.pi
    u = nrm(np.cross(d, Z))
    w = np.cross(u, d)
    r = np.linspace(r0, r1, n)[:, None, None]
    v = p[:, None, :] + r * (np.cos(a)[None, :, None] * u[:, None, :] + np.sin(a)[None, :, None] * w[:, None, :])
    f = [(i * seiten + j, i * seiten + (j + 1) % seiten, (i + 1) * seiten + (j + 1) % seiten, (i + 1) * seiten + j)
         for i in range(n - 1) for j in range(seiten)]
    c = np.repeat(farbe[None, :] * (0.8 + 0.35 * rng.random((n, 1))), seiten, 0)
    v = v.reshape(-1, 3)
    v[:, 0] = np.clip(v[:, 0], 0.016, 0.984)
    v[:, 1] = np.clip(v[:, 1], 0, N.hoch - 0.013)
    N.add(v, f, c)


def kugel(N, c, r, farbe, rng, oben=None, zack=0.0):
    """Beere oder Frucht; oben: Farbe der Lichtseite"""
    m, k = 9, 7
    th = np.linspace(0, math.pi, k)[:, None]
    ph = (np.arange(m) / (m - 1) * 2 * math.pi)[None, :]
    e = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th) * np.ones_like(ph)], -1).reshape(-1, 3)
    rr = r * (1 + zack * (rng.random((len(e), 1)) - 0.5))
    f = [(i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1) for i in range(k - 1) for j in range(m - 1)]
    mix = (0.5 + 0.5 * e[:, 1:2])
    N.add(c + e * rr, f, farbe * (1 - mix) + (farbe if oben is None else oben) * mix)


def bluete5(N, rng, c, n0, R, farbe, mitte, breit=0.95, kelch=0.25, welle=0.05, faeden=0):
    """fünf Blütenblätter um c, Mitte gelb; faeden: abstehende Staubfäden (Myrte)"""
    n = nrm(np.asarray(n0, float))
    u = nrm(np.cross(n, np.array([0.3, 1.0, 0.1])))
    w = np.cross(n, u)
    a0 = rng.random() * 6.28
    for k in range(5):
        a = a0 + k * 2 * math.pi / 5 + rng.normal(0, 0.06)
        d = u * math.cos(a) + w * math.sin(a) + n * kelch
        f = farbe * rng.uniform(0.86, 1.08)
        blatt(N, rng, c + d * R * 0.05, d, n, R, R * breit, f, f * 0.9, None, a=0.64, k=0.95, falz=0.1, krumm=0.16, welle=welle, nl=6)
    kugel(N, c + n * R * 0.1, R * 0.15, mitte, rng)
    for k in range(faeden):
        a = rng.random() * 6.28
        e = c + (u * math.cos(a) + w * math.sin(a)) * R * rng.uniform(0.35, 0.95) + n * R * rng.uniform(0.35, 0.8)
        kugel(N, e, R * 0.055, mitte, rng)


class Art:
    """Wuchs und Farben einer Pflanze. Längen in Zellbreiten (rund 24 cm)"""

    def __init__(self, stellung, abstand, L, W, winkel, seiten, w_seite, l_seite, kurz, farben, a=0.45, k=1.5, falz=0.25,
                 krumm=0.2, welle=0.0, dick=0.016, alt_p=0.08, bluete=None, b_zahl=0, rippe=True):
        self.__dict__.update({n: w for n, w in locals().items() if n != 'self'})
        self.dunkel, self.mittel, self.jung, self.alt, self.unten, self.rippe_f, self.holz = [lin(*c) for c in farben]

    def farbe(self, rng, f):
        c = self.dunkel + (self.mittel - self.dunkel) * rng.random()
        c = c + (self.jung - c) * float(stufe(np.array(f), 0.5, 1.0)) * rng.uniform(0.35, 0.85)
        if rng.random() < self.alt_p * (1.15 - f):
            c = c + (self.alt - c) * rng.uniform(0.3, 0.9)
        return c * rng.uniform(0.84, 1.16)

    def blaetter(self, N, rng, p, tan, k, f, gr):
        """Blätter an einem Knoten: p Stelle, tan Richtung des Triebs, k Nummer, f 0 unten bis 1 Spitze, gr Größe"""
        u = nrm(np.cross(Z, tan))
        w = np.cross(tan, u)
        phis = {'gegen': [k * 1.571, k * 1.571 + math.pi], 'wechsel': [k * 2.4], 'fieder': [k * 2.4],
                'quirl': [k * 1.05 + j * 2.094 for j in range(3)], 'nadel': [k * 1.9 + j * 2.094 for j in range(3)]}[self.stellung]
        for phi in phis:
            phi += rng.normal(0, 0.25)
            r = u * math.cos(phi) + w * math.sin(phi) * 0.7
            al = math.radians(self.winkel) * rng.uniform(0.8, 1.2) * (1.05 - 0.4 * f)
            d = nrm(tan * math.cos(al) + r * math.sin(al))
            n0 = Z * 0.85 + tan * 0.3 + rng.normal(0, 0.24, 3)
            c, un = self.farbe(rng, f), self.unten * rng.uniform(0.85, 1.1)
            g = gr * rng.uniform(0.8, 1.12) * (1 - 0.35 * f * f)
            rp = self.rippe_f if self.rippe else None
            if self.stellung == 'fieder':
                self.fiederblatt(N, rng, p, d, n0, g, c, un)
            else:
                nadel = self.stellung == 'nadel'
                blatt(N, rng, p + r * 0.006, d, n0, self.L * g, self.W * g, c, un, rp, self.a, self.k, self.falz,
                      self.krumm * rng.uniform(0.3, 1.5), self.welle, nl=3 if nadel else 6, fein=not nadel)

    def fiederblatt(self, N, rng, p, d, n0, g, c, un):
        # Mastix: vier bis fünf Paar ledrige Blättchen an einer geflügelten Mittelrippe, keins am Ende
        n = nrm(n0 - d * np.dot(n0, d))
        s = np.cross(d, n)
        lang = 0.27 * g
        q, t = bogen([p, p + d * lang * 0.5 + n * 0.01, p + d * lang - n * lang * 0.12], 7)
        rohr(N, q, t, 0.006, 0.004, self.rippe_f * 0.8, rng, 4)
        paare = 4 if rng.random() < 0.6 else 5
        for i in range(paare):
            f = (i + 0.9) / paare
            j = min(6, int(f * 6))
            gg = g * (0.72 + 0.4 * math.sin(math.pi * min(1, f * 0.8 + 0.12)))
            for seite in (-1, 1):
                dl = nrm(t[j] * math.cos(1.05 - 0.35 * f) + s * seite * math.sin(1.05 - 0.35 * f) + n * 0.12)
                blatt(N, rng, q[j], dl, n + rng.normal(0, 0.18, 3), self.L * gg, self.W * gg, c * rng.uniform(0.9, 1.1), un,
                      self.rippe_f, self.a, self.k, 0.22, 0.14, nl=5)

    def trieb(self, N, rng, P, r0, r1, ab=0.0, gr=1.0):
        p, d = bogen(P, 41)
        lang = float(np.linalg.norm(np.diff(p, axis=0), axis=1).sum())
        rohr(N, p[::4], d[::4], r0, r1, self.holz, rng)
        s, k = ab, int(rng.integers(0, 7))
        while s < lang:
            f = s / lang
            i = min(40, int(f * 40))
            self.blaetter(N, rng, p[i], d[i], k, f, gr)
            s += self.abstand * rng.uniform(0.8, 1.2)
            k += 1
        # Triebspitze: kleine junge Blätter eng beieinander
        for j in range(3):
            self.blaetter(N, rng, p[-1] - d[-1] * 0.012 * j, d[-1], k + j, 1.0, gr * 0.8)
        return p[-1], d[-1]


def bl_mastix(N, rng, p, d):
    for _ in range(9):
        q = p + rng.normal(0, 0.05, 3) * [1, 1, 0.3] - d * 0.05 + Z * 0.05
        kugel(N, q, rng.uniform(0.011, 0.016), lin(150, 40, 30) * rng.uniform(0.5, 1.2), rng, lin(196, 62, 44))


def bl_myrte(N, rng, p, d):
    bluete5(N, rng, p + Z * 0.05, d * 0.4 + Z + rng.normal(0, 0.2, 3), 0.062, lin(236, 232, 222), lin(232, 214, 150), 0.9, 0.2, 0, 14)


def bl_zistrose(N, rng, p, d):
    bluete5(N, rng, p + Z * 0.06, d * 0.45 + Z + rng.normal(0, 0.25, 3), 0.135, lin(206, 132, 170), lin(228, 176, 48), 1.12, 0.3, 0.09)


def bl_erdbeer(N, rng, p, d):
    for _ in range(int(rng.integers(1, 4))):
        q = p + rng.normal(0, 0.045, 3) * [1, 1, 0.2] - d * 0.1 + Z * 0.07
        c = lin(198, 58, 34) if rng.random() > 0.45 else lin(222, 142, 48)
        kugel(N, q, rng.uniform(0.032, 0.044), c * 0.75, rng, c * 1.1, 0.16)


def bl_lorbeer(N, rng, p, d):
    for _ in range(5):
        kugel(N, p + rng.normal(0, 0.04, 3) * [1, 1, 0.2] - d * 0.08 + Z * 0.05, 0.017, lin(38, 40, 44), rng, lin(74, 80, 88))


def bl_rosmarin(N, rng, p, d):
    u = nrm(np.cross(Z, d))
    for _ in range(9):
        q = p - d * rng.uniform(0.02, 0.24) + u * rng.normal(0, 0.028) + Z * rng.uniform(0.02, 0.06)
        for s in (-1, 1):
            e = nrm(d * 0.5 + u * s * 0.8 + Z * 0.5 + rng.normal(0, 0.2, 3))
            blatt(N, rng, q, e, Z, 0.042, 0.03, lin(142, 150, 206) * rng.uniform(0.85, 1.15), lin(150, 156, 205), None, 0.6, 1.0, 0.2, 0.2, nl=3)


def bl_ginster(N, rng, p, d):
    u = nrm(np.cross(Z, d))
    for k in range(6):
        q = p - d * (0.01 + 0.062 * k) + u * rng.normal(0, 0.016) + Z * 0.025
        s = 1 if k % 2 else -1
        g = rng.uniform(0.85, 1.15)
        c = lin(236, 196, 44) * rng.uniform(0.85, 1.1)
        blatt(N, rng, q, d * 0.7 + u * s * 0.75 + Z * 0.35, Z - d * 0.2, 0.085 * g, 0.082 * g, c, c, None, 0.62, 0.9, 0.12, -0.12, nl=4)
        blatt(N, rng, q, d * 0.25 + u * s * 0.9 + Z * 0.75, Z, 0.062 * g, 0.036 * g, c * 0.86, c * 0.8, None, 0.55, 1.1, 0.6, 0.1, nl=4)


def bl_oleander(N, rng, p, d):
    for _ in range(int(rng.integers(5, 8))):
        q = p + rng.normal(0, 0.085, 3) * [1, 0.8, 0.25] + Z * 0.09
        c = lin(218, 124, 152) * rng.uniform(0.9, 1.12)
        bluete5(N, rng, q, d * 0.3 + Z + rng.normal(0, 0.35, 3), 0.082, c, lin(236, 196, 170), 0.72, 0.22, 0.02)


# Farben (sRGB): dunkel, mittel, jung, alt, Unterseite, Rippe, Holz
PFLANZEN = {
    'mastix': Art('fieder', 0.088, 0.128, 0.050, 56, 10, 44, 0.60, 7, [(60, 80, 40), (84, 104, 52), (124, 136, 68), (150, 116, 60),
                  (118, 130, 92), (128, 138, 86), (112, 74, 58)], a=0.5, k=1.25, bluete=bl_mastix, b_zahl=3),
    'myrte': Art('gegen', 0.052, 0.150, 0.070, 56, 14, 48, 0.70, 9, [(52, 78, 40), (74, 102, 50), (120, 144, 70), (140, 124, 60),
                 (112, 130, 88), (112, 134, 80), (116, 86, 68)], a=0.38, k=1.45, bluete=bl_myrte, b_zahl=3),
    'zistrose': Art('gegen', 0.098, 0.20, 0.096, 58, 11, 44, 0.58, 7, [(96, 108, 74), (122, 132, 94), (150, 156, 114), (150, 130, 90),
                    (162, 164, 138), (158, 162, 126), (120, 96, 80)], a=0.45, k=1.2, falz=0.3, krumm=0.25, welle=0.07, bluete=bl_zistrose, b_zahl=3),
    'erdbeerbaum': Art('wechsel', 0.050, 0.30, 0.108, 50, 8, 44, 0.62, 5, [(66, 96, 44), (92, 122, 56), (142, 156, 78), (166, 92, 48),
                       (130, 148, 98), (154, 162, 104), (136, 78, 58)], a=0.55, k=1.25, falz=0.28, krumm=0.22, bluete=bl_erdbeer, b_zahl=3),
    'lorbeer': Art('wechsel', 0.056, 0.31, 0.104, 46, 8, 42, 0.62, 5, [(62, 88, 46), (86, 112, 58), (132, 150, 76), (152, 138, 70),
                   (124, 140, 96), (150, 162, 106), (102, 88, 70)], a=0.46, k=1.3, falz=0.3, krumm=0.18, welle=0.05, bluete=bl_lorbeer, b_zahl=4),
    'rosmarin': Art('nadel', 0.0175, 0.125, 0.019, 50, 17, 25, 0.80, 13, [(68, 86, 60), (96, 112, 82), (128, 140, 104), (122, 112, 84),
                    (158, 164, 146), (110, 126, 96), (120, 100, 82)], a=0.5, k=0.6, krumm=0.1, falz=-0.3, bluete=bl_rosmarin, b_zahl=5, rippe=False),
    'ginster': Art('wechsel', 0.022, 0.098, 0.036, 44, 24, 33, 0.80, 15, [(72, 96, 46), (98, 122, 58), (130, 148, 74), (134, 132, 70),
                   (128, 142, 96), (120, 140, 80), (88, 110, 54)], a=0.5, k=1.3, dick=0.012, bluete=bl_ginster, b_zahl=7),
    'oleander': Art('quirl', 0.125, 0.44, 0.080, 38, 6, 26, 0.95, 6, [(80, 104, 62), (104, 128, 78), (142, 158, 98), (170, 148, 80),
                    (144, 156, 114), (178, 188, 140), (122, 114, 92)], a=0.42, k=1.1, falz=0.22, krumm=0.14, bluete=bl_oleander, b_zahl=4),
}


def langer_zweig(art, rng):
    N = Netz(2.0)
    P = [np.array([0.5, 0, 0]), np.array([0.5 + rng.uniform(-0.12, 0.12), 0.95, 0.1]), np.array([0.5 + rng.uniform(-0.07, 0.07), 1.82, 0])]
    p, d = bogen(P, 101)
    for k in range(art.seiten):
        t = 0.02 + 0.80 * (k + rng.uniform(0.2, 0.8)) / art.seiten
        o, tan = p[int(t * 100)], d[int(t * 100)]
        w = math.radians(art.w_seite) * rng.uniform(0.85, 1.25) * (1 if k % 2 else -1)
        lang = art.l_seite * (1 - 0.42 * t) * rng.uniform(0.88, 1.1)
        q = np.array([tan[0] * math.cos(w) - tan[1] * math.sin(w), tan[0] * math.sin(w) + tan[1] * math.cos(w), 0])
        zt = rng.uniform(-0.38, 0.38)
        e = o + q * lang * 0.82 + tan * lang * 0.36 + Z * zt * lang
        e[0], e[1] = np.clip(e[0], 0.09, 0.91), min(e[1], 1.9)
        art.trieb(N, rng, [o, o + q * lang * 0.55 + Z * zt * lang * 0.5, e], art.dick * 0.62, art.dick * 0.3)
    art.trieb(N, rng, P, art.dick, art.dick * 0.4)
    return N


def zweigspitze(art, rng):
    N = Netz(H_KURZ)
    ends = []
    for k in rng.permutation(art.kurz):
        f = (k + 0.5) / art.kurz * 2 - 1
        a = f * math.radians(66) + rng.normal(0, 0.06)
        lang = min(0.84 / max(0.3, math.cos(a)), 0.42 / max(0.02, abs(math.sin(a)))) * rng.uniform(0.84, 1.0)
        zt = rng.uniform(-0.22, 0.25)
        e = np.array([0.5 + math.sin(a) * lang, max(0.12, math.cos(a) * lang), zt])
        m = np.array([0.5 + math.sin(a) * lang * 0.36, math.cos(a) * lang * 0.5 + 0.03, zt * 0.5])
        ends.append(art.trieb(N, rng, [np.array([0.5, 0, 0]), m, e], art.dick * 0.7, art.dick * 0.3))
    for i in rng.permutation(len(ends))[:art.b_zahl]:
        art.bluete(N, rng, ends[i][0] - ends[i][1] * 0.05 + Z * 0.06, ends[i][1])
    return N


def polster(oa, ob, rng, col, coll):
    """Polster aus vielen kleinen Zweigen: außen ragen Spitzen heraus, innen liegen sie dicht übereinander"""
    m = 0.30
    mitte = np.array([0.5, 0.42])
    n = 0
    for k in range(66):
        aussen = k < 22
        a = (k + 0.5) / 22 * 2 * math.pi if aussen else rng.normal(0, 0.8)
        o, lang = (oa, 2.0) if (aussen or rng.random() < 0.62) else (ob, H_KURZ)
        g = m * rng.uniform(0.85, 1.08)
        r = np.array([math.sin(a), math.cos(a)])
        if aussen:
            # Umriss: breiter als hoch, unten flacher
            R = 0.455 * (1 + 0.07 * math.sin(a * 3 + col) + rng.uniform(-0.09, 0.03)) * (0.9 if r[1] < -0.3 else 1.0)
            b = mitte + r * (R - lang * g)
            z = rng.uniform(-0.05, 0.05)
        else:
            q = rng.random() ** 0.5 * 0.33
            w = rng.random() * 6.28
            b = mitte + np.array([math.cos(w), math.sin(w)]) * q - r * lang * g * 0.45
            z = 0.06 + 0.26 * (1 - q / 0.36) * rng.uniform(0.4, 1)
        # Ecken der Zweigkarte müssen in der Zelle bleiben
        s = np.array([r[1], -r[0]])
        ecken = [b + s * x * 0.42 * g + r * y * lang * g for x in (-1, 1) for y in (0.1, 0.97)]
        if any(e[0] < 0.02 or e[0] > 0.98 or e[1] < 0.015 or e[1] > H_KURZ - 0.015 for e in ecken):
            continue
        c = bpy.data.objects.new(f'P{col}_{k}', o.data)
        c.scale = (g * (1 if rng.random() < 0.5 else -1), g, g)
        c.rotation_euler = (rng.normal(0, 0.18), rng.normal(0, 0.3), -a)
        # Fußpunkt der Karte (0.5, 0) auf b legen
        f = c.rotation_euler.to_matrix() @ lib.Vector((0.5 * c.scale[0], 0, 0))
        c.location = (col + b[0] - f[0], Y_POLSTER + b[1] - f[1], z)
        coll.objects.link(c)
        n += 1
    return n


def material_zweig():
    m = lib._new_material('Zweig')
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    dif = nt.nodes.new('ShaderNodeBsdfDiffuse')
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    a, b = nt.nodes.new('ShaderNodeAttribute'), nt.nodes.new('ShaderNodeAttribute')
    a.attribute_name, b.attribute_name = 'Oben', 'Unten'
    col = [s for s in mix.inputs if s.type == 'RGBA']
    nt.links.new(geo.outputs['Backfacing'], mix.inputs[0])
    nt.links.new(a.outputs['Color'], col[0])
    nt.links.new(b.outputs['Color'], col[1])
    nt.links.new([s for s in mix.outputs if s.type == 'RGBA'][0], dif.inputs['Color'])
    nt.links.new(dif.outputs[0], out.inputs['Surface'])
    return m


def material_normale():
    m = lib._new_material('Normale')
    nt = m.node_tree
    nt.nodes.clear()
    out, em = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeEmission')
    geo, ma = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeVectorMath')
    ma.operation = 'MULTIPLY_ADD'
    ma.inputs[1].default_value = (0.5, 0.5, 0.5)
    ma.inputs[2].default_value = (0.5, 0.5, 0.5)
    nt.links.new(geo.outputs['Normal'], ma.inputs[0])
    nt.links.new(ma.outputs[0], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    return m


def himmel():
    """gleichmäßig hell, von vorn und von der Triebspitze her etwas mehr: ein offenes Blatt behält genau seine Farbe"""
    w = bpy.data.worlds.new('Himmel')
    bpy.context.scene.world = w
    if w.node_tree is None and hasattr(w, 'use_nodes'):
        w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out, bg = nt.nodes.new('ShaderNodeOutputWorld'), nt.nodes.new('ShaderNodeBackground')
    tc, dot, ma = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeVectorMath'), nt.nodes.new('ShaderNodeMath')
    dot.operation = 'DOT_PRODUCT'
    dot.inputs[1].default_value = tuple(nrm(np.array([-0.15, 0.5, 0.85])))
    ma.operation = 'MULTIPLY_ADD'
    ma.inputs[1].default_value = 0.62
    ma.inputs[2].default_value = 0.66
    nt.links.new(tc.outputs['Generated'], dot.inputs[0])
    nt.links.new(dot.outputs['Value'], ma.inputs[0])
    nt.links.new(ma.outputs[0], bg.inputs['Strength'])
    nt.links.new(bg.outputs[0], out.inputs['Surface'])


def rendern(pfad, raw, samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = not raw
    sc.cycles.max_bounces = 3
    sc.cycles.diffuse_bounces = 2
    sc.cycles.filter_width = 1.25
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 6
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = BREIT, HOCH, 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    sc.view_settings.view_transform = 'Raw' if raw else 'Standard'
    sc.render.filepath = pfad
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(pfad)
    a = np.empty(BREIT * HOCH * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(HOCH, BREIT, 4)


def speichern(arr, pfad, qual):
    """Feld (unten nach oben, wie in Blender) als webp oder jpg über ffmpeg"""
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    data = np.clip(arr[::-1] * 255 + 0.5, 0, 255).astype(np.uint8)
    raw = pfad + '.raw'
    data.tofile(raw)
    k = 'rgba' if data.shape[2] == 4 else 'rgb24'
    q = ['-c:v', 'libwebp', '-quality', str(qual), '-compression_level', '6'] if pfad.endswith('webp') else ['-q:v', str(qual)]
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', k, '-s', f'{data.shape[1]}x{data.shape[0]}',
                    '-i', raw, '-frames:v', '1', *q, pfad], check=True)
    os.remove(raw)
    print(f'BILD {pfad} {os.path.getsize(pfad) / 1024:.0f} KB')


def rinde(art, rng):
    """32 x 256 Bildpunkte Rinde, Fasern längs (u)"""
    h = lib._value_noise(256, 5, 90, rng)[:32] * 0.6 + lib._value_noise(256, 14, 140, rng)[:32] * 0.4
    c = art.holz[None, None] * 0.5 + lin(120, 104, 86) * 0.5
    x = np.clip(c * (0.55 + 0.9 * h[..., None]), 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def zweige(vorschau):
    lib.reset()
    m = material_zweig()
    coll = bpy.context.scene.collection
    for col, name in enumerate(ARTEN):
        art = PFLANZEN[name]
        rng = np.random.default_rng(700 + col)
        oa = langer_zweig(art, rng).objekt(f'{name}_lang', m)
        ob = zweigspitze(art, rng).objekt(f'{name}_spitze', m)
        n = polster(oa, ob, rng, col, coll)
        oa.location = (col, Y_LANG, 0)
        ob.location = (col, Y_SPITZE, 0)
        print(f'{name}: {len(oa.data.polygons)} + {len(ob.data.polygons)} Flächen, Polster aus {n} Zweigen')
    himmel()
    sc = bpy.context.scene
    cam = bpy.data.objects.new('Kamera', bpy.data.cameras.new('Kamera'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = len(ARTEN)
    cam.location = (len(ARTEN) / 2, 2, 8)
    coll.objects.link(cam)
    sc.camera = cam
    tmp = vorschau or bpy.app.tempdir
    os.makedirs(tmp, exist_ok=True)
    farbe = rendern(os.path.join(tmp, 'zweige_farbe.png'), False, 40)
    bpy.context.view_layer.material_override = material_normale()
    nor = rendern(os.path.join(tmp, 'zweige_nor.png'), True, 12)
    for col, name in enumerate(ARTEN):
        s = slice(col * SP, (col + 1) * SP)
        farbe[:32, s, :3] = rinde(PFLANZEN[name], np.random.default_rng(80 + col))
        farbe[:32, s, 3] = 1
        a = farbe[:, s, 3] > 0.5
        print(f'{name}: gefüllt lang {a[512:].mean():.2f}, Spitze {a[272:512].mean():.2f}, Polster {a[32:272].mean():.2f}, '
              f'Farbe {np.round(farbe[:, s, :3][a].mean(0) * 255)}')
    # Relief abflachen (die Blätter stehen wild durcheinander, voll ausgereizt würde der Busch flimmern)
    n = (nor[..., :3] * 2 - 1) * nor[..., 3:] + Z * (1 - nor[..., 3:])
    n = nrm(n * [0.75, 0.75, 1] + [0, 0, 0.12])
    n[:32] = Z
    speichern(farbe, os.path.join(AUS, 'farbe.webp'), 86)
    speichern(n * 0.5 + 0.5, os.path.join(AUS, 'nor.webp'), 78)
    if vorschau:
        speichern(farbe[..., :3] * farbe[..., 3:] + 0.62 * (1 - farbe[..., 3:]), os.path.join(vorschau, 'zweige.jpg'), 2)


# ---------- Büsche ----------
# halbe Breite, halbe Tiefe, Höhe (m) bei Größe 1. So groß waren die Büsche schon vor dem 25.12.2026: Wer darin hockt, muss
# genauso gut versteckt sein wie vorher.
FORMEN = {'rund': (1.05, 1.05, 1.25), 'hecke': (1.60, 0.90, 1.15), 'hoch': (0.85, 0.85, 1.75)}
MENGE = {'rund': 1.0, 'hecke': 1.55, 'hoch': 1.15}
LANG, SPITZE, POLSTER = 0, 1, 2
# Länge / Breite der drei Zellen
SEITEN = {LANG: 2.0, SPITZE: H_KURZ, POLSTER: H_KURZ}
# je Feinheit: (Zelle, Anzahl bei "rund", Tiefe unter der Hülle, Länge der Karte)
STUFEN = {
    'nah': [(POLSTER, 10, 0.26, 0.56), (LANG, 100, 0.17, 0.46), (LANG, 220, 0.06, 0.43), (SPITZE, 200, 0.02, 0.25)],
    'mittel': [(POLSTER, 22, 0.18, 0.60), (LANG, 90, 0.08, 0.57), (SPITZE, 70, 0.03, 0.34)],
    'fern': [(POLSTER, 38, 0.09, 0.68)],
}
TRIEBE = 15
# Anteil der Kernflächen, die es gibt: dazwischen sieht man ins Innere
KERN_TEIL = {'rund': 0.5, 'hecke': 0.4, 'hoch': 0.25}
KERN = {'rund': 0.36, 'hecke': 0.34, 'hoch': 0.36}


class Huelle:
    """weiche Vereinigung von Ellipsoiden (Ballen): Abstand zur Oberfläche (außen positiv) und Normale"""

    def __init__(self, ballen, weich=0.055):
        b = np.array(ballen, float)
        self.c, self.r, self.k = b[:, :3], b[:, 3:], weich
        self.gross = (self.r[:, 0] * self.r[:, 1] + self.r[:, 0] * self.r[:, 2] + self.r[:, 1] * self.r[:, 2])
        self.gross /= self.gross.sum()
        self.ton = np.random.default_rng(len(b)).uniform(0, 1, (len(b), 2))

    def an(self, p):
        q = (p[:, None] - self.c) / self.r
        l = np.linalg.norm(q, axis=2) + 1e-9
        g = q / self.r
        gl = np.linalg.norm(g, axis=2) + 1e-9
        d = l * (l - 1) / gl
        m = d.min(1, keepdims=True)
        w = np.exp(-(d - m) / self.k)
        s = w.sum(1, keepdims=True)
        n = ((w / s)[..., None] * (g / gl[..., None])).sum(1)
        return (m - self.k * np.log(s))[:, 0], nrm(n)


def ballen(form, rng):
    """Umriss als Haufen verschieden großer Ballen: Kerben dazwischen, oben unregelmäßig, unten breit bis auf den Boden"""
    b, t, h = FORMEN[form]
    u = rng.uniform
    L = []

    def ring(n, weit, hoch, breit, dick, a0):
        # n Ballen rundherum: Abstand von der Mitte, Höhe, Halbachsen (Anteile von Breite und Höhe)
        for k in range(n):
            a = a0 + (k + u(-0.3, 0.3)) * 2 * math.pi / n
            w, r = u(*weit), u(*breit)
            L.append([math.cos(a) * w * b, math.sin(a) * w * t, u(*hoch) * h, r * b, r * t * u(0.9, 1.1), u(*dick) * h])

    a0 = u(0, 6.28)
    if form == 'hecke':
        for k in range(6):
            f = k / 5 - 0.5
            hk = h * (0.74 + 0.16 * (1 - abs(f) * 2) + u(-0.09, 0.09))
            L.append([f * b * 1.46 + u(-0.05, 0.05) * b, u(-0.16, 0.16) * t, hk * 0.40, b * u(0.23, 0.31), t * u(0.62, 0.84), hk * 0.58])
        for k in range(6):
            L.append([(k / 5 - 0.5) * b * 1.3 + u(-0.1, 0.1) * b, u(-0.42, 0.42) * t, h * u(0.56, 0.78), b * u(0.13, 0.21), t * u(0.26, 0.42), h * u(0.18, 0.26)])
        for k in range(4):
            L.append([u(-0.75, 0.75) * b, (1 if k % 2 else -1) * u(0.45, 0.6) * t, h * u(0.2, 0.42), b * u(0.16, 0.25), t * u(0.32, 0.42), h * u(0.26, 0.4)])
    else:
        # zwei bis drei verschmolzene Kuppen, jede anders hoch, dazu niedrige Ballen am Rand, die am Boden breit auslaufen
        hoch = form == 'hoch'
        kuppen = [(0.34, 1.0, 0.46), (0.40, 0.88, 0.44), (0.42, 0.68, 0.42)] if hoch else [(0.40, 1.0, 0.45), (0.46, 0.90, 0.44), (0.44, 0.74, 0.42)]
        L.append([0, 0, h * 0.24, b * 0.66, t * 0.66, h * 0.36])
        for k, (w, top, r) in enumerate(kuppen):
            a = a0 + k * 2.2 + u(-0.3, 0.3)
            x, y = math.cos(a) * w * b, math.sin(a) * w * t
            for f, g in ((0.52, 1.05), (0.80, 0.86)) if hoch else ((0.62, 0.94),):
                L.append([x + u(-0.07, 0.07) * b, y + u(-0.07, 0.07) * t, h * top * f, r * g * b, r * g * t, h * top * (1.0 - f) * 1.0])
            L.append([x * 1.1, y * 1.1, h * top * 0.32, r * 1.05 * b, r * 1.05 * t, h * top * 0.42])
        ring(6, (0.58, 0.70), (0.08, 0.20), (0.32, 0.42), (0.20, 0.30), a0 + 0.4)
        ring(3, (0.34, 0.56), (0.36, 0.58), (0.20, 0.30), (0.10, 0.16) if hoch else (0.14, 0.22), a0 + 1.2)
    return Huelle(L)


def streuen(H, rng, n, tiefe, z0=0.03, z1=9.0):
    """n Stellen in der Tiefe unter der Hülle, gleichmäßig verteilt (immer die, die von allen bisherigen am weitesten weg ist)"""
    pool, m = [], 0
    while m < n * 8:
        i = rng.choice(len(H.c), 3000, p=H.gross)
        p = H.c[i] + H.r[i] * nrm(rng.normal(size=(3000, 3)))
        for _ in range(4):
            d, nn = H.an(p)
            p = p - nn * (d + tiefe)[:, None]
        d, _ = H.an(p)
        p = p[(np.abs(d + tiefe) < 0.015) & (p[:, 2] > z0) & (p[:, 2] < z1)]
        pool.append(p)
        m += len(p)
    p = np.concatenate(pool)
    weg = np.full(len(p), 1e9)
    aus = [int(rng.integers(len(p)))]
    for _ in range(n - 1):
        weg = np.minimum(weg, ((p - p[aus[-1]]) ** 2).sum(1))
        aus.append(int(weg.argmax()))
    return p[aus]


_k = np.arange(48) + 0.5
_ph, _th = math.pi * (1 + 5 ** 0.5) * _k, np.arccos(1 - 2 * _k / 48)
STRAHLEN = np.stack([np.cos(_ph) * np.sin(_th), np.sin(_ph) * np.sin(_th), np.cos(_th)], 1)


def verdeckung(H, p, h):
    """wie viel Himmel ankommt: innen, unten und in den Kerben zwischen den Ballen wenig"""
    d, n = H.an(p)
    o = p - n * np.minimum(d - 0.05, 0)[:, None]
    richtung = nrm(n + Z * 0.5)
    frei, summe = np.zeros(len(p)), np.zeros(len(p))
    for r in STRAHLEN:
        w = np.maximum(0, richtung @ r)
        offen = np.ones(len(p))
        for t in (0.10, 0.22, 0.38, 0.60):
            q = o + r * t
            offen = np.minimum(offen, np.where(q[:, 2] < 0, 0.35, 1 - stufe(-H.an(q)[0], 0.0, 0.10)))
        frei += w * offen
        summe += w
    return (0.36 + 0.64 * stufe(d, -0.40, 0.02)) * (0.38 + 0.62 * stufe(frei / summe, 0.25, 0.95)), n, d


def zweigkarten(H, rng, p, zelle, L, form, wuchs, trieb=False):
    """je Stelle eine Karte: Fuß innen, Spitze nach außen und oben; Polster liegen flach auf der Hülle"""
    n, h = len(p), FORMEN[form][2]
    _, nn = H.an(p)
    T = rng.normal(size=(n, 3))
    T = nrm(T - nn * (T * nn).sum(1, keepdims=True))
    lang = L * (rng.uniform(0.7, 1.25, n) if trieb else rng.uniform(0.82, 1.16, n))
    breit = lang / SEITEN[zelle] * rng.uniform(0.94, 1.08, n)
    if zelle == POLSTER:
        D = nrm(Z - nn * nn[:, 2:3] + T * rng.uniform(0.2, 0.8, (n, 1)))
        N0 = nn + rng.normal(0, 0.2, (n, 3))
        hinein, roll, bieg = 0.5, 0.0, 0.0
    else:
        a, b, c = (0.55, 0.9, 0.25) if trieb else (0.74, 0.55, 0.60) if wuchs == 'a' else (0.45, 1.0, 0.32)
        hoch = (0.2 + 0.8 * stufe(p[:, 2], 0.05, 0.40))[:, None]
        D = nrm(nn * a + Z * b * hoch + T * c * rng.uniform(0.5, 1.4, (n, 1)))
        N0 = nn
        hinein, roll, bieg = 0.52 if trieb else 0.62, 0.55, 0.07 if wuchs == 'a' else 0.04
    N = nrm(N0 - D * (N0 * D).sum(1, keepdims=True))
    r = rng.normal(0, roll, (n, 1)) if roll else 0.0
    N = N * np.cos(r) + np.cross(D, N) * np.sin(r)
    S = np.cross(D, N)
    fuss, spitze = p - D * (lang * hinein)[:, None], p + D * (lang * (1 - hinein))[:, None]
    # nichts in den Boden stecken
    fuss[:, 2], spitze[:, 2] = np.maximum(fuss[:, 2], 0.0), np.maximum(spitze[:, 2], 0.03)
    ecken = []
    for q in (fuss - S * breit[:, None] / 2, fuss + S * breit[:, None] / 2, spitze - S * breit[:, None] / 2, spitze + S * breit[:, None] / 2):
        ao, m, _ = verdeckung(H, q, h)
        ecken.append((nrm(m + Z * 0.35 + N * np.sign((N * m).sum(1, keepdims=True)) * 0.28), ao))
    ball = (np.linalg.norm((p[:, None] - H.c) / H.r, axis=2)).argmin(1)
    return dict(fuss=fuss, spitze=spitze, S=S, breit=breit, bieg=bieg * lang * rng.uniform(0.2, 1.4, n), ecken=ecken,
                zelle=np.full(n, zelle), tief=H.an(p)[0], hell=0.5 * rng.uniform(0, 1, n) + 0.5 * H.ton[ball, 0],
                warm=0.5 * rng.uniform(0, 1, n) + 0.5 * H.ton[ball, 1],
                phase=rng.uniform(0, 1, n), spiegel=rng.integers(0, 2, n))


def ablage(k):
    """Karten einer Feinheit für die GLB packen, die äußeren zuerst (was sie verdecken, muss die Karte nicht mehr rechnen)"""
    alle = {n: np.concatenate([e[n] for e in k]) for n in k[0] if n != 'ecken'}
    ecken = [(np.concatenate([e['ecken'][i][0] for e in k]), np.concatenate([e['ecken'][i][1] for e in k])) for i in range(4)]
    o = np.argsort(-alle['tief'], kind='stable')
    yup = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    i1 = lambda v: np.round(np.clip(v, -1, 1) * 127).astype('i1')
    attr = {
        'POSITION': (yup(alle['fuss'])[o].astype('<f4'), False),
        '_SPITZE': (np.round(np.clip(np.c_[yup(alle['spitze'] - alle['fuss']), alle['breit']], -1, 1)[o] * 32767).astype('<i2'), True),
        '_SEITE': (i1(np.c_[yup(alle['S']), alle['bieg'] / 0.25])[o], True),
        '_ART': (np.stack([alle['zelle'] + 4 * alle['spiegel'], alle['phase'] * 255, alle['hell'] * 255, alle['warm'] * 255], 1)[o].astype('u1'), True),
    }
    for i, (n, ao) in enumerate(ecken):
        attr[f'_N{i}'] = (i1(np.c_[yup(n), ao])[o], True)
    return (0, attr, None)


class Holz:
    """Stämmchen, Äste und der dunkle Kern: gewöhnliche Dreiecke"""

    def __init__(self):
        self.p, self.n, self.t, self.c, self.f, self.k = [], [], [], [], [], 0

    def add(self, p, n, t, c, f):
        for a, b in ((self.p, p), (self.n, n), (self.t, t), (self.c, c), (self.f, np.asarray(f) + self.k)):
            a.append(np.asarray(b))
        self.k += len(p)

    def ast(self, H, h, P, r0, r1, seiten, teile):
        p, d = bogen(P, teile + 1)
        u = nrm(np.cross(d, np.array([0.31, 0.95, 0.05])))
        w = np.cross(d, u)
        m = seiten + 1
        a = np.arange(m) / seiten * 2 * math.pi
        e = np.cos(a)[None, :, None] * u[:, None] + np.sin(a)[None, :, None] * w[:, None]
        v = (p[:, None] + e * np.linspace(r0, r1, teile + 1)[:, None, None]).reshape(-1, 3)
        ao = verdeckung(H, v, h)[0] * 0.95
        # Rinde längs in u (eine Spalte breit), rundherum in v (32 Bildpunkte)
        t = np.stack([np.repeat(np.linspace(0.01, 0.99, teile + 1), m) / 8, np.tile(np.linspace(0.1, 0.9, m), teile + 1) / 32], 1)
        f = [x for i in range(teile) for j in range(seiten)
             for x in ((i * m + j, i * m + j + 1, (i + 1) * m + j + 1), (i * m + j, (i + 1) * m + j + 1, (i + 1) * m + j))]
        self.add(v, e.reshape(-1, 3), t, np.repeat(ao[:, None], 3, 1), f)

    def kern(self, H, form, rng):
        """dunkle Masse im Inneren: verdeckt, was dahinter steht; von innen unsichtbar (nur Vorderseiten werden gezeichnet)"""
        b, t, h = FORMEN[form]
        bm = lib.bmesh.new()
        lib.bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
        e = nrm(np.array([v.co[:] for v in bm.verts]) * [b, t, h * 0.62])
        faces = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        m = np.array([0, 0, 0.36 * h])
        lo, hi = np.full(len(e), 0.03), np.full(len(e), 3.0)
        for _ in range(24):
            r = (lo + hi) / 2
            d = H.an(m + e * r[:, None])[0]
            lo, hi = np.where(d < -KERN[form], r, lo), np.where(d < -KERN[form], hi, r)
        v = m + e * lo[:, None]
        v[:, 2] = np.maximum(v[:, 2], -0.02)
        for f in faces:
            q = v[f]
            if rng.random() > KERN_TEIL[form] or q[:, 2].max() < 0.02:
                continue
            fn = nrm(np.cross(q[1] - q[0], q[2] - q[0]))
            if np.dot(fn, q.mean(0) - m) < 0:
                q, fn = q[::-1], -fn
            # Bild: ein Stück aus dem gut gefüllten Innern des Polsters
            s = nrm(np.cross(Z + 0.01, fn))
            o = np.cross(fn, s)
            k = np.stack([(q - q.mean(0)) @ s, (q - q.mean(0)) @ o], 1) / 0.8
            k = k * min(1, 0.24 / np.abs(k).max()) + [0.5, 0.42] + rng.uniform(-0.08, 0.08, 2)
            uv = np.stack([k[:, 0] / 8, (Y_POLSTER + k[:, 1]) / 4], 1)
            hell = 0.36 + 0.26 * stufe(q[:, 2] / h, 0.05, 0.75)
            self.add(q, nrm(H.an(q)[1] + Z * 0.25), uv, np.repeat(hell[:, None], 3, 1), [(0, 1, 2)])

    def ablage(self):
        p, n, t, c, f = (np.concatenate(x) for x in (self.p, self.n, self.t, self.c, self.f))
        yup = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
        return (4, {
            'POSITION': (yup(p).astype('<f4'), False),
            'NORMAL': (np.round(np.clip(yup(n), -1, 1) * 127).astype('i1'), True),
            'TEXCOORD_0': (np.round(np.stack([t[:, 0], 1 - t[:, 1]], 1) * 65535).astype('<u2'), True),
            'COLOR_0': (np.round(np.clip(c, 0, 1) * 255).astype('u1'), True),
        }, f.reshape(-1, 1).astype('<u2'))


def aeste(H, form, rng):
    """Bögen der Stämmchen und Äste: (Punkte, Dicke unten, Dicke oben, ist ein Ast)"""
    b, t, h = FORMEN[form]
    L = []
    ziele = streuen(H, rng, round(7 * MENGE[form]), 0.17, 0.35 * h, 0.98 * h)
    fein = streuen(H, rng, 60, 0.10, 0.2 * h)
    for z in ziele:
        fuss = np.array([z[0] * (0.55 if form == 'hecke' else 0.16), z[1] * 0.16, -0.05]) + [*rng.normal(0, 0.05, 2), 0]
        m = np.array([fuss[0] * 0.55 + z[0] * 0.45, fuss[1] * 0.55 + z[1] * 0.45, z[2] * 0.62])
        P = [fuss, m, z]
        L.append((P, rng.uniform(0.020, 0.030), 0.008, False))
        p, _ = bogen(P, 21)
        for k in range(2):
            s = p[int(rng.integers(7, 17))]
            e = fein[np.argsort(((fein - s) ** 2).sum(1))[int(rng.integers(2, 9))]]
            L.append(([s, (s + e) / 2 + Z * 0.05, e], 0.011, 0.005, True))
    return L


def glb(pfad, netze):
    """schlanke GLB ohne Materialien (die setzt das Spiel). netze: {Name: (Modus, {Attribut: (Feld, normiert)}, Index)}"""
    komp = {'f4': 5126, 'i2': 5122, 'i1': 5120, 'u1': 5121, 'u2': 5123}
    blob, views, accs, meshes = bytearray(), [], [], []

    def lager(a, norm, index=False):
        n, m = a.shape
        roh = a
        if not index and m * a.itemsize % 4:
            roh = np.pad(a, ((0, 0), (0, (4 - m * a.itemsize % 4) // a.itemsize)))
        v = dict(buffer=0, byteOffset=len(blob), byteLength=roh.nbytes, target=34963 if index else 34962)
        if not index:
            v['byteStride'] = roh.shape[1] * roh.itemsize
        blob.extend(np.ascontiguousarray(roh).tobytes())
        blob.extend(bytes(-len(blob) % 4))
        c = dict(bufferView=len(views), componentType=komp[a.dtype.str[1:]], count=n, type=['SCALAR', 'VEC2', 'VEC3', 'VEC4'][m - 1])
        if norm:
            c['normalized'] = True
        views.append(v)
        accs.append(c)
        return len(accs) - 1

    for name, (modus, attr, index) in netze.items():
        pr = dict(attributes={k: lager(a, norm) for k, (a, norm) in attr.items()}, mode=modus)
        o = attr['POSITION'][0]
        accs[pr['attributes']['POSITION']].update(min=o.min(0).tolist(), max=o.max(0).tolist())
        if index is not None:
            pr['indices'] = lager(index, False, True)
        meshes.append(dict(name=name, primitives=[pr]))
    j = dict(asset=dict(version='2.0', generator='blender/buesche.py'), extensionsUsed=['KHR_mesh_quantization'],
             extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=list(range(len(meshes))))],
             nodes=[dict(name=m['name'], mesh=i) for i, m in enumerate(meshes)], meshes=meshes, accessors=accs, bufferViews=views,
             buffers=[dict(byteLength=len(blob))])
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(pfad, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN' + bytes(1)) + bytes(blob))
    print(f'EXPORT {os.path.basename(pfad)} {os.path.getsize(pfad) / 1024:.0f} KB')


def karten():
    netze = {}
    for i, form in enumerate(FORMEN):
        for j, wuchs in enumerate('ab'):
            rng = np.random.default_rng(3100 + i * 10 + j)
            H = ballen(form, rng)
            h, menge = FORMEN[form][2], MENGE[form]
            # einzelne Triebe, die herausragen: in allen Feinheiten dieselben, sonst spränge der Umriss
            p = streuen(H, rng, round(TRIEBE * menge), 0.02, 0.38 * h)
            triebe = zweigkarten(H, rng, p, LANG, 0.56, form, wuchs, True)
            bau = aeste(H, form, rng)
            for stufen, teile in STUFEN.items():
                k = [triebe]
                for zelle, n, tiefe, L in teile:
                    k.append(zweigkarten(H, rng, streuen(H, rng, round(n * menge), tiefe), zelle, L, form, wuchs))
                netze[f'{form}_{wuchs}_{stufen}'] = ablage(k)
                hz = Holz()
                hz.kern(H, form, np.random.default_rng(5))
                if stufen != 'fern':
                    for P, r0, r1, ast in bau:
                        if stufen == 'nah' or not ast:
                            hz.ast(H, h, P, r0, r1, 5 if stufen == 'nah' and not ast else 3, 4 if stufen == 'nah' and not ast else 2)
                netze[f'{form}_{wuchs}_{stufen}_holz'] = hz.ablage()
                reihen = 2 if stufen == 'nah' else 1
                m = sum(len(e['fuss']) for e in k)
                flaeche = sum((e['breit'] * np.linalg.norm(e['spitze'] - e['fuss'], axis=1)).sum() for e in k)
                print(f'{form}_{wuchs}_{stufen}: {m} Karten, {m * 2 * reihen} + {len(netze[f"{form}_{wuchs}_{stufen}_holz"][2]) // 3} Dreiecke, {flaeche:.0f} m2')
    glb(os.path.join(lib.OUT_DIR, 'buesche.glb'), netze)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ziel = next((a.split('=', 1)[1] for a in args if a.startswith('vorschau=')), None)
    if 'karten' in args:
        karten()
    if 'zweige' in args:
        zweige(ziel)
