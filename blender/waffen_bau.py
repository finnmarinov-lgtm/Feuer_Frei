"""Baukasten für Waffen mit eigener Haut (seit 27.12.2026, Finns Wunsch: „die Waffen realistischer machen“).

Jedes Bauteil entsteht aus wenigen Grundformen und kennt seine Meter auf der Haut selbst: So liegen die feine Fassung
(Ich-Ansicht ab Mittel, Menü) und die grobe (andere Spieler, am Boden, Ich-Ansicht auf Niedrig) auf demselben Bild.
Gemalt und gebacken wird in waffen_haut.py, die Waffen selbst stehen in werfer.py und den anderen Dateien.

    n = Bau(True)                                      feine Fassung (False: grobe)
    dreh(n, 'rohr', (0, 0, z), 'y', [(ort, radius) ...], 40, 'stahl')
    with n.teil('Mag'): ...                            alles darin hängt am Knoten Mag
Vorne = +Y, oben = +Z, rechts = +X, Einheit Meter, Ursprung oben am Pistolengriff (wie in build_models.py).
"""
import math
from contextlib import contextmanager
import bmesh
import bpy
import numpy as np
from mathutils import Matrix
from hercules import Netz, oval

ACHSE = {'x': 0, 'y': 1, 'z': 2}
EBENE = {'x': (1, 2), 'y': (0, 2), 'z': (0, 1)}          # Achsen einer Fläche quer zu x, y, z


def dreh_matrix(x=0.0, y=0.0, z=0.0):
    """Drehung in Grad um die Achsen, erst x, dann y, dann z"""
    return np.array(Matrix.Rotation(math.radians(z), 3, 'Z') @ Matrix.Rotation(math.radians(y), 3, 'Y') @ Matrix.Rotation(math.radians(x), 3, 'X'))


def weg(P):
    P = np.asarray(P, float)
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1))])


def schlank(P, tol):
    """Linienzug mit weniger Punkten (Douglas-Peucker): Stellen der Punkte, die bleiben"""
    P = np.asarray(P, float)
    bleibt = {0, len(P) - 1}
    stapel = [(0, len(P) - 1)]
    while stapel:
        a, b = stapel.pop()
        if b - a < 2:
            continue
        d = P[b] - P[a]
        l = np.linalg.norm(d)
        q = P[a + 1:b] - P[a]
        ab = np.linalg.norm(q - np.outer(q @ d / l ** 2, d), axis=1) if l > 1e-9 else np.linalg.norm(q, axis=1)
        k = int(ab.argmax())
        if ab[k] > tol:
            k += a + 1
            bleibt.add(k)
            stapel += [(a, k), (k, b)]
    return sorted(bleibt)


def rundung(pts, r, n=3):
    """Vieleck mit gerundeten Ecken; r: Halbmesser für alle oder je Ecke"""
    P = np.array(pts, float)
    N = len(P)
    R = [r] * N if np.isscalar(r) else list(r)
    out = []
    for i in range(N):
        a, b = P[i - 1] - P[i], P[(i + 1) % N] - P[i]
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        w = math.acos(np.clip(a @ b / la / lb, -1, 1))
        if R[i] <= 0 or w > math.pi - 0.05:
            out.append(P[i])
            continue
        t = min(R[i] / math.tan(w / 2), 0.48 * la, 0.48 * lb)
        A, B = P[i] + a / la * t, P[i] + b / lb * t
        rr = t * math.tan(w / 2)
        m = P[i] + (a / la + b / lb) / np.linalg.norm(a / la + b / lb) * rr / math.sin(w / 2)
        wa, wb = math.atan2(*(A - m)[::-1]), math.atan2(*(B - m)[::-1])
        d = (wb - wa + math.pi) % (2 * math.pi) - math.pi
        out += [m + rr * np.array([math.cos(wa + d * k / n), math.sin(wa + d * k / n)]) for k in range(n + 1)]
    return np.array(out)


def _einwaerts(P, d):
    """Vieleck um d nach innen versetzt (Gehrung an den Ecken begrenzt)"""
    A, B = P - np.roll(P, 1, 0), np.roll(P, -1, 0) - P
    A /= np.maximum(np.linalg.norm(A, axis=1, keepdims=True), 1e-9)
    B /= np.maximum(np.linalg.norm(B, axis=1, keepdims=True), 1e-9)
    flaeche = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    s = 1 if flaeche > 0 else -1
    na, nb = np.stack([-A[:, 1], A[:, 0]], -1) * s, np.stack([-B[:, 1], B[:, 0]], -1) * s
    m = na + nb
    m /= np.maximum((m * na).sum(1, keepdims=True), 0.45)
    return P + m * d


