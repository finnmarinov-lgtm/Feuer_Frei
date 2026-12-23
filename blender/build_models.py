"""Baut alle eigenen Modelle von Feuer Frei und exportiert sie als GLB nach public/assets/models.

Aufruf (über npm run models oder direkt):
  blender --background --factory-startup --python blender/build_models.py -- [--preview] [name ...]

Koordinaten in Blender: +Y = vorne (Laufrichtung), +Z = oben, +X = rechts. Einheit Meter.
Der Ursprung jeder Waffe liegt oben am Pistolengriff, dort wo die Schusshand sitzt.
"""
import sys, os, math

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
from lib import (reset, mat, textured_mat, box, cyl, cyl_between, sphere, dome, torus, tube, profile, empty,
                 parent_all, export, loft, shell, render_preview, join_meshes, triangle_count, ROOT,
                 pbr_mat, tex_brushed, tex_grain, tex_stipple, text_mesh, AUTO_UV, weapon_surfaces)
from fluggeraet import FLUGGERAETE
from fahrzeuge import FAHRZEUGE

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = '--preview' in ARGS
ONLY = [a for a in ARGS if not a.startswith('--')]


# ---------- gemeinsame Materialien ----------
def M():
    return {
        'gun': mat('Gunmetal', (0.045, 0.047, 0.05), 0.85, 0.38),
        'gun_dark': mat('GunDark', (0.025, 0.026, 0.028), 0.7, 0.5),
        'polymer': mat('Polymer', (0.035, 0.036, 0.038), 0.0, 0.62),
        'wood': mat('Wood', (0.32, 0.14, 0.055), 0.0, 0.42),
        'olive': mat('OliveStock', (0.23, 0.27, 0.16), 0.0, 0.6),
        'steel': mat('Steel', (0.56, 0.57, 0.6), 1.0, 0.24),
        'rubber': mat('Rubber', (0.02, 0.02, 0.022), 0.0, 0.85),
        'bore': mat('Bore', (0.004, 0.004, 0.004), 0.3, 0.8),
        'lens': mat('Lens', (0.02, 0.05, 0.08), 0.6, 0.05),
        'glove': mat('Glove', (0.035, 0.035, 0.038), 0.0, 0.78),
        'sleeve': mat('Sleeve', (0.2, 0.21, 0.15), 0.0, 0.92),
    }


def arm(side, hand_center, hand_size, elbow, m, hand_rot=None, wrist=None, parent=None):
    """Handschuh-Faust plus Unterarm mit Ärmel, der aus dem Bild nach hinten läuft.
    Mit parent bewegt sich der Arm mit einem beweglichen Teil (z. B. dem Pumpschaft)."""
    tag = 'R' if side > 0 else 'L'
    box(f'Hand{tag}', hand_size, hand_center, m['glove'], bevel=min(hand_size) * 0.38, segs=4,
        rot=hand_rot, angle=30, parent=parent)
    wx, wy, wz = wrist if wrist else (hand_center[0] + 0.01 * side, hand_center[1] - hand_size[1] * 0.45, hand_center[2] - 0.012)
    ex, ey, ez = elbow
    # Handgelenk (Handschuh) und Ärmel
    t = 0.14
    mid = (wx + (ex - wx) * t, wy + (ey - wy) * t, wz + (ez - wz) * t)
    cyl_between(f'Wrist{tag}', (wx, wy, wz), mid, 0.03, 0.033, m['glove'], bevel=0.003, parent=parent)
    cyl_between(f'Sleeve{tag}', mid, (ex, ey, ez), 0.041, 0.05, m['sleeve'], bevel=0.006, parent=parent)


def left_arm(hand_center, hand_size, elbow, m, wrist=None):
    """Linker Arm an einem eigenen Gelenk (ArmL): so kann die Hand beim Nachladen
    ein neues Magazin holen und einschieben."""
    node = empty('ArmL', hand_center)
    arm(-1, hand_center, hand_size, elbow, m, wrist=wrist, parent=node)
    return node


def trigger_group(m, y0, y1, z_bottom, front_h, material=None, width=0.008):
    mt = material or m['gun']
    box('GuardBottom', (width, y1 - y0, 0.005), (0, (y0 + y1) / 2, z_bottom), mt, bevel=0.0015)
    box('GuardFront', (width, 0.005, front_h), (0, y1, z_bottom + front_h / 2), mt, bevel=0.0015)
    box('Trigger', (0.005, 0.006, 0.026), (0, y0 + (y1 - y0) * 0.55, z_bottom + 0.022), m['gun_dark'],
        bevel=0.0012, rot=(0.28, 0, 0))


# ---------- Sturmgewehr "Wolf" ----------
def build_wolf():
    m = M()
    root = empty('Wolf')
    box('Receiver', (0.042, 0.29, 0.058), (0, 0.045, 0.022), m['gun'], bevel=0.003)
    box('DustCover', (0.039, 0.26, 0.024), (0, 0.035, 0.058), m['gun'], bevel=0.009, segs=4)
    # Kimme und Korn stehen 1,6 cm höher als beim Vorbild: im Anschlag liegt das Gehäuse dann weiter
    # unten im Bild und verdeckt weniger (vorher füllte der Deckel das untere Drittel), der Kimmenfuß
    # ist schmal
    box('RearSight', (0.022, 0.05, 0.042), (0, 0.205, 0.072), m['gun'], bevel=0.004)
    box('RearSightLeaf', (0.018, 0.04, 0.006), (0, 0.2, 0.096), m['gun_dark'], bevel=0.0015)
    for sx in (-1, 1):
        box(f'RearNotch{sx}', (0.005, 0.012, 0.005), (0.0048 * sx, 0.2, 0.1015), m['gun_dark'], bevel=0.0008)
    cyl('Barrel', 0.0085, 0.39, (0, 0.385, 0.035), m['gun_dark'])
    box('GasBlock', (0.024, 0.035, 0.05), (0, 0.43, 0.055), m['gun'], bevel=0.004)
    cyl('GasTube', 0.011, 0.21, (0, 0.325, 0.072), m['gun'])
    # oben flach genug, damit das Korn beim Zielen frei in der Kimme steht
    box('UpperGuard', (0.034, 0.175, 0.022), (0, 0.3125, 0.074), m['wood'], bevel=0.008, segs=3)
    profile('LowerGuard', [(0.2, 0.058), (0.395, 0.058), (0.405, 0.047), (0.405, 0.0), (0.393, -0.013),
                           (0.21, -0.019), (0.2, -0.01)], 0.052, m['wood'], bevel=0.008, segs=3)
    box('GuardBand', (0.055, 0.012, 0.078), (0, 0.405, 0.021), m['gun'], bevel=0.003)
    box('FrontSightBase', (0.02, 0.03, 0.061), (0, 0.535, 0.066), m['gun'], bevel=0.004)
    for sx in (-1, 1):
        box(f'SightEar{sx}', (0.004, 0.012, 0.03), (0.008 * sx, 0.54, 0.103), m['gun'], bevel=0.001)
    box('SightPost', (0.0025, 0.004, 0.02), (0, 0.54, 0.1), m['gun_dark'], bevel=0.0006)
    cyl('MuzzleBrake', 0.0125, 0.045, (0, 0.6025, 0.035), m['gun'])
    cyl('Bore', 0.006, 0.002, (0, 0.6255, 0.035), m['bore'], bevel=0)
    profile('Grip', [(-0.008, -0.004), (0.036, -0.004), (0.028, -0.03), (0.012, -0.115), (-0.026, -0.118),
                     (-0.032, -0.105), (-0.016, -0.03)], 0.03, m['wood'], bevel=0.006, segs=3)
    trigger_group(m, 0.03, 0.105, -0.042, 0.042)
    profile('Stock', [(-0.098, 0.052), (-0.3, 0.034), (-0.306, 0.027), (-0.306, -0.082), (-0.298, -0.088),
                      (-0.23, -0.07), (-0.098, -0.003)], 0.038, m['wood'], bevel=0.008, segs=3)
    box('ButtPlate', (0.04, 0.008, 0.12), (0, -0.31, -0.028), m['gun'], bevel=0.003)
    cyl('ChargingHandle', 0.006, 0.026, (0.033, 0.14, 0.04), m['gun'], axis='X')
    box('Selector', (0.004, 0.11, 0.012), (0.023, 0.02, 0.03), m['gun'], bevel=0.0015, rot=(0.08, 0, 0))
    mag = empty('Mag', (0, 0.105, -0.005))
    profile('MagBody', [(0.072, 0.0), (0.074, -0.06), (0.084, -0.12), (0.102, -0.175), (0.118, -0.215),
                        (0.178, -0.2), (0.16, -0.155), (0.148, -0.1), (0.14, -0.05), (0.138, 0.0)],
            0.026, m['gun_dark'], bevel=0.004, segs=2, parent=mag)
    arm(1, (0, 0.004, -0.058), (0.07, 0.085, 0.1), (0.13, -0.42, -0.26), m, hand_rot=(-0.2, 0, 0))
    left_arm((-0.02, 0.3, -0.012), (0.062, 0.09, 0.07), (-0.22, -0.02, -0.3), m,
             wrist=(-0.035, 0.26, -0.035))
    empty('Muzzle', (0, 0.63, 0.035))
    empty('Eject', (0.025, 0.06, 0.05))
    # Visierlinie: Oberkante Kimme -> Kornspitze
    empty('SightRear', (0, 0.2, 0.104))
    empty('SightFront', (0, 0.54, 0.11))
    parent_all(root)
    return root


# ---------- Maschinenpistole "Falke" ----------
def build_falke():
    m = M()
    root = empty('Falke')
    cyl('ReceiverTube', 0.024, 0.38, (0, 0.1, 0.045), m['gun'])
    box('TopRail', (0.016, 0.26, 0.01), (0, 0.06, 0.072), m['gun_dark'], bevel=0.002)
    # Visier auf der Höhe S. Hinten ein Geisterring: dünner Ring mit großer Öffnung auf einem
    # schmalen Steg, im Anschlag sieht man viel durch (vorher ein dicker Ring mit kleinem Loch auf
    # einem breiten Sockel, der die Bildmitte verdeckte). Vorne Korn mit Kornschutz. Die Visierlinie
    # liegt etwas höher über dem Gehäuse, damit die Waffe im Anschlag weiter unten im Bild bleibt.
    S = 0.103
    box('RearSightFoot', (0.014, 0.018, 0.004), (0, -0.07, 0.079), m['gun'], bevel=0.0012)
    box('RearSightPost', (0.0035, 0.005, 0.015), (0, -0.07, 0.0875), m['gun'], bevel=0.0008)
    torus('RearAperture', 0.0075, 0.0011, (0, -0.07, S), m['gun_dark'], axis='Y', seg=32, rseg=6)
    box('FrontSightBase', (0.02, 0.02, 0.0185), (0, 0.272, 0.08125), m['gun'], bevel=0.002)
    torus('FrontHood', 0.011, 0.0018, (0, 0.272, S), m['gun'], axis='Y', seg=24, rseg=6)
    box('FrontPost', (0.002, 0.003, 0.011), (0, 0.272, S - 0.0055), m['gun_dark'], bevel=0.0004)
    box('LowerReceiver', (0.036, 0.15, 0.03), (0, 0.015, 0.012), m['polymer'], bevel=0.004)
    box('MagWell', (0.034, 0.045, 0.03), (0, 0.125, 0.012), m['gun'], bevel=0.003)
    profile('Grip', [(-0.012, -0.002), (0.03, -0.002), (0.022, -0.03), (0.008, -0.11), (-0.028, -0.112),
                     (-0.034, -0.1), (-0.02, -0.03)], 0.032, m['polymer'], bevel=0.006, segs=3)
    trigger_group(m, 0.028, 0.098, -0.04, 0.04, material=m['polymer'])
    profile('ForeEnd', [(0.15, 0.05), (0.262, 0.05), (0.272, 0.04), (0.272, 0.004), (0.258, -0.012),
                          (0.16, -0.016), (0.15, 0.0)], 0.052, m['polymer'], bevel=0.009, segs=3)
    cyl('Barrel', 0.0085, 0.05, (0, 0.314, 0.045), m['gun_dark'])
    cyl('BarrelLugs', 0.0112, 0.012, (0, 0.3, 0.045), m['gun'])
    cyl('Bore', 0.005, 0.002, (0, 0.3395, 0.045), m['bore'], bevel=0)
    cyl('CockingTube', 0.0065, 0.14, (-0.018, 0.19, 0.075), m['gun'])
    cyl('CockingHandle', 0.005, 0.02, (-0.029, 0.245, 0.078), m['gun_dark'], axis='X')
    box('EjectPort', (0.004, 0.035, 0.014), (0.0235, 0.07, 0.05), m['bore'], bevel=0.001)
    for sx in (-1, 1):
        cyl(f'StockRod{sx}', 0.0042, 0.23, (0.021 * sx, -0.19, 0.04), m['gun'])
    box('StockPad', (0.052, 0.02, 0.105), (0, -0.305, 0.012), m['rubber'], bevel=0.008, segs=3)
    mag = empty('Mag', (0, 0.125, -0.005))
    profile('MagBody', [(0.108, 0.0), (0.108, -0.06), (0.112, -0.12), (0.12, -0.17), (0.148, -0.172),
                        (0.142, -0.12), (0.14, -0.06), (0.142, 0.0)], 0.024, m['gun_dark'],
            bevel=0.003, parent=mag)
    arm(1, (0, 0.002, -0.056), (0.07, 0.085, 0.098), (0.13, -0.42, -0.26), m, hand_rot=(-0.18, 0, 0))
    left_arm((-0.016, 0.215, 0.004), (0.062, 0.085, 0.07), (-0.22, -0.1, -0.3), m,
             wrist=(-0.032, 0.18, -0.02))
    empty('Muzzle', (0, 0.342, 0.045))
    empty('Eject', (0.026, 0.07, 0.05))
    empty('SightRear', (0, -0.07, S))
    empty('SightFront', (0, 0.272, S))
    parent_all(root)
    return root


