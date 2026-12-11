"""Fluggeräte für die Abschussserien: Jet (Luftschlag, an eine F-16 angelehnt), Bomber (Nurflügler, den man
selbst fliegt), Atombombe mit Fallschirm und Spähdrohne. Vorne = +Y, oben = +Z, Einheit Meter.

Alle Teile ohne Textur: Im Spiel werden sie zu einem einzigen Zeichenaufruf zusammengefasst (Farbe je
Ecke, siehe flattenParts in src/engine/merge.js), nur bewegliche Teile bleiben für sich.
"""
import math
import bmesh
from mathutils import Vector
from lib import (_finish, mat, pbr_mat, box, cyl, cyl_between, sphere, torus, empty, loft, parent_all, profile,
                 join_meshes, triangle_count)

# Flügelprofil: (Anteil der Tiefe von der Vorderkante, Anteil der Dicke oben/unten)
FOIL = ((0.0, 0.0), (0.06, 0.3), (0.22, 0.48), (0.5, 0.46), (0.78, 0.22), (1.0, 0.02))


def wing(name, sections, material, parent=None, flat=False, up=0.5):
    """Tragfläche aus Profilen: sections = Liste (Mitte der Vorderkante (x, y, z), Hinterkante (x, y, z), Dicke).
    Das Profil steht senkrecht zur Spannweite in Z (flat=True: in X, für Seitenleitwerke). up: Anteil der
    Dicke über der Sehne."""
    bm = bmesh.new()
    rings = []
    axis = Vector((1, 0, 0)) if flat else Vector((0, 0, 1))
    for le, te, t in sections:
        le, te = Vector(le), Vector(te)
        top, bot = [], []
        for f, k in FOIL:
            p = le.lerp(te, f)
            top.append(bm.verts.new(p + axis * (k * t * up * 2)))
            if 0 < f:
                bot.append(bm.verts.new(p - axis * (k * t * (1 - up) * 2)))
        rings.append(top + bot[::-1])
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    center = sum((Vector(s[0]) + Vector(s[1]) for s in sections), Vector()) / (2 * len(sections))
    return _finish(name, bm, material, parent, center, 0, 0, 0, True)


def both(fn, name, *args, **kw):
    """Teil für beide Seiten (rechts und gespiegelt links): fn(name, Vorzeichen, ...)."""
    for s, tag in ((1, 'R'), (-1, 'L')):
        fn(name + tag, s, *args, **kw)