class Bau(Netz):
    """Netz mit beweglichen Teilen, Gruppen (Lack mit Skin, übrige Teile), Werkstoff je Feld und zwei Fassungen"""

    def __init__(self, fein, vorbild=None):
        super().__init__()
        self.fein = fein
        self.knoten, self.gruppe_, self.stumm = 'fest', 'teile', False
        self.teile, self.gruppen = [], []
        self.stoffe, self.dichte = {}, {}
        self.M, self.c = np.eye(3), np.zeros(3)
        self.vorbild = vorbild
        if vorbild:
            self.felder = vorbild.felder

    @contextmanager
    def teil(self, name):
        """bewegliches Teil: hängt im Spiel am Knoten dieses Namens"""
        alt, self.knoten = self.knoten, name
        yield
        self.knoten = alt

    @contextmanager
    def gruppe(self, name):
        """Gruppe 'lack' bekommt im Spiel den Skin, 'teile' nicht"""
        alt, self.gruppe_ = self.gruppe_, name
        yield
        self.gruppe_ = alt

    @contextmanager
    def nur_fein(self):
        alt, self.stumm = self.stumm, self.stumm or not self.fein
        yield
        self.stumm = alt

    @contextmanager
    def lage(self, ort=(0, 0, 0), x=0.0, y=0.0, z=0.0):
        """alles darin um seinen Ursprung drehen und an ort setzen"""
        alt = self.M, self.c
        M = dreh_matrix(x, y, z)
        self.M, self.c = alt[0] @ M, alt[0] @ np.asarray(ort, float) + alt[1]
        yield
        self.M, self.c = alt

    def s(self, fein, grob):
        return fein if self.fein else grob

    def feld_an(self, feld, stoff, dichte):
        self.stoffe.setdefault(feld, stoff)
        self.dichte.setdefault(feld, dichte)

    def _merken(self, alt):
        for i in range(alt, len(self.ecken)):
            self.ecken[i] = self.ecken[i] @ self.M.T + self.c
        neu = len(self.flaechen) - len(self.teile)
        self.teile += [self.knoten] * neu
        self.gruppen += [self.gruppe_] * neu

    def gitter(self, P, UV, feld, stoff, dichte=1.0, **mehr):
        if self.stumm:
            return
        self.feld_an(feld, stoff, dichte)
        alt = len(self.ecken)
        super().gitter(P, UV, feld, **mehr)
        self._merken(alt)

    def vieleck(self, P, UV, feld, stoff, nach, dichte=1.0):
        """eine ebene Fläche mit beliebig vielen Ecken"""
        if self.stumm:
            return
        self.feld_an(feld, stoff, dichte)
        P, UV = np.asarray(P, float), np.asarray(UV, float)
        n = np.cross(P, np.roll(P, -1, 0)).sum(0)
        ids = list(range(len(P)))
        if n @ np.asarray(nach, float) < 0:
            ids.reverse()
        alt = len(self.ecken)
        base = sum(len(e) for e in self.ecken)
        self.ecken.append(P)
        self.flaechen.append([base + k for k in ids])
        self.uv.append([tuple(UV[k]) for k in ids])
        self.feld.append(feld)
        self._merken(alt)


