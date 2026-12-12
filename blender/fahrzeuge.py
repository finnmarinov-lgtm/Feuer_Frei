"""Fahrzeuge auf den Karten: Kampfpanzer für die Insel (Battle Royale und Training, Finns Wunsch vom 11.12.2026).
Vorne = +Y, oben = +Z, Einheit Meter. Kein Nachbau eines echten Panzers, nur die übliche Bauart: Wanne mit
schräger Bugplatte, Ketten mit sechs Laufrollen unter Seitenschürzen, kantiger Turm mit Kommandantenkuppel.

Alle Teile ohne Textur (Farbe je Ecke, im Spiel ein Zeichenaufruf pro beweglichem Teil, siehe game/tank.js).
Beweglich bleiben der Turm ('Turret', dreht um die Hochachse) und darin die Kanone ('Gun', hebt und senkt sich,
mit der Mündung 'Muzzle'). 'Smoke' ist die Stelle für Rauch, wenn er beschädigt ist.
"""
import math
from lib import mat, box, cyl, cyl_between, sphere, empty, parent_all, profile, join_meshes


def build_panzer():
    olive = mat('TankOlive', (0.12, 0.135, 0.075), 0.15, 0.68)
    olive_dark = mat('TankOliveDark', (0.075, 0.085, 0.05), 0.15, 0.72)
    track = mat('TankTrack', (0.028, 0.027, 0.025), 0.55, 0.62)
    rubber = mat('TankRubber', (0.018, 0.018, 0.018), 0.0, 0.85)
    metal = mat('TankMetal', (0.09, 0.09, 0.085), 0.8, 0.45)
    glass = mat('TankGlass', (0.03, 0.05, 0.05), 0.9, 0.08)
    lamp = mat('TankLamp', (0.55, 0.52, 0.42), 0.3, 0.3)
    root = empty('Panzer')

    # ---------- Wanne ----------
    # unten zwischen den Ketten, vorne und hinten angeschrägt
    profile('HullLower', [(-3.35, 0.42), (3.05, 0.42), (3.7, 0.98), (-3.62, 0.98)], 2.28, olive_dark, bevel=0.02)
    # oben über die ganze Breite (deckt die Ketten), vorne die schräge Bugplatte
    profile('HullUpper', [(-3.62, 0.98), (3.7, 0.98), (3.62, 1.08), (2.25, 1.47), (-3.48, 1.5), (-3.62, 1.36)], 3.52, olive, bevel=0.03)
    # Fahrerluke vorne links, Sichtblöcke davor
    cyl('DriverHatch', 0.3, 0.06, (-0.55, 2.0, 1.54), olive_dark, axis='Z', segs=16, bevel=0.01)
    for k, dx in enumerate((-0.2, 0.0, 0.2)):
        box(f'DriverPeri{k}', (0.14, 0.08, 0.07), (-0.55 + dx, 2.32, 1.53), glass, bevel=0.005)
    # Motordeck hinten: Lüftungsgitter, Auspuff, Kisten
    for k in range(4):
        box(f'Grille{k}', (2.2, 0.16, 0.03), (0, -1.75 - k * 0.38, 1.515), olive_dark, bevel=0.004)
    box('ExhaustL', (0.5, 0.12, 0.3), (-1.1, -3.6, 1.18), metal, bevel=0.01)
    box('ExhaustR', (0.5, 0.12, 0.3), (1.1, -3.6, 1.18), metal, bevel=0.01)
    box('StowL', (0.6, 1.3, 0.2), (-1.38, -2.75, 1.59), olive_dark, bevel=0.02)
    box('StowR', (0.6, 1.3, 0.2), (1.38, -2.75, 1.59), olive_dark, bevel=0.02)
    box('Tools', (0.12, 1.6, 0.08), (1.45, 0.6, 1.53), metal, bevel=0.01)
    # Scheinwerfer und Abschlepphaken vorne
    for s in (-1, 1):
        cyl(f'Light{s}', 0.11, 0.12, (1.35 * s, 3.3, 1.17), lamp, axis='Y', segs=12, bevel=0.005)
        cyl(f'LightBox{s}', 0.14, 0.1, (1.35 * s, 3.2, 1.17), olive_dark, axis='Y', segs=12, bevel=0.005)
        # halb in der schrägen unteren Platte (vorne liegt sie in dieser Höhe bei 3,28 m, hinten bei -3,45 m)
        box(f'Hook{s}', (0.12, 0.25, 0.12), (0.75 * s, 3.38, 0.62), metal, bevel=0.01)
        box(f'HookB{s}', (0.12, 0.25, 0.12), (0.75 * s, -3.55, 0.62), metal, bevel=0.01)

    # ---------- Ketten und Laufwerk ----------
    for s, tag in ((1, 'R'), (-1, 'L')):
        x = 1.47 * s
        parts = []
        # Kette unten und oben, vorne Leitrad, hinten Antriebsrad (die Kette liegt außen herum)
        parts.append(box(f'TrackBottom{tag}', (0.64, 6.3, 0.12), (x, 0.0, 0.06), track, bevel=0.01))
        parts.append(box(f'TrackTop{tag}', (0.64, 6.55, 0.1), (x, -0.05, 0.95), track, bevel=0.01))
        parts.append(cyl(f'TrackFront{tag}', 0.47, 0.64, (x, 3.18, 0.5), track, axis='X', segs=20, bevel=0.01))
        parts.append(cyl(f'TrackBack{tag}', 0.46, 0.64, (x, -3.24, 0.5), track, axis='X', segs=20, bevel=0.01))
        # Kettenglieder als Querrippen unten (fürs Auge, damit die Kette nicht wie ein Band aussieht)
        for k in range(16):
            parts.append(box(f'Cleat{tag}{k}', (0.66, 0.09, 0.04), (x, -2.9 + k * 0.39, 0.0), track, bevel=0))
        join_meshes(parts, f'Track{tag}')
        wheels = []
        for k in range(6):
            y = -2.45 + k * 0.98
            wheels.append(cyl(f'Wheel{tag}{k}', 0.35, 0.5, (x, y, 0.42), rubber, axis='X', segs=18, bevel=0.01))
            wheels.append(cyl(f'Hub{tag}{k}', 0.25, 0.54, (x, y, 0.42), olive_dark, axis='X', segs=14, bevel=0.01))
        wheels.append(cyl(f'Idler{tag}', 0.36, 0.56, (x, 3.18, 0.5), olive_dark, axis='X', segs=16, bevel=0.01))
        wheels.append(cyl(f'Sprocket{tag}', 0.36, 0.56, (x, -3.24, 0.5), olive_dark, axis='X', segs=16, bevel=0.01))
        join_meshes(wheels, f'Wheels{tag}')
        # Seitenschürze: deckt die obere Hälfte der Rollen, vorne leicht angeschrägt
        profile(f'Skirt{tag}', [(-3.3, 0.58), (2.85, 0.58), (3.3, 0.98), (3.3, 1.08), (-3.3, 1.08)], 0.07, olive,
                offset=1.82 * s, bevel=0.008)

    # ---------- Turm ----------
    turret = empty('Turret', (0, 0.0, 1.5))
    tparts = []
    # Turmkörper: vorne keilförmig, hinten der Überhang (Bürzel)
    tparts.append(profile('TurretBody', [(-1.95, 1.62), (-1.65, 1.5), (1.3, 1.5), (1.95, 1.78), (1.55, 2.28), (-1.6, 2.3), (-2.0, 2.05)],
                          2.55, olive, bevel=0.035))
    # schräge Wangenpanzer links und rechts der Kanone
    for s in (-1, 1):
        tparts.append(profile(f'Cheek{s}', [(0.6, 1.55), (1.95, 1.8), (1.6, 2.22), (0.6, 2.2)], 0.38, olive,
                              offset=1.42 * s, bevel=0.02))
    tparts.append(cyl('TurretRing', 1.25, 0.12, (0, 0.0, 1.53), olive_dark, axis='Z', segs=28, bevel=0.01))
    # Kommandantenkuppel mit Luke, Winkelspiegeln und MG
    tparts.append(cyl('Cupola', 0.38, 0.22, (0.62, -0.35, 2.4), olive, axis='Z', segs=20, bevel=0.015))
    tparts.append(cyl('CupolaHatch', 0.33, 0.06, (0.62, -0.35, 2.54), olive_dark, axis='Z', segs=20, bevel=0.01))
    for k in range(5):
        a = math.pi / 2 + (k - 2) * 0.55
        tparts.append(box(f'CupolaPeri{k}', (0.1, 0.07, 0.07), (0.62 + math.cos(a) * 0.37, -0.35 + math.sin(a) * 0.37, 2.43), glass, bevel=0.004))
    tparts.append(cyl_between('MgPost', (0.25, -0.1, 2.32), (0.25, -0.1, 2.62), 0.035, 0.035, metal, segs=8, bevel=0))
    tparts.append(box('MgBody', (0.1, 0.55, 0.12), (0.25, 0.1, 2.66), metal, bevel=0.01))
    tparts.append(cyl('MgBarrel', 0.022, 0.7, (0.25, 0.7, 2.67), metal, axis='Y', segs=8, bevel=0))
    # Ladeschützenluke, Zielfernrohr des Richtschützen, Nebelwerfer, Antenne, Korb hinten
    tparts.append(cyl('LoaderHatch', 0.3, 0.05, (-0.6, -0.2, 2.33), olive_dark, axis='Z', segs=16, bevel=0.01))
    tparts.append(box('SightHead', (0.36, 0.42, 0.3), (-0.75, 1.0, 2.42), olive_dark, bevel=0.03))
    tparts.append(box('SightGlass', (0.28, 0.03, 0.18), (-0.75, 1.22, 2.44), glass, bevel=0.004))
    for s in (-1, 1):
        for k in range(3):
            tparts.append(cyl(f'Smoke{s}{k}', 0.06, 0.28, (1.32 * s + 0.08 * s, 0.85 - k * 0.15, 2.05 + k * 0.03), olive_dark,
                              axis='Y', r2=0.065, segs=10, bevel=0))
    tparts.append(cyl_between('Antenna', (-0.85, -1.55, 2.3), (-0.85, -1.65, 4.3), 0.018, 0.006, metal, segs=6, bevel=0))
    tparts.append(cyl('AntennaBase', 0.07, 0.12, (-0.85, -1.55, 2.35), metal, axis='Z', segs=10, bevel=0))
    tparts.append(box('Basket', (2.2, 0.5, 0.3), (0, -2.2, 1.88), olive_dark, bevel=0.02))
    join_meshes(tparts, 'TurretMesh', parent=turret)

    # ---------- Kanone (hebt und senkt sich im Turm) ----------
    gun = empty('Gun', (0, 1.85, 1.95), parent=turret)
    gparts = [
        box('Mantlet', (0.82, 0.55, 0.6), (0, 2.0, 1.95), olive, bevel=0.04),
        cyl('BarrelBase', 0.13, 0.9, (0, 2.65, 1.95), olive, axis='Y', segs=18, bevel=0.01),
        cyl('Barrel', 0.088, 3.8, (0, 4.85, 1.95), olive, axis='Y', r2=0.08, segs=18, bevel=0),
        cyl('Evacuator', 0.135, 0.7, (0, 4.3, 1.95), olive, axis='Y', segs=18, bevel=0.015),
        cyl('MuzzleRing', 0.1, 0.22, (0, 6.7, 1.95), olive_dark, axis='Y', segs=16, bevel=0.01),
    ]
    join_meshes(gparts, 'GunMesh', parent=gun)
    empty('Muzzle', (0, 6.85, 1.95), parent=gun)

    empty('Smoke', (0, -2.8, 1.6))
    parent_all(root)
    return root


# Aufruf in build_models.py: (Name, Baufunktion, Blickrichtung der Vorschau)
FAHRZEUGE = [
    ('panzer', build_panzer, (0.85, 1.0, 0.5)),
]