# ---------- Jet für den Luftschlag: einstrahlig, Lufteinlauf unter dem Bauch, Kuppel-Kanzel ----------
def build_jet():
    grey = mat('JetGrey', (0.16, 0.175, 0.19), 0.35, 0.5)
    light = mat('JetLight', (0.29, 0.31, 0.325), 0.3, 0.55)
    radome = mat('JetRadome', (0.1, 0.11, 0.12), 0.1, 0.6)
    dark = mat('JetDark', (0.02, 0.021, 0.023), 0.4, 0.6)
    metal = mat('JetMetal', (0.11, 0.1, 0.095), 0.9, 0.4)
    glass = mat('JetGlass', (0.1, 0.075, 0.03), 0.9, 0.08)
    white = mat('JetWhite', (0.55, 0.56, 0.56), 0.1, 0.5)
    mark = mat('JetMark', (0.42, 0.05, 0.035), 0.0, 0.6)
    root = empty('Jet')

    # Rumpf: von der Düse bis zur Nase, vorne leicht nach unten gezogen
    loft('Fuselage', [
        ((0, -6.7, 0.18), 0.66, 0.66), ((0, -5.6, 0.18), 0.8, 0.76), ((0, -4.0, 0.14), 0.98, 0.82, 2.4),
        ((0, -2.0, 0.1), 1.12, 0.84, 2.6), ((0, 0.0, 0.1), 1.12, 0.82, 2.6), ((0, 1.5, 0.18), 0.98, 0.76, 2.3),
        ((0, 3.0, 0.26), 0.8, 0.68), ((0, 4.3, 0.22), 0.66, 0.58), ((0, 5.1, 0.16), 0.54, 0.49),
    ], grey, segs=20)
    loft('Radome', [
        ((0, 5.1, 0.16), 0.535, 0.485), ((0, 6.0, 0.09), 0.4, 0.37), ((0, 6.8, 0.03), 0.24, 0.23),
        ((0, 7.4, -0.01), 0.1, 0.1), ((0, 7.65, -0.02), 0.03, 0.03),
    ], radome, segs=20)
    cyl_between('Pitot', (0, 7.6, -0.02), (0, 8.35, -0.04), 0.025, 0.012, white, segs=8, bevel=0)
    # Bauch heller, wie bei echten Jets (nur die untere Hälfte, knapp vor dem Rumpf)
    loft('Belly', [
        ((0, -5.4, -0.2), 0.62, 0.46), ((0, -3.6, -0.34), 0.84, 0.5, 2.4), ((0, -1.6, -0.46), 0.94, 0.52, 2.5),
        ((0, 0.2, -0.56), 0.84, 0.5, 2.4), ((0, 1.5, -0.6), 0.74, 0.46, 2.3), ((0, 2.55, -0.62), 0.68, 0.42, 2.3),
    ], light, segs=18)
    # Lufteinlauf unter dem Bauch: Lippe und dunkle Öffnung
    loft('IntakeLip', [((0, 2.5, -0.62), 0.7, 0.44, 2.3), ((0, 2.78, -0.64), 0.66, 0.41, 2.3)], light, segs=18, caps=False)
    loft('IntakeDark', [((0, 2.5, -0.62), 0.62, 0.36, 2.3), ((0, 2.7, -0.635), 0.6, 0.35, 2.3)], dark, segs=18)
    # Rückenwulst hinter der Kanzel
    loft('Spine', [
        ((0, 1.6, 0.86), 0.4, 0.28), ((0, 0.6, 0.92), 0.42, 0.28), ((0, -1.5, 0.84), 0.38, 0.28), ((0, -4.2, 0.7), 0.3, 0.26),
        ((0, -6.1, 0.62), 0.16, 0.16),
    ], grey, segs=14)
    # Kuppel-Kanzel ohne Rahmen, davor und dahinter Rumpf
    loft('Canopy', [
        ((0, 4.75, 0.58), 0, 0), ((0, 4.35, 0.68), 0.28, 0.2), ((0, 3.7, 0.82), 0.43, 0.36), ((0, 2.9, 0.92), 0.49, 0.45),
        ((0, 2.1, 0.92), 0.46, 0.42), ((0, 1.5, 0.88), 0.36, 0.32), ((0, 1.1, 0.84), 0.2, 0.2),
    ], glass, segs=18)

    def strake(name, s):
        # Vorflügelwurzel: schmal neben der Kanzel, läuft in den Flügel
        wing(name, [((0.72 * s, 3.6, 0.24), (0.72 * s, -1.2, 0.2), 0.16), ((1.12 * s, 2.0, 0.22), (1.12 * s, -1.4, 0.18), 0.14),
                    ((1.6 * s, 0.85, 0.2), (1.6 * s, -1.6, 0.18), 0.08)], grey)
    both(strake, 'Strake')

    def main_wing(name, s):
        wing(name, [((0.95 * s, 1.35, 0.16), (0.95 * s, -3.35, 0.16), 0.24), ((2.6 * s, -0.1, 0.14), (2.6 * s, -3.25, 0.14), 0.17),
                    ((4.75 * s, -2.0, 0.12), (4.75 * s, -3.1, 0.12), 0.08)], grey)
        # Klappen etwas abgesetzt
        box(name + 'Flap', (1.7, 0.5, 0.05), (2.1 * s, -3.15, 0.14), light, bevel=0)
        # Lenkwaffe an der Flügelspitze
        cyl(name + 'Rail', 0.06, 2.4, (4.82 * s, -2.1, 0.12), light, bevel=0, segs=10)
        cyl(name + 'Missile', 0.075, 2.9, (4.93 * s, -1.9, 0.12), white, bevel=0, segs=10)
        cyl(name + 'Seeker', 0.075, 0.32, (4.93 * s, -0.3, 0.12), dark, r2=0.02, bevel=0, segs=10)
        for a in (0, math.pi / 2):
            box(name + f'MFin{a:.0f}', (0.46, 0.24, 0.02), (4.93 * s, -3.2, 0.12), white, bevel=0, rot=(0, a + math.pi / 4, 0))
            box(name + f'MCan{a:.0f}', (0.36, 0.14, 0.02), (4.93 * s, -0.75, 0.12), white, bevel=0, rot=(0, a + math.pi / 4, 0))
        # Zusatztank unter dem Flügel
        loft(name + 'Tank', [((2.05 * s, 1.5, -0.55), 0, 0), ((2.05 * s, 0.9, -0.55), 0.2, 0.2), ((2.05 * s, -0.3, -0.55), 0.27, 0.27),
                             ((2.05 * s, -2.0, -0.55), 0.25, 0.25), ((2.05 * s, -3.0, -0.53), 0.1, 0.1), ((2.05 * s, -3.3, -0.52), 0, 0)], light, segs=12)
        box(name + 'Pylon', (0.08, 1.5, 0.42), (2.05 * s, -0.7, -0.18), grey, bevel=0)
    both(main_wing, 'Wing')

    def stab(name, s):
        wing(name, [((0.85 * s, -4.55, 0.12), (0.85 * s, -6.75, 0.12), 0.15), ((2.75 * s, -6.0, -0.2), (2.75 * s, -7.0, -0.2), 0.06)], grey)
        # Bauchflosse, schräg nach außen
        wing(name + 'Ventral', [((0.62 * s, -4.3, -0.42), (0.62 * s, -5.7, -0.42), 0.08), ((1.0 * s, -4.85, -1.05), (1.0 * s, -5.6, -1.05), 0.05)], light, flat=True)
        # Luftbremse neben der Düse
        box(name + 'Brake', (0.34, 1.1, 0.34), (0.78 * s, -6.05, 0.16), grey, bevel=0.04, segs=1)
    both(stab, 'Stab')

    # Seitenleitwerk mit Wurzelverkleidung
    wing('Fin', [((0, -2.5, 0.95), (0, -6.4, 0.75), 0.26), ((0, -4.15, 2.1), (0, -6.75, 2.0), 0.16), ((0, -5.7, 3.35), (0, -6.95, 3.3), 0.08)], grey, flat=True)
    box('FinTip', (0.1, 1.3, 0.2), (0, -6.25, 3.34), light, bevel=0.02, segs=1)
    box('FinBand', (0.2, 1.3, 0.3), (0, -6.12, 2.62), mark, bevel=0, rot=(0.32, 0, 0))
    # Düse: Ring aus Lamellen, innen dunkel (das Glühen kommt im Spiel dazu)
    loft('Nozzle', [((0, -6.6, 0.18), 0.69, 0.69), ((0, -7.1, 0.18), 0.65, 0.65), ((0, -7.75, 0.18), 0.5, 0.5)], metal, segs=20, caps=False)
    loft('NozzleIn', [((0, -7.74, 0.18), 0.47, 0.47), ((0, -6.9, 0.18), 0.5, 0.5)], dark, segs=20)
    for i in range(10):
        a = i * math.pi / 5
        cyl_between(f'Petal{i}', (0.68 * math.cos(a), -6.75, 0.18 + 0.68 * math.sin(a)), (0.52 * math.cos(a), -7.72, 0.18 + 0.52 * math.sin(a)),
                    0.035, 0.02, dark, segs=6, bevel=0)
    # Kanone links an der Flügelwurzel: Verkleidung und Mündung
    loft('GunFairing', [((-0.86, 3.05, 0.4), 0.05, 0.05), ((-0.9, 2.5, 0.4), 0.12, 0.1), ((-0.96, 1.2, 0.36), 0.16, 0.12), ((-1.0, 0.2, 0.3), 0.08, 0.06)], light, segs=10)
    cyl('GunPort', 0.07, 0.25, (-0.87, 3.0, 0.4), dark, bevel=0, segs=10)
    empty('Muzzle', (-0.87, 3.4, 0.4))
    empty('Glow', (0, -7.5, 0.18))
    parent_all(root)
    return root


