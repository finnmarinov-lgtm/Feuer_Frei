"""Fahrzeuge auf den Karten: Kampfpanzer für die Insel (Battle Royale und Training, Finns Wunsch vom 11.12.2026).
Vorne = +Y, oben = +Z, Einheit Meter.

Seit 14.12.2026 nach dem Vorbild des Leopard 2A6 (Finn: „Der Panzer soll auch realistischer sein, also die Ketten
sollen sich richtig drehen“; vorher ein Panzer ohne Vorbild mit sechs Laufrollen und starren Ketten aus Kästen):
- Wanne 7,64 m lang, 3,7 m breit über den Schürzen, Bodenfreiheit 0,54 m, fast waagerechte obere Bugplatte,
  Fahrerluke vorne rechts, Motordeck mit Lüftungsgittern, hinten zwei Auslassgitter
- je Seite sieben Laufrollen (Doppelrollen mit Gummi, 70 cm), vier Stützrollen, Leitrad vorne, Antriebsrad
  hinten, Kette 63,5 cm breit mit Gummipolstern, Führungszähnen und 18,4 cm Teilung
- Seitenschürzen: vorne die dicken Panzerplatten der A5/A6, dahinter dünnere, unten Gummilappen
- Turm mit der keilförmigen Zusatzpanzerung vorne („Pfeilspitze“), Kanone 120 mm L55 mit Wärmeschutz und
  Rauchabsauger, Zielgerät des Richtschützen (EMES 15) vorne rechts, Rundblickperiskop des Kommandanten,
  Kommandanten- und Ladeschützenluke, MG an der Ladeschützenluke, je Seite acht Nebelwurfbecher, Korb hinten
- einfarbig grün und matt (wie die Leopard 2A6 einiger Länder, ohne Tarnmuster)

Alle Teile ohne Textur (Farbe je Ecke, im Spiel ein Zeichenaufruf pro beweglichem Teil, siehe game/tank.js).
Beweglich bleiben der Turm ('Turret', dreht um die Hochachse) und darin die Kanone ('Gun', hebt und senkt sich,
mit der Mündung 'Muzzle'). 'Smoke' ist die Stelle für Rauch, wenn er beschädigt ist.
Laufwerk: Ein Kettenglied und die Räder sind Vorlagen im Ursprung ('TplLink': längs Y, außen +Z; 'TplRoad',
'TplIdler', 'TplSprocket': Achse X). Wo die Räder der rechten Seite sitzen, sagen Platzhalter ('GearRoad0' bis
'GearRoad6', 'GearIdler', 'GearSprocket', 'GearReturn0' bis 'GearReturn3', Größe = Radius). Das Spiel legt die
Kette um diese Räder, baut beide Seiten daraus und lässt Kettenglieder und Räder mit der Fahrt laufen. Die
Stützrollen sind fest in der Wanne (hinter den Schürzen sieht man sie nicht drehen).
"""
import math
import bmesh
from mathutils import Vector
from lib import _finish, mat, box, cyl, cyl_between, empty, parent_all, profile, join_meshes

# Laufwerk (rechte Seite; links gespiegelt): Mitte der Kette, Laufrollen, Leitrad, Antriebsrad, Stützrollen
TX = 1.39
ROAD_R, ROAD_Z = 0.35, 0.44
ROAD_Y = [-2.37 + k * 0.79 for k in range(7)]
IDLER = (3.22, 0.64, 0.31)
SPROCKET = (-3.3, 0.7, 0.33)
RET_R, RET_Z = 0.11, 0.99
RET_Y = (-1.95, -0.65, 0.65, 1.95)