# ---------- Grundformen ----------
def dreh(n, feld, ort, achse, prof, segs, stoff, dichte=1.0, grob=None, tol=0.0007, von=0.0, bis=360.0, start=90.0, innen=False):
    """Drehkörper: prof = Punkte (Stelle auf der Achse, Halbmesser), segs Seiten rundum (grobe Fassung: grob).
    Auf der Haut ein Streifen: u = Weg auf dem Profil, v = Umfang ab oben (start in Grad)."""
    A = np.array(prof, float)
    L = weg(A)
    if not n.fein:
        k = schlank(A, tol)
        A, L = A[k], L[k]
        segs = grob or max(6, round(segs * 0.4))
    w = np.radians(np.linspace(von, bis, segs + 1))
    ax = ACHSE[achse]
    e1, e2 = ((1, 2), (0, 2), (0, 1))[ax]
    P = np.zeros((len(A), segs + 1, 3))
    P[..., ax] = A[:, :1]
    P[..., e1], P[..., e2] = A[:, 1:] * np.cos(w + math.radians(start)), A[:, 1:] * np.sin(w + math.radians(start))
    P += np.asarray(ort, float)
    r = np.array(prof, float)[:, 1].max()
    UV = np.stack(np.broadcast_arrays(L[:, None], (w * r)[None]), -1)
    # Vorderseite: außen, bei innen zur Achse hin. Die Flächen am Profil entscheiden, deshalb je Reihe einzeln
    for i in range(len(A) - 1):
        d = A[i + 1] - A[i]
        if np.abs(d).max() < 1e-7:
            continue
        nach = np.zeros(3)
        q = np.array([-d[1], d[0]])                      # Normale des Profils (Achse, Halbmesser), links vom Weg
        if innen:
            q = -q
        mw = 0.5 * (w[0] + w[1]) + math.radians(start)
        nach[ax], nach[e1], nach[e2] = q[0], q[1] * math.cos(mw), q[1] * math.sin(mw)
        _reihe(n, P[i:i + 2], UV[i:i + 2], feld, stoff, dichte, nach)


def _reihe(n, P, UV, feld, stoff, dichte, nach):
    """ein Ring aus Vierecken; nach = Richtung der Vorderseite des ersten Vierecks"""
    if n.stumm:
        return
    n.feld_an(feld, stoff, dichte)
    alt = len(n.ecken)
    base = sum(len(e) for e in n.ecken)
    b = P.shape[1]
    n.ecken.append(P.reshape(-1, 3))
    q = [P[0, 0], P[0, 1], P[1, 1], P[1, 0]]
    um = np.cross(q[2] - q[0], q[3] - q[1]) @ nach < 0
    for j in range(b - 1):
        ids = [(0, j), (0, j + 1), (1, j + 1), (1, j)]
        if um:
            ids.reverse()
        rein = [k for t, k in enumerate(ids) if np.abs(P[k] - P[ids[t - 1]]).max() > 1e-6]
        if len(rein) < 3:
            continue
        n.flaechen.append([base + k[0] * b + k[1] for k in rein])
        n.uv.append([tuple(UV[k]) for k in rein])
        n.feld.append(feld)
    n._merken(alt)


def welle(a, b, r, fase=0.0012, r2=None):
    """Profil eines Zylinders (oder Kegels) von a bis b mit gebrochenen Kanten und geschlossenen Enden"""
    r2 = r if r2 is None else r2
    f = min(fase, abs(b - a) * 0.3, r * 0.6)
    s = 1 if b > a else -1
    return [(a, 0), (a, r - f), (a + s * f, r), (b - s * f, r2), (b, r2 - f), (b, 0)]


def rohrstueck(a, b, r, ri, fase=0.001):
    """Profil eines offenen Rings: außen r, innen ri (Weg: innen hinten, außen, innen vorn, zurück)"""
    s = 1 if b > a else -1
    f = min(fase, (r - ri) * 0.4)
    return [(a, ri), (a, r - f), (a + s * f, r), (b - s * f, r), (b, r - f), (b, ri), (a, ri)]


