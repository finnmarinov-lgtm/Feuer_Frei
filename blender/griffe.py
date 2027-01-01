"""Griffe: wie die Hand aus hand.py an jeder Waffe liegt.

Für jede Waffe steht in GRIFFE nur grob, woher die Hand kommt (Handgelenk, Richtung der Finger, wohin die Handfläche schaut).
Den Rest sucht das Programm: Es schiebt die Handfläche an die Waffe, schließt dann jeden Finger, bis er ringsum anliegt, und
legt den Zeigefinger an den Abzug. So schwebt nichts und nichts steckt im Metall. Die linke Hand wird gespiegelt gerechnet.
Ergebnis: src/weapons/griffe.js (Winkel je Waffe, nicht von Hand ändern).

    blender --background --factory-startup --python blender/griffe.py [-- waffe ...]      erst nach hand.py
"""
import json
import math
import os
import re
import sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hand import FINGER, flaeche, gewichte, V

HIER = os.path.dirname(os.path.abspath(__file__))
MODELLE = os.path.join(HIER, '..', 'public', 'assets', 'models')
ZIEL = os.path.join(HIER, '..', 'src', 'weapons', 'griffe.js')
SPIEGEL = np.diag([-1.0, 1, 1])
BIEGUNG = 32
RECHTS = dict(ell=(0.13, -0.42, -0.26), finger=(0.34, 0.92, -0.18), flach=(-0.93, 0.36, 0), ort=(0.006, -0.098, -0.054), abzug=True, daumen=(-0.026, 0.030, -0.024))


def rechts(**k):
    return {**RECHTS, **k}


def unter(y, z, **k):
    """linke Hand unter dem Handschutz, bei y und mit der Unterkante in Höhe z (ungespiegelte Maße)"""
    return {**dict(ell=(-0.22, y - 0.32, -0.30), finger=(0.52, 0.80, 0.26), flach=(0.30, -0.10, 0.95), ort=(-0.045, y - 0.070, z - 0.040)), **k}


def pistole(z=-0.064):
    """linke Hand um die rechte gelegt, Daumen nach vorn"""
    return dict(ell=(-0.17, -0.27, -0.42), bieg=52, finger=(-0.02, 0.92, -0.34), flach=(1, 0.10, 0.10), ort=(-0.040, -0.062, z + 0.026), ueber=True, daumen=(-0.024, 0.060, -0.004))


def vorn(y, z):
    """linke Hand am senkrechten vorderen Griff"""
    return dict(ell=(-0.22, y - 0.32, -0.30), finger=(-0.10, 0.95, 0.0), flach=(1, 0.10, 0), ort=(-0.016, y - 0.082, z), daumen=(0.022, y + 0.012, z + 0.030))


GRANATE = dict(ell=(0.14, -0.40, -0.26), finger=(-0.12, 0.72, 0.68), flach=(-0.72, 0.52, 0.30), ort=(0.040, -0.060, -0.075))
GRIFFE = {
    # bei Wolf, Luchs und Adler sitzt gleich vor dem Abzug das Magazin: Kuppe seitlich an den Abzug
    'wolf': dict(R=rechts(abzug=(0.007, 0.062, -0.018)), L=unter(0.30, -0.010)),
    'luchs': dict(R=rechts(abzug=(0.007, 0.052, -0.018)), L=unter(0.27, -0.006, bieg=46)),
    'falke': dict(R=rechts(), L=unter(0.215, -0.014)),
    'keiler': dict(R=rechts(), L=unter(0.31, -0.020)),
    'adler': dict(R=rechts(abzug='seite'), L=unter(0.30, -0.030)),
    'natter': dict(R=rechts(), L=pistole()),
    'kobra': dict(R=rechts(), L={**pistole(), 'ort': (-0.046, -0.056, -0.046), 'daumen': (-0.027, 0.066, -0.012)}),
    'hornisse': dict(R=rechts(), L=vorn(0.113, -0.030)),
    'nashorn': dict(R=rechts(), L=vorn(0.24, -0.040)),
    'habicht': dict(R=rechts(), L=vorn(0.30, -0.040)),
    'karambit': dict(R=rechts(finger=(0.12, 0.98, -0.06), flach=(-0.99, 0.12, 0), ort=(0.014, -0.122, -0.032), beuge=0, abzug=None, ring=(0, 0, 0), daumen=None)),
    'butterfly': dict(R=dict(ell=(0.14, -0.43, -0.22), finger=(-0.42, 0.66, 0.62), flach=(-0.62, 0.10, -0.72), ort=(0.045, -0.115, -0.030), daumen=(-0.010, -0.012, 0.012))),
    'he': dict(R=GRANATE), 'flash': dict(R=GRANATE), 'smoke': dict(R=GRANATE), 'brand': dict(R=GRANATE),
}


