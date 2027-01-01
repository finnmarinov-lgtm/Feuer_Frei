"""Raketenwerfer (seit 27.12.2026 nach echten Vorbildern, Finns Wunsch: „die Waffen realistischer machen … also die
Raketenwerfer und so“).

Nashorn: nach der RPG-7 mit Optik PGO-7 und Hohlladungsgeschoss PG-7V. Rohr mit Schulterholz zwischen zwei Bändern, dahinter
die Brennkammer mit Schweißnaht und der Trichter; Abzugskasten mit Hahn, vorn ein zweiter Griff an einer Schelle.
Habicht: nach der FIM-92 Stinger mit Nachtsichtgerät AN/PAS-18. Startrohr aus Glasfaser mit Kappen, darunter das Griffstück mit
Batterie-Kühleinheit, rechts vorn die ausgeklappte Antenne der Freund-Feind-Abfrage, Trageriemen, Schulterpolster.

Beide: feine Fassung (Ich-Ansicht ab Mittel, Menü) und grobe auf EINER gemalten Haut (waffen_bau.py, waffen_haut.py), im Spiel
ein Zeichenaufruf statt zehn. Im Spiel gesuchte Namen: Muzzle, SightRear, SightFront, Round (Rakete im Rohr), Flug (Rakete im
Flug, src/weapons/rockets.js), ArmL und die Hände. Griffpunkte, Mündung und Visierlinie sind dieselben wie vorher.
Aufschriften sind erfunden, keine Firmen- oder Truppennamen.
"""
import math
import numpy as np
from waffen_bau import dreh, kasten, kugel, platte, ring, schraube, stab, welle, zug
from waffen_haut import (GELB, ROT, RUSS, STAUB, WEISS, abrieb, aufkleber, bauen, druck, einschnitt, karo, r3, rahmen, rgb, rillen,
                         schweissnaht, stufe, warndreieck)

OLIV = rgb(88, 94, 66)
OLIV_ROHR = rgb(94, 98, 71)
SCHWARZ = rgb(43, 44, 46)
DUNKELOLIV = rgb(66, 71, 52)
BRAUN = rgb(84, 50, 32)
TINTE = rgb(28, 27, 25)


# ---------- gemeinsame Teile ----------
def abzug(n, holz, x=0.0135):
    """Bügel, Abzug und Pistolengriff (dieselben Maße wie bei den Gewehren, dort sitzt die Hand)"""
    zug(n, 'buegel', [((0, 0.103, 0.004), 0.0046, 0.0013), ((0, 0.1055, -0.018), 0.0046, 0.0013), ((0, 0.103, -0.033), 0.0046, 0.0013),
                      ((0, 0.094, -0.0415), 0.0046, 0.0013), ((0, 0.075, -0.0435), 0.0046, 0.0013), ((0, 0.048, -0.0435), 0.0046, 0.0013),
                      ((0, 0.034, -0.0405), 0.0046, 0.0013), ((0, 0.022, -0.032), 0.0046, 0.0013)], 8, 'stahl', form=5, dichte=0.9, grob=4)
    platte(n, 'abzug', [(0.0505, 0.004), (0.060, 0.004), (0.0592, -0.012), (0.0612, -0.021), (0.0662, -0.0295), (0.0625, -0.0325), (0.0565, -0.026), (0.0525, -0.014)],
           0.0068, 'x', ('stahl', dict(ton=1.3, ab=0.34)), fase=0.0016, stufen=2, dichte=1.1)
    P = [(-0.010, 0.0), (0.036, 0.0), (0.0295, -0.030), (0.0235, -0.070), (0.0135, -0.115), (0.006, -0.1185), (-0.022, -0.1190), (-0.0325, -0.110), (-0.0265, -0.070), (-0.0165, -0.030)]
    platte(n, 'griff', P, 0.0305, 'x', holz, fase=0.0085, stufen=3, dichte=0.7, rund=(0, 0, 0.02, 0.03, 0.006, 0.006, 0.01, 0.006, 0.03, 0.02), bogen=2)


def riemen(n, pts, breit, schnallen):
    """Trageriemen: Band entlang der Punkte (die Breite steht hochkant), Schnallen als Ringe"""
    zug(n, 'riemen', [((x, y, z), breit / 2, 0.0011) for x, y, z in pts], 8, 'gurt', quer=(0, 0, 1), form=7, dichte=0.62, grob=4, tol=0.004)
    with n.nur_fein():
        for i, (x, y, z) in enumerate(schnallen):
            kasten(n, 'schnalle', (x, y, z), (0.0042, 0.013, breit + 0.007), ('stahl', dict(ab=0.3)), rund=0.002, fase=0.0008, dichte=0.8)


def optik_okular(n, ox, oz, hinten, vorn):
    """Okular mit Gummimuschel; die Glasscheibe mit dem Absehen setzt das Spiel an den Punkt SightRear (y = hinten)"""
    h = hinten
    # hinten bündig mit der Glasscheibe und außen höchstens 20,3 mm: So verdeckt die Muschel beim Zielen nicht mehr als früher
    dreh(n, 'muschel', (ox, 0, oz), 'y', [(h + 0.0006, 0), (h + 0.0006, 0.0152), (h - 0.0008, 0.0160), (h - 0.0014, 0.0178), (h - 0.0006, 0.0194), (h + 0.0015, 0.0203),
                                          (h + 0.0045, 0.0201), (h + 0.0065, 0.0190), (h + 0.0090, 0.0200), (h + 0.0120, 0.0189), (h + 0.0148, 0.0198), (h + 0.0175, 0.0187),
                                          (h + 0.021, 0.0192), (h + 0.026, 0.0184), (h + 0.030, 0.0182), (h + 0.0305, 0.0160)], 36, 'gummi', 1.25, grob=14)
    dreh(n, 'okular', (ox, 0, oz), 'y', [(h + 0.030, 0.0158), (vorn - 0.021, 0.0158), (vorn - 0.0205, 0.0176), (vorn - 0.0195, 0.0184), (vorn - 0.009, 0.0184), (vorn - 0.008, 0.0176),
                                         (vorn - 0.0075, 0.0162), (vorn, 0.0162)], 32, ('lack', dict(farbe=SCHWARZ, flecken=0)), 1.1, grob=12)


def flosse(n, feld, wurzel, spitze, hinten, vorn, zurueck, dick, stoff):
    """eine ausgeklappte Steuerflosse nach +Z, der Aufrufer dreht sie"""
    platte(n, feld, [(hinten, wurzel), (vorn, wurzel), (vorn - zurueck, spitze), (hinten - zurueck * 0.25, spitze)], dick, 'x', stoff, fase=0, dichte=0.5)


# ---------- Nashorn (RPG-7) ----------
NZ = 0.078                                  # Höhe der Rohrachse
NOX, NOZ = -0.078, NZ + 0.044               # Achse der Optik
R = 0.0252                                  # Halbmesser des Rohrs

GESCHOSS = [(0.560, 0.0412), (0.566, 0.0424), (0.6120, 0.0424), (0.6135, 0.0414), (0.6160, 0.0414), (0.6175, 0.0424), (0.630, 0.0424), (0.660, 0.0404), (0.690, 0.0374),
            (0.720, 0.0337), (0.750, 0.0293), (0.780, 0.0243), (0.806, 0.0190), (0.8145, 0.0168), (0.8150, 0.0145)]