def platte(n, feld, umriss, dicke, achse, stoff, bei=0.0, fase=0.0012, stufen=1, rund=0.0, bogen=3, dichte=1.0, seiten='ab', tol=0.0009, deckel=None):
    """Umriss (Punkte in der Ebene quer zu achse) mit Dicke und gebrochenen oder gerundeten Kanten (stufen > 1).
    Auf der Haut drei Felder: Rand (feld), Vorder- und Rückseite (feld + '+' und '-', deckel = eigene Namen)."""
    roh = np.array(umriss, float)
    eck = [rund] * len(roh) if np.isscalar(rund) else list(rund)

    def form(e):
        """Umriss um e eingezogen; die Rundung der Ecken wird dabei kleiner, sonst überschlägt er sich"""
        Q = _einwaerts(roh, e) if e else roh
        return rundung(Q, [max(r - e, 0.15 * r) for r in eck], bogen) if max(eck) > 0 else Q
    U = form(0.0)
    ring = np.concatenate([U, U[:1]])
    L = weg(ring)
    # F: (Einzug, Höhe) von der vollen Breite bis zur Deckfläche
    F = [(fase - fase * math.cos(t), dicke / 2 - fase + fase * math.sin(t)) for t in np.linspace(0, math.pi / 2, stufen + 1)] if fase > 0 else [(0.0, dicke / 2)]
    if not n.fein:
        k = schlank(ring, tol)
        ring, L = ring[k], L[k]
        U = ring[:-1]
        F = [(0.0, dicke / 2)]
    ax = ACHSE[achse]
    e1, e2 = EBENE[achse]

    def raum(Q, h):
        P = np.zeros((len(Q), 3))
        P[:, e1], P[:, e2], P[:, ax] = Q[:, 0], Q[:, 1], bei + h
        return P
    # Rand: von der einen Deckfläche über die Kanten zur anderen
    zeilen = [(e, -h) for e, h in reversed(F)] + [(e, h) for e, h in F]
    P, V, q = [], [], 0.0
    alt = None
    for e, h in zeilen:
        Q = U if not e else form(e)
        if alt is not None:
            q += math.hypot(e - alt[0], h - alt[1])
        alt = (e, h)
        P.append(raum(np.concatenate([Q, Q[:1]]), h))
        V.append(np.stack([L, np.full(len(L), q)], -1))
    P, V = np.array(P), np.array(V)
    n.gitter(P, V, feld, stoff, dichte)
    for s, wo in ((1, '+'), (-1, '-')):
        if ('a' if s > 0 else 'b') not in seiten:
            continue
        Q = form(F[-1][0]) if F[-1][0] else U
        nach = np.zeros(3)
        nach[ax] = s
        n.vieleck(raum(Q, s * dicke / 2), Q * (s, 1), (deckel or {}).get(wo, feld + wo), stoff, nach, dichte)


def kasten(n, feld, mitte, mass, stoff, rund=0.002, fase=0.0012, achse='x', **mehr):
    """Quader mit gerundeten Kanten; achse = Richtung, quer zu der die gerundeten Ecken liegen"""
    e1, e2 = EBENE[achse]
    a, b = mass[e1] / 2, mass[e2] / 2
    U = np.array([(-a, -b), (a, -b), (a, b), (-a, b)]) + (mitte[e1], mitte[e2])
    ax = ACHSE[achse]
    platte(n, feld, U, mass[ax], achse, stoff, bei=mitte[ax], fase=min(fase, mass[ax] * 0.3), rund=min(rund, a * 0.95, b * 0.95), **mehr)