# ---------- Drehungen ----------
def um(achse, w):
    a = np.asarray(achse, float)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + math.sin(w) * K + (1 - math.cos(w)) * K @ K


def quat(R):
    q = np.array([1 + R[0, 0] + R[1, 1] + R[2, 2], R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]])
    if q[0] < 1e-3:
        i = int(np.argmax(np.diag(R)))
        j, k = (i + 1) % 3, (i + 2) % 3
        q = np.zeros(4)
        q[0], q[1 + i], q[1 + j], q[1 + k] = R[k, j] - R[j, k], 1 + R[i, i] - R[j, j] - R[k, k], R[j, i] + R[i, j], R[k, i] + R[i, k]
    return q / np.linalg.norm(q)


def halb(R):
    w = math.acos(max(-1, min(1, (np.trace(R) - 1) / 2)))
    if w < 1e-6:
        return np.eye(3)
    a = V(R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]) / (2 * math.sin(w))
    return um(a, w / 2)


def drehungen(F, w):
    """w = (Beugen 1, 2, 3, seitlich, rollen) in Grad"""
    w = np.radians(w)
    return [um(F.Z, w[3]) @ um(F.Y, w[4]) @ um(F.X, -w[0]), um(F.X, -w[1]), um(F.X, -w[2])]


def stellen(R, t, F, w):
    """Abbildungen der drei Glieder eines Fingers (Ruhelage -> Waffe)"""
    out = []
    for o, D in zip(F.gelenke, drehungen(F, w)):
        t = t + R @ o - R @ D @ o
        R = R @ D
        out.append((R, t))
    return out


# ---------- Berührung ----------
class Waffe:
    def __init__(s, name):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.join(MODELLE, name + '.glb'))
        bpy.context.view_layer.update()
        s.P, s.T, s.abzug = [], [], None
        n = 0
        for o in bpy.context.scene.objects:
            if o.type != 'MESH' or re.match(r'(Hand|Wrist|Sleeve|Pin|Flug)', o.name) or o.name.endswith('Grob'):
                continue
            me = o.data
            M = np.array(o.matrix_world)
            P = np.zeros(len(me.vertices) * 3)
            me.vertices.foreach_get('co', P)
            P = P.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
            me.calc_loop_triangles()
            T = np.array([t.vertices[:] for t in me.loop_triangles])
            s.P.append(P)
            s.T.append(T + n)
            n += len(P)
            if o.name == 'Trigger':
                s.abzug = P
        s.P, s.T = np.concatenate(s.P), np.concatenate(s.T)

    def baum(s, spiegeln=False, dazu=None):
        P, T = s.P, s.T
        if spiegeln:
            P, T = P @ SPIEGEL, T[:, ::-1]
        if dazu is not None:
            T = np.concatenate([T, dazu[1] + len(P)])
            P = np.concatenate([P, dazu[0]])
        s.b = BVHTree.FromPolygons([Vector(p) for p in P], T.tolist())
        return s

    def frei(s, p, r):
        """Luft zwischen einer Kugel und der Waffe (negativ = steckt drin)"""
        q, n, _, d = s.b.find_nearest(Vector(p), 0.2)
        if q is None:
            return 0.2
        innen = (Vector(p) - q).dot(n) < 0
        return (-d if innen else d) - r


def suchen(f, x, schritt, runden=260, saat=3):
    """kleinster Wert von f ab x: zufällige Schritte, die mit der Zeit kleiner werden"""
    rng = np.random.default_rng(saat)
    x, schritt = np.array(x, float), np.array(schritt, float)
    best, k = f(x), 1.0
    for _ in range(runden):
        y = x + rng.normal(0, 1, len(x)) * schritt * k * (rng.random(len(x)) < 0.6)
        v = f(y)
        if v < best:
            x, best, k = y, v, min(k * 1.25, 1.5)
        else:
            k = max(k * 0.975, 0.03)
    return x, best


