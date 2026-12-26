"""C-130H Hercules: Absprung und Versorgungsabwurf im Battle Royale (seit 26.12.2026 mit eigener Haut, Finns Wunsch: so
realistisch wie die F-22). Hier steht die Form, gemalt wird in hercules_textur.py.

Maße wie beim Original: 29,8 m lang, 40,4 m Spannweite, Höhenflosse 16 m, vier Allison T56 mit vierblättrigen Propellern
(4,1 m), Schulterdecker mit Fahrwerkskästen, Zusatztanks zwischen den Triebwerken, hochgezogenes Heck mit offener Rampe.
Vorne = +Y, oben = +Z, Einheit Meter.

Alles bis auf die Positionslichter ist EIN Netz mit EINEM Material (ein Zeichenaufruf). Jede Fläche liegt in einem Feld
der Haut, die Texturkoordinaten sind dort Meter (u nach vorn oder außen, v am Umfang entlang), das Packen übernimmt
packen(). So kann die Malerei mit echten Maßen arbeiten. Tragflächen, Triebwerke und Tanks teilen sich ihre Felder rechts
und links, der Rumpf und die Seitenflosse nicht (dort steht Schrift).

Im Spiel gesuchte Namen: Prop0 bis Prop3 (Nabe, dort dreht sich die verwischte Scheibe), Door (Absprungstelle),
TransportLightR, TransportLightL, TransportBeacon.
"""
import math
import bpy
import numpy as np
from mathutils import Vector
from lib import empty, parent_all, pbr_mat, sphere

# Rumpf: (y, Mitte z, halbe Breite, halbe Höhe, Form des Querschnitts: 2 = Ellipse, größer = eckiger)
FUSE = np.array([
    (15.0, -0.5, 0.0, 0.0, 2.0), (14.9, -0.495, 0.42, 0.28, 2.0), (14.7, -0.505, 0.8, 0.545, 2.02), (14.4, -0.55, 1.17, 0.8, 2.07),
    (14.05, -0.6, 1.5, 1.02, 2.15), (13.55, -0.64, 1.85, 1.25, 2.3), (13.0, -0.37, 2.01, 1.66, 2.4),
    (12.4, -0.055, 2.12, 2.035, 2.5), (11.9, 0.03, 2.17, 2.14, 2.6), (11.2, 0.05, 2.18, 2.16, 2.6),
    (-4.0, 0.05, 2.18, 2.16, 2.6), (-6.0, 0.3, 2.12, 1.9, 2.6), (-8.5, 0.86, 1.87, 1.38, 2.6),
    (-11.0, 1.42, 1.36, 0.86, 2.5), (-13.3, 1.82, 0.76, 0.5, 2.3), (-14.4, 1.97, 0.36, 0.28, 2.2), (-14.7, 2.01, 0.2, 0.17, 2.1),
    (-14.8, 2.02, 0.0, 0.0, 2.0),
])
RADOM = 13.55          # ab hier nach vorn die Radarnase
BUG, HECK = -6.2, -11.6   # Laderampenöffnung von vorn bis hinten
BODEN = -1.4           # Laderaumboden
ACHSEN = (4.95, 10.0)  # Triebwerke
PROP = (5.45, 1.85)    # Propellerebene: y und Höhe der Nabe


def kurve(tab, y):
    """Tabelle (erste Spalte fallend) glatt und ohne Überschwinger zwischen den Stützstellen (Fritsch und Carlson)"""
    t = np.asarray(tab, float)
    X, Y = -t[:, 0], t[:, 1:]
    x = np.clip(-np.atleast_1d(np.asarray(y, float)), X[0], X[-1])
    h = np.diff(X)[:, None]
    d = np.diff(Y, axis=0) / h
    m = np.zeros_like(Y)
    a, b = d[:-1], d[1:]
    w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    ok = a * b > 0
    m[1:-1] = np.where(ok, (w1 + w2) / (w1 / np.where(ok, a, 1) + w2 / np.where(ok, b, 1)), 0)
    m[0], m[-1] = d[0], d[-1]
    i = np.clip(np.searchsorted(X, x, side='right') - 1, 0, len(X) - 2)
    s = ((x - X[i]) / (X[i + 1] - X[i]))[:, None]
    hh = h[i]
    return ((1 + 2 * s) * (1 - s) ** 2 * Y[i] + s * (1 - s) ** 2 * hh * m[i] + s * s * (3 - 2 * s) * Y[i + 1] + s * s * (s - 1) * hh * m[i + 1])


def fuse(y):
    return kurve(FUSE, y)


def oval(ang, zc, rx, rz, p):
    """Punkt (x, z) eines Querschnitts, ang ab der Seite nach oben"""
    c, s = np.cos(ang), np.sin(ang)
    return np.sign(c) * np.abs(c) ** (2 / p) * rx, zc + np.sign(s) * np.abs(s) ** (2 / p) * rz


def halber_ring(y, n=400, out=0.0):
    """rechte Hälfte des Rumpfs von oben nach unten: Punkte (x, z) und Bogenlänge"""
    zc, rx, rz, p = fuse(y)[0]
    a = np.linspace(math.pi / 2, -math.pi / 2, n)
    x, z = oval(a, zc, max(rx + out, 0), max(rz + out, 0), p)
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(z)))])
    return x, z, s


def oeffnung(y):
    """halbe Breite der Rampenöffnung"""
    return float(np.interp(-y, [6.2, 9.0, 11.0, 11.6], [1.5, 1.42, 1.08, 0.86]))