def zug(n, feld, pts, segs, stoff, quer=(1, 0, 0), form=2.0, kappen='', dichte=1.0, grob=None, tol=0.0008, start=0.0):
    """Schlauch oder Band entlang von Punkten (Ort, halbe Breite, halbe Höhe[, Form]): die Breite liegt in Richtung quer"""
    Q = [(p[0], p[1], p[2], p[3] if len(p) > 3 else form) for p in pts]
    C = np.array([p[0] for p in Q], float)
    L = weg(C)
    umf = max(math.pi * (p[1] + p[2]) for p in Q)
    if not n.fein:
        k = schlank(np.column_stack([C, [p[1] for p in Q], [p[2] for p in Q]]), tol)
        Q, C, L = [Q[i] for i in k], C[k], L[k]
        segs = grob or max(4, round(segs * 0.5))
    T = np.gradient(C, L, axis=0) if len(C) > 2 else np.repeat((C[1:] - C[:1]), 2, 0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    q = np.asarray(quer, float)
    a = np.linspace(0, 2 * math.pi, segs + 1) + math.radians(start)
    P = np.zeros((len(Q), segs + 1, 3))
    for i, (c, t, (_, rb, rh, f)) in enumerate(zip(C, T, Q)):
        s = q - t * (q @ t)
        s /= max(np.linalg.norm(s), 1e-9)
        u, v = oval(a, 0.0, rb, rh, f)
        P[i] = c + u[:, None] * s + v[:, None] * np.cross(s, t)
    UV = np.stack(np.broadcast_arrays(L[:, None], ((a - a[0]) / (2 * math.pi) * umf)[None]), -1)
    n.gitter(P, UV, feld, stoff, dichte)
    for wo, i, s in (('a', 0, -1), ('e', -1, 1)):
        if wo in kappen:
            K = P[i][:-1]
            m = K.mean(0)
            b1 = K[0] - m
            b1 /= np.linalg.norm(b1)
            b2 = np.cross(T[i], b1)
            n.vieleck(K, np.stack([(K - m) @ b1, (K - m) @ b2], -1), feld + ('<' if wo == 'a' else '>'), stoff, T[i] * s, dichte)


def kugel(n, feld, ort, r, segs, stoff, achse='y', von=-90, bis=90, dichte=1.0, stauch=1.0, grob=None):
    """Kugel oder Kappe als Drehkörper: von/bis in Grad entlang der Achse, stauch staucht sie dort"""
    w = np.radians(np.linspace(von, bis, max(4, round(segs * (bis - von) / 360)) + 1))
    dreh(n, feld, ort, achse, [(r * stauch * math.sin(t), max(0.0, r * math.cos(t))) for t in w], segs, stoff, dichte, grob=grob, tol=r * 0.06)


def schraube(n, ort, achse, r, h=0.0012, stoff='schraube', seite=1, feld=None):
    """Schraubenkopf (nur feine Fassung); alle gleichen teilen sich ein Feld, der Schlitz ist gemalt (waffen_haut.py)"""
    with n.nur_fein():
        d = {} if seite > 0 else {'x': dict(z=180), 'y': dict(z=180), 'z': dict(x=180)}[achse]
        with n.lage(ort, **d):
            dreh(n, feld or f'{stoff}{round(r * 1e4)}', (0, 0, 0), achse, [(-0.0006, r), (h * 0.55, r), (h, r * 0.78), (h, 0)], 14, stoff, 1.4)


def ring(n, feld, ort, achse, R, r, segs, stoff, rseg=8, dichte=1.0, grob=None):
    """Wulstring: R bis zur Mitte des Drahts, r = Halbmesser des Drahts"""
    w = np.linspace(math.pi, -math.pi, rseg + 1)
    dreh(n, feld, ort, achse, [(r * math.cos(t), R + r * math.sin(t)) for t in w], segs, stoff, dichte, grob=grob, tol=r * 0.5)


def stab(n, feld, a, b, r, stoff, segs=8, grob=4, dichte=0.7, r2=None):
    """runder Stab von a nach b"""
    d = np.asarray(b, float) - np.asarray(a, float)
    zug(n, feld, [(a, r, r), (b, r2 or r, r2 or r)], segs, stoff, quer=(1, 0, 0) if abs(d[0]) < 0.8 * np.linalg.norm(d) else (0, 0, 1), kappen='ae', dichte=dichte, grob=grob)


# ---------- fertige Objekte ----------
def packen(n, N, rand=4, skala=24.0):
    """alle Felder auf N x N Punkte verteilen, im Maßstab ihrer dichte; skala: grober Bereich (kleine Waffen: größer)"""
    n.packen(N, {f: skala * d for f, d in n.dichte.items()}, rand)
    k = sorted(f['k'] / n.dichte[name] for name, f in n.felder.items())
    print(f'  {k[len(k) // 2] / 1000:.2f} Punkte je Millimeter')


def objekt(n, name, material, N, teile, gruppe=None, gelenk=None, kante=50, nur=None):
    """ein Netz aus den Flächen dieser beweglichen Teile (und dieser Gruppe, dieser Felder); gelenk: Knoten, an dem es hängt"""
    wahl = [i for i, (t, g, f) in enumerate(zip(n.teile, n.gruppen, n.feld)) if t in teile and (gruppe is None or g == gruppe) and (nur is None or f in nur)]
    if not wahl:
        return None
    E = np.concatenate(n.ecken)
    ids = sorted({k for i in wahl for k in n.flaechen[i]})
    neu = {k: j for j, k in enumerate(ids)}
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(E[k]) for k in ids], [], [[neu[k] for k in n.flaechen[i]] for i in wahl])
    uv = me.uv_layers.new(name='UVMap')
    w = np.array([n.pixel(n.feld[i], u, v) for i in wahl for u, v in n.uv[i]])
    # grobe Teile ragen um Haaresbreite über den Bildrand: kappen, sonst passt das kleine Zahlenformat nicht (lib._compact)
    uv.data.foreach_set('uv', np.clip(np.stack([w[:, 0] / N, 1 - w[:, 1] / N], -1).astype(np.float32).ravel(), 0, 1))
    me.materials.append(material)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00004)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.00002)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(kante))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new('Flach', 'WEIGHTED_NORMAL')       # ebene Flächen bleiben eben, nur die Kanten sind weich
    m.keep_sharp = True
    m.weight = 100
    if gelenk:
        o.location = [-q for q in gelenk.location]
        o.parent = gelenk
    return o


def dreiecke(*objekte):
    return sum(len(p.vertices) - 2 for o in objekte if o for p in o.data.polygons)