ZUENDER = [(0.8140, 0.0150), (0.8200, 0.0146), (0.8215, 0.0134), (0.8260, 0.0130), (0.8420, 0.0120), (0.8435, 0.0108), (0.8560, 0.0082), (0.8625, 0.0060), (0.8650, 0.0036), (0.8652, 0)]


def geschoss(n):
    """Kopf der Rakete von der Düse bis zum Zünder, Achse auf y, Maße wie im geladenen Werfer"""
    dreh(n, 'kopf', (0, 0, 0), 'y', GESCHOSS, 44, ('lack', dict(farbe=OLIV, rau=0.55, ab=0.40, kratz=4, dreck=0.3)), 0.95, grob=16, tol=0.0006)
    dreh(n, 'kegel', (0, 0, 0), 'y', [(0.474, 0.0196), (0.478, 0.0205), (0.490, 0.0222), (0.505, 0.0258), (0.530, 0.0330), (0.560, 0.0412)], 44,
         ('lack', dict(farbe=OLIV, rau=0.55, kratz=4, dreck=0.4)), 0.8, grob=16)
    dreh(n, 'zuender', (0, 0, 0), 'y', ZUENDER, 24, ('blank', dict(ton=0.86, rau=0.36)), 1.1, grob=10)


def bau_nashorn(n):
    A = (0, 0, NZ)
    # Rohr, vorn der Kragen, innen die Seele; am Ende der Brennkammer der Trichter
    dreh(n, 'rohr', A, 'y', [(-0.090, R), (0.384, R)], 40, ('stahl', dict(kratz=7, stark=0.7)), 1.0, grob=16)
    dreh(n, 'kragen', A, 'y', [(0.383, R), (0.384, 0.0280), (0.3855, 0.0292), (0.4070, 0.0292), (0.4090, 0.0281), (0.4095, 0.0270), (0.4180, 0.0270), (0.4200, 0.0256), (0.4200, 0.0216), (0.4185, 0.0206)],
         40, ('stahl', dict(ab=0.32)), 1.05, grob=16)
    dreh(n, 'seele', A, 'y', [(0.4185, 0.0206), (0.300, 0.0206), (0.300, 0)], 24, 'seele', 0.3, grob=10)
    dreh(n, 'kammer', A, 'y', [(-0.4640, 0.0262), (-0.4600, 0.0268), (-0.4520, 0.0282), (-0.4400, 0.0318), (-0.4330, 0.0328), (-0.3720, 0.0328), (-0.3640, 0.0312), (-0.3610, 0.0270)], 40,
         ('stahl', dict(kratz=8)), 0.95, grob=16)
    dreh(n, 'duese', A, 'y', [(-0.5560, 0.0532), (-0.5562, 0.0566), (-0.5545, 0.0582), (-0.5490, 0.0582), (-0.5470, 0.0566), (-0.5400, 0.0540), (-0.5250, 0.0484), (-0.5050, 0.0412), (-0.4850, 0.0340),
                              (-0.4720, 0.0290), (-0.4640, 0.0262)], 48, ('stahl', dict(ab=0.33, rau=0.5)), 0.95, grob=18)
    dreh(n, 'trichter', A, 'y', [(-0.4200, 0), (-0.4200, 0.0190), (-0.4700, 0.0214), (-0.5050, 0.0360), (-0.5400, 0.0488), (-0.5560, 0.0532)], 40, 'seele', 0.45, grob=16)
    # Schulterholz aus zwei Hälften, zwei Bänder mit Spannschraube
    dreh(n, 'holz', A, 'y', [(-0.3540, R), (-0.3540, 0.0330), (-0.3515, 0.0353), (-0.3450, 0.0366), (-0.3000, 0.0380), (-0.2200, 0.0386), (-0.1450, 0.0378), (-0.1000, 0.0364), (-0.0930, 0.0352),
                             (-0.0905, 0.0330), (-0.0905, R)], 40, 'holz', 1.0, grob=16)
    for i, (y, r) in enumerate(((-0.330, 0.0372), (-0.116, 0.0371))):
        dreh(n, 'band', (0, y, NZ), 'y', [(-0.0058, r - 0.002), (-0.0058, r + 0.0008), (-0.0050, r + 0.0016), (0.0050, r + 0.0016), (0.0058, r + 0.0008), (0.0058, r - 0.002)], 40, ('stahl', dict(ab=0.3)), 1.0, grob=16)
        kasten(n, 'bandschloss', (0.0, y, NZ - r - 0.0045), (0.0125, 0.0105, 0.0095), ('stahl', dict(ab=0.3)), rund=0.0015, dichte=0.8)
        schraube(n, (-0.0063, y, NZ - r - 0.005), 'x', 0.0034, seite=-1)
    # Abzugskasten mit Hahn und Sicherung
    platte(n, 'kasten', [(-0.056, 0.0560), (-0.0600, 0.0440), (-0.0520, 0.0140), (-0.0340, -0.0030), (0.1000, -0.0030), (0.1130, 0.0080), (0.1130, 0.0380), (0.1020, 0.0560)], 0.0268, 'x',
           ('stahl', dict(ton=1.05)), fase=0.0022, stufen=2, rund=0.004, bogen=2)
    platte(n, 'deckblech', [(-0.040, 0.0400), (-0.0380, 0.0140), (-0.0280, 0.0045), (0.0880, 0.0045), (0.0980, 0.0140), (0.0980, 0.0400)], 0.0296, 'x', ('stahl', dict(ton=1.12, ab=0.36)), fase=0.0008, rund=0.003, bogen=2)
    platte(n, 'hahn', [(-0.0560, 0.0200), (-0.0520, 0.0330), (-0.0640, 0.0430), (-0.0735, 0.0455), (-0.0745, 0.0415), (-0.0680, 0.0345), (-0.0660, 0.0230)], 0.0078, 'x', ('stahl', dict(ab=0.28)), fase=0.0012, rund=0.0015, bogen=2)
    dreh(n, 'sicherung', (0, 0.0480, 0.0160), 'x', welle(-0.0195, 0.0195, 0.0043, 0.0008), 14, ('blank', dict(ton=0.8)), 0.8, grob=6)
    for y, z, r in ((-0.0290, 0.0320, 0.0034), (0.0830, 0.0310, 0.0034), (0.0230, 0.0125, 0.0026), (0.0720, 0.0130, 0.0026), (0.0300, 0.0345, 0.0026)):
        for s in (1, -1):
            schraube(n, (0.0149 * s, y, z), 'x', r, seite=s)
    abzug(n, ('polymer', dict(farbe=BRAUN, rau=0.42, narbe=0.00002)))
    # vorderer Griff an einer Schelle
    dreh(n, 'schelle', (0, 0.240, NZ), 'y', [(-0.0190, R), (-0.0190, 0.0272), (-0.0180, 0.0284), (0.0180, 0.0284), (0.0190, 0.0272), (0.0190, R)], 40, ('lack', dict(farbe=SCHWARZ, flecken=0, ab=0.3)), 0.95, grob=14)
    kasten(n, 'schellenfuss', (0, 0.240, 0.0385), (0.0230, 0.0360, 0.0290), ('lack', dict(farbe=SCHWARZ, flecken=0, ab=0.3)), rund=0.003, fase=0.0016, achse='y', dichte=0.8)
    for y in (0.228, 0.252):
        for s in (1, -1):
            schraube(n, (0.0116 * s, y, 0.0420), 'x', 0.0034, seite=s)
    dreh(n, 'vordergriff', (0, 0.240, 0), 'z', [(-0.0930, 0), (-0.0930, 0.0140), (-0.0905, 0.0172), (-0.0840, 0.0186), (-0.0700, 0.0172), (-0.0560, 0.0160), (-0.0420, 0.0172), (-0.0280, 0.0160), (-0.0140, 0.0172),
                                             (0.0000, 0.0160), (0.0140, 0.0178), (0.0240, 0.0180), (0.0262, 0.0160)], 28, ('polymer', dict(farbe=SCHWARZ)), 0.6, grob=10, tol=0.0012)
    # Klappkorn und Klappkimme
    dreh(n, 'kornfuss', (0, 0.334, NZ), 'y', [(-0.0085, R), (-0.0085, 0.0276), (-0.0075, 0.0284), (0.0075, 0.0284), (0.0085, 0.0276), (0.0085, R)], 40, ('stahl', dict(ab=0.3)), 0.95, grob=14)
    with n.lage((0, 0.334, NZ)):
        kasten(n, 'kornblock', (0, 0, 0.0335), (0.0118, 0.0125, 0.0170), ('stahl', dict(ab=0.3)), rund=0.0015, dichte=0.8)
        ring(n, 'kornschutz', (0, 0, 0.0500), 'y', 0.0088, 0.0013, 24, ('stahl', dict(ab=0.3)), 6, 0.8, grob=8)
        kasten(n, 'korn', (0, 0, 0.0466), (0.0020, 0.0030, 0.0110), ('stahl', dict(ab=0.3)), rund=0, fase=0.0004, dichte=0.7)
    with n.lage((0, 0.012, NZ)):
        kasten(n, 'kimmenfuss', (0, 0, 0.0282), (0.0200, 0.0340, 0.0100), ('stahl', dict(ab=0.3)), rund=0.002, fase=0.0014, achse='y', dichte=0.9)
        for s in (1, -1):
            kasten(n, 'kimmenholm', (0.0082 * s, -0.004, 0.0480), (0.0030, 0.0030, 0.0360), ('stahl', dict(ab=0.3)), rund=0.0006, fase=0.0005, dichte=0.7)
        kasten(n, 'kimmenbogen', (0, -0.004, 0.0655), (0.0195, 0.0030, 0.0030), ('stahl', dict(ab=0.3)), rund=0.0008, fase=0.0005, achse='y', dichte=0.7)
        kasten(n, 'kimmenschieber', (0, -0.004, 0.0480), (0.0225, 0.0052, 0.0052), ('stahl', dict(ab=0.28)), rund=0.0008, fase=0.0006, achse='y', dichte=0.8)
    # Optik links am Rohr: Schwalbenschwanz, Klemme mit Hebel, Gehäuse, Knöpfe, Batteriefach
    kasten(n, 'schiene', (-0.0285, -0.010, NZ + 0.010), (0.0110, 0.0880, 0.0200), ('stahl', dict(ab=0.32)), rund=0.0025, fase=0.0012, achse='y', dichte=0.9)
    platte(n, 'halter', [(-0.0320, NZ + 0.0010), (-0.0320, NZ + 0.0210), (-0.0600, NZ + 0.0400), (-0.0850, NZ + 0.0400), (-0.0850, NZ + 0.0220), (-0.0580, NZ + 0.0110), (-0.0450, NZ + 0.0010)], 0.0560, 'y',
           ('lack', dict(farbe=SCHWARZ, flecken=0, ab=0.3)), bei=-0.010, fase=0.0016, rund=0.003, bogen=2, dichte=0.9)
    with n.lage((-0.0470, -0.004, NZ + 0.0040), x=-14):
        platte(n, 'hebel', [(-0.030, 0.0030), (-0.030, -0.0030), (-0.004, -0.0055), (0.006, -0.0045), (0.006, 0.0045), (-0.004, 0.0055)], 0.0042, 'x', ('blank', dict(ton=0.7)), fase=0.0008, rund=0.002, bogen=2, dichte=0.8)
    lackS = ('lack', dict(farbe=SCHWARZ, flecken=0, ab=0.34))
    O = (NOX, 0, NOZ)
    platte(n, 'gehaeuse', [(NOX - 0.0195, NOZ - 0.0260), (NOX + 0.0185, NOZ - 0.0260), (NOX + 0.0185, NOZ + 0.0080), (NOX + 0.0110, NOZ + 0.0200), (NOX - 0.0120, NOZ + 0.0200), (NOX - 0.0195, NOZ + 0.0100)],
           0.0980, 'y', lackS, bei=-0.0080, fase=0.0024, stufen=2, rund=0.0055, bogen=3, dichte=1.1)
    optik_okular(n, NOX, NOZ, -0.147, -0.056)
    dreh(n, 'objektiv', O, 'y', [(0.0400, 0.0180), (0.0420, 0.0196), (0.0740, 0.0196), (0.0750, 0.0214), (0.0765, 0.0220), (0.0860, 0.0220), (0.0870, 0.0214), (0.1240, 0.0214), (0.1250, 0.0206), (0.1250, 0.0190), (0.1240, 0.0184),
                                 (0.0920, 0.0180)], 36, lackS, 1.0, grob=14)
    dreh(n, 'linse', O, 'y', [(0.0920, 0.0182), (0.0934, 0.0120), (0.0940, 0)], 28, 'glas', 0.8, grob=10)
    dreh(n, 'knopf', (NOX - 0.0010, -0.0200, NOZ + 0.019), 'z', [(0, 0.0112), (0.0030, 0.0112), (0.0036, 0.0098), (0.0120, 0.0098), (0.0130, 0.0088), (0.0130, 0)], 28, lackS, 1.1, grob=10)
    with n.lage((NOX - 0.0190, 0.0120, NOZ - 0.0060), z=180):
        dreh(n, 'knopf2', (0, 0, 0), 'x', [(0, 0.0104), (0.0030, 0.0104), (0.0036, 0.0092), (0.0110, 0.0092), (0.0120, 0.0082), (0.0120, 0)], 28, lackS, 1.1, grob=10)
    dreh(n, 'batterie', (NOX + 0.0010, 0, NOZ - 0.0330), 'y', [(-0.0420, 0), (-0.0420, 0.0078), (-0.0410, 0.0088), (0.0230, 0.0088), (0.0236, 0.0098), (0.0246, 0.0102), (0.0340, 0.0102), (0.0350, 0.0092), (0.0350, 0)], 24, lackS, 0.9, grob=8)
    for y in (-0.046, 0.030):
        schraube(n, (NOX - 0.0195, y, NOZ + 0.0030), 'x', 0.0024, seite=-1)
    # Trageriemen rechts, Ösen an den Bändern
    for y, r in ((0.306, 0.0262), (-0.345, 0.0330)):
        with n.nur_fein():
            dreh(n, 'oesenband', (0, y, NZ), 'y', [(-0.0050, r - 0.002), (-0.0050, r + 0.0010), (0.0050, r + 0.0010), (0.0050, r - 0.002)], 32, 'stahl', 0.8)
            with n.lage((r + 0.0070, y, NZ - 0.008)):
                ring(n, 'oese', (0, 0, 0), 'y', 0.0068, 0.0013, 18, ('stahl', dict(ab=0.3)), 6, 0.7)
    riemen(n, [(0.0390, 0.306, NZ - 0.0140), (0.0420, 0.270, NZ - 0.0220), (0.0440, 0.180, NZ - 0.0370), (0.0470, 0.080, NZ - 0.0470), (0.0520, -0.040, NZ - 0.0490), (0.0560, -0.160, NZ - 0.0420),
               (0.0540, -0.260, NZ - 0.0270), (0.0470, -0.345, NZ - 0.0140)], 0.0290, [(0.0432, 0.220, NZ - 0.0305), (0.0555, -0.230, NZ - 0.0320)])
    # Rakete im Rohr
    with n.teil('Round'):
        with n.lage(A):
            geschoss(n)
            dreh(n, 'motor', (0, 0, 0), 'y', [(0.4000, 0), (0.4000, 0.0192), (0.4520, 0.0192), (0.4530, 0.0204), (0.4560, 0.0212), (0.4700, 0.0212), (0.4720, 0.0204), (0.4740, 0.0196)], 32, ('stahl', dict(ton=1.15)), 0.8, grob=14)
    # Rakete im Flug: Kopf, Marschtriebwerk, Leitwerksträger mit vier ausgeklappten Flossen; Mitte im Ursprung
    with n.teil('Flug'):
        with n.lage((0, -0.42, 0)):
            geschoss(n)
            dreh(n, 'motorF', (0, 0, 0), 'y', [(0.2150, 0), (0.2150, 0.0120), (0.2200, 0.0192), (0.4520, 0.0192), (0.4560, 0.0212), (0.4700, 0.0212), (0.4740, 0.0196)], 24, 'lack', 0.35, grob=10)
            dreh(n, 'traeger', (0, 0, 0), 'y', [(-0.0400, 0), (-0.0400, 0.0085), (-0.0300, 0.0095), (0.2150, 0.0105)], 16, 'stahl', 0.3, grob=8)
            for i in range(4):
                with n.lage((0, 0, 0), y=45 + 90 * i):
                    flosse(n, 'flosse', 0.008, 0.105, 0.150, 0.205, 0.045, 0.0020, 'stahl')