# ---------- Bomber: Nurflügler, den man mit der Atombombe selbst fliegt ----------
def build_bomber():
    skin = mat('BomberSkin', (0.118, 0.126, 0.136), 0.3, 0.46)
    panel = mat('BomberPanel', (0.15, 0.158, 0.168), 0.3, 0.46)
    dark = mat('BomberDark', (0.008, 0.009, 0.01), 0.3, 0.7)
    glass = mat('BomberGlass', (0.035, 0.05, 0.062), 0.9, 0.05)
    hot = mat('BomberHot', (0.2, 0.17, 0.14), 0.8, 0.45)
    # hitzefeste Rinne hinter den Triebwerken (heller als der Rest)
    trough = mat('BomberTrough', (0.36, 0.345, 0.32), 0.35, 0.55)
    root = empty('Bomber')

    # Vorderkante gerade nach hinten gepfeilt, Hinterkante als doppeltes W
    le = lambda x: 7.0 - 0.67 * x
    te_pts = ((0, -6.0), (3.0, -4.0), (6.0, -6.0), (8.2, -4.55), (16.0, -7.35), (17.0, -6.6))

    def te(x):
        for (x0, y0), (x1, y1) in zip(te_pts, te_pts[1:]):
            if x <= x1:
                return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
        return te_pts[-1][1]
    thick = ((0, 2.5), (1.5, 2.4), (3.0, 1.95), (4.5, 1.6), (6.0, 1.35), (7.1, 1.15), (8.2, 1.0), (12.0, 0.72), (16.0, 0.42), (17.0, 0.2))
    for s, tag in ((1, 'R'), (-1, 'L')):
        wing('Body' + tag, [((x * s, le(x), 0.0), (x * s, te(x), 0.0), t) for x, t in thick], skin, up=0.58)
    # Rumpfbuckel mit Kanzel: Querschnitte (y, Mitte z, halbe Breite, halbe Höhe)
    hump = ((6.5, 0.1, 0, 0), (5.6, 0.3, 0.8, 0.45), (4.4, 0.55, 1.45, 0.85), (2.6, 0.75, 1.75, 1.05),
            (0.2, 0.75, 1.7, 1.0), (-2.4, 0.5, 1.25, 0.75), (-4.8, 0.2, 0.55, 0.4), (-5.9, 0.0, 0, 0))

    def hump_at(y):
        for (y0, *a), (y1, *b) in zip(hump, hump[1:]):
            if y1 <= y <= y0:
                f = (y0 - y) / (y0 - y1)
                return [p + (q - p) * f for p, q in zip(a, b)]
        return [0.0, 0.0, 0.0]
    loft('Hump', [((0, y, zc), w, h) for y, zc, w, h in hump], panel, segs=24)
    # Kanzel: dunkles Scheibenband vorne um den Buckel (unten steckt es im Flügel), Streben teilen vier Scheiben ab
    rows = []
    for y in (5.2, 4.4, 4.0):
        zc, w, h = hump_at(y)
        rows.append(((0, y, zc), w + 0.03, h + 0.03))
    loft('Visor', rows, glass, segs=24)

    def on_hump(x, y, out=0.05):
        zc, w, h = hump_at(y)
        return (x, y, zc + (h + out) * math.sqrt(max(0.0, 1 - (x / (w + out)) ** 2)))
    for k, x in enumerate((-0.72, 0.0, 0.72)):
        cyl_between(f'Post{k}', on_hump(x * 0.85, 5.18), on_hump(x, 4.02), 0.05, 0.05, panel, segs=6, bevel=0)
    # Rahmen oben am Ende der Scheiben
    rows = []
    for y in (4.08, 3.9):
        zc, w, h = hump_at(y)
        rows.append(((0, y, zc), w + 0.05, h + 0.05))
    loft('VisorFrame', rows, panel, segs=24)

    def engine(name, s):
        x = 3.7 * s
        # Gondel: ragt deutlich aus dem Flügel, vorne Einlauf, hinten flach auslaufend
        loft(name + 'Pod', [
            ((x, 2.6, 0.85), 1.2, 0.42, 2.6), ((x, 1.8, 0.95), 1.32, 0.58, 2.5), ((x, 0.0, 0.95), 1.3, 0.6, 2.4),
            ((x, -1.6, 0.78), 1.15, 0.46, 2.4), ((x, -2.72, 0.6), 0.98, 0.3, 2.4),
        ], panel, segs=20)
        # Einlauf: Lippe in Hautfarbe, innen dunkel
        loft(name + 'Lip', [((x, 2.55, 0.85), 1.24, 0.46, 2.6), ((x, 2.9, 0.84), 1.15, 0.37, 2.6)], skin, segs=20, caps=False)
        loft(name + 'Intake', [((x, 2.86, 0.84), 1.12, 0.34, 2.6), ((x, 2.62, 0.85), 1.1, 0.33, 2.6)], dark, segs=20)
        # flacher Auslass hinten an der Gondel, mit heißem Rand; dahinter die helle Rinne auf dem Flügel
        box(name + 'Exhaust', (0.98, 0.05, 0.32), (x, -2.725, 0.62), hot, bevel=0)
        box(name + 'Slot', (0.86, 0.05, 0.22), (x, -2.745, 0.62), dark, bevel=0)
        box(name + 'Trough', (1.35, 1.17, 0.06), (x, -3.33, 0.305), trough, bevel=0, rot=(0.21, -0.1 * s, 0))
        # Ruder an der Hinterkante (hellere Streifen)
        box(name + 'Flap', (5.6, 0.7, 0.06), (11.2 * s, -5.25, 0.04), panel, bevel=0, rot=(0, 0, 0.344 * -s))
        # gespaltene Seitenruder an den Spitzen: oben und unten leicht aufgeklappt
        for k, tilt in (('Up', -0.22), ('Down', 0.22)):
            box(name + 'Split' + k, (2.5, 0.7, 0.04), (14.55 * s, -6.42, 0.07 if tilt < 0 else -0.07), panel, bevel=0,
                rot=(tilt, 0, 0.345 * -s))
        # Positionslicht
        sphere(name + 'Light', 0.14, (15.9 * s, -3.75, 0.06), pbr_mat('BomberLight' + name[-1], (0.9, 0.05, 0.03) if s < 0 else (0.04, 0.8, 0.15), rough=0.4, emission=2.0), segs=8)
    both(engine, 'Engine')
    # rotes Blinklicht oben auf dem Buckel und unter dem Bauch
    beacon = pbr_mat('BomberBeacon', (1.0, 0.08, 0.04), rough=0.4, emission=2.5)
    sphere('BeaconTop', 0.13, on_hump(0, -0.6, 0.02), beacon, segs=10)
    sphere('BeaconBottom', 0.12, (0, 2.5, -1.02), beacon, segs=10)
    # Schacht unter dem Bauch: dunkle Öffnung und zwei Klappen an Gelenken (gehen im Spiel auf)
    box('Bay', (1.7, 4.6, 0.1), (0, -0.2, -1.02), dark, bevel=0)
    for s, tag in ((1, 'R'), (-1, 'L')):
        hinge = empty('Door' + tag, (0.88 * s, -0.2, -1.06))
        box('DoorPanel' + tag, (0.87, 4.6, 0.06), (0.44 * s, -0.2, -1.08), skin, bevel=0, parent=hinge)
    empty('Drop', (0, -0.2, -1.6))
    empty('EngR', (3.7, -3.35, 0.62))
    empty('EngL', (-3.7, -3.35, 0.62))
    parent_all(root)
    return root