# ---------- Scharfschützengewehr "Adler" ----------
def build_adler():
    m = M()
    root = empty('Adler')
    profile('Forend', [(0.08, 0.035), (0.6, 0.035), (0.62, 0.02), (0.62, -0.01), (0.6, -0.025),
                       (0.1, -0.03), (0.08, -0.02)], 0.056, m['olive'], bevel=0.01, segs=3)
    box('Bedding', (0.056, 0.22, 0.046), (0, 0.0, 0.02), m['olive'], bevel=0.008, segs=3)
    profile('Buttstock', [(-0.1, 0.045), (-0.36, 0.066), (-0.4, 0.066), (-0.41, 0.056), (-0.41, -0.105),
                          (-0.4, -0.112), (-0.33, -0.11), (-0.15, -0.04), (-0.1, -0.012)],
            0.05, m['olive'], bevel=0.01, segs=3)
    profile('Grip', [(-0.01, -0.003), (0.035, -0.003), (0.028, -0.03), (0.014, -0.11), (-0.024, -0.113),
                     (-0.03, -0.1), (-0.016, -0.03)], 0.034, m['olive'], bevel=0.007, segs=3)
    profile('ThumbholeBar', [(-0.022, -0.094), (-0.022, -0.118), (-0.17, -0.074), (-0.158, -0.046)],
            0.04, m['olive'], bevel=0.008, segs=3)
    box('ButtPad', (0.052, 0.015, 0.176), (0, -0.417, -0.023), m['rubber'], bevel=0.006, segs=3)
    cyl('Receiver', 0.021, 0.22, (0, 0.01, 0.058), m['gun'])
    cyl('Barrel', 0.012, 0.68, (0, 0.46, 0.058), m['gun'], r2=0.0095)
    cyl('Brake', 0.017, 0.06, (0, 0.83, 0.058), m['gun_dark'], bevel=0.003)
    for i, yy in enumerate((0.815, 0.835, 0.85)):
        box(f'BrakePort{i}', (0.036, 0.006, 0.012), (0, yy, 0.058), m['bore'], bevel=0.001)
    cyl('Bore', 0.006, 0.002, (0, 0.8605, 0.058), m['bore'], bevel=0)
    # Zielfernrohr
    cyl('ScopeTube', 0.015, 0.27, (0, 0.065, 0.125), m['gun_dark'])
    cyl('ScopeBell', 0.016, 0.05, (0, 0.225, 0.125), m['gun_dark'], r2=0.026)
    cyl('ScopeObjective', 0.026, 0.04, (0, 0.27, 0.125), m['gun_dark'], bevel=0.003)
    cyl('ScopeEyepiece', 0.022, 0.05, (0, -0.095, 0.125), m['gun_dark'], r2=0.016)
    cyl('ScopeEyeRing', 0.0225, 0.02, (0, -0.13, 0.125), m['rubber'], bevel=0.003)
    cyl('LensFront', 0.0235, 0.002, (0, 0.2905, 0.125), m['lens'], bevel=0)
    cyl('LensRear', 0.019, 0.002, (0, -0.1405, 0.125), m['lens'], bevel=0)
    cyl('TurretTop', 0.011, 0.02, (0, 0.07, 0.148), m['gun'], axis='Z')
    cyl('TurretSide', 0.011, 0.02, (0.025, 0.07, 0.125), m['gun'], axis='X')
    # Montageschiene auf dem Gehäuse, darauf zwei kräftige Montagen mit Ringen (vorher saßen schmale
    # Stege nur auf der Rundung, der vordere stand über dem Lauf: das Zielfernrohr schien zu schweben)
    box('ScopeBase', (0.017, 0.21, 0.011), (0, 0.01, 0.0805), m['gun_dark'], bevel=0.002)
    for i, yy in enumerate((-0.03, 0.095)):
        box(f'ScopeMount{i}', (0.028, 0.024, 0.03), (0, yy, 0.098), m['gun'], bevel=0.003)
        cyl(f'ScopeRing{i}', 0.019, 0.022, (0, yy, 0.125), m['gun'])
    bolt = empty('Bolt', (0.021, -0.06, 0.06))
    cyl('BoltBody', 0.012, 0.07, (0, -0.125, 0.06), m['steel'], parent=bolt)
    cyl_between('BoltHandle', (0.018, -0.06, 0.06), (0.062, -0.07, 0.044), 0.005, 0.005, m['steel'],
                parent=bolt)
    sphere('BoltKnob', 0.011, (0.066, -0.072, 0.042), m['gun_dark'], parent=bolt)
    mag = empty('Mag', (0, 0.04, -0.005))
    box('MagBody', (0.03, 0.08, 0.05), (0, 0.04, -0.03), m['gun_dark'], bevel=0.003, parent=mag)
    box('MagPlate', (0.034, 0.085, 0.006), (0, 0.04, -0.056), m['gun'], bevel=0.002, parent=mag)
    trigger_group(m, 0.032, 0.1, -0.04, 0.04)
    arm(1, (0, 0.006, -0.056), (0.07, 0.085, 0.1), (0.13, -0.42, -0.26), m, hand_rot=(-0.2, 0, 0))
    left_arm((-0.012, 0.3, -0.036), (0.068, 0.09, 0.062), (-0.22, -0.02, -0.3), m,
             wrist=(-0.032, 0.262, -0.055))
    empty('Muzzle', (0, 0.865, 0.058))
    empty('Eject', (0.022, 0.05, 0.07))
    # optische Achse des Zielfernrohrs (hintere und vordere Linse)
    empty('SightRear', (0, -0.1405, 0.125))
    empty('SightFront', (0, 0.2905, 0.125))
    parent_all(root)
    return root


# ---------- Pump-Schrotflinte "Keiler" ----------
def build_keiler():
    m = M()
    root = empty('Keiler')
    recv = mat('ShotgunReceiver', (0.03, 0.031, 0.034), 0.8, 0.42)
    box('Receiver', (0.04, 0.2, 0.062), (0, 0.04, 0.019), recv, bevel=0.004)
    box('EjectPort', (0.004, 0.06, 0.022), (0.0205, 0.065, 0.03), m['bore'], bevel=0.001)
    box('LoadingPort', (0.03, 0.07, 0.004), (0, 0.075, -0.0125), m['bore'], bevel=0.001)
    # Lauf mit erhöhter Laufschiene auf Stegen (wie bei Sportflinten), Messingkorn und Röhrenmagazin
    # darunter. Die Schiene hebt die Visierlinie knapp 3 cm über das Gehäuse: im Anschlag verdeckte
    # das Gehäuse sonst die ganze Bildmitte unter dem Korn
    cyl('Barrel', 0.012, 0.53, (0, 0.405, 0.035), m['gun'])
    box('VentRib', (0.009, 0.52, 0.004), (0, 0.4, 0.074), m['gun_dark'], bevel=0.001)
    box('RibRiser', (0.009, 0.03, 0.026), (0, 0.155, 0.061), m['gun_dark'], bevel=0.001)
    for i in range(7):
        box(f'RibPost{i}', (0.006, 0.006, 0.026), (0, 0.22 + i * 0.07, 0.06), m['gun_dark'], bevel=0.0008)
    sphere('Bead', 0.0028, (0, 0.655, 0.0788), mat('BeadBrass', (0.8, 0.62, 0.3), 1.0, 0.3))
    cyl('MagTube', 0.0105, 0.47, (0, 0.375, 0.003), m['gun_dark'])
    cyl('MagCap', 0.012, 0.022, (0, 0.62, 0.003), m['gun'], bevel=0.002)
    box('BarrelClamp', (0.028, 0.018, 0.044), (0, 0.585, 0.019), m['gun'], bevel=0.003)
    cyl('Bore', 0.008, 0.002, (0, 0.6705, 0.035), m['bore'], bevel=0)
    # Pumpschaft: gleitet beim Repetieren zurück, die linke Hand fährt mit
    pump = empty('Pump', (0, 0.31, 0.003))
    box('PumpWood', (0.05, 0.17, 0.046), (0, 0.31, 0.0), m['wood'], bevel=0.012, segs=3, parent=pump)
    for i, yy in enumerate((0.255, 0.28, 0.305, 0.33, 0.355)):
        box(f'PumpGroove{i}', (0.0515, 0.005, 0.047), (0, yy, 0.0), m['gun_dark'], bevel=0.001, parent=pump)
    for sx in (-1, 1):
        box(f'ActionBar{sx}', (0.003, 0.12, 0.006), (0.0145 * sx, 0.18, 0.004), m['gun'], bevel=0, parent=pump)
    arm(-1, (-0.018, 0.31, -0.022), (0.064, 0.095, 0.07), (-0.22, -0.02, -0.3), m,
        wrist=(-0.035, 0.27, -0.042), parent=pump)
    trigger_group(m, 0.03, 0.1, -0.045, 0.034, material=recv)
    profile('Grip', [(-0.022, -0.012), (0.026, -0.012), (0.018, -0.04), (0.004, -0.115), (-0.034, -0.118),
                     (-0.04, -0.105), (-0.028, -0.04)], 0.032, m['wood'], bevel=0.006, segs=3)
    # Schaft mit Senkung: liegt deutlich unter der Visierlinie, damit man beim Zielen über die Schiene sieht
    profile('Stock', [(-0.058, 0.03), (-0.33, 0.006), (-0.338, 0.0), (-0.338, -0.108), (-0.328, -0.114),
                      (-0.2, -0.08), (-0.058, -0.012)], 0.04, m['wood'], bevel=0.008, segs=3)
    box('ButtPad', (0.042, 0.02, 0.13), (0, -0.348, -0.054), m['rubber'], bevel=0.006, segs=2)
    arm(1, (0, -0.004, -0.06), (0.07, 0.085, 0.1), (0.13, -0.42, -0.26), m, hand_rot=(-0.2, 0, 0))
    empty('Muzzle', (0, 0.672, 0.035))
    empty('Eject', (0.024, 0.065, 0.03))
    # Visierlinie: über Gehäuse und Schiene hinweg auf die Mitte des Korns
    empty('SightRear', (0, -0.05, 0.0788))
    empty('SightFront', (0, 0.655, 0.0788))
    parent_all(root)
    return root


# ---------- Sturmgewehr mit Rotpunktvisier "Luchs" ----------
def build_luchs():
    m = M()
    root = empty('Luchs')
    alu = mat('Anodized', (0.045, 0.047, 0.05), 0.55, 0.5)
    box('Lower', (0.034, 0.2, 0.046), (0, 0.035, 0.003), alu, bevel=0.003)
    box('MagWell', (0.036, 0.075, 0.03), (0, 0.1, -0.03), alu, bevel=0.003)
    box('Upper', (0.035, 0.2, 0.04), (0, 0.035, 0.046), alu, bevel=0.003)
    box('Rail', (0.021, 0.42, 0.007), (0, 0.13, 0.0695), m['gun_dark'], bevel=0.001)
    teeth = [box(f'RailTooth{i}', (0.021, 0.004, 0.003), (0, -0.075 + i * 0.01, 0.0745), m['gun_dark'], bevel=0)
             for i in range(41)]
    join_meshes(teeth, 'RailTeeth')
    box('EjectPort', (0.004, 0.05, 0.016), (0.018, 0.05, 0.045), m['bore'], bevel=0.001)
    cyl('ForwardAssist', 0.005, 0.016, (0.022, -0.012, 0.054), alu, axis='X')
    box('ChargingHandle', (0.03, 0.018, 0.009), (0, -0.075, 0.062), alu, bevel=0.002)
    # Handschutz mit abgeschrägten Kanten, kurzer Lauf, Mündungsfeuerdämpfer
    box('RailGuard', (0.046, 0.24, 0.05), (0, 0.255, 0.04), m['polymer'], bevel=0.011, segs=1)
    cyl('Barrel', 0.0085, 0.17, (0, 0.46, 0.035), m['gun_dark'])
    cyl('FlashHider', 0.011, 0.05, (0, 0.565, 0.035), m['gun_dark'], bevel=0.002)
    cyl('Bore', 0.006, 0.002, (0, 0.5905, 0.035), m['bore'], bevel=0)
    # Schiebeschaft auf dem Pufferrohr
    cyl('BufferTube', 0.015, 0.22, (0, -0.17, 0.035), alu)
    profile('Stock', [(-0.2, 0.056), (-0.31, 0.056), (-0.318, 0.05), (-0.318, -0.07), (-0.308, -0.076),
                      (-0.26, -0.045), (-0.2, 0.012)], 0.046, m['polymer'], bevel=0.007, segs=2)
    box('ButtPad', (0.048, 0.012, 0.13), (0, -0.323, -0.01), m['rubber'], bevel=0.004)
    profile('Grip', [(-0.014, -0.018), (0.022, -0.018), (0.014, -0.045), (0.0, -0.12), (-0.034, -0.122),
                     (-0.04, -0.11), (-0.026, -0.045)], 0.03, m['polymer'], bevel=0.006, segs=3)
    trigger_group(m, 0.025, 0.09, -0.042, 0.024, material=alu)
    mag = empty('Mag', (0, 0.1, -0.03))
    profile('MagBody', [(0.072, -0.02), (0.072, -0.09), (0.077, -0.16), (0.085, -0.21), (0.14, -0.2),
                        (0.133, -0.15), (0.13, -0.09), (0.13, -0.02)], 0.024, m['gun_dark'],
            bevel=0.003, parent=mag)
    # Rotpunktvisier: Montage, hohles Rohr, Frontlinse, Verstelltürme
    box('OpticMount', (0.024, 0.035, 0.022), (0, 0.05, 0.084), m['gun_dark'], bevel=0.002)
    # dünne Wände (2 mm): im Anschlag verdeckt das Rohr weniger
    tube('OpticTube', 0.0185, 0.0165, 0.09, (0, 0.05, 0.114), m['gun_dark'], axis='Y')
    cyl('OpticLens', 0.0166, 0.0015, (0, 0.093, 0.114), mat('RedDotGlass', (0.35, 0.5, 0.6), 0.0, 0.05), bevel=0)
    cyl('OpticTurretTop', 0.0075, 0.012, (0, 0.05, 0.1395), m['gun_dark'], axis='Z')
    cyl('OpticTurretSide', 0.0075, 0.012, (0.0255, 0.05, 0.114), m['gun_dark'], axis='X')
    empty('RedDot', (0, 0.0915, 0.114))
    arm(1, (0, 0.004, -0.058), (0.07, 0.085, 0.1), (0.13, -0.42, -0.26), m, hand_rot=(-0.2, 0, 0))
    left_arm((-0.018, 0.27, 0.008), (0.062, 0.09, 0.07), (-0.22, -0.02, -0.3), m,
             wrist=(-0.034, 0.23, -0.018))
    empty('Muzzle', (0, 0.592, 0.035))
    empty('Eject', (0.02, 0.05, 0.045))
    # optische Achse durch das Rotpunktrohr
    empty('SightRear', (0, 0.005, 0.114))
    empty('SightFront', (0, 0.095, 0.114))
    parent_all(root)
    return root