def solid(name, pts, material, bevel=0.0):
    """konvexer Körper aus Eckpunkten (Keile, schräge Kästen), ebene Flächen"""
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    res = bmesh.ops.convex_hull(bm, input=bm.verts[:])
    loose = [v for v in res.get('geom_interior', []) + res.get('geom_unused', []) if isinstance(v, bmesh.types.BMVert)]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1), verts=bm.verts[:], edges=bm.edges[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    center = sum((Vector(p) for p in pts), Vector()) / len(pts)
    return _finish(name, bm, material, None, center, bevel, 2, 35, False)


def mark(name, loc, r):
    """Platzhalter für ein Rad: Ort und Radius (als Größe)"""
    o = empty(name, loc)
    o.scale = (r, r, r)
    return o


def bolt(name, size, x, y, z, a, material):
    """kleiner viereckiger Bolzenkopf auf einer Radscheibe (Achse X), zur Mitte ausgerichtet"""
    return box(name, (0.03, size, size), (x, y, z), material, bevel=0, rot=(a, 0, 0))


def ring_of(n, r, fn, phase=0.0):
    """n Teile im Kreis um die X-Achse: fn(k, y, z, Winkel)"""
    out = []
    for k in range(n):
        a = phase + 2 * math.pi * k / n
        out.append(fn(k, r * math.cos(a), r * math.sin(a), a))
    return out


# ---------- Vorlagen des Laufwerks (Achse X, Mitte im Ursprung, für beide Seiten gleich) ----------
def tpl_road(green, green_dark, rubber, steel):
    """Laufrolle: zwei Scheiben mit Gummireifen, dazwischen der Spalt für die Führungszähne, außen Nabe mit
    Bolzen und ein Kranz Schrauben, mit denen der Reifen sitzt"""
    p = []
    for s in (-1, 1):
        cx = s * 0.145
        p.append(cyl(f'RoadTyre{s}', ROAD_R, 0.2, (cx, 0, 0), rubber, axis='X', segs=22, bevel=0.012, bsegs=1))
        p.append(cyl(f'RoadDisc{s}', 0.285, 0.21, (cx, 0, 0), green, axis='X', segs=22, bevel=0.01, bsegs=1))
        p.append(cyl(f'RoadHub{s}', 0.12, 0.25, (s * 0.135, 0, 0), green_dark, axis='X', segs=12, bevel=0.01, bsegs=1))
        p += ring_of(6, 0.08, lambda k, y, z, a: bolt(f'RoadBolt{s}{k}', 0.032, s * 0.26, y, z, a, steel))
        p += ring_of(10, 0.235, lambda k, y, z, a: bolt(f'RoadScrew{s}{k}', 0.03, s * 0.25, y, z, a, green_dark))
    return join_meshes(p, 'TplRoad')


def tpl_idler(green, green_dark, steel):
    """Leitrad: Doppelscheibe ohne Gummi, mit sechs Löchern"""
    r = IDLER[2]
    p = []
    for s in (-1, 1):
        cx = s * 0.145
        p.append(cyl(f'IdlerRim{s}', r, 0.2, (cx, 0, 0), steel, axis='X', segs=22, bevel=0.012, bsegs=1))
        p.append(cyl(f'IdlerDisc{s}', r - 0.05, 0.21, (cx, 0, 0), green, axis='X', segs=22, bevel=0.01, bsegs=1))
        p.append(cyl(f'IdlerHub{s}', 0.1, 0.25, (s * 0.135, 0, 0), green_dark, axis='X', segs=12, bevel=0.01, bsegs=1))
        p += ring_of(6, 0.165, lambda k, y, z, a: cyl(f'IdlerHole{s}{k}', 0.055, 0.012, (s * 0.252, y, z), green_dark, axis='X', segs=8, bevel=0))
        p += ring_of(6, 0.065, lambda k, y, z, a: bolt(f'IdlerBolt{s}{k}', 0.028, s * 0.26, y, z, a, steel))
    return join_meshes(p, 'TplIdler')


def tpl_sprocket(green, green_dark, steel):
    """Antriebsrad: zwei Zahnkränze (je 12 Zähne) auf einer Nabe, die Zähne greifen unter die Kette"""
    p = [cyl('SprocketHub', 0.2, 0.46, (0, 0, 0), green, axis='X', segs=16, bevel=0.01, bsegs=1)]
    for s in (-1, 1):
        cx = s * 0.17
        p.append(cyl(f'SprocketRing{s}', 0.27, 0.09, (cx, 0, 0), steel, axis='X', segs=24, bevel=0.008, bsegs=1))
        p += ring_of(12, 0.29, lambda k, y, z, a: box(f'SprocketTooth{s}{k}', (0.08, 0.075, 0.07), (cx, y, z), steel,
                                                      bevel=0, rot=(a - math.pi / 2, 0, 0)))
        p.append(cyl(f'SprocketCap{s}', 0.13, 0.06, (s * 0.25, 0, 0), green_dark, axis='X', segs=12, bevel=0.01, bsegs=1))
        p += ring_of(8, 0.095, lambda k, y, z, a: bolt(f'SprocketBolt{s}{k}', 0.026, s * 0.285, y, z, a, steel))
    return join_meshes(p, 'TplSprocket')


def tpl_link(track, rubber, steel):
    """Kettenglied (Teilung 18,4 cm wie beim Leopard 2): Platte, außen zwei Gummipolster, an den Rändern die
    Verbinder, innen in der Mitte der Führungszahn (läuft zwischen den Doppelrollen). Ohne Fasen, es sind viele."""
    p = [
        box('LinkBody', (0.6, 0.15, 0.05), (0, 0, 0), track, bevel=0),
        box('LinkPadL', (0.23, 0.125, 0.028), (-0.17, 0, 0.038), rubber, bevel=0),
        box('LinkPadR', (0.23, 0.125, 0.028), (0.17, 0, 0.038), rubber, bevel=0),
        box('LinkEndL', (0.045, 0.17, 0.066), (-0.295, 0, 0), steel, bevel=0),
        box('LinkEndR', (0.045, 0.17, 0.066), (0.295, 0, 0), steel, bevel=0),
        box('LinkHorn', (0.055, 0.1, 0.08), (0, 0, -0.06), steel, bevel=0),
    ]
    return join_meshes(p, 'TplLink')


def build_panzer():
    # einfarbig grün und matt; Kette, Gummi und Gitter dunkel
    green = mat('TankGreen', (0.095, 0.11, 0.068), 0.1, 0.72)
    green_dark = mat('TankGreenDark', (0.058, 0.068, 0.044), 0.1, 0.75)
    # Kette und Stahlteile nur wenig metallisch: sonst spiegeln sie den Himmel und wirken bläulich hell
    steel = mat('TankSteel', (0.06, 0.056, 0.05), 0.45, 0.58)
    track = mat('TankTrack', (0.042, 0.038, 0.033), 0.3, 0.72)
    rubber = mat('TankRubber', (0.016, 0.016, 0.016), 0.0, 0.88)
    glass = mat('TankGlass', (0.03, 0.05, 0.05), 0.9, 0.08)
    lamp = mat('TankLamp', (0.55, 0.52, 0.42), 0.3, 0.3)
    grille = mat('TankGrille', (0.018, 0.02, 0.016), 0.3, 0.85)
    root = empty('Panzer')

    # ---------- Wanne ----------
    # unten zwischen den Ketten: vorne die steile untere Bugplatte, hinten angeschrägt
    profile('HullLower', [(-3.48, 0.54), (3.18, 0.54), (3.86, 1.04), (3.86, 1.2), (-3.78, 1.2), (-3.78, 0.8)], 2.1,
            green_dark, bevel=0.02)
    # oben über die ganze Breite (über den Ketten): fast waagerechte obere Bugplatte, Dach, Motordeck
    profile('HullUpper', [(-3.78, 1.2), (3.86, 1.2), (3.86, 1.27), (2.0, 1.56), (-3.56, 1.56), (-3.78, 1.44)], 3.44,
            green, bevel=0.025)
    slope = math.atan2(0.29, 1.86)

    def zg(y):
        """Höhe der oberen Bugplatte bei y"""
        return 1.56 - (y - 2.0) * 0.29 / 1.86

    # Fahrerluke vorne rechts (beim Leopard 2 sitzt der Fahrer rechts vorne), davor drei Winkelspiegel
    box('DriverHatch', (0.62, 0.66, 0.05), (0.62, 2.55, zg(2.55) + 0.02), green_dark, bevel=0.012, rot=(-slope, 0, 0))
    for k, dx in enumerate((-0.2, 0.0, 0.2)):
        box(f'DriverPeri{k}', (0.15, 0.08, 0.08), (0.62 + dx, 2.98, zg(2.98) + 0.035), glass, bevel=0.005, rot=(-slope, 0, 0))
    # Scheinwerfer in Schutzbügeln an den vorderen Ecken, Abschlepphaken vorne und hinten
    for s in (-1, 1):
        x = 1.42 * s
        box(f'LightBox{s}', (0.32, 0.2, 0.18), (x, 3.62, zg(3.62) + 0.1), green_dark, bevel=0.015)
        for k, dx in enumerate((-0.07, 0.07)):
            cyl(f'Light{s}{k}', 0.055, 0.03, (x + dx, 3.73, zg(3.62) + 0.11), lamp, axis='Y', segs=12, bevel=0)
        for k, dx in enumerate((-0.2, 0.2)):
            cyl_between(f'LightGuard{s}{k}', (x + dx, 3.8, zg(3.8)), (x + dx, 3.8, zg(3.8) + 0.3), 0.018, 0.018, steel, segs=6, bevel=0)
        cyl_between(f'LightGuardTop{s}', (x - 0.2, 3.8, zg(3.8) + 0.3), (x + 0.2, 3.8, zg(3.8) + 0.3), 0.018, 0.018, steel, segs=6, bevel=0)
        box(f'Hook{s}', (0.12, 0.22, 0.14), (0.75 * s, 3.58, 0.82), steel, bevel=0.012)
        box(f'HookB{s}', (0.12, 0.2, 0.14), (0.7 * s, -3.82, 0.92), steel, bevel=0.012)
    # Motordeck: zwei große Lüftungsgitter mit Lamellen, hinten zwei Auslassgitter, Rücklichter
    for s in (-1, 1):
        box(f'DeckGrille{s}', (1.2, 1.7, 0.02), (0.72 * s, -2.6, 1.565), grille, bevel=0.003)
        for k in range(8):
            box(f'DeckSlat{s}{k}', (1.16, 0.06, 0.022), (0.72 * s, -1.86 - k * 0.21, 1.578), green_dark, bevel=0)
        box(f'RearGrille{s}', (0.95, 0.03, 0.18), (1.0 * s, -3.795, 1.32), grille, bevel=0.003)
        for k in range(3):
            box(f'RearSlat{s}{k}', (0.93, 0.03, 0.025), (1.0 * s, -3.81, 1.26 + k * 0.06), green_dark, bevel=0)
        box(f'RearLight{s}', (0.14, 0.05, 0.08), (1.58 * s, -3.8, 1.38), lamp, bevel=0.005)
    # Werkzeug an den Seiten über den Ketten
    for s in (-1, 1):
        box(f'Tools{s}', (0.1, 1.4, 0.06), (1.6 * s, 0.6, 1.59), steel, bevel=0.01)
    # Schwingarme der Laufrollen (Drehstabfederung), von der Wanne schräg nach hinten zur Nabe
    for s in (-1, 1):
        for k, y in enumerate(ROAD_Y):
            cyl_between(f'Arm{s}{k}', (s * 1.0, y + 0.32, 0.66), (s * 1.2, y, ROAD_Z), 0.055, 0.055, green_dark, segs=8, bevel=0)
    # Stützrollen (fest): zwei kleine Rollen auf einer dünnen Achse aus der Wanne
    for s in (-1, 1):
        for k, y in enumerate(RET_Y):
            for h in (-1, 1):
                cyl(f'Ret{s}{k}{h}', RET_R, 0.12, (s * TX + h * 0.1, y, RET_Z), rubber, axis='X', segs=14, bevel=0.008, bsegs=1)
            cyl(f'RetAxle{s}{k}', 0.03, 0.42, (s * (TX - 0.12), y, RET_Z), steel, axis='X', segs=8, bevel=0)
    # Seitenschürzen: vorne die dicken Panzerplatten der A5/A6, dahinter dünnere, unten Gummilappen, Fugen
    for s in (-1, 1):
        profile(f'SkirtFront{s}', [(1.0, 0.56), (3.12, 0.56), (3.62, 0.96), (3.62, 1.24), (1.0, 1.24)], 0.12, green,
                offset=1.79 * s, bevel=0.015)
        profile(f'SkirtRear{s}', [(-3.62, 0.62), (1.0, 0.62), (1.0, 1.24), (-3.62, 1.24)], 0.05, green,
                offset=1.755 * s, bevel=0.008)
        box(f'FlapFront{s}', (0.03, 2.1, 0.07), (1.79 * s, 2.06, 0.525), rubber, bevel=0)
        box(f'FlapRear{s}', (0.03, 4.6, 0.08), (1.755 * s, -1.32, 0.58), rubber, bevel=0)
        for k, y in enumerate((1.72, 2.44)):
            box(f'SeamF{s}{k}', (0.012, 0.025, 0.66), (1.851 * s, y, 0.9), green_dark, bevel=0)
        for k, y in enumerate((0.1, -0.85, -1.8, -2.75)):
            box(f'SeamR{s}{k}', (0.012, 0.025, 0.6), (1.781 * s, y, 0.93), green_dark, bevel=0)

    # ---------- Laufwerk: Platzhalter (rechte Seite) und Vorlagen ----------
    for k, y in enumerate(ROAD_Y):
        mark(f'GearRoad{k}', (TX, y, ROAD_Z), ROAD_R)
    mark('GearIdler', (TX, IDLER[0], IDLER[1]), IDLER[2])
    mark('GearSprocket', (TX, SPROCKET[0], SPROCKET[1]), SPROCKET[2])
    for k, y in enumerate(RET_Y):
        mark(f'GearReturn{k}', (TX, y, RET_Z), RET_R)
    tpl_road(green, green_dark, rubber, steel)
    tpl_idler(green, green_dark, steel)
    tpl_sprocket(green, green_dark, steel)
    tpl_link(track, rubber, steel)

    # ---------- Turm ----------
    turret = empty('Turret', (0, 0.0, 1.56))
    tp = []
    # Grundturm: fast senkrechte Seiten, unten eingezogen, hinten der lange Überhang
    body = []
    for s in (-1, 1):
        body += [(1.45 * s, 1.5, 2.45), (1.55 * s, -1.0, 2.45), (1.5 * s, -2.5, 2.45),
                 (1.6 * s, 1.52, 1.86), (1.65 * s, -1.0, 1.86), (1.6 * s, -2.55, 1.86),
                 (1.15 * s, 1.36, 1.62), (1.22 * s, -2.3, 1.62)]
    tp.append(solid('TurretBody', body, green, bevel=0.02))
    # keilförmige Zusatzpanzerung vorne links und rechts der Kanone (A5/A6), von oben eine Pfeilspitze
    for s in (-1, 1):
        tp.append(solid(f'Wedge{s}', [(0.46 * s, 2.78, 1.72), (0.46 * s, 2.56, 2.27), (0.46 * s, 1.45, 1.7),
                                      (0.46 * s, 1.45, 2.45), (1.63 * s, 1.5, 1.82), (1.53 * s, 1.45, 2.45)], green, bevel=0.015))
    tp.append(cyl('TurretRing', 1.2, 0.1, (0, 0.0, 1.6), green_dark, axis='Z', segs=32, bevel=0.01))
    # Zielgerät des Richtschützen (EMES 15) vorne rechts: gepanzerter Kasten, vorne schräg mit Glas
    tp.append(solid('Emes', [(0.55, 1.42, 2.44), (1.12, 1.42, 2.44), (0.55, 0.72, 2.44), (1.12, 0.72, 2.44),
                             (0.55, 1.18, 2.84), (1.12, 1.18, 2.84), (0.55, 0.72, 2.84), (1.12, 0.72, 2.84)], green, bevel=0.012))
    tilt = math.atan2(0.24, 0.4)
    tp.append(box('EmesGlass', (0.4, 0.03, 0.2), (0.835, 1.315, 2.645), glass, bevel=0.004, rot=(tilt, 0, 0)))
    # Rundblickperiskop des Kommandanten dahinter, Kommandantenluke rechts, Ladeschützenluke links
    tp.append(cyl('PeriBase', 0.19, 0.22, (0.38, 0.42, 2.55), green, axis='Z', segs=18, bevel=0.01))
    tp.append(box('PeriHead', (0.32, 0.4, 0.28), (0.38, 0.42, 2.8), green, bevel=0.02))
    tp.append(box('PeriGlass', (0.22, 0.03, 0.13), (0.38, 0.625, 2.82), glass, bevel=0.003))
    tp.append(cyl('CmdRing', 0.42, 0.12, (0.86, -0.38, 2.5), green, axis='Z', segs=24, bevel=0.012))
    tp.append(cyl('CmdHatch', 0.36, 0.06, (0.86, -0.38, 2.58), green_dark, axis='Z', segs=24, bevel=0.01))
    for k in range(7):
        a = math.radians(15 + k * 25)
        tp.append(box(f'CmdPeri{k}', (0.1, 0.07, 0.07), (0.86 + 0.43 * math.cos(a), -0.38 + 0.43 * math.sin(a), 2.52), glass,
                      bevel=0.004, rot=(0, 0, a - math.pi / 2)))
    tp.append(cyl('LoaderRing', 0.38, 0.1, (-0.76, -0.3, 2.49), green, axis='Z', segs=22, bevel=0.01))
    tp.append(cyl('LoaderHatch', 0.33, 0.05, (-0.76, -0.3, 2.56), green_dark, axis='Z', segs=22, bevel=0.01))
    # MG an der Ladeschützenluke
    tp.append(cyl_between('MgPost', (-0.76, 0.12, 2.45), (-0.76, 0.12, 2.7), 0.03, 0.03, steel, segs=8, bevel=0))
    tp.append(box('MgBody', (0.09, 0.62, 0.12), (-0.76, 0.32, 2.75), steel, bevel=0.01))
    tp.append(cyl('MgBarrel', 0.02, 0.62, (-0.76, 0.93, 2.77), steel, axis='Y', segs=8, bevel=0))
    tp.append(box('MgAmmo', (0.12, 0.2, 0.14), (-0.66, 0.3, 2.66), green_dark, bevel=0.01))
    # je Seite acht Nebelwurfbecher in zwei Reihen auf einer Platte, dahinter Staukästen; hinten der Korb
    for s in (-1, 1):
        tp.append(box(f'SmokePlate{s}', (0.06, 0.86, 0.44), (1.665 * s, -1.2, 2.14), green_dark, bevel=0.01))
        for row in range(2):
            for k in range(4):
                y, z = -0.9 - k * 0.2, 2.03 + row * 0.22
                tp.append(cyl_between(f'SmokeTube{s}{row}{k}', (1.68 * s, y, z), (1.93 * s, y + 0.06, z + 0.09), 0.055, 0.055,
                                      green, segs=10, bevel=0))
        tp.append(box(f'SideBox{s}', (0.16, 0.86, 0.46), (1.71 * s, -2.08, 2.13), green, bevel=0.015))
    tp.append(box('Basket', (2.3, 0.42, 0.36), (0, -2.76, 2.06), green_dark, bevel=0.02))
    # Windmesser und zwei Antennen hinten auf dem Dach
    tp.append(cyl_between('WindMast', (0.0, -1.95, 2.45), (0.0, -1.95, 2.95), 0.018, 0.018, steel, segs=6, bevel=0))
    tp.append(box('WindSensor', (0.08, 0.08, 0.1), (0.0, -1.95, 3.0), steel, bevel=0.005))
    for s in (-1, 1):
        tp.append(cyl_between(f'Antenna{s}', (1.1 * s, -2.25, 2.45), (1.16 * s, -2.35, 4.3), 0.016, 0.006, steel, segs=6, bevel=0))
        tp.append(cyl(f'AntennaBase{s}', 0.06, 0.12, (1.1 * s, -2.25, 2.5), steel, axis='Z', segs=10, bevel=0))
    join_meshes(tp, 'TurretMesh', parent=turret)

    # ---------- Kanone 120 mm L55 (hebt und senkt sich im Turm) ----------
    gun = empty('Gun', (0, 1.9, 1.97), parent=turret)
    gp = [
        box('Mantlet', (0.86, 0.95, 0.5), (0, 2.12, 1.97), green, bevel=0.03),
        cyl('Sleeve', 0.11, 1.5, (0, 3.32, 1.97), green, axis='Y', segs=20, bevel=0.01),
        cyl('Evacuator', 0.155, 0.62, (0, 4.38, 1.97), green, axis='Y', segs=20, bevel=0.02),
        cyl('SleeveB', 0.1, 1.7, (0, 5.54, 1.97), green, axis='Y', r2=0.094, segs=20, bevel=0.01),
        cyl('MuzzleEnd', 0.088, 0.58, (0, 6.68, 1.97), green_dark, axis='Y', segs=18, bevel=0.01),
        box('Mrs', (0.07, 0.12, 0.06), (0, 6.75, 2.08), steel, bevel=0.005),
    ]
    # Ringe an den Stößen des Wärmeschutzes
    for k, y in enumerate((3.0, 3.6, 5.05, 5.7)):
        gp.append(cyl(f'SleeveRing{k}', 0.118 if y < 4 else 0.106, 0.04, (0, y, 1.97), green_dark, axis='Y', segs=20, bevel=0))
    join_meshes(gp, 'GunMesh', parent=gun)
    empty('Muzzle', (0, 6.98, 1.97), parent=gun)

    empty('Smoke', (0, -3.0, 1.62))
    parent_all(root)
    return root


# Aufruf in build_models.py: (Name, Baufunktion, Blickrichtung der Vorschau)
FAHRZEUGE = [
    ('panzer', build_panzer, (0.85, 1.0, 0.5)),
]
