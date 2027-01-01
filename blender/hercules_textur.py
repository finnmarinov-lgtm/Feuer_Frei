"""Haut der C-130 (hercules.py), selbst gemalt nach Fotos echter Maschinen: mattes Grau, Blechfelder mit Fugen und Nieten,
Klappen und Ruder, Wartungsdeckel, Ruß hinter den Triebwerken, Schmutzfahnen, Scheiben, Laderaum.

Gemalt wird im Raum, nicht auf dem Bild: Für jeden Bildpunkt ist bekannt, wo am Flugzeug er liegt (rastern), die Fugen
stehen also mit echten Maßen da und laufen über die Grenzen der Felder hinweg weiter. Dazu kommt gebackene
Umgebungsverdeckung (Cycles). Ergebnis: vier Bilder in blender/hercules/ (Farbe, Relief, Rauheit und Metall, Licht im
Laderaum). Liegen sie schon da, nimmt build_transport sie; neu malen: Umgebungsvariable HERCULES_NEU=1.
"""
import math
import os
import bpy
import numpy as np
from lib import _bsdf
from hercules import ACHSEN, BODEN, BUG, HECK, PROP, RADOM, FLOSSE, fluegel_vk, halber_ring, oeffnung

ORT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hercules')
BILDER = ('haut', 'nor', 'arm', 'licht')
f32 = np.float32


def rgb(r, g, b):
    return np.array([r, g, b], f32) / 255


GRAU = rgb(143, 148, 151)       # mattes Tarngrau
UNTEN = rgb(154, 159, 162)      # Unterseite etwas heller
DUNKEL = rgb(92, 97, 101)
FAST = rgb(40, 42, 44)
METALL = rgb(150, 148, 143)


# ---------- Rauschen im Raum ----------
_G = np.random.default_rng(7).random((48, 48, 48)).astype(f32)


def rausch(x, y, z, oktaven=3):
    """weiches Rauschen (0 bis 1, Mitte 0,5) an Punkten im Raum, eine Einheit = eine Zelle"""
    out, amp, summe = np.zeros_like(x, f32), 1.0, 0.0
    for o in range(oktaven):
        k = 2 ** o
        q = [np.asarray(c * k + 13.7 * o + 100, f32) for c in (x, y, z)]
        i = [np.floor(c).astype(np.int32) for c in q]
        t = [c - n for c, n in zip(q, i)]
        t = [c * c * (3 - 2 * c) for c in t]
        i = [n % 48 for n in i]
        j = [(n + 1) % 48 for n in i]
        a = _G[i[0], i[1], i[2]] * (1 - t[2]) + _G[i[0], i[1], j[2]] * t[2]
        b = _G[i[0], j[1], i[2]] * (1 - t[2]) + _G[i[0], j[1], j[2]] * t[2]
        c = _G[j[0], i[1], i[2]] * (1 - t[2]) + _G[j[0], i[1], j[2]] * t[2]
        d = _G[j[0], j[1], i[2]] * (1 - t[2]) + _G[j[0], j[1], j[2]] * t[2]
        out += amp * ((a * (1 - t[1]) + b * t[1]) * (1 - t[0]) + (c * (1 - t[1]) + d * t[1]) * t[0])
        summe += amp
        amp *= 0.5
    return out / summe


