"""Hände der Ich-Ansicht (seit 01.01.2027, Finns Wunsch: „die Hände in der 1st person sollen besser werden“).

Eine Hand für alle Waffen: Einsatzhandschuh mit einzelnen Fingern, Knöchelschutz, Lederfläche, Nähten und Klettband, dazu ein
Ärmel mit Bündchen. Die Form ist ein Abstandsfeld (abstand): Finger sind Schläuche, die Handfläche weich verschmolzene Kegel,
Polster und Klettband liegen als dickere Schicht darauf. Daraus entsteht das Netz, die Normalen und das Relief.
Ruhelage: rechte Hand flach, Finger nach vorn (+Y), Handfläche nach unten, Handgelenk im Ursprung, Meter.

Wie die Finger an jeder Waffe liegen, rechnet griffe.py aus. Im Spiel baut src/weapons/haende.js daraus die Hände.

    blender --background --factory-startup --python blender/hand.py        ->  public/assets/models/haende.glb
"""
import json
import math
import os
import struct
import sys
import bpy
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hercules_textur import Maler, ausdehnen, halbieren, rausch, sichern, stufe

HIER = os.path.dirname(os.path.abspath(__file__))
ORT = os.path.join(HIER, 'hand')
ZIEL = os.path.join(HIER, '..', 'public', 'assets', 'models', 'haende.glb')
f32 = np.float32
V = lambda *a: np.array(a, float)


def hexfarbe(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], f32)


# wie die Handschuhe der Spielfigur (soldat.py), aber heller: aus der Nähe soll man die Form sehen
STOFF, LEDER, GUMMI, KLETT, FADEN = (hexfarbe(c) for c in ('#625e52', '#86745a', '#3c3d3b', '#4a483f', '#9a927c'))


# ---------- Gerippe ----------
class Finger:
    """gerader Schlauch: Ansatz o, Richtung d, Glieder l, Halbmesser r; X = Beugeachse, Z = Rücken"""

    def __init__(s, name, o, d, rueck, l, r):
        s.name, s.o, s.l, s.r = name, V(*o), l, r
        s.Y = V(*d) / np.linalg.norm(d)
        s.Z = V(*rueck) - s.Y * (V(*rueck) @ s.Y)
        s.Z /= np.linalg.norm(s.Z)
        s.X = np.cross(s.Y, s.Z)
        s.c = np.cumsum([0, *l])
        s.gelenke = [s.o + s.Y * c for c in s.c[:3]]

    def lage(s, P):
        """Stelle längs (roh), quer, Rücken"""
        q = P - s.o
        return q @ s.Y, q @ s.X, q @ s.Z


def _finger(name, x, y, z, grad, l, r):
    w = math.radians(grad)
    return Finger(name, (x, y, z), (math.sin(w), math.cos(w), 0), (0, 0, 1), l, r)


FINGER = [
    Finger('daumen', (-0.0200, 0.0190, -0.0100), (-0.60, 0.79, -0.10), (-0.62, -0.30, 0.72), (0.045, 0.034, 0.0195), (0.0175, 0.0146, 0.0130, 0.0113)),
    _finger('zeige', -0.0300, 0.0920, 0.0010, -6.5, (0.0440, 0.0270, 0.0165), (0.0122, 0.0108, 0.0099, 0.0089)),
    _finger('mittel', -0.0085, 0.0970, 0.0030, -1.5, (0.0490, 0.0310, 0.0175), (0.0125, 0.0110, 0.0101, 0.0091)),
    _finger('ring', 0.0125, 0.0910, 0.0010, 4.0, (0.0450, 0.0290, 0.0175), (0.0118, 0.0104, 0.0096, 0.0087)),
    _finger('klein', 0.0318, 0.0800, -0.0035, 10.5, (0.0360, 0.0210, 0.0150), (0.0106, 0.0093, 0.0086, 0.0079)),
]
KNX = [-0.050, -0.030, -0.0085, 0.0125, 0.0318, 0.046]
KNY = [0.088, 0.0920, 0.0970, 0.0910, 0.0800, 0.074]
ENDE = -0.056                                   # hier endet der Handschuh (steckt im Ärmel)
BAND = (-0.0215, 0.0125)                        # Klettband: Mitte und halbe Breite


# ---------- Abstandsfeld ----------
def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k / 4


def smax(a, b, k):
    return -smin(-a, -b, k)


def kegel(P, a, b, ra, rb):
    a, b = V(*a), V(*b)
    u = b - a
    t = np.clip((P - a) @ u / (u @ u), 0, 1)
    return np.linalg.norm(P - a - t[..., None] * u, axis=-1) - (ra + (rb - ra) * t)


def glocke(x, b):
    return np.exp(-(x / b) ** 2)


def schlauch(F, P):
    """Abstand zum Finger, dazu längs (roh), quer und Rücken"""
    s0, a, b = F.lage(P)
    s = np.clip(s0, 0, F.c[3])
    e = s0 - s
    dist = np.sqrt(0.95 * a * a + 1.06 * b * b + e * e)
    r = np.interp(s, F.c, F.r)
    innen = np.clip(-b / np.maximum(dist, 1e-5), 0, 1)
    r = r + 0.0005 * glocke(s - F.c[1], 0.007)
    for j in (1, 2):                            # Beugefalten innen, dazwischen die Ballen der Glieder
        r = r - 0.0012 * innen * glocke(s - F.c[j], 0.0024)
    r = r + 0.0010 * innen * (glocke(s - (F.c[1] + F.c[2]) / 2, 0.008) + glocke(s - F.c[3], 0.009))
    return dist - r, s0, a, b