def mal_nashorn():
    def rohr(F):
        # aufrecht für den Blick von links
        druck(F, 'NH-7   40 MM   NR. 04271', -F.y, -F.v, -0.150, -0.016, 0.0072, WEISS, 0.7, 0.8)
        for y in (0.196, 0.284):
            einschnitt(F, F.y - y, 0.0005)
        a = stufe(0.30, 0.384, F.y) * (0.35 + 0.5 * r3(F, 30))                # Schmauch zur Mündung hin
        F.farbe(RUSS, a * 0.5)
        F.setze(a * 0.6, rau=0.7)

    def kragen(F):
        schweissnaht(F, F.y - 0.3838, F.v, 0.0034)
        k = F.flaeche(np.maximum(np.abs(((F.v + 0.02) % (math.pi * 2 * 0.0292)) - 0.02) - 0.0022, 0.411 - F.y))      # Kerbe für die Nase der Rakete
        F.farbe(RUSS, k)
        a = stufe(0.405, 0.420, F.y)
        F.farbe(RUSS, a * 0.65)
        F.setze(a * 0.6, rau=0.75, met=0.4)

    def kammer(F):
        schweissnaht(F, F.y + 0.4560, F.v, 0.0045)
        schweissnaht(F, F.y + 0.3650, F.v, 0.0036)
        druck(F, 'NICHT ANFASSEN  HEISS', F.y, F.v, -0.402, 0.030, 0.0052, rgb(196, 88, 60), 0.75, 0.6)
        anlass = stufe(-0.40, -0.46, F.y) * (0.4 + 0.6 * r3(F, 18))           # Anlauffarben der heißen Kammer
        F.farbe(rgb(86, 66, 58), anlass * 0.5)
        F.farbe(rgb(58, 60, 84), stufe(0.55, 0.75, r3(F, 24, 3, 2)) * anlass * 0.4)

    def duese(F):
        a = stufe(-0.480, -0.552, F.y) * (0.45 + 0.65 * r3(F, 22))
        F.farbe(RUSS, np.clip(a, 0, 0.9))
        F.setze(np.clip(a, 0, 1), rau=0.85, met=0.3)
        abrieb(F, rgb(140, 138, 134), 0.35, 1.0, 0.8, 0.45)

    def trichter(F):
        F.farbe(rgb(104, 92, 80), stufe(0.55, 0.8, r3(F, 30)) * stufe(-0.50, -0.55, F.y) * 0.5)

    def holz(F):
        for w in (0.0, math.pi):
            v = (F.v - w * 0.0386 + 0.03) % (2 * math.pi * 0.0386) - 0.03
            einschnitt(F, v, 0.0011, 0.0009)
        for y in (-0.342, -0.300):
            einschnitt(F, F.y - y, 0.0009, 0.0006)
        F.farbe(RUSS, stufe(-0.325, -0.354, F.y) * (0.2 + 0.6 * r3(F, 25)) * 0.7)

    def deckblech(F):
        einschnitt(F, rahmen(F.y, F.z, 0.028, 0.0225, 0.108, 0.026, 0.004), 0.0006)
        links = F.n[..., 0] < -0.5
        druck(F, 'S', -F.y, F.z, -0.0480, 0.0275, 0.0052, WEISS, 0.8 * links, 0.3)
        druck(F, 'F', -F.y, F.z, -0.0480, 0.0065, 0.0046, rgb(196, 60, 44), 0.9 * links, 0.3)
        druck(F, 'KAL. 40  12-26', -F.y, F.z, -0.0050, 0.0225, 0.0040, rgb(150, 150, 146), 0.6 * links, 0.6)

    def griff(F):
        s = np.abs(F.n[..., 0]) > 0.6
        w = s * stufe(0, 0.004, -rahmen(F.y + (F.z + 0.06) * -0.16, F.z, -0.001, -0.062, 0.030, 0.082, 0.004))
        karo(F, F.y, F.z, 0.0034, 0.0004, w)

    def vordergriff(F):
        rillen(F, F.z, 0.0140, 0.0003, 1.0, 0.12)

    def schelle(F):
        for v in (0.0,):
            einschnitt(F, (F.v + 0.02) % (2 * math.pi * 0.0284) - 0.02, 0.0010, 0.0006)

    def gehaeuse(F):
        d = np.minimum(np.abs(F.y + 0.043), np.abs(F.y - 0.026))
        einschnitt(F, d, 0.0007)
        links = F.n[..., 0] < -0.6
        druck(F, 'ZF 2,7x13', -F.y, F.z, 0.0110, NOZ - 0.0170, 0.0044, WEISS, 0.75 * links, 0.4)
        druck(F, 'NR. 2718', -F.y, F.z, 0.0110, NOZ - 0.0225, 0.0028, WEISS, 0.6 * links, 0.4)

    def okular(F):
        rillen(F, F.v, 0.0022, 0.00035, (F.y > -0.0765) & (F.y < -0.0645), 0.4)

    def objektiv(F):
        rillen(F, F.v, 0.0022, 0.00035, (F.y > 0.0765) & (F.y < 0.0862), 0.4)

    def knopf(F, h0=0.0036):
        seite = F.u > 0.004
        rillen(F, F.v, 0.0019, 0.0004, seite & (np.abs(F.n[..., 2]) < 0.5) & (np.abs(F.n[..., 0]) + np.abs(F.n[..., 1]) > 0.5), 0.45)
        F.farbe(WEISS, F.linie((F.v % 0.0062) - 0.0031, 0.0005) * (F.u < 0.004) * 0.7)

    def knopf2(F):
        rillen(F, F.v, 0.0019, 0.0004, (F.u > 0.004) & (np.abs(F.n[..., 0]) < 0.5), 0.45)
        F.farbe(WEISS, F.linie((F.v % 0.0062) - 0.0031, 0.0005) * (F.u < 0.004) * 0.7)

    def kopf(F):
        um = 2 * math.pi * 0.0424
        for v0 in (0.012, um / 2 + 0.012):                                    # zweimal, eine Schrift steht immer vorn
            v = (F.v - v0 + um / 2) % um - um / 2
            druck(F, 'NH-85 HL', -F.u, -v, -0.026, 0.0, 0.0090, TINTE, 0.85, 0.3)
            druck(F, 'LOS 14-26', -F.u, -v, -0.026, -0.0135, 0.0055, TINTE, 0.8, 0.4)
        F.farbe(GELB, F.flaeche(np.abs(F.u - 0.090) - 0.0030) * 0.85 * stufe(0.7, 0.5, r3(F, 120)))
        einschnitt(F, F.u - 0.0060, 0.0006)

    def kegel(F):
        # sechs schräge Düsen des Marschtriebwerks
        um = 2 * math.pi * 0.0412
        v = (F.v % (um / 6)) - um / 12
        d = np.hypot((F.u - 0.013) * 0.8, v * 0.55) - 0.0030
        F.farbe(RUSS, F.flaeche(d))
        F.setze(F.flaeche(d), rau=0.9)
        F.farbe(rgb(150, 146, 136), F.linie(d - 0.0006, 0.0008) * 0.8)
        F.farbe(RUSS, stufe(0.035, 0.0, F.u) * 0.35)

    def zuender(F):
        rillen(F, F.v, 0.0026, 0.0003, (F.u < 0.0062), 0.35)
        einschnitt(F, F.u - 0.0220, 0.0006)

    return {'rohr': rohr, 'kragen': kragen, 'kammer': kammer, 'duese': duese, 'trichter': trichter, 'holz': holz, 'deckblech+': deckblech, 'deckblech-': deckblech, 'griff+': griff, 'griff-': griff,
            'vordergriff': vordergriff, 'schelle': schelle, 'gehaeuse': gehaeuse, 'okular': okular, 'objektiv': objektiv, 'knopf': knopf, 'knopf2': knopf2, 'kopf': kopf, 'kegel': kegel, 'zuender': zuender}