# ---------- Pistole "Natter" ----------
# nach dem Vorbild moderner Polymerpistolen: Schlitten aus schwarz nitriertem Stahl mit
# eingefrästen Griffrillen, Lauf in Bronze (im Auswurffenster und an der Mündung zu sehen),
# Rahmen aus Kunststoff mit genarbtem Griff, Visier mit drei weißen Punkten, Gravur links
def build_natter():
    m = M()
    s_arm, s_nor = tex_brushed('NatterSlide', seed=11, rough=(0.24, 0.42), metal=0.82)
    f_arm, f_nor = tex_grain('NatterFrame', seed=12)
    g_arm, g_nor = tex_stipple('NatterGrip', seed=13)
    steel = pbr_mat('SlideNitride', (0.03, 0.031, 0.034), arm=s_arm, normal=s_nor, normal_strength=0.25)
    poly = pbr_mat('FramePolymer', (0.026, 0.027, 0.029), arm=f_arm, normal=f_nor, normal_strength=0.35)
    grip = pbr_mat('GripStipple', (0.024, 0.025, 0.027), arm=g_arm, normal=g_nor, normal_strength=1.0)
    bronze = mat('BarrelBronze', (0.62, 0.43, 0.2), 1.0, 0.3)
    dark = mat('PortDark', (0.006, 0.006, 0.007), 0.4, 0.7)
    sight = mat('SightBlack', (0.018, 0.018, 0.02), 0.6, 0.5)
    dot = pbr_mat('SightDot', (0.9, 0.92, 0.86), rough=0.45, emission=0.35)
    engrave = mat('Engrave', (0.3, 0.31, 0.33), 0.9, 0.38)
    trig = mat('TriggerBlack', (0.02, 0.02, 0.022), 0.0, 0.5)
    root = empty('Natter')

    # --- Schlitten (bewegt sich beim Schuss) ---
    slide = empty('Slide', (0, 0.06, 0.042))
    W, Z0, Z1 = 0.0236, 0.027, 0.058
    zc, zh = (Z0 + Z1) / 2, Z1 - Z0
    uv = dict(uv_tile=0.05, uv_long=1)
    box('SlideFront', (W, 0.146, zh), (0, 0.082, zc), steel, bevel=0.0024, parent=slide, **uv)
    # hinten: Kern 1 mm schmaler, darauf volle Stege -> sieben eingefräste Rillen je Seite
    box('SlideRear', (W - 0.0022, 0.044, zh), (0, -0.013, zc), steel, bevel=0.0012, parent=slide, **uv)
    box('SlideBack', (W, 0.0052, zh), (0, -0.0324, zc), steel, bevel=0.0012, parent=slide, **uv)
    for i in range(6):
        y = -0.0272 + i * 0.0036
        box(f'Serr{i}', (W, 0.002, zh), (0, y, zc), steel, bevel=0.0005, segs=1, parent=slide, **uv)
    box('SlideMid', (W, 0.0156, zh), (0, 0.0012, zc), steel, bevel=0.0012, parent=slide, **uv)
    # Auswurffenster oben rechts: dunkle Öffnung, darin das Patronenlager in Bronze
    box('PortTop', (0.0106, 0.038, 0.0008), (0.0062, 0.066, Z1 + 0.0003), dark, bevel=0.0003, segs=1, parent=slide)
    box('PortSide', (0.0008, 0.038, 0.012), (W / 2 + 0.0003, 0.066, 0.052), dark, bevel=0.0003, segs=1, parent=slide)
    box('BarrelHood', (0.0092, 0.033, 0.0006), (0.0058, 0.0665, Z1 + 0.0009), bronze, bevel=0.0002, segs=1, parent=slide)
    box('BarrelSide', (0.0005, 0.033, 0.0085), (W / 2 + 0.0008, 0.0665, 0.0525), bronze, bevel=0.0002, segs=1, parent=slide)
    box('Extractor', (0.0008, 0.012, 0.0028), (W / 2 + 0.0003, 0.093, 0.0535), sight, bevel=0.0003, segs=1, parent=slide)
    # Mündung: Laufkrone in Bronze, Bohrung, darunter die Führungsstange der Schließfeder
    cyl('BarrelCrown', 0.0066, 0.004, (0, 0.1537, 0.0448), bronze, segs=20, bevel=0.0006, parent=slide)
    cyl('Bore', 0.0046, 0.002, (0, 0.155, 0.0448), dark, segs=16, bevel=0, parent=slide)
    cyl('SpringHole', 0.0037, 0.002, (0, 0.1549, 0.0335), dark, segs=16, bevel=0, parent=slide)
    cyl('GuideRod', 0.0021, 0.003, (0, 0.1558, 0.0335), m['steel'], segs=12, bevel=0, parent=slide)
    # Visier: Kimme mit zwei, Korn mit einem weißen Punkt (zeigen zum Auge)
    box('RearSightBase', (0.0175, 0.008, 0.004), (0, -0.0285, Z1 + 0.002), sight, bevel=0.0008, parent=slide)
    for sx in (-1, 1):
        box(f'RearSight{sx}', (0.0062, 0.008, 0.0036), (0.0048 * sx, -0.0285, 0.0632), sight, bevel=0.0006, parent=slide)
        sphere(f'RearDot{sx}', 0.00105, (0.0048 * sx, -0.0325, 0.0631), dot, segs=10, parent=slide)
    box('FrontSight', (0.0034, 0.005, 0.0072), (0, 0.148, Z1 + 0.0033), sight, bevel=0.0006, parent=slide)
    sphere('FrontDot', 0.0011, (0, 0.1455, 0.0627), dot, segs=10, parent=slide)
    # Gravur auf der linken Seite
    text_mesh('Engraving', 'NATTER', 0.0056, (-W / 2 - 0.00016, 0.078, 0.0445), engrave, parent=slide)
    text_mesh('Caliber', '9x19', 0.0042, (-W / 2 - 0.00016, 0.126, 0.0445), engrave, parent=slide)

    # --- Rahmen ---
    puv = dict(uv_tile=0.03, uv_long=1)
    profile('Frame', [(-0.036, 0.0265), (0.152, 0.0265), (0.1535, 0.012), (0.151, 0.0035), (-0.036, 0.0035)],
            0.0222, poly, bevel=0.0018, **puv)
    box('Rail', (0.0205, 0.044, 0.0075), (0, 0.129, -0.0002), poly, bevel=0.0012, **puv)
    for i, y in enumerate((0.118, 0.13, 0.142)):
        box(f'RailSlot{i}', (0.021, 0.0032, 0.0034), (0, y, -0.0022), dark, bevel=0.0003, segs=1)
    # kräftiger Abzugsbügel (vorne eckig) und geschwungener Abzug mit Sicherungszunge
    box('GuardBottom', (0.016, 0.076, 0.0085), (0, 0.052, -0.0292), poly, bevel=0.0028, **puv)
    box('GuardFront', (0.016, 0.009, 0.037), (0, 0.0858, -0.0125), poly, bevel=0.0028, rot=(-0.14, 0, 0), **puv)
    profile('Trigger', [(0.046, 0.0035), (0.0515, 0.0025), (0.0535, -0.006), (0.052, -0.015), (0.047, -0.0215),
                        (0.0435, -0.0195), (0.0465, -0.0135), (0.0475, -0.006), (0.0445, 0.0015)],
            0.0056, trig, bevel=0.0009, segs=2)
    box('TriggerSafety', (0.0022, 0.0026, 0.011), (0, 0.0525, -0.0085), trig, bevel=0.0005, rot=(0.25, 0, 0))
    # Griff mit Handballenauflage oben hinten, rundum genarbt
    profile('Grip', [(0.018, 0.0035), (0.014, -0.02), (0.008, -0.05), (0.002, -0.08), (-0.004, -0.1045),
                     (-0.047, -0.1065), (-0.046, -0.095), (-0.0405, -0.06), (-0.0365, -0.02), (-0.034, 0.0035)],
            0.0295, grip, bevel=0.0045, segs=3, uv_tile=0.012)
    # Handballenauflage: kleiner Sporn hinten oben, eigenes Teil (die Kantenrundung verträgt keine spitzen Ecken)
    profile('Beavertail', [(-0.034, 0.0035), (-0.0375, -0.004), (-0.0445, 0.0055), (-0.0455, 0.0115),
                           (-0.041, 0.0145), (-0.0345, 0.012)],
            0.0232, poly, bevel=0.0018, segs=2, **puv)
    # Bedienelemente links: Magazinhalter, Schlittenfanghebel, Zerlegehebel; Stifte quer durch
    box('MagRelease', (0.0024, 0.0085, 0.0085), (-0.0152, 0.0112, -0.0045), trig, bevel=0.0008)
    box('SlideStop', (0.0014, 0.017, 0.0034), (-0.0117, 0.069, 0.0205), sight, bevel=0.0005)
    box('SlideStopPad', (0.0024, 0.0055, 0.0042), (-0.0121, 0.0635, 0.0205), sight, bevel=0.0007)
    for sx in (-1, 1):
        box(f'Takedown{sx}', (0.0012, 0.0095, 0.0022), (0.0115 * sx, 0.095, 0.0212), sight, bevel=0.0004)
    cyl('PinFront', 0.0012, 0.0228, (0, 0.034, 0.0115), m['steel'], axis='X', segs=12, bevel=0)
    cyl('PinRear', 0.0012, 0.0228, (0, -0.024, 0.009), m['steel'], axis='X', segs=12, bevel=0)

    # --- Magazin (fällt beim Nachladen heraus) ---
    mag = empty('Mag', (0, -0.022, -0.03))
    box('MagBody', (0.019, 0.03, 0.085), (0, -0.019, -0.066), m['gun_dark'], bevel=0.0018, parent=mag)
    box('MagPlate', (0.0305, 0.047, 0.0085), (0, -0.0255, -0.1118), poly, bevel=0.0026, parent=mag, **puv)

    arm(1, (-0.002, -0.005, -0.056), (0.066, 0.08, 0.095), (0.14, -0.4, -0.3), m, hand_rot=(-0.15, 0, 0))
    left_arm((-0.036, 0.004, -0.064), (0.046, 0.075, 0.086), (-0.2, -0.38, -0.3), m,
             wrist=(-0.045, -0.03, -0.085))
    empty('Muzzle', (0, 0.158, 0.0448))
    empty('Eject', (0.013, 0.066, 0.058))
    # Visierlinie: Oberkante der Kimme -> Oberkante des Korns
    empty('SightRear', (0, -0.0285, 0.065))
    empty('SightFront', (0, 0.148, 0.065))
    parent_all(root)
    return root


# ---------- Schwere Pistole "Kobra" ----------
def prism(name, section, y0, y1, material, front=None, bevel=0.002, segs=2, parent=None, angle=35):
    """Querschnitt (x, z) entlang Y von y0 bis y1 ziehen. front(z): Verschiebung der vorderen Kante je nach
    Höhe (für eine schräge Stirnfläche)."""
    import bmesh
    from lib import _finish
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in section]
    b = [bm.verts.new((x, y1 + (front(z) if front else 0), z)) for x, z in section]
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    n = len(section)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cx = sum(x for x, _ in section) / n
    cz = sum(z for _, z in section) / n
    return _finish(name, bm, material, parent, (cx, (y0 + y1) / 2, cz), bevel, segs, angle, False)