def flaeche(P):
    """Handfläche und Handgelenk ohne Finger"""
    d = None
    for F in FINGER[1:]:
        k = kegel(P, (F.o[0] * 0.55, 0.004, F.o[2] * 0.3 - 0.002), F.o, 0.0160, F.r[0] + 0.0012)
        d = k if d is None else smin(d, k, 0.010)
    d = smin(d, kegel(P, (0.017, 0.010, -0.009), (0.029, 0.066, -0.008), 0.0150, 0.0122), 0.012)
    d = smin(d, kegel(P, (-0.028, 0.064, -0.004), (-0.045, 0.053, -0.011), 0.0108, 0.0095), 0.012)
    y = P[..., 1]
    w = np.interp(y, [-0.06, -0.03, -0.004, 0.02], [0.0335, 0.0305, 0.0280, 0.0290])
    t = np.interp(y, [-0.06, -0.03, -0.004, 0.02], [0.0262, 0.0225, 0.0200, 0.0190])
    h = (np.hypot(P[..., 0] / w, (P[..., 2] + 0.003) / t) - 1) * t
    return smin(d, smax(h, y - 0.010, 0.010), 0.014)


def abstand(P, glatt=False):
    """Abstand zur Oberfläche; glatt = ohne Polster und Klettband"""
    d = flaeche(P)
    schl = [schlauch(F, P) for F in FINGER]
    d = smin(d, schl[0][0], 0.013)
    for q in schl[1:]:
        d = smin(d, q[0], 0.0045)
    if glatt:
        return d
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    # Knöchelschutz aus einem Stück über die vier Knöchel
    hoch = 0.0030 + sum(0.0026 * glocke(x - F.o[0], 0.0068) for F in FINGER[1:])
    k = smax(d - hoch, np.abs(y - np.interp(x, KNX, KNY) - 0.0005) - 0.0128, 0.0040)
    k = smax(smax(k, np.abs(x - 0.0010) - 0.0425, 0.004), 0.0045 - z, 0.003)
    # Polster auf den Gliedern
    for F, (q, s, a, b) in zip(FINGER, schl):
        daumen = F.name == 'daumen'
        for m, hb, br, di in ((F.c[1] * (0.5 if daumen else 0.56), 0.0105, 0.0078, 0.0023), ((F.c[1] + F.c[2]) / 2 + 0.0005, 0.0085 if daumen else 0.0068, 0.0070, 0.0019)):
            if daumen and m < 0.03:
                continue
            p = smax(smax(q - di, np.abs(s - m) - hb, 0.003), np.abs(a) - br * F.r[1] / 0.0108, 0.003)
            k = np.minimum(k, smax(p, 0.002 - b, 0.002))
    d = smin(d, k, 0.0010)
    # Klettband rundum, auf dem Rücken die Lasche; am Ende der Saum
    d = smin(d, smax(d - 0.0021, np.abs(y - BAND[0]) - BAND[1], 0.0016), 0.0008)
    d = smin(d, smax(smax(d - 0.0014, np.abs(y - BAND[0]) - BAND[1] + 0.0018, 0.0014), np.maximum(np.abs(x - 0.010) - 0.019, 0.004 - z), 0.0014), 0.0006)
    d = smin(d, smax(d - 0.0013, np.abs(y - ENDE - 0.004) - 0.004, 0.0016), 0.0008)
    return smax(d, ENDE - y, 0.002)


def richtung(P, glatt=False, e=0.00035):
    """Flächenrichtung aus dem Abstandsfeld (Tetraeder)"""
    g = np.zeros(P.shape)
    for k in ((1, -1, -1), (-1, -1, 1), (-1, 1, -1), (1, 1, 1)):
        k = V(*k)
        g += abstand(P + e * k, glatt)[..., None] * k
    return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)


def gewichte(P):
    """Knochen je Punkt: 0 Unterarm, 1 halbes Handgelenk, 2 Hand, dann je Finger 6 (je Gelenk: halb, ganz). Die halben Knochen
    drehen nur die halbe Beugung mit, sonst fielen die Knöchel an gebeugten Gelenken zusammen"""
    n = len(P)
    W = np.zeros((n, 3 + 30))
    schl = [schlauch(F, P) for F in FINGER]
    pal = flaeche(P)
    D = np.stack([q[0] for q in schl], 1)
    nah = np.exp(-np.maximum(D - D[:, 1:].min(1, keepdims=True), -0.02) / 0.0020)
    nah[:, 1:] /= nah[:, 1:].sum(1, keepdims=True)
    # Daumen gegen die Handfläche und gegen die Finger
    nah[:, 0] = 1 / (1 + np.exp(np.clip((D[:, 0] - np.minimum(pal, D[:, 1:].min(1)) - 0.0005) / 0.0022, -40, 40)))
    nah[:, 1:] *= (D[:, 0] > D[:, 1:].min(1))[:, None]
    rest = np.ones(n)

    def stufen(x):
        """-1..1 ums Gelenk: davor, halb, danach"""
        x = np.clip(x, -1, 1)
        h = 1 - np.abs(x)
        h = h * h * (3 - 2 * h)
        return np.where(x < 0, 1 - h, 0), h, np.where(x > 0, 1 - h, 0)
    for i, F in enumerate(FINGER):
        _, s, a, b = schl[i]
        ruecken = np.clip(b / 0.008, 0, 1)
        m, br = ((0.010, 0.020) if i == 0 else (0.0025 + 0.0055 * ruecken, 0.0095))
        _, h0, v0 = stufen((s - m) / br)
        n0 = nah[:, i]
        rest -= n0 * (h0 + v0)
        br = 0.0085 if i == 0 else 0.0068
        a1, h1, v1 = stufen((s - F.c[1]) / br)
        a2, h2, v2 = stufen((s - F.c[2]) / br)
        k = 3 + 6 * i
        W[:, k] += n0 * h0
        W[:, k + 1] += n0 * v0 * a1
        W[:, k + 2] += n0 * v0 * h1
        W[:, k + 3] += n0 * v0 * v1 * a2
        W[:, k + 4] += n0 * v0 * v1 * h2
        W[:, k + 5] += n0 * v0 * v1 * v2
    hinten, h, vorn = stufen((P[:, 1] + 0.004) / 0.012)
    rest = np.maximum(rest, 0)
    W[:, 0], W[:, 1], W[:, 2] = rest * hinten, rest * h, rest * vorn
    i = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, i, 1)
    return i, w / w.sum(1, keepdims=True)