# ---------- Habicht (FIM-92) ----------
HZ = 0.082
HOX, HOZ = -0.09, HZ + 0.05
HR = 0.0425


def suchkopf(n):
    """Nase der Lenkrakete, Achse auf y; Spitze der Kuppel bei y = 0.738"""
    dreh(n, 'nase', (0, 0, 0), 'y', [(0.6000, 0.0342), (0.6880, 0.0342), (0.6900, 0.0334), (0.6930, 0.0334), (0.6950, 0.0342), (0.7030, 0.0330), (0.7110, 0.0298), (0.7125, 0.0272)], 36, ('lack', dict(farbe=rgb(108, 112, 104), rau=0.45, dreck=0.3)), 0.7, grob=14)
    dreh(n, 'fassung', (0, 0, 0), 'y', [(0.7110, 0.0282), (0.7150, 0.0282), (0.7164, 0.0268), (0.7166, 0.0250)], 36, ('blank', dict(ton=0.95, rau=0.25)), 1.0, grob=14)
    kugel(n, 'kuppel', (0, 0.7150, 0), 0.0258, 36, ('glas', dict(farbe=rgb(26, 32, 44))), 'y', 0, 90, 0.9, 0.9, grob=14)


def bau_habicht(n):
    A = (0, 0, HZ)
    dreh(n, 'rohr', A, 'y', [(-0.1500, HR), (0.6520, HR)], 48, 'gfk', 1.0, grob=16)
    dreh(n, 'rohrH', A, 'y', [(-0.5480, HR), (-0.1500, HR)], 48, 'gfk', 1.0, grob=16)       # zwei Stücke: so passt es feiner auf die Haut
    # vorn der Kragen, hinten die Kappe mit der Scheibe, die der Strahl hinausdrückt
    dreh(n, 'kragen', A, 'y', [(0.6480, HR), (0.6500, 0.0474), (0.6540, 0.0494), (0.6700, 0.0496), (0.6715, 0.0484), (0.6750, 0.0484), (0.6765, 0.0496), (0.7150, 0.0496), (0.7215, 0.0486), (0.7265, 0.0460), (0.7275, 0.0425), (0.7260, 0.0398),
                               (0.7200, 0.0386)], 48, ('gummi', dict(farbe=rgb(44, 45, 43))), 0.95, grob=18)
    dreh(n, 'seele', A, 'y', [(0.7200, 0.0386), (0.5900, 0.0372), (0.5900, 0)], 28, 'seele', 0.3, grob=10)
    dreh(n, 'heckkappe', A, 'y', [(-0.6120, 0.0370), (-0.6145, 0.0390), (-0.6150, 0.0450), (-0.6130, 0.0480), (-0.6080, 0.0496), (-0.5900, 0.0496), (-0.5885, 0.0484), (-0.5850, 0.0484), (-0.5835, 0.0496), (-0.5620, 0.0496), (-0.5540, 0.0478),
                                  (-0.5490, 0.0445), (-0.5480, HR)], 48, ('gummi', dict(farbe=rgb(44, 45, 43))), 0.95, grob=18)
    dreh(n, 'heckscheibe', A, 'y', [(-0.6085, 0), (-0.6085, 0.0360), (-0.6120, 0.0370)], 36, ('blank', dict(ton=0.62, rau=0.5)), 0.7, grob=14)
    for i, y in enumerate((-0.250, 0.430)):
        dreh(n, 'schelle', (0, y, HZ), 'y', [(-0.0105, HR - 0.001), (-0.0105, 0.0440), (-0.0095, 0.0450), (-0.0035, 0.0450), (-0.0028, 0.0442), (0.0028, 0.0442), (0.0035, 0.0450), (0.0095, 0.0450), (0.0105, 0.0440), (0.0105, HR - 0.001)], 48,
             ('lack', dict(farbe=DUNKELOLIV, ab=0.3)), 0.95, grob=16)
        with n.lage((0, y, HZ), y=-62):                                       # Spannverschluss schräg links oben
            kasten(n, 'verschluss', (0, 0, 0.0476), (0.0260, 0.0130, 0.0060), ('blank', dict(ton=0.66)), rund=0.0016, fase=0.0010, achse='y', dichte=0.9)
            with n.nur_fein():
                stab(n, 'verschlussbolzen', (0.0070, -0.0085, 0.0492), (0.0070, 0.0085, 0.0492), 0.0020, ('blank', dict(ton=0.8)), 8)
    # Schulterpolster unter dem Rohr
    dreh(n, 'polster', A, 'y', [(-0.4060, HR), (-0.4040, 0.0490), (-0.3980, 0.0515), (-0.2900, 0.0515), (-0.2840, 0.0490), (-0.2820, HR)], 24, ('gummi', dict(farbe=rgb(36, 37, 36))), 0.6, von=112, bis=248, grob=8)
    # Griffstück: gegossener Körper mit Schacht für die Batterie-Kühleinheit
    grif = ('polymer', dict(farbe=rgb(64, 68, 50), rau=0.62))
    platte(n, 'koerper', [(-0.0420, 0.0460), (-0.0480, 0.0320), (-0.0400, 0.0120), (-0.0230, 0.0000), (0.1080, 0.0000), (0.1300, -0.0080), (0.1700, -0.0150), (0.2150, -0.0150), (0.2460, -0.0020), (0.2560, 0.0080), (0.3420, 0.0080),
                          (0.3560, -0.0080), (0.4180, -0.0080), (0.4270, 0.0080), (0.4270, 0.0460)], 0.0480, 'x', grif, fase=0.0050, stufen=2, rund=0.007, bogen=2, dichte=0.95)
    kasten(n, 'sattel', (0, 0.190, 0.0480), (0.0600, 0.4400, 0.0200), grif, rund=0.005, fase=0.0025, achse='y', dichte=0.75)
    abzug(n, grif)
    # vorderer Griff
    platte(n, 'vordergriff', [(0.2780, 0.0120), (0.3220, 0.0120), (0.3200, -0.0300), (0.3170, -0.0840), (0.3120, -0.0890), (0.2880, -0.0890), (0.2820, -0.0830), (0.2800, -0.0300)], 0.0310, 'x', grif, fase=0.0080, stufen=2,
           rund=0.004, bogen=2, dichte=0.6)
    # Batterie-Kühleinheit: Stahldose, schräg in den Schacht geschraubt
    with n.lage((0, 0.3920, -0.0060), x=24):
        dreh(n, 'kuehler', (0, 0, 0), 'z', [(-0.0800, 0), (-0.0800, 0.0120), (-0.0790, 0.0180), (-0.0770, 0.0204), (-0.0745, 0.0212), (-0.0320, 0.0212), (-0.0300, 0.0200), (-0.0280, 0.0200), (-0.0265, 0.0232), (-0.0250, 0.0240), (-0.0110, 0.0240),
                                            (-0.0095, 0.0230), (-0.0090, 0.0200), (0.0100, 0.0200)], 36, ('blank', dict(ton=0.86)), 1.0, grob=14)
    # Bedienung links: Sicherungs- und Startschalter, Schalter zum Freigeben des Suchkopfs
    kasten(n, 'schalterfeld', (-0.0250, 0.0650, 0.0250), (0.0050, 0.0560, 0.0260), ('lack', dict(farbe=SCHWARZ, flecken=0, ab=0.3)), rund=0.003, fase=0.0010, dichte=1.1)
    with n.lage((-0.0300, 0.0760, 0.0260), x=28):
        platte(n, 'hebel', [(-0.0220, 0.0032), (-0.0220, -0.0032), (-0.0040, -0.0050), (0.0050, -0.0040), (0.0050, 0.0040), (-0.0040, 0.0050)], 0.0050, 'x', ('blank', dict(ton=0.7)), fase=0.001, rund=0.002, bogen=2, dichte=0.9)
    kasten(n, 'gummitaste', (-0.0250, 0.1900, 0.0110), (0.0070, 0.0480, 0.0170), 'gummi', rund=0.006, fase=0.0022, dichte=0.9)
    for y, z in ((-0.0290, 0.0270), (0.1200, 0.0300), (0.2360, 0.0260), (0.3480, 0.0300), (0.4120, 0.0300), (0.1650, -0.0040)):
        for s in (1, -1):
            schraube(n, (0.0239 * s, y, z), 'x', 0.0036, seite=s)
    # Antenne der Freund-Feind-Abfrage, nach rechts ausgeklappt
    kasten(n, 'antennenfuss', (0.0310, 0.4000, 0.0220), (0.0170, 0.0260, 0.0260), ('lack', dict(farbe=DUNKELOLIV, ab=0.3)), rund=0.003, fase=0.0014, dichte=0.8)
    with n.lage((0.0380, 0.4000, 0.0220), z=-8):
        dunkel = ('lack', dict(farbe=rgb(54, 57, 46), ab=0.32, flecken=0))
        for z in (-0.0380, 0.0420):
            stab(n, 'antenne', (0.0080, 0, z), (0.1180, 0, z), 0.0022, dunkel, 8, 4)
        for i, x in enumerate((0.0080, 0.0300, 0.0520, 0.0740, 0.0960, 0.1180)):
            stab(n, 'antennenstab', (x, 0, -0.0400), (x, 0, 0.0440), 0.0022 if i in (0, 5) else 0.0015, dunkel, 6, 3)
        kasten(n, 'antennengelenk', (0.0050, 0, 0.0020), (0.0120, 0.0100, 0.0200), dunkel, rund=0.002, fase=0.0010, dichte=0.7)
    # Nachtsichtgerät links am Rohr
    ger = ('lack', dict(farbe=rgb(74, 79, 58), ab=0.34, rau=0.6))
    O = (HOX, 0, HOZ)
    platte(n, 'halter', [(-0.0360, HZ + 0.0040), (-0.0360, HZ + 0.0280), (-0.0660, HZ + 0.0380), (-0.0740, HZ + 0.0380), (-0.0740, HZ + 0.0180), (-0.0520, HZ + 0.0040)], 0.0760, 'y', ('lack', dict(farbe=DUNKELOLIV, ab=0.3)), bei=0.0300,
           fase=0.0018, rund=0.003, bogen=2, dichte=0.9)
    platte(n, 'geraet', [(HOX - 0.0230, HOZ - 0.0320), (HOX + 0.0220, HOZ - 0.0320), (HOX + 0.0220, HOZ + 0.0220), (HOX + 0.0170, HOZ + 0.0270), (HOX - 0.0160, HOZ + 0.0270), (HOX - 0.0230, HOZ + 0.0200)], 0.1500, 'y', ger, bei=0.0300, fase=0.0030,
           stufen=2, rund=0.0045, bogen=2, dichte=1.05)
    with n.nur_fein():
        for i in range(7):                                                    # Kühlrippen oben
            kasten(n, 'rippe', (HOX, 0.0150 + 0.0098 * i, HOZ + 0.0285), (0.0290, 0.0036, 0.0060), ger, rund=0.001, fase=0.0008, dichte=0.8)
    optik_okular(n, HOX, HOZ, -0.109, -0.0440)
    dreh(n, 'objektiv', O, 'y', [(0.1040, 0.0205), (0.1060, 0.0222), (0.1280, 0.0222), (0.1290, 0.0212), (0.1290, 0.0196), (0.1280, 0.0188), (0.1150, 0.0184)], 36, ('lack', dict(farbe=SCHWARZ, flecken=0, ab=0.3)), 1.0, grob=14)
    dreh(n, 'linse', O, 'y', [(0.1150, 0.0186), (0.1168, 0.0120), (0.1174, 0)], 28, 'glas', 0.8, grob=10)
    with n.lage((HOX - 0.0225, 0.0600, HOZ - 0.0050), z=180):
        dreh(n, 'knopf2', (0, 0, 0), 'x', [(0, 0.0124), (0.0026, 0.0124), (0.0032, 0.0108), (0.0110, 0.0108), (0.0120, 0.0096), (0.0120, 0)], 28, ('lack', dict(farbe=SCHWARZ, flecken=0, ab=0.3)), 1.0, grob=10)
    with n.lage((HOX - 0.0225, -0.0100, HOZ - 0.0080), z=180):
        dreh(n, 'batteriedeckel', (0, 0, 0), 'x', [(0, 0.0150), (0.0040, 0.0150), (0.0050, 0.0140), (0.0056, 0.0124), (0.0056, 0)], 28, ('lack', dict(farbe=SCHWARZ, flecken=0, ab=0.3)), 1.0, grob=10)
    kasten(n, 'schalter', (HOX, -0.0200, HOZ + 0.0290), (0.0130, 0.0170, 0.0070), 'gummi', rund=0.002, fase=0.0014, dichte=0.9)
    for y in (-0.0380, 0.0980):
        for z in (HOZ - 0.0260, HOZ + 0.0140):
            schraube(n, (HOX - 0.0230, y, z), 'x', 0.0026, seite=-1)
    # Trageriemen rechts
    for y in (0.470, -0.440):
        with n.nur_fein():
            dreh(n, 'oesenband', (0, y, HZ), 'y', [(-0.0060, HR - 0.001), (-0.0060, HR + 0.0012), (0.0060, HR + 0.0012), (0.0060, HR - 0.001)], 36, 'stahl', 0.8)
            ring(n, 'oese', (HR + 0.0072, y, HZ - 0.010), 'y', 0.0072, 0.0014, 18, ('stahl', dict(ab=0.3)), 6, 0.7)
    riemen(n, [(0.0560, 0.470, HZ - 0.0170), (0.0590, 0.420, HZ - 0.0290), (0.0610, 0.310, HZ - 0.0480), (0.0640, 0.180, HZ - 0.0590), (0.0670, 0.040, HZ - 0.0620), (0.0690, -0.100, HZ - 0.0580), (0.0670, -0.240, HZ - 0.0460),
               (0.0620, -0.360, HZ - 0.0290), (0.0570, -0.440, HZ - 0.0170)], 0.0340, [(0.0605, 0.345, HZ - 0.0430), (0.0645, -0.300, HZ - 0.0385)])
    with n.teil('Round'):
        with n.lage(A):
            suchkopf(n)
    # Rakete im Flug: Suchkopf, schlanker Körper, vorn vier kleine Ruder, hinten vier Flossen; Mitte im Ursprung
    with n.teil('Flug'):
        with n.lage((0, -0.10, 0)):
            suchkopf(n)
            dreh(n, 'koerperF', (0, 0, 0), 'y', [(-0.6000, 0), (-0.6000, 0.0270), (-0.5900, 0.0342), (0.6000, 0.0342)], 20, ('lack', dict(farbe=rgb(104, 108, 98))), 0.3, grob=12)
            for i in range(4):
                with n.lage((0, 0, 0), y=45 + 90 * i):
                    flosse(n, 'flosse', 0.030, 0.085, -0.590, -0.500, 0.030, 0.0022, 'stahl')
                    flosse(n, 'ruder', 0.030, 0.068, 0.520, 0.560, 0.022, 0.0020, 'stahl')