# Kugeln der Handfläche (Ort in der Ruhelage, Halbmesser): Mittelhand, Ballen, Daumenbeuge
BALLEN = [(F.o * V(0.55 + 0.45 * t, t, 1) + V(0, 0.004 * (1 - t), -0.001), 0.0145 - 0.002 * t) for F in FINGER[1:] for t in (0.45, 0.72, 0.97)]
BALLEN += [(V(0.022, 0.030, -0.009), 0.0140), (V(0.027, 0.052, -0.008), 0.0128), (V(0.010, 0.022, -0.006), 0.0150), (FINGER[0].o + FINGER[0].Y * 0.012, 0.0162), (FINGER[0].o + FINGER[0].Y * 0.030, 0.0150)]
BEUGE = (V(-0.0385, 0.0575, -0.0080), 0.0100)


def rahmen(finger, flach):
    Y = V(*finger) / np.linalg.norm(finger)
    Z = -V(*flach)
    Z -= Y * (Z @ Y)
    Z /= np.linalg.norm(Z)
    return np.stack([np.cross(Y, Z), Y, Z], 1)


def handflaeche(w, g):
    """Handfläche anlegen: nah an der Vorgabe, berührt die Waffe, steckt nicht darin"""
    R0, t0 = rahmen(g['finger'], g['flach']), V(*g['ort'])
    mitte = V(0, 0.07, -0.01)

    def lage(x):
        R = um((1, 0, 0), x[3]) @ um((0, 1, 0), x[4]) @ um((0, 0, 1), x[5]) @ R0
        return R, t0 + x[:3] + R0 @ mitte - R @ mitte

    def kosten(x):
        R, t = lage(x)
        l = np.array([w.frei(R @ p + t, r) for p, r in BALLEN])
        b = w.frei(R @ BEUGE[0] + t, BEUGE[1])
        k = (np.minimum(l + 0.0008, 0) ** 2).sum() * 60 + (np.sort(np.maximum(l, 0))[:5] ** 2).sum() * 6
        k += (min(b, 0) ** 2) * 60 + (max(b, 0) ** 2) * g.get('beuge', 5)
        return k * 1e6 + (x[:3] ** 2).sum() * 1e6 * 0.10 + (x[3:] ** 2).sum() * 90
    x, k = suchen(kosten, np.zeros(6), (0.006, 0.006, 0.006, 0.08, 0.08, 0.08), 700)
    R, t = lage(x)
    l = [w.frei(R @ p + t, r) for p, r in BALLEN]
    print(f'   Handfläche: verschoben {np.round(x[:3] * 1000, 1)} mm, gedreht {np.round(np.degrees(x[3:]), 0)} Grad, Luft {min(l) * 1000:.1f} bis {np.median(l) * 1000:.1f} mm')
    return R, t