def seite(P):
    """> 0 auf dem Handrücken, < 0 auf der Handfläche (Naht an den Seiten der Finger)"""
    i, w = gewichte(P)
    b = np.stack([P[:, 2] + 0.003] * 3 + [F.lage(P)[2] for F in FINGER for _ in range(6)], 1)
    return (np.take_along_axis(b, i, 1) * w).sum(1)


# ---------- Netz ----------
def flaechennetz(W, o, h):
    """Oberfläche W = 0 aus einem Gitter (surface nets): Punkte und Vierecke"""
    S = W < 0
    n = np.array(W.shape) - 1
    ecke = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    sl = lambda a: tuple(slice(q, q + m) for q, m in zip(a, n))
    zahl = sum(S[sl(e)].astype(np.int8) for e in ecke)
    m = (zahl > 0) & (zahl < 8)
    nr = np.full(m.shape, -1, np.int64)
    nr[m] = np.arange(m.sum())
    summe, anz = np.zeros((m.sum(), 3)), np.zeros(m.sum())
    for ax in range(3):
        for e in ecke:
            if e[ax]:
                continue
            g = list(e)
            g[ax] = 1
            a, b = W[sl(e)][m], W[sl(g)][m]
            z = (a < 0) != (b < 0)
            t = np.where(z, a / np.where(z, a - b, 1), 0)
            p = np.array(e, float)[None].repeat(len(a), 0)
            p[:, ax] = t
            summe += p * z[:, None]
            anz += z
    P = (np.argwhere(m) + summe / anz[:, None]) * h + o
    Q = []
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3
        q = [slice(1, -1)] * 3
        q[ax] = slice(0, -1)
        r = list(q)
        r[ax] = slice(1, None)
        a, b = S[tuple(q)], S[tuple(r)]
        for dreh in (False, True):
            i = np.argwhere((a & ~b) if not dreh else (~a & b))
            i[:, u] += 1
            i[:, v] += 1
            e = np.zeros((4, 3), int)
            e[1, u] = e[2, u] = e[2, v] = e[3, v] = -1
            ids = [nr[tuple((i + k).T)] for k in e]
            Q.append(np.stack(ids if not dreh else ids[::-1], 1))
    return P, np.concatenate(Q)


def auf_flaeche(P, n=3):
    for _ in range(n):
        P = P - richtung(P) * abstand(P)[..., None]
    return P


def netz_bauen(h=0.0011):
    o = V(-0.100, ENDE - 0.004, -0.045)
    n = np.ceil((V(0.062, 0.212, 0.032) - o) / h).astype(int)
    W = np.empty(n, f32)
    Y, Z = np.meshgrid(o[1] + h * np.arange(n[1]), o[2] + h * np.arange(n[2]), indexing='ij')
    for i in range(n[0]):
        W[i] = abstand(np.stack([np.full_like(Y, o[0] + h * i), Y, Z], -1))
    P, Q = flaechennetz(W, o, h)
    return auf_flaeche(P, 2), Q


def objekt(name, P, Q):
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], Q.tolist())
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def waehlen(o):
    for q in bpy.context.scene.objects:
        q.select_set(q is o)
    bpy.context.view_layer.objects.active = o


def ausduennen(o, zahl, name):
    """Kopie mit höchstens zahl Dreiecken"""
    k = o.copy()
    k.data = o.data.copy()
    k.name = name
    bpy.context.scene.collection.objects.link(k)
    waehlen(k)
    drei = sum(len(p.vertices) - 2 for p in k.data.polygons)
    m = k.modifiers.new('d', 'DECIMATE')
    m.ratio = zahl / drei
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='d')
    return k


def punkte(me):
    P = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', P)
    return P.reshape(-1, 3)


def setzen(me, P):
    me.vertices.foreach_set('co', P.ravel())
    me.update()


def abwickeln(o):
    """Handrücken und Handfläche als zwei Felder, die Naht an den Seiten der Finger"""
    import bmesh
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    # offenes Ende im Ärmel: Deckel weg
    weg = [f for f in bm.faces if f.calc_center_median().y < ENDE + 0.0012 and f.normal.y < -0.6]
    bmesh.ops.delete(bm, geom=weg, context='FACES')
    bm.faces.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    C = np.array([f.calc_center_median() for f in bm.faces])
    oben = seite(C) > 0
    # einzelne Inseln der falschen Seite zuschlagen
    for _ in range(6):
        gesehen, kippen = set(), []
        for f in bm.faces:
            if f.index in gesehen:
                continue
            insel, stapel = [], [f]
            gesehen.add(f.index)
            while stapel:
                g = stapel.pop()
                insel.append(g.index)
                for e in g.edges:
                    for q in e.link_faces:
                        if q.index not in gesehen and oben[q.index] == oben[f.index]:
                            gesehen.add(q.index)
                            stapel.append(q)
            if len(insel) < len(bm.faces) * 0.12:
                kippen += insel
        if not kippen:
            break
        oben[kippen] = ~oben[kippen]
    for e in bm.edges:
        e.seam = bool(len(e.link_faces) == 2 and oben[e.link_faces[0].index] != oben[e.link_faces[1].index])
    bm.to_mesh(me)
    bm.free()
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    waehlen(o)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.0)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=0.012)
    bpy.ops.object.mode_set(mode='OBJECT')
    # Inseln zählen und Ausnutzung melden
    me.calc_loop_triangles()
    uv = np.zeros(len(me.loops) * 2)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    T = np.array([t.loops[:] for t in me.loop_triangles])
    a, b, c = uv[T[:, 0]], uv[T[:, 1]], uv[T[:, 2]]
    fl = np.abs((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])).sum() / 2
    echt = sum(t.area for t in me.loop_triangles)
    print(f'Hand: Haut zu {fl * 100:.0f} % belegt, {math.sqrt(fl / echt) * 1.024:.1f} Punkte je Millimeter bei 1024')