# Nach dem Vorbild der großen Gasdruck-Pistolen für .50er-Patronen (Finns Wunsch vom 11.12.2026: "wie eine
# Desert Eagle"), ohne Logos und Markenschrift: langer feststehender Lauf mit dreieckigem Querschnitt und
# Schiene obendrauf, dahinter der kürzere Schlitten mit schräger Stirn, schrägen Griffrillen und Sicherungshebeln
# beidseitig, Ringhahn, eckiger Abzugsbügel mit Haken vorne, Rahmen bis fast zur Mündung, Gummi-Griffschalen.
# Edelstahl (Steel) und die schwarzen Bedienteile (GunDark) bekommen die Skins, Visier, Gummi und Lauföffnung nicht.
def build_kobra():
    m = M()
    steel, dark, rubber = m['steel'], m['gun_dark'], m['rubber']
    sight = mat('SightBlack', (0.018, 0.018, 0.02), 0.6, 0.5)
    dot = pbr_mat('SightDot', (0.9, 0.92, 0.86), rough=0.45, emission=0.35)
    engrave = mat('Engrave', (0.07, 0.072, 0.078), 0.8, 0.45)
    root = empty('Kobra')
    TOP = 0.031          # Oberkante Rahmen = Unterkante von Schlitten und Lauf
    SW = 0.0159          # halbe Breite des Schlittens
    SIGHT = 0.0875       # Oberkante von Kimme und Korn

    # --- Lauf (steht fest): unten breit, nach oben spitz zulaufend, oben die Schiene ---
    barrel = [(-0.0148, TOP), (0.0148, TOP), (0.0148, 0.05), (0.0088, 0.0735), (0.0078, 0.075),
              (-0.0078, 0.075), (-0.0088, 0.0735), (-0.0148, 0.05)]
    prism('Barrel', barrel, 0.02, 0.236, steel, bevel=0.0016)
    box('RailBase', (0.0105, 0.122, 0.0026), (0, 0.152, 0.0762), steel, bevel=0.0006, segs=1)
    for i in range(12):
        box(f'RailLug{i}', (0.0148, 0.0052, 0.0032), (0, 0.0965 + i * 0.01, 0.0784), steel, bevel=0.0006, segs=1)
    # Mündung: große Bohrung tief im Lauf
    cyl('Bore', 0.0064, 0.003, (0, 0.2352, 0.044), m['bore'], segs=22, bevel=0)
    # Korn vorne auf dem Lauf, mit weißem Punkt zum Auge
    box('FrontSight', (0.0034, 0.008, 0.0125), (0, 0.224, 0.075 + 0.00625), sight, bevel=0.0007)
    sphere('FrontDot', 0.00115, (0, 0.2198, 0.0852), dot, segs=10)
    # Gravur links auf dem Lauf (eigener Name, keine Marke) und rechts das Kaliber
    text_mesh('Engraving', 'KOBRA', 0.0078, (-0.0148 - 0.00016, 0.165, 0.0405), engrave)
    text_mesh('Caliber', '.50', 0.0068, (0.0148 + 0.00016, 0.19, 0.0405), engrave, facing='+X')

    # --- Schlitten (bewegt sich beim Schuss): Stirn schräg nach hinten, Kanten oben abgeschrägt ---
    slide = empty('Slide', (0, 0.02, 0.055))
    section = [(-SW, TOP), (SW, TOP), (SW, 0.066), (0.0128, 0.0765), (0.0112, 0.078),
               (-0.0112, 0.078), (-0.0128, 0.0765), (-SW, 0.066)]
    prism('SlideBody', section, -0.047, 0.088, steel, front=lambda z: -(z - TOP) / 0.047 * 0.018,
          bevel=0.0018, parent=slide)
    # schräge Griffrillen hinten, parallel zur Stirn
    for i in range(8):
        for sx in (-1, 1):
            box(f'Serr{i}{"R" if sx > 0 else "L"}', (0.0013, 0.0021, 0.025), (sx * (SW + 0.0005), -0.0405 + i * 0.0039, 0.0485),
                steel, bevel=0.0004, segs=1, rot=(0.366, 0, 0), parent=slide)
    # Auswurffenster rechts, darin der dunkle Verschluss
    box('EjectPort', (0.0012, 0.036, 0.0155), (SW + 0.0002, 0.04, 0.0598), m['bore'], bevel=0.0005, segs=1, parent=slide)
    box('BoltFace', (0.0008, 0.012, 0.0085), (SW + 0.0007, 0.029, 0.0598), dark, bevel=0.0003, segs=1, parent=slide)
    # Kimme mit zwei Punkten
    box('RearSightBase', (0.021, 0.009, 0.0042), (0, -0.038, 0.0798), sight, bevel=0.0008, parent=slide)
    for sx in (-1, 1):
        box(f'RearSight{sx}', (0.0068, 0.009, 0.0058), (0.0062 * sx, -0.038, SIGHT - 0.0029), sight, bevel=0.0006, parent=slide)
        sphere(f'RearDot{sx}', 0.00105, (0.0062 * sx, -0.0427, 0.0855), dot, segs=10, parent=slide)
    # Sicherungshebel auf beiden Seiten hinten am Schlitten
    for sx in (-1, 1):
        tag = 'R' if sx > 0 else 'L'
        cyl(f'SafetyPivot{tag}', 0.0056, 0.003, (sx * (SW + 0.0015), -0.0355, 0.062), dark, axis='X', segs=20,
            bevel=0.0006, parent=slide)
        box(f'SafetyTab{tag}', (0.0028, 0.0145, 0.0056), (sx * (SW + 0.0019), -0.0412, 0.0632), dark, bevel=0.0009,
            rot=(-0.18, 0, 0), parent=slide)
    # Ringhahn hinter dem Schlitten (wird vom Schlitten mit zurückgeschoben)
    box('HammerBody', (0.0075, 0.008, 0.014), (0, -0.0495, 0.0605), dark, bevel=0.002, rot=(-0.35, 0, 0), parent=slide)
    cyl('HammerHead', 0.0078, 0.0072, (0, -0.0535, 0.0705), dark, axis='X', segs=24, bevel=0.0012, parent=slide)
    cyl('HammerHole', 0.0032, 0.0076, (0, -0.0535, 0.0705), m['bore'], axis='X', segs=16, bevel=0, parent=slide)

    # --- Rahmen: läuft unter dem Lauf bis fast zur Mündung ---
    profile('Frame', [(-0.04, TOP), (0.226, TOP), (0.226, 0.026), (0.214, 0.012), (0.096, 0.012), (0.09, 0.006),
                      (0.084, 0.001), (-0.034, 0.001), (-0.04, 0.008)], 0.0285, steel, bevel=0.0016)
    # Handballenauflage hinten unter dem Schlitten
    profile('Tang', [(-0.036, 0.004), (-0.046, 0.012), (-0.0555, 0.022), (-0.057, 0.0285), (-0.052, TOP),
                     (-0.04, TOP)], 0.024, steel, bevel=0.0016)
    # eckiger Abzugsbügel mit Haken vorne unten (für den Finger der zweiten Hand)
    profile('TriggerGuard', [(0.018, -0.027), (0.072, -0.0325), (0.084, -0.035), (0.0935, -0.0385), (0.0975, -0.0355),
                             (0.0965, -0.0295), (0.093, -0.025), (0.0925, 0.009), (0.0825, 0.004), (0.0825, -0.018),
                             (0.078, -0.0235), (0.03, -0.0235), (0.022, -0.018), (0.02, -0.01)], 0.011, steel, bevel=0.0014)
    profile('Trigger', [(0.054, 0.002), (0.06, 0.0), (0.062, -0.008), (0.06, -0.016), (0.0545, -0.021),
                        (0.051, -0.019), (0.0545, -0.0135), (0.0555, -0.006), (0.0515, 0.001)],
            0.0062, dark, bevel=0.0009, segs=2)
    # Bedienteile links: Schlittenfang, Magazinhalter, Laufriegel; Stifte quer durch
    box('SlideStop', (0.0016, 0.022, 0.004), (-0.0151, 0.06, 0.0245), dark, bevel=0.0005)
    box('SlideStopPad', (0.0028, 0.007, 0.006), (-0.0155, 0.0505, 0.0245), dark, bevel=0.0009)
    box('MagRelease', (0.0026, 0.009, 0.009), (-0.0153, 0.022, -0.006), dark, bevel=0.0009)
    cyl('BarrelLatch', 0.0042, 0.0026, (-0.0148, 0.118, 0.019), dark, axis='X', segs=18, bevel=0.0006)
    cyl('PinFront', 0.0016, 0.0295, (0, 0.035, 0.019), steel, axis='X', segs=12, bevel=0)
    cyl('PinRear', 0.0016, 0.0295, (0, -0.026, 0.02), steel, axis='X', segs=12, bevel=0)

    # --- Griff: Kern aus Stahl, darauf Gummischalen (vorne und hinten bleibt der Stahl sichtbar) ---
    profile('GripCore', [(0.03, 0.002), (0.027, -0.018), (0.014, -0.112), (0.011, -0.117), (-0.037, -0.12),
                         (-0.044, -0.112), (-0.04, -0.04), (-0.036, -0.004), (-0.034, 0.002)], 0.028, steel,
            bevel=0.0035, segs=3)
    profile('Grip', [(0.024, -0.006), (0.021, -0.02), (0.0105, -0.104), (-0.033, -0.107), (-0.039, -0.098),
                     (-0.035, -0.04), (-0.032, -0.006)], 0.0318, rubber, bevel=0.004, segs=3)

    # --- Magazin (fällt beim Nachladen heraus), unten die breite Bodenplatte ---
    mag = empty('Mag', (0, -0.012, -0.04))
    box('MagBody', (0.022, 0.04, 0.08), (0, -0.01, -0.078), dark, bevel=0.002, parent=mag)
    box('MagPlate', (0.0305, 0.052, 0.009), (0, -0.0125, -0.1245), dark, bevel=0.0028, parent=mag)

    arm(1, (-0.004, -0.008, -0.06), (0.07, 0.085, 0.1), (0.14, -0.4, -0.3), m, hand_rot=(-0.15, 0, 0))
    left_arm((-0.04, 0.0, -0.068), (0.048, 0.08, 0.09), (-0.2, -0.38, -0.3), m,
             wrist=(-0.05, -0.035, -0.09))
    empty('Muzzle', (0, 0.238, 0.044))
    empty('Eject', (0.017, 0.04, 0.066))
    # Visierlinie: Oberkante der Kimme -> Oberkante des Korns
    empty('SightRear', (0, -0.038, SIGHT))
    empty('SightFront', (0, 0.224, SIGHT))
    parent_all(root)
    return root


# ---------- Kleine Maschinenpistole "Hornisse" ----------
# Kurz und kantig, Magazin im Griff, gelb gestreift wie eine Hornisse. Beim Schuss läuft der Verschluss
# mit dem Ladegriff hin und her (Gelenk Slide).
def build_hornisse():
    m = M()
    body = mat('HornetBody', (0.05, 0.052, 0.056), 0.8, 0.4)
    yellow = mat('HornetYellow', (0.72, 0.4, 0.015), 0.1, 0.42)
    root = empty('Hornisse')
    # Gehäuse, darunter das Griffstück
    profile('Receiver', [(-0.052, 0.02), (-0.057, 0.03), (-0.057, 0.06), (-0.05, 0.067), (0.15, 0.067), (0.158, 0.059),
                         (0.158, 0.026), (0.15, 0.02)], 0.031, body, bevel=0.003)
    profile('Lower', [(-0.046, 0.021), (0.128, 0.021), (0.121, 0.003), (-0.04, 0.003)], 0.0275, m['polymer'], bevel=0.002)
    box('TopRib', (0.013, 0.15, 0.004), (0, 0.05, 0.0685), m['gun_dark'], bevel=0.001)
    box('EndCap', (0.033, 0.01, 0.04), (0, -0.059, 0.044), m['gun_dark'], bevel=0.003)
    # Hornissen-Streifen an beiden Seiten
    for sx in (-1, 1):
        for i in range(3):
            box(f'Stripe{sx}{i}', (0.0012, 0.009, 0.034), (0.0156 * sx, -0.036 + i * 0.017, 0.044), yellow, bevel=0, rot=(0.42, 0, 0))
    # Auswurffenster rechts, darin der Verschluss; Ladegriff links (beides bewegt sich)
    box('Port', (0.0008, 0.046, 0.016), (0.0157, 0.075, 0.053), m['bore'], bevel=0)
    slide = empty('Slide', (0, 0.075, 0.053))
    box('Bolt', (0.0014, 0.03, 0.0125), (0.0158, 0.083, 0.053), m['steel'], bevel=0.0004, segs=1, parent=slide)
    box('KnobArm', (0.012, 0.007, 0.007), (-0.02, 0.112, 0.054), m['gun_dark'], bevel=0.001, parent=slide)
    cyl('Knob', 0.0065, 0.013, (-0.03, 0.112, 0.054), m['gun_dark'], axis='X', segs=16, bevel=0.0015, parent=slide)
    box('KnobSlot', (0.0008, 0.06, 0.006), (-0.0157, 0.095, 0.054), m['bore'], bevel=0)
    # Laufmantel mit Löchern, Lauf und kurze Mündungsbremse
    cyl('Shroud', 0.0148, 0.056, (0, 0.184, 0.043), body, segs=20, bevel=0.002)
    for i in range(3):
        for sx in (-1, 1):
            cyl(f'Hole{i}{sx}', 0.0042, 0.004, (0.0138 * sx, 0.168 + i * 0.015, 0.043), m['bore'], axis='X', segs=12, bevel=0)
    cyl('Barrel', 0.0085, 0.03, (0, 0.224, 0.043), m['steel'], segs=18)
    cyl('Brake', 0.0125, 0.03, (0, 0.246, 0.043), m['gun_dark'], segs=18, bevel=0.002)
    for sx in (-1, 1):
        box(f'Vent{sx}', (0.002, 0.006, 0.012), (0.0118 * sx, 0.248, 0.043), m['bore'], bevel=0)
    cyl('Bore', 0.005, 0.002, (0, 0.2606, 0.043), m['bore'], segs=14, bevel=0)
    # Visier: Kimme mit zwei Backen, Korn zwischen zwei Ohren
    box('RearBase', (0.024, 0.014, 0.005), (0, -0.036, 0.0705), m['gun_dark'], bevel=0.001)
    for sx in (-1, 1):
        box(f'RearSight{sx}', (0.0048, 0.009, 0.0125), (0.0068 * sx, -0.036, 0.0788), m['gun_dark'], bevel=0.0012)
        box(f'FrontEar{sx}', (0.0026, 0.012, 0.016), (0.0098 * sx, 0.143, 0.0778), m['gun_dark'], bevel=0.001)
    box('FrontBase', (0.022, 0.014, 0.005), (0, 0.143, 0.069), m['gun_dark'], bevel=0.001)
    box('FrontSight', (0.003, 0.005, 0.0135), (0, 0.143, 0.0782), m['gun_dark'], bevel=0.0006)
    sphere('FrontDot', 0.0012, (0, 0.1402, 0.0828), yellow, segs=8)
    # Griff mit Magazinschacht, Abzug
    profile('Grip', [(0.023, 0.006), (0.019, -0.02), (0.0135, -0.052), (0.008, -0.087), (-0.04, -0.09), (-0.038, -0.06),
                     (-0.0345, -0.02), (-0.037, 0.006)], 0.0315, m['rubber'], bevel=0.005, segs=3)
    trigger_group(m, 0.024, 0.084, -0.03, 0.033, material=m['polymer'], width=0.01)
    # Vordergriff und angeklappte Drahtstütze rechts
    box('ForeGrip', (0.024, 0.03, 0.05), (0, 0.113, -0.018), m['polymer'], bevel=0.006, segs=3)
    for a, b in (((0.0195, -0.06, 0.058), (0.0195, 0.12, 0.058)), ((0.0195, -0.06, 0.03), (0.0195, 0.12, 0.03)),
                 ((0.0195, 0.12, 0.058), (0.0195, 0.12, 0.03))):
        cyl_between('Stock', a, b, 0.0022, 0.0022, m['steel'], segs=8, bevel=0)
    # Magazin: ragt unten aus dem Griff, mit gelben Ringen
    mag = empty('Mag', (0, -0.015, -0.06))
    box('MagBody', (0.02, 0.034, 0.165), (0, -0.0145, -0.1), m['gun_dark'], bevel=0.0018, parent=mag)
    for i in range(3):
        box(f'MagBand{i}', (0.0207, 0.0347, 0.006), (0, -0.0145, -0.122 - i * 0.019), yellow, bevel=0, parent=mag)
    box('MagPlate', (0.024, 0.04, 0.008), (0, -0.0145, -0.186), m['polymer'], bevel=0.002, parent=mag)
    arm(1, (-0.002, -0.008, -0.05), (0.068, 0.084, 0.092), (0.14, -0.4, -0.3), m, hand_rot=(-0.12, 0, 0))
    left_arm((-0.008, 0.112, -0.026), (0.062, 0.066, 0.076), (-0.2, -0.3, -0.32), m, wrist=(-0.03, 0.08, -0.055))
    empty('Muzzle', (0, 0.264, 0.043))
    empty('Eject', (0.016, 0.075, 0.056))
    empty('SightRear', (0, -0.036, 0.0838))
    empty('SightFront', (0, 0.143, 0.0838))
    parent_all(root)
    return root


