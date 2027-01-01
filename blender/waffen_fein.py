"""Feine Fassung für Wolf, Luchs und Keiler (seit 01.01.2027): gerundete Gehäuse, Nieten, Hebel, Auswurffenster, geformte Schäfte.

Die Grundform in build_models.py bleibt für fremde Spieler, Boden und schwache Rechner stehen: ersetze() benennt die Teile, an
deren Stelle es feinere gibt, in <Name>Grob um; alles Neue heißt <Name>Fein. Im Spiel wählt src/weapons/fassung.js aus. Visiere,
Abzug, Leerobjekte und die Maße außen bleiben gleich, damit Zielen, Griffe und Nachladen stimmen. Die Materialien sind dieselben
wie an der Grundform (Skins hängen an deren Namen, und neue kosteten Zeichenaufrufe). Kein Teil darf mit Hand, Wrist
oder Sleeve anfangen: So heißen die Arme, und die nimmt das Spiel in Waffenkammer und fremder Hand heraus.
"""
import math
import bpy
from lib import box, cyl, loft, profile, torus


def ersetze(*namen):
    for n in namen:
        bpy.data.objects[n].name = n + 'Grob'


def quer(name, punkte, y0, y1, stoff, fase=0.0012, stufen=2, **k):
    """Querschnitt (x, z) längs der Waffe von y0 bis y1"""
    return profile(name + 'Fein', punkte, y1 - y0, stoff, axis='Y', offset=(y0 + y1) / 2, bevel=fase, segs=stufen, **k)


def spiegel(rechts):
    """rechte Hälfte eines Querschnitts von unten nach oben, links gespiegelt"""
    return rechts + [(-x, z) for x, z in reversed(rechts) if x > 1e-6]


def bogen(halb, z0, hoch, n=7):
    """Halbellipse von rechts nach links, für gewölbte Deckel"""
    return [(halb * math.cos(math.pi * i / (2 * n)), z0 + hoch * math.sin(math.pi * i / (2 * n))) for i in range(n + 1)]


def laengs(name, ringe, stoff, p=3.0, ecken=20, parent=None):
    """weiche Form aus Querschnitten (y, Mitte x, unten, oben, halbe Breite), Enden gerundet"""
    liste = []
    a, b = ringe[0], ringe[-1]
    d = math.copysign(0.0025, b[0] - a[0])
    # Stützring kurz hinter der Rundung: sonst verläuft ihre Schattierung über das ganze nächste Stück
    stuetz = lambda q, r, s: (q[0] + s * 2, *(u + (v - u) * min(1, abs(s * 2 / (r[0] - q[0]))) for u, v in zip(q[1:], r[1:])))
    for y, x, u, o, w in ((a[0], a[1], a[2] + 0.003, a[3] - 0.003, a[4] - 0.003), (a[0] + d * 0.4, a[1], a[2] + 0.0009, a[3] - 0.0009, a[4] - 0.0009),
                          (a[0] + d, *a[1:]), stuetz(a, ringe[1], d), *ringe[1:-1], stuetz(b, ringe[-2], -d), (b[0] - d, *b[1:]), (b[0] - d * 0.4, b[1], b[2] + 0.0009, b[3] - 0.0009, b[4] - 0.0009),
                          (b[0], b[1], b[2] + 0.003, b[3] - 0.003, b[4] - 0.003)):
        liste.append(((x, y, (u + o) / 2), w, (o - u) / 2, p))
    return loft(name + 'Fein', liste, stoff, segs=ecken, parent=parent)


def niete(name, x, y, z, stoff, r=0.0030, hoch=0.0012):
    """flacher Nietkopf auf der Seitenwand (x = Wand, Vorzeichen = Seite)"""
    return cyl(name + 'Fein', r, hoch * 2, (x, y, z), stoff, axis='X', segs=10, bevel=0.0007, bsegs=1)


def stift(name, y, z, breite, stoff, r=0.0026):
    """Querstift, auf beiden Seiten zu sehen"""
    return cyl(name + 'Fein', r, breite, (0, y, z), stoff, axis='X', segs=12, bevel=0.0005, bsegs=1)