# ---------- Malen ----------
class Bild:
    """je Bildpunkt Ort und Richtung, dazu Farbe, Rauheit, Höhe (Meter)"""

    def __init__(s, o, N):
        s.N, s.P, s.Nr = N, np.zeros((N, N, 3), f32), np.zeros((N, N, 3), f32)
        s.da = np.zeros((N, N), bool)
        Maler.rastern(s, o)
        s.p, s.n = s.P[s.da].astype(float), s.Nr[s.da].astype(float)
        z = len(s.p)
        s.farbe, s.rau, s.h, s.ao = np.ones((z, 3), f32), np.full(z, 0.9, f32), np.zeros(z, f32), np.ones(z, f32)

    def voll(s, a, leer=0.0):
        v = np.full((s.N, s.N) + a.shape[1:], leer, f32)
        v[s.da] = a
        return v

    def grund(s, farbe, rau, wolke=0.10, korn=0.06, wo=1.0):
        n, k = s.r(24, 4) - 0.5, s.r(700, 2) - 0.5
        s.ton(np.asarray(wo) * np.ones(len(s.p)), np.asarray(farbe) * (1 + 2 * wolke * n + 2 * korn * k)[:, None], rau)

    def r(s, k, o=3, v=0.0):
        return rausch((s.p[:, 0] + v) * k, (s.p[:, 1] + v) * k, (s.p[:, 2] + v) * k, o)

    def ton(s, m, farbe, rau=None):
        m = np.clip(m, 0, 1)
        s.farbe += (np.asarray(farbe, f32) - s.farbe) * m[:, None]
        if rau is not None:
            s.rau += (rau - s.rau) * m

    def rille(s, d, breit=0.0008, tief=0.0005, wie=0.6, wo=1.0):
        m = stufe(breit, breit * 0.3, np.abs(d)) * wo
        s.h -= tief * m
        s.farbe *= (1 - (1 - wie) * m)[:, None]

    def naht(s, d, laengs, wo=1.0, farbe=FADEN, abst=0.0):
        """Steppnaht: Einzug und einzelne Stiche"""
        d = np.abs(d) - abst
        s.h -= 0.00035 * stufe(0.0016, 0.0004, np.abs(d)) * wo
        st = stufe(0.00050, 0.00025, np.abs(d)) * stufe(0.00115, 0.00085, np.abs((laengs % 0.0030) - 0.0015)) * wo
        s.h += 0.00045 * st
        s.ton(st * 0.9, farbe, 0.7)

    def relief(s, grad=None):
        """Normalen im Bildraum: aus der Höhe und (grad) aus der wahren Flächenrichtung des Abstandsfelds"""
        P, N = s.P.astype(float), s.Nr.astype(float)
        H = s.voll(s.h).astype(float)
        H, da = H.copy(), s.da
        Hq, Pq = H.copy(), P.copy()
        ausdehnen(da, Hq, Pq, n=2)
        dx, dy = (np.roll(Pq, -1, 1) - np.roll(Pq, 1, 1)) / 2, (np.roll(Pq, -1, 0) - np.roll(Pq, 1, 0)) / 2
        lx, ly = np.linalg.norm(dx, axis=-1), np.linalg.norm(dy, axis=-1)
        med = np.median(lx[da])
        lx, ly = np.clip(lx, med * 0.3, med * 3), np.clip(ly, med * 0.3, med * 3)
        hx, hy = (np.roll(Hq, -1, 1) - np.roll(Hq, 1, 1)) / 2 / lx, (np.roll(Hq, -1, 0) - np.roll(Hq, 1, 0)) / 2 / ly
        n = np.stack([-hx, hy, np.ones_like(hx)], -1)
        if grad is not None:
            G = s.voll(grad)
            T, B = dx / np.maximum(np.linalg.norm(dx, axis=-1, keepdims=True), 1e-9), -dy / np.maximum(np.linalg.norm(dy, axis=-1, keepdims=True), 1e-9)
            z = np.clip((G * N).sum(-1), 0.25, 1)
            n[..., 0] += np.clip((G * T).sum(-1) / z, -1.5, 1.5)
            n[..., 1] += np.clip((G * B).sum(-1) / z, -1.5, 1.5)
        n[~da] = (0, 0, 1)
        return (n / np.linalg.norm(n, axis=-1, keepdims=True)).astype(f32)


def stueckweise(f, P, n=120000):
    return np.concatenate([f(P[i:i + n]) for i in range(0, len(P), n)])


def gewebe(b, a, c, teil=0.0011):
    """Köperbindung: schräge Rippen"""
    w = np.sin((a + c * 0.6) / teil * 2 * math.pi) * 0.5 + 0.5
    q = np.sin((c - a * 0.25) / (teil * 0.62) * 2 * math.pi) * 0.5 + 0.5
    return w * 0.65 + q * 0.35