def mal_habicht():
    um = 2 * math.pi * HR

    def rohr(F):
        v = np.where(F.v > um * 0.75, F.v - um, F.v)                          # 0 = oben, positiv = links
        for y in (-0.150, 0.560):
            einschnitt(F, F.y - y, 0.0007)
        # Farbringe: gelb = scharfe Ladung, braun = Triebwerk
        F.farbe(GELB, F.flaeche(np.abs(F.y - 0.600) - 0.0110) * stufe(0.72, 0.56, r3(F, 110)) * 0.9)
        F.farbe(rgb(98, 58, 34), F.flaeche(np.abs(F.y - 0.572) - 0.0110) * stufe(0.72, 0.56, r3(F, 110)) * 0.9)
        # für den Schützen lesbar (er schaut von hinten links oben)
        druck(F, 'HB-92   FLUGABWEHR-LENKRAKETE', -F.y, -v, -0.235, -0.0100, 0.0085, WEISS, 0.8, 0.55)
        druck(F, 'LOS 08-26   NR. 000317', -F.y, -v, -0.235, -0.0215, 0.0055, WEISS, 0.7, 0.6)
        # großer Aufkleber links außen, für die anderen lesbar
        L = um * 0.27
        aufkleber(F, -F.y, -v, 0.055, -L, 0.150, 0.036, rgb(196, 190, 166), TINTE)
        warndreieck(F, -F.y, -v, -0.004, -L, 0.026)
        for i, (t, h) in enumerate((('ACHTUNG RUECKSTRAHL', 0.0068), ('15 M HINTER DEM ROHR FREIHALTEN', 0.0043), ('BACKBLAST AREA - KEEP CLEAR', 0.0043))):
            druck(F, t, -F.y, -v, 0.072, -L + 0.0095 - 0.0105 * i, h, TINTE, 0.9, 0.2)
        # Pfeil: diese Seite zum Ziel
        d = np.maximum(np.abs(v - 0.030) - 0.0045 * np.clip((0.526 - F.y) / 0.016, 0, 1) * 1.6, np.maximum(0.510 - F.y, F.y - 0.526))
        F.farbe(WEISS, F.flaeche(np.minimum(d, np.maximum(np.abs(v - 0.030) - 0.0016, np.maximum(0.488 - F.y, F.y - 0.511)))) * 0.8 * stufe(0.7, 0.52, r3(F, 110)))
        druck(F, 'ZIEL', -F.y, -v, -0.474, -0.030, 0.0072, WEISS, 0.8, 0.5)
        # Feuchteanzeige: kleines Fenster mit drei Feldern
        a, b = F.y + 0.085, v - 0.020
        k = np.hypot(a, b)
        F.farbe(rgb(120, 122, 118), F.flaeche(k - 0.0100))
        F.setze(F.flaeche(k - 0.0100), rau=0.35, met=0.9)
        F.farbe(rgb(214, 210, 198), F.flaeche(k - 0.0076))
        for i in range(3):
            w = 2.1 * i + 0.5
            F.farbe((rgb(70, 96, 168), rgb(96, 112, 170), rgb(180, 120, 150))[i], F.flaeche(np.hypot(a - 0.0038 * math.cos(w), b - 0.0038 * math.sin(w)) - 0.0022))
        F.setze(F.flaeche(k - 0.0076), rau=0.12, met=0.0)
        F.farbe(RUSS, stufe(-0.44, -0.548, F.y) * (0.25 + 0.7 * r3(F, 16, 3, y=8)) * 0.75)

    def kragen(F):
        rillen(F, F.v, 0.0068, 0.0004, (F.y > 0.679) & (F.y < 0.714), 0.2)

    def heckkappe(F):
        rillen(F, F.v, 0.0068, 0.0004, (F.y > -0.582) & (F.y < -0.564), 0.2)
        F.farbe(RUSS, stufe(-0.575, -0.614, F.y) * (0.3 + 0.6 * r3(F, 20)) * 0.8)

    def heckscheibe(F):
        for q in (0, 1):
            einschnitt(F, (F.x, F.z - HZ)[q], 0.0012, 0.0006)                 # Sollbruchlinien
        F.farbe(RUSS, (0.35 + 0.5 * r3(F, 40)) * 0.7)

    def koerper(F):
        einschnitt(F, rahmen(F.y, F.z, 0.045, 0.025, 0.128, 0.036, 0.005), 0.0008)
        einschnitt(F, F.y - 0.1330, 0.0008)
        einschnitt(F, F.y - 0.2620, 0.0008)
        links = F.n[..., 0] < -0.6
        m = aufkleber(F, -F.y, F.z, -0.302, 0.0290, 0.064, 0.0210, rgb(40, 41, 38), WEISS * 0.9, 0.95 * links)
        druck(F, 'GRIFFSTUECK HB-92', -F.y, F.z, -0.302, 0.0335, 0.0046, WEISS, 0.9 * (m > 0.3), 0.2)
        druck(F, 'NR. 2603-1145', -F.y, F.z, -0.302, 0.0255, 0.0040, WEISS, 0.9 * (m > 0.3), 0.2)
        # Rippen im Guss
        wo = ((F.y > 0.150) & (F.y < 0.236) & (np.abs(F.n[..., 0]) > 0.6) & (F.z > 0.020) & (F.z < 0.036)) * 1.0
        rillen(F, F.y, 0.0085, 0.0006, wo, 0.25)

    def sattel(F):
        for y in (0.020, 0.360):
            einschnitt(F, F.y - y, 0.0008)

    def griff(F):
        s = np.abs(F.n[..., 0]) > 0.6
        karo(F, F.y, F.z, 0.0036, 0.0004, s * stufe(0, 0.004, -rahmen(F.y + (F.z + 0.06) * -0.16, F.z, -0.001, -0.062, 0.030, 0.082, 0.004)))

    def vordergriff(F):
        rillen(F, F.z, 0.0120, 0.0006, stufe(0.012, -0.004, F.z), 0.25)

    def kuehler(F):
        rillen(F, F.v, 0.0036, 0.0005, (F.u > 0.0820) & (F.u < 0.0980), 0.35)
        n = F.u - 0.040
        F.farbe(rgb(74, 78, 58), F.flaeche(np.abs(n - 0.004) - 0.0150) * 0.96 * stufe(0.74, 0.6, r3(F, 90)))
        F.setze(F.flaeche(np.abs(n - 0.004) - 0.0150), rau=0.5, met=0.1)
        for v0 in np.arange(3) * (2 * math.pi * 0.0240 / 3):
            v = (F.v - v0 - 0.02) % (2 * math.pi * 0.0240) - 0.025
            druck(F, 'KUEHLEINHEIT', -v, -F.u, 0.0, -0.041, 0.0042, WEISS, 0.85, 0.3)
            druck(F, 'UNTER DRUCK', -v, -F.u, 0.0, -0.048, 0.0034, GELB, 0.85, 0.3)

    def schalterfeld(F):
        links = F.n[..., 0] < -0.6
        druck(F, 'SICHER', -F.y, F.z, -0.0560, 0.0350, 0.0036, WEISS, 0.85 * links, 0.2)
        druck(F, 'SCHARF', -F.y, F.z, -0.0560, 0.0155, 0.0036, rgb(214, 70, 50), 0.95 * links, 0.2)

    def gummitaste(F):
        rillen(F, F.y, 0.0030, 0.0004, np.abs(F.n[..., 0]) > 0.6, 0.35)

    def geraet(F):
        for y in (-0.0310, 0.0880):
            einschnitt(F, F.y - y, 0.0009)
        links = F.n[..., 0] < -0.6
        druck(F, 'WBG 18', -F.y, F.z, -0.0250, HOZ + 0.0130, 0.0056, WEISS, 0.8 * links, 0.35)
        druck(F, 'NICHT IN DIE SONNE RICHTEN', -F.y, F.z, -0.0300, HOZ - 0.0265, 0.0030, WEISS, 0.7 * links, 0.35)
        oben = F.n[..., 2] > 0.6
        druck(F, 'EIN', F.y, -F.x, -0.0040, -HOX, 0.0034, WEISS, 0.7 * oben, 0.2)

    def okular(F):
        rillen(F, F.v, 0.0022, 0.00035, (F.y > -0.0640) & (F.y < -0.0525), 0.4)

    def objektiv(F):
        rillen(F, F.v, 0.0024, 0.00035, (F.y > 0.1075) & (F.y < 0.1200), 0.35)

    def knopf2(F):
        rillen(F, F.v, 0.0022, 0.0004, (F.u > 0.0036) & (np.abs(F.n[..., 0]) < 0.5), 0.45)
        F.farbe(WEISS, F.linie((F.v % 0.0078) - 0.0039, 0.0006) * (F.u < 0.0034) * 0.7)

    def batteriedeckel(F):
        w = np.arctan2(F.y + 0.0100, F.z - HOZ + 0.0080)
        rad = np.hypot(F.y + 0.0100, F.z - HOZ + 0.0080)
        m = F.flaeche(np.maximum(np.abs(rad * np.sin(w)) - 0.0014, rad - 0.0115))
        F.farbe(RUSS, m * 0.8)
        F.hoch -= m * 0.0005

    def koerperF(F):
        F.farbe(GELB, F.flaeche(np.abs(F.u - 1.10) - 0.012) * 0.85)
        F.farbe(rgb(98, 58, 34), F.flaeche(np.abs(F.u - 0.95) - 0.012) * 0.85)
        F.farbe(RUSS, stufe(0.14, 0.02, F.u) * 0.7)

    return {'rohr*': rohr, 'kragen': kragen, 'heckkappe': heckkappe, 'heckscheibe': heckscheibe, 'koerper+': koerper, 'koerper-': koerper, 'sattel*': sattel, 'griff+': griff, 'griff-': griff, 'vordergriff*': vordergriff, 'kuehler': kuehler,
            'schalterfeld+': schalterfeld, 'schalterfeld-': schalterfeld, 'gummitaste+': gummitaste, 'gummitaste-': gummitaste, 'geraet': geraet, 'okular': okular, 'objektiv': objektiv, 'knopf2': knopf2, 'batteriedeckel': batteriedeckel, 'koerperF': koerperF}


# ---------- Export (build_models.py) ----------
def build_nashorn(arme=None):
    return bauen('Nashorn', 'nashorn', bau_nashorn, 2048, mal_nashorn(),
                 {'Round': (0, 0.42, NZ), 'Flug': (0, 0, 0), 'Muzzle': (0, 0.56, NZ), 'SightRear': (NOX, -0.147, NOZ), 'SightFront': (NOX, 0.12, NOZ)}, arme=arme)


def build_habicht(arme=None):
    return bauen('Habicht', 'habicht', bau_habicht, 2048, mal_habicht(),
                 {'Round': (0, 0.726, HZ), 'Flug': (0, 0, 0), 'Muzzle': (0, 0.74, HZ), 'SightRear': (HOX, -0.109, HOZ), 'SightFront': (HOX, 0.105, HOZ)}, arme=arme)