# ---------- Karambit (Team Rot) ----------
# Fingerring oben um den Zeigefinger, Griff senkrecht durch die Faust, darunter die gebogene
# Klauenklinge nach vorne. Alles am Gelenk "Spin" (Mitte des Rings): so kann es beim Ziehen
# einmal um den Finger kreisen.
def build_karambit():
    m = M()
    b_arm, b_nor = tex_brushed('KarambitBlade', seed=21, rough=(0.16, 0.3), metal=1.0)
    h_arm, h_nor = tex_grain('KarambitG10', seed=22, rough=(0.55, 0.75), strength=3.0)
    blade_mat = pbr_mat('KarambitSteel', (0.62, 0.62, 0.64), arm=b_arm, normal=b_nor, normal_strength=0.3)
    g10 = pbr_mat('KarambitGrip', (0.035, 0.045, 0.036), arm=h_arm, normal=h_nor, normal_strength=0.8)
    root = empty('Karambit')
    spin = empty('Spin', (0, 0, 0))
    torus('Ring', 0.0165, 0.0048, (0, 0, 0), m['gun'], axis='X', seg=28, rseg=10, parent=spin)
    profile('KnifeGrip', [(-0.011, -0.012), (-0.012, -0.04), (-0.008, -0.07), (-0.002, -0.094), (0.016, -0.098),
                       (0.017, -0.075), (0.013, -0.045), (0.011, -0.012)],
            0.014, g10, bevel=0.0028, segs=2, parent=spin, uv_tile=0.03, uv_long=2)
    for i, (y, z) in enumerate(((0.001, -0.035), (0.005, -0.075))):
        cyl(f'GripPin{i}', 0.0022, 0.0152, (0, y, z), m['steel'], axis='X', segs=12, bevel=0.0004, parent=spin)
    # Klauenklinge: außen der Rücken, innen die hohle Schneide
    blade = [(-0.001, -0.093), (0.012, -0.112), (0.032, -0.126), (0.058, -0.13), (0.083, -0.122), (0.101, -0.104),
             (0.111, -0.082), (0.113, -0.07), (0.101, -0.088), (0.083, -0.101), (0.06, -0.108), (0.038, -0.105),
             (0.022, -0.097), (0.013, -0.088)]
    taper = [1.0, 1.0, 1.0, 1.0, 1.0, 0.9, 0.6, 0.1, 0.16, 0.16, 0.16, 0.16, 0.2, 0.5]
    profile('Blade', blade, 0.0042, blade_mat, taper=taper, bevel=0.0004, segs=1, angle=60,
            parent=spin, uv_tile=0.06, uv_long=1)
    empty('Tip', (0, 0.113, -0.07), parent=spin)
    # Faust um den Griff, Zeigefinger im Ring
    arm(1, (0.004, 0.003, -0.056), (0.058, 0.068, 0.076), (0.13, -0.42, -0.26), m,
        wrist=(0.01, -0.03, -0.07))
    parent_all(root)
    return root


# ---------- Butterflymesser (Team Blau) ----------
# Zwei Griffhälften links und rechts der Klinge. Offen zeigt die Klinge nach vorne und beide
# Hälften liegen in der Faust. Beim Ziehen klappt es auf: Klinge (Gelenk "BladePivot") und die
# zweite Griffhälfte (Gelenk "BitePivot") drehen sich um die Stifte vorne am Griff.
def build_butterfly():
    m = M()
    b_arm, b_nor = tex_brushed('ButterflyBlade', seed=31, rough=(0.14, 0.28), metal=1.0)
    s_arm, s_nor = tex_brushed('ButterflyHandle', seed=32, rough=(0.3, 0.48), metal=0.75)
    blade_mat = pbr_mat('ButterflySteel', (0.64, 0.64, 0.66), arm=b_arm, normal=b_nor, normal_strength=0.3)
    handle_mat = pbr_mat('ButterflyAnodized', (0.028, 0.029, 0.034), arm=s_arm, normal=s_nor, normal_strength=0.3)
    dark = mat('PortDark', (0.006, 0.006, 0.007), 0.4, 0.7)
    root = empty('Butterfly')

    def half(side, parent=None):
        x = 0.0063 * side
        box(f'GripHalf{side}', (0.009, 0.108, 0.02), (x, -0.052, -0.001), handle_mat, bevel=0.0028,
            parent=parent, uv_tile=0.05, uv_long=1)
        # ausgefräste Fenster in der Griffhälfte
        for i, y in enumerate((-0.026, -0.052, -0.078)):
            box(f'GripSlot{side}{i}', (0.0007, 0.02, 0.0085), (x + 0.0044 * side, y, -0.001), dark,
                bevel=0.0003, segs=1, parent=parent)
    half(-1)
    blade_pivot = empty('BladePivot', (0, 0, 0))
    blade = [(0.0, 0.0045), (0.012, 0.0072), (0.07, 0.0072), (0.088, 0.003), (0.104, -0.003), (0.08, -0.0085),
             (0.03, -0.0092), (0.008, -0.0075), (-0.004, -0.004), (-0.005, 0.001)]
    taper = [1.0, 1.0, 1.0, 0.7, 0.1, 0.16, 0.16, 0.25, 0.9, 1.0]
    profile('Blade', blade, 0.0032, blade_mat, taper=taper, bevel=0.0003, segs=1, angle=60,
            parent=blade_pivot, uv_tile=0.06, uv_long=1)
    handle_pivot = empty('BitePivot', (0, 0, 0), parent=blade_pivot)
    half(1, parent=handle_pivot)
    box('Latch', (0.0042, 0.013, 0.0035), (0.0034, -0.097, 0.0102), m['steel'], bevel=0.0008, parent=handle_pivot)
    cyl('Pins', 0.0024, 0.0232, (0, 0, 0), m['steel'], axis='X', segs=16, bevel=0.0004)
    empty('Tip', (0, 0.104, -0.003), parent=blade_pivot)
    arm(1, (0.0, -0.055, -0.003), (0.058, 0.1, 0.07), (0.14, -0.43, -0.22), m,
        wrist=(0.008, -0.1, -0.02))
    parent_all(root)
    return root


# ---------- Granaten ----------
def grenade_common(m, top_z, body_r, round_body=False):
    grey = mat('FuzeMetal', (0.36, 0.37, 0.34), 0.75, 0.4)
    cyl('Fuze', 0.011, 0.024, (0, 0, top_z + 0.012), grey, axis='Z')
    cyl('FuzeCap', 0.013, 0.008, (0, 0, top_z + 0.026), grey, axis='Z', bevel=0.002)
    side = body_r + 0.0025
    reach = 0.014 if round_body else side
    box('SpoonTop', (0.012, reach - 0.004, 0.004), (0, -(reach + 0.004) / 2, top_z + 0.029), grey, bevel=0.001)
    if round_body:
        # liegt schräg an der runden Körperform an
        box('Spoon', (0.012, 0.004, 0.068), (0, -body_r * 0.7, top_z - 0.01), grey, bevel=0.001, rot=(-0.33, 0, 0))
    else:
        box('Spoon', (0.012, 0.004, 0.064), (0, -side, top_z - 0.003), grey, bevel=0.001)
    pin = empty('Pin', (0.018, 0, top_z + 0.014))
    torus('PinRing', 0.011, 0.0017, (0.03, 0, top_z + 0.014), grey, axis='Y', parent=pin)
    cyl('PinRod', 0.0015, 0.03, (0.012, 0, top_z + 0.014), grey, axis='X', bevel=0, parent=pin)


def grenade_hand(m):
    arm(1, (0.0, -0.012, -0.04), (0.074, 0.074, 0.07), (0.14, -0.4, -0.26), m,
        wrist=(0.01, -0.045, -0.06))


def build_he():
    m = M()
    root = empty('HE')
    olive = mat('GrenadeOlive', (0.2, 0.24, 0.13), 0.1, 0.55)
    sphere('Body', 0.032, (0, 0, 0), olive, scale=(1, 1, 1.12))
    cyl('Neck', 0.014, 0.01, (0, 0, 0.036), olive, axis='Z')
    grenade_common(m, 0.038, 0.03, round_body=True)
    grenade_hand(m)
    parent_all(root)
    return root


def build_flash():
    m = M()
    root = empty('Flash')
    body = mat('FlashBody', (0.48, 0.5, 0.47), 0.65, 0.35)
    band = mat('FlashBand', (0.12, 0.12, 0.12), 0.3, 0.5)
    cyl('Body', 0.021, 0.1, (0, 0, 0), body, axis='Z', bevel=0.003)
    for i, zz in enumerate((-0.028, 0.028)):
        cyl(f'Band{i}', 0.0214, 0.008, (0, 0, zz), band, axis='Z', bevel=0.001)
    for i in range(6):
        a = i * math.pi / 3
        box(f'Hole{i}', (0.006, 0.006, 0.03), (0.0205 * math.cos(a), 0.0205 * math.sin(a), 0.0), band, bevel=0.0015)
    grenade_common(m, 0.05, 0.021)
    grenade_hand(m)
    parent_all(root)
    return root


def build_smoke():
    m = M()
    root = empty('Smoke')
    body = mat('SmokeBody', (0.16, 0.18, 0.15), 0.2, 0.6)
    band = mat('SmokeBand', (0.75, 0.75, 0.72), 0.0, 0.5)
    cyl('Body', 0.03, 0.115, (0, 0, 0), body, axis='Z', bevel=0.004)
    cyl('Band', 0.0304, 0.014, (0, 0, 0.03), band, axis='Z', bevel=0.001)
    grenade_common(m, 0.0575, 0.03)
    grenade_hand(m)
    parent_all(root)
    return root


def build_brand():
    m = M()
    root = empty('Brand')
    body = mat('FireBody', (0.26, 0.04, 0.022), 0.25, 0.5)
    band = mat('FireBand', (0.85, 0.32, 0.03), 0.0, 0.45)
    cap = mat('FireCap', (0.06, 0.06, 0.06), 0.4, 0.5)
    cyl('Body', 0.029, 0.098, (0, 0, -0.004), body, axis='Z', bevel=0.006, bsegs=3)
    cyl('Shoulder', 0.0285, 0.014, (0, 0, 0.0465), body, axis='Z', r2=0.018, bevel=0.002)
    for i, zz in enumerate((-0.03, 0.022)):
        cyl(f'Band{i}', 0.0295, 0.011, (0, 0, zz), band, axis='Z', bevel=0.001)
    # Flamme als Zeichen auf zwei Seiten
    for s in (-1, 1):
        profile(f'Flame{s}', [(-0.009, -0.018), (-0.012, -0.008), (-0.005, 0.004), (-0.006, -0.004), (0.001, 0.013), (0.009, 0.0),
                              (0.011, -0.01), (0.007, -0.019)], 0.0016, band, axis='X', offset=0.0293 * s, bevel=0, segs=1)
    cyl('Collar', 0.018, 0.008, (0, 0, 0.0555), cap, axis='Z', bevel=0.001)
    grenade_common(m, 0.058, 0.029)
    grenade_hand(m)
    parent_all(root)
    return root