def hand_malen(o, N):
    b = Bild(o, N)
    p = b.p
    p = p - b.n * stueckweise(abstand, p)[:, None]                # vom vereinfachten Netz zurück auf die wahre Fläche
    x, y, z = p.T
    d0 = stueckweise(lambda q: abstand(q, True), p)               # so dick liegt ein Polster auf
    gr = stueckweise(richtung, p)
    sd = stueckweise(seite, p)
    schl = [stueckweise(lambda q, F=F: np.stack(schlauch(F, q), 1), p).T for F in FINGER]
    D = np.stack([q[0] for q in schl])
    pal = stueckweise(flaeche, p)
    wer = np.where(D.min(0) < pal + 0.0006, D.argmin(0), -1)
    kn = np.interp(x, KNX, KNY)

    # Verdeckung: wie weit es längs der Flächenrichtung frei ist
    ao = np.zeros(len(p))
    for t, g in ((0.0015, 0.42), (0.004, 0.28), (0.009, 0.18), (0.018, 0.12)):
        ao += g * np.clip(stueckweise(abstand, p + gr * t) / t, 0, 1)
    b.ao = ao.astype(f32)

    # Rücken: Stretchgewebe; Innenseite, Fingerkuppen und Daumenbeuge: Leder
    b.grund(STOFF, 0.92)
    w = gewebe(b, x, y)
    b.h += 0.00010 * w
    b.farbe *= (0.86 + 0.22 * w)[:, None]
    vorn = np.zeros(len(p))
    for i, F in enumerate(FINGER):
        vorn = np.maximum(vorn, (wer == i) * stufe(F.c[3] - 0.004, F.c[3] - 0.001, schl[i][1]))
    beuge = stufe(1.0, 0.8, np.hypot((x + 0.040) / 0.016, (y - 0.056) / 0.022) + np.maximum(sd, 0) / 0.0045)      # das Leder greift in der Daumenbeuge herum
    leder = np.maximum(np.maximum(stufe(-0.0006, 0.0006, -sd - 0.0005), vorn), beuge) * (y > -0.006)
    rest = b.h.copy()
    b.grund(LEDER, 0.66, 0.12, 0.05, leder)
    n1, n2 = b.r(520, 2), b.r(260, 2)
    b.h = rest * (1 - leder) + leder * (0.00050 + 0.00016 * (n1 - 0.5) + 0.00022 * np.abs(n2 - 0.5))
    b.farbe *= (1 - leder * 0.10 * stufe(0.05, 0.0, np.abs(n2 - 0.5)))[:, None]
    innen = leder * (sd < 0)
    # Handlinien und Beugefalten
    for (x0, y0), (x1, y1), t in (((-0.040, 0.072), (0.034, 0.063), 0.0007), ((-0.036, 0.066), (0.012, 0.030), 0.0006), ((-0.020, 0.080), (0.036, 0.074), 0.0006)):
        u = np.clip((x - x0) / (x1 - x0), 0, 1)
        b.rille(y - (y0 + (y1 - y0) * u) - 0.004 * np.sin(u * 3.1) + (b.r(90, 2) - 0.5) * 0.003, 0.0013, t, 0.70, innen * (wer < 0))
    for i, F in enumerate(FINGER):
        s, a = schl[i][1], schl[i][2]
        for c in (F.c[1], F.c[2]):
            for q in (-0.0016, 0.0016):
                b.rille(s - c - q + (b.r(200, 2) - 0.5) * 0.0015, 0.0008, 0.0005, 0.72, innen * (wer == i))
            # Rücken: geraffter Stoff über den Gelenken
            f = np.sin((s - c) / 0.0026 * 2 * math.pi + (b.r(160, 2) - 0.5) * 3) * glocke(s - c, 0.0055) * (sd > 0) * (wer == i)
            b.h += 0.00035 * f
            b.farbe *= (1 + 0.14 * f)[:, None]
        # Kuppe des Rückens: Lederkappe mit Naht, auf Zeigefinger und Daumen ein Feld zum Bedienen von Geräten
        b.naht(s - F.c[3] + 0.0038, a, (wer == i) * (sd > 0))
    # aufgesetzte Lederflicken: Ballen und Handkante
    for cx, cy, rx, ry, dr in ((0.021, 0.036, 0.0135, 0.029, -0.12), (-0.024, 0.030, 0.0125, 0.021, 0.45)):
        c, s_ = math.cos(dr), math.sin(dr)
        u, v = (x - cx) * c + (y - cy) * s_, -(x - cx) * s_ + (y - cy) * c
        k = (np.abs(u / rx) ** 2.6 + np.abs(v / ry) ** 2.6) ** (1 / 2.6)
        m = stufe(1.03, 0.97, k) * innen
        b.h += 0.0006 * m
        b.ton(m * 0.55, LEDER * 0.74)
        b.naht((k - 0.88) * rx, np.arctan2(v, u) * ry * 0.8, innen)
        b.rille((k - 1.02) * rx, 0.0007, 0.0003, 0.6, innen)
    # Nähte an den Seiten der Finger (dort stoßen Stoff und Leder aneinander)
    lang = np.where(wer >= 0, np.choose(np.maximum(wer, 0), [q[1] for q in schl]), y)
    b.rille(sd, 0.0009, 0.0004, 0.55, y > -0.006)
    b.naht(sd - 0.0023, lang, (sd > 0) * (y > -0.004) * (beuge < 0.1))
    # Handrücken: zwei Abnäher
    for x0, x1 in ((-0.0195, -0.011), (0.0022, 0.002), (0.0225, 0.013)):
        u = np.clip((y - 0.012) / 0.07, 0, 1)
        b.naht(x - (x1 + (x0 - x1) * u), y, (sd > 0.004) * (wer < 0) * (y > 0.014) * (y < kn - 0.014))

    # Gummi: Knöchelschutz und Fingerpolster
    dick = d0
    gummi = stufe(0.0004, 0.0010, dick) * (sd > 0) * (y > 0.02)
    b.grund(GUMMI, 0.62, 0.07, 0.04, gummi)
    b.h = np.where(gummi > 0.5, 0.00006 * (b.r(900, 2) - 0.5), b.h)
    platte = gummi * (np.abs(y - kn) < 0.0135) * (wer < 0) + gummi * (np.abs(y - kn) < 0.0135) * (wer >= 1)
    for F in FINGER[1:]:
        for q in (-0.0042, 0.0, 0.0042):                          # Rippen auf den Kuppen
            b.rille(y - np.interp(F.o[0], KNX, KNY) - q, 0.0008, 0.0006, 0.55, platte * (np.abs(x - F.o[0]) < 0.0062))
    for xm in (-0.0195, 0.002, 0.0222):
        b.rille(x - xm, 0.0011, 0.0006, 0.5, platte * (np.abs(y - kn) < 0.010))
    for i, F in enumerate(FINGER):
        s = schl[i][1]
        for q in (-0.0030, 0.0030):
            b.rille(s - (F.c[1] + F.c[2]) / 2 - q, 0.0006, 0.0005, 0.6, gummi * (wer == i) * (s > F.c[1] + 0.003))
            b.rille(s - F.c[1] * 0.56 - q * 1.3, 0.0007, 0.0005, 0.6, gummi * (wer == i) * (s < F.c[1] - 0.003) * (s > 0.013) * (i > 0))
    # heller abgegriffen, wo es vorsteht
    vor = gummi * stufe(0.0038, 0.0054, dick) * stufe(0.45, 0.65, b.r(120, 3))
    b.ton(vor * 0.5, GUMMI * 1.7, 0.5)

    # Klettband, Lasche und Saum
    band = stufe(0.0006, 0.0012, dick) * (np.abs(y - BAND[0]) < BAND[1] + 0.001)
    b.grund(KLETT, 0.95, 0.10, 0.10, band)
    b.h += band * 0.00022 * (b.r(1300, 1) - 0.5) + band * 0.00014 * np.sin(y / 0.0013 * 2 * math.pi)
    b.naht(np.abs(y - BAND[0]) - BAND[1] + 0.0022, np.arctan2(x, z) * 0.03, band)
    b.naht(np.abs(x - 0.010) - 0.0168, y, band * (z > 0.008))
    saum = y < ENDE + 0.0085
    b.ton(saum * 0.5, STOFF * 0.7)
    b.naht(y - ENDE - 0.0095, np.arctan2(x, z) * 0.03, y < -0.036)
    b.h += (y < BAND[0] - BAND[1]) * 0.0005 * np.sin(np.arctan2(x, z) * 46)

    # Gebrauch: Staub in Ecken, dunkle speckige Innenseite, helle Scheuerstellen
    st = stufe(0.72, 0.35, b.ao + (b.r(110, 3) - 0.5) * 0.3)
    b.ton(st * 0.32, hexfarbe('#8d8068') * 0.62, 0.95)
    b.ton(innen * stufe(0.50, 0.72, b.r(30, 3)) * 0.45, LEDER * 0.58, 0.50)
    b.ton((1 - gummi) * stufe(0.60, 0.80, b.r(38, 4, 0.7)) * 0.25, hexfarbe('#a49a82'))
    b.farbe *= (0.50 + 0.50 * b.ao)[:, None]
    bild_sichern('hand', b, gr)


