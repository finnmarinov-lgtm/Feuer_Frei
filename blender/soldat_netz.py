"""Werkzeug für die Spielfigur (soldat.py): Flächen aus Formeln, Stoffsimulation, Bildblatt und GLB.

Jedes Teil der Figur ist ein Stück Fläche P(u, v) mit u, v von 0 bis 1 und bekommt ein eigenes Rechteck auf dem
gemeinsamen Bildblatt. Die Form wird an jedem Bildpunkt ausgerechnet, Falten und Nähte kommen als Höhe dazu. Daraus
entstehen drei Dinge aus einem Guss: das feine und das grobe Netz (Punkte auf der Fläche), die Normalmap (feine Form
gegen Netz) und die Bemalung (weiß an jedem Bildpunkt, wo am Körper sie ist). Ein Backlauf mit Cycles ist nicht nötig.
Koordinaten wie in Blender: x = rechts, y = vorn, z = oben, Meter.
"""
import json
import math
import os
import struct
import subprocess

import numpy as np

TAU = 2 * math.pi


def norm(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def stufe(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def misch(a, b, t):
    return a + (b - a) * t


def kurve(xs, ys):
    """Glatte Kurve durch die Stützstellen, ohne Überschwinger (kubisch, Steigungen begrenzt)."""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    if xs[0] > xs[-1]:
        xs, ys = xs[::-1], ys[::-1]
    h = np.diff(xs)
    d = np.diff(ys, axis=0) / (h if ys.ndim == 1 else h[:, None])
    m = np.zeros_like(ys)
    m[0], m[-1] = d[0], d[-1]
    a, b = d[:-1], d[1:]
    m[1:-1] = np.where(a * b > 0, 2 * a * b / np.where(a * b > 0, a + b, 1), 0)

    def f(x):
        x = np.clip(np.asarray(x, float), xs[0], xs[-1])
        i = np.clip(np.searchsorted(xs, x, side='right') - 1, 0, len(h) - 1)
        t = (x - xs[i]) / h[i]
        hh = h[i]
        if ys.ndim > 1:
            t, hh = t[..., None], hh[..., None]
        return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * hh * m[i]
                + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * hh * m[i + 1])
    return f


# ---------- Flächen ----------

class Rohr:
    """Schlauch durch Querschnitte (Mitte, rx, ry[, p]): rx entlang seite, ry quer dazu, p > 2 = eckiger."""

    def __init__(self, ringe, seite=(1, 0, 0), start=0.0, n=240):
        c = np.array([r[0] for r in ringe], float)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
        self.lang = s[-1]
        t = np.linspace(0, s[-1], n)
        # Mitte weich durch die Punkte (Catmull-Rom), damit Knicke rund laufen
        m = np.gradient(c, s, axis=0) if len(c) > 2 else np.repeat((c[1:] - c[:1]) / s[-1], 2, 0)
        i = np.clip(np.searchsorted(s, t, side='right') - 1, 0, len(c) - 2)
        h = (s[i + 1] - s[i])[:, None]
        q = ((t - s[i]) / h[:, 0])[:, None]
        self.c = ((1 + 2 * q) * (1 - q) ** 2 * c[i] + q * (1 - q) ** 2 * h * m[i] + q * q * (3 - 2 * q) * c[i + 1]
                  + q * q * (q - 1) * h * m[i + 1])
        tan = norm(np.gradient(self.c, axis=0))
        u = np.array(seite, float)
        us = []
        for k in range(n):
            u = u - tan[k] * u.dot(tan[k])
            u = u / np.linalg.norm(u)
            us.append(u.copy())
        self.tan, self.u = tan, np.array(us)
        self.w = np.cross(tan, self.u)
        self.t = t / s[-1]
        self.s = s / s[-1]
        self.r = kurve(self.s, [[r[1], r[2], r[3] if len(r) > 3 else 2.0] for r in ringe])
        self.start = start

    def rahmen(self, v):
        """Mitte, seite, quer an der Stelle v"""
        v = np.asarray(v, float)
        f = lambda a: np.stack([np.interp(v, self.t, a[:, k]) for k in range(3)], -1)
        return f(self.c), norm(f(self.u)), norm(f(self.w))

    def __call__(self, U, V):
        c, a, b = self.rahmen(V)
        r = self.r(np.asarray(V, float))
        w = self.start + TAU * U
        cs, sn = np.cos(w), np.sin(w)
        e = 2 / r[..., 2]
        x = np.sign(cs) * np.abs(cs) ** e * r[..., 0]
        y = np.sign(sn) * np.abs(sn) ** e * r[..., 1]
        return c + a * x[..., None] + b * y[..., None]


def profil(t, breite, tiefe, r):
    """Querschnitt eines Kissens: außen die Wand hoch, runde Kante, oben entlang. t 0..1 -> (Lage -1..1, Tiefe 0..1)"""
    r = min(r, tiefe * 0.95, breite * 0.45)
    wand, bogen, oben = tiefe - r, r * math.pi / 2, breite - 2 * r
    g = 2 * wand + 2 * bogen + oben
    s = np.asarray(t, float) * g
    h = np.minimum(s, g - s)
    x = np.where(h < wand, 0, np.where(h < wand + bogen, r * (1 - np.cos(np.clip(h - wand, 0, bogen) / max(r, 1e-6))),
                                       r + h - wand - bogen))
    d = np.where(h < wand, h, np.where(h < wand + bogen, wand + r * np.sin(np.clip(h - wand, 0, bogen) / max(r, 1e-6)), tiefe))
    a = np.where(s < g / 2, -breite / 2 + x, breite / 2 - x)
    return a, d / tiefe, g


class Kissen:
    """Tasche oder Platte auf einer Grundfläche: basis(a, b) -> (Punkt, Normale), a quer, b hoch in Metern."""

    def __init__(self, basis, breite, hoch, tiefe, r=0.008, ecke=0.008, umriss=None, dicke=None, r2=None):
        self.basis, self.b, self.h, self.d, self.r = basis, breite, hoch, tiefe, r
        self.r2 = r if r2 is None else r2
        self.ecke, self.umriss, self.dicke = ecke, umriss, dicke
        self.gu = profil(0.0, breite, tiefe, self.r)[2]
        self.gv = profil(0.0, hoch, tiefe, self.r2)[2]

    def lage(self, U, V):
        a, du, _ = profil(U, self.b, self.d, self.r)
        b, dv, _ = profil(V, self.h, self.d, self.r2)
        q = np.clip((np.abs(b) - (self.h / 2 - self.ecke)) / max(self.ecke, 1e-6), 0, 1)
        k = 1 - self.ecke * (1 - np.sqrt(np.maximum(0, 1 - q * q))) / (self.b / 2)
        if self.umriss:
            k = k * self.umriss(b / (self.h / 2))
        return a * k, b, du * dv

    def __call__(self, U, V):
        a, b, d = self.lage(U, V)
        p, n = self.basis(a, b)
        t = self.d * d
        if self.dicke:
            t = t * self.dicke(a / (self.b / 2), b / (self.h / 2))
        return p + n * t[..., None]

    def linien(self, nu, nv, fein=True):
        """Gitterlinien: Wand und Kante bekommen eigene, der Rest gleichmäßig"""
        def reihe(breite, g, n, r):
            r = min(r, self.d * 0.95, breite * 0.45)
            w, bo = (self.d - r) / g, r * math.pi / 2 / g
            rand = [0, w + bo * 0.12, w + bo] if fein else [0, w + bo * 0.6]
            return np.array(rand + list(np.linspace(rand[-1], 1 - rand[-1], n + 1)[1:-1]) + [1 - x for x in rand[::-1]])
        return reihe(self.b, self.gu, nu, self.r), reihe(self.h, self.gv, nv, self.r2)


class Riemen:
    """Gurt entlang eines Pfads, liegt flach auf: Querschnitt (Rand unten, Rand oben, ... ) mit Normalen je Punkt."""

    def __init__(self, pfad, normalen, breite, dicke, zu=False, ende=0.0):
        c = np.array(pfad, float)
        n = norm(np.array(normalen, float))
        if zu:
            c, n = np.vstack([c, c[:1]]), np.vstack([n, n[:1]])
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
        self.lang, s = s[-1], s / s[-1]
        m = np.gradient(c, s, axis=0)
        if zu:
            k = (c[1] - c[-2]) / (s[1] + 1 - s[-2])
            m[0] = m[-1] = k
        self.k = (s, c, m, n)
        self.b, self.d, self.ende = breite, dicke, ende

    def linien(self, n):
        e = self.ende / self.lang
        return np.concatenate([[0, e], np.linspace(e, 1 - e, n + 1)[1:-1], [1 - e, 1]]) if self.ende else np.linspace(0, 1, n + 1)

    def __call__(self, U, V):
        s, c, m, n = self.k
        V = np.asarray(V, float)
        i = np.clip(np.searchsorted(s, V, side='right') - 1, 0, len(s) - 2)
        h = (s[i + 1] - s[i])[..., None]
        q = ((V - s[i])[..., None]) / h
        p = ((1 + 2 * q) * (1 - q) ** 2 * c[i] + q * (1 - q) ** 2 * h * m[i] + q * q * (3 - 2 * q) * c[i + 1] + q * q * (q - 1) * h * m[i + 1])
        t = norm((6 * q * q - 6 * q) * (c[i] - c[i + 1]) / h + (3 * q * q - 4 * q + 1) * m[i] + (3 * q * q - 2 * q) * m[i + 1])
        nn = norm(misch(n[i], n[i + 1], q))
        seite = norm(np.cross(t, nn))
        a, d, _ = profil(U, self.b, self.d, self.d * 0.6)
        if self.ende:
            # Enden geschlossen: läuft auf dem letzten Stück auf die Grundfläche zu
            d = d * np.clip(np.minimum(V, 1 - V) * self.lang / self.ende, 0, 1)
        return p + seite * a[..., None] + nn * (d * self.d)[..., None]


# ---------- Rauschen ----------

def _hash(i, j, k, seed):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffffff) / float(0xffffff)