def buegel(name, y0, y1, oben, unten, stoff, breite=0.0085, dick=0.0026):
    """Abzugsbügel aus einem gebogenen Blechstreifen"""
    aussen = [(y1 + 0.001, oben), (y1 + 0.001, unten + 0.012), (y1 - 0.003, unten + 0.004), (y1 - 0.011, unten),
              (y0 + 0.006, unten), (y0 - 0.002, unten + 0.003), (y0 - 0.005, unten + 0.010)]
    innen = [(y0 - 0.005 + dick, unten + 0.011), (y0 - 0.001, unten + 0.003 + dick), (y0 + 0.007, unten + dick),
             (y1 - 0.011, unten + dick), (y1 - 0.0045, unten + 0.006), (y1 + 0.001 - dick, unten + 0.013), (y1 + 0.001 - dick, oben)]
    return profile(name + 'Fein', aussen + innen, breite, stoff, bevel=0.0007, segs=1)


# ---------- Wolf, nach dem AKM ----------
def wolf(m):
    gun, dark, wood, bore = m['gun'], m['gun_dark'], m['wood'], m['bore']
    ersetze('Receiver', 'DustCover', 'RearSight', 'GasBlock', 'UpperGuard', 'LowerGuard', 'FrontSightBase', 'MuzzleBrake', 'Stock', 'Selector',
            'GuardBand', 'GuardBottom', 'GuardFront', 'ChargingHandle', 'Grip')
    # geprägtes Blechgehäuse, vorn der dickere Block, in dem der Lauf sitzt
    quer('Gehaeuse', spiegel([(0.0188, -0.0070), (0.0200, -0.0056), (0.0200, 0.0440), (0.0190, 0.0475)]), -0.100, 0.165, gun)
    quer('Laufblock', spiegel([(0.0190, -0.0075), (0.0211, -0.0055), (0.0211, 0.0400), (0.0195, 0.0500)]), 0.140, 0.196, gun, 0.0016)
    for s in (-1, 1):
        # Führungsleiste oben, Prägung über dem Magazin
        box(f'Leiste{s}Fein', (0.0022, 0.235, 0.0035), (0.0200 * s, 0.020, 0.0440), gun, bevel=0.0009, segs=1)
        profile(f'Praegung{s}Fein', [(0.0800, 0.0060), (0.0860, 0.0010), (0.1260, 0.0010), (0.1320, 0.0060), (0.1320, 0.0150), (0.1260, 0.0200), (0.0860, 0.0200), (0.0800, 0.0150)],
                0.0010, dark, offset=0.0201 * s, bevel=0.0004, segs=1)
        for i, (y, z) in enumerate(((0.150, 0.0310), (0.150, 0.0060), (0.183, 0.0180), (0.183, 0.0020))):
            niete(f'NieteV{i}{s}', 0.0211 * s, y, z, gun)
        for i, (y, z) in enumerate(((-0.088, 0.0330), (-0.088, 0.0020), (-0.060, 0.0005))):
            niete(f'NieteH{i}{s}', 0.0200 * s, y, z, gun)
        for i, y in enumerate((0.030, 0.056)):
            niete(f'Achse{i}{s}', 0.0200 * s, y, 0.0080, dark, 0.0026, 0.0008)
    # gewölbter Deckel mit Querrippen; rechts das offene Fenster mit dem Verschlussträger
    deckel = [(0.0184, 0.0465), *bogen(0.0184, 0.0520, 0.0172)]
    quer('Deckel', spiegel(deckel), -0.093, 0.158, gun, 0.0009, 1)
    quer('DeckelEnde', spiegel([(0.0165, 0.0465), *bogen(0.0165, 0.0510, 0.0150)]), -0.0975, -0.090, gun, 0.0020)
    rippe = [(0.0192, 0.0465), *bogen(0.0192, 0.0520, 0.0181)]
    for i, y in enumerate((-0.072, -0.052, -0.032, -0.012)):
        quer(f'Rippe{i}', spiegel(rippe), y - 0.0028, y + 0.0028, gun, 0.0011, 1)
    box('FensterFein', (0.0060, 0.094, 0.0150), (0.0172, 0.0980, 0.0535), bore, bevel=0.0015, segs=1)
    cyl('TraegerFein', 0.0078, 0.088, (0.0128, 0.0980, 0.0530), dark, segs=16, bevel=0.0010, bsegs=1)
    profile('SpanngriffFein', [(0.1290, 0.0490), (0.1290, 0.0560), (0.1450, 0.0560), (0.1500, 0.0520), (0.1500, 0.0490)], 0.0080, dark, offset=0.0200, bevel=0.0010, segs=1)
    cyl('SpannknopfFein', 0.0056, 0.0240, (0.0330, 0.1400, 0.0525), dark, axis='X', r2=0.0044, segs=16, bevel=0.0016)
    # Sicherungshebel: langer Blechhebel mit Drehpunkt
    profile('SicherungFein', [(-0.0520, 0.0190), (-0.0450, 0.0130), (-0.0330, 0.0150), (0.0500, 0.0330), (0.0640, 0.0345), (0.0640, 0.0400), (0.0480, 0.0420), (-0.0300, 0.0300), (-0.0470, 0.0300)],
            0.0018, gun, offset=0.0216, bevel=0.0006, segs=1)
    cyl('SicherungAchseFein', 0.0062, 0.0040, (0.0222, -0.0400, 0.0215), gun, axis='X', segs=18, bevel=0.0009, bsegs=1)
    profile('SicherungGriffFein', [(0.0500, 0.0335), (0.0640, 0.0345), (0.0640, 0.0375), (0.0500, 0.0370)], 0.0060, gun, offset=0.0240, bevel=0.0009, segs=1)
    # Kimmenfuß mit Keil und Schieber
    profile('KimmenfussFein', [(0.1780, 0.0500), (0.2330, 0.0500), (0.2330, 0.0800), (0.2260, 0.0860), (0.2160, 0.0880), (0.2120, 0.0930), (0.1830, 0.0930), (0.1780, 0.0880)],
            0.0215, gun, bevel=0.0014)
    cyl('KimmenachseFein', 0.0042, 0.0250, (0, 0.2200, 0.0820), dark, axis='X', segs=14, bevel=0.0006, bsegs=1)
    # Gasrohr: Entlastungsbohrungen vorn, Gasblock schräg zum Lauf
    for i in range(3):
        for s in (-1, 1):
            cyl(f'Bohrung{i}{s}Fein', 0.0024, 0.0030, (0.0100 * s, 0.4085 + i * 0.0060, 0.0740), bore, axis='X', segs=8, bevel=0)
    profile('GasblockFein', [(0.4200, 0.0830), (0.4440, 0.0830), (0.4480, 0.0790), (0.4480, 0.0620), (0.4620, 0.0450), (0.4620, 0.0240), (0.4300, 0.0240), (0.4300, 0.0450), (0.4200, 0.0600)],
            0.0220, gun, bevel=0.0018)
    cyl('GasringFein', 0.0125, 0.0080, (0, 0.4160, 0.0720), gun, segs=20, bevel=0.0010, bsegs=1)
    cyl('PutzstockFein', 0.0022, 0.1900, (0, 0.5000, 0.0160), dark, segs=10, bevel=0.0006, bsegs=1)
    # Handschutz: unten mit Griffwulst, oben mit Lüftungsschlitz
    laengs('Vorderholz', [(0.2000, 0, -0.0110, 0.0575, 0.0225), (0.2200, 0, -0.0180, 0.0580, 0.0245), (0.2600, 0, -0.0195, 0.0580, 0.0262), (0.3000, 0, -0.0200, 0.0580, 0.0272),
                           (0.3400, 0, -0.0180, 0.0580, 0.0262), (0.3750, 0, -0.0140, 0.0580, 0.0245), (0.3990, 0, -0.0110, 0.0570, 0.0230)], wood, 3.6, 24)
    laengs('Oberholz', [(0.2340, 0, 0.0610, 0.0830, 0.0160), (0.2600, 0, 0.0600, 0.0850, 0.0172), (0.3200, 0, 0.0600, 0.0850, 0.0174), (0.3800, 0, 0.0600, 0.0840, 0.0168), (0.4000, 0, 0.0610, 0.0825, 0.0155)], wood, 3.0, 20)
    quer('Schelle', spiegel([(0.0175, -0.0170), (0.0250, -0.0100), (0.0255, 0.0450), (0.0215, 0.0590)]), 0.3980, 0.4100, gun, 0.0018)
    # Kornträger
    profile('KorntraegerFein', [(0.5180, 0.0230), (0.5520, 0.0230), (0.5520, 0.0480), (0.5480, 0.0880), (0.5460, 0.0960), (0.5330, 0.0960), (0.5310, 0.0880), (0.5200, 0.0560), (0.5180, 0.0480)], 0.0190, gun, bevel=0.0018)
    cyl('KornringFein', 0.0135, 0.0340, (0, 0.5350, 0.0350), gun, segs=20, bevel=0.0012, bsegs=1)
    # Mündung: schräg angeschnittene Mutter mit Rastkerbe
    cyl('MuendungsmutterFein', 0.0128, 0.0280, (0, 0.5860, 0.0350), gun, segs=22, bevel=0.0012)
    cyl('MuendungslippeFein', 0.0120, 0.0260, (0, 0.6120, 0.0350), gun, r2=0.0104, segs=22, bevel=0.0012)
    torus('MuendungsrilleFein', 0.0124, 0.0009, (0, 0.6000, 0.0350), dark, axis='Y', seg=20, rseg=4)
    # Griffstück und Schaft
    profile('GriffFein', [(-0.0110, -0.0040), (0.0340, -0.0040), (0.0320, -0.0160), (0.0250, -0.0340), (0.0200, -0.0620), (0.0155, -0.0950), (0.0120, -0.1150), (0.0000, -0.1185), (-0.0250, -0.1185),
                          (-0.0310, -0.1060), (-0.0240, -0.0700), (-0.0160, -0.0320)], 0.0305, wood, bevel=0.0090, segs=4, angle=25,
            taper=[1, 1, 0.94, 0.92, 0.98, 1.0, 1.0, 0.98, 1.04, 1.04, 1.0, 0.96])
    buegel('Buegel', 0.030, 0.105, -0.005, -0.0445, gun)
    box('MagazinhalterFein', (0.0110, 0.0060, 0.0200), (0, 0.0985, -0.0180), gun, bevel=0.0012, segs=1, rot=(0.25, 0, 0))
    laengs('Schaft', [(-0.0970, 0, 0.0000, 0.0500, 0.0170), (-0.1150, 0, -0.0060, 0.0495, 0.0180), (-0.1500, 0, -0.0215, 0.0465, 0.0190), (-0.2000, 0, -0.0440, 0.0420, 0.0198), (-0.2500, 0, -0.0660, 0.0375, 0.0205),
                      (-0.3050, 0, -0.0870, 0.0320, 0.0205)], wood, 2.9, 24)
    quer('Schaftblech', spiegel([(0.0160, -0.0040), (0.0192, -0.0010), (0.0192, 0.0460), (0.0160, 0.0515)]), -0.1040, -0.0960, gun, 0.0014)
    for i, z in enumerate((0.0070, -0.0600)):
        cyl(f'Schaftschraube{i}Fein', 0.0042, 0.0030, (0, -0.3135, z), dark, segs=12, bevel=0.0006, bsegs=1)
    torus('RiemenoeseFein', 0.0085, 0.0013, (-0.0215, -0.2500, -0.0360), gun, axis='X', seg=14, rseg=5)
    # Magazin: Sicken auf den Seiten
    mag = bpy.data.objects['Mag']
    for i, (a, b) in enumerate((((0.0860, -0.0140), (0.1180, -0.1830)), ((0.1040, -0.0140), (0.1370, -0.1790)), ((0.1210, -0.0140), (0.1550, -0.1740)))):
        pk = [(a[0] + (b[0] - a[0]) * t ** 1.9, a[1] + (b[1] - a[1]) * t) for t in (0, 0.25, 0.5, 0.75, 1)]
        profile(f'Sicke{i}Fein', [(y, z) for y, z in pk] + [(y + 0.0065, z) for y, z in reversed(pk)], 0.0285, dark, bevel=0.0010, segs=1, parent=mag)
    profile('MagazinbodenFein', [(0.1165, -0.2120), (0.1180, -0.2180), (0.1800, -0.2030), (0.1785, -0.1970)], 0.0290, dark, bevel=0.0012, segs=1, parent=mag)


