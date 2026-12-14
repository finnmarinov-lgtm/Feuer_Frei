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


# ---------- Kampfhubschrauber (Abschussserie, Finns Wunsch vom 11.12.2026, seit 12.12.2026 im Stil des Apache) ----------
# Kantiger, schmaler Rumpf mit zwei Sitzen hintereinander, Sensorkopf in der Nase, Seitenkästen, Räder, Radarkuppel
# über dem Rotor, Stummelflügel mit Raketenbehältern und Lenkflugkörpern. Beweglich bleiben Hauptrotor ('Rotor'),
# Heckrotor ('TailRotor') und der MG-Turm ('Turret' mit der Mündung 'Muzzle'); 'RocketL'/'RocketR' vor den
# Behältern sind die Startpunkte der Raketen (game/heli.js).
# Seit 13.12.2026 mit den Maßen des echten AH-64D Apache Longbow (Finns Wunsch): Hauptrotor 14,63 m und Heckrotor
# 2,79 m Durchmesser, Rumpf bis zum Ende der Flosse 15 m, Stummelflügel 5,23 m, Rotorkopf 3,87 m und Radarkuppel 4,95 m
# über dem Boden (die Räder stehen bei z = -1.36), Mast direkt hinter dem Cockpit.
def hull(name, rings, material, parent=None):
    """Kantiger Rumpf (flach schattiert) aus Querschnitten quer zu Y: rings = Liste (y, Punkte); die Punkte
    sind die rechte Hälfte (x, z) von oben in der Mitte (x = 0) bis unten in der Mitte, die linke wird gespiegelt."""
    bm = bmesh.new()
    loops = []
    for y, half in rings:
        pts = list(half) + [(-x, z) for x, z in reversed(half[1:-1])]
        loops.append([bm.verts.new((x, y, z)) for x, z in pts])
    n = len(loops[0])
    for a, b in zip(loops, loops[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(loops[0])
    bm.faces.new(list(reversed(loops[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    zs = [z for _, half in rings for _, z in half]
    center = (0, sum(y for y, _ in rings) / len(rings), sum(zs) / len(zs))
    return _finish(name, bm, material, parent, center, 0, 0, 0, False)


def flat(o):
    """Flächen hart schattieren (kantige Teile aus loft)"""
    o.data.polygons.foreach_set('use_smooth', [False] * len(o.data.polygons))
    return o


def rods(name, pts, r, material):
    """dünne Stangen entlang eines Linienzugs (Rahmen der Kanzel)"""
    return [cyl_between(f'{name}{k}', a, b, r, r, material, segs=6, bevel=0) for k, (a, b) in enumerate(zip(pts, pts[1:]))]


def ring(zt, wt, wm, zm, wb, zb, zk):
    """Querschnitt (rechte Hälfte): oben Mitte, Oberkante, breiteste Stelle, Bauchkante, Kiel"""
    return [(0, zt), (wt, zt), (wm, zm), (wb, zb), (0, zk)]


# Kanzel: (y, Breite und Höhe unten, Breite und Höhe oben); vorne der Schütze, dahinter höher der Pilot
CANOPY = [
    (4.84, 0.35, 0.25, 0.12, 0.33),
    (4.3, 0.44, 0.31, 0.25, 0.88),
    (3.15, 0.5, 0.43, 0.27, 0.98),
    (2.95, 0.51, 0.45, 0.28, 1.3),
    (2.7, 0.52, 0.48, 0.3, 1.36),
    (1.15, 0.52, 0.6, 0.3, 1.36),
    (0.8, 0.44, 0.62, 0.2, 1.16),
]


def canopy_at(y):
    """Querschnitt der Kanzel an der Stelle y (zwischen zwei Ringen überblendet)"""
    for (y0, *a), (y1, *b) in zip(CANOPY, CANOPY[1:]):
        if y1 <= y <= y0:
            f = (y0 - y) / (y0 - y1)
            return [p + (q - p) * f for p, q in zip(a, b)]
    return CANOPY[0][1:]


def build_heli():
    body = mat('HeliBody', (0.082, 0.1, 0.062), 0.25, 0.55)
    belly = mat('HeliBelly', (0.062, 0.075, 0.05), 0.25, 0.6)
    dark = mat('HeliDark', (0.016, 0.017, 0.018), 0.3, 0.65)
    metal = mat('HeliMetal', (0.13, 0.13, 0.125), 0.85, 0.4)
    glass = mat('HeliGlass', (0.035, 0.055, 0.06), 0.9, 0.05)
    missile = mat('HeliMissile', (0.24, 0.26, 0.2), 0.2, 0.5)
    seeker = mat('HeliSeeker', (0.02, 0.025, 0.03), 0.9, 0.12)
    blade = mat('HeliBlade', (0.03, 0.032, 0.035), 0.2, 0.6)
    gun = mat('HeliGun', (0.045, 0.045, 0.047), 0.8, 0.45)
    lamp = pbr_mat('HeliLamp', (1.0, 0.08, 0.04), rough=0.4, emission=2.5)
    root = empty('Heli')

    # Rumpf: schmal und hoch, aus flachen Flächen; hinter der Kanzel steigt er zum Triebwerksdeck an
    hull('Fuselage', [
        (5.62, ring(0.05, 0.1, 0.16, -0.08, 0.14, -0.22, -0.24)),
        (5.2, ring(0.18, 0.26, 0.36, -0.05, 0.32, -0.42, -0.46)),
        (4.75, ring(0.26, 0.38, 0.46, -0.05, 0.4, -0.6, -0.64)),
        (4.0, ring(0.34, 0.46, 0.5, -0.05, 0.44, -0.72, -0.76)),
        (3.0, ring(0.44, 0.5, 0.54, 0.0, 0.46, -0.8, -0.84)),
        (1.8, ring(0.56, 0.52, 0.56, 0.05, 0.48, -0.82, -0.86)),
        (0.95, ring(0.62, 0.52, 0.56, 0.08, 0.48, -0.8, -0.84)),
        (0.75, ring(1.18, 0.36, 0.56, 0.1, 0.48, -0.8, -0.84)),
        (-0.9, ring(1.28, 0.4, 0.55, 0.15, 0.46, -0.72, -0.75)),
        (-2.2, ring(1.1, 0.34, 0.46, 0.25, 0.38, -0.42, -0.44)),
        (-3.1, ring(0.82, 0.26, 0.32, 0.4, 0.26, -0.05, -0.06)),
    ], body)
    # Heckausleger, ebenso kantig
    hull('Boom', [
        (-3.0, ring(0.8, 0.2, 0.29, 0.4, 0.23, -0.02, -0.04)),
        (-5.4, ring(0.66, 0.14, 0.2, 0.42, 0.16, 0.1, 0.08)),
        (-7.85, ring(0.58, 0.1, 0.14, 0.42, 0.11, 0.2, 0.19)),
        (-8.8, ring(0.56, 0.08, 0.1, 0.42, 0.08, 0.26, 0.25)),
    ], body)

    # Kanzel aus flachen Scheiben, mit Rahmen
    hull('Canopy', [(y, [(0, zt), (xt, zt), (xb, zb), (0, zb - 0.12)]) for y, xb, zb, xt, zt in CANOPY], glass)
    frame = []
    for y in (4.84, 4.3, 3.7, 3.15, 2.95, 2.0, 1.15):
        xb, zb, xt, zt = canopy_at(y)
        frame += rods(f'Frame{y}', [(xb, y, zb), (xt, y, zt), (-xt, y, zt), (-xb, y, zb)], 0.024, body)
    for s in (1, -1):
        frame += rods(f'FrameTop{s}', [(xt * s, y, zt) for y, xb, zb, xt, zt in CANOPY], 0.024, body)
        frame += rods(f'FrameSill{s}', [(xb * s, y, zb) for y, xb, zb, xt, zt in CANOPY], 0.03, body)
    join_meshes(frame, 'CanopyFrame')

    # Seitenkästen unter der Kanzel (Elektronik), vorne abgeschrägt
    for s, tag in ((1, 'R'), (-1, 'L')):
        profile('Cheek' + tag, [(3.95, -0.02), (3.55, 0.22), (1.0, 0.25), (0.55, 0.1), (0.55, -0.45), (1.0, -0.62), (3.6, -0.62)],
                0.3, body, axis='X', offset=0.62 * s, bevel=0.02, angle=30)

    # Sensorkopf in der Nase: Trommel mit zwei Seitenteilen und Fenstern, darüber die Nachtsichtkugel
    cyl('TadsBody', 0.27, 0.42, (0, 5.62, -0.42), body, axis='Z', segs=16, bevel=0.01)
    for s, tag in ((1, 'R'), (-1, 'L')):
        cyl('TadsEar' + tag, 0.2, 0.16, (0.33 * s, 5.66, -0.44), body, axis='X', segs=16, bevel=0.01)
    box('TadsGlassR', (0.13, 0.03, 0.15), (0.33, 5.86, -0.44), glass, bevel=0)
    box('TadsGlassL1', (0.07, 0.03, 0.07), (-0.36, 5.86, -0.4), glass, bevel=0)
    box('TadsGlassL2', (0.07, 0.03, 0.07), (-0.28, 5.86, -0.5), glass, bevel=0)
    box('TadsGlassC', (0.2, 0.03, 0.1), (0, 5.89, -0.42), glass, bevel=0)
    sphere('Pnvs', 0.14, (0, 5.5, 0.12), body, scale=(1, 1, 0.9), segs=14)
    box('PnvsGlass', (0.1, 0.03, 0.08), (0, 5.63, 0.12), glass, bevel=0)

    # Triebwerke links und rechts am Rumpf, hinten die abgewinkelten Abgasrohre
    def nacelle(name, s):
        x = 0.82 * s
        flat(loft(name, [((x, 0.98, 0.92), 0.22, 0.24, 2.6), ((x, 0.82, 0.92), 0.34, 0.36, 2.6), ((x, -0.6, 0.94), 0.36, 0.38, 2.6),
                         ((x, -1.6, 0.94), 0.32, 0.34, 2.6), ((x, -1.9, 0.94), 0.26, 0.28, 2.6)], body, segs=8, start=math.pi / 8))
        loft(name + 'Intake', [((x, 1.0, 0.92), 0.2, 0.22), ((x, 0.9, 0.92), 0.18, 0.2)], dark, segs=14)
        sphere(name + 'Spinner', 0.09, (x, 0.99, 0.92), metal, segs=10)
        a = 0.45 * s
        c = (x + 0.25 * s, -1.95, 1.0)
        box(name + 'Exhaust', (0.36, 0.7, 0.32), c, body, bevel=0.02, rot=(0, 0, a))
        d = (math.sin(a) * 0.36, -math.cos(a) * 0.36)
        box(name + 'Outlet', (0.3, 0.04, 0.26), (c[0] + d[0], c[1] + d[1], c[2]), dark, bevel=0, rot=(0, 0, a))
    both(nacelle, 'Nacelle')

    # Mast mit Verkleidung direkt hinter dem Cockpit, darüber die Radarkuppel (dreht sich nicht mit); Rotorkopf 3,87 m
    # und Oberkante der Kuppel 4,95 m über dem Boden wie beim echten Apache Longbow
    my, hz = 0.1, 2.51
    box('Pylon', (0.6, 1.0, 0.3), (0, my, 1.42), body, bevel=0.06, segs=2)
    cyl('Mast', 0.13, 1.08, (0, my, 1.915), metal, axis='Z', segs=12, bevel=0)
    cyl('RadarMast', 0.07, 0.62, (0, my, 2.92), metal, axis='Z', segs=10, bevel=0)
    sphere('Radar', 0.52, (0, my, 3.35), belly, scale=(1, 1, 0.46), segs=20)

    # Hauptrotor: Kopf mit vier Blattanschlüssen (dreht sich mit), Blätter bis 7,3 m hinaus (14,63 m Durchmesser), 53 cm tief
    rotor = empty('Rotor', (0, my, hz))
    head = [cyl('Hub', 0.3, 0.2, (0, my, hz), blade, axis='Z', segs=16, bevel=0)]
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        head.append(box(f'Grip{k}', (0.85, 0.17, 0.1), (math.cos(a) * 0.62, my + math.sin(a) * 0.62, hz), blade, bevel=0, rot=(0, 0, a)))
    join_meshes(head, 'RotorHead', parent=rotor)
    parts = []
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        parts.append(box(f'Blade{k}', (7.0, 0.53, 0.05), (math.cos(a) * 3.8, my + math.sin(a) * 3.8, hz + 0.02), blade, bevel=0, rot=(0.06, 0, a)))
    join_meshes(parts, 'RotorBlades', parent=rotor)

    # Leitwerk: Seitenflosse mit Stück nach unten, tief angesetzte Höhenflosse (3,4 m breit); bis zum Ende der Flosse
    # ist der Rumpf 15 m lang
    wing('Fin', [((0, -7.65, 0.5), (0, -8.8, 0.5), 0.15), ((0, -8.45, 2.45), (0, -9.1, 2.4), 0.08)], body, flat=True)
    wing('Ventral', [((0, -7.5, 0.25), (0, -8.15, 0.25), 0.12), ((0, -7.8, -0.22), (0, -8.12, -0.22), 0.1)], body, flat=True)

    def stab(name, s):
        wing(name, [((0.07 * s, -8.1, 0.4), (0.07 * s, -8.9, 0.4), 0.08), ((1.7 * s, -8.3, 0.4), (1.7 * s, -8.85, 0.4), 0.05)], body)
    both(stab, 'Stab')
    box('TailBox', (0.2, 0.32, 0.3), (-0.12, -8.5, 1.9), body, bevel=0.03)
    # Heckrotor links an der Flosse, vier Blätter wie eine Schere (dreht um die Querachse), 2,79 m Durchmesser
    tail = empty('TailRotor', (-0.3, -8.5, 1.9))
    tparts = [cyl('TailHub', 0.1, 0.18, (-0.3, -8.5, 1.9), blade, axis='X', segs=10, bevel=0)]
    for k, a in enumerate((0.0, 0.96, math.pi, math.pi + 0.96)):
        tparts.append(box(f'TailBlade{k}', (0.04, 0.22, 1.3), (-0.33, -8.5 - math.sin(a) * 0.75, 1.9 + math.cos(a) * 0.75), blade, bevel=0, rot=(a, 0, 0)))
    join_meshes(tparts, 'TailBlades', parent=tail)

    # Stummelflügel (5,23 m Spannweite): innen ein Raketenbehälter, außen vier Lenkflugkörper
    def stub(name, s):
        wing(name, [((0.5 * s, 0.95, 0.28), (0.5 * s, -0.1, 0.28), 0.16), ((2.615 * s, 0.85, 0.18), (2.615 * s, 0.05, 0.18), 0.1)], body)
        box(name + 'PylonI', (0.1, 0.62, 0.26), (1.5 * s, 0.45, 0.1), body, bevel=0)
        box(name + 'PylonO', (0.1, 0.62, 0.22), (2.3 * s, 0.45, 0.06), body, bevel=0)
        x = 1.5 * s
        loft(name + 'Pod', [((x, 1.18, -0.3), 0.22, 0.22), ((x, 1.08, -0.3), 0.27, 0.27), ((x, -0.35, -0.3), 0.27, 0.27),
                            ((x, -0.45, -0.3), 0.23, 0.23)], belly, segs=16)
        cyl(name + 'PodFace', 0.215, 0.02, (x, 1.185, -0.3), dark, axis='Y', segs=16, bevel=0)
        for k in range(7):
            a = k * math.pi / 3
            rr = 0 if k == 6 else 0.13
            cyl(name + f'Tube{k}', 0.045, 0.04, (x + math.cos(a) * rr, 1.2, -0.3 + math.sin(a) * rr), metal, axis='Y', segs=8, bevel=0)
        empty('Rocket' + ('R' if s > 0 else 'L'), (x, 1.3, -0.3))
        x = 2.3 * s
        box(name + 'Launcher', (0.08, 1.3, 0.4), (x, 0.4, -0.25), body, bevel=0)
        for k, (dx, z) in enumerate(((-0.14, -0.17), (0.14, -0.17), (-0.14, -0.43), (0.14, -0.43))):
            mx = x + dx
            cyl(name + f'Hellfire{k}', 0.085, 1.5, (mx, 0.4, z), missile, axis='Y', segs=10, bevel=0)
            sphere(name + f'Seeker{k}', 0.085, (mx, 1.15, z), seeker, scale=(1, 1.4, 1), segs=10)
            for f in range(2):
                box(name + f'Fin{k}{f}', (0.3, 0.1, 0.012), (mx, -0.28, z), dark, bevel=0, rot=(0, math.pi / 4 + f * math.pi / 2, 0))
    both(stub, 'Stub')

    # MG unter dem Bug (der Turm dreht sich zum Ziel)
    turret = empty('Turret', (0, 3.25, -0.95))
    gparts = [cyl('TurretBase', 0.22, 0.16, (0, 3.25, -0.95), gun, axis='Z', segs=14, bevel=0),
              box('GunBody', (0.22, 0.75, 0.22), (0, 3.5, -1.03), gun, bevel=0.02, segs=1),
              cyl('Barrel', 0.042, 1.55, (0, 4.62, -1.03), gun, axis='Y', segs=10, bevel=0),
              cyl('Brake', 0.065, 0.2, (0, 5.4, -1.03), gun, axis='Y', segs=10, bevel=0),
              box('AmmoChute', (0.1, 0.3, 0.1), (0.15, 3.2, -0.95), gun, bevel=0)]
    join_meshes(gparts, 'TurretMesh', parent=turret)
    empty('Muzzle', (0, 5.52, -1.03), parent=turret)

    # Fahrwerk: zwei Räder an Schwingen unter der Kanzel, Spornrad unter dem Heck
    def gear(name, s):
        cyl(name + 'Tire', 0.3, 0.2, (0.98 * s, 2.55, -1.06), dark, axis='X', segs=18, bevel=0.02)
        cyl(name + 'Hub', 0.13, 0.22, (0.98 * s, 2.55, -1.06), metal, axis='X', segs=12, bevel=0)
        cyl_between(name + 'Arm', (0.62 * s, 3.1, -0.62), (0.9 * s, 2.55, -1.06), 0.065, 0.055, metal, segs=8, bevel=0)
        cyl_between(name + 'Shock', (0.6 * s, 2.2, -0.45), (0.88 * s, 2.58, -1.0), 0.07, 0.05, metal, segs=8, bevel=0)
    both(gear, 'Gear')
    cyl_between('TailStrut', (0, -7.92, -0.18), (0, -8.12, -1.12), 0.05, 0.045, metal, segs=8, bevel=0)
    box('TailFork', (0.16, 0.12, 0.2), (0, -8.14, -1.12), metal, bevel=0)
    cyl('TailWheel', 0.18, 0.1, (0, -8.18, -1.18), dark, axis='X', segs=14, bevel=0)

    # rote Blinklichter oben an der Flosse und unter dem Bauch, Stelle für Rauch hinter den Triebwerken
    sphere('BeaconTop', 0.07, (0, -9.1, 2.47), lamp, segs=10)
    sphere('BeaconBottom', 0.08, (0, -0.6, -0.82), lamp, segs=10)
    empty('Smoke', (0, -2.2, 1.05))
    parent_all(root)
    return root


# ---------- Transportflugzeug für den Absprung im Battle Royale (seit 12.12.2026) ----------
# Vorbild ist die Lockheed C-130H Hercules (Finns Wunsch vom 13.12.2026: echte Vorbilder, ein Transportflugzeug,
# aus dem wirklich Fallschirmspringer abspringen). Maße wie beim Original: 29,8 m lang, 40,4 m Spannweite, Höhenflosse
# 16 m breit, vier Turboprops mit vierblättrigen Propellern (4,1 m), Schulterdecker mit Fahrwerkskästen an den Seiten,
# Fallschirmspringertüren vor der Rampe und das hochgezogene Heck mit offener Laderampe: Dort springen alle ab (Stelle
# 'Door'). Die Blätter hängen an 'Prop0' bis 'Prop3' und drehen sich im Spiel als verwischte Scheiben.
# Seit 14.12.2026 genauer (Finn: Das Flugzeug sehe noch ein bisschen komisch aus. Vorher war die Nase ein glattes Ei
# mit kleinen Fenstern, der Lack fast schwarz und metallisch, die Fahrwerkskästen hingen wie Torpedos unter dem Rumpf,
# und die Tragfläche lag ohne Übergang auf dem Dach): Nase wie beim Original mit steiler, gerahmter Frontscheibe
# über der abgesetzten, dunkleren Radarnase, dazu Seitenfenster, Dachfenster und Fenster unten an der Nase; matter
# grauer Lack; Verkleidung über dem Flügelansatz; eingeformte Fahrwerkskästen; Triebwerke mit dem Spinner oben und dem
# großen Lufteinlass darunter; die Zusatztanks der H-Version zwischen den Triebwerken; Einstiegstür vorne links.
# Rumpf: (y, Mitte z, halbe Breite, halbe Höhe, Form des Querschnitts: 2 = Ellipse, größer = eckiger)
FUSE = [
    (15.0, -0.5, 0.0, 0.0, 2.0), (14.82, -0.49, 0.58, 0.39, 2.0), (14.5, -0.535, 1.05, 0.715, 2.05),
    (14.05, -0.6, 1.5, 1.02, 2.15), (13.55, -0.65, 1.86, 1.25, 2.3), (12.95, -0.34, 2.02, 1.69, 2.4),
    (12.4, -0.055, 2.12, 2.035, 2.5), (11.9, 0.03, 2.17, 2.14, 2.6), (11.2, 0.05, 2.18, 2.16, 2.6),
    (-4.0, 0.05, 2.18, 2.16, 2.6), (-6.0, 0.3, 2.12, 1.9, 2.6), (-8.5, 0.86, 1.87, 1.38, 2.6),
    (-11.0, 1.42, 1.36, 0.86, 2.5), (-13.3, 1.82, 0.76, 0.5, 2.3), (-14.5, 1.97, 0.3, 0.25, 2.2),
    (-14.8, 2.02, 0.0, 0.0, 2.2),
]
# ab hier nach vorne die Radarnase
RADOME_Y = 13.55
# Verglasung des Cockpits: Unterkante (Höhe), Oberkante der Seitenfenster, Frontscheibe von WS0 bis WS1,
# Seitenfenster von SIDE0 bis WS0 mit einem Steg bei SIDE_MID
SILL, TOPZ = 0.66, 1.68
WS0, WS1 = 12.45, 13.47
SIDE0, SIDE_MID = 11.6, 12.02


def fuse_at(y):
    """Querschnitt des Rumpfs an der Stelle y: (Mitte z, halbe Breite, halbe Höhe, Form)"""
    for (y0, *a), (y1, *b) in zip(FUSE, FUSE[1:]):
        if y1 <= y <= y0:
            f = (y0 - y) / (y0 - y1)
            return [p + (q - p) * f for p, q in zip(a, b)]
    return list(FUSE[-1][1:])


def fuse_point(y, ang, out=0.0):
    """Punkt (x, z) auf der rechten Rumpfseite: ang = Winkel ab der Seite (0) nach oben (pi/2) oder unten (-pi/2)"""
    zc, rx, ry, p = fuse_at(y)
    ca, sa = math.cos(ang), math.sin(ang)
    return (abs(ca) ** (2 / p) * (rx + out), zc + math.copysign(abs(sa) ** (2 / p), sa) * (ry + out))


def ang_z(y, z):
    """Winkel, an dem die Haut bei y die Höhe z hat (rechte Seite)"""
    zc, rx, ry, p = fuse_at(y)
    s = max(-1.0, min(1.0, (z - zc) / ry))
    return math.asin(math.copysign(abs(s) ** (p / 2), s))


def ang_x(y, x):
    """Winkel oben auf dem Rumpf, an dem die Haut bei y den Abstand x von der Mitte hat"""
    zc, rx, ry, p = fuse_at(y)
    return math.acos(max(0.0, min(1.0, x / rx)) ** (p / 2))


def fuse_loft(name, rings, material, segs=32):
    """Rumpf aus senkrechten Querschnitten (FUSE). Anders als bei loft kippen sie nicht mit der Mittellinie, so
    liegen Scheiben, Rahmen und Fugen aus fuse_point genau auf der Haut."""
    bm = bmesh.new()
    loops = []
    for y, zc, rx, ry, p in rings:
        if rx == 0 and ry == 0:
            loops.append(bm.verts.new((0, y, zc)))
            continue
        ring = []
        for k in range(segs):
            a = 2 * math.pi * k / segs
            ca, sa = math.cos(a), math.sin(a)
            ring.append(bm.verts.new((math.copysign(abs(ca) ** (2 / p), ca) * rx, y,
                                      zc + math.copysign(abs(sa) ** (2 / p), sa) * ry)))
        loops.append(ring)
    for a, b in zip(loops, loops[1:]):
        if isinstance(a, list) and isinstance(b, list):
            for k in range(segs):
                j = (k + 1) % segs
                bm.faces.new((a[k], a[j], b[j], b[k]))
        elif isinstance(b, list):
            for k in range(segs):
                bm.faces.new((a, b[(k + 1) % segs], b[k]))
        else:
            for k in range(segs):
                bm.faces.new((a[k], a[(k + 1) % segs], b))
    for end in (loops[0], loops[-1]):
        if isinstance(end, list):
            bm.faces.new(end)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = _finish(name, bm, material, None, (0, sum(r[0] for r in rings) / len(rings), 0), 0, 0, 0, True)
    # Deckel am offenen Ende flach lassen, sonst verbiegen sie die Schattierung am Rand
    for poly in o.data.polygons:
        if len(poly.vertices) > 4:
            poly.use_smooth = False
    return o


def skin_patch(name, rows, material, out=0.02, sides=(1, -1)):
    """Fläche auf der Rumpfhaut (Scheiben): rows = gleich lange Zeilen von Punkten (y, Winkel) auf der rechten Seite,
    um out nach außen versetzt; einmal für jede Seite in sides (-1 = links, gespiegelt)"""
    for s in sides:
        bm = bmesh.new()
        grid = []
        for row in rows:
            line = []
            for y, a in row:
                x, z = fuse_point(y, a, out)
                line.append(bm.verts.new((x * s, y, z)))
            grid.append(line)
        faces = [bm.faces.new((r0[j], r0[j + 1], r1[j + 1], r1[j]))
                 for r0, r1 in zip(grid, grid[1:]) for j in range(len(r0) - 1)]
        bm.normal_update()
        f = faces[len(faces) // 2]
        c = f.calc_center_median()
        if f.normal.dot(Vector((c.x, 0, c.z - fuse_at(c.y)[0]))) < 0:
            bmesh.ops.reverse_faces(bm, faces=faces)
        center = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
        _finish(name + ('R' if s > 0 else 'L'), bm, material, None, center, 0, 0, 0, True)


def skin_line(name, pts, r, material, out=0.04, sides=(1, -1)):
    """Rahmen oder Fuge auf der Rumpfhaut: Linienzug aus Punkten (y, Winkel) der rechten Seite"""
    for s in sides:
        xyz = []
        for y, a in pts:
            x, z = fuse_point(y, a, out)
            xyz.append((x * s, y, z))
        rods(name + ('R' if s > 0 else 'L'), xyz, r, material)


def door_seam(name, y0, y1, z0, z1, material, sides=(1, -1), n=4):
    """Fuge einer Tür: Rechteck in der Seitenansicht (y0 bis y1, z0 bis z1), halb in der Haut versenkt"""
    pts = [(y0 + (y1 - y0) * i / n, ang_z(y0 + (y1 - y0) * i / n, z0)) for i in range(n + 1)]
    pts += [(y1, ang_z(y1, z0 + (z1 - z0) * i / n)) for i in range(1, n + 1)]
    pts += [(y1 - (y1 - y0) * i / n, ang_z(y1 - (y1 - y0) * i / n, z1)) for i in range(1, n + 1)]
    pts += [(y0, ang_z(y0, z1 - (z1 - z0) * i / n)) for i in range(1, n + 1)]
    skin_line(name, pts, 0.022, material, out=0.0, sides=sides)


def lin(a, b, n):
    return [a + (b - a) * i / n for i in range(n + 1)]


def build_transport():
    # matter Grauton wie bei vielen Hercules (graue Tarnfarbe), die Radarnase dunkler
    skin = mat('TransportSkin', (0.16, 0.172, 0.182), 0.05, 0.6)
    belly = mat('TransportBelly', (0.145, 0.155, 0.163), 0.05, 0.62)
    radome = mat('TransportRadome', (0.085, 0.09, 0.095), 0.0, 0.62)
    dark = mat('TransportDark', (0.012, 0.013, 0.014), 0.3, 0.7)
    glass = mat('TransportGlass', (0.01, 0.016, 0.022), 0.55, 0.1)
    blade = mat('TransportProp', (0.02, 0.02, 0.022), 0.3, 0.6)
    hold = mat('TransportHold', (0.035, 0.037, 0.036), 0.2, 0.85)
    root = empty('Transport')

    fuse_loft('Fuselage', [r for r in FUSE if r[0] <= RADOME_Y], skin)
    fuse_loft('Radome', [r for r in FUSE if r[0] >= RADOME_Y], radome)

    # Cockpit: Frontscheibe über die ganze Schräge der Nase bis zur Unterkante SILL, dahinter je Seite zwei
    # Seitenfenster, oben zwei Dachfenster, unten an der Nase je ein Fenster für die Sicht nach unten
    skin_patch('Windshield', [[(y, a) for a in lin(ang_z(y, SILL), math.pi / 2, 8)] for y in lin(WS0, WS1, 6)], glass)
    skin_patch('SideWindow', [[(y, a) for a in lin(ang_z(y, SILL), ang_z(y, TOPZ), 4)] for y in lin(SIDE0, WS0, 4)], glass)
    skin_patch('Eyebrow', [[(y, a) for a in lin(ang_x(y, 1.0), ang_x(y, 0.32), 2)] for y in lin(11.86, 12.3, 2)], glass)
    skin_patch('Chin', [[(y, a) for a in lin(ang_z(y, -1.02), ang_z(y, -0.42), 2)] for y in lin(12.98, 13.36, 2)], glass)
    # Rahmen: Unterkante rundum bis zur Mitte vorne, Oberkante der Seitenfenster, Stege zwischen den Scheiben
    r = 0.045
    skin_line('FrameSill', [(y, ang_z(y, SILL)) for y in lin(SIDE0, WS1, 10)] + [(WS1, math.pi / 2)], r, skin)
    skin_line('FrameTop', [(y, ang_z(y, TOPZ)) for y in lin(SIDE0, WS0, 3)], r, skin)
    skin_line('FrameArch', [(WS0, a) for a in lin(ang_z(WS0, SILL), math.pi / 2, 8)], r, skin)
    for k, y in enumerate((SIDE0, SIDE_MID)):
        skin_line(f'FrameSide{k}', [(y, a) for a in lin(ang_z(y, SILL), ang_z(y, TOPZ), 3)], r, skin)
    skin_line('FrameCenter', [(WS0, math.pi / 2), (WS1, math.pi / 2)], r, skin, sides=(1,))
    # Steg zwischen mittlerer und seitlicher Frontscheibe: gleicher Abstand x von der Mitte bis zur Unterkante
    def z_at(y, x):
        zc, rx, ry, p = fuse_at(y)
        return zc + ry * max(0.0, 1 - (x / rx) ** p) ** (1 / p)
    lo, hi = WS0, WS1
    for _ in range(30):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if z_at(mid, 0.82) > SILL else (lo, mid)
    skin_line('FramePost', [(y, ang_x(y, 0.82)) for y in lin(WS0, lo, 5)], r, skin)
    # kleine runde Fenster am Laderaum
    for k, y in enumerate((8.4, 5.6, 0.9, -3.2)):
        x, z = fuse_point(y, 0.12, 0.0)
        for s, tag in ((1, 'R'), (-1, 'L')):
            cyl(f'Porthole{k}{tag}', 0.16, 0.06, (x * s, y, z), glass, axis='X', segs=12, bevel=0)
    # Türen als Fugen: Einstieg der Besatzung vorne links, Fallschirmspringertüren links und rechts vor der Rampe
    door_seam('CrewDoor', 10.0, 10.95, -1.75, -0.05, dark, sides=(-1,))
    door_seam('ParaDoor', -5.9, -5.0, -1.3, 0.55, dark)
    # Stummelantennen oben
    for k, y in enumerate((7.5, -2.8)):
        box(f'Antenna{k}', (0.04, 0.45, 0.32), (0, y, 2.3), dark, bevel=0)

    # Tragflächen oben auf dem Rumpf: innen bis zu den inneren Triebwerken gleich tief, dann zur Spitze verjüngt
    def wing_side(name, s):
        wing(name, [((0.0, 2.75, 2.22), (0.0, -2.15, 2.22), 0.8), ((s * 4.9, 2.72, 2.25), (s * 4.9, -2.15, 2.25), 0.76),
                    ((s * 12.0, 2.45, 2.34), (s * 12.0, -1.05, 2.34), 0.55), ((s * 19.8, 2.15, 2.46), (s * 19.8, -0.45, 2.46), 0.32),
                    ((s * 20.2, 2.05, 2.47), (s * 20.2, -0.3, 2.47), 0.14)], skin, up=0.56)
    both(wing_side, 'Wing')
    # Verkleidung über dem Flügelansatz: der flache Buckel auf dem Rücken, der die Flügelwurzel einhüllt
    loft('WingFairing', [((0, 4.6, 1.55), 0.8, 0.62, 2.4), ((0, 3.75, 1.74), 1.45, 0.84, 2.4), ((0, 2.95, 1.8), 1.72, 0.87, 2.4),
                         ((0, -1.6, 1.8), 1.72, 0.87, 2.4), ((0, -2.7, 1.76), 1.55, 0.8, 2.4), ((0, -3.9, 1.62), 1.05, 0.62, 2.4),
                         ((0, -4.8, 1.5), 0.55, 0.5, 2.4)], skin, segs=28)

    # vier Triebwerke (Allison T56): vorne oben der Spinner, darunter der große Lufteinlass, hinten läuft die Gondel
    # unter der Hinterkante des Flügels spitz aus
    for k, x in enumerate((-10.0, -4.95, 4.95, 10.0)):
        te = -2.15 + max(0.0, abs(x) - 4.9) / 7.1 * 1.1
        loft(f'Nacelle{k}', [((x, 5.0, 1.82), 0.42, 0.44), ((x, 4.75, 1.72), 0.58, 0.62), ((x, 4.1, 1.62), 0.64, 0.8),
                             ((x, 1.6, 1.68), 0.64, 0.84), ((x, -0.6, 1.86), 0.56, 0.66), ((x, te - 0.45, 2.06), 0.32, 0.36),
                             ((x, te - 1.2, 2.14), 0.0, 0.0)], skin, segs=20)
        box(f'Scoop{k}', (0.48, 0.85, 0.36), (x, 4.48, 1.0), dark, bevel=0.03)
        loft(f'Spinner{k}', [((x, 5.95, 1.85), 0.0, 0.0), ((x, 5.75, 1.85), 0.2, 0.2), ((x, 5.36, 1.85), 0.36, 0.36),
                             ((x, 4.99, 1.85), 0.42, 0.42)], skin, segs=16)
        hub = empty(f'Prop{k}', (x, 5.45, 1.85))
        for b in range(4):
            a = b * math.pi / 2 + 0.3
            box(f'Blade{k}{b}', (0.26, 0.05, 1.8), (x + 1.17 * math.sin(a), 5.45, 1.85 + 1.17 * math.cos(a)), blade,
                bevel=0.01, rot=(0, a, 0), parent=hub)
    # Zusatztanks der C-130H zwischen den Triebwerken (je 5.150 Liter), am Pylon unter dem Flügel
    for s, tag in ((1, 'R'), (-1, 'L')):
        x = 7.45 * s
        loft('Tank' + tag, [((x, 4.45, 1.02), 0.0, 0.0), ((x, 4.05, 1.02), 0.3, 0.3), ((x, 3.3, 1.02), 0.53, 0.53),
                            ((x, 2.3, 1.02), 0.6, 0.6), ((x, -0.6, 1.02), 0.6, 0.6), ((x, -1.9, 1.02), 0.47, 0.47),
                            ((x, -2.75, 1.02), 0.22, 0.22), ((x, -3.05, 1.02), 0.0, 0.0)], skin, segs=18)
        box('Pylon' + tag, (0.14, 2.9, 0.62), (x, 0.55, 1.86), skin, bevel=0.03)

    # Leitwerk: hohe Flosse mit Ansatz auf dem Rücken, Höhenflossen (16 m) am Heckende
    wing('Fin', [((0, -6.6, 2.14), (0, -14.3, 2.14), 0.5), ((0, -9.6, 3.0), (0, -14.45, 3.0), 0.46),
                 ((0, -11.4, 6.0), (0, -14.7, 6.0), 0.34), ((0, -12.5, 8.4), (0, -14.85, 8.4), 0.26),
                 ((0, -12.75, 8.75), (0, -14.85, 8.75), 0.12)], skin, flat=True)

    def stab(name, s):
        wing(name, [((0.0, -11.1, 2.3), (0.0, -14.55, 2.3), 0.42), ((s * 7.7, -12.95, 2.42), (s * 7.7, -14.6, 2.42), 0.2),
                    ((s * 8.0, -13.1, 2.43), (s * 8.0, -14.55, 2.43), 0.1)], skin)
    both(stab, 'Stab')

    # Fahrwerkskästen: in den Rumpf eingeformt, vorne stumpf, hinten spitz zulaufend
    for s, tag in ((1, 'R'), (-1, 'L')):
        loft('Sponson' + tag, [((1.66 * s, 4.75, -1.28), 0.12, 0.2, 2.4), ((1.8 * s, 4.5, -1.3), 0.4, 0.56, 2.4),
                              ((1.9 * s, 4.0, -1.32), 0.55, 0.72, 2.4), ((1.92 * s, -2.4, -1.32), 0.55, 0.72, 2.4),
                              ((1.86 * s, -3.6, -1.26), 0.42, 0.56, 2.4), ((1.72 * s, -4.6, -1.16), 0.14, 0.24, 2.4)],
             belly, segs=20)

    # offene Laderampe: dunkle Öffnung unter dem hochgezogenen Heck, die Rampe hängt fast waagerecht heraus
    zc, rx, ry, _ = fuse_at(-8.85)
    box('Hold', (2.2, 5.6, 0.08), (0, -8.85, zc - ry - 0.02), hold, bevel=0, rot=(-0.37, 0, 0))
    box('Ramp', (2.4, 3.6, 0.12), (0, -8.09, -1.69), belly, bevel=0.02, rot=(0.12, 0, 0))
    empty('Door', (0, -10.6, -2.5))

    # Positionslichter an den Flügelspitzen, rote Blinklichter oben und unten
    sphere('LightR', 0.13, (20.25, 0.7, 2.47), pbr_mat('TransportLightR', (0.04, 0.8, 0.15), rough=0.4, emission=2.0), segs=8)
    sphere('LightL', 0.13, (-20.25, 0.7, 2.47), pbr_mat('TransportLightL', (0.9, 0.05, 0.03), rough=0.4, emission=2.0), segs=8)
    beacon = pbr_mat('TransportBeacon', (1.0, 0.08, 0.04), rough=0.4, emission=2.5)
    sphere('BeaconTop', 0.14, (0, -4.6, 2.2), beacon, segs=10)
    sphere('BeaconBottom', 0.13, (0, 1.5, -2.12), beacon, segs=10)
    parent_all(root)
    return root


# ---------- Fallschirm für den Absprung im Battle Royale (seit 13.12.2026) ----------
# Vorbild ist ein militärischer Flächenfallschirm für den Freifall (Gleitschirm-Form, wie der MC-4 der US-Armee):
# rechteckige Kappe aus 9 Zellen, 8,4 m breit und 3,3 m tief, vorne offen (dort bläst die Luft hinein), im Bogen nach
# unten gewölbt. Die Fangleinen laufen in vier Gurte an den Schultern, auf halber Höhe hängt der Slider (das Tuch,
# das beim Öffnen die Leinen hinabrutscht). Ursprung = Schultern des Springers, die Kappe hängt gut 5 m darüber.
CHUTE_CELLS = 9
CHUTE_SPAN = 8.4
CHUTE_CHORD = 3.3
CHUTE_ARC = 9.0
CHUTE_Z = 5.4
# Profil: (Anteil der Tiefe ab der Vorderkante, Höhe der Oberseite, Höhe der Unterseite) in Metern über der Unterseite
CHUTE_FOIL = ((0.0, 0.2, 0.2), (0.05, 0.38, 0.06), (0.14, 0.47, 0.0), (0.32, 0.5, 0.0), (0.56, 0.4, 0.02),
              (0.8, 0.22, 0.05), (1.0, 0.07, 0.07))


def chute_point(x, f, h):
    """Punkt der Kappe: x = Weg entlang der Spannweite, f = Anteil der Tiefe ab der Vorderkante, h = Höhe über der
    Unterseite (senkrecht zum Bogen)"""
    a = x / CHUTE_ARC
    r = CHUTE_ARC + h
    return (math.sin(a) * r, CHUTE_CHORD * (0.5 - f), CHUTE_Z - CHUTE_ARC + math.cos(a) * r)


def build_chute():
    cloth = mat('ChuteCloth', (0.105, 0.115, 0.06), 0.0, 0.85)
    mouth = mat('ChuteMouth', (0.025, 0.027, 0.018), 0.0, 0.9)
    line = mat('ChuteLine', (0.06, 0.06, 0.055), 0.0, 0.7)
    strap = mat('ChuteStrap', (0.05, 0.055, 0.035), 0.0, 0.8)
    root = empty('Chute')
    w = CHUTE_SPAN / CHUTE_CELLS
    # Querschnitte: an jeder Rippe und in jeder Zellmitte (dort bläht sich das Tuch etwas auf)
    stations = []
    for i in range(CHUTE_CELLS):
        stations.append((-CHUTE_SPAN / 2 + i * w, 0.0))
        stations.append((-CHUTE_SPAN / 2 + (i + 0.5) * w, 1.0))
    stations.append((CHUTE_SPAN / 2, 0.0))
    bm = bmesh.new()
    rings = []
    for x, puff in stations:
        top = [bm.verts.new(chute_point(x, f, ht + puff * 0.07 * ht / 0.5)) for f, ht, hb in CHUTE_FOIL]
        bot = [bm.verts.new(chute_point(x, f, hb - puff * 0.03)) for f, ht, hb in CHUTE_FOIL[1:-1]]
        rings.append(top + bot[::-1])
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _finish('Canopy', bm, cloth, root, (0, 0, CHUTE_Z), 0, 0, 0, True)
    # offene Zellen vorne: dunkle Öffnungen zwischen den Rippen
    for i in range(CHUTE_CELLS):
        x0, x1 = -CHUTE_SPAN / 2 + (i + 0.08) * w, -CHUTE_SPAN / 2 + (i + 0.92) * w
        bm = bmesh.new()
        q = [bm.verts.new(chute_point(x, 0.012, h)) for x, h in ((x0, 0.06), (x1, 0.06), (x1, 0.33), (x0, 0.33))]
        bm.faces.new(list(reversed(q)))
        _finish(f'Mouth{i}', bm, mouth, root, chute_point((x0 + x1) / 2, 0.01, 0.2), 0, 0, 0, False)
    # Fangleinen: von jeder Rippe vier Reihen (A bis D) zu den Verbindungsgliedern oben an den Gurten
    links = {(s, r): (0.24 * s, 0.07 * r, 0.62) for s in (1, -1) for r in (1, -1)}
    parts = []
    for i in range(CHUTE_CELLS + 1):
        x = -CHUTE_SPAN / 2 + i * w
        s = 1 if x > 0 else -1
        for k, f in enumerate((0.1, 0.32, 0.56, 0.82)):
            a = chute_point(x, f, 0.0)
            parts.append(cyl_between(f'Line{i}{k}', a, links[(s if x != 0 else 1, 1 if k < 2 else -1)], 0.011, 0.011, line, segs=4, bevel=0))
    # Steuerleinen von der Hinterkante zu den hinteren Gurten
    for x in (-CHUTE_SPAN / 2, -CHUTE_SPAN / 2 + w, CHUTE_SPAN / 2 - w, CHUTE_SPAN / 2):
        s = 1 if x > 0 else -1
        parts.append(cyl_between(f'Brake{x:.1f}', chute_point(x, 1.0, 0.0), links[(s, -1)], 0.01, 0.01, line, segs=4, bevel=0))
    join_meshes(parts, 'Lines', parent=root)
    # Gurte von den Schultern hinauf, Slider auf halber Höhe
    straps = [box(f'Riser{s}{r}', (0.045, 0.02, 0.62), (0.22 * s, 0.065 * r, 0.31), strap, bevel=0) for s in (1, -1) for r in (1, -1)]
    join_meshes(straps, 'Risers', parent=root)
    box('Slider', (0.72, 0.62, 0.012), (0, 0, 1.25), cloth, bevel=0)
    parent_all(root)
    return root


FLUGGERAETE = [
    ('jet', build_jet, (0.9, 1.0, 0.55)),
    ('bomber', build_bomber, (0.8, 1.0, 0.9)),
    ('atombombe', build_atombombe, (1.0, 0.5, 0.35)),
    ('drohne', build_drohne, (0.8, 1.0, 0.5)),
    ('heli', build_heli, (0.85, 1.0, 0.45)),
    ('transport', build_transport, (0.85, 1.0, 0.5)),
    ('chute', build_chute, (0.9, 1.0, 0.25)),
]