def rausch(P, freq, seed=0, okt=1, gain=0.5):
    """Wertrauschen im Raum (P in Metern), 0..1"""
    out, a, g = 0, 1.0, 0.0
    f = np.asarray(freq, float)
    for o in range(okt):
        q = P * f + 100.37 + o * 17.1
        i = np.floor(q).astype(np.int64)
        t = q - i
        t = t * t * (3 - 2 * t)
        s = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = ((t[..., 0] if dx else 1 - t[..., 0]) * (t[..., 1] if dy else 1 - t[..., 1]) * (t[..., 2] if dz else 1 - t[..., 2]))
                    s = s + w * _hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed + o)
        out = out + a * s
        g += a
        a *= gain
        f = f * 2.03
    return out / g


def weich(a, s, wrap=False, achsen=(0, 1)):
    """Gauß-Weichzeichner, wrap: in u-Richtung geschlossen (erste und letzte Spalte sind dieselbe Stelle)"""
    if s <= 0.3:
        return a
    r = int(math.ceil(s * 2.6))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    x = a.astype(np.float32)
    for ax in achsen:
        n = x.shape[ax]
        idx = np.arange(-r, n + r)
        idx = np.mod(idx, n - 1) if (wrap and ax == 1) else np.clip(idx, 0, n - 1)
        y = np.take(x, idx, axis=ax)
        # Faltung über laufende Fenster, Schritt für Schritt (klein genug)
        out = np.zeros_like(x)
        for i, w in enumerate(k):
            sl = [slice(None)] * x.ndim
            sl[ax] = slice(i, i + n)
            out += w * y[tuple(sl)]
        x = out
    return x