def finger_anlegen(w, R, t, F, g, name):
    daumen = F.name == 'daumen'
    st = [(i, s) for i, s in enumerate(np.linspace(0.10, 1, 10) * F.c[3])]
    glied = [min(2, int(np.searchsorted(F.c[1:], s - 1e-9))) for _, s in st]
    rad = [np.interp(s, F.c, F.r) * 0.95 for _, s in st]
    grenzen = np.array([(-12, 88), (2, 105), (2, 72), (-14, 14), (-4, 4)] if not daumen else [(-25, 62), (-8, 62), (-8, 78), (-30, 46), (-40, 40)], float)
    if F.name == 'zeige' and (g.get('abzug') or g.get('ring')):
        grenzen[3] = (-8, 30)                   # darf sich zum Abzug heben
    ziel = None
    if F.name == 'zeige' and g.get('abzug') is not None and g.get('abzug') is not False:
        ziel = ('abzug', V(*g['abzug']))
    if F.name == 'zeige' and g.get('ring'):
        ziel = ('ring', V(*g['ring']))
    if daumen and g.get('daumen'):
        ziel = ('daumen', V(*g['daumen']))

    def kosten(x):
        u = np.clip(x, grenzen[:, 0], grenzen[:, 1])
        k = ((x - u) ** 2).sum() * 4
        G = stellen(R, t, F, u)
        luft = []
        for (_, s), i, r in zip(st, glied, rad):
            A, b = G[i]
            luft.append(w.frei(A @ (F.o + F.Y * s) + b, r))
        luft = np.array(luft) * 1000
        gew = np.ones(len(luft)) * 0.35
        gew[[5, 8, 9]] = 1.0
        if ziel and ziel[0] != 'daumen':
            gew *= 0.0
        elif ziel:
            gew *= 0.25
        innen = np.minimum(luft + 0.7, 0)
        k += (innen ** 2).sum() * (2.5 if ziel and ziel[0] == 'ring' else 14) + (gew * np.maximum(luft, 0) ** 2).sum()
        if ziel and ziel[0] == 'abzug':
            A, b = G[2]
            p = A @ (F.o + F.Y * (F.c[3] - 0.001) - F.Z * (F.r[3] - 0.001)) + b
            k += ((p - ziel[1]) ** 2).sum() * 1e6 * 5
            k += max(0, (A @ F.Y)[0] + 0.55) ** 2 * 60
        if ziel and ziel[0] == 'ring':
            A, b = G[1]
            p = A @ (F.o + F.Y * (F.c[1] + 0.006)) + b
            k += ((p - ziel[1]) ** 2).sum() * 1e6 * 6 + max(0, (A @ F.Y)[0] + 0.8) ** 2 * 300
        if ziel and ziel[0] == 'daumen':
            A, b = G[2]
            p = A @ (F.o + F.Y * F.c[3]) + b
            k += ((p - ziel[1]) ** 2).sum() * 1e6 * 0.35
        # natürliche Haltung: letztes Glied beugt etwa zwei Drittel mit, wenig seitlich
        if daumen:
            k += (u[0] ** 2 + u[1] ** 2 + u[2] ** 2) * 0.006 + (u[3] - 5) ** 2 * 0.012 + u[4] ** 2 * 0.02
        else:
            k += (u[2] - 0.62 * u[1]) ** 2 * 0.05 + u[3] ** 2 * (0.02 if ziel else 0.10) + (u[0] - 45) ** 2 * 0.004
        return k
    best = None
    anfang = [(a, b, 0.62 * b, 0, 0) for a in (5, 30, 55, 78) for b in (12, 40, 70, 95)] if not daumen else [(a, b, 20, c, 0) for a in (0, 25, 50) for b in (5, 35) for c in (-15, 10, 32)]
    if daumen and g.get('abzug') and not g.get('ueber'):
        anfang = [(17, 22, 50, 46, -16), (20, 10, 40, 40, 0), (10, 30, 30, 46, -25)]      # um den Griffrücken herum auf die andere Seite
    if ziel and not daumen:
        anfang = [(a, b, c, d, 0) for a in (5, 25, 50) for b in (10, 35, 60, 85) for c in (10, 35) for d in (5, 20)]
    for a in sorted(anfang, key=lambda a: kosten(np.array(a, float)))[:6]:
        x, k = suchen(kosten, a, (9, 9, 7, 4, 2) if not daumen else (9, 9, 9, 8, 8), 260)
        if best is None or k < best[1]:
            best = x, k
    x = np.clip(best[0], grenzen[:, 0], grenzen[:, 1])
    G = stellen(R, t, F, x)
    l = [w.frei(G[i][0] @ (F.o + F.Y * s) + G[i][1], r) * 1000 for (_, s), i, r in zip(st, glied, rad)]
    print(f'   {F.name:7s} {np.round(x).astype(int)} Kosten {best[1]:.0f}, Luft {min(l):.1f} .. {max(l):.1f} mm, Kuppe {l[-1]:.1f}')
    return x


def unterarm(R, t, ell, grenze):
    """Drehung des Unterarms: kleinste Drehung, die das Handgelenk zum Ellbogen zeigen lässt. Mehr als grenze Grad gibt das
    Handgelenk nicht nach, dann rückt der Ellbogen (den sieht man nicht, er liegt außerhalb des Bilds)"""
    a, b = R @ V(0, -1, 0), V(*ell) - t
    lang = np.linalg.norm(b)
    b /= lang
    zu = math.acos(a @ b) - math.radians(grenze)
    if zu > 0:
        k = np.cross(b, a)
        b = um(k / np.linalg.norm(k), zu) @ b
    ell = t + b * lang
    k = np.cross(a, b)
    s, c = np.linalg.norm(k), a @ b
    return (um(k / s, math.atan2(s, c)) if s > 1e-6 else np.eye(3)) @ R, math.degrees(math.atan2(s, c)), ell