class Netz:
    """sammelt Flächen: Ecken, Vierecke und je Ecke eines Vierecks das Feld und die Meter darin"""

    def __init__(self):
        self.ecken, self.flaechen, self.uv, self.feld = [], [], [], []
        self.felder = {}

    def gitter(self, P, UV, feld, nach=None, innen=False, weg=None, spiegel=False, links=None):
        """P: Punkte (a, b, 3), UV: Meter (a, b, 2). Vorderseite von der Mitte jeder Reihe weg (innen: hin) oder in
        Richtung nach. spiegel: dasselbe für die linke Seite, mit eigenem Feld links oder mit demselben."""
        P, UV = np.asarray(P, float), np.asarray(UV, float)
        a, b = P.shape[:2]
        q = np.stack([P[:-1, :-1], P[:-1, 1:], P[1:, 1:], P[1:, :-1]], 2)
        n = np.cross(q[:, :, 2] - q[:, :, 0], q[:, :, 3] - q[:, :, 1])
        ziel = np.asarray(nach, float) if nach is not None else q.mean(2) - (0.5 * (P[:-1] + P[1:])).mean(1, keepdims=True)
        um = (n * ziel).sum() < 0
        if innen:
            um = not um
        for s in ((1, -1) if spiegel else (1,)):
            base = sum(len(e) for e in self.ecken)
            self.ecken.append((P * (s, 1, 1)).reshape(-1, 3))
            name = links if s < 0 and links else feld
            dreh = um if s > 0 else not um
            for i in range(a - 1):
                for j in range(b - 1):
                    if weg is not None and weg[i][j]:
                        continue
                    ids = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
                    if dreh:
                        ids.reverse()
                    # an Spitzen fallen Ecken zusammen: daraus werden Dreiecke
                    rein = [k for t, k in enumerate(ids) if np.abs(P[k] - P[ids[t - 1]]).max() > 1e-5]
                    if len(rein) < 3:
                        continue
                    self.flaechen.append([base + k[0] * b + k[1] for k in rein])
                    self.uv.append([tuple(UV[k]) for k in rein])
                    self.feld.append(name)

    def rohr(self, tab, ys, segs, feld, x0=0.0, spiegel=False, halb=False, innen=False, u=None, links=None, von=0.0, bis=2 * math.pi):
        """Körper aus Querschnitten (y, Mitte z, halbe Breite, halbe Höhe, Form) um x0; v = Umfang ab oben.
        halb: nur die rechte Hälfte (die linke entsteht durch spiegel); von, bis: Ausschnitt ab oben nach rechts"""
        if halb:
            bis = math.pi
        K = kurve(tab, ys)
        w = np.linspace(von, bis, segs + 1)
        P = np.zeros((len(ys), segs + 1, 3))
        V = np.zeros((len(ys), segs + 1))
        for i, (y, (zc, rx, rz, p)) in enumerate(zip(ys, K)):
            x, z = oval(math.pi / 2 - w, zc, rx, rz, p)
            P[i, :, 0], P[i, :, 1], P[i, :, 2] = x0 + x, y, z
            V[i, 1:] = np.cumsum(np.hypot(np.diff(x), np.diff(z)))
        # Länge entlang der Haut statt nur entlang y: an stumpfen Enden sonst verzerrt
        L = np.zeros(len(ys))
        L[1:] = np.cumsum(np.linalg.norm(np.diff(P[:, segs // 2 if not halb else segs // 2], axis=0), axis=-1))
        U = np.broadcast_to((L if u is None else np.asarray(u))[:, None], V.shape)
        # Umfang mittig ausrichten, damit die Mitte jeder Reihe auf einer Linie liegt
        V = V - V[:, -1:] / 2
        self.gitter(P, np.stack([U, V], -1), feld, innen=innen, spiegel=spiegel, links=links)
        return P

    def kasten(self, mitte, mass, feld, uvs=None, dreh=0.0, spiegel=False, seiten='xXyYzZ'):
        """Quader; uvs: Feld je Seite (sonst feld), dreh: Neigung um x"""
        m, d = np.asarray(mitte, float), np.asarray(mass, float) / 2
        c, s = math.cos(dreh), math.sin(dreh)
        R = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
        for name in seiten:
            ax = 'xyz'.index(name.lower())
            v = 1 if name.isupper() else -1
            o = [k for k in range(3) if k != ax]
            P, UV = np.zeros((2, 2, 3)), np.zeros((2, 2, 2))
            for i, a in enumerate((-1, 1)):
                for j, b in enumerate((-1, 1)):
                    q = np.zeros(3)
                    q[ax], q[o[0]], q[o[1]] = v * d[ax], a * d[o[0]], b * d[o[1]]
                    P[i, j] = m + R @ q
                    UV[i, j] = (a * d[o[0]], b * d[o[1]])
            n = np.zeros(3)
            n[ax] = v
            self.gitter(P, UV, (uvs or {}).get(name, feld), nach=R @ n, spiegel=spiegel)

    def stab(self, a, b, r, feld, segs=5, spiegel=False, r2=None):
        """dünner Stab von a nach b"""
        a, b = np.asarray(a, float), np.asarray(b, float)
        t = (b - a) / np.linalg.norm(b - a)
        s = np.cross(t, (0, 0, 1) if abs(t[2]) < 0.9 else (1, 0, 0))
        s /= np.linalg.norm(s)
        w = np.cross(t, s)
        an = np.linspace(0, 2 * math.pi, segs + 1)
        P = np.stack([m + rr * (np.cos(an)[:, None] * s + np.sin(an)[:, None] * w) for m, rr in ((a, r), (b, r2 or r))])
        UV = np.stack([np.stack([np.full(segs + 1, i * 0.1), np.linspace(0, 0.1, segs + 1)], -1) for i in (0, 1)])
        self.gitter(P, UV, feld, spiegel=spiegel)

    # ---------- packen ----------
    def packen(self, N, massstab, rand=5):
        """Felder auf ein Bild von N x N Punkten verteilen; massstab: Punkte je Meter als Vielfaches des gemeinsamen
        Maßstabs, der so groß wie möglich wird"""
        grenzen = {}
        for name, uv in zip(self.feld, self.uv):
            g = grenzen.setdefault(name, [1e9, 1e9, -1e9, -1e9])
            for u, v in uv:
                g[0], g[1], g[2], g[3] = min(g[0], u), min(g[1], v), max(g[2], u), max(g[3], v)

        def versuch(k):
            kisten = []
            for name, g in grenzen.items():
                f = massstab.get(name, 1.0)
                kk = f(k) if callable(f) else k * f
                kisten.append((name, kk, math.ceil((g[2] - g[0]) * kk) + 2 * rand, math.ceil((g[3] - g[1]) * kk) + 2 * rand))
            kisten.sort(key=lambda t: -max(t[2], t[3]))
            linie = [(0, 0, N)]   # Horizont: (x, y, Breite)
            out = {}
            for name, kk, w, h in kisten:
                best = None
                for rot, (bw, bh) in ((0, (w, h)), (1, (h, w))):
                    for i, (x, _, _) in enumerate(linie):
                        if x + bw > N:
                            continue
                        y, rest, j = 0, bw, i
                        while rest > 0:
                            y = max(y, linie[j][1])
                            rest -= linie[j][2]
                            j += 1
                        if y + bh <= N and (best is None or (y + bh, x) < best[:2]):
                            best = (y + bh, x, y, bw, bh, rot)
                if best is None:
                    return None
                top, x, y, bw, bh, rot = best
                out[name] = dict(x=x, y=y, w=bw, h=bh, rot=rot, k=kk, u0=grenzen[name][0], v0=grenzen[name][1], u1=grenzen[name][2], v1=grenzen[name][3], rand=rand)
                neu = []
                for lx, ly, lw in linie:
                    if lx + lw <= x or lx >= x + bw:
                        neu.append((lx, ly, lw))
                        continue
                    if lx < x:
                        neu.append((lx, ly, x - lx))
                    if lx + lw > x + bw:
                        neu.append((x + bw, ly, lx + lw - x - bw))
                neu.append((x, top, bw))
                linie = sorted(neu)
            return out
        lo, hi = 20.0, 120.0
        while hi - lo > 0.4:
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if versuch(mid) else (lo, mid)
        self.felder = versuch(lo)
        flaeche = sum(f['w'] * f['h'] for f in self.felder.values()) / N ** 2
        print(f'HERCULES Haut: {lo:.1f} Punkte je Meter, {len(self.felder)} Felder, {flaeche * 100:.0f} % belegt')
        return lo

    def pixel(self, name, u, v):
        """Meter im Feld -> Bildpunkt (x nach rechts, y nach unten)"""
        f = self.felder[name]
        if f['rot']:
            return f['x'] + f['rand'] + (v - f['v0']) * f['k'], f['y'] + f['rand'] + (f['u1'] - u) * f['k']
        return f['x'] + f['rand'] + (u - f['u0']) * f['k'], f['y'] + f['rand'] + (v - f['v0']) * f['k']

    def objekt(self, name, material, N, kante=38):
        import bmesh
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in np.concatenate(self.ecken)], [], self.flaechen)
        uv = me.uv_layers.new(name='UVMap')
        werte = np.zeros((len(me.loops), 2))
        i = 0
        for feld, uvs in zip(self.feld, self.uv):
            for u, v in uvs:
                px, py = self.pixel(feld, u, v)
                werte[i] = (px / N, 1 - py / N)
                i += 1
        uv.data.foreach_set('uv', werte.astype(np.float32).ravel())
        me.materials.append(material)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
        bm.to_mesh(me)
        bm.free()
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(kante))
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        return o


# Flügelprofil (NACA 64A318, vereinfacht): Anteil der Tiefe, Anteil der Dicke oben und unten
PROFIL_O = ((0, 0), (0.004, 0.07), (0.015, 0.14), (0.04, 0.23), (0.09, 0.33), (0.17, 0.43), (0.28, 0.5), (0.4, 0.52), (0.52, 0.48),
            (0.65, 0.375), (0.76, 0.265), (0.88, 0.13), (1.0, 0.012))
PROFIL_U = ((0, 0), (0.004, 0.06), (0.015, 0.115), (0.04, 0.185), (0.1, 0.28), (0.2, 0.37), (0.33, 0.42), (0.48, 0.4), (0.64, 0.29),
            (0.76, 0.2), (0.88, 0.1), (1.0, 0.012))


def tragflaeche(netz, schnitte, felder, spiegel=True, hoch=False, v_an=0.0):
    """Tragfläche aus Schnitten (Weg außen, Vorderkante y, Hinterkante y, Mitte, Dicke). felder: (oben, unten); hoch: die
    Spannweite läuft nach oben (Seitenflosse, felder = rechts, links)"""
    for prof, feld, sg in ((PROFIL_O, felder[0], 1), (PROFIL_U if not hoch else PROFIL_O, felder[1], -1)):
        P, UV = [], []
        for w, le, te, mitte, dicke in schnitte:
            c = np.array([f for f, _ in prof])
            d = np.array([k for _, k in prof]) * dicke * sg
            y = le + (te - le) * c
            z = mitte + d
            P.append(np.stack([z, y, np.full_like(y, w)], -1) if hoch else np.stack([np.full_like(y, w), y, z], -1))
            bogen = np.concatenate([[0], np.cumsum(np.hypot(np.diff(y), np.diff(z)))])
            UV.append(np.stack([np.full_like(y, w), (v_an - le) + bogen], -1))
        nach = (sg, 0, 0) if hoch else (0, 0, sg)
        # bei der Flosse von außen gesehen aufrecht: u nach vorn (rechts) bzw. nach hinten (links), v nach unten
        UV = np.array(UV)
        if hoch:
            UV = np.stack([-UV[..., 1] * sg, -UV[..., 0]], -1)
        netz.gitter(P, UV, feld, nach=nach, spiegel=spiegel and not hoch)
    # Außenkante schließen
    w, le, te, mitte, dicke = schnitte[-1]
    o = [(le + (te - le) * f, mitte + k * dicke) for f, k in PROFIL_O]
    u = [(le + (te - le) * f, mitte - (np.interp(f, [q[0] for q in PROFIL_U], [q[1] for q in PROFIL_U]) if not hoch else k) * dicke) for f, k in PROFIL_O]
    P = [[(z, y, w) if hoch else (w, y, z) for y, z in r] for r in (o, u)]
    UV = [[(0.1 * i / 12, 0.1 * j) for i in range(len(o))] for j in (0, 1)]
    netz.gitter(P, UV, 'kante', nach=(0, 0, 1) if hoch else (1, 0, 0), spiegel=spiegel and not hoch)


def fluegel_vk(x):
    """Vorder- und Hinterkante, Mitte und Dicke des Flügels bei x (rechte Seite)"""
    X = (0.0, 4.9, 12.0, 19.8)
    return (np.interp(x, X, (2.75, 2.72, 2.45, 2.15)), np.interp(x, X, (-2.15, -2.15, -1.05, -0.45)),
            np.interp(x, X, (2.22, 2.25, 2.34, 2.46)), np.interp(x, X, (0.86, 0.82, 0.58, 0.33)))


FLOSSE = np.array([   # von oben nach unten: (Höhe, Vorderkante, Hinterkante, Dicke)
    (8.79, -13.1, -14.6, 0.05), (8.76, -12.92, -14.72, 0.13), (8.68, -12.75, -14.8, 0.2), (8.5, -12.58, -14.85, 0.25), (8.2, -12.42, -14.84, 0.27),
    (6.0, -11.35, -14.7, 0.36), (4.4, -10.52, -14.58, 0.42), (3.6, -9.95, -14.5, 0.46), (3.1, -9.35, -14.45, 0.48), (2.75, -8.6, -14.42, 0.48),
    (2.5, -7.75, -14.38, 0.46), (2.33, -6.95, -14.35, 0.42), (2.2, -6.3, -14.32, 0.36), (1.95, -5.9, -14.3, 0.32),
])


def bau_rumpf(n):
    ys = [15.0, 14.985, 14.94, 14.86, 14.74, 14.58, 14.38, 14.12, 13.84, RADOM, 13.4, 13.25, 13.1, 12.95, 12.8, 12.6, 12.4, 12.2, 12.0, 11.75, 11.4,
          10.2, 8.0, 5.4, 2.7, 0.0, -2.0, -3.6, -4.4, -5.2, -5.7, BUG, -6.8, -7.5, -8.3, -9.1, -9.9, -10.6, -11.1, HECK, -12.2, -12.9, -13.5, -14.0, -14.4, -14.6,
          -14.72, -14.78, -14.8]
    M, M1 = 26, 19
    P, S = np.zeros((len(ys), M + 1, 3)), np.zeros((len(ys), M + 1))
    for i, y in enumerate(ys):
        x, z, s = halber_ring(y)
        L = s[-1]
        # Rand der Öffnung: dort liegt immer Spalte M1, davor und dahinter läuft sie in die gleichmäßige Teilung aus
        t = np.clip((-3.6 - y) / 2.6, 0, 1) if y > HECK else np.clip((y + 13.5) / 1.9, 0, 1)
        ab = len(x) // 2
        rand = np.interp(oeffnung(y), x[ab:][::-1], s[ab:][::-1]) if L > 0 else 0
        kante = (1 - t) * L * M1 / M + t * rand
        w = np.concatenate([np.linspace(0, kante, M1 + 1), np.linspace(kante, L, M - M1 + 1)[1:]])
        P[i, :, 0], P[i, :, 1], P[i, :, 2] = np.interp(w, s, x) if L > 0 else 0, y, np.interp(w, s, z) if L > 0 else z[0]
        S[i] = w
    # Abstand von der Nase entlang der Haut in der Mitte der Seite
    U = np.broadcast_to(np.array(ys)[:, None], S.shape)
    zwei = lambda sg: np.stack([U * sg, S], -1)
    # Cockpit bekommt ein eigenes, viel feineres Feld (Scheiben), rechts und links dasselbe
    i0, i1 = ys.index(RADOM), ys.index(11.4)
    K1 = 15
    weg = [[(ys[i] <= BUG and ys[i + 1] >= HECK and j >= M1) or (i0 <= i < i1 and j < K1) for j in range(M)] for i in range(len(ys) - 1)]
    n.gitter(P, zwei(1), 'rumpfR', weg=weg, nach=None)
    n.gitter(P * (-1, 1, 1), zwei(-1), 'rumpfL', weg=weg, nach=None)
    n.gitter(P[i0:i1 + 1, :K1 + 1], zwei(1)[i0:i1 + 1, :K1 + 1], 'cockpit', spiegel=True, nach=P[i0:i1 + 1, :K1 + 1][:-1, :-1] - (0, 0, 0.2) - np.array((0, 1, 0)) * 12.0)

    # ---------- Laderaum ----------
    yi = [HECK + 0.02, -11.1, -10.6, -9.9, -9.1, -8.3, -7.5, -6.8, BUG, -5.0, -3.0, 0.0, 3.0, 7.5]
    m = 12
    Q, V = np.zeros((len(yi), m + 1, 3)), np.zeros((len(yi), m + 1))
    rand = []
    for i, y in enumerate(yi):
        x, z, s = halber_ring(y, out=-0.14)
        if y < BUG - 0.01:
            xo, zo, so = halber_ring(y)
            k = np.interp(oeffnung(y), xo[200:][::-1], so[200:][::-1])
            zr = np.interp(k, so, zo)
            rand.append(((oeffnung(y), y, zr), None))
            ende = np.interp(-(zr + 0.03), -z[1:], s[1:])
        else:
            ende = np.interp(-BODEN, -z[1:], s[1:])
        w = np.linspace(0, ende, m + 1)
        Q[i, :, 0], Q[i, :, 1], Q[i, :, 2] = np.interp(w, s, x), y, np.interp(w, s, z)
        V[i] = w
        if y < BUG - 0.01:
            rand[-1] = (rand[-1][0], tuple(Q[i, -1]))
    n.gitter(Q, np.stack([np.broadcast_to(np.array(yi)[:, None], V.shape), V], -1), 'innen', innen=True, spiegel=True)
    # Spanten dort, wo man hineinsieht
    for y in (-10.9, -10.1, -9.3, -8.5, -7.7, -6.9, -6.1, -5.1, -4.1, -3.1):
        x, z, s = halber_ring(y, out=-0.14)
        x2, z2, s2 = halber_ring(y, out=-0.26)
        xo, zo, so = halber_ring(y)
        zr = np.interp(oeffnung(y), xo[200:][::-1], zo[200:][::-1]) + 0.05 if y < BUG else BODEN
        e, e2 = np.interp(-zr, -z[1:], s[1:]), np.interp(-zr, -z2[1:], s2[1:])
        a, b = np.linspace(0, e, 10), np.linspace(0, e2, 10)
        A = np.stack([np.interp(a, s, x), np.full(10, y), np.interp(a, s, z)], -1)
        B = np.stack([np.interp(b, s2, x2), np.full(10, y), np.interp(b, s2, z2)], -1)
        # am unteren Ende läuft der Spant in die Wand aus
        B += (A - B) * np.clip((np.arange(10) - 6.5) / 2.5, 0, 0.97)[:, None]
        d = np.array((0, 0.045, 0))
        R = np.stack([A - d, B - d, B + d, A + d])
        uv = np.stack([np.broadcast_to(np.array((0, 0.12, 0.2, 0.32))[:, None], (4, 10)), np.broadcast_to(a, (4, 10))], -1)
        for q in range(3):
            n.gitter(R[q:q + 2], uv[q:q + 2], 'spant', nach=[(0, -1, 0), (-1, 0, -0.6), (0, 1, 0)][q], spiegel=True)
    # Kante der Öffnung: verbindet Außenhaut und Innenwand
    r = np.array(rand)
    yr = [e[0][1] for e in rand]
    n.gitter(np.stack([r[:, 0], r[:, 1]], 1), np.stack([np.broadcast_to(np.array(yr)[:, None], (len(yr), 2)), np.broadcast_to((0, 0.15), (len(yr), 2))], -1),
             'rahmen', nach=(-0.5, 0, -1), spiegel=True)
    # hinten und vorn zu
    x, z, s = halber_ring(HECK + 0.02, out=-0.14)
    k = np.linspace(0, len(x) // 2 + 60, 9).astype(int)
    n.gitter([[(0, HECK + 0.02, z[j]) for j in k], [(x[j], HECK + 0.02, z[j]) for j in k]], [[(0, z[j]) for j in k], [(x[j], z[j]) for j in k]], 'rahmen', nach=(0, 1, 0), spiegel=True)
    # vordere Wand: folgt der Rundung innen (als Rechteck stieß ihre Ecke durch die Außenhaut)
    x, z, s = halber_ring(7.4, out=-0.12)
    w = np.linspace(0, np.interp(-BODEN, -z[1:], s[1:]), 13)
    vx, vz = np.interp(w, s, x), np.interp(w, s, z)
    n.gitter([[(0, 7.4, c) for c in vz], [(a, 7.4, c) for a, c in zip(vx, vz)]], [[(0, -c) for c in vz], [(a, -c) for a, c in zip(vx, vz)]], 'schott', nach=(0, -1, 0), spiegel=True)
    # Boden bis zum Scharnier der Rampe, darunter die Stirnseite bis zur Haut
    bx = 1.78
    n.gitter([[(0, y, BODEN), (bx, y, BODEN)] for y in (7.4, BUG)], [[(y, 0), (y, bx)] for y in (7.4, BUG)], 'boden', nach=(0, 0, 1), spiegel=True)
    n.gitter([[(0, BUG, BODEN), (1.5, BUG, BODEN)], [(0, BUG + 0.02, BODEN - 0.17), (1.5, BUG + 0.02, BODEN - 0.17)]], [[(0, 0), (1.5, 0)], [(0, 0.2), (1.5, 0.2)]], 'dunkel', nach=(0, -1, 0), spiegel=True)

    # Rampe: hängt fast waagerecht heraus, Rollenbahnen oben
    a = 0.13
    L = 3.65
    mitte = (0, BUG - 0.02 - L / 2 * math.cos(a), BODEN - 0.08 - L / 2 * math.sin(a))
    c, s = math.cos(a), math.sin(a)

    def auf(x, l, h):   # l = Weg ab dem Scharnier nach hinten, h = Höhe über der Rampe
        return (x, BUG - 0.02 - l * c + h * -s * -1 * 0, BODEN - 0.03 - l * s + h)
    ls = (0, L * 0.88, L)
    dick = (0.16, 0.13, 0.03)
    n.gitter([[auf(0, l, 0), auf(1.46, l, 0)] for l in ls], [[(-l, 0), (-l, 1.46)] for l in ls], 'rampe', nach=(0, 0, 1), spiegel=True)
    n.gitter([[auf(0, l, -d), auf(1.46, l, -d)] for l, d in zip(ls, dick)], [[(-l, 0), (-l, 1.46)] for l in ls], 'rampeU', nach=(0, 0, -1), spiegel=True)
    n.gitter([[auf(1.46, l, 0), auf(1.46, l, -d)] for l, d in zip(ls, dick)], [[(-l * 0.1, 0), (-l * 0.1, 0.05)] for l in ls], 'dunkel', nach=(1, 0, 0), spiegel=True)
    n.gitter([[auf(0, L, 0), auf(1.46, L, 0)], [auf(0, L, -0.03), auf(1.46, L, -0.03)]], [[(0, 0), (0.2, 0)], [(0, 0.03), (0.2, 0.03)]], 'metall', nach=(0, -1, 0), spiegel=True)
    # Zylinder, die die Rampe halten
    n.stab((1.4, -7.2, 0.15), auf(1.4, 2.2, 0.02), 0.05, 'metall', segs=8, spiegel=True)
    n.stab((1.4, -7.2, 0.15), (1.4, -7.2 - 0.75, 0.15 - 0.92), 0.075, 'dunkel', segs=8, spiegel=True)
    # oberes Ladetor: hochgeklappt unter der Decke, Außenseite nach unten
    tor = [(-7.3, 1.62), (-9.2, 1.72), (-11.2, 1.62)]
    X = np.linspace(0, 1.2, 5)
    f = lambda y: np.interp(-y, (7.3, 11.2), (1.0, 0.8))
    n.gitter([[(x * f(y), y, z - 0.05 * (1 - (x / 1.2) ** 2)) for x in X] for y, z in tor], [[(-y, x) for x in X] for y, z in tor], 'tor', nach=(0, 0, -1), spiegel=True)
    # Sprunglampen beiderseits der Öffnung (Gehäuse)
    n.kasten((1.42, -6.35, 0.55), (0.1, 0.16, 0.34), 'dunkel', spiegel=True)

    # Sitze aus roten Gurten an den Wänden: Sitzfläche, Rückengurte, Rohr davor
    for y0, y1 in ((-5.9, -2.1), (-1.9, 1.9), (2.1, 5.9)):
        yy = (y0, y1)
        n.gitter([[(1.86, y, -0.92), (1.62, y, -0.97), (1.34, y, -0.9)] for y in yy], [[(y - y0, 0), (y - y0, 0.25), (y - y0, 0.54)] for y in yy], 'sitz', nach=(0, 0, 1), spiegel=True)
        n.gitter([[(1.86, y, -0.92), (1.84, y, 0.25)] for y in yy], [[(y - y0, 0), (y - y0, 1.17)] for y in yy], 'lehne', nach=(-1, 0, 0), spiegel=True)
        n.stab((1.34, y0, -0.9), (1.34, y1, -0.9), 0.022, 'metall', spiegel=True)
        n.stab((1.84, y0, 0.26), (1.84, y1, 0.26), 0.02, 'metall', spiegel=True)
        for y in np.linspace(y0 + 0.1, y1 - 0.1, 4):
            n.stab((1.34, y, -0.9), (1.42, y, BODEN), 0.016, 'metall', segs=4, spiegel=True)


def bau_triebwerk(n, x0):
    """T56 mit Spinner, Lufteinlauf darunter, Gondel und Abgasrohr unter dem Flügel"""
    dz = float(fluegel_vk(x0)[2]) - 2.25
    te = float(fluegel_vk(x0)[1])
    ende = te + 0.55
    g = np.array([(5.02, 1.6, 0.44, 0.7, 2.1), (4.96, 1.6, 0.5, 0.76, 2.15), (4.8, 1.58, 0.56, 0.82, 2.2), (4.4, 1.56, 0.63, 0.87, 2.35), (3.4, 1.56, 0.67, 0.89, 2.5),
                  (1.4, 1.58, 0.67, 0.87, 2.5), (0.2, 1.66, 0.61, 0.74, 2.35), (-0.8, 1.8, 0.45, 0.5, 2.15), (ende, 1.88, 0.31, 0.32, 2.0)])
    g[-3:, 1] += dz
    n.rohr(g, [5.02, 4.99, 4.94, 4.86, 4.7, 4.4, 3.9, 3.2, 2.4, 1.4, 0.8, 0.2, -0.3, -0.8, (ende - 0.8) / 2, ende], 30, 'gondel', x0=x0, spiegel=True)
    # Stirnfläche zwischen Verkleidung und Spinner
    w = np.linspace(0, 2 * math.pi, 31)
    ax, az = oval(math.pi / 2 - w, 1.6, 0.44, 0.7, 2.1)
    bx, bz = oval(math.pi / 2 - w, 1.62, 0.36, 0.6, 2.0)
    n.gitter([[(x0 + a, 5.02, b) for a, b in zip(ax, az)], [(x0 + a, 4.95, b) for a, b in zip(bx, bz)], [(x0, 4.95, 1.6)] * 31],
             [[(q * 0.02, r) for q in w] for r in (0, 0.05, 0.1)], 'dunkel', nach=(0, 1, 0), spiegel=True)
    # Lufteinlauf: Lippe, Kanal nach hinten, dunkles Ende
    ein = np.array([(5.22, 1.12, 0.32, 0.17, 2.4), (5.19, 1.12, 0.355, 0.205, 2.4), (5.08, 1.11, 0.375, 0.225, 2.4), (4.85, 1.1, 0.385, 0.24, 2.4)])
    n.rohr(ein, [5.22, 5.21, 5.17, 5.08, 4.85], 20, 'einlauf', x0=x0, spiegel=True)
    n.rohr(np.array([(5.22, 1.12, 0.32, 0.17, 2.4), (4.5, 1.2, 0.26, 0.12, 2.2)]), [5.22, 5.1, 4.9, 4.5], 20, 'kanal', x0=x0, innen=True, spiegel=True)
    n.gitter([[(x0 - 0.27, 4.55, 1.34), (x0 + 0.27, 4.55, 1.34)], [(x0 - 0.27, 4.55, 1.05), (x0 + 0.27, 4.55, 1.05)]], [[(0, 0), (0.05, 0)], [(0, 0.05), (0.05, 0.05)]], 'schwarz', nach=(0, 1, 0), spiegel=True)
    # Spinner
    sp = np.array([(5.98, 1.85, 0.0, 0.0, 2), (5.93, 1.85, 0.12, 0.12, 2), (5.8, 1.85, 0.22, 0.22, 2), (5.55, 1.85, 0.335, 0.335, 2), (5.25, 1.85, 0.4, 0.4, 2), (4.98, 1.85, 0.415, 0.415, 2)])
    n.rohr(sp, [5.98, 5.965, 5.92, 5.83, 5.68, 5.48, 5.25, 4.98], 20, 'spinner', x0=x0, spiegel=True)
    # Abgasrohr
    e = (ende, 1.88 + dz)
    n.rohr(np.array([(e[0] + 0.1, e[1], 0.27, 0.27, 2), (e[0] - 0.22, e[1] - 0.02, 0.25, 0.25, 2)]), [e[0] + 0.1, e[0] - 0.22], 18, 'rohr', x0=x0, spiegel=True)
    n.rohr(np.array([(e[0] + 0.45, e[1] + 0.02, 0.2, 0.2, 2), (e[0] - 0.22, e[1] - 0.02, 0.235, 0.235, 2)]), [e[0] + 0.45, e[0] - 0.22], 18, 'rohrI', x0=x0, innen=True, spiegel=True)
    n.gitter([[(x0 - 0.2, e[0] + 0.44, e[1] + 0.22), (x0 + 0.2, e[0] + 0.44, e[1] + 0.22)], [(x0 - 0.2, e[0] + 0.44, e[1] - 0.18), (x0 + 0.2, e[0] + 0.44, e[1] - 0.18)]],
             [[(0, 0), (0.05, 0)], [(0, 0.05), (0.05, 0.05)]], 'schwarz', nach=(0, -1, 0), spiegel=True)


def bau_netz():
    n = Netz()
    bau_rumpf(n)
    # Tragflächen: hoch auf dem Rumpf, innen gleich tief, ab den inneren Triebwerken verjüngt, runde Spitze
    xs = [0.0, 1.9, 4.9, 7.4, 12.0, 16.0, 19.4]
    schnitte = [(x, *(float(v) for v in fluegel_vk(x))) for x in xs]
    schnitte += [(19.8, 2.13, -0.45, 2.46, 0.31), (20.02, 2.03, -0.38, 2.465, 0.25), (20.14, 1.86, -0.24, 2.47, 0.17), (20.2, 1.6, 0.0, 2.47, 0.07)]
    tragflaeche(n, schnitte, ('fluegelO', 'fluegelU'), v_an=2.75)
    # Buckel über dem Flügelansatz
    huelle = np.array([(4.75, 1.72, 0.3, 0.42, 2.2), (4.5, 1.72, 0.75, 0.52, 2.3), (3.8, 1.76, 1.4, 0.82, 2.4), (2.95, 1.8, 1.72, 0.9, 2.5), (-1.6, 1.8, 1.74, 0.9, 2.5),
                       (-2.8, 1.76, 1.55, 0.8, 2.4), (-4.0, 1.7, 1.05, 0.64, 2.3), (-4.9, 1.66, 0.5, 0.54, 2.2), (-5.3, 1.6, 0.2, 0.5, 2.0)])
    n.rohr(huelle, [4.75, 4.6, 4.3, 3.9, 3.4, 2.9, 1.0, -1.0, -1.9, -2.6, -3.3, -4.0, -4.6, -5.0, -5.3], 12, 'huelle', spiegel=True, bis=math.pi / 2 + 0.15)
    for x0 in ACHSEN:
        bau_triebwerk(n, x0)
    # Zusatztanks am Pylon
    tank = np.array([(4.5, 1.0, 0.0, 0.0, 2), (4.42, 1.0, 0.13, 0.13, 2), (4.1, 1.0, 0.32, 0.32, 2), (3.4, 1.0, 0.53, 0.53, 2), (2.5, 1.0, 0.61, 0.61, 2), (-0.7, 1.0, 0.61, 0.61, 2),
                     (-1.9, 1.01, 0.48, 0.48, 2), (-2.75, 1.02, 0.22, 0.22, 2), (-3.05, 1.02, 0.0, 0.0, 2)])
    n.rohr(tank, [4.5, 4.48, 4.42, 4.28, 4.05, 3.7, 3.2, 2.5, 0.9, -0.7, -1.3, -1.9, -2.4, -2.8, -3.05], 22, 'tank', x0=7.45, spiegel=True)
    py = [(0.0, 1.75, -0.85), (0.12, 1.25, -0.7), (0.0, 0, 0)]
    P = []
    for z, l0, l1 in ((1.5, 1.9, -0.75), (2.12, 2.2, -1.15)):
        P.append([(7.45 + d, y, z) for d, y in ((0, l0), (0.075, l0 - 0.35), (0.085, 0.4), (0.05, l1 + 0.5), (0, l1), (-0.05, l1 + 0.5), (-0.085, 0.4), (-0.075, l0 - 0.35), (0, l0))])
    n.gitter(P, [[(q[1] * (1 if i < 5 else 1), z) for i, q in enumerate(r)] for z, r in zip((0, 0.62), P)], 'pylon', spiegel=True)
    # Leitwerk
    tragflaeche(n, [(z, le, te, 0.0, d) for z, le, te, d in FLOSSE[::-1]], ('flosseR', 'flosseL'), spiegel=False, hoch=True)
    hoehe = [(0.0, -11.1, -14.4, 2.3, 0.46), (2.0, -11.58, -14.47, 2.33, 0.4), (4.5, -12.17, -14.54, 2.37, 0.31), (7.5, -12.88, -14.62, 2.42, 0.21),
             (7.8, -13.0, -14.6, 2.425, 0.18), (7.95, -13.15, -14.52, 2.43, 0.12), (8.0, -13.35, -14.38, 2.43, 0.05)]
    tragflaeche(n, hoehe, ('hoeheO', 'hoeheU'), v_an=-11.1)
    # Fahrwerkskästen: in den Rumpf eingeformt, vorne stumpf, hinten spitz zulaufend
    kiste = np.array([(4.85, -1.28, 0.0, 0.1, 2.2), (4.8, -1.28, 0.16, 0.26, 2.3), (4.6, -1.29, 0.36, 0.46, 2.5), (4.2, -1.31, 0.56, 0.62, 2.8), (3.6, -1.33, 0.68, 0.71, 3.0), (-2.2, -1.33, 0.7, 0.72, 3.0),
                      (-3.3, -1.28, 0.58, 0.6, 2.7), (-4.2, -1.2, 0.36, 0.38, 2.4), (-4.9, -1.12, 0.08, 0.14, 2.2)])
    n.rohr(kiste, [4.85, 4.83, 4.76, 4.62, 4.4, 4.1, 3.6, 2.4, 0.7, -1.0, -2.2, -2.8, -3.4, -3.9, -4.4, -4.9], 16, 'fahrwerk', x0=1.78, spiegel=True, von=-0.35, bis=math.pi + 1.0)

    # ---------- Kleinteile ----------
    # Blattantennen oben und unten
    for y, z, h, unten in ((9.3, 2.2, 0.42, 0), (6.4, 2.2, 0.3, 0), (-5.75, 2.2, 0.36, 0), (7.6, -2.1, 0.36, 1), (6.2, -2.1, 0.28, 1), (-1.5, -2.1, 0.34, 1)):
        s = -1 if unten else 1
        P = [[(d, y + yy - dz * 0.35, z + s * dz) for d, yy in ((0, 0.24), (0.022, 0.05), (0, -0.2), (-0.022, 0.05), (0, 0.24))] for dz in (0, h)]
        P.append([(0, y - h * 0.35 + 0.02, z + s * (h + 0.02))] * 5)
        n.gitter(P, [[(i * 0.05, j * 0.05) for i in range(5)] for j in range(3)], 'antenne')
    # flache Haube der Satellitenantenne auf dem Rücken
    n.rohr(np.array([(8.35, 2.16, 0.0, 0.0, 2), (8.2, 2.16, 0.22, 0.1, 2), (7.8, 2.16, 0.36, 0.2, 2), (7.2, 2.16, 0.34, 0.18, 2), (6.75, 2.16, 0.0, 0.0, 2)]), [8.35, 8.28, 8.1, 7.8, 7.4, 7.0, 6.75], 8, 'haube', spiegel=True, bis=math.pi / 2)
    # Staurohre vorn an der Nase
    for z in (-0.35, -0.62):
        a = 13.25
        x = float(np.interp(-z, -halber_ring(a)[1][1:], halber_ring(a)[0][1:]))
        n.stab((x - 0.03, a, z), (x + 0.13, a + 0.08, z), 0.022, 'dunkel', spiegel=True)
        n.stab((x + 0.13, a + 0.05, z), (x + 0.13, a + 0.42, z), 0.018, 'metall', spiegel=True)
    # Warnsensoren: kleine Kuppeln an Bug und Heck
    for y, z in ((12.75, -0.85), (-12.6, 1.55)):
        hx, hz, hs = halber_ring(y)
        x = float(np.interp(-z, -hz[1:], hx[1:]))
        P, UV = [], []
        for i, r in enumerate((0.13, 0.12, 0.08, 0.0)):
            h = (0.0, 0.07, 0.13, 0.155)[i]
            P.append([(x - 0.02 + h, y + r * math.cos(t), z + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 11)])
            UV.append([(0.01 * i, 0.01 * j) for j in range(11)])
        n.gitter(P, UV, 'dunkel', nach=(1, 0, 0), spiegel=True)
    # Entlader an den Hinterkanten
    for x in (13.2, 14.6, 16.0, 17.4, 18.8, 19.6):
        le, te, zm, _ = (float(v) for v in fluegel_vk(x))
        n.stab((x, te + 0.02, zm), (x, te - 0.2, zm - 0.015), 0.012, 'dunkel', segs=3, spiegel=True)
    for x in (4.6, 5.8, 7.0, 7.7):
        n.stab((x, float(np.interp(x, (0, 7.5), (-14.4, -14.62))) + 0.02, 2.4), (x, float(np.interp(x, (0, 7.5), (-14.4, -14.62))) - 0.18, 2.385), 0.012, 'dunkel', segs=3, spiegel=True)
    for z in (4.6, 6.0, 7.2, 8.2):
        te = float(np.interp(z, FLOSSE[::-1, 0], FLOSSE[::-1, 2]))
        n.stab((0, te + 0.02, z), (0, te - 0.18, z - 0.03), 0.012, 'dunkel', segs=3)
    return n


# Punkte je Meter im Verhältnis zum gemeinsamen Maßstab
MASSSTAB = {
    'cockpit': 2.1, 'innen': 0.62, 'spant': 0.5, 'boden': 0.7, 'rampe': 1.3, 'rampeU': 0.9, 'tor': 0.75, 'schott': 0.6, 'sitz': 0.8, 'lehne': 0.8, 'rahmen': 0.7,
    'einlauf': 1.0, 'kanal': 0.6, 'spinner': 1.0, 'rohr': 1.2, 'rohrI': 0.8, 'antenne': 1.0, 'haube': 0.8, 'pylon': 0.8, 'huelle': 0.85, 'fahrwerk': 1.0,
    'dunkel': 0.5, 'schwarz': 1.0, 'metall': 0.8, 'kante': 1.0,
}


def build_transport():
    from hercules_textur import haut
    root = empty('Transport')
    n = bau_netz()
    N = 2048
    n.packen(N, MASSSTAB)
    skin = bpy.data.materials.new('TransportSkin')
    if skin.node_tree is None:
        skin.use_nodes = True
    o = n.objekt('Haut', skin, N)
    print('HERCULES Dreiecke', sum(len(p.vertices) - 2 for p in o.data.polygons), 'Ecken', len(o.data.vertices))
    haut(n, o, skin, N)

    for k, x in enumerate((-10.0, -4.95, 4.95, 10.0)):
        empty(f'Prop{k}', (x, *PROP))
    empty('Door', (0, -10.6, -2.5))
    # Positionslichter an den Flügelspitzen, rote Blinklichter oben und unten
    sphere('LightR', 0.11, (20.17, 1.35, 2.47), pbr_mat('TransportLightR', (0.04, 0.8, 0.15), rough=0.4, emission=2.0), segs=8)
    sphere('LightL', 0.11, (-20.17, 1.35, 2.47), pbr_mat('TransportLightL', (0.9, 0.05, 0.03), rough=0.4, emission=2.0), segs=8)
    beacon = pbr_mat('TransportBeacon', (1.0, 0.08, 0.04), rough=0.4, emission=2.5)
    sphere('BeaconTop', 0.11, (0, -13.9, 8.86), beacon, segs=8)
    sphere('BeaconBottom', 0.11, (0, 1.5, -2.13), beacon, segs=8)
    parent_all(root)
    return root