def groesser(a, ph, pw, wrap=False):
    """Feld (nv, nu, k) kubisch auf ph x pw Punkte bringen (Ecken bleiben Ecken)"""
    def achse(x, n, ax, zu):
        m = x.shape[ax]
        t = np.linspace(0, m - 1, n)
        i = np.minimum(t.astype(int), m - 2)
        q = (t - i).reshape([-1 if k == ax else 1 for k in range(x.ndim)])

        def g(j):
            j = np.mod(j, m - 1) if zu else np.clip(j, 0, m - 1)
            return np.take(x, j, axis=ax)
        a0, b0, c0, d0 = g(i - 1), g(i), g(i + 1), g(i + 2)
        return b0 + 0.5 * q * (c0 - a0 + q * (2 * a0 - 5 * b0 + 4 * c0 - d0 + q * (3 * (b0 - c0) + d0 - a0)))
    return achse(achse(np.asarray(a, np.float32), ph, 0, False), pw, 1, wrap)


def tupfen(A, u, v):
    """Bilinear aus dem Feld A an den Stellen u, v (0..1)"""
    h, w = A.shape[:2]
    x, y = np.clip(np.asarray(u) * (w - 1), 0, w - 1), np.clip(np.asarray(v) * (h - 1), 0, h - 1)
    i, j = np.minimum(x.astype(int), w - 2), np.minimum(y.astype(int), h - 2)
    s, t = (x - i)[..., None], (y - j)[..., None]
    B = A if A.ndim == 3 else A[..., None]
    r = (B[j, i] * (1 - s) + B[j, i + 1] * s) * (1 - t) + (B[j + 1, i] * (1 - s) + B[j + 1, i + 1] * s) * t
    return r if A.ndim == 3 else r[..., 0]


