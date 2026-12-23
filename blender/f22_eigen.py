"""F-22 Raptor für den Luftschlag und als Begleitschutz im Battle Royale (seit 23.12.2026, Finns Wunsch: „so
realistisch wie möglich“). Eigenes Modell nach den Maßen der öffentlichen Dreiseitenansicht der U.S. Air Force:
18,92 m lang, 13,56 m Spannweite. Vorne = +Y, oben = +Z.

d = Abstand von der Nasenspitze (Meter), y = MITTE - d. Die Haut (f22_eigen_haut.png) malt f22_eigen_textur.py; jede Fläche
bekommt ihren Ausschnitt je nach Richtung von oben, von unten oder von der Seite.
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector
from lib import (_bsdf, _finish, _new_material, mat, pbr_mat, box, empty, loft, parent_all, triangle_count)

HERE = os.path.dirname(os.path.abspath(__file__))
MITTE = 10.0
N, PX, OX = 2048, 100, 60
OBEN, UNTEN, SEITE, FLOSSE = 20, 740, 1460, 1690
Z_TOP, FIN_D0, FIN_W = 1.1, 12.8, 460


def skin_mat():
    m = _new_material('F22Skin')
    nt, b = m.node_tree, _bsdf(m)
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(os.path.join(HERE, 'f22_eigen_haut.png'))
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    a = nt.nodes.new('ShaderNodeTexImage')
    a.image = bpy.data.images.load(os.path.join(HERE, 'f22_eigen_arm.png'))
    a.image.colorspace_settings.name = 'Non-Color'
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(a.outputs['Color'], sep.inputs[0])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    return m


def interp(table, d):
    """glatt zwischen den Stützstellen (kubisch, ohne Überschwingen)"""
    if d <= table[0][0]:
        return table[0][1:]
    if d >= table[-1][0]:
        return table[-1][1:]
    i = next(k for k in range(len(table) - 1) if table[k + 1][0] >= d)
    a, b = table[i], table[i + 1]
    p, q = table[max(0, i - 1)], table[min(len(table) - 1, i + 2)]
    h = b[0] - a[0]
    t = (d - a[0]) / h
    out = []
    for k in range(1, len(a)):
        s0 = (b[k] - a[k]) / h
        sl = (a[k] - p[k]) / (a[0] - p[0]) if i > 0 else s0
        sr = (q[k] - b[k]) / (q[0] - b[0]) if i + 2 < len(table) else s0
        m0 = 0 if sl * s0 <= 0 else 2 * sl * s0 / (sl + s0)
        m1 = 0 if sr * s0 <= 0 else 2 * sr * s0 / (sr + s0)
        if i == 0:
            m0 = s0
        if i + 2 == len(table):
            m1 = s0
        out.append((2 * t ** 3 - 3 * t ** 2 + 1) * a[k] + (t ** 3 - 2 * t ** 2 + t) * h * m0
                   + (-2 * t ** 3 + 3 * t ** 2) * b[k] + (t ** 3 - t ** 2) * h * m1)
    return tuple(out)


# Querschnitte (rechte Hälfte): d, Kante außen (x, z), oben Mitte z, Wölbung, Ecke unten (x, z), Schärfe der Ecke,
# Rinne in der Mitte oben. Vorderrumpf bis zu den Einläufen, dahinter der breite Hauptrumpf.
VORN = [
    (0.0, 0.012, 0.0, 0.012, 2.0, 0.008, -0.012, 1.0, 0),
    (0.3, 0.15, 0.015, 0.135, 2.0, 0.12, -0.12, 1.0, 0),
    (1.0, 0.36, 0.05, 0.32, 2.0, 0.27, -0.29, 1.0, 0),
    (2.0, 0.6, 0.1, 0.56, 2.0, 0.42, -0.46, 0.95, 0),
    (3.0, 0.78, 0.17, 0.75, 1.9, 0.52, -0.58, 0.85, 0),
    (4.0, 0.89, 0.24, 0.88, 1.8, 0.56, -0.65, 0.7, 0),
    (4.8, 0.95, 0.3, 0.93, 1.8, 0.56, -0.69, 0.6, 0),
    (6.0, 1.0, 0.35, 0.96, 1.8, 0.56, -0.72, 0.5, 0),
    (7.7, 1.0, 0.36, 0.96, 1.8, 0.56, -0.73, 0.5, 0),
]
HAUPT = [
    (4.7, 1.84, 0.37, 0.93, 1.9, 1.2, -0.72, 0.18, 0),
    (5.6, 1.93, 0.38, 0.96, 1.9, 1.24, -0.74, 0.18, 0),
    (7.0, 2.08, 0.37, 0.98, 1.9, 1.29, -0.76, 0.2, 0),
    (8.7, 2.26, 0.35, 0.96, 2.0, 1.33, -0.77, 0.25, 0),
    (10.5, 2.26, 0.33, 0.95, 2.1, 1.36, -0.77, 0.3, 0.0),
    (12.3, 2.2, 0.32, 0.93, 2.3, 1.36, -0.72, 0.35, 0.06),
    (14.0, 2.0, 0.32, 0.86, 2.5, 1.32, -0.52, 0.45, 0.16),
    (15.4, 1.72, 0.33, 0.77, 2.7, 1.26, -0.26, 0.55, 0.24),
    (16.0, 1.5, 0.34, 0.7, 3.0, 1.2, -0.12, 0.6, 0.26),
]
OBEN_N, ECK_N = 11, 5


def half(table, d):
    xc, zc, zt, nu, xb, zb, sh, dip = interp(table, d)
    pts = []
    for i in range(OBEN_N):
        # Winkel gleichmäßig: Punkte dichter an der Kante
        a = math.pi / 2 * i / OBEN_N
        x = xc * math.sin(a)
        z = zc + (zt - zc) * max(0.0, 1 - (x / xc) ** nu) ** (1 / nu)
        z -= dip * math.exp(-(x / 0.32) ** 2)
        pts.append((x, z))
    pts.append((xc, zc))
    c = Vector((xb, zb))
    a = c + (Vector((xc, zc)) - c) * sh
    b = c + (Vector((0, zb)) - c) * sh
    for i in range(ECK_N + 1):
        t = i / ECK_N
        p = a * (1 - t) ** 2 + c * 2 * t * (1 - t) + b * t * t
        pts.append((p.x, p.y))
    pts.append((0, zb))
    return pts


def uv_planar(bm, fin=None):
    """Ausschnitt der Haut je Fläche: fin = Nummer des Flossenbilds und Funktion (Punkt -> d, Höhe)"""
    bm.normal_update()
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        for l in f.loops:
            p = l.vert.co
            d = MITTE - p.y
            if fin:
                k, fn = fin(f)
                d, h = fn(p)
                u, v = 20 + k * (FIN_W + 20) + (d - FIN_D0) * PX, FLOSSE + (3.3 - h) * PX
            elif abs(n.x) > 0.72 and abs(p.x) > 0.02:
                u, v = OX + d * PX, SEITE + (Z_TOP - p.z) * PX
            else:
                u, v = OX + d * PX, (OBEN if n.z > 0 else UNTEN) + abs(p.x) * PX
            l[uv].uv = (u / N, 1 - v / N)


def finish(name, bm, material, fin=None, sharp=32, uv=True):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if uv:
        uv_planar(bm, fin)
    lim = math.radians(sharp)
    for e in bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < lim
    return _finish(name, bm, material, None, (0, 0, 0), 0, 0, 0, True)


def skin_loft(name, table, ds, material, cut=None):
    """Rumpf aus Querschnitten, beide Hälften"""
    bm = bmesh.new()
    rows = []
    for d in ds:
        h = half(table, d)
        ring = [(x, z) for x, z in h] + [(-x, z) for x, z in reversed(h[1:-1])]
        rows.append([bm.verts.new((x, MITTE - d, z)) for x, z in ring])
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], b[i], b[j], a[j]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1][::-1])
    return finish(name, bm, material)


FOIL = ((0.0, 0.0), (0.05, 0.42), (0.16, 0.78), (0.4, 1.0), (0.72, 0.62), (1.0, 0.03))


def plate(name, sections, material, normal=(0, 0, 1), fin=None):
    """Tragfläche: sections = (Vorderkante, Hinterkante, Dicke) als Punkte (x, d, z), dünnes Profil mit scharfen Kanten"""
    bm = bmesh.new()
    up = Vector(normal)
    rings = []
    for le, te, t in sections:
        le, te = (Vector((p[0], MITTE - p[1], p[2])) for p in (le, te))
        top, bot = [], []
        for f, k in FOIL:
            p = le.lerp(te, f)
            top.append(bm.verts.new(p + up * (k * t / 2)))
            bot.append(bm.verts.new(p - up * (k * t / 2)))
        rings.append(top + bot[::-1])
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    return finish(name, bm, material, fin)


def poly(name, pts, faces, material, sharp=20, uv=False):
    bm = bmesh.new()
    vs = [bm.verts.new((x, MITTE - d, z)) for x, d, z in pts]
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    return finish(name, bm, material, sharp=sharp, uv=uv)


def lip_d(x, z):
    """schräge Vorderkante der Einläufe: außen und unten weiter hinten"""
    return 4.9 + 0.75 * (x - 1.0) + 1.2 * (0.4 - z)


def intake(s, skin, dark, light):
    """Lufteinlauf: Außenhaut des Hauptrumpfs bis zur schrägen Lippe vorgezogen, innen Kanal ins Dunkle"""
    tag = 'R' if s > 0 else 'L'

    def ring(d):
        h = half(HAUPT, d)
        pts = []
        # von der Innenkante oben über die Außenkante bis zur Innenkante unten
        for x, z in h:
            if z > 0 and x < 1.04:
                continue
            if z < -0.5 and x < 0.62:
                continue
            pts.append((x, z))
        top = next(z for x, z in reversed([p for p in h if p[0] <= 1.04 and p[1] > 0]))
        return [(1.03, top)] + pts + [(0.6, h[-1][1])]
    base = ring(5.6)
    n = len(base)
    bm = bmesh.new()
    rows = []
    for k in range(6):
        t = k / 5
        row = []
        for i, (x, z) in enumerate(base):
            d = lip_d(x, z) * (1 - t) + 7.7 * t
            q = ring(d)
            x1, z1 = q[i] if len(q) == n else (x, z)
            row.append(bm.verts.new((x1 * s, MITTE - d, z1)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], b[i], b[j], a[j]))
    # Lippe: schmaler Rand nach innen, dann der Kanal
    c = Vector((sum(p[0] for p in base) / n, sum(p[1] for p in base) / n))

    def inner(k, dd):
        out = []
        for x, z in base:
            p = Vector((x, z))
            p = p + (c - p) * k
            out.append(bm.verts.new((p.x * s, MITTE - (lip_d(x, z) + dd), p.y)))
        return out
    a = inner(0.06, 0.05)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((rows[0][j], a[j], a[i], rows[0][i]))
    finish('Intake' + tag, bm, skin)
    bm = bmesh.new()
    rows = [inner(0.06, 0.05), inner(0.07, 0.75)]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((rows[0][i], rows[0][j], rows[1][j], rows[1][i]))
    o = finish('Duct' + tag, bm, light, uv=False)
    bm = bmesh.new()
    rows = [inner(0.07, 0.75), inner(0.12, 1.9)]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((rows[0][i], rows[0][j], rows[1][j], rows[1][i]))
    bm.faces.new(rows[1])
    finish('DuctDark' + tag, bm, dark, uv=False)


def build_f22():
    skin = skin_mat()
    glass = pbr_mat('F22Glass', (0.3, 0.19, 0.055), metal=0.92, rough=0.07)
    dark = mat('F22Dark', (0.012, 0.012, 0.013), 0.2, 0.75)
    duct = mat('F22Duct', (0.2, 0.2, 0.2), 0.1, 0.6)
    burnt = mat('F22Burnt', (0.2, 0.18, 0.16), 0.75, 0.42)
    hot = mat('F22Hot', (0.1, 0.085, 0.075), 0.8, 0.5)
    mark = mat('F22Mark', (0.36, 0.365, 0.37), 0.1, 0.55)
    root = empty('F22')

    skin_loft('Front', VORN, [0, 0.12, 0.3, 0.6, 1.0, 1.4, 1.75, 2.1, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.6, 6.4, 7.7], skin)
    skin_loft('Main', HAUPT, [7.4, 8.0, 8.7, 9.6, 10.5, 11.4, 12.3, 13.1, 13.9, 14.6, 15.2, 15.7, 16.0], skin)
    for s in (1, -1):
        intake(s, skin, dark, duct)

    # Buckel hinter der Kanzel: läuft bis zum Rücken aus
    bm = bmesh.new()
    rows = []
    for d, w, top in ((5.3, 0.46, 1.36), (5.8, 0.52, 1.34), (6.4, 0.56, 1.26), (7.2, 0.6, 1.14), (8.2, 0.62, 1.03), (9.6, 0.6, 0.96), (11.0, 0.5, 0.9)):
        base = 0.62
        rows.append([bm.verts.new((w * 1.25 * math.sin(a) * (1.0 if abs(a) < 1.2 else 1.02), MITTE - d, base + (top - base) * max(0, math.cos(a)) ** 0.8))
                     for a in [math.pi / 2 * (i / 8 - 1) for i in range(17)]])
    for a, b in zip(rows, rows[1:]):
        for i in range(16):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    finish('Spine', bm, skin)

    # Kanzel aus einem Stück, goldbedampft
    can = [((0, MITTE - d, 0.7), w, h) for d, w, h in (
        (2.5, 0.05, 0.03), (2.7, 0.2, 0.15), (3.0, 0.33, 0.33), (3.4, 0.43, 0.54), (3.9, 0.49, 0.72), (4.4, 0.51, 0.79),
        (4.9, 0.51, 0.785), (5.4, 0.49, 0.72), (5.85, 0.45, 0.62), (6.2, 0.36, 0.5))]
    loft('Canopy', can, glass, segs=28)
    # Rahmen: schmales Band am Fuß und hinten
    fr = [((0, MITTE - d, 0.68), w, h) for d, w, h in ((5.5, 0.52, 0.735), (5.75, 0.5, 0.68))]
    loft('CanopyFrame', fr, dark, segs=28, caps=False)

    # Flügel, Höhenleitwerk, Seitenleitwerke
    wz = lambda x: 0.33 - (x - 2.3) * 0.055
    le = lambda x: 8.7 + (x - 2.3) * 0.877
    te = lambda x: 15.52 - (x - 3.05) * 0.335
    for s, tag in ((1, 'R'), (-1, 'L')):
        P = lambda x, d, z: (x * s, d, z)
        plate('Wing' + tag, [
            (P(1.8, le(1.8), wz(1.8)), P(1.8, 14.45, wz(1.8)), 0.34),
            (P(3.05, le(3.05), wz(3.05)), P(3.05, te(3.05), wz(3.05)), 0.28),
            (P(4.6, le(4.6), wz(4.6)), P(4.6, te(4.6), wz(4.6)), 0.19),
            (P(6.03, le(6.03), wz(6.03)), P(6.03, te(6.03), wz(6.03)), 0.12),
            (P(6.78, le(6.78) + 0.02, wz(6.78)), P(6.78, 13.77, wz(6.78)), 0.06)], skin)
        sz = lambda x: 0.3 - (x - 1.7) * 0.03
        plate('Stab' + tag, [
            (P(1.62, 14.7, sz(1.6)), P(1.62, 17.62, sz(1.6)), 0.18),
            (P(2.9, 15.78, sz(2.9)), P(2.9, 18.92, sz(2.9)), 0.13),
            (P(4.5, 17.2, sz(4.5)), P(4.5, 18.45, sz(4.5)), 0.05)], skin)
        # Seitenleitwerk, 28 Grad nach außen geneigt; h = Höhe entlang der Flosse
        a = math.radians(28)
        F = lambda h, d: ((1.5 + math.sin(a) * h) * s, d, 0.42 + math.cos(a) * h)
        nrm = Vector((math.cos(a) * s, 0, -math.sin(a)))
        out = 0 if s > 0 else 1
        plate('Fin' + tag, [
            (F(0, 13.0), F(0, 17.1), 0.24), (F(1.6, 13.7), F(1.6, 16.45), 0.16), (F(3.2, 14.4), F(3.2, 15.8), 0.06)],
            skin, normal=tuple(nrm),
            fin=lambda f, n=nrm, o=out: (o if f.normal.dot(n) > 0 else 2,
                                         lambda p: (MITTE - p.y, (p.z - 0.42) / math.cos(a))))
        # Ausleger zwischen Düse und Höhenleitwerk
        bm = bmesh.new()
        rows = []
        for d, w, h in ((13.2, 0.5, 0.36), (15.2, 0.42, 0.3), (16.6, 0.36, 0.2), (17.35, 0.27, 0.05)):
            x = 1.56
            rows.append([bm.verts.new(((x + dx * w) * s, MITTE - d, 0.29 + dz * h)) for dx, dz in
                         ((-1, 0.4), (-0.7, 1), (0.7, 1), (1, 0.4), (1, -0.4), (0.7, -1), (-0.7, -1), (-1, -0.4))])
        for r, q in zip(rows, rows[1:]):
            for i in range(8):
                bm.faces.new((r[i], r[(i + 1) % 8], q[(i + 1) % 8], q[i]))
        bm.faces.new(rows[-1])
        finish('Boom' + tag, bm, skin)

        # Düse: rechteckig, zwei keilförmige Klappen (nur sie schwenken, hoch und runter), Seitenwände
        x0, x1, xm = 0.14, 1.12, 0.63
        for name, z0, z1, th in (('Up', 0.66, 0.5, 0.09), ('Down', -0.12, 0.08, -0.09)):
            top = [(x0, 15.7, z0), (x1, 15.7, z0), (x1, 16.75, z1 + (z0 - z1) * 0.12), (xm, 17.2, z1), (x0, 16.75, z1 + (z0 - z1) * 0.12)]
            low = [(x, d, z - th * (1 if d < 16 else 0.35)) for x, d, z in top]
            poly('Flap' + name + tag, [(x * s, d, z) for x, d, z in top + low],
                 [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5), (0, 5, 6, 1), (1, 6, 7, 2), (2, 7, 8, 3), (3, 8, 9, 4), (4, 9, 5, 0)], burnt)
            # Innenseite dunkler
            ins = [(x + (0.03 if x < xm else -0.03 if x > xm else 0), d - 0.02, z - th * (1.05 if d < 16 else 0.45)) for x, d, z in top]
            poly('FlapIn' + name + tag, [(x * s, d, z) for x, d, z in ins], [(0, 1, 2, 3, 4)], hot)
            # Querrippen auf der Klappe
            for d in (15.95, 16.25, 16.55):
                z = z0 + (z1 - z0) * (d - 15.7) / 1.5
                box(f'Rib{name}{tag}{d}', (0.94, 0.03, 0.02), (xm * s, MITTE - d, z + (0.012 if th > 0 else -0.012)), hot, bevel=0)
        for x, w in ((x0 - 0.02, 0.05), (x1 + 0.02, 0.05)):
            pts = [(x - w / 2, 15.6, 0.66), (x - w / 2, 16.6, 0.5), (x - w / 2, 16.6, 0.08), (x - w / 2, 15.6, -0.12)]
            pts += [(px + w, d, z) for px, d, z in pts]
            poly('Wall' + tag + f'{x:.2f}', [(px * s, d, z) for px, d, z in pts],
                 [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3)], burnt)
        poly('Core' + tag, [(x0 * s, 15.98, -0.08), (x1 * s, 15.98, -0.08), (x1 * s, 15.98, 0.62), (x0 * s, 15.98, 0.62)], [(0, 1, 2, 3)], dark)
        empty('Glow' + tag, (xm * s, MITTE - 16.7, 0.29))
        empty('Tip' + tag, (6.78 * s, MITTE - 13.7, wz(6.78)))
    # Sporn zwischen den Düsen
    poly('Sting', [(-0.1, 15.6, 0.5), (0.1, 15.6, 0.5), (0.05, 17.7, 0.34), (-0.05, 17.7, 0.34),
                   (-0.1, 15.6, 0.05), (0.1, 15.6, 0.05), (0.05, 17.7, 0.24), (-0.05, 17.7, 0.24)],
         [(0, 1, 2, 3), (7, 6, 5, 4), (0, 3, 7, 4), (1, 5, 6, 2), (2, 6, 7, 3)], skin, uv=True)

    # Hoheitszeichen, tarngrau wie im Original: oben links, unten rechts
    def star(name, x, d, z, r, up, tilt):
        bm = bmesh.new()

        def v(px, py):
            return bm.verts.new((x + px, MITTE - d + py, z + up * 0.012 - px * tilt))
        pts = []
        for i in range(10):
            a = math.pi / 2 + i * math.pi / 5
            q = r * (1 if i % 2 == 0 else 0.382)
            pts.append((q * math.cos(a), q * math.sin(a)))
        c = v(0, 0)
        ring = [v(*p) for p in pts]
        for i in range(10):
            bm.faces.new((c, ring[i], ring[(i + 1) % 10]))
        # Ring und Balken
        a0 = [v(r * 1.06 * math.cos(t), r * 1.06 * math.sin(t)) for t in [i * math.tau / 24 for i in range(24)]]
        a1 = [v(r * 1.2 * math.cos(t), r * 1.2 * math.sin(t)) for t in [i * math.tau / 24 for i in range(24)]]
        for i in range(24):
            j = (i + 1) % 24
            bm.faces.new((a0[i], a1[i], a1[j], a0[j]))
        for sx in (1, -1):
            for y0, y1 in ((-0.3, -0.12), (0.12, 0.3)):
                q = [v(sx * r * a, r * b) for a, b in ((1.2, y0), (2.2, y0), (2.2, y1), (1.2, y1))]
                bm.faces.new(q)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            f.normal_update()
            if f.normal.z * up < 0:
                f.normal_flip()
        _finish(name, bm, mark, None, (0, 0, 0), 0, 0, 0, False)
    star('StarTop', -5.0, 12.95, wz(5.0) + 0.085, 0.3, 1, -0.055)
    star('StarLow', 5.0, 12.95, wz(5.0) - 0.085, 0.3, -1, 0.055)

    # Bordkanone rechts über der Flügelwurzel (M61A2): längliche Klappe, dahinter der Lauf
    poly('GunPort', [(1.42, 7.35, 0.79), (1.56, 7.35, 0.745), (1.58, 8.3, 0.75), (1.44, 8.3, 0.79)], [(0, 1, 2, 3)], dark)
    empty('Muzzle', (1.5, MITTE - 7.2, 0.82))
    parent_all(root)
    print('F22 Dreiecke', sum(triangle_count(o) for o in bpy.context.scene.objects if o.type == 'MESH'))
    return root