def bild_sichern(name, b, gr, guete=(84, 84, 76)):
    col, rau, ao = b.voll(np.clip(b.farbe, 0, 1)), b.voll(np.clip(b.rau, 0.05, 1), 0.9), b.voll(np.clip(b.ao, 0, 1), 1.0)
    nor = b.relief(gr)
    ausdehnen(b.da, col, rau, ao, nor, n=10)
    nor /= np.maximum(np.linalg.norm(nor, axis=-1, keepdims=True), 1e-6)
    sichern(name + '_haut', col, guete[0], ORT)
    sichern(name + '_nor', nor * 0.5 + 0.5, guete[1], ORT)
    sichern(name + '_arm', np.stack([halbieren(ao), halbieren(rau), np.zeros_like(halbieren(rau))], -1), guete[2], ORT)


# ---------- Ärmel ----------
AL = 0.36                                       # Länge, hinten läuft er aus dem Bild
AB = 0.030                                      # Breite des Bündchens


def aermel_hoehe(w, t):
    """Falten: Höhe über dem glatten Ärmel, w = Winkel, t = Meter vom Bündchen nach hinten"""
    c, s = np.cos(w), np.sin(w)
    f = np.zeros(np.broadcast(w, t).shape)
    nah = np.exp(-np.maximum(t - AB, 0) / 0.055)
    for i, (k, dreh, amp, ph) in enumerate(((0.024, 0.8, 0.0042, 0.3), (0.033, -1.1, 0.0036, 2.1), (0.049, 0.5, 0.0040, 4.0), (0.071, -0.6, 0.0036, 1.2))):
        n = rausch(c * 1.7 + 5 * i, s * 1.7, t * 14, 2) - 0.5
        welle = np.sin((t / k) * 2 * math.pi + dreh * np.sin(w + ph) * 2.2 + n * 7)
        maske = stufe(0.38, 0.62, rausch(c * 1.1 + 9, s * 1.1 + 3 * i, t * 9, 2))
        f += amp * (np.maximum(welle, -0.35) ** 1) * maske * (0.25 + 0.95 * nah if i < 2 else 0.55 + 0.45 * nah)
    return f * stufe(AB - 0.001, AB + 0.016, t)


def aermel_form(w, t):
    """Punkt auf dem Ärmel (Achse -Y, Bündchen am Ursprung)"""
    r = np.interp(t, [0, 0.0015, 0.004, AB - 0.003, AB, AB + 0.02, 0.15, AL], [0.0325, 0.0355, 0.0372, 0.0378, 0.0372, 0.0425, 0.0500, 0.0575])
    wulst = 0.0022 * np.exp(-((t - AB - 0.006) / 0.006) ** 2)
    r = r + aermel_hoehe(w, t) + wulst
    # Lasche am Bündchen
    return np.stack([np.sin(w) * r * 1.03, -t, np.cos(w) * r * np.interp(t, [0, AB, 0.10], [0.82, 0.84, 0.97])], -1)     # das Bündchen liegt am flachen Handgelenk an