def ableitung(P, zu):
    pu = np.empty_like(P)
    pu[:, 1:-1] = P[:, 2:] - P[:, :-2]
    if zu:
        pu[:, 0] = pu[:, -1] = P[:, 1] - P[:, -2]
    else:
        pu[:, 0], pu[:, -1] = 2 * (P[:, 1] - P[:, 0]), 2 * (P[:, -1] - P[:, -2])
    pv = np.empty_like(P)
    pv[1:-1] = P[2:] - P[:-2]
    pv[0], pv[-1] = 2 * (P[1] - P[0]), 2 * (P[-1] - P[-2])
    return pu, pv


def normalen(P, zu, sinn):
    pu, pv = ableitung(P, zu)
    n = np.cross(pu, pv) * sinn
    l = np.linalg.norm(n, axis=-1)
    schlecht = l < 1e-12
    n = n / np.maximum(l, 1e-12)[..., None]
    if schlecht.any():
        # Pole: Mittel der Nachbarreihe
        for r in np.unique(np.nonzero(schlecht)[0]):
            k = r + 1 if r + 1 < len(n) and not schlecht[r + 1].all() else r - 1
            n[r][schlecht[r]] = norm(n[k].mean(0, keepdims=True))[0]
    return n


# ---------- Stoffsimulation ----------