# ---------- Spieler-Figur (Gegner, Mitspieler, KI) ----------
# Teile an Gelenkpunkten (leere Objekte), bewegt wird im Spiel per Code. Rumpf, Arme, Beine und Kopf
# sind aus Querschnitten geformt (loft); an Knien, Taille und Hals verbiegt das Spiel sie weich (siehe
# SOFT_JOINTS in src/game/remote.js). Gelenke, Hände und Waffenanker müssen bleiben, wo sie sind: daran
# hängen die Waffen, die Trefferzonen und die Beinlängen im Spiel (THIGH, SHIN).
# Blickrichtung +Y, Füße bei z = 0. Uniform und Helm bekommen im Spiel die Teamfarbe (auch die Armbinden,
# die aus dem Helm-Material sind), alle anderen Teile malt das Spiel zusammen in einem Zeichenaufruf.
def build_soldier():
    uniform = mat('Uniform', (0.3, 0.27, 0.2), 0.0, 0.9)
    helmet = mat('Helmet', (0.34, 0.33, 0.27), 0.0, 0.62)
    vest = mat('Vest', (0.15, 0.16, 0.12), 0.0, 0.85)
    pouch = mat('Pouch', (0.12, 0.13, 0.095), 0.0, 0.88)
    strap = mat('Strap', (0.045, 0.047, 0.042), 0.0, 0.8)
    pad = mat('Pad', (0.06, 0.062, 0.058), 0.0, 0.6)
    glove = mat('Glove', (0.035, 0.035, 0.038), 0.0, 0.78)
    boot = mat('Boot', (0.11, 0.085, 0.06), 0.0, 0.72)
    sole = mat('Sole', (0.025, 0.024, 0.022), 0.0, 0.9)
    mask = mat('Mask', (0.05, 0.05, 0.055), 0.0, 0.92)
    goggle = mat('Goggles', (0.02, 0.03, 0.04), 0.7, 0.1)
    gear = mat('Gear', (0.03, 0.031, 0.033), 0.0, 0.55)
    buckle = mat('Buckle', (0.3, 0.3, 0.29), 0.9, 0.35)

    root = empty('Soldier')
    hips = empty('Hips', (0, 0, 0.95), parent=root)
    spine = empty('Spine', (0, 0, 1.03), parent=hips)
    head = empty('Head', (0, 0, 1.53), parent=spine)

    # Hose und Gürtel (unten rund geschlossen, die Beine stecken oben darin)
    loft('Pelvis', [((0, 0, 0.8), 0, 0), ((0, 0, 0.82), 0.1, 0.07, 2.4), ((0, 0, 0.86), 0.165, 0.1, 2.4),
                    ((0, 0, 0.93), 0.192, 0.115, 2.4), ((0, -0.002, 0.965), 0.186, 0.113, 2.4),
                    ((0, -0.003, 1.0), 0.17, 0.108, 2.4), ((0, -0.005, 1.07), 0.158, 0.104, 2.4)],
         uniform, segs=24, parent=hips)
    loft('Belt', [((0, -0.004, 0.998), 0.178, 0.12, 2.8), ((0, -0.004, 1.045), 0.176, 0.119, 2.8)],
         strap, segs=24, parent=hips)
    box('Buckle', (0.05, 0.012, 0.036), (0, 0.121, 1.022), buckle, bevel=0.004, segs=1, parent=hips)

    # Oberkörper: Taille, Brust, Schultern, zum Hals hin schmal
    loft('Torso', [((0, -0.005, 0.99), 0.152, 0.1, 2.4), ((0, -0.005, 1.06), 0.158, 0.104, 2.4),
                   ((0, -0.004, 1.15), 0.166, 0.108, 2.4), ((0, -0.003, 1.25), 0.18, 0.114, 2.4),
                   ((0, -0.002, 1.34), 0.19, 0.116, 2.4), ((0, -0.004, 1.41), 0.19, 0.11, 2.6),
                   ((0, -0.008, 1.455), 0.15, 0.092, 2.4), ((0, -0.008, 1.48), 0.09, 0.07),
                   ((0, -0.006, 1.5), 0.062, 0.058)], uniform, segs=24, parent=spine)
    for sx in (-1, 1):
        sphere(f'Shoulder{sx}', 0.066, (0.2 * sx, 0, 1.415), uniform, scale=(1.0, 1.0, 1.06), segs=14, parent=spine)

    # Plattenträger mit Schulterriemen, Magazintaschen, Funkgerät und Trinkrucksack
    loft('PlateCarrier', [((0, 0.004, 1.07), 0.178, 0.128, 3.2), ((0, 0.006, 1.1), 0.184, 0.134, 3.2),
                          ((0, 0.008, 1.24), 0.188, 0.138, 3.2), ((0, 0.008, 1.35), 0.186, 0.136, 3.2),
                          ((0, 0.006, 1.395), 0.17, 0.128, 3.2), ((0, 0.004, 1.42), 0.14, 0.118, 3.0)],
         vest, segs=28, parent=spine)
    for sx in (-1, 1):
        loft(f'ShoulderStrap{sx}', [((0.12 * sx, 0.13, 1.395), 0.034, 0.009, 4), ((0.124 * sx, 0.095, 1.455), 0.034, 0.009, 4),
                                    ((0.127 * sx, 0.0, 1.479), 0.034, 0.009, 4), ((0.124 * sx, -0.09, 1.455), 0.034, 0.009, 4),
                                    ((0.12 * sx, -0.122, 1.395), 0.034, 0.009, 4)], vest, segs=8, parent=spine)
    for i, x in enumerate((-0.105, 0.0, 0.105)):
        y = 0.168 if x == 0 else 0.161
        box(f'Pouch{i}', (0.08, 0.05, 0.11), (x, y, 1.18), pouch, bevel=0.01, segs=1, parent=spine)
        box(f'PouchFlap{i}', (0.086, 0.056, 0.024), (x, y + 0.001, 1.243), pouch, bevel=0.006, segs=1, parent=spine)
    box('AdminPouch', (0.15, 0.03, 0.07), (0, 0.158, 1.315), pouch, bevel=0.008, segs=1, parent=spine)
    box('Radio', (0.05, 0.075, 0.13), (-0.211, -0.03, 1.2), gear, bevel=0.008, segs=1, parent=spine)
    cyl_between('Antenna', (-0.214, -0.05, 1.26), (-0.226, -0.08, 1.63), 0.005, 0.003, gear, segs=6, parent=spine)
    box('Backpack', (0.22, 0.06, 0.3), (0, -0.163, 1.24), pouch, bevel=0.025, segs=2, parent=spine)

    # Kopf mit Sturmhaube, Brille, Gehörschutz und Helm (hinten tiefer, über den Ohren hoch geschnitten)
    loft('Skull', [((0, 0.0, 1.46), 0.066, 0.062), ((0, 0.003, 1.52), 0.064, 0.062), ((0, 0.012, 1.555), 0.068, 0.074),
                   ((0, 0.016, 1.585), 0.08, 0.09), ((0, 0.014, 1.625), 0.09, 0.1), ((0, 0.008, 1.67), 0.089, 0.098),
                   ((0, 0.002, 1.71), 0.076, 0.085), ((0, -0.002, 1.738), 0.048, 0.055), ((0, -0.004, 1.75), 0, 0)],
         mask, segs=20, parent=head)

    def arc(rx, ry, cy, z, a0, a1, n):
        return [(rx * math.cos(a), cy + ry * math.sin(a), z) for a in
                (math.radians(a0 + (a1 - a0) * k / (n - 1)) for k in range(n))]

    loft('GoggleFrame', [(p, 0.024, 0.011, 4) for p in arc(0.094, 0.104, 0.012, 1.645, 22, 158, 11)],
         gear, segs=8, side=(0, 0, 1), parent=head)
    loft('GoggleLens', [(p, 0.018, 0.004, 4) for p in arc(0.1, 0.113, 0.012, 1.645, 40, 140, 9)],
         goggle, segs=8, side=(0, 0, 1), parent=head)
    for sx in (-1, 1):
        cyl(f'EarCup{sx}', 0.038, 0.032, (0.1 * sx, -0.006, 1.622), gear, axis='X', segs=14, bevel=0.005, parent=head)
    loft('ChinStrap', [(p, 0.005, 0.005) for p in [(-0.104, -0.012, 1.67), (-0.09, 0.012, 1.6), (-0.062, 0.05, 1.556),
                                                    (0, 0.08, 1.538), (0.062, 0.05, 1.556), (0.09, 0.012, 1.6),
                                                    (0.104, -0.012, 1.67)]], strap, segs=6, parent=head)

    # Rand: vorne knapp über der Brille, an den Seiten über dem Gehörschutz, hinten tief im Nacken
    def rim(th):
        s = math.sin(th)
        return 1.39 - 0.08 * max(0.0, s) + 0.51 * max(0.0, -s) ** 1.3

    shell('HelmetShell', (0, -0.006, 1.64), 0.13, (1.0, 1.1, 0.95), rim, helmet, cols=24, rows=7,
          thickness=0.009, parent=head)
    box('NvgMount', (0.046, 0.02, 0.036), (0, 0.13, 1.705), gear, bevel=0.006, segs=1, parent=head)
    for sx in (-1, 1):
        box(f'HelmetRail{sx}', (0.012, 0.1, 0.02), (0.124 * sx, -0.01, 1.685), gear, bevel=0.004, segs=1, parent=head)

    # Arme in Anschlagshaltung: Ärmel mit Armbinde (Teamfarbe) und Handschuh
    def arm(tag, S, E, W, fist, fsize, parent):
        S, E, W = Vector(S), Vector(E), Vector(W)
        d1 = (E - S).normalized()
        d2 = (W - E).normalized()
        loft(f'Sleeve{tag}', [(S - d1 * 0.02, 0.054, 0.054), (S + (E - S) * 0.3, 0.056, 0.056),
                              (S + (E - S) * 0.7, 0.051, 0.051), (E - d1 * 0.03, 0.049, 0.049),
                              (E + d2 * 0.03, 0.048, 0.048), (E + (W - E) * 0.45, 0.046, 0.046),
                              (E + (W - E) * 0.8, 0.04, 0.04), (W + d2 * 0.01, 0.041, 0.041)],
             uniform, segs=14, parent=parent)
        band = S + (E - S) * 0.42
        loft(f'Armband{tag}', [(band - d1 * 0.026, 0.0585, 0.0585), (band + d1 * 0.026, 0.0575, 0.0575)],
             helmet, segs=14, parent=parent)
        loft(f'Cuff{tag}', [(W - d2 * 0.012, 0.045, 0.045), (W + d2 * 0.025, 0.046, 0.046)], glove, segs=12, parent=parent)
        box(f'Fist{tag}', fsize, fist, glove, bevel=0.025, segs=3, parent=parent)

    arm('R', (0.2, 0, 1.42), (0.25, 0.14, 1.22), (0.12, 0.28, 1.3), (0.1, 0.3, 1.31), (0.08, 0.1, 0.085), spine)
    # linker Arm in zwei Varianten: am Handschutz (Gewehre) oder an der Schusshand (Pistole, Messer, Granate)
    long_arm = empty('ArmLLong', (-0.2, 0, 1.42), parent=spine)
    arm('L', (-0.2, 0, 1.42), (-0.15, 0.25, 1.22), (0.05, 0.53, 1.3), (0.07, 0.56, 1.31), (0.08, 0.1, 0.08), long_arm)
    short_arm = empty('ArmLShort', (-0.2, 0, 1.42), parent=spine)
    arm('LS', (-0.2, 0, 1.42), (-0.2, 0.13, 1.2), (0.0, 0.29, 1.28), (0.03, 0.31, 1.29), (0.075, 0.095, 0.08), short_arm)
    # Ursprung der Waffen liegt oben am Griff, knapp über der Faust
    empty('WeaponAnchor', (0.1, 0.3, 1.365), parent=spine)

    # Beine: ein durchgehendes Hosenbein je Seite (das Spiel biegt es am Knie), Knieschoner, Stiefel;
    # links eine Beintasche, rechts ein Holster
    for sx, tag in ((-1, 'L'), (1, 'R')):
        x = 0.1 * sx
        thigh = empty(f'Thigh{tag}', (x, 0, 0.93), parent=hips)
        shin = empty(f'Shin{tag}', (x, 0.01, 0.5), parent=thigh)
        loft(f'Leg{tag}', [((x, 0.0, 0.98), 0.074, 0.08), ((x, 0.0, 0.93), 0.088, 0.092), ((x, 0.002, 0.82), 0.087, 0.09),
                           ((x, 0.005, 0.7), 0.079, 0.083), ((x, 0.008, 0.6), 0.07, 0.074), ((x, 0.01, 0.55), 0.066, 0.07),
                           ((x, 0.012, 0.5), 0.064, 0.068), ((x, 0.008, 0.45), 0.062, 0.066), ((x, 0.0, 0.38), 0.064, 0.068),
                           ((x, -0.004, 0.3), 0.062, 0.065), ((x, -0.002, 0.22), 0.054, 0.056), ((x, 0.0, 0.15), 0.05, 0.052)],
             uniform, segs=16, parent=thigh)
        # Knieschoner: gebogenes Polster vorne um das Knie
        loft(f'KneePad{tag}', [((x + px, py, pz), 0.05, 0.011, 4) for px, py, pz in arc(0.073, 0.077, 0.012, 0.488, 35, 145, 7)],
             pad, segs=8, side=(0, 0, 1), parent=shin)
        loft(f'KneeStrap{tag}', [((x, 0.009, 0.458), 0.066, 0.07), ((x, 0.008, 0.474), 0.066, 0.07)], strap, segs=16, parent=shin)
        loft(f'BootShaft{tag}', [((x, 0.005, 0.04), 0.06, 0.066, 2.4), ((x, 0.0, 0.12), 0.06, 0.064),
                                 ((x, -0.003, 0.2), 0.061, 0.063), ((x, -0.003, 0.215), 0.056, 0.058)],
             boot, segs=16, parent=shin)
        # Fuß von der Ferse bis zur Spitze, vorne flacher und schmaler
        loft(f'BootFoot{tag}', [((x, -0.092, 0.075), 0, 0), ((x, -0.085, 0.075), 0.046, 0.055, 2.6),
                                ((x, -0.06, 0.078), 0.056, 0.068, 2.6), ((x, 0.0, 0.074), 0.058, 0.07, 2.6),
                                ((x, 0.06, 0.062), 0.058, 0.058, 2.6), ((x, 0.12, 0.052), 0.055, 0.046, 2.6),
                                ((x, 0.165, 0.047), 0.05, 0.039, 2.4), ((x, 0.193, 0.044), 0.04, 0.032, 2.2),
                                ((x, 0.206, 0.042), 0, 0)], boot, segs=16, parent=shin)
        profile(f'Sole{tag}', [(-0.09, 0.0), (0.185, 0.0), (0.208, 0.018), (0.203, 0.03), (-0.092, 0.03)], 0.116, sole,
                axis='X', offset=x, taper=[1, 0.9, 0.75, 0.75, 1], bevel=0.006, segs=1, parent=shin)
        if tag == 'L':
            box('CargoPocket', (0.034, 0.12, 0.14), (x - 0.083, 0.0, 0.72), uniform, bevel=0.012, segs=1, parent=thigh)
            box('CargoFlap', (0.04, 0.126, 0.026), (x - 0.085, 0.0, 0.796), uniform, bevel=0.008, segs=1, parent=thigh)
        else:
            box('HolsterPlate', (0.03, 0.085, 0.17), (x + 0.094, -0.005, 0.76), strap, bevel=0.008, segs=1, parent=thigh)
            box('Holster', (0.04, 0.07, 0.13), (x + 0.115, 0.0, 0.74), gear, bevel=0.012, segs=1, parent=thigh)
            box('HolsterGrip', (0.032, 0.035, 0.065), (x + 0.115, -0.022, 0.835), gear, bevel=0.008, segs=1, parent=thigh)
            # Beinriemen knapp über dem Hosenbein (dessen Querschnitt bei 0,7 und 0,8 m)
            for i, (z, rx, ry) in enumerate(((0.7, 0.079, 0.083), (0.8, 0.086, 0.089))):
                loft(f'LegStrap{i}', [((x, 0.004, z - 0.012), rx + 0.0045, ry + 0.0045),
                                      ((x, 0.004, z + 0.012), rx + 0.0045, ry + 0.0045)], strap, segs=16, parent=thigh)
    # Textur-Koordinaten braucht nur die Uniform (Stoff), alle anderen Teile sind einfarbig: ohne sie
    # wird die Datei kleiner, und an den Nähten der Koordinaten entstehen keine doppelten Ecken
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and o.data.materials and o.data.materials[0].name != 'Uniform':
            while o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers[0])
    return root


# ---------- Kisten ----------
def build_crates():
    wood = textured_mat('CrateWood', 'wood_planks')
    frame = textured_mat('CrateFrame', 'wood_planks')
    # Kanten nur einmal abgeschrägt (ein Segment): sieht im Spiel gleich aus, halb so viele Dreiecke
    for name, s, xo in (('Crate_S', 1.0, -0.8), ('Crate_L', 1.3, 0.9)):
        root = empty(name, (xo, 0, 0))
        t, inset = 0.08 * s, 0.03 * s
        box(f'{name}_Panels', (s - 2 * inset, s - 2 * inset, s - 2 * inset), (xo, 0, s / 2), wood,
            bevel=0.006, segs=1, uv_tile=1.0, parent=root)
        h = s / 2 - t / 2
        k = 0
        for sx in (-1, 1):
            for sy in (-1, 1):
                box(f'{name}_Post{k}', (t, t, s), (xo + sx * h, sy * h, s / 2), frame, bevel=0.008, segs=1,
                    uv_tile=1.0, uv_long=2, parent=root)
                k += 1
        for sy in (-1, 1):
            for zz in (t / 2, s - t / 2):
                box(f'{name}_BeamX{k}', (s - 2 * t, t, t), (xo, sy * h, zz), frame, bevel=0.008, segs=1,
                    uv_tile=1.0, uv_long=0, parent=root)
                k += 1
        for sx in (-1, 1):
            for zz in (t / 2, s - t / 2):
                box(f'{name}_BeamY{k}', (t, s - 2 * t, t), (xo + sx * h, 0, zz), frame, bevel=0.008, segs=1,
                    uv_tile=1.0, uv_long=1, parent=root)
                k += 1
        # Diagonalstrebe auf zwei Seiten
        diag = math.sqrt(2) * (s - 2 * t)
        for sy in (-1, 1):
            box(f'{name}_Brace{sy}', (diag - 0.02, 0.03, t * 0.9), (xo, sy * (s / 2 - inset - 0.012), s / 2),
                frame, bevel=0.006, segs=1, rot=(0, math.radians(45 * sy), 0), uv_tile=1.0, uv_long=0, parent=root)
        obj = join_meshes(list(root.children), f'{name}_Mesh', parent=root)
        print(f'PROP Kiste {name}: {triangle_count(obj)} Dreiecke')
    shrink_images(PROP_TEXTURE_SIZE)
    return None