def aermel(nu, ts):
    w = np.linspace(-math.pi, math.pi, nu + 1)
    Wi, T = np.meshgrid(w, np.array(ts), indexing='ij')
    P = aermel_form(Wi, T).reshape(-1, 3)
    e = 1e-3
    A, B = aermel_form(Wi + e, T) - aermel_form(Wi - e, T), aermel_form(Wi, np.clip(T + e, 0, AL)) - aermel_form(Wi, np.clip(T - e, 0, AL))
    G = np.cross(A, -B)
    G = (G / np.linalg.norm(G, axis=-1, keepdims=True)).reshape(-1, 3)
    if (G * P)[:, [0, 2]].sum() < 0:
        G = -G
    uv = np.stack([(Wi + math.pi) / (2 * math.pi) * 0.985 + 0.0075, 0.9925 - T / AL * 0.985], -1).reshape(-1, 2)
    m = len(ts)
    I = []
    for i in range(nu):
        for j in range(m - 1):
            a, b, c, d = i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1
            I += [(a, c, b), (a, d, c)]
    I = np.array(I)
    n = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    if (n * G[I[:, 0]]).sum() < 0:
        I = I[:, ::-1]
    return P.astype(f32), G.astype(f32), uv.astype(f32), I


def aermel_malen(N):
    """Tarnstoff in Grautönen wie bei der Spielfigur (die Farbe gibt das Material), Falten, Bündchen mit Klettlasche"""
    u, v = (np.arange(N) + 0.5) / N, (np.arange(N) + 0.5) / N
    U, Y = np.meshgrid(u, v)
    w, t = (U - 0.0075) / 0.985 * 2 * math.pi - math.pi, np.clip((Y - 0.0075) / 0.985 * AL, 0, AL)
    b = Bild.__new__(Bild)
    b.N, b.da = N, np.ones((N, N), bool)
    b.P = aermel_form(w, t).astype(f32)
    e = 2e-3
    A, B = aermel_form(w + e, t) - aermel_form(w - e, t), aermel_form(w, np.clip(t - e, 0, AL)) - aermel_form(w, np.clip(t + e, 0, AL))
    G = np.cross(B, A)
    G /= np.maximum(np.linalg.norm(G, axis=-1, keepdims=True), 1e-9)
    aus = np.stack([np.sin(w), 0 * w, np.cos(w)], -1)
    G *= np.sign((G * aus).sum(-1).mean())
    b.Nr = G.astype(f32)
    b.p, b.n = b.P.reshape(-1, 3).astype(float), b.Nr.reshape(-1, 3).astype(float)
    z = N * N
    b.farbe, b.rau, b.h = np.ones((z, 3), f32), np.full(z, 0.93, f32), np.zeros(z, f32)
    w, t = w.ravel(), t.ravel()
    c, s = np.cos(w) * 0.05, np.sin(w) * 0.05
    R = lambda k, v, o=3: rausch(c * k + v, -t * k * 1.3, s * k + v, o)
    zack = (R(60, 7, 2) - 0.5) * 0.10
    ton = np.full(z, 0.74, f32)
    for k, v, an, aus_, wert in ((14, 11, 0.505, 0.525, 0.50), (18, 23, 0.575, 0.593, 1.0), (25, 37, 0.600, 0.614, 0.32)):
        m = stufe(an, aus_, R(k, v) + zack)
        ton += (wert - ton) * m
    b.farbe[:] = ton[:, None]
    quer = w * 0.05
    gew = gewebe(b, quer, t, 0.0013)
    b.h += 0.00012 * gew
    b.farbe *= (0.84 + 0.24 * gew + 0.3 * (b.r(500, 2) - 0.5))[:, None]
    # Falten: kleine zusätzlich, Verdeckung aus der Höhe
    H = aermel_hoehe(w, t)
    fein = np.sin(t / 0.011 * 2 * math.pi + 3.0 * np.sin(w * 2 + 1) + (R(30, 50, 2) - 0.5) * 9) * stufe(0.45, 0.7, R(16, 70, 2)) * stufe(AB + 0.002, AB + 0.02, t)
    b.h += 0.0006 * fein
    feld = H.reshape(N, N)
    weit = feld.copy()
    for _ in range(60):
        weit = (np.roll(weit, 2, 1) + np.roll(weit, -2, 1) + np.vstack([weit[:2], weit[:-2]]) + np.vstack([weit[2:], weit[-2:]])) / 4
    b.ao = np.clip(0.80 + (feld - weit).ravel() * 150 + 0.06 * fein, 0.25, 1).astype(f32)
    # Bündchen: Saum, Doppelnaht, Klettlasche auf dem Rücken
    b.rille(t - AB, 0.0014, 0.0009, 0.45)
    for q in (0.0032, AB - 0.0045, AB + 0.0035):
        b.naht(t - q, quer * 0.75, 1.0, np.array([0.42, 0.42, 0.40]))
    lasche = (np.abs(quer - 0.006) < 0.021) * (np.abs(t - AB / 2) < 0.0095)
    k = np.maximum(np.abs(quer - 0.006) - 0.021, np.abs(t - AB / 2) - 0.0095)
    b.h += 0.0011 * stufe(0.0006, -0.0006, k)
    b.farbe *= (1 - 0.20 * lasche)[:, None]
    b.rille(k, 0.0011, 0.0004, 0.45)
    b.naht(k + 0.0019, quer + t, lasche, np.array([0.42, 0.42, 0.40]))
    b.ao *= 1 - 0.5 * stufe(0.0032, 0.0, np.abs(t - AB))
    # Naht längs unter dem Arm
    unten = (w % (2 * math.pi)) - math.pi
    b.rille(unten * 0.05 - 0.004, 0.0009, 0.0006, 0.55, t > AB)
    b.naht(unten * 0.05, t, t > AB, np.array([0.45, 0.45, 0.43]))
    b.farbe *= (0.42 + 0.58 * b.ao)[:, None]
    nor = b.relief(None)                                          # große Falten stecken schon im Netz
    col, rau, ao = b.farbe.reshape(N, N, 3), b.rau.reshape(N, N), b.ao.reshape(N, N)
    sichern('aermel_haut', np.clip(col, 0, 1), 80, ORT)
    sichern('aermel_nor', nor * 0.5 + 0.5, 80, ORT)
    sichern('aermel_arm', np.stack([halbieren(ao), halbieren(rau), 0 * halbieren(rau)], -1), 76, ORT)