# ---------- Luchs, nach dem M4 ----------
def luchs(m, alu):
    dark, poly, bore = m['gun_dark'], m['polymer'], m['bore']
    ersetze('Lower', 'MagWell', 'Upper', 'RailGuard', 'ChargingHandle', 'ForwardAssist', 'EjectPort', 'FlashHider', 'Grip', 'Stock', 'GuardBottom', 'GuardFront')
    # Oberteil: unten gerade, darüber die runde Bahn des Verschlusses, oben schmal zur Schiene
    quer('Oberteil', spiegel([(0.0150, 0.0265), (0.0166, 0.0280), (0.0172, 0.0350), (0.0170, 0.0440), (0.0155, 0.0520), (0.0125, 0.0590), (0.0105, 0.0630), (0.0105, 0.0665)]), -0.0650, 0.1350, alu, 0.0008, 1)
    cyl('LaufmutterFein', 0.0195, 0.0070, (0, 0.1370, 0.0400), dark, segs=24, bevel=0.0012)
    # Unterteil mit Magazinschacht, Stiften und Hebeln
    profile('UnterteilFein', [(-0.0650, 0.0262), (0.1330, 0.0262), (0.1380, 0.0215), (0.1390, 0.0000), (0.1390, -0.0200), (0.0620, -0.0200), (0.0560, -0.0185), (-0.0300, -0.0185), (-0.0520, -0.0140), (-0.0660, 0.0010), (-0.0690, 0.0120), (-0.0690, 0.0225)],
            0.0325, alu, bevel=0.0018)
    profile('SchachtFein', [(0.0620, 0.0120), (0.0700, 0.0160), (0.1340, 0.0160), (0.1395, 0.0120), (0.1400, -0.0420), (0.1420, -0.0470), (0.0600, -0.0490), (0.0615, -0.0430)], 0.0368, alu, bevel=0.0022)
    quer('Schachtlippe', [(-0.0198, -0.0485), (0.0198, -0.0485), (0.0188, -0.0420), (-0.0188, -0.0420)], 0.0590, 0.1430, alu, 0.0014)
    for i, (y, z, r) in enumerate(((0.1260, 0.0195, 0.0040), (-0.0560, 0.0170, 0.0040), (0.0160, 0.0020, 0.0024), (0.0400, 0.0030, 0.0024))):
        stift(f'Stift{i}', y, z, 0.0372 if i == 0 else 0.0348, dark, r)
    for s in (-1, 1):
        for i in range(4):
            box(f'Schachtrippe{i}{s}Fein', (0.0014, 0.0026, 0.0330), (0.0186 * s, 0.0800 + i * 0.0140, -0.0160), alu, bevel=0.0005, segs=1)
    # rechts: Auswurffenster mit Klappe, Hülsenabweiser, Schließhilfe, Magazintaste mit Schutzrand
    box('FensterFein', (0.0040, 0.0560, 0.0170), (0.0158, 0.0520, 0.0440), bore, bevel=0.0010, segs=1)
    cyl('VerschlussFein', 0.0078, 0.0520, (0.0094, 0.0520, 0.0440), dark, segs=14, bevel=0.0008, bsegs=1)
    profile('KlappeFein', [(0.0250, 0.0285), (0.0790, 0.0285), (0.0790, 0.0345), (0.0250, 0.0345)], 0.0030, dark, offset=0.0182, bevel=0.0009, segs=1)
    profile('AbweiserFein', [(0.0060, 0.0360), (0.0210, 0.0360), (0.0210, 0.0520), (0.0130, 0.0540)], 0.0110, alu, offset=0.0175, bevel=0.0022)
    cyl('SchliesshilfeFein', 0.0062, 0.0230, (0.0190, -0.0180, 0.0500), alu, axis='Y', segs=16, bevel=0.0010, bsegs=1)
    cyl('SchliessknopfFein', 0.0052, 0.0080, (0.0190, -0.0330, 0.0500), dark, axis='Y', segs=12, bevel=0.0012, bsegs=1)
    cyl('MagazintasteFein', 0.0046, 0.0050, (0.0190, 0.0500, 0.0080), dark, axis='X', segs=14, bevel=0.0008, bsegs=1)
    profile('TastenrandFein', [(0.0420, 0.0155), (0.0600, 0.0155), (0.0600, 0.0125), (0.0450, 0.0125), (0.0450, 0.0010), (0.0420, 0.0010)], 0.0040, alu, offset=0.0172, bevel=0.0008, segs=1)
    # links: Verschlussfang und Sicherungshebel
    profile('FangFein', [(0.0520, -0.0020), (0.0580, -0.0020), (0.0590, 0.0110), (0.0620, 0.0170), (0.0620, 0.0240), (0.0480, 0.0240), (0.0480, 0.0170), (0.0520, 0.0110)], 0.0036, dark, offset=-0.0178, bevel=0.0009, segs=1)
    cyl('SicherungAchseFein', 0.0050, 0.0035, (-0.0176, -0.0090, 0.0060), dark, axis='X', segs=14, bevel=0.0008, bsegs=1)
    profile('SicherungFein', [(-0.0110, 0.0030), (-0.0070, 0.0030), (0.0110, 0.0035), (0.0110, 0.0075), (-0.0070, 0.0090), (-0.0110, 0.0090)], 0.0040, dark, offset=-0.0196, bevel=0.0010, segs=1)
    # Spannhebel: flaches T hinter der Schiene
    profile('SpannhebelFein', [(-0.0800, 0.0590), (-0.0640, 0.0590), (-0.0640, 0.0665), (-0.0800, 0.0665)], 0.0150, alu, bevel=0.0010, segs=1)
    for s in (-1, 1):
        profile(f'Spannfluegel{s}Fein', [(-0.0810, 0.0600), (-0.0720, 0.0600), (-0.0720, 0.0660), (-0.0810, 0.0660)], 0.0120, dark, offset=0.0125 * s, bevel=0.0014)
    # achteckiger Handschutz mit Schlitzen
    acht = [(0.0115, 0.0140), (0.0212, 0.0245), (0.0212, 0.0530), (0.0130, 0.0650)]
    quer('Laufschutz', spiegel(acht), 0.1400, 0.3740, poly, 0.0011, 2)
    for i in range(5):
        y = 0.1750 + i * 0.0400
        for s in (-1, 1):
            profile(f'Schlitz{i}{s}Fein', [(y - 0.0140, 0.0385), (y - 0.0110, 0.0350), (y + 0.0110, 0.0350), (y + 0.0140, 0.0385), (y + 0.0110, 0.0420), (y - 0.0110, 0.0420)], 0.0010, bore, offset=0.0209 * s, bevel=0)
            box(f'Schraegschlitz{i}{s}Fein', (0.0062, 0.0270, 0.0010), (0.0169 * s, y, 0.0592), bore, bevel=0, rot=(0, math.radians(55.7) * s, 0))
    for s in (-1, 1):
        for y in (0.1480, 0.3640):
            niete(f'Schutzschraube{y:.3f}{s}', 0.0212 * s, y, 0.0385, dark, 0.0030, 0.0006)
    # Gasabnahme vor dem Handschutz, Mündungsfeuerdämpfer mit Schlitzen
    quer('Gasblock', spiegel([(0.0090, 0.0235), (0.0115, 0.0260), (0.0115, 0.0480), (0.0070, 0.0560)]), 0.3760, 0.3960, dark, 0.0016)
    cyl('DaempferFein', 0.0108, 0.0420, (0, 0.5690, 0.0350), dark, segs=20, bevel=0.0012)
    cyl('DaempferbundFein', 0.0092, 0.0120, (0, 0.5440, 0.0350), dark, segs=20, bevel=0.0010, bsegs=1)
    for i in range(5):
        a = math.radians(18 + 36 * i)
        box(f'Daempferschlitz{i}Fein', (0.0026, 0.0250, 0.0012), (0.0105 * math.cos(a), 0.5700, 0.0350 + 0.0105 * math.sin(a)), bore, bevel=0, rot=(0, math.pi / 2 - a, 0))
    # Pufferrohr mit Kronenmutter und Rastleiste, Schiebeschaft
    cyl('KronenmutterFein', 0.0182, 0.0090, (0, -0.0740, 0.0350), dark, segs=12, bevel=0.0010, bsegs=1)
    quer('Endplatte', spiegel([(0.0120, 0.0110), (0.0170, 0.0180), (0.0170, 0.0450), (0.0110, 0.0530)]), -0.0695, -0.0650, dark, 0.0008, 1)
    box('RastleisteFein', (0.0090, 0.1180, 0.0070), (0, -0.1400, 0.0180), alu, bevel=0.0015, segs=1)
    for i in range(5):
        cyl(f'Rast{i}Fein', 0.0026, 0.0010, (0, -0.0950 - i * 0.0200, 0.0143), bore, axis='Z', segs=8, bevel=0)
    laengs('SchaftRohr', [(-0.1960, 0, 0.0120, 0.0560, 0.0205), (-0.2300, 0, 0.0100, 0.0570, 0.0220), (-0.2800, 0, 0.0080, 0.0570, 0.0225), (-0.3170, 0, 0.0060, 0.0560, 0.0225)], poly, 3.0, 20)
    profile('SchaftFein', [(-0.2000, 0.0200), (-0.3170, 0.0300), (-0.3180, -0.0700), (-0.3080, -0.0760), (-0.2960, -0.0740), (-0.2700, -0.0480), (-0.2400, -0.0160), (-0.2040, 0.0060)], 0.0340, poly, bevel=0.0060, segs=3)
    for s in (-1, 1):
        profile(f'Schaftmulde{s}Fein', [(-0.2500, 0.0050), (-0.3020, 0.0050), (-0.3030, -0.0560), (-0.2960, -0.0570)], 0.0012, dark, offset=0.0168 * s, bevel=0.0004, segs=1)
    profile('GriffFein', [(-0.0180, -0.0180), (0.0230, -0.0180), (0.0190, -0.0330), (0.0120, -0.0520), (0.0150, -0.0600), (0.0070, -0.0780), (0.0000, -0.1200), (-0.0330, -0.1230), (-0.0410, -0.1120), (-0.0320, -0.0700), (-0.0265, -0.0420), (-0.0300, -0.0250)],
            0.0300, poly, bevel=0.0080, segs=4, angle=25)
    buegel('Buegel', 0.025, 0.066, -0.0185, -0.0445, alu)
    mag = bpy.data.objects['Mag']
    for i in range(3):
        y = 0.0840 + i * 0.0165
        profile(f'Sicke{i}Fein', [(y, -0.0300), (y + 0.0010, -0.0900), (y + 0.0062, -0.1560), (y + 0.0135, -0.1960), (y + 0.0195, -0.1950), (y + 0.0122, -0.1550), (y + 0.0070, -0.0900), (y + 0.0060, -0.0300)], 0.0262, dark, bevel=0.0008, segs=1, parent=mag)
    profile('MagazinbodenFein', [(0.0830, -0.2060), (0.0840, -0.2130), (0.1430, -0.2030), (0.1410, -0.1965)], 0.0280, dark, bevel=0.0014, segs=1, parent=mag)


