"""Fluggeräte für die Abschussserien: F-22 (Luftschlag, siehe f22.py), C-130 (Absprung, siehe hercules.py), Bomber (nach der B-52, den
man selbst fliegt, siehe bomber.py), Kampfhubschrauber (siehe apache.py), Atombombe mit Fallschirm und Spähdrohne. Vorne = +Y, oben = +Z, Einheit Meter.

Alle Teile ohne Textur: Im Spiel werden sie zu einem einzigen Zeichenaufruf zusammengefasst (Farbe je
Ecke, siehe flattenParts in src/engine/merge.js), nur bewegliche Teile bleiben für sich.
"""
import math
import bmesh
from mathutils import Vector
from lib import (_finish, mat, pbr_mat, box, cyl, cyl_between, sphere, torus, empty, loft, parent_all,
                 join_meshes)
from f22 import build_f22
from hercules import build_transport
from bomber import build_bomber
from apache import build_heli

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
    ('f22', build_f22, (0.8, 1.0, 0.75)),
    ('bomber', build_bomber, (0.8, 1.0, 0.9)),
    ('atombombe', build_atombombe, (1.0, 0.5, 0.35)),
    ('drohne', build_drohne, (0.8, 1.0, 0.5)),
    ('heli', build_heli, (0.85, 1.0, 0.45)),
    ('transport', build_transport, (0.85, 1.0, 0.5)),
    ('chute', build_chute, (0.9, 1.0, 0.25)),
]