# ---------- GLB ----------
def netz_daten(o):
    """Ecken nach Ort und Texturpunkt zusammengefasst"""
    me = o.data
    P = auf_flaeche(punkte(me), 2)
    setzen(me, P)
    G = richtung(P, e=0.0009)
    me.calc_loop_triangles()
    L = np.zeros(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', L)
    uv = np.zeros(len(me.loops) * 2)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    T = np.array([t.loops[:] for t in me.loop_triangles])
    schl = np.concatenate([L[:, None], np.round(uv * 20000).astype(int)], 1)
    _, erst, inv = np.unique(schl, axis=0, return_index=True, return_inverse=True)
    v = L[erst]
    i, w = gewichte(P[v])
    return P[v].astype(f32), G[v].astype(f32), uv[erst].astype(f32), inv.ravel()[T], i, w


def glb_schreiben(pfad, netze, stoffe):
    """netze: [(Name, Stoff, P, N, uv, I, Knochen, Gewichte)], Achsen wie three.js (Y oben, -Z vorn), Normalen und Gewichte als Bytes"""
    buf, views, accs, meshes, nodes = bytearray(), [], [], [], []

    def view(d, ziel=None, schritt=None):
        v = dict(buffer=0, byteOffset=len(buf), byteLength=len(d))
        if ziel:
            v['target'] = ziel
        if schritt:
            v['byteStride'] = schritt
        views.append(v)
        buf.extend(d + b'\0' * (-len(d) % 4))
        return len(views) - 1

    def acc(a, typ, art, **k):
        accs.append(dict(bufferView=view(a.tobytes(), 34963 if k.pop('index', 0) else 34962, k.pop('schritt', None)), componentType=art, count=len(a), type=typ, **k))
        return len(accs) - 1
    dreh = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    namen = list(stoffe)
    for name, stoff, P, N, uv, I, k, w in netze:
        P = dreh(P).astype('<f4')
        q = np.pad(np.round(dreh(N) * 127).astype('i1'), ((0, 0), (0, 1)))
        att = dict(POSITION=acc(P, 'VEC3', 5126, min=P.min(0).tolist(), max=P.max(0).tolist()),
                   NORMAL=acc(q, 'VEC3', 5120, normalized=True, schritt=4),
                   TEXCOORD_0=acc(np.round(np.stack([uv[:, 0], 1 - uv[:, 1]], 1).clip(0, 1) * 65535).astype('<u2'), 'VEC2', 5123, normalized=True))
        if k is not None:
            g = np.round(w * 255).astype(int)
            g[:, 0] += 255 - g.sum(1)
            att['JOINTS_0'] = acc(k.astype('u1'), 'VEC4', 5121)
            att['WEIGHTS_0'] = acc(g.astype('u1'), 'VEC4', 5121, normalized=True)
        meshes.append(dict(name=name, primitives=[dict(attributes=att, indices=acc(I.ravel().astype('<u2'), 'SCALAR', 5123, index=1), material=namen.index(stoff))]))
        nodes.append(dict(name=name, mesh=len(meshes) - 1))
        print(f'{name}: {len(P)} Ecken, {len(I)} Dreiecke')
    bilder, tex, mats = [], [], []
    for n, (bild, farbe) in stoffe.items():
        t = {}
        for art in ('haut', 'nor', 'arm'):
            bilder.append(dict(name=f'{bild}_{art}', mimeType='image/webp', bufferView=view(open(os.path.join(ORT, f'{bild}_{art}.webp'), 'rb').read())))
            tex.append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(bilder) - 1))))
            t[art] = dict(index=len(tex) - 1)
        mats.append(dict(name=n, pbrMetallicRoughness=dict(baseColorFactor=[*farbe, 1], baseColorTexture=t['haut'], metallicFactor=0, roughnessFactor=1, metallicRoughnessTexture=t['arm']), normalTexture=t['nor']))
    j = dict(asset=dict(version='2.0', generator='blender/hand.py'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=mats, textures=tex, images=bilder,
             samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(buf))],
             extensionsUsed=['EXT_texture_webp', 'KHR_mesh_quantization'], extensionsRequired=['EXT_texture_webp', 'KHR_mesh_quantization'])
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(pfad, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(buf)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(buf), b'BIN\0') + bytes(buf))
    print(f'{os.path.basename(pfad)}: {os.path.getsize(pfad) / 1024:.0f} KB')


# ---------- Ablauf ----------
def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    P, Q = netz_bauen()
    print('Gitternetz', len(Q), 'Vierecke')
    roh = objekt('Roh', P, Q)
    fein = ausduennen(roh, 4200, 'HandFein')
    abwickeln(fein)
    grob = ausduennen(fein, 500, 'HandGrob')
    if '--netz' not in sys.argv:
        setzen(fein.data, auf_flaeche(punkte(fein.data), 2))
        hand_malen(fein, 1024)
        aermel_malen(1024)
    netze = [('HandFein', 'Glove', *netz_daten(fein)), ('HandGrob', 'Glove', *netz_daten(grob))]
    ts = [0, 0.0015, 0.004, 0.014, AB - 0.003, AB, AB + 0.003, *np.linspace(AB + 0.009, 0.16, 15), *np.linspace(0.18, AL, 7)]
    netze.append(('SleeveFein', 'Sleeve', *aermel(30, ts), None, None))
    netze.append(('SleeveGrob', 'Sleeve', *aermel(10, [0, 0.004, AB, AB + 0.008, 0.06, 0.09, 0.125, 0.17, AL]), None, None))
    # Grundfarbe des Ärmels: das Oliv der alten Ärmel, etwas heller, weil das Tarnmuster darin dunkler ist
    glb_schreiben(ZIEL, netze, {'Glove': ('hand', (1, 1, 1)), 'Sleeve': ('aermel', (0.34, 0.36, 0.25))})


if __name__ == '__main__':
    main()