def verformen(P, K, W, R, t, U, winkel):
    """Netz der Hand in der Haltung (dieselbe Rechnung wie src/weapons/haende.js)"""
    M = [(U, t), (halb(U @ R.T) @ R, t), (R, t)]
    for F, w in zip(FINGER, winkel):
        A, b = R, t
        for o, D in zip(F.gelenke, drehungen(F, w)):
            H = halb(D)
            M.append((A @ H, b + A @ o - A @ H @ o))
            b = b + A @ o - A @ D @ o
            A = A @ D
            M.append((A, b))
    A, b = np.array([m[0] for m in M]), np.array([m[1] for m in M])
    return (W[..., None] * (np.einsum('nkij,nj->nki', A[K], P) + b[K])).sum(1)


def handnetz():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELLE, 'haende.glb'))
    me = bpy.data.objects['HandFein'].data
    P = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', P)
    me.calc_loop_triangles()
    P = P.reshape(-1, 3)
    return P, np.array([t.vertices[:] for t in me.loop_triangles]), *gewichte(P)


# ---------- Ablauf ----------
def main():
    nur = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    netz = handnetz()
    alt = {}
    if nur and os.path.exists(ZIEL):
        alt = json.loads(re.search(r'GRIFFE = (\{.*?\n\});', open(ZIEL, encoding='utf-8').read(), re.S).group(1))
    drei = lambda v, n=4: [round(float(q), n) + 0.0 for q in (v[0], v[2], -v[1])]
    vier = lambda R: (lambda q: [round(float(a), 3) + 0.0 for a in (q[1], q[3], -q[2], q[0])])(quat(R))
    out = {}
    for name, haende in GRIFFE.items():
        if nur and name not in nur:
            out[name] = alt.get(name)
            continue
        w = Waffe(name)
        out[name], rechte = {}, None
        for s in 'RL':
            if s not in haende:
                continue
            g = dict(haende[s])
            links = s == 'L'
            print(f'{name} {s}')
            if g.get('abzug') is True:
                A = w.abzug
                g['abzug'] = (A[:, 0].mean() + 0.001, np.sort(A[:, 1])[-max(3, len(A) // 3):].mean() + 0.0005, (A[:, 2].min() + A[:, 2].max()) / 2 - 0.002) if A is not None else (0.001, 0.0625, -0.018)
            if g.get('abzug') == 'seite':
                g['abzug'] = (0.007, w.abzug[:, 1].mean() - 0.004, w.abzug[:, 2].mean())
            if links:
                for k in ('ell', 'finger', 'flach', 'ort', 'daumen'):
                    if g.get(k):
                        g[k] = tuple(V(*g[k]) * V(-1, 1, 1))
            w.baum(links, (rechte[0] @ SPIEGEL, rechte[1][:, ::-1]) if links and g.get('ueber') else None)
            R, t = handflaeche(w, g)
            winkel = [finger_anlegen(w, R, t, F, g, name) for F in FINGER]
            U, bieg, g['ell'] = unterarm(R, t, g['ell'], g.get('bieg', BIEGUNG))
            print(f'   Handgelenk {bieg:.0f} Grad gebeugt')
            if s == 'R':
                rechte = (verformen(netz[0], netz[2], netz[3], R, t, U, winkel), netz[1])
            out[name][s] = dict(t=drei(t), q=vier(R), e=drei(V(*g['ell']), 3), f=[vier(D) for F, x in zip(FINGER, winkel) for D in drehungen(F, x)])
    zeilen = ',\n'.join(f'  {json.dumps(n)}: {json.dumps(g, separators=(",", ":"))}' for n, g in out.items())
    with open(ZIEL, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// Haltung der Hände je Waffe, ausgerechnet von blender/griffe.py (nicht von Hand ändern). Achsen wie im Spiel, Meter.\n'
                '// GERIPPE: Ansatz der drei Glieder je Finger in der Ruhelage (Daumen, Zeige-, Mittel-, Ring-, kleiner Finger).\n'
                '// t, q: Handgelenk und Drehung der Hand, e: Ellbogen, f: Drehung der 15 Glieder. Linke Hände sind gespiegelt gerechnet.\n'
                f'export const GERIPPE = {json.dumps([drei(o, 5) for F in FINGER for o in F.gelenke], separators=(",", ":"))};\n\n'
                f'export const GRIFFE = {{\n{zeilen}\n}};\n')
    print('geschrieben:', os.path.basename(ZIEL), os.path.getsize(ZIEL), 'Bytes')


if __name__ == '__main__':
    main()