def stufe(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def zufall(*n):
    """fester Zufallswert je ganzzahligem Feld"""
    h = np.zeros(np.broadcast(*n).shape)
    for k, a in enumerate(n):
        h = h + np.asarray(a, float) * (12.9898 + 65.17 * k)
    return np.modf(np.abs(np.sin(h) * 43758.5453))[0].astype(f32)


# ---------- Schrift ----------
_schrift = {}


def schriftbild(text, dichte):
    """Text als Bild, Buchstabenhöhe 1 m bei dichte Punkten je Meter; liefert (Bild, Breite in Metern)"""
    key = (text, round(dichte, 1))
    if key in _schrift:
        return _schrift[key]
    cu = bpy.data.curves.new('t', type='FONT')
    cu.font = bpy.data.fonts.load('C:/Windows/Fonts/arialbd.ttf', check_existing=True)
    cu.body = text
    cu.size = 1 / 0.716   # Großbuchstaben der Arial sind 0,716 hoch
    cu.resolution_u = 4
    o = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.calc_loop_triangles()
    v = np.array([p.co[:2] for p in me.vertices])
    tri = np.array([t.vertices[:] for t in me.loop_triangles])
    bpy.data.objects.remove(o, do_unlink=True)
    S = 4
    q = dichte * S
    breite = v[:, 0].max()
    W, H = int(breite * q) + 4 * S, int(1.3 * q) + 4 * S
    W, H = W + -W % S, H + -H % S
    im = np.zeros((H, W), f32)
    P = np.stack([v[:, 0] * q + S, (1.05 - v[:, 1]) * q + S], -1)
    for a, b, c in P[tri]:
        x0, x1 = int(max(0, min(a[0], b[0], c[0]))), int(max(a[0], b[0], c[0])) + 2
        y0, y1 = int(max(0, min(a[1], b[1], c[1]))), int(max(a[1], b[1], c[1])) + 2
        X, Y = np.meshgrid(np.arange(x0, min(x1, W)) + 0.5, np.arange(y0, min(y1, H)) + 0.5)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-9 or not X.size:
            continue
        s = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / d
        t = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / d
        im[y0:y1, x0:x1] = np.maximum(im[y0:y1, x0:x1], (s >= -1e-6) & (t >= -1e-6) & (s + t <= 1 + 1e-6))
    im = im.reshape(H // S, S, W // S, S).mean((1, 3))
    _schrift[key] = (im, breite)
    return _schrift[key]


# ---------- ein Feld der Haut ----------
class Feld:
    def __init__(self, m, name):
        f = m.netz.felder[name]
        self.m, self.name, self.k = m, name, f['k']
        self.s = s = (slice(f['y'], f['y'] + f['h']), slice(f['x'], f['x'] + f['w']))
        py, px = np.mgrid[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']].astype(f32)
        px, py = px + 0.5 - f['x'] - f['rand'], py + 0.5 - f['y'] - f['rand']
        self.u, self.v = (f['u1'] - py / f['k'], f['v0'] + px / f['k']) if f['rot'] else (f['u0'] + px / f['k'], f['v0'] + py / f['k'])
        self.da = m.da[s]
        self.x, self.y, self.z = (m.P[s][..., i] for i in range(3))
        self.n = m.Nr[s]
        self.ax = np.abs(self.x)
        self.col, self.rau, self.met = m.col[s], m.rau[s], m.met[s]
        self.fuge, self.niet, self.hoch, self.licht = m.fuge[s], m.niet[s], m.hoch[s], m.licht[s]
        self.schmutz = m.schmutz[s]

    # Deckung einer Linie bzw. Fläche, d = Abstand in Metern
    def linie(self, d, w):
        px = max(w * self.k, 1.0)
        return np.clip(px / 2 + 0.5 - np.abs(d) * self.k, 0, 1) * min(1, w * self.k / 0.9)

    def flaeche(self, d):
        return np.clip(0.5 - d * self.k, 0, 1)

    def naht(self, d, w=0.018, wo=1.0, stark=1.0):
        np.maximum(self.fuge, self.linie(d, w) * wo * stark, out=self.fuge)

    def nieten(self, laengs, quer, p=0.09, r=0.011, wo=1.0, stark=0.7):
        r = max(r, 0.62 / self.k)
        p = max(p, 3.6 / self.k)
        d = np.hypot((laengs + p / 2) % p - p / 2, quer)
        np.maximum(self.niet, np.clip(0.5 + (r - d) * self.k, 0, 1) * wo * stark, out=self.niet)

    def doppel(self, laengs, quer, p=0.09, wo=1.0, ab=0.045, stark=0.7):
        """Nietenreihe auf beiden Seiten einer Fuge"""
        self.nieten(laengs, np.abs(quer) - ab, p, wo=wo, stark=stark)

    def farbe(self, c, a):
        a = np.asarray(a, f32)[..., None]
        self.col += (np.asarray(c, f32) - self.col) * a

    def setze(self, a, rau=None, met=None):
        if rau is not None:
            self.rau += (rau - self.rau) * a
        if met is not None:
            self.met += (met - self.met) * a

    def deckel(self, a, b, ca, cb, w, h, r=0.04, ton=0.0, wo=1.0, schrauben=True, fuge=0.018, hoehe=0.0):
        """Klappe oder Wartungsdeckel: Fuge rundum, innen Schrauben; Mitte (ca, cb) in den Koordinaten a und b"""
        qx, qy = np.abs(a - ca) - w / 2 + r, np.abs(b - cb) - h / 2 + r
        d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
        self.naht(d, fuge, wo)
        if schrauben and min(w, h) > 0.18:
            self.nieten(np.where(qx > qy, b - cb, a - ca), d + 0.045, 0.1, wo=wo * (d < 0), stark=0.55)
        g = self.flaeche(d) * wo
        if ton:
            self.col *= (1 + ton * g)[..., None]
        if hoehe:
            self.hoch += hoehe * g
        return d

    def rund(self, a, b, ca, cb, r, farbe=None, wo=1.0):
        d = np.hypot(a - ca, b - cb) - r
        self.naht(d, 0.016, wo)
        if farbe is not None:
            self.farbe(farbe, self.flaeche(d + 0.02) * wo)
        return d

    def schrift(self, text, a, b, ca, cb, h, farbe, deck=0.9, wo=1.0):
        """Text mittig bei (ca, cb): a läuft in Leserichtung, b nach oben"""
        im, br = schriftbild(text, max(6.0, h * self.k))
        q = max(6.0, h * self.k)
        X = ((a - ca) / h + br / 2) * q + 0.5
        Y = (1.05 - ((b - cb) / h + 0.5)) * q + 0.5
        H, W = im.shape
        ok = (X > 0) & (X < W - 1.01) & (Y > 0) & (Y < H - 1.01)
        if not ok.any():
            return
        x, y = X[ok], Y[ok]
        i, j = x.astype(int), y.astype(int)
        s, t = x - i, y - j
        c = np.zeros_like(self.u)
        c[ok] = (im[j, i] * (1 - s) + im[j, i + 1] * s) * (1 - t) + (im[j + 1, i] * (1 - s) + im[j + 1, i + 1] * s) * t
        self.farbe(farbe, c * deck * wo)

    def fahnen(self, a, b, punkte, farbe=(0.16, 0.14, 0.12)):
        """Schmutzfahnen: ab (a0, b0) in Richtung +a, Länge, Breite, Stärke"""
        s = np.zeros_like(self.u)
        for a0, b0, l, w, st in punkte:
            t = (a - a0) / l
            m = (t > -0.02) & (t < 1) & (np.abs(b - b0) < w * 3)
            if m.any():
                br = w * (0.45 + 0.75 * t[m])
                s[m] = np.maximum(s[m], st * np.exp(-((b[m] - b0) / br) ** 2) * (1 - t[m]) ** 1.3 * stufe(-0.02, 0.02, t[m]))
        s *= 0.55 + 0.9 * rausch(a * 0.8, b * 14, a * 0, 2)
        self.farbe(np.array(farbe, f32), np.clip(s, 0, 0.95))


class Maler:
    def __init__(self, netz, objekt, N):
        self.netz, self.N = netz, N
        self.P = np.zeros((N, N, 3), f32)
        self.Nr = np.zeros((N, N, 3), f32)
        self.da = np.zeros((N, N), bool)
        self.rastern(objekt)
        self.col = np.broadcast_to(GRAU, (N, N, 3)).copy()
        self.rau = np.full((N, N), 0.56, f32)
        self.met = np.full((N, N), 0.05, f32)
        for name in ('fuge', 'niet', 'hoch', 'schmutz'):
            setattr(self, name, np.zeros((N, N), f32))
        self.licht = np.zeros((N, N, 3), f32)
        self.ebene = np.zeros((N, N, 3), f32)    # Wunschnormale flacher Scheiben
        self.eben = np.zeros((N, N), f32)

    def rastern(self, o):
        """je Bildpunkt Ort und Normale der Fläche, die dort liegt"""
        N = self.N
        me = o.data
        me.calc_loop_triangles()
        uv = np.zeros(len(me.loops) * 2, f32)
        me.uv_layers[0].data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        co = np.zeros(len(me.vertices) * 3, f32)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        no = np.zeros(len(me.loops) * 3, f32)
        me.corner_normals.foreach_get('vector', no)
        no = no.reshape(-1, 3)
        T = np.array([t.loops[:] for t in me.loop_triangles])
        L = np.zeros(len(me.loops), np.int32)
        me.loops.foreach_get('vertex_index', L)
        px = np.stack([uv[:, 0] * N, (1 - uv[:, 1]) * N], -1)
        for l in T:
            a, b, c = px[l]
            P, Q = co[L[l]], no[l]
            # linke Hälfte teilt sich Felder mit der rechten: rechts gewinnt
            if P[:, 0].mean() < -1e-4 and self.da[min(N - 1, int((a[1] + b[1] + c[1]) / 3)), min(N - 1, int((a[0] + b[0] + c[0]) / 3))]:
                continue
            x0, x1 = int(max(0, math.floor(min(a[0], b[0], c[0]) - 0.8))), int(min(N, math.ceil(max(a[0], b[0], c[0]) + 0.8)))
            y0, y1 = int(max(0, math.floor(min(a[1], b[1], c[1]) - 0.8))), int(min(N, math.ceil(max(a[1], b[1], c[1]) + 0.8)))
            d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if abs(d) < 1e-6:
                continue
            X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
            s = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / d
            t = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / d
            # drei Viertel Punkt Überstand, damit an den Rändern nichts fehlt
            e = 0.75 * max(np.hypot(*(b - a)), np.hypot(*(c - a)), np.hypot(*(c - b))) / abs(d)
            fest = (s >= -1e-4) & (t >= -1e-4) & (s + t <= 1.0001)
            m = (s >= -e) & (t >= -e) & (s + t <= 1 + e) & (fest | ~self.da[y0:y1, x0:x1])
            s, t = s[m][:, None], t[m][:, None]
            self.P[y0:y1, x0:x1][m] = P[0] * (1 - s - t) + P[1] * s + P[2] * t
            self.Nr[y0:y1, x0:x1][m] = Q[0] * (1 - s - t) + Q[1] * s + Q[2] * t
            self.da[y0:y1, x0:x1] |= m
        self.Nr /= np.maximum(np.linalg.norm(self.Nr, axis=-1, keepdims=True), 1e-6)

    def feld(self, name):
        return Feld(self, name)


# ---------- Rumpf ----------
RINGE = [RADOM, 12.62, 11.3, 9.55, 7.9, 6.25, 4.6, 2.9, 1.2, -0.5, -2.2, -3.9, -6.15, -7.9, -9.8, -11.7, -13.1]
STRINGER = [0.115, 0.25, 0.385, 0.52, 0.655, 0.79, 0.93]


def rumpf(F, seite):
    """Rumpf und Cockpit (seite: 1 rechts, -1 links, 0 beide): Koordinaten im Raum, y vorn"""
    y, z, ax = F.y, F.z, F.ax
    v = F.v
    nz = F.n[..., 2]
    ys = np.linspace(-14.8, 15.0, 600)
    halb = np.interp(y, ys, [halber_ring(q, 120)[2][-1] for q in ys]).astype(f32)
    t = v / np.maximum(halb, 0.05)
    haut = y < RADOM
    # Grundton: unten etwas heller, Bleche leicht verschieden
    F.farbe(UNTEN, stufe(0.15, -0.55, nz) * haut)
    R = np.array(RINGE[::-1])
    i = np.searchsorted(R, y)
    versatz = np.where(i % 2 == 0, 0.0, 0.055)
    St = np.array(STRINGER)
    j = np.searchsorted(St, t - versatz)
    F.col *= (1 + haut * ((zufall(i, j) - 0.5) * 0.15 + (zufall(i, j * 3 + 1, np.floor(y * 1.1)) - 0.5) * 0.04))[..., None]
    for r in RINGE:
        F.naht(y - r, 0.02)
        F.doppel(v, y - r, wo=haut)
    for s in STRINGER:
        d = (t - versatz - s) * halb
        F.naht(d, 0.016, haut)
        F.doppel(y, d, wo=haut)
    # Spanten und Stringer unter der Haut: feine Nietenreihen und ganz leicht eingefallenes Blech dazwischen
    F.nieten(v, (y + 0.25) % 0.52 - 0.26, 0.11, wo=haut, stark=0.34)
    F.nieten(y, (v % 0.46) - 0.23, 0.11, wo=haut, stark=0.26)
    F.hoch += haut * 0.0028 * np.cos((y + 0.25) / 0.52 * 2 * math.pi) * (0.5 + 0.5 * np.cos(v / 0.46 * 2 * math.pi))
    # Radarnase: glatter Kunststoff, dunkler, vorn vom Regen abgeschliffen
    nase = F.flaeche(RADOM - y)
    F.farbe(rgb(84, 88, 92), nase)
    F.setze(nase, rau=0.5, met=0.0)
    F.farbe(rgb(116, 119, 121), nase * stufe(14.55, 14.98, y) * (0.35 + 0.5 * rausch(ax * 6, y * 6, z * 6)))
    F.nieten(v, y - RADOM - 0.05, 0.16, stark=0.6)

    # Blendschutz vor den Scheiben
    blend = F.flaeche(np.maximum(np.maximum(ax - 1.02, 0.02 - (y - 13.02) * 0.0 - (z - 0.18)), np.maximum(12.3 - y, y - RADOM + 0.02)))
    F.farbe(rgb(58, 61, 64), blend)
    F.setze(blend, rau=0.8)

    # Vereisungsschutz: aufgenietete Platten in der Propellerebene, dazu der Warnstreifen
    pl = F.deckel(y, z, 5.45, 0.2, 1.5, 2.5, r=0.1, ton=0.05, wo=(np.abs(nz) < 0.8), hoehe=0.006)
    in_pl = pl < 0
    F.nieten(z, (y % 0.25) - 0.125, 0.12, wo=in_pl, stark=0.5)
    F.farbe(rgb(140, 52, 46), F.linie(y - PROP[0], 0.075) * (np.abs(z - 0.15) < 1.75) * 0.9)
    if seite:
        F.schrift('DANGER', F.u, z, seite * 5.86, 0.62, 0.13, rgb(140, 52, 46))
        F.schrift('PROPELLER', F.u, z, seite * 5.86, 0.42, 0.13, rgb(140, 52, 46))

    # runde Fenster am Laderaum
    for y0 in (8.35, 6.55, 1.0, -3.15):
        d = np.hypot(y - y0, z - 0.36)
        w = np.abs(nz) < 0.75
        F.farbe(rgb(116, 121, 124), F.flaeche(d - 0.27) * w)
        F.naht(d - 0.27, 0.02, w)
        F.nieten(np.arctan2(z - 0.36, y - y0) * 0.235, d - 0.235, 0.0925, wo=w, stark=0.8)
        scheibe(F, F.flaeche(d - 0.185) * w)
        F.hoch -= 0.012 * F.flaeche(d - 0.19) * w
    # Einstieg vorn links mit Fenster und Griff
    if seite < 0:
        tuer(F, 10.48, -0.92, 0.94, 1.76, fenster=(10.48, -0.4))
        F.schrift('RESCUE', F.u, z, -9.55, -0.35, 0.12, rgb(196, 160, 40))
        F.farbe(rgb(196, 160, 40), F.flaeche(np.maximum(np.abs(z + 0.52) - 0.03, np.abs(y - 9.62) - 0.2)) * 0.9)
    elif seite > 0:
        F.deckel(y, z, 10.5, -0.75, 0.62, 0.8, r=0.08, ton=0.03)
        F.deckel(y, z, 9.75, -1.05, 0.42, 0.34, ton=-0.05)
    # Türen der Fallschirmspringer vor der Rampe, davor das Abweisblech
    tuer(F, -5.35, -0.32, 0.92, 1.84, fenster=(-5.35, 0.22))
    F.deckel(y, z, -4.45, -0.35, 0.5, 1.6, r=0.04, ton=0.05, hoehe=0.006)
    F.farbe(rgb(122, 60, 52), F.linie(np.maximum(np.abs(y + 5.35) - 0.52, np.abs(z + 0.32) - 0.98), 0.028) * 0.75)
    # Notausstiege oben, Deckel rundum
    for y0, x0 in ((10.4, 0.0), (-4.75, 0.0)):
        w = nz > 0.5
        F.deckel(y, ax, y0, x0, 0.75, 0.8, r=0.12, ton=0.04, wo=w)
        F.farbe(rgb(196, 160, 40), F.linie(np.maximum(np.abs(y - y0) - 0.45, ax - 0.47), 0.03) * w * 0.8)
    for y0, z0, w, h, to in ((12.2, -0.75, 0.5, 0.42, -0.06), (11.55, -1.15, 0.4, 0.5, 0.05), (9.0, -1.35, 0.7, 0.4, -0.05), (7.4, -0.85, 0.42, 0.3, 0.07), (3.4, 0.75, 0.6, 0.4, 0.05),
                             (-0.8, 0.95, 0.44, 0.34, -0.07), (-2.0, 0.55, 0.5, 0.3, 0.06), (-7.2, 1.55, 0.6, 0.36, 0.05), (-8.9, 1.35, 0.5, 0.5, -0.05), (-10.7, 1.75, 0.6, 0.3, 0.06),
                             (-12.4, 1.95, 0.5, 0.26, -0.06), (8.9, 1.25, 0.5, 0.3, 0.05)):
        if seite:
            F.deckel(y, z, y0 + 0.12 * seite, z0, w, h, ton=to, wo=np.abs(nz) < 0.86)
    # Bugfahrwerk: Klappen unter dem Bauch; Trittflächen oben
    w = nz < -0.45
    F.deckel(y, ax, 10.9, 0.0, 2.5, 1.12, r=0.05, ton=0.04, wo=w, fuge=0.028)
    F.naht(ax, 0.028, w * (np.abs(y - 10.9) < 1.25))
    for y0 in (8.1, 6.9, 4.2, 2.3, -1.2, -2.9, -4.8):
        F.deckel(y, ax, y0, 0.42, 0.5, 0.42, ton=0.05 * (1 if int(y0 * 10) % 2 else -1), wo=w)
    # Rand der Rampenöffnung: dunkle Dichtung, abgestoßene Kante
    rand = np.interp(-y, [6.2, 9.0, 11.0, 11.6], [1.5, 1.42, 1.08, 0.86]).astype(f32)
    offen = (y < BUG + 0.12) & (y > HECK - 0.12) & (nz < 0.35)
    F.farbe(rgb(70, 72, 73), F.flaeche(ax - rand - 0.07) * offen)
    F.naht(ax - rand - 0.075, 0.02, offen)
    F.doppel(y, ax - rand - 0.16, wo=offen, ab=0.02)

    # Kennung
    if seite:
        F.schrift('714', F.u, z, seite * 9.15, 0.98, 0.42, rgb(62, 66, 70))
        F.schrift('EXIT', F.u, z, seite * -5.35, 0.82, 0.12, rgb(196, 160, 40))
        F.schrift('CUT HERE FOR EMERGENCY RESCUE', F.u, z, seite * -7.1, 0.75, 0.07, rgb(196, 160, 40))
        F.schrift('30-714', F.u, z, seite * -9.6, 1.62, 0.16, rgb(62, 66, 70))

    # Schmutz: Regenstreifen am Rumpf hinunter, Schlieren nach hinten, Abgas hinter den inneren Triebwerken
    lauf = rausch(y * 5.5, z * 0.35, ax * 0.35 + 7, 3)
    zug = rausch(y * 0.35, z * 7, ax * 7, 3)
    grob = rausch(y * 0.55, z * 0.8, ax * 0.8, 3)
    F.col *= (1 - haut * (0.32 * np.clip(lauf - 0.5, 0, 1) * stufe(1.7, 0.4, z) + 0.26 * np.clip(zug - 0.48, 0, 1)) + haut * 0.2 * (grob - 0.5))[..., None]
    bauch = stufe(-0.35, -0.95, nz) * haut
    F.farbe(rgb(74, 70, 64), bauch * (0.1 + 0.5 * np.clip(rausch(y * 0.5, ax * 6, z, 3) - 0.35, 0, 1)))
    F.farbe(rgb(66, 62, 58), haut * stufe(0.5, -4.5, y) * np.exp(-((z - 1.0) / 0.7) ** 2) * stufe(-14, -5, y) * 0.24 * (0.5 + rausch(y * 0.4, z * 6, ax * 3)))
    rng = np.random.default_rng(31 + seite)
    F.fahnen(-y, v, [(-rng.uniform(-10, 13), rng.uniform(0.6, 7.0), rng.uniform(0.7, 2.6), rng.uniform(0.02, 0.05), rng.uniform(0.2, 0.5)) for _ in range(46)])
    # hinter dem Fahrwerkskasten
    F.farbe(rgb(66, 62, 56), haut * np.exp(-((z + 1.25) / 0.42) ** 2) * stufe(-4.0, -5.0, y) * stufe(-9.5, -5.2, y) * 0.4 * (0.4 + rausch(y * 0.5, z * 9, ax)))


def tuer(F, y0, z0, w, h, fenster=None):
    y, z = F.y, F.z
    wo = np.abs(F.n[..., 2]) < 0.9
    d = F.deckel(y, z, y0, z0, w, h, r=0.13, ton=0.05, wo=wo, fuge=0.04)
    F.naht(d + 0.09, 0.014, wo)
    # Scharniere und Griff
    for dz in (-0.28, 0.28):
        F.farbe(DUNKEL, F.flaeche(np.maximum(np.abs(y - y0 - w / 2) - 0.05, np.abs(z - z0 - dz * h) - 0.07)) * wo)
    F.farbe(FAST, F.flaeche(np.maximum(np.abs(y - y0 + w * 0.32) - 0.07, np.abs(z - z0 + h * 0.06) - 0.03)) * wo)
    # abgegriffen um die Tür herum
    F.farbe(rgb(108, 108, 105), np.exp(-(np.abs(d) / 0.1) ** 2) * wo * 0.35 * rausch(y * 7, z * 7, F.ax))
    if fenster:
        r = np.hypot(y - fenster[0], z - fenster[1])
        F.naht(r - 0.2, 0.016, wo)
        scheibe(F, F.flaeche(r - 0.15) * wo)


def scheibe(F, a):
    F.farbe(rgb(62, 74, 82), a)
    F.setze(a, rau=0.09, met=0.85)


def smax(*d, r=0.07):
    """größter Abstand, an den Ecken mit Radius r gerundet"""
    aus = sum(np.maximum(q + r, 0) ** 2 for q in d)
    m = d[0]
    for q in d[1:]:
        m = np.maximum(m, q)
    return np.where(m > -r, np.sqrt(aus) - r, m)


def cockpit(F):
    """Scheiben: vorn drei, um die Ecke je eine, an der Seite je zwei, darunter die kleinen für die Sicht nach unten, zwei im Dach"""
    x, y, z = F.ax, F.y, F.z
    nz = F.n[..., 2]
    sl = (z - 0.72) * 0.768 + (13.45 - y) * 0.64       # Weg die schräge Front hinauf
    az = np.arctan2(x, y - 11.2)
    rad = np.hypot(x, y - 11.2)
    grad = math.radians
    vorn = az < grad(40)
    scheiben = [
        smax(x - 0.43, 0.22 - sl, sl - 1.3),
        smax(0.52 - x, x - 1.12, 0.2 - sl, sl - 1.27),
        smax(1.22 - x, (az - grad(50)) * rad, 0.72 - z, z - 1.6),
        smax((grad(53) - az) * rad, 12.09 - y, 0.7 - z, z - 1.66),
        smax(y - 11.99, 11.5 - y, 0.7 - z, z - 1.66),
        smax((grad(32) - az) * rad, (az - grad(46.5)) * rad, 0.0 - z, z - 0.57),
        smax((grad(49) - az) * rad, 12.42 - y, -0.32 - z, z - 0.57),
        smax(0.32 - x, x - 0.98, 11.72 - y, y - 12.2) + (nz < 0.4) * 9,
    ]
    alle = np.minimum.reduce(scheiben)
    # Rahmen: aufgesetzte Leisten mit Schrauben, etwas dunkler
    rahmen = F.flaeche(alle - 0.085)
    F.fuge *= 1 - rahmen
    F.niet *= 1 - rahmen
    F.farbe(rgb(104, 109, 113), rahmen)
    F.hoch *= 1 - rahmen
    F.hoch += 0.02 * stufe(0.1, 0.06, alle)
    F.naht(alle - 0.09, 0.013)
    w = np.arctan2(z - 0.9, np.where(vorn, x, -y + 12.4)) * 0.9
    F.nieten((x + y + z) * 0.8 + 0 * w, alle - 0.05, 0.085, 0.009, stark=0.75)
    glas = F.flaeche(alle)
    F.farbe(rgb(24, 26, 28), F.linie(alle - 0.01, 0.03))
    # oben spiegelt der Himmel, unten ahnt man die Instrumente
    c = rgb(56, 68, 77)[None, None] * (0.8 + 0.45 * stufe(0.5, 1.7, z))[..., None]
    F.col += (c - F.col) * glas[..., None]
    F.setze(glas, rau=0.07, met=0.9)
    F.hoch -= 0.03 * stufe(0.0, -0.035, alle)
    # Scheiben sind eben: eine Normale je Scheibe
    for d in scheiben:
        m = (d < 0) & F.da
        if m.any():
            n = F.n[m].mean(0)
            F.m.ebene[F.s][m] = n / np.linalg.norm(n)
            F.m.eben[F.s][m] = 0.8
    # Scheibenwischer
    for x0, s0, x1, s1 in ((0.05, 0.16, 0.36, 0.95), (0.6, 0.14, 0.98, 0.9)):
        L = math.hypot(x1 - x0, s1 - s0)
        tx, ty = (x1 - x0) / L, (s1 - s0) / L
        a, b = (x - x0) * tx + (sl - s0) * ty, -(x - x0) * ty + (sl - s0) * tx
        F.farbe(rgb(20, 21, 22), F.flaeche(np.maximum(np.abs(b) - 0.012, np.maximum(-a, a - L))) * vorn)


# ---------- Tragflächen ----------
def fluegel(F, oben):
    x, y = F.ax, F.y
    le, te = (q.astype(f32) for q in fluegel_vk(np.minimum(x, 19.8))[:2])
    c = (le - y) / (le - te)
    tiefe = le - te
    kl = 0.745                                  # Gelenk der Klappen und Ruder
    F.farbe(UNTEN if not oben else GRAU, 1.0)
    # Bleche
    rippen = np.array([1.05, 2.1, 3.2, 4.25, 5.65, 6.9, 8.1, 9.35, 10.65, 12.35, 13.7, 15.1, 16.5, 17.9, 19.3])
    i = np.searchsorted(rippen, x)
    j = np.searchsorted([0.13, 0.36, 0.57, kl], c)
    F.col *= (1 + (zufall(i, j, 3 + oben) - 0.5) * 0.15 + (zufall(np.floor(x * 0.6), j, 8) - 0.5) * 0.04)[..., None]
    for r in rippen:
        F.naht(x - r, 0.016, c < kl)
        F.doppel(y, x - r, wo=c < kl)
    F.nieten(y, (x % 0.5) - 0.25, 0.11, stark=0.3, wo=c < kl)
    for q in (0.13, 0.36, 0.57):
        F.naht((c - q) * tiefe, 0.017)
        F.doppel(x, (c - q) * tiefe)
    for q in (0.2, 0.28, 0.44, 0.5, 0.65, 0.7):
        F.nieten(x, (c - q) * tiefe, 0.11, stark=0.32)
    F.hoch += (c < kl) * 0.0025 * np.cos(x / 0.5 * 2 * math.pi)
    # beheizte Vorderkante: glatter, etwas dunkler, von Regen und Insekten abgeschliffen
    vk = F.flaeche((c - 0.13) * tiefe)
    F.col *= (1 - 0.07 * vk)[..., None]
    F.farbe(rgb(168, 168, 164), stufe(0.05, 0.0, c) * stufe(0.42, 0.7, rausch(x * 9, y * 9, F.z * 9)) * 0.7)
    # Klappen (innen, außen) und Querruder: breite dunkle Spalte, heller Rand
    ruder = (x > 1.95) & (x < 19.45)
    F.naht((c - kl) * tiefe, 0.05, ruder)
    F.naht((c - kl) * tiefe - 0.07, 0.012, ruder)
    F.farbe(rgb(170, 174, 176), F.linie((c - kl) * tiefe - 0.045, 0.03) * ruder * 0.35)
    for r in (1.95, 7.35, 12.35, 19.45):
        F.naht(x - r, 0.045, c > kl - 0.01)
    F.col *= (1 + (c > kl) * ((x > 12.35) * 0.05 - (np.abs(x - 9.8) < 2.4) * 0.035))[..., None]
    for r in np.arange(2.5, 19.4, 0.62):
        F.nieten(y, x - r, 0.1, wo=c > kl + 0.03, stark=0.4)
    F.deckel(x, (c - 0.92) * tiefe, 14.6, 0, 2.3, 0.26, r=0.02, wo=c > 0.8, schrauben=False, fuge=0.022)   # Trimmklappe
    # Beschläge der Klappen
    for r in (3.1, 6.3, 8.4, 11.4, 13.4, 15.9, 18.3):
        F.farbe(DUNKEL, F.flaeche(np.maximum(np.abs(x - r) - 0.055, np.abs((c - kl) * tiefe) - 0.16)) * 0.65)
    # Deckel
    rng = np.random.default_rng(5 + oben)
    for r in (2.65, 3.75, 6.3, 7.45, 8.7, 11.4, 13.0, 14.4, 15.8, 17.2, 18.6):
        q = rng.choice([0.25, 0.46, 0.65])
        F.deckel(x, (c - q) * tiefe, r, 0, rng.uniform(0.35, 0.6), rng.uniform(0.24, 0.4), r=0.11, ton=rng.choice([-0.07, 0.06]))
    if oben:
        # Tankdeckel mit Rand, Trittfläche innen, Schrift
        for r in (3.6, 8.9, 14.1, 16.9):
            F.rund(x, (c - 0.4) * tiefe, r, 0, 0.13, rgb(120, 122, 122))
            F.rund(x, (c - 0.4) * tiefe, r, 0, 0.07, rgb(150, 60, 50))
        tritt = np.maximum(np.abs(x - 2.35) - 0.95, np.abs((c - 0.43) * tiefe) - 1.35)
        F.farbe(rgb(92, 96, 98), F.flaeche(tritt) * (0.75 + 0.25 * rausch(x * 5, y * 5, y * 0)))
        F.setze(F.flaeche(tritt), rau=0.85)
        lin = np.maximum(np.abs(x - 7.5) - 4.4, np.abs((c - 0.42) * tiefe) - 1.05)
        F.farbe(rgb(56, 59, 62), F.linie(lin, 0.05) * ((x + y) % 0.5 < 0.34) * (x > 3.4) * 0.85)
        for r in (6.0, 9.6, 13.2, 16.4):
            F.schrift('NO STEP', x, y, r, float(np.interp(r, (0, 4.9, 12, 19.8), (-1.2, -1.2, -0.42, 0.0))), 0.14, rgb(56, 59, 62))
    else:
        for r in (3.4, 9.2):
            F.schrift('NO PUSH', -x, y, -r, 0.9, 0.12, rgb(66, 70, 73))
    # Schmutz: Schlieren nach hinten, Ruß hinter den Triebwerken (unten kräftig, oben ein Hauch)
    F.col *= (1 - 0.3 * np.clip(rausch(x * 7, y * 0.5, y * 0 + 3 * oben, 3) - 0.48, 0, 1) + 0.2 * (rausch(x * 0.7, y * 0.7, x * 0, 3) - 0.5))[..., None]
    for k, x0 in enumerate(ACHSEN):
        q = np.exp(-(np.abs(x - x0) / (0.42 + 0.05 * k)) ** 2.4)
        hinten = stufe(1.0, -1.4, y) if oben else stufe(0.2, -1.0, y)
        r = rausch(x * 9, y * 0.8, x * 0 + k, 3)
        F.farbe(rgb(46, 43, 41), q * hinten * (0.42 if oben else 0.78) * (0.45 + 0.85 * r))
        F.schmutz += q * hinten * 0.3
    F.fahnen(-y, x, [(-rng.uniform(-0.6, 2.2), rng.uniform(2, 19.5), rng.uniform(0.5, 2.0), rng.uniform(0.02, 0.05), rng.uniform(0.2, 0.55)) for _ in range(60)], (0.17, 0.15, 0.13))
    # Spalt zwischen Klappe und Ruder dunkel, Hinterkante abgestoßen
    F.farbe(rgb(110, 110, 107), stufe(0.965, 1.0, c) * rausch(x * 8, y * 8, x * 0) * 0.7)
    F.farbe(DUNKEL, F.flaeche(19.62 - x) * 0.35)   # Randkappe aus anderem Material


def flosse(F, seite):
    y, z = F.y, F.z
    H = FLOSSE[::-1]
    le, te = np.interp(z, H[:, 0], H[:, 1]).astype(f32), np.interp(z, H[:, 0], H[:, 2]).astype(f32)
    rud = np.interp(z, (2.7, 8.4), (-12.75, -13.95)).astype(f32)
    zs = np.array([2.65, 3.5, 4.35, 5.2, 6.05, 6.9, 7.75, 8.45])
    ys = -np.array([9.3, 10.9, 12.0])
    i = np.searchsorted(zs, z)
    j = (y < rud) * 7 + (y > le - 0.42) * 4 + np.searchsorted(-ys, -y + (z - 5) * 0.0)
    F.col *= (1 + (zufall(i, j, 21) - 0.5) * 0.14)[..., None]
    fest = (y > rud) | (z < 2.7) | (z > 8.4)
    for q in zs[1:]:
        F.naht(z - q, 0.016)
        F.doppel(y, z - q)
    F.nieten(y, (z % 0.42) - 0.21, 0.11, stark=0.32)
    for a, b in ((-8.7, 0.0), (-10.3, -0.16), (-11.6, -0.22)):
        q = a + (z - 2.6) * b * 1.6
        F.naht(y - q, 0.015, fest & (y < le - 0.42))
        F.doppel(z, y - q, wo=fest & (y < le - 0.42))
    F.naht(y - (le - 0.42), 0.02, z > 2.4)
    F.doppel(z, y - (le - 0.42), wo=z > 2.4)
    F.farbe(rgb(166, 167, 164), stufe(0.12, 0.0, le - y) * stufe(0.42, 0.7, rausch(y * 9, z * 9, y * 0)) * 0.7)
    # Seitenruder mit Trimmklappe
    r = (z > 2.7) & (z < 8.4)
    F.naht(y - rud, 0.055, r)
    F.farbe(rgb(170, 174, 176), F.linie(y - rud + 0.045, 0.03) * r * 0.35)
    F.naht(z - 2.7, 0.045, y < rud + 0.02)
    F.naht(z - 8.4, 0.045, y < rud + 0.02)
    F.col *= (1 + 0.045 * (r & (y < rud)))[..., None]
    F.deckel(y, z, -14.32, 3.95, 0.42, 1.7, r=0.02, schrauben=False, fuge=0.022)
    for q in (3.3, 4.9, 6.4, 7.8):
        F.farbe(DUNKEL, F.flaeche(np.maximum(np.abs(z - q) - 0.055, np.abs(y - rud) - 0.15)) * 0.65)
    # dunkles Band und Kennung
    band = np.abs(z - 7.72) - 0.3
    F.farbe(rgb(72, 77, 82), F.flaeche(band) * (z < 8.4) * 0.92)
    F.farbe(rgb(186, 188, 188), F.linie(band, 0.05) * 0.8)
    F.schrift('30-714', F.u, z, seite * -12.45, 5.55, 0.56, rgb(62, 66, 70))
    F.schrift('LTG 14', F.u, z, seite * -12.35, 6.5, 0.26, rgb(62, 66, 70))
    F.schrift('NO STEP', F.u, z, seite * -9.2, 2.42, 0.09, rgb(66, 70, 73))
    F.schrift('14', F.u, z, seite * -13.3, 7.72, 0.36, rgb(196, 198, 198))
    F.col *= (1 - 0.28 * np.clip(rausch(y * 0.5, z * 7, y * 0 + seite, 3) - 0.48, 0, 1) - 0.18 * np.clip(rausch(y * 6, z * 0.4, y * 0 + 4, 3) - 0.5, 0, 1)
              + 0.18 * (rausch(y * 0.6, z * 0.6, y * 0 + 9, 3) - 0.5))[..., None]
    rng = np.random.default_rng(50 + seite)
    F.fahnen(-y, z, [(rng.uniform(8, 13.5), rng.uniform(2.2, 8.4), rng.uniform(0.5, 1.8), rng.uniform(0.02, 0.045), rng.uniform(0.2, 0.45)) for _ in range(22)])


def hoehe(F, oben):
    x, y = F.ax, F.y
    le = np.interp(x, (0, 7.5, 8), (-11.1, -12.88, -13.35)).astype(f32)
    te = np.interp(x, (0, 7.5, 8), (-14.4, -14.62, -14.4)).astype(f32)
    c = (le - y) / (le - te)
    tiefe = le - te
    F.farbe(UNTEN if not oben else GRAU, 1.0)
    rippen = np.array([1.2, 2.4, 3.6, 4.8, 6.0, 7.1])
    ge = np.interp(x, (0, 8), (0.66, 0.6))
    F.col *= (1 + (zufall(np.searchsorted(rippen, x), np.searchsorted([0.14, 0.4], c) + 3 * (c > ge), 31 + oben) - 0.5) * 0.14)[..., None]
    for r in rippen:
        F.naht(x - r, 0.016, c < ge)
        F.doppel(y, x - r, wo=c < ge)
    F.nieten(y, (x % 0.4) - 0.2, 0.11, stark=0.32)
    for q in (0.14, 0.4):
        F.naht((c - q) * tiefe, 0.016)
        F.doppel(x, (c - q) * tiefe)
    F.farbe(rgb(168, 168, 164), stufe(0.05, 0.0, c) * stufe(0.42, 0.7, rausch(x * 9, y * 9, x * 0)) * 0.7)
    ru = (x > 0.62) & (x < 7.72)
    F.naht((c - ge) * tiefe, 0.05, ru)
    F.farbe(rgb(170, 174, 176), F.linie((c - ge) * tiefe - 0.045, 0.03) * ru * 0.35)
    for r in (0.62, 7.72):
        F.naht(x - r, 0.045, c > ge)
    F.col *= (1 + 0.045 * (c > ge))[..., None]
    F.deckel(x, (c - 0.9) * tiefe, 3.1, 0, 2.6, 0.3, r=0.02, schrauben=False, fuge=0.022, wo=c > 0.75)
    for r in (1.3, 3.2, 5.1, 6.9):
        F.farbe(DUNKEL, F.flaeche(np.maximum(np.abs(x - r) - 0.055, np.abs((c - ge) * tiefe) - 0.15)) * 0.65)
    if oben:
        F.schrift('NO STEP', x, y, 4.2, -13.55, 0.12, rgb(56, 59, 62))
    F.col *= (1 - 0.3 * np.clip(rausch(x * 7, y * 0.5, x * 0 + 5 + oben, 3) - 0.48, 0, 1) + 0.2 * (rausch(x * 0.7, y * 0.7, x * 0 + 2, 3) - 0.5))[..., None]
    if not oben:
        # Abgase und Staub aus der Rampe
        F.farbe(rgb(70, 66, 61), stufe(3.4, 0.4, x) * 0.35 * (0.4 + rausch(x * 6, y * 0.7, x * 0)))


# ---------- Triebwerke, Tanks, Fahrwerk ----------
def gondel(F):
    y, z = F.y, F.z
    dx = F.v                                  # Umfang ab oben, 0 = Mitte unten
    um = np.abs(F.v)
    # Haubenbleche
    for q in (4.35, 3.3, 2.05, 0.65, -0.55):
        F.naht(y - q, 0.022)
        F.doppel(F.v, y - q)
    j = np.searchsorted([0.55, 1.35], um)
    F.col *= (1 + (zufall(np.searchsorted([-0.55, 0.65, 2.05, 3.3, 4.35], y), j * np.sign(dx), 40) - 0.5) * 0.17)[..., None]
    for q in (0.55, 1.35):
        F.naht(um - q, 0.018, y < 4.35)
        F.doppel(y, um - q, wo=y < 4.35)
        for r in np.arange(0.9, 4.2, 0.55):
            F.farbe(rgb(178, 178, 174), F.flaeche(np.maximum(np.abs(y - r) - 0.055, np.abs(um - q) - 0.028)) * 0.85)   # Verschlüsse
    F.nieten(F.v, (y % 0.4) - 0.2, 0.1, stark=0.3)
    # Lufteinlassring vorn aus blankem Blech, Kühlluftklappe unten, Lamellen
    F.farbe(rgb(156, 155, 150), F.flaeche(4.86 - y) * 0.8)
    F.setze(F.flaeche(4.86 - y), rau=0.4, met=0.5)
    F.deckel(y, F.v, 2.7, 0.0, 0.85, 0.72, r=0.05, ton=-0.12, fuge=0.03)
    F.farbe(FAST, F.flaeche(np.maximum(np.abs(F.v) - 0.3, np.abs(y - 2.27) - 0.05)))
    for r in np.arange(1.25, 1.85, 0.1):
        F.farbe(rgb(52, 54, 56), F.linie(y - r, 0.045) * (np.abs(um - 0.95) < 0.24) * 0.9)
        F.hoch += 0.01 * F.linie(y - r - 0.04, 0.05) * (np.abs(um - 0.95) < 0.24)
    F.deckel(y, um, 3.75, 0.95, 0.42, 0.3, ton=0.06)
    F.rund(y, um, 0.05, 0.95, 0.1, rgb(120, 60, 50))
    # Ruß und Öl: nach hinten immer dunkler, Fahnen aus Fugen und Klappen
    r = rausch(y * 0.7, F.v * 7, z * 0.5, 3)
    F.farbe(rgb(48, 45, 43), stufe(1.4, -1.5, y) * (0.3 + 0.75 * r) * 0.85)
    F.farbe(rgb(74, 68, 60), stufe(4.6, 1.5, y) * stufe(1.3, 0.2, um) * 0.55 * np.clip(r * 1.6 - 0.35, 0, 1))
    rng = np.random.default_rng(77)
    F.fahnen(-y, F.v, [(-rng.uniform(0.0, 4.3), rng.uniform(-1.9, 1.9), rng.uniform(0.5, 1.9), rng.uniform(0.02, 0.06), rng.uniform(0.35, 0.8)) for _ in range(34)], (0.13, 0.11, 0.1))
    F.setze(np.clip(stufe(3.5, 0.0, y), 0, 1) * 0.6, rau=0.48)


def tank(F):
    y = F.y
    um = np.abs(F.v)
    for q in (3.75, 2.3, 0.75, -0.8, -2.1):
        F.naht(y - q, 0.022)
        F.doppel(F.v, y - q)
    F.naht(um - 0.95, 0.018)
    F.doppel(y, um - 0.95)
    F.col *= (1 + (zufall(np.searchsorted([-2.1, -0.8, 0.75, 2.3, 3.75], y), um > 0.95, 60) - 0.5) * 0.15)[..., None]
    F.farbe(rgb(168, 168, 164), stufe(4.2, 4.5, y) * rausch(F.x * 7, y * 7, F.z * 7) * 0.8)
    for q in (1.5, -0.1):
        F.deckel(y, F.v, q, 0.0, 0.5, 0.34, r=0.1, ton=-0.07)
    F.farbe(rgb(56, 59, 62), F.linie(np.maximum(np.abs(y - 1.0) - 1.6, um - 0.5), 0.03) * 0.0)
    F.schrift('FUEL', -F.u, um, float(-F.u.mean()), 1.45, 0.0001, FAST, 0)
    r = rausch(y * 0.5, F.v * 6, F.x * 0, 3)
    F.col *= (1 - 0.35 * np.clip(r - 0.45, 0, 1))[..., None]
    F.farbe(rgb(74, 70, 64), stufe(0.7, 0.0, um) * 0.35 * r)
    rng = np.random.default_rng(88)
    F.fahnen(-y, F.v, [(-rng.uniform(-2, 3.8), rng.uniform(-1.7, 1.7), rng.uniform(0.6, 2), rng.uniform(0.02, 0.05), rng.uniform(0.2, 0.5)) for _ in range(22)])


def fahrwerk(F):
    y, z = F.y, F.z
    v = F.v
    F.farbe(UNTEN, stufe(0.0, -0.6, F.n[..., 2]))
    for q in (3.95, 2.2, 0.35, -1.5, -2.9):
        F.naht(y - q, 0.022)
        F.doppel(v, y - q)
    F.col *= (1 + (zufall(np.searchsorted([-2.9, -1.5, 0.35, 2.2, 3.95], y), z > -1.25, 70) - 0.5) * 0.17)[..., None]
    F.naht(z + 1.22, 0.02)
    F.doppel(y, z + 1.22)
    F.nieten(v, (y % 0.46) - 0.23, 0.11, stark=0.32)
    # große Fahrwerksklappe außen unten
    F.deckel(y, z, 0.35, -1.72, 3.5, 0.62, r=0.04, ton=0.05, fuge=0.035, wo=F.ax > 2.0)
    F.deckel(y, z, 3.05, -1.0, 0.5, 0.34, ton=-0.08)
    F.deckel(y, z, -1.0, -0.95, 0.7, 0.3, ton=0.06)
    # Lufteinlass der Klimaanlage vorn, Auslassgitter hinten
    d = np.maximum(np.abs(y - 3.55) - 0.2, np.abs(z + 1.05) - 0.12)
    F.farbe(rgb(26, 27, 28), F.flaeche(d))
    F.naht(d - 0.03, 0.02)
    for r in np.arange(-2.55, -1.75, 0.1):
        F.farbe(rgb(48, 50, 52), F.linie(y - r, 0.045) * (np.abs(z + 1.0) < 0.13) * 0.9)
    F.schrift('NO STEP', F.u * 0 + y, z, 1.4, -0.86, 0.1, rgb(66, 70, 73), wo=0.0)
    r = rausch(y * 0.6, z * 6, F.ax * 6, 3)
    F.col *= (1 - 0.4 * np.clip(r - 0.45, 0, 1))[..., None]
    F.farbe(rgb(80, 74, 66), stufe(-1.3, -2.0, z) * 0.5 * (0.35 + r))
    F.farbe(rgb(60, 56, 52), np.exp(-((z + 1.0) / 0.2) ** 2) * stufe(-1.9, -2.6, y) * 0.55 * (0.4 + r))
    rng = np.random.default_rng(99)
    F.fahnen(-y, z, [(-rng.uniform(-3, 4), rng.uniform(-2.0, -0.7), rng.uniform(0.5, 2), rng.uniform(0.02, 0.05), rng.uniform(0.25, 0.6)) for _ in range(30)])


def huelle(F):
    y = F.y
    for q in (3.6, 2.1, 0.55, -1.0, -2.5, -4.0):
        F.naht(y - q, 0.02)
        F.doppel(F.v, y - q)
    for q in (0.0, 1.0):
        F.naht(F.v - q, 0.016)
        F.doppel(y, F.v - q)
    F.col *= (1 + (zufall(np.searchsorted([-4, -2.5, -1, 0.55, 2.1, 3.6], y), F.v > 0, 80) - 0.5) * 0.15)[..., None]
    F.nieten(F.v, (y % 0.5) - 0.25, 0.11, stark=0.3)
    F.deckel(y, F.ax, 1.3, 0.0, 0.6, 0.7, r=0.1, ton=-0.05)
    F.deckel(y, F.ax, -1.8, 0.45, 0.4, 0.34, ton=0.06)
    F.schrift('NO STEP', F.ax, y, 0.9, -3.2, 0.12, rgb(56, 59, 62))
    F.col *= (1 - 0.35 * np.clip(rausch(F.ax * 7, y * 0.5, y * 0, 3) - 0.46, 0, 1))[..., None]


# ---------- Laderaum ----------
LAMPEN = [(x, y) for y in (-9.9, -8.1, -6.3, -4.2, -2.0, 0.4, 3.0, 5.6) for x in (0.62, -0.62)]


def beleuchte(F, farbe, stark=1.0):
    """Licht der Deckenlampen auf der Fläche, als Leuchten gebacken (die Sonne kommt im Spiel nicht hier herein)"""
    s = np.zeros_like(F.u)
    n = F.n
    for lx, ly in LAMPEN:
        lz = 1.75
        d = [lx - F.x, ly - F.y, lz - F.z]
        r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 + 0.05
        s += np.clip((n[..., 0] * d[0] + n[..., 1] * d[1] + n[..., 2] * d[2]) / np.sqrt(r2), 0.12, 1) / (r2 + 0.35)
    F.licht += (F.col ** 2.2) * (s * stark)[..., None] * np.asarray(farbe, f32)


INNENLICHT = (0.40, 0.385, 0.33)
SCHATTEN = 0.4     # Grundfarbe innen: das Spiel wirft keinen Schatten ins Innere, also gleich dunkler malen


def innen(F):
    y, z, v = F.y, F.z, F.v
    F.farbe(rgb(142, 150, 138), 1.0)                      # Isoliermatten, helles Graugrün
    F.setze(np.ones_like(v), rau=0.85, met=0.0)
    sp = (y + 0.1) % 0.8 - 0.4
    F.farbe(rgb(112, 118, 108), F.linie(sp, 0.12))         # Spanten
    F.hoch += 0.05 * F.linie(sp, 0.1) + 0.02 * np.cos(sp / 0.8 * 2 * math.pi) * (0.6 + 0.4 * np.cos(v / 0.62 * 2 * math.pi))
    F.nieten(v, np.abs(sp) - 0.03, 0.09, stark=0.6)
    for q in (0.75, 1.5, 2.3, 3.1):
        F.farbe(rgb(108, 113, 104), F.linie(v - q, 0.07))
        F.hoch += 0.03 * F.linie(v - q, 0.07)
    # Leitungen unter der Decke und an der Wand
    for q, w, c in ((1.02, 0.035, rgb(196, 170, 60)), (1.12, 0.03, rgb(190, 192, 190)), (1.2, 0.03, rgb(70, 100, 140)), (1.9, 0.05, rgb(52, 54, 55)), (2.02, 0.03, rgb(180, 70, 56)), (2.62, 0.045, rgb(170, 172, 168))):
        F.farbe(c, F.linie(v - q + 0.012 * np.sin(y * 3 + q * 9), w))
        F.hoch += 0.02 * F.linie(v - q, w)
    for r in np.arange(-11, 7, 1.6):
        F.farbe(rgb(170, 48, 40), F.flaeche(np.maximum(np.abs(y - r) - 0.09, np.abs(v - 2.45) - 0.13)) * 0.9)
        F.farbe(rgb(60, 64, 62), F.flaeche(np.maximum(np.abs(y - r - 0.8) - 0.14, np.abs(v - 1.72) - 0.1)))
    F.col *= (0.8 + 0.4 * rausch(y * 1.5, z * 1.5, F.ax * 1.5))[..., None]
    beleuchte(F, INNENLICHT)
    for lx, ly in LAMPEN:
        d = np.maximum(np.abs(F.ax - 0.62) - 0.09, np.abs(y - ly) - 0.3)
        a = F.flaeche(d) * (z > 1)
        F.licht += (np.array((1.0, 0.95, 0.8), f32) - F.licht) * a[..., None]
        F.farbe(rgb(230, 228, 215), a)


def boden(F):
    y, x = F.y, F.ax
    F.farbe(rgb(96, 99, 98), 1.0)
    F.setze(np.ones_like(x), rau=0.7, met=0.1)
    rollen(F, x, y)
    F.farbe(rgb(196, 160, 40), F.linie(x - 1.38, 0.05) * 0.8)
    F.col *= (0.75 + 0.5 * rausch(x * 3, y * 3, x * 0))[..., None]
    beleuchte(F, INNENLICHT)


def rollen(F, x, l):
    """Rollenbahnen und Verzurrösen; l = Weg in Längsrichtung"""
    for x0 in (0.42, 1.02):
        F.farbe(rgb(74, 76, 76), F.flaeche(np.abs(x - x0) - 0.16))
        for s in (-1, 1):
            F.farbe(rgb(150, 150, 146), F.linie(x - x0 - s * 0.16, 0.035))
            F.hoch += 0.02 * F.linie(x - x0 - s * 0.16, 0.035)
        q = (l % 0.24) - 0.12
        a = F.flaeche(np.maximum(np.abs(x - x0) - 0.12, np.abs(q) - 0.04))
        F.farbe(rgb(178, 178, 174), a)
        F.setze(a, rau=0.35, met=0.7)
        F.hoch += 0.03 * a
    d = np.hypot((x - 0.72 + 0.25) % 0.5 - 0.25, (l % 0.5) - 0.25)
    F.farbe(rgb(40, 41, 41), F.flaeche(d - 0.05) * (np.abs(x - 0.72) < 0.2))
    F.farbe(rgb(160, 158, 150), F.linie(d - 0.055, 0.02) * (np.abs(x - 0.72) < 0.2))


def rampe(F):
    x, l = F.v, -F.u
    F.farbe(rgb(104, 107, 107), 1.0)
    F.setze(np.ones_like(x), rau=0.75, met=0.1)
    # Rutschschutz zwischen den Bahnen
    F.farbe(rgb(56, 57, 57), F.flaeche(np.maximum(np.abs(x - 0.72) - 0.1, np.abs(l - 1.8) - 1.6)) * 0.9)
    F.farbe(rgb(56, 57, 57), F.flaeche(np.maximum(x - 0.2, np.abs(l - 1.8) - 1.6)) * 0.9)
    rollen(F, x, l)
    F.farbe(rgb(62, 64, 64), F.flaeche(3.21 - l) * 0.9)
    for q in (0.06, 1.2, 2.4, 3.2):
        F.naht(l - q, 0.03)
        F.doppel(x, l - q)
    # gelber Rand
    F.farbe(rgb(204, 166, 40), np.maximum(F.linie(x - 1.36, 0.09), F.flaeche(np.abs(l - 3.36) - 0.05)) * (0.7 + 0.3 * rausch(x * 9, l * 9, x * 0)))
    F.farbe(rgb(140, 138, 130), stufe(0.55, 0.72, rausch(x * 5, l * 5, x * 0 + 3)) * 0.35)
    F.col *= (0.8 + 0.4 * rausch(x * 2, l * 2, x * 0))[..., None]


def unterseite(F, laengs, quer):
    """Außenseite von Rampe und oberem Ladetor"""
    F.farbe(UNTEN * 0.95, 1.0)
    for q in np.arange(math.floor(laengs.min()), laengs.max(), 0.9):
        F.naht(laengs - q, 0.02)
        F.doppel(quer, laengs - q)
    for q in (0.5, 1.0):
        F.naht(quer - q, 0.016)
        F.doppel(laengs, quer - q)
    F.nieten(quer, (laengs % 0.3) - 0.15, 0.1, stark=0.35)
    F.col *= (1 - 0.4 * np.clip(rausch(laengs * 0.6, quer * 6, quer * 0, 3) - 0.4, 0, 1))[..., None]


def sitz(F, lehne=False):
    """rotes Gurtgeflecht"""
    u, v = F.u, F.v
    F.farbe(rgb(58, 16, 15), 1.0)
    F.setze(np.ones_like(u), rau=0.95, met=0.0)
    g = np.maximum(F.linie((u % 0.16) - 0.08, 0.085), F.linie((v % 0.15) - 0.075, 0.08))
    F.farbe(rgb(176, 44, 38), g)
    F.hoch += 0.02 * g
    F.farbe(rgb(140, 34, 30), F.linie((u % 0.64) - 0.32, 0.06))
    F.col *= (0.8 + 0.4 * rausch(u * 4, v * 4, u * 0 + lehne))[..., None]
    beleuchte(F, INNENLICHT, 1.1)


# ---------- alles zusammen ----------
def malen(m):
    for name in m.netz.felder:
        F = m.feld(name)
        if name in ('rumpfR', 'rumpfL'):
            rumpf(F, 1 if name[-1] == 'R' else -1)
        elif name == 'cockpit':
            rumpf(F, 0)
            cockpit(F)
        elif name in ('fluegelO', 'fluegelU'):
            fluegel(F, int(name[-1] == 'O'))
        elif name in ('flosseR', 'flosseL'):
            flosse(F, 1 if name[-1] == 'R' else -1)
        elif name in ('hoeheO', 'hoeheU'):
            hoehe(F, int(name[-1] == 'O'))
        elif name in ('gondel', 'tank', 'fahrwerk', 'huelle', 'innen', 'boden', 'rampe'):
            globals()[name](F)
        elif name in ('sitz', 'lehne'):
            sitz(F, name == 'lehne')
        elif name == 'rampeU':
            unterseite(F, -F.u, F.v)
        elif name == 'tor':
            unterseite(F, F.u, F.v)
            F.col *= 0.55
        elif name == 'spant':
            F.farbe(rgb(126, 132, 121), 1.0)
            F.setze(np.ones_like(F.u), rau=0.8, met=0.0)
            F.nieten(F.v, F.u - 0.04, 0.1)
            F.nieten(F.v, F.u - 0.28, 0.1)
            d = np.abs((F.v % 0.36) - 0.18) * 0 + np.hypot((F.v % 0.36) - 0.18, np.minimum(np.abs(F.u - 0.06), np.abs(F.u - 0.26)))
            F.farbe(rgb(40, 42, 40), F.flaeche(d - 0.035))
            beleuchte(F, INNENLICHT)
        elif name == 'schott':
            F.farbe(rgb(120, 126, 116), 1.0)
            F.setze(np.ones_like(F.u), rau=0.85, met=0.0)
            F.deckel(F.u, -F.v, 0.0, -0.45, 0.9, 1.75, r=0.1, ton=-0.15, fuge=0.04)
            beleuchte(F, INNENLICHT)
        elif name == 'einlauf':
            F.farbe(rgb(150, 150, 146), 1.0)
            F.setze(np.ones_like(F.u), rau=0.4, met=0.5)
            F.farbe(rgb(100, 98, 94), 0.5 * rausch(F.x * 9, F.y * 9, F.z * 9))
        elif name == 'spinner':
            F.farbe(rgb(66, 69, 72), 1.0)
            F.setze(np.ones_like(F.u), rau=0.42, met=0.2)
            F.naht(F.y - 5.2, 0.025)
            F.doppel(F.v, F.y - 5.2)
            F.farbe(rgb(120, 121, 120), stufe(5.82, 5.98, F.y) * 0.7)
        elif name in ('rohr', 'rohrI'):
            F.farbe(rgb(112, 96, 82) if name == 'rohr' else rgb(38, 33, 30), 1.0)
            F.setze(np.ones_like(F.u), rau=0.5, met=0.7 if name == 'rohr' else 0.2)
            F.col *= (0.6 + 0.8 * rausch(F.x * 6, F.y * 6, F.z * 6))[..., None]
        elif name in ('dunkel', 'kanal', 'rahmen'):
            F.farbe({'dunkel': rgb(50, 52, 54), 'kanal': rgb(30, 31, 32), 'rahmen': rgb(88, 92, 88)}[name], 1.0)
            F.setze(np.ones_like(F.u), rau=0.75, met=0.1)
        elif name == 'schwarz':
            F.farbe(rgb(8, 8, 9), 1.0)
            F.setze(np.ones_like(F.u), rau=0.95, met=0.0)
        elif name == 'metall':
            F.farbe(METALL, 1.0)
            F.setze(np.ones_like(F.u), rau=0.35, met=0.8)
        elif name == 'antenne':
            F.farbe(rgb(70, 74, 77), 1.0)
        elif name == 'pylon':
            F.naht(F.u - 1.2, 0.02)
            F.naht(F.u + 0.3, 0.02)
            F.doppel(F.v, F.u - 1.2)
            F.col *= 0.96
        elif name == 'haube':
            F.farbe(rgb(160, 164, 166), 1.0)


INNERE = ('innen', 'spant', 'boden', 'schott', 'rahmen', 'sitz', 'lehne', 'tor')


def ao_backen(o, skin, N, proben=96, weite=2.2):
    """Umgebungsverdeckung auf dieselbe Haut (Cycles, CPU)"""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = proben
    sc.cycles.use_denoising = False
    sc.render.threads_mode, sc.render.threads = 'FIXED', 6
    w = sc.world or bpy.data.worlds.new('W')
    sc.world = w
    w.light_settings.distance = weite
    im = bpy.data.images.new('ao', N, N, alpha=False, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    k = skin.node_tree.nodes.new('ShaderNodeTexImage')
    k.image = im
    skin.node_tree.nodes.active = k
    for q in bpy.context.scene.objects:
        q.select_set(q is o)
    bpy.context.view_layer.objects.active = o
    sc.render.bake.margin = 6
    bpy.ops.object.bake(type='AO')
    a = np.zeros(N * N * 4, f32)
    im.pixels.foreach_get(a)
    skin.node_tree.nodes.remove(k)
    bpy.data.images.remove(im)
    return a.reshape(N, N, 4)[::-1, :, 0].copy()


def weich(a, n=1):
    for _ in range(n):
        a = (a * 4 + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 8
    return a


def ausdehnen(da, *felder, n=8):
    """Ränder der Felder nach außen ziehen, sonst mischen die kleineren Bildstufen Grau hinein"""
    da = da.copy()
    for _ in range(n):
        z = np.zeros(da.shape, f32)
        neu = [np.zeros_like(f) for f in felder]
        for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
            d = np.roll(da, s, ax)
            z += d
            for q, f in zip(neu, felder):
                q += np.roll(f, s, ax) * (d[..., None] if f.ndim == 3 else d)
        m = ~da & (z > 0)
        for q, f in zip(neu, felder):
            f[m] = q[m] / (z[m][:, None] if f.ndim == 3 else z[m])
        da |= m


def halbieren(a):
    h, w = a.shape[:2]
    return a.reshape(h // 2, 2, w // 2, 2, *a.shape[2:]).mean((1, 3))


def sichern(name, a, guete, ort=ORT):
    os.makedirs(ort, exist_ok=True)
    h, w = a.shape[:2]
    rgba = np.ones((h, w, 4), f32)
    rgba[..., :3] = np.clip(a[::-1], 0, 1)
    im = bpy.data.images.new(name, w, h, alpha=False)
    im.colorspace_settings.name = 'Non-Color'     # Werte unverändert schreiben
    im.pixels.foreach_set(rgba.ravel())
    im.file_format = 'WEBP'
    pfad = os.path.join(ort, name + '.webp')
    im.filepath_raw = pfad
    im.save(filepath=pfad, quality=guete)
    bpy.data.images.remove(im)
    print(f'HAUT {name}.webp {w} x {h}: {os.path.getsize(pfad) / 1024:.0f} KB')


def neu_malen(netz, o, skin, N, ort=ORT, bilder=BILDER, malen=malen, innere=INNERE, schatten=SCHATTEN, ohne_ao=(), tiefe=1.0, weite=2.2):
    """malen: was wo hinkommt; innere: Felder im Inneren (schatten = deren Helligkeit); ohne_ao: Felder ohne gebackene
    Schatten, etwa beweglicher Teile, die nicht in o stecken; tiefe: Stärke des Reliefs von Fugen und Nieten, weite: so weit
    reichen die gebackenen Schatten (Meter), beides für kleinere Modelle mit feinerer Haut"""
    ganz = netz.objekt('alles', skin, N) if ohne_ao else o
    m = Maler(netz, ganz, N)
    if ganz is not o:
        bpy.data.objects.remove(ganz, do_unlink=True)
    malen(m)
    ao = ao_backen(o, skin, N // 2, weite=weite)
    for name in ohne_ao:
        f = netz.felder[name]
        ao[f['y'] // 2:(f['y'] + f['h']) // 2 + 1, f['x'] // 2:(f['x'] + f['w']) // 2 + 1] = 1
    ao = weich(np.repeat(np.repeat(ao, 2, 0), 2, 1), 2)
    drin = np.zeros((N, N), f32)
    for name in innere:
        f = netz.felder[name]
        drin[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']] = 1
    # Fugen dunkel, daneben fängt die Kante Licht; Nieten als kleine dunkle Punkte
    fuge = m.fuge
    kante = np.clip(np.roll(fuge, (1, 1), (0, 1)) - fuge, 0, 1)
    col = m.col * (1 - 0.6 * fuge - 0.2 * m.niet)[..., None] + (kante * 0.05)[..., None]
    a = np.clip(ao, 0, 1) ** 1.15
    col *= (np.where(drin > 0, 0.25 + 0.75 * a, 0.34 + 0.66 * a))[..., None]
    col *= (1 - (1 - schatten) * drin)[..., None]
    licht = m.licht * (0.25 + 0.75 * np.clip(ao * 1.6, 0, 1))[..., None]
    rau = np.clip(m.rau + 0.25 * fuge + (rausch(m.P[..., 0] * 4, m.P[..., 1] * 4, m.P[..., 2] * 4) - 0.5) * 0.16 * (m.rau > 0.3), 0.04, 1)

    # Relief aus der Höhe, mit dem Maßstab jedes Felds
    h = m.hoch - 0.006 * tiefe * weich(fuge) + 0.0035 * tiefe * m.niet
    ausdehnen(m.da, col, h, rau, m.met, licht)
    k = np.full((N, N), 50.0, f32)
    for f in netz.felder.values():
        k[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']] = f['k']
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    # flache Scheiben: die Rundung der Haut herausrechnen
    m.P[~m.da] = 0
    T = np.roll(m.P, -1, 1) - np.roll(m.P, 1, 1)
    B = np.roll(m.P, 1, 0) - np.roll(m.P, -1, 0)
    T /= np.maximum(np.linalg.norm(T, axis=-1, keepdims=True), 1e-6)
    B /= np.maximum(np.linalg.norm(B, axis=-1, keepdims=True), 1e-6)
    e = np.stack([(m.ebene * T).sum(-1), (m.ebene * B).sum(-1), (m.ebene * m.Nr).sum(-1)], -1)
    e[..., :2] = np.clip(e[..., :2] / np.maximum(e[..., 2:], 0.3), -0.7, 0.7)
    n[..., :2] += e[..., :2] * (m.eben * (e[..., 2] > 0.3))[..., None]
    n /= np.linalg.norm(n, axis=-1, keepdims=True)

    sichern('haut', col, 86, ort)
    sichern('nor', n * 0.5 + 0.5, 84, ort)
    sichern('arm', halbieren(np.stack([np.ones_like(rau), rau, m.met], -1)), 78, ort)
    if 'licht' in bilder:
        sichern('licht', halbieren(np.clip(licht, 0, 1) ** (1 / 2.2)), 80, ort)


def haut(netz, o, skin, N, ort=ORT, neu='HERCULES_NEU', bilder=BILDER, wer='Hercules', **mehr):
    """Bilder malen (falls nötig) und ans Material hängen; auch für andere Modelle (bomber_textur.py)"""
    if os.environ.get(neu) or not all(os.path.exists(os.path.join(ort, b + '.webp')) for b in bilder):
        neu_malen(netz, o, skin, N, ort=ort, bilder=bilder, **mehr)
    nt = skin.node_tree
    b = _bsdf(skin)

    def bild(name, farbe):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(os.path.join(ort, name + '.webp'), check_existing=False)
        t.image.colorspace_settings.name = 'sRGB' if farbe else 'Non-Color'
        t.image.name = wer + name.capitalize()
        return t.outputs['Color']
    nt.links.new(bild('haut', True), b.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(bild('arm', False), sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(bild('nor', False), nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if 'licht' in bilder:
        nt.links.new(bild('licht', True), b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 1.0