# ---------- Keiler, nach der Remington 870 ----------
def keiler(m, recv):
    gun, dark, wood, bore, rubber = m['gun'], m['gun_dark'], m['wood'], m['bore'], m['rubber']
    ersetze('Receiver', 'EjectPort', 'LoadingPort', 'PumpWood', *[f'PumpGroove{i}' for i in range(5)], 'Stock', 'Grip', 'ButtPad', 'MagCap', 'BarrelClamp', 'GuardBottom', 'GuardFront')
    # gefrästes Gehäuse: oben rund, hinten zum Schaft hin abfallend
    schnitt = [(0.0165, -0.0120), (0.0192, -0.0095), (0.0198, 0.0000), (0.0198, 0.0300), *bogen(0.0198, 0.0330, 0.0170, 6)]
    quer('Gehaeuse', spiegel(schnitt), -0.0250, 0.1400, recv, 0.0010, 1)
    laengs('GehaeuseEnde', [(-0.0200, 0, -0.0120, 0.0498, 0.0197), (-0.0400, 0, -0.0120, 0.0470, 0.0196), (-0.0540, 0, -0.0120, 0.0400, 0.0188), (-0.0640, 0, -0.0110, 0.0310, 0.0175)], recv, 3.4, 24)
    for i in range(5):
        cyl(f'Rille{i}Fein', 0.0004, 0.1500, (0.0040 * (i - 2), 0.0580, 0.0496 - 0.0009 * (i - 2) ** 2 * 0.5), dark, segs=6, bevel=0)
    # Auswurffenster mit Verschluss, Ladeöffnung mit Zubringer
    box('FensterFein', (0.0050, 0.0720, 0.0200), (0.0178, 0.0650, 0.0270), bore, bevel=0.0016, segs=1)
    cyl('VerschlussFein', 0.0092, 0.0670, (0.0106, 0.0650, 0.0275), gun, segs=18, bevel=0.0010, bsegs=1)
    box('AuszieherFein', (0.0016, 0.0300, 0.0036), (0.0198, 0.0800, 0.0285), dark, bevel=0.0005, segs=1)
    box('LadeoeffnungFein', (0.0270, 0.0760, 0.0030), (0, 0.0750, -0.0115), bore, bevel=0.0010, segs=1)
    profile('ZubringerFein', [(0.0420, -0.0120), (0.1080, -0.0120), (0.1060, -0.0140), (0.0440, -0.0140)], 0.0190, gun, bevel=0.0006, segs=1)
    # Abzugsblech mit Querstiften und Sicherungsknopf
    profile('AbzugsblechFein', [(-0.0560, -0.0100), (0.0340, -0.0100), (0.0300, -0.0165), (-0.0500, -0.0165)], 0.0240, recv, bevel=0.0018)
    stift('StiftV', 0.0260, -0.0040, 0.0412, gun, 0.0030)
    stift('StiftH', -0.0420, -0.0040, 0.0404, gun, 0.0030)
    buegel('Buegel', 0.0300, 0.1000, -0.0110, -0.0475, recv, 0.0095)
    cyl('SicherungFein', 0.0036, 0.0150, (0, 0.0265, -0.0200), dark, axis='X', segs=12, bevel=0.0008, bsegs=1)
    # Magazinrohr: geriffelte Kappe, Laufring und Haltering
    cyl('KappeFein', 0.0128, 0.0240, (0, 0.6200, 0.0030), gun, segs=24, bevel=0.0020)
    for i in range(4):
        torus(f'Kappenrille{i}Fein', 0.0127, 0.0007, (0, 0.6130 + i * 0.0040, 0.0030), dark, axis='Y', seg=20, rseg=4)
    quer('Laufring', spiegel([(0.0110, -0.0080), (0.0142, 0.0030), (0.0125, 0.0140), (0.0125, 0.0230), (0.0146, 0.0350), (0.0110, 0.0462)]), 0.5790, 0.5930, gun, 0.0016)
    cyl('GehaeusebundFein', 0.0150, 0.0080, (0, 0.1440, 0.0350), gun, segs=24, bevel=0.0012, bsegs=1)
    # Vorderschaft: Rillen ins Holz gedreht, die Enden glatt
    pump = bpy.data.objects['Pump']
    ringe = [(0.2240, 0, -0.0200, 0.0190, 0.0215), (0.2330, 0, -0.0222, 0.0205, 0.0236), (0.2440, 0, -0.0230, 0.0208, 0.0242)]
    for i in range(10):
        y = 0.2480 + i * 0.0116
        ringe += [(y, 0, -0.0232, 0.0208, 0.0244), (y + 0.0040, 0, -0.0232, 0.0208, 0.0244), (y + 0.0054, 0, -0.0208, 0.0196, 0.0222), (y + 0.0086, 0, -0.0208, 0.0196, 0.0222), (y + 0.0100, 0, -0.0232, 0.0208, 0.0244)]
    ringe += [(0.3680, 0, -0.0232, 0.0208, 0.0244), (0.3850, 0, -0.0222, 0.0200, 0.0234), (0.3960, 0, -0.0195, 0.0180, 0.0210)]
    laengs('Vorderschaft', ringe, wood, 3.2, 22, pump)
    # Schaft mit Kolbenhals, gerippte Gummikappe
    laengs('Schaft', [(-0.0570, 0, -0.0100, 0.0290, 0.0165), (-0.0800, 0, -0.0180, 0.0270, 0.0172), (-0.1200, 0, -0.0400, 0.0235, 0.0184), (-0.1800, 0, -0.0700, 0.0190, 0.0196), (-0.2500, 0, -0.0950, 0.0130, 0.0205),
                      (-0.3390, 0, -0.1140, 0.0050, 0.0210)], wood, 2.7, 26)
    profile('GriffFein', [(-0.0300, -0.0110), (0.0260, -0.0130), (0.0210, -0.0300), (0.0150, -0.0520), (0.0100, -0.0850), (0.0050, -0.1130), (-0.0060, -0.1180), (-0.0330, -0.1180), (-0.0395, -0.1060), (-0.0340, -0.0750), (-0.0320, -0.0400)], 0.0320, wood, bevel=0.0095, segs=4, angle=25)
    laengs('Gummikappe', [(-0.3390, 0, -0.1160, 0.0070, 0.0214), (-0.3450, 0, -0.1160, 0.0070, 0.0214), (-0.3456, 0, -0.1145, 0.0055, 0.0200), (-0.3474, 0, -0.1145, 0.0055, 0.0200), (-0.3480, 0, -0.1160, 0.0070, 0.0214),
                          (-0.3520, 0, -0.1160, 0.0070, 0.0214), (-0.3580, 0, -0.1130, 0.0040, 0.0195)], rubber, 3.0, 22)