def stoff(teile, koerper, bilder=30, wachs=0.08, biegung=1.2, zug=12.0, masse=0.25, guete=6, faeden=4):
    """Kleidung fallen lassen: teile = [(P, Halt 0..1, Maske oder None)] mit gemeinsamen Punkten am Saum, koerper =
    Flächen darunter. Der Stoff ist um wachs länger als seine Form, liegt auf dem Körper auf und wirft Falten.
    Mit einem vierten Eintrag (Zielform) wird er am festgehaltenen Rand dorthin geschoben: so staucht sich die Hose."""
    import bpy
    ziel = [t[3] if len(t) > 3 else t[0] for t in teile]
    teile = [t[:3] for t in teile]
    pts = np.concatenate([p.reshape(-1, 3) for p, _, _ in teile])
    pin = np.concatenate([h.reshape(-1) for _, h, _ in teile])
    key = np.round(pts / 2e-5).astype(np.int64)
    _, erst, rueck = np.unique(key, axis=0, return_index=True, return_inverse=True)
    rueck = rueck.reshape(-1)
    faces, off = [], 0
    for p, _, maske in teile:
        nv, nu = p.shape[:2]
        i = np.arange(nv * nu).reshape(nv, nu) + off
        q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1)
        if maske is not None:
            q = q[maske]
        faces.append(rueck[q.reshape(-1, 4)])
        off += nv * nu
    faces = [list(dict.fromkeys(f)) for f in np.concatenate(faces).tolist()]
    faces = [f for f in faces if len(f) > 2]
    me = bpy.data.meshes.new('Stoff')
    me.from_pydata(pts[erst].tolist(), [], faces)
    o = bpy.data.objects.new('Stoff', me)
    bpy.context.scene.collection.objects.link(o)
    o.shape_key_add(name='Basis')
    sk = o.shape_key_add(name='Ziel')
    sk.data.foreach_set('co', np.concatenate([z.reshape(-1, 3) for z in ziel])[erst].astype(np.float32).ravel())
    for f, w in ((1, 0.0), (int(bilder * 0.6), 1.0)):
        sk.value = w
        sk.keyframe_insert('value', frame=f)
    vg = o.vertex_groups.new(name='halt')
    for i, w in enumerate(pin[erst]):
        if w > 0:
            vg.add([i], float(w), 'REPLACE')
    for k, p in enumerate(koerper):
        nv, nu = p.shape[:2]
        i = np.arange(nv * nu).reshape(nv, nu)
        q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
        # Vorderseiten nach außen, sonst zieht der Körper den Stoff nach innen
        nn = np.cross(p[1:, 1:] - p[:-1, :-1], p[1:, :-1] - p[:-1, 1:])
        if np.sum(nn * (p[:-1, :-1] - p.mean(axis=1, keepdims=True)[:-1])) < 0:
            q = q[:, ::-1]
        m = bpy.data.meshes.new(f'Koerper{k}')
        m.from_pydata(p.reshape(-1, 3).tolist(), [], q.tolist())
        b = bpy.data.objects.new(f'Koerper{k}', m)
        bpy.context.scene.collection.objects.link(b)
        b.modifiers.new('K', 'COLLISION')
        b.collision.thickness_outer = 0.004
        b.collision.cloth_friction = 12
    c = o.modifiers.new('C', 'CLOTH')
    s = c.settings
    s.quality = guete
    s.mass = masse
    s.tension_stiffness = s.compression_stiffness = zug
    s.shear_stiffness = zug * 0.5
    s.bending_stiffness = biegung
    s.tension_damping = s.compression_damping = 8
    s.bending_damping = 0.8
    s.air_damping = 2
    s.vertex_group_mass = 'halt'
    s.pin_stiffness = 1
    s.shrink_min = s.shrink_max = -wachs
    c.collision_settings.distance_min = 0.004
    c.collision_settings.collision_quality = 2
    c.point_cache.frame_start, c.point_cache.frame_end = 1, bilder
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, bilder
    for f in range(1, bilder + 1):
        sc.frame_set(f)
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    neu = np.empty(len(erst) * 3, np.float32)
    ev.data.vertices.foreach_get('co', neu)
    neu = neu.reshape(-1, 3)[rueck]
    out, off = [], 0
    for p, _, _ in teile:
        n = p.shape[0] * p.shape[1]
        out.append(neu[off:off + n].reshape(p.shape))
        off += n
    return out


# ---------- Bilder ----------

def lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def hexfarbe(h):
    return lin([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def webp(arr, pfad, q):
    """Bild (0..1, oben zuerst) über ffmpeg als WebP speichern"""
    h, w = arr.shape[:2]
    d = (np.clip(arr[..., :3], 0, 1) * 255 + 0.5).astype(np.uint8).tobytes()
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    art = ['-c:v', 'libwebp', '-quality', str(q), '-compression_level', '6'] if pfad.endswith('.webp') else []
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-i', '-',
                    *art, pfad], input=d, check=True)


def packen(groessen, breite):
    """Rechtecke (w, h) in Regale legen; Ergebnis: Plätze und gebrauchte Höhe"""
    reihe = sorted(range(len(groessen)), key=lambda i: (-groessen[i][1], -groessen[i][0]))
    regale, platz, y = [], {}, 0
    for i in reihe:
        w, h = groessen[i]
        for r in regale:
            if r[2] + w <= breite and h <= r[1]:
                platz[i] = (r[2], r[0])
                r[2] += w
                break
        else:
            regale.append([y, h, w])
            platz[i] = (0, y)
            y += h
    return [platz[i] for i in range(len(groessen))], y