# ---------- Munitionskiste (Finn 11.12.2026) ----------
def vc_mat(name, metal, rough):
    """Material, dessen Farbe aus den Eckfarben ('Col') kommt: Teile mit verschiedenen Farben
    in einem Draw Call."""
    from lib import _bsdf
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = mat(name, (1.0, 1.0, 1.0), metal, rough)
    nt = m.node_tree
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    nt.links.new(vc.outputs['Color'], _bsdf(m).inputs['Base Color'])
    return m


def flatten_colors(obj, final):
    """Farbe jedes Materials in die Ecken schreiben, danach nur noch ein Material (final)."""
    me = obj.data
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for poly in me.polygons:
        c = me.materials[poly.material_index].diffuse_color
        for li in poly.loop_indices:
            col.data[li].color = c
    me.materials.clear()
    me.materials.append(final)
    for poly in me.polygons:
        poly.material_index = 0
    me.color_attributes.active_color = col


def build_ammo():
    """Olivgrüne Munitionskiste aus Blech: Deckel an einem Scharnier hinten (Gelenk 'AmmoLid'),
    darin aufrecht stehende Patronen ('AmmoRounds', im Spiel nur bei offenem Deckel sichtbar)."""
    import bmesh, random
    from lib import _finish
    paint = mat('AmmoPaint', (0.085, 0.105, 0.052), 0.0, 0.6)
    edge = mat('AmmoEdge', (0.06, 0.075, 0.038), 0.0, 0.6)
    steel = mat('AmmoSteel', (0.03, 0.031, 0.033), 0.0, 0.5)
    yellow = mat('AmmoYellow', (0.66, 0.47, 0.05), 0.0, 0.6)
    inside = mat('AmmoInside', (0.028, 0.034, 0.018), 0.0, 0.8)
    brass = mat('AmmoBrass', (0.82, 0.56, 0.21), 1.0, 0.3)
    copper = mat('AmmoCopper', (0.72, 0.41, 0.2), 1.0, 0.3)
    box_mat = vc_mat('AmmoBox', 0.2, 0.55)
    round_mat = vc_mat('AmmoRound', 1.0, 0.3)

    L, D, H = 0.56, 0.3, 0.24   # Körper: Länge (X), Tiefe (Y), Höhe bis zur Deckelkante
    T = 0.012                    # Blechstärke
    root = empty('AmmoBox')
    body = []
    body.append(box('AB_Bottom', (L, D, T), (0, 0, T / 2), paint, bevel=0.002, segs=1))
    for sy in (-1, 1):
        body.append(box(f'AB_Wall{sy}', (L, T, H), (0, sy * (D / 2 - T / 2), H / 2), paint, bevel=0.002, segs=1))
    for sx in (-1, 1):
        body.append(box(f'AB_End{sx}', (T, D - 2 * T, H), (sx * (L / 2 - T / 2), 0, H / 2), paint, bevel=0.002, segs=1))
    # innen: dunkler Einsatz, auf dem die Patronen stehen (so hoch, dass die Spitzen über den Rand ragen:
    # aus Augenhöhe sieht man sonst nicht hinein)
    body.append(box('AB_Insert', (L - 2 * T, D - 2 * T, 0.09), (0, 0, T + 0.045), inside, bevel=0, segs=1))

    def band(tag, z, h, out, material):
        """Streifen rundum außen (Sockel, Sicken): vier Leisten, innen bleibt die Kiste hohl"""
        for sy in (-1, 1):
            body.append(box(f'AB_{tag}F{sy}', (L + 2 * out, out, h), (0, sy * (D / 2 + out / 2), z), material,
                            bevel=0.0015, segs=1))
        for sx in (-1, 1):
            body.append(box(f'AB_{tag}E{sx}', (out, D, h), (sx * (L / 2 + out / 2), 0, z), material,
                            bevel=0.0015, segs=1))

    band('Skid', 0.012, 0.024, 0.007, edge)
    band('RibLow', 0.062, 0.014, 0.004, paint)
    band('RibTop', 0.212, 0.014, 0.004, paint)

    # Beschriftung in Gelb auf beiden Längsseiten, darunter ein Strich und vorne das Kaliber
    for sy, facing in ((-1, '-X'), (1, '+X')):
        y = sy * (D / 2 + 0.0012)
        t = text_mesh(f'AB_Text{sy}', 'MUNITION', 0.058, (0, y, 0.148), yellow, facing=facing)
        t.rotation_euler = (0, 0, math.pi / 2)
        body.append(t)
        body.append(box(f'AB_Line{sy}', (0.33, 0.002, 0.009), (0, sy * (D / 2 + 0.001), 0.11), yellow, bevel=0, segs=1))
    t = text_mesh('AB_Cal', 'KAL. 7,62 MM', 0.026, (0, -(D / 2 + 0.0012), 0.087), yellow, facing='-X')
    t.rotation_euler = (0, 0, math.pi / 2)
    body.append(t)

    # Tragebügel an den Stirnseiten: zwei Laschen, Bügel hängt schräg nach unten
    for sx in (-1, 1):
        xo = sx * (L / 2 + 0.034)
        for sy in (-1, 1):
            body.append(box(f'AB_Clip{sx}{sy}', (0.012, 0.024, 0.03), (sx * (L / 2 + 0.006), sy * 0.065, 0.172), steel,
                            bevel=0.002, segs=1))
            body.append(cyl_between(f'AB_Arm{sx}{sy}', (sx * (L / 2 + 0.01), sy * 0.065, 0.17), (xo, sy * 0.065, 0.142),
                                    0.0055, 0.0055, steel, segs=8, bevel=0))
        body.append(cyl_between(f'AB_Bar{sx}', (xo, -0.071, 0.142), (xo, 0.071, 0.142), 0.0085, 0.0085, steel, segs=10,
                                bevel=0))
    # Verschluss vorne (Gegenstück am Körper) und Scharniere hinten
    body.append(box('AB_Catch', (0.07, 0.01, 0.036), (0, -(D / 2 + 0.005), H - 0.028), steel, bevel=0.002, segs=1))
    for sx in (-1, 1):
        body.append(cyl(f'AB_Hinge{sx}', 0.008, 0.06, (sx * 0.17, D / 2 + 0.006, H - 0.002), steel, axis='X', segs=10,
                        bevel=0))
    bpy.context.view_layer.update()
    obj = join_meshes(body, 'AmmoBody', parent=root)
    flatten_colors(obj, box_mat)
    print(f'PROP Munitionskiste Körper: {triangle_count(obj)} Dreiecke')

    # Deckel: Gelenk an der hinteren Oberkante, im Spiel um X gedreht
    hinge = empty('AmmoLid', (0, D / 2, H), parent=root)
    lid = []
    lid.append(box('AL_Top', (L + 0.016, D + 0.016, 0.014), (0, 0, H + 0.02), paint, bevel=0.003, segs=1))
    for sy in (-1, 1):
        lid.append(box(f'AL_Skirt{sy}', (L + 0.016, 0.006, 0.03), (0, sy * (D / 2 + 0.005), H + 0.006), paint,
                       bevel=0.0015, segs=1))
    for sx in (-1, 1):
        lid.append(box(f'AL_SkirtE{sx}', (0.006, D + 0.016, 0.03), (sx * (L / 2 + 0.005), 0, H + 0.006), paint,
                       bevel=0.0015, segs=1))
    # Dichtung (sieht man nur bei offenem Deckel)
    lid.append(box('AL_Seal', (L - 0.012, D - 0.012, 0.006), (0, 0, H + 0.011), inside, bevel=0, segs=1))
    # Tragegriff oben
    for sx in (-1, 1):
        lid.append(box(f'AL_Foot{sx}', (0.022, 0.034, 0.012), (sx * 0.09, 0, H + 0.032), steel, bevel=0.002, segs=1))
    lid.append(cyl_between('AL_Grip', (-0.09, 0, H + 0.043), (0.09, 0, H + 0.043), 0.0095, 0.0095, steel, segs=10,
                           bevel=0))
    # Hebel des Verschlusses vorne
    lid.append(box('AL_Latch', (0.05, 0.01, 0.052), (0, -(D / 2 + 0.013), H - 0.004), steel, bevel=0.002, segs=1))
    # zwei gelbe Querstreifen
    for sx in (-1, 1):
        lid.append(box(f'AL_Stripe{sx}', (0.024, D + 0.017, 0.002), (sx * 0.19, 0, H + 0.0272), yellow, bevel=0,
                       segs=1))
    obj = join_meshes(lid, 'AmmoLidMesh', parent=hinge)
    flatten_colors(obj, box_mat)
    print(f'PROP Munitionskiste Deckel: {triangle_count(obj)} Dreiecke')

    # Patronen: aufrecht in Reihen, ein paar fehlen schon
    rng = random.Random(11)
    segs = 8
    R, RN = 0.0165, 0.0095                 # Hülse, Hals
    HC, HS, HB = 0.105, 0.012, 0.046       # Hülse, Schulter, Geschoss
    step = 0.04
    nx, ny = 13, 6
    z0 = T + 0.09
    case = bmesh.new()
    tips = bmesh.new()

    def ring(bm, cx, cy, z, r):
        return [bm.verts.new((cx + r * math.cos(2 * math.pi * i / segs), cy + r * math.sin(2 * math.pi * i / segs), z))
                for i in range(segs)]

    def bridge(bm, a, b):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((a[i], a[j], b[j], b[i]))

    for ix in range(nx):
        for iy in range(ny):
            if rng.random() < 0.07:
                continue
            cx = (ix - (nx - 1) / 2) * step
            cy = (iy - (ny - 1) / 2) * step
            dz = rng.uniform(-0.005, 0.002)
            r0 = ring(case, cx, cy, z0, R)
            r1 = ring(case, cx, cy, z0 + HC + dz, R)
            r2 = ring(case, cx, cy, z0 + HC + HS + dz, RN)
            bridge(case, r0, r1)
            bridge(case, r1, r2)
            t0 = ring(tips, cx, cy, z0 + HC + HS + dz, RN)
            t1 = ring(tips, cx, cy, z0 + HC + HS + HB * 0.55 + dz, RN * 0.78)
            tip = tips.verts.new((cx, cy, z0 + HC + HS + HB + dz))
            bridge(tips, t0, t1)
            for i in range(segs):
                tips.faces.new((t1[i], t1[(i + 1) % segs], tip))
    parts = []
    for name, bm, material in (('AR_Case', case, brass), ('AR_Tip', tips, copper)):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        parts.append(_finish(name, bm, material, None, (0, 0, 0), 0, 0, 0, True))
    obj = join_meshes(parts, 'AmmoRounds', parent=root)
    flatten_colors(obj, round_mat)
    print(f'PROP Munitionskiste Patronen: {triangle_count(obj)} Dreiecke')
    return None


# ---------- Requisiten von Poly Haven: vereinfachen und bündeln ----------
PROP_SPECS = [
    # Name, Anteil der Dreiecke, der erhalten bleibt (Ziel: etwa 600 bis 1000 pro Requisit,
    # die Feinheiten übernimmt die Normal-Map)
    ('Barrel_01', 0.33), ('barrel_03', 0.5), ('wooden_crate_02', 0.15),
    ('old_military_crate', 0.05), ('concrete_road_barrier', 0.015), ('metal_jerrycan', 0.04),
]
# Requisiten sind im Spiel höchstens einen Meter groß: 512 Pixel reichen
PROP_TEXTURE_SIZE = 512


def shrink_images(size):
    for img in bpy.data.images:
        if img.size[0] > size or img.size[1] > size:
            img.scale(size, size)


def build_props():
    src = os.path.join(ROOT, 'assets-src', 'polyhaven')
    for pid, ratio in PROP_SPECS:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(src, pid, pid + '.gltf'))
        new = [o for o in bpy.data.objects if o not in before]
        names = []
        for i, o in enumerate(new):
            o.name = f'tmp_{pid}_{i}'
            names.append(o.name)
        meshes = [o for o in new if o.type == 'MESH']
        if ratio < 1:
            for m in meshes:
                d = m.modifiers.new('Decimate', 'DECIMATE')
                d.ratio = ratio
        root = empty(pid)
        obj = join_meshes(meshes, f'{pid}_Mesh', parent=root)
        for n in names:
            o = bpy.data.objects.get(n)
            if o is not None:
                bpy.data.objects.remove(o, do_unlink=True)
        print(f'PROP {pid}: {triangle_count(obj)} Dreiecke')
    shrink_images(PROP_TEXTURE_SIZE)


# ---------- Klappziel (Stahl-Silhouette) ----------
def build_target():
    steel = mat('TargetSteel', (0.07, 0.075, 0.08), 0.85, 0.48)
    paint = mat('TargetPaint', (0.8, 0.76, 0.66), 0.0, 0.66)
    head_paint = mat('TargetHeadPaint', (0.85, 0.3, 0.1), 0.0, 0.58)
    root = empty('Target')
    base = [box('BasePlate', (0.56, 0.34, 0.14), (0, 0.02, 0.07), steel, bevel=0.012, segs=2)]
    for sx in (-1, 1):
        base.append(box(f'Skid{sx}', (0.06, 0.5, 0.03), (0.22 * sx, 0.02, 0.015), steel, bevel=0.006))
    base.append(cyl('Hinge', 0.026, 0.5, (0, 0, 0.165), steel, axis='X'))
    join_meshes(base, 'Base')
    pivot = empty('Pivot', (0, 0, 0.165))
    steel_parts = [box('PostBar', (0.05, 0.05, 1.47), (0, 0.0, 0.165 + 0.735), steel, bevel=0.006, parent=pivot)]
    profile('Body', [(-0.15, 0.92), (0.15, 0.92), (0.23, 1.02), (0.23, 1.38), (0.14, 1.5), (-0.14, 1.5),
                     (-0.23, 1.38), (-0.23, 1.02)], 0.012, paint, axis='Y', offset=-0.031,
            bevel=0.004, segs=2, parent=pivot)
    profile('Head', [(-0.05, 1.535), (0.05, 1.535), (0.082, 1.57), (0.082, 1.67), (0.05, 1.705),
                     (-0.05, 1.705), (-0.082, 1.67), (-0.082, 1.57)], 0.012, head_paint, axis='Y',
            offset=-0.031, bevel=0.004, segs=2, parent=pivot)
    # Schrauben und Pfosten sind aus demselben Stahl: ein Mesh, ein Zeichenaufruf
    # (Treffer zählen über eigene, unsichtbare Trefferzonen im Spiel)
    for name, zz in (('BodyBolt0', 1.1), ('BodyBolt1', 1.34), ('HeadBolt', 1.62)):
        steel_parts.append(cyl(name, 0.011, 0.01, (0, -0.042, zz), steel, bevel=0.002, parent=pivot))
    join_meshes(steel_parts, 'Post', parent=pivot)
    parent_all(root)
    return root