# ---------- Atombombe mit Fallschirm ----------
def build_atombombe():
    body = mat('NukeBody', (0.2, 0.22, 0.17), 0.3, 0.5)
    nose = mat('NukeNose', (0.42, 0.04, 0.03), 0.1, 0.5)
    band = mat('NukeBand', (0.75, 0.55, 0.04), 0.0, 0.5)
    dark = mat('NukeDark', (0.02, 0.02, 0.022), 0.2, 0.6)
    steel = mat('NukeSteel', (0.28, 0.29, 0.3), 0.8, 0.4)
    cloth = mat('NukeChute', (0.62, 0.6, 0.55), 0.0, 0.95)
    cloth2 = mat('NukeChute2', (0.62, 0.2, 0.06), 0.0, 0.95)
    root = empty('Atombombe')
    loft('Body', [
        ((0, 2.1, 0), 0.16, 0.16), ((0, 1.75, 0), 0.4, 0.4), ((0, 1.1, 0), 0.56, 0.56), ((0, 0.2, 0), 0.6, 0.6),
        ((0, -0.8, 0), 0.55, 0.55), ((0, -1.7, 0), 0.36, 0.36), ((0, -2.2, 0), 0.26, 0.26),
    ], body, segs=20)
    loft('Nose', [((0, 2.32, 0), 0, 0), ((0, 2.22, 0), 0.12, 0.12), ((0, 2.0, 0), 0.265, 0.265), ((0, 1.72, 0), 0.425, 0.425)], nose, segs=20)
    for y, r in ((0.62, 0.606), (-0.52, 0.592)):
        loft(f'Band{y}', [((0, y - 0.09, 0), r, r), ((0, y + 0.09, 0), r, r)], band, segs=20, caps=False)
    # Warnzeichen (drei Flügel) auf beiden Seiten
    for s in (1, -1):
        cyl(f'Sign{s}', 0.26, 0.03, (0.585 * s, 0.05, 0), band, axis='X', segs=20, bevel=0)
        for k in range(3):
            a = k * 2 * math.pi / 3 + math.pi / 2
            box(f'Blade{s}{k}', (0.02, 0.13, 0.11), (0.604 * s, 0.05 + 0.15 * math.cos(a), 0.15 * math.sin(a)), dark, bevel=0, rot=(a, 0, 0))
        cyl(f'Dot{s}', 0.05, 0.03, (0.6 * s, 0.05, 0), dark, axis='X', segs=12, bevel=0)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        dx, dz = math.cos(a), math.sin(a)
        wing(f'Fin{k}', [((dx * 0.28, -1.2, dz * 0.28), (dx * 0.28, -2.35, dz * 0.28), 0.05), ((dx * 0.82, -1.75, dz * 0.82), (dx * 0.82, -2.4, dz * 0.82), 0.04)], steel,
             flat=abs(dx) < 0.5)
    torus('Ring', 0.72, 0.045, (0, -2.2, 0), steel, axis='Y', seg=24, rseg=6)
    # Fallschirm: hängt hinter der Bombe (im Spiel zeigt die Nase nach unten), eigenes Gelenk zum Aufgehen
    chute = empty('Chute', (0, -2.3, 0))
    bm = bmesh.new()
    segs, rows, R = 16, 6, 4.2
    grid = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        col = []
        for k in range(rows + 1):
            phi = (0.1 + 0.9 * k / rows) * math.pi * 0.46
            rr = R * math.sin(phi) * (1 - 0.06 * (i % 2) * (k / rows))
            col.append(bm.verts.new((rr * math.cos(a), -8.4 - R * math.cos(phi) * 0.75, rr * math.sin(a))))
        grid.append(col)
    for i in range(segs):
        j = (i + 1) % segs
        for k in range(rows):
            f = bm.faces.new((grid[i][k], grid[i][k + 1], grid[j][k + 1], grid[j][k]))
            f.material_index = (i // 2) % 2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = _finish('Canopy', bm, cloth, chute, (0, -8.4, 0), 0, 0, 0, True)
    o.data.materials.append(cloth2)
    s = o.modifiers.new('Solidify', 'SOLIDIFY')
    s.thickness = 0.04
    for i in range(0, segs, 2):
        a = 2 * math.pi * i / segs
        edge = (R * 0.99 * math.cos(a), -8.85, R * 0.99 * math.sin(a))
        cyl_between(f'Line{i}', (0, -2.5, 0), edge, 0.018, 0.018, dark, segs=4, bevel=0, parent=chute)
    parent_all(root)
    return root


# ---------- Spähdrohne: kleiner Vierflügler mit Kamera ----------
def build_drohne():
    shell = mat('DroneShell', (0.1, 0.105, 0.11), 0.2, 0.5)
    trim = mat('DroneTrim', (0.32, 0.33, 0.34), 0.4, 0.45)
    dark = mat('DroneDark', (0.015, 0.015, 0.017), 0.2, 0.6)
    lens = mat('DroneLens', (0.02, 0.05, 0.09), 0.8, 0.05)
    led = pbr_mat('DroneLed', (1.0, 0.1, 0.06), rough=0.4, emission=3.0)
    blade = mat('DroneBlade', (0.04, 0.04, 0.045), 0.0, 0.6)
    root = empty('Drohne')
    loft('Hull', [
        ((0, 0.42, 0.0), 0, 0), ((0, 0.36, 0.0), 0.12, 0.06, 2.4), ((0, 0.18, 0.01), 0.2, 0.1, 2.6), ((0, -0.12, 0.02), 0.21, 0.11, 2.6),
        ((0, -0.34, 0.01), 0.13, 0.08, 2.4), ((0, -0.42, 0.0), 0.05, 0.03),
    ], shell, segs=18)
    loft('Top', [((0, 0.22, 0.09), 0.02, 0.01), ((0, 0.12, 0.11), 0.12, 0.04, 3), ((0, -0.18, 0.12), 0.12, 0.045, 3), ((0, -0.3, 0.1), 0.03, 0.02)], trim, segs=14)
    for sx in (1, -1):
        for sy in (1, -1):
            hub = (0.5 * sx, 0.44 * sy, 0.1)
            cyl_between(f'Arm{sx}{sy}', (0.14 * sx, 0.16 * sy, 0.03), (hub[0], hub[1], 0.05), 0.035, 0.026, shell, segs=8, bevel=0)
            cyl(f'Motor{sx}{sy}', 0.05, 0.12, (hub[0], hub[1], 0.06), trim, axis='Z', segs=12, bevel=0)
            torus(f'Guard{sx}{sy}', 0.31, 0.018, hub, dark, axis='Z', seg=20, rseg=5)
            sphere(f'Led{sx}{sy}', 0.028, (hub[0], hub[1], -0.012), led, segs=8)
            rotor = empty(f'Rotor{"R" if sx > 0 else "L"}{"F" if sy > 0 else "B"}', (hub[0], hub[1], 0.135))
            for k in range(2):
                box(f'Blade{sx}{sy}{k}', (0.54, 0.045, 0.008), (hub[0], hub[1], 0.135 + k * 0.001), blade, bevel=0, rot=(0, 0, k * math.pi / 2), parent=rotor)
    # Kamerakugel unter dem Bug, Kufen, Antennen
    sphere('Gimbal', 0.1, (0, 0.2, -0.13), dark, segs=14)
    cyl('Eye', 0.055, 0.06, (0, 0.28, -0.15), lens, axis='Y', segs=14, bevel=0)
    for sx in (1, -1):
        cyl_between(f'Leg{sx}', (0.16 * sx, 0.0, -0.06), (0.26 * sx, 0.0, -0.24), 0.014, 0.012, trim, segs=6, bevel=0)
        cyl_between(f'Skid{sx}', (0.26 * sx, 0.22, -0.24), (0.26 * sx, -0.22, -0.24), 0.014, 0.014, trim, segs=6, bevel=0)
    cyl_between('AntennaA', (0.06, -0.3, 0.08), (0.1, -0.36, 0.34), 0.008, 0.005, dark, segs=5, bevel=0)
    cyl_between('AntennaB', (-0.06, -0.3, 0.08), (-0.1, -0.36, 0.34), 0.008, 0.005, dark, segs=5, bevel=0)
    parent_all(root)
    return root


# ---------- Kampfhubschrauber (Abschussserie, Finns Wunsch vom 11.12.2026) ----------
# Schmaler Rumpf mit zwei Sitzen hintereinander, Stummelflügel mit Raketenbehältern, MG-Turm unter der Nase,
# Kufen. Beweglich bleiben Hauptrotor ('Rotor'), Heckrotor ('TailRotor') und der Turm ('Turret' mit der
# Mündung 'Muzzle'): je ein Mesh mit einem Material, im Spiel drehen sie sich (game/heli.js).
def build_heli():
    body = mat('HeliBody', (0.115, 0.14, 0.085), 0.25, 0.55)
    belly = mat('HeliBelly', (0.085, 0.1, 0.07), 0.25, 0.6)
    dark = mat('HeliDark', (0.016, 0.017, 0.018), 0.3, 0.65)
    metal = mat('HeliMetal', (0.13, 0.13, 0.125), 0.85, 0.4)
    glass = mat('HeliGlass', (0.045, 0.065, 0.06), 0.9, 0.06)
    missile = mat('HeliMissile', (0.42, 0.43, 0.4), 0.2, 0.5)
    mark = mat('HeliMark', (0.62, 0.5, 0.08), 0.0, 0.55)
    blade = mat('HeliBlade', (0.03, 0.032, 0.035), 0.2, 0.6)
    gun = mat('HeliGun', (0.045, 0.045, 0.047), 0.8, 0.45)
    lamp = pbr_mat('HeliLamp', (1.0, 0.08, 0.04), rough=0.4, emission=2.5)
    root = empty('Heli')

    # Rumpf: Spitze vorne, unter der Kanzel am breitesten, nach hinten zum Heckausleger schmaler
    loft('Fuselage', [
        ((0, 5.6, -0.08), 0, 0), ((0, 5.3, -0.05), 0.26, 0.3, 2.2), ((0, 4.7, 0.02), 0.48, 0.58, 2.4),
        ((0, 3.7, 0.12), 0.6, 0.78, 2.6), ((0, 2.3, 0.22), 0.68, 0.92, 2.8), ((0, 0.7, 0.28), 0.74, 0.98, 2.8),
        ((0, -0.9, 0.34), 0.72, 0.92, 2.8), ((0, -2.2, 0.5), 0.54, 0.7, 2.5), ((0, -3.3, 0.66), 0.4, 0.46, 2.3),
    ], body, segs=20)
    # Kanzel: vorne der Schütze (tiefer), dahinter der Pilot (höher), dazwischen ein Rahmen
    loft('CanopyFront', [
        ((0, 4.78, 0.42), 0, 0), ((0, 4.45, 0.55), 0.36, 0.26, 2.2), ((0, 3.8, 0.72), 0.5, 0.36, 2.4),
        ((0, 3.0, 0.8), 0.52, 0.38, 2.4), ((0, 2.65, 0.8), 0.45, 0.3, 2.4),
    ], glass, segs=20)
    loft('CanopyBack', [
        ((0, 2.95, 0.95), 0, 0), ((0, 2.75, 1.05), 0.4, 0.3, 2.2), ((0, 2.2, 1.18), 0.52, 0.42, 2.4),
        ((0, 1.4, 1.22), 0.52, 0.42, 2.4), ((0, 0.95, 1.18), 0.4, 0.3, 2.4), ((0, 0.75, 1.1), 0, 0),
    ], glass, segs=20)
    loft('CanopyFrame', [((0, 2.98, 0.9), 0.54, 0.4, 2.4), ((0, 2.74, 0.95), 0.54, 0.42, 2.4)], body, segs=20)
    # Triebwerksverkleidung oben und zwei Triebwerke links und rechts davon
    loft('Doghouse', [
        ((0, 1.0, 1.15), 0, 0), ((0, 0.75, 1.25), 0.5, 0.25, 2.6), ((0, -0.2, 1.33), 0.62, 0.32, 3),
        ((0, -1.6, 1.3), 0.6, 0.3, 3), ((0, -2.6, 1.12), 0.38, 0.22, 2.6), ((0, -3.0, 1.0), 0, 0),
    ], body, segs=18)

    def nacelle(name, s):
        x = 0.82 * s
        loft(name, [((x, 1.0, 1.0), 0.2, 0.2), ((x, 0.75, 1.02), 0.33, 0.33), ((x, -0.2, 1.05), 0.36, 0.36),
                    ((x, -1.7, 1.05), 0.34, 0.34), ((x, -2.25, 1.03), 0.27, 0.27)], body, segs=16)
        loft(name + 'Intake', [((x, 1.01, 1.0), 0.19, 0.19), ((x, 0.9, 1.0), 0.17, 0.17)], dark, segs=14)
        cyl_between(name + 'Exhaust', (x, -2.15, 1.03), (x * 1.22, -2.75, 1.13), 0.22, 0.2, dark, segs=14, bevel=0)
    both(nacelle, 'Nacelle')
    cyl('Mast', 0.13, 0.6, (0, -0.35, 1.85), metal, axis='Z', segs=12, bevel=0)

    # Hauptrotor: Nabe und vier Blätter (6 m lang, leicht angestellt)
    rotor = empty('Rotor', (0, -0.35, 2.28))
    parts = [cyl('Hub', 0.3, 0.22, (0, -0.35, 2.28), blade, axis='Z', segs=16, bevel=0),
             cyl('HubCap', 0.16, 0.18, (0, -0.35, 2.47), blade, axis='Z', r2=0.08, segs=12, bevel=0)]
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        parts.append(box(f'Blade{k}', (6.0, 0.46, 0.05), (math.cos(a) * 3.3, -0.35 + math.sin(a) * 3.3, 2.3), blade, bevel=0, rot=(0.06, 0, a)))
    join_meshes(parts, 'RotorBlades', parent=rotor)

    # Heckausleger mit gelbem Band, Seitenleitwerk, Höhenflossen
    loft('Boom', [((0, -3.0, 0.62), 0.42, 0.46, 2.4), ((0, -4.8, 0.8), 0.3, 0.33, 2.2), ((0, -7.0, 0.95), 0.2, 0.22, 2.2),
                  ((0, -8.1, 1.0), 0.16, 0.19, 2.2), ((0, -8.4, 1.0), 0, 0)], body, segs=16)
    loft('TailBand', [((0, -5.5, 0.86), 0.272, 0.302, 2.2), ((0, -5.85, 0.88), 0.262, 0.29, 2.2)], mark, segs=16, caps=False)
    wing('Fin', [((0, -7.25, 0.95), (0, -8.35, 0.95), 0.16), ((0, -7.95, 2.55), (0, -8.55, 2.5), 0.08)], body, flat=True)

    def stab(name, s):
        wing(name, [((0.15 * s, -6.5, 0.88), (0.15 * s, -7.3, 0.88), 0.09), ((1.35 * s, -6.75, 0.9), (1.35 * s, -7.25, 0.9), 0.05)], body)
    both(stab, 'Stab')
    sphere('TailGear', 0.13, (0.1, -8.2, 2.05), metal, segs=10)
    # Heckrotor rechts am Seitenleitwerk, dreht um die Querachse
    tail = empty('TailRotor', (0.2, -8.2, 2.05))
    tparts = [cyl('TailHub', 0.09, 0.16, (0.2, -8.2, 2.05), blade, axis='X', segs=10, bevel=0)]
    for k in range(4):
        a = k * math.pi / 2
        tparts.append(box(f'TailBlade{k}', (0.04, 0.15, 1.1), (0.24, -8.2 - math.sin(a) * 0.58, 2.05 + math.cos(a) * 0.58), blade, bevel=0, rot=(a, 0, 0)))
    join_meshes(tparts, 'TailBlades', parent=tail)

    # Stummelflügel: Raketenbehälter (vorne die Rohre) und zwei Lenkraketen an der Spitze
    def stub(name, s):
        wing(name, [((0.62 * s, 0.95, 0.42), (0.62 * s, -0.45, 0.42), 0.18), ((2.35 * s, 0.75, 0.34), (2.35 * s, -0.25, 0.34), 0.1)], body)
        box(name + 'Pylon', (0.08, 0.7, 0.3), (1.45 * s, 0.25, 0.2), body, bevel=0)
        cyl(name + 'Pod', 0.25, 1.7, (1.45 * s, 0.3, -0.07), belly, axis='Y', segs=16, bevel=0.01)
        cyl(name + 'PodFront', 0.22, 0.03, (1.45 * s, 1.16, -0.07), dark, axis='Y', segs=16, bevel=0)
        for k in range(6):
            a = k * math.pi / 3
            cyl(name + f'Tube{k}', 0.05, 0.03, (1.45 * s + math.cos(a) * 0.13, 1.18, -0.07 + math.sin(a) * 0.13), blade, axis='Y', segs=8, bevel=0)
        box(name + 'Rail', (0.42, 1.1, 0.06), (2.2 * s, 0.35, 0.24), body, bevel=0)
        for k, dx in enumerate((-0.15, 0.15)):
            x = (2.2 + dx) * s
            cyl(name + f'Missile{k}', 0.085, 1.4, (x, 0.35, 0.12), missile, axis='Y', segs=10, bevel=0)
            cyl(name + f'Seeker{k}', 0.085, 0.22, (x, 1.16, 0.12), dark, axis='Y', r2=0.02, segs=10, bevel=0)
    both(stub, 'Stub')

    # MG-Turm unter der Nase: Kugel, Gehäuse, Lauf mit Mündungsbremse; davor der Sensor in der Nase
    turret = empty('Turret', (0, 4.25, -0.62))
    gparts = [sphere('TurretBall', 0.28, (0, 4.25, -0.62), gun, segs=16),
              box('GunBody', (0.2, 0.55, 0.18), (0, 4.6, -0.64), gun, bevel=0.02, segs=1),
              cyl('Barrel', 0.045, 1.25, (0, 5.45, -0.64), gun, axis='Y', segs=10, bevel=0),
              cyl('Brake', 0.07, 0.2, (0, 6.05, -0.64), gun, axis='Y', segs=10, bevel=0)]
    join_meshes(gparts, 'TurretMesh', parent=turret)
    empty('Muzzle', (0, 6.2, -0.64), parent=turret)
    sphere('Sensor', 0.2, (0, 5.25, -0.12), glass, segs=14)

    # Kufen mit Streben
    def skid(name, s):
        x = 1.05 * s
        cyl_between(name, (x, 2.5, -1.3), (x, -2.1, -1.3), 0.055, 0.055, metal, segs=8, bevel=0)
        cyl_between(name + 'Toe', (x, 2.5, -1.3), (x, 2.9, -1.12), 0.055, 0.05, metal, segs=8, bevel=0)
        cyl_between(name + 'StrutF', (0.5 * s, 1.7, -0.6), (x, 1.8, -1.3), 0.05, 0.05, metal, segs=8, bevel=0)
        cyl_between(name + 'StrutB', (0.5 * s, -1.0, -0.55), (x, -1.1, -1.3), 0.05, 0.05, metal, segs=8, bevel=0)
    both(skid, 'Skid')
    # rote Blinklichter oben am Leitwerk und unter dem Bauch, Stelle für Rauch hinter den Triebwerken
    sphere('BeaconTop', 0.07, (0, -8.4, 2.56), lamp, segs=10)
    sphere('BeaconBottom', 0.08, (0, -0.6, -0.68), lamp, segs=10)
    empty('Smoke', (0, -2.6, 1.2))
    parent_all(root)
    return root


FLUGGERAETE = [
    ('jet', build_jet, (0.9, 1.0, 0.55)),
    ('bomber', build_bomber, (0.8, 1.0, 0.9)),
    ('atombombe', build_atombombe, (1.0, 0.5, 0.35)),
    ('drohne', build_drohne, (0.8, 1.0, 0.5)),
    ('heli', build_heli, (0.85, 1.0, 0.45)),
]