# ---------- GLB ----------

def glb(pfad, knoten, netze, stoffe, bilder, extra=None):
    """knoten: [(Name, Vater, Lage in Blender-Koordinaten)], netze: [(Name, Material, V, N, UV, Knochen, Gewichte, Index)],
    stoffe: [glTF-Material], bilder: [Datei], extra: {Knoten: {Name: Richtung}} (kommt im Spiel in userData an). Lage als 16-Bit-Zahlen (KHR_mesh_quantization): halb so groß."""
    um = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1)
    puffer, views, acc = bytearray(), [], []

    def view(b, ziel=None, stride=None):
        puffer.extend(b'\0' * (-len(puffer) % 4))
        v = {'buffer': 0, 'byteOffset': len(puffer), 'byteLength': len(b)}
        if ziel:
            v['target'] = ziel
        if stride:
            v['byteStride'] = stride
        puffer.extend(b)
        views.append(v)
        return len(views) - 1

    def zugriff(a, typ, art, stride=None, normiert=False, ziel=34962, **mehr):
        d = {'bufferView': view(a.tobytes(), ziel, stride), 'componentType': typ, 'count': len(a), 'type': art, **mehr}
        if normiert:
            d['normalized'] = True
        acc.append(d)
        return len(acc) - 1

    nodes, wo = [], {}
    ort = {n: np.array(p, float) for n, _, p in knoten}
    for n, vater, p in knoten:
        d = um(np.array(p, float) - (ort[vater] if vater else 0))
        wo[n] = len(nodes)
        nodes.append({'name': n, 'translation': [round(float(x), 6) for x in d]})
        if extra and n in extra:
            nodes[-1]['extras'] = {k: [round(float(x), 5) for x in um(np.asarray(v, float))] for k, v in extra[n].items()}
        if vater:
            nodes[wo[vater]].setdefault('children', []).append(wo[n])
    meshes = []
    G = 2.0  # Kantenlänge des Zahlenbereichs in Metern (Figur 1,76 m)
    for name, mat, V, N, UV, J, W, I in netze:
        q = np.round(um(V) / G * 32767).astype('<i2')
        q4 = np.zeros((len(q), 4), '<i2')
        q4[:, :3] = q
        nn = np.zeros((len(q), 4), 'i1')
        nn[:, :3] = np.round(norm(um(N)) * 127)
        at = {'POSITION': zugriff(q4, 5122, 'VEC3', 8, True, min=q.min(0).tolist(), max=q.max(0).tolist()),
              'NORMAL': zugriff(nn, 5120, 'VEC3', 4, True), 'TEXCOORD_0': zugriff(np.round(np.clip(UV, 0, 1) * 65535).astype('<u2'), 5123, 'VEC2', 4, True),
              'JOINTS_0': zugriff(J.astype('u1'), 5121, 'VEC4', 4), 'WEIGHTS_0': zugriff(W.astype('u1'), 5121, 'VEC4', 4, True)}
        idx = zugriff(I.reshape(-1).astype('<u2'), 5123, 'SCALAR', ziel=34963)
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': idx, 'material': mat}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1, 'scale': [G, G, G]})
        nodes[0].setdefault('children', []).append(len(nodes) - 1)
    images = []
    for b in bilder:
        images.append({'bufferView': view(open(b, 'rb').read()), 'mimeType': 'image/webp'})
    j = {'asset': {'version': '2.0', 'generator': 'Feuer Frei soldat.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes, 'meshes': meshes,
         'materials': stoffe, 'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(len(images))],
         'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}], 'images': images, 'accessors': acc, 'bufferViews': views,
         'extensionsUsed': ['EXT_texture_webp', 'KHR_mesh_quantization'], 'extensionsRequired': ['EXT_texture_webp', 'KHR_mesh_quantization']}
    puffer.extend(b'\0' * (-len(puffer) % 4))
    j['buffers'] = [{'byteLength': len(puffer)}]
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(pfad, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(puffer)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(puffer), b'BIN\0') + bytes(puffer))
    return os.path.getsize(pfad)