# ---------- Raketenwerfer "Nashorn" (Rakete fliegt geradeaus) ----------
def launcher_grip(m, front_y):
    """Griffstück unter dem Rohr (Pistolengriff mit Abzug) und vorne ein zweiter Griff für die linke Hand."""
    box('GripMount', (0.034, 0.13, 0.042), (0, 0.025, 0.018), m['gun'], bevel=0.004)
    profile('Grip', [(-0.008, -0.004), (0.036, -0.004), (0.028, -0.03), (0.012, -0.115), (-0.026, -0.118),
                     (-0.032, -0.105), (-0.016, -0.03)], 0.03, m['polymer'], bevel=0.006, segs=3)
    trigger_group(m, 0.03, 0.105, -0.042, 0.042)
    box('FrontMount', (0.03, 0.05, 0.03), (0, front_y, 0.024), m['gun'], bevel=0.004)
    profile('FrontGrip', [(front_y - 0.022, 0.012), (front_y + 0.022, 0.012), (front_y + 0.018, -0.085),
                          (front_y - 0.02, -0.088)], 0.03, m['polymer'], bevel=0.006, segs=3)


def build_nashorn():
    m = M()
    root = empty('Nashorn')
    olive = mat('LauncherOlive', (0.12, 0.14, 0.075), 0.0, 0.82)
    warhead = mat('Warhead', (0.2, 0.24, 0.12), 0.15, 0.5)
    z = 0.078
    # Rohr: vorne offen (dunkel innen), hinten der Trichter für den Feuerstrahl
    tube('Tube', 0.038, 0.032, 0.96, (0, -0.06, z), olive)
    cyl('BoreIn', 0.0318, 0.9, (0, -0.06, z), m['bore'], bevel=0)
    cyl('Venturi', 0.064, 0.13, (0, -0.605, z), m['gun_dark'], r2=0.038)
    cyl('VenturiBore', 0.055, 0.004, (0, -0.669, z), m['bore'], bevel=0)
    cyl('MuzzleRing', 0.043, 0.03, (0, 0.405, z), m['gun'])
    cyl('RearRing', 0.043, 0.03, (0, -0.52, z), m['gun'])
    # Hitzeschutz aus Holz in der Mitte, eingefasst von zwei Ringen
    cyl('HeatGuard', 0.047, 0.3, (0, 0.05, z), m['wood'])
    for i, yy in enumerate((-0.1, 0.2)):
        cyl(f'GuardRing{i}', 0.049, 0.014, (0, yy, z), m['gun'])
    launcher_grip(m, 0.24)
    # Kimme und Korn oben auf dem Rohr
    box('RearSight', (0.022, 0.03, 0.05), (0, -0.04, z + 0.06), m['gun'], bevel=0.003)
    for sx in (-1, 1):
        box(f'RearEar{sx}', (0.006, 0.014, 0.014), (0.0075 * sx, -0.04, z + 0.091), m['gun_dark'], bevel=0.001)
    box('FrontSightBase', (0.018, 0.026, 0.056), (0, 0.33, z + 0.064), m['gun'], bevel=0.003)
    box('FrontPost', (0.0035, 0.005, 0.016), (0, 0.33, z + 0.1), m['gun_dark'], bevel=0.0006)
    # Optik links neben dem Rohr: im Anschlag schaut man hindurch, das Bild ist leicht orange
    # (Wunsch von Finn, 02.12.2026; im Spiel ui/optik.js und effects/toenung.js), daher auch die Gläser
    amber = mat('LensAmber', (0.2, 0.08, 0.015), 0.5, 0.06)
    ox, oz = -0.078, z + 0.044
    box('OpticBracket', (0.036, 0.08, 0.024), (-0.054, -0.01, z + 0.018), m['gun'], bevel=0.003)
    box('OpticBody', (0.036, 0.13, 0.05), (ox, -0.01, oz - 0.004), m['gun_dark'], bevel=0.005)
    cyl('OpticEyepiece', 0.0155, 0.04, (ox, -0.095, oz), m['gun_dark'])
    cyl('OpticEyecup', 0.021, 0.034, (ox, -0.13, oz), m['rubber'], r2=0.0165, bevel=0.003)
    cyl('OpticLensRear', 0.0135, 0.002, (ox, -0.114, oz), amber, bevel=0)
    cyl('OpticObjective', 0.0195, 0.035, (ox, 0.072, oz), m['gun_dark'])
    tube('OpticShade', 0.0215, 0.0185, 0.04, (ox, 0.105, oz), m['gun_dark'])
    cyl('OpticLensFront', 0.018, 0.002, (ox, 0.09, oz), amber, bevel=0)
    cyl('OpticKnobTop', 0.009, 0.014, (ox, -0.02, oz + 0.027), m['gun'], axis='Z')
    cyl('OpticKnobSide', 0.008, 0.012, (ox - 0.022, 0.02, oz - 0.004), m['gun'], axis='X')
    # Rakete vorne im Rohr (Round): verschwindet beim Schuss, kommt beim Nachladen wieder
    rnd = empty('Round', (0, 0.42, z))
    cyl('RoundStem', 0.029, 0.09, (0, 0.465, z), m['gun_dark'], parent=rnd)
    cyl('WarheadBack', 0.032, 0.06, (0, 0.54, z), warhead, r2=0.052, parent=rnd)
    cyl('WarheadMid', 0.052, 0.09, (0, 0.615, z), warhead, parent=rnd)
    cyl('WarheadNose', 0.052, 0.17, (0, 0.745, z), warhead, r2=0.013, parent=rnd)
    cyl('WarheadTip', 0.013, 0.035, (0, 0.847, z), m['steel'], r2=0.007, parent=rnd)
    cyl('WarheadBand', 0.0535, 0.012, (0, 0.6, z), m['gun_dark'], parent=rnd)
    arm(1, (0, 0.004, -0.058), (0.07, 0.085, 0.1), (0.13, -0.42, -0.26), m, hand_rot=(-0.2, 0, 0))
    left_arm((-0.012, 0.24, -0.04), (0.064, 0.09, 0.075), (-0.22, -0.02, -0.3), m, wrist=(-0.03, 0.2, -0.06))
    empty('Muzzle', (0, 0.56, z))
    empty('SightRear', (ox, -0.147, oz))
    empty('SightFront', (ox, 0.12, oz))
    parent_all(root)
    return root


# ---------- Lenkrakete "Habicht" (schaltet auf Bomber und Spähdrohnen auf) ----------
def build_habicht():
    m = M()
    root = empty('Habicht')
    olive = mat('LauncherOlive', (0.12, 0.14, 0.075), 0.0, 0.82)
    seeker = mat('Seeker', (0.03, 0.04, 0.06), 0.7, 0.06)
    z = 0.082
    # langes Startrohr mit Kappen an beiden Enden
    cyl('Tube', 0.042, 1.32, (0, 0.06, z), olive)
    cyl('FrontCap', 0.047, 0.04, (0, 0.705, z), m['gun_dark'])
    cyl('RearCap', 0.047, 0.05, (0, -0.585, z), m['gun_dark'])
    cyl('FrontBore', 0.036, 0.004, (0, 0.726, z), m['bore'], bevel=0)
    cyl('RearBore', 0.036, 0.004, (0, -0.611, z), m['bore'], bevel=0)
    for i, yy in enumerate((-0.25, 0.42)):
        cyl(f'Band{i}', 0.044, 0.02, (0, yy, z), m['gun_dark'])
    # Kasten mit Elektronik und Batterie unter dem Rohr
    box('Electronics', (0.05, 0.14, 0.04), (0, 0.11, z - 0.05), m['polymer'], bevel=0.006)
    launcher_grip(m, 0.3)
    cyl('Battery', 0.019, 0.07, (0.032, 0.3, -0.03), m['gun_dark'], axis='Z')
    # Zielgerät mit Optik links neben dem Rohr: im Anschlag schaut man hindurch, das Bild ist leicht
    # orange (Wunsch von Finn, 02.12.2026; im Spiel ui/optik.js und effects/toenung.js)
    amber = mat('LensAmber', (0.2, 0.08, 0.015), 0.5, 0.06)
    ox, oz = -0.09, z + 0.05
    box('SightBracket', (0.04, 0.1, 0.026), (-0.056, 0.03, z + 0.022), m['gun'], bevel=0.003)
    box('SightBody', (0.044, 0.15, 0.058), (ox, 0.03, oz - 0.004), m['polymer'], bevel=0.006)
    box('SightWindow', (0.032, 0.003, 0.034), (ox, 0.1055, oz), amber, bevel=0.001)
    box('SightHood', (0.04, 0.02, 0.006), (ox, 0.112, oz + 0.022), m['polymer'], bevel=0.002)
    cyl('SightEyepiece', 0.0155, 0.03, (ox, -0.06, oz), m['gun_dark'])
    cyl('SightEyecup', 0.021, 0.034, (ox, -0.092, oz), m['rubber'], r2=0.0165, bevel=0.003)
    cyl('SightLensRear', 0.0135, 0.002, (ox, -0.076, oz), amber, bevel=0)
    cyl('SightKnob', 0.009, 0.012, (ox - 0.026, 0.03, oz), m['gun'], axis='X')
    box('SightSwitch', (0.012, 0.016, 0.008), (ox, -0.02, oz + 0.029), m['gun'], bevel=0.002)
    # Suchkopf vorne im Rohr (Round): nach dem Schuss ist das Rohr vorne leer
    rnd = empty('Round', (0, 0.726, z))
    sphere('SeekerDome', 0.034, (0, 0.726, z), seeker, scale=(1, 0.55, 1), parent=rnd)
    torus('SeekerRing', 0.034, 0.004, (0, 0.726, z), m['gun'], axis='Y', parent=rnd)
    arm(1, (0, 0.004, -0.058), (0.07, 0.085, 0.1), (0.13, -0.42, -0.26), m, hand_rot=(-0.2, 0, 0))
    left_arm((-0.012, 0.3, -0.04), (0.064, 0.09, 0.075), (-0.22, -0.02, -0.3), m, wrist=(-0.03, 0.26, -0.06))
    empty('Muzzle', (0, 0.74, z))
    empty('SightRear', (ox, -0.109, oz))
    empty('SightFront', (ox, 0.105, oz))
    parent_all(root)
    return root


def build_textures():
    """Gemeinsame Oberflächen der Waffen (Abrieb, Stahl, Korn, Holz, Narbung, Stoff) als Bilder."""
    weapon_surfaces(os.path.join(ROOT, 'public', 'assets', 'textures', 'waffen'))


# Modelle mit Textur-Koordinaten an allen Teilen (für die gemeinsamen Oberflächen im Spiel)
WEAPON_MODELS = ('wolf', 'falke', 'adler', 'keiler', 'luchs', 'natter', 'kobra', 'hornisse', 'karambit', 'butterfly',
                 'he', 'flash', 'smoke', 'brand', 'nashorn', 'habicht')

BUILDS = [
    ('texturen', build_textures, None),
    ('wolf', build_wolf, (1.0, -0.2, 0.3)),
    ('falke', build_falke, (1.0, -0.2, 0.3)),
    ('adler', build_adler, (1.0, -0.2, 0.3)),
    ('keiler', build_keiler, (1.0, -0.2, 0.3)),
    ('luchs', build_luchs, (1.0, -0.2, 0.3)),
    ('natter', build_natter, (1.0, -0.3, 0.3)),
    ('kobra', build_kobra, (1.0, -0.3, 0.3)),
    ('hornisse', build_hornisse, (1.0, -0.3, 0.3)),
    ('karambit', build_karambit, (1.0, -0.3, 0.3)),
    ('butterfly', build_butterfly, (1.0, -0.3, 0.3)),
    ('he', build_he, (1.0, -0.6, 0.4)),
    ('flash', build_flash, (1.0, -0.6, 0.4)),
    ('smoke', build_smoke, (1.0, -0.6, 0.4)),
    ('brand', build_brand, (1.0, -0.6, 0.4)),
    ('nashorn', build_nashorn, (1.0, -0.2, 0.3)),
    ('habicht', build_habicht, (1.0, -0.2, 0.3)),
    ('crates', build_crates, (0.5, -1.0, 0.55)),
    ('ammo', build_ammo, (0.8, -1.0, 0.75)),
    ('target', build_target, (0.6, -1.0, 0.3)),
    ('props', build_props, (0.5, -1.0, 0.5)),
    ('soldier', build_soldier, (0.7, 1.0, 0.25)),
    *FLUGGERAETE,
    *FAHRZEUGE,
]

for name, fn, view in BUILDS:
    if ONLY and name not in ONLY:
        continue
    reset()
    if view is None:
        fn()
        continue
    # Waffen und Granaten: 10 cm pro Kachel, längs zur Waffe (Y)
    AUTO_UV['tile'] = 0.1 if name in WEAPON_MODELS else 0.12 if name == 'soldier' else None
    fn()
    export(f'{name}.glb', jpeg=name in ('props', 'crates', 'natter', 'karambit', 'butterfly', 'f22'), compact=name == 'f22')
    if PREVIEW:
        flug = name in [f[0] for f in FLUGGERAETE + FAHRZEUGE]
        render_preview(name, direction=view, **(dict(res=(1280, 720)) if flug else {}))
        if flug:
            # dazu von hinten oben und von unten
            render_preview(name + '_hinten', direction=(-0.7, -1.0, 0.5), res=(1280, 720))
            render_preview(name + '_unten', direction=(0.5, 0.4, -1.0), res=(1280, 720))
        elif name not in ('crates', 'target', 'props', 'soldier'):
            render_preview(name + '_detail', direction=(1.0, -0.12, 0.18), hide=('Hand', 'Wrist', 'Sleeve'))
        if name in ('natter', 'kobra', 'hornisse'):
            # so ähnlich sieht man die Pistole im Spiel: von links hinten oben
            render_preview(name + '_left', direction=(-1.0, -0.75, 0.5), res=(1280, 720), hide=('Hand', 'Wrist', 'Sleeve'))
        if name == 'soldier':
            # dazu von hinten links und von der Seite, nur mit dem Arm fürs Gewehr
            short = ('SleeveLS', 'ArmbandLS', 'CuffLS', 'FistLS')
            render_preview(name, direction=view, res=(1280, 720), hide=short)
            render_preview(name + '_back', direction=(-0.8, -1.0, 0.3), res=(1280, 720), hide=short)
            render_preview(name + '_side', direction=(1.0, 0.05, 0.1), res=(1280, 720), hide=short)
print('BUILD_DONE')
