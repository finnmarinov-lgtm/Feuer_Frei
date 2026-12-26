"""Haut des Atombombers (bomber.py), selbst gemalt nach Fotos der B-2: mattes dunkles Blaugrau mit den Klebebändern der
Tarnhaut, gezackten Klappen, Ausbesserungen und Laufspuren, hitzeverfärbten Abgasrinnen, heller Bombenschacht.

Rastern, Fugen, Schrift, Umgebungsverdeckung und Sichern kommen aus hercules_textur.py, hier steht nur, was wo hinkommt.
Gemalt wird im Raum: p = Abstand hinter der Vorderkante, w = Weg an ihr entlang, h = Abstand vor der Hinterkante (Meter).
Ergebnis: drei Bilder in blender/bomber/ (Farbe, Relief, Rauheit und Metall). Liegen sie schon da, nimmt build_bomber sie;
neu malen: Umgebungsvariable BOMBER_NEU=1. Keine echten Abzeichen: Nummer und Beschriftung sind erfunden.
"""
import math
import os
import bpy
import numpy as np
import hercules_textur as ht
from hercules_textur import f32, rausch, rgb, smax, stufe, zufall
from bomber import CF, GONDEL, INNEN, NASE, SCHACHT, SCHEIBEN, SF, gondel_s, hk, lippe_h, lippe_v, schacht_h, schacht_v, scheibe_d

ORT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bomber')
BILDER = ('haut', 'nor', 'arm')
OBEN = rgb(99, 108, 121)        # mattes dunkles Blaugrau
UNTEN = rgb(136, 145, 156)      # unten heller gemalt: von dort sieht man den Bomber nur im Schatten
BAND = rgb(121, 130, 142)       # Klebebänder
KANTE = rgb(66, 74, 86)         # Vorderkante aus anderem Material
TINTE = rgb(158, 166, 174)      # Wartungsschrift
WEISS = rgb(196, 200, 196)      # Bombenschacht
RUSS = rgb(44, 42, 42)


def dreieck(a, teilung):
    """gleichmäßige Zacken von 0 bis 1"""
    return np.abs((a / teilung) % 1 - 0.5) * 2


def lage(F):
    F.p = (NASE - F.y) * CF - F.ax * SF
    F.w = F.ax * CF + (NASE - F.y) * SF
    F.h = (F.y - hk(F.ax).astype(f32)) * CF


def band(F, d, b=0.05, wo=1.0, stark=1.0):
    """Klebeband über einem Plattenstoß: hellerer Streifen mit feinen Rändern, in Stücken verschieden alt"""
    t = F.flaeche(np.abs(d) - b) * wo
    ton = 0.35 + 0.65 * zufall(np.floor(F.ax * 0.9), np.floor(F.y * 0.9), 5)
    F.farbe(BAND if F.oberseite else BAND * 1.16, t * ton * 0.75 * stark)
    F.naht(np.abs(d) - b, 0.012, wo, 0.55 * stark)
    F.hoch += 0.0015 * t


def klappe(F, a, b, ca, cb, w, h, zahn=None, ton=0.0, wo=1.0, tief=0.12, fuge=0.02, rand=True):
    """Klappe mit gezackten Kanten vorn und hinten"""
    n = max(1, round(w / (zahn or 0.4)))
    z = dreieck(a - ca + w / 2, w / n) * tief
    d = np.maximum(np.abs(a - ca) - w / 2, np.maximum(b - cb - h / 2 + z, cb - b - h / 2 + tief - z))
    if rand:
        F.farbe(BAND if F.oberseite else BAND * 1.16, F.flaeche(np.abs(d - 0.045) - 0.04) * 0.55 * wo)
    F.naht(d, fuge, wo, 0.72)
    g = F.flaeche(d) * wo
    F.col *= (1 + ton * g)[..., None]
    return d


def grund(F, saat):
    """Grundton, Platten, Ausbesserungen, Flecken und Schlieren: für alle Teile der Außenhaut"""
    ob = F.oberseite
    F.farbe(OBEN if ob else UNTEN, 1.0)
    F.setze(np.ones_like(F.u), rau=0.6, met=0.06)
    x, y, p, w, h = F.ax, F.y, F.p, F.w, F.h
    s = np.sign(F.x)
    innen = x < INNEN
    # Platten: innen in Pfeilen hinter der Vorderkante, außen entlang des Flügels, hinten entlang der Hinterkante
    I = np.array([0.55, 1.75, 3.05, 4.4, 5.9, 7.6])
    J = np.array([1.5, 2.28, 5.24, INNEN])
    ruder = h < 0.78
    ip = np.searchsorted(I, p) + 11 * ruder
    jp = np.where(innen, np.searchsorted(J, x), 20 + np.floor((w - 1.1) / 1.72))
    F.col *= (1 + (zufall(ip * s + 40, jp, saat) - 0.5) * 0.17)[..., None]
    for q in I[1:]:
        band(F, p - q, wo=~ruder & (innen | (p < 3.2)))
    for q in J:
        band(F, x - q, 0.045 if q < INNEN else 0.07, wo=innen | (x < INNEN + 0.2))
    aussen = x > INNEN + 0.12
    band(F, (w - 1.1 + 0.86) % 1.72 - 0.86, wo=aussen & ~ruder)
    # Ausbesserungen der Tarnhaut: kleine Flicken in etwas anderem Ton, an der Pfeilung ausgerichtet
    rng = np.random.default_rng(saat)
    for _ in range(70):
        a0, b0, g = rng.uniform(0.5, 17), rng.uniform(0.7, 9), rng.random() < 0.5
        d = np.maximum(np.abs(w - a0) - rng.uniform(0.1, 0.45), np.abs(p - b0) - rng.uniform(0.08, 0.3)) + (s > 0 if g else s < 0) * 9.0
        F.col *= (1 + rng.uniform(-0.13, 0.13) * F.flaeche(d))[..., None]
        F.naht(d, 0.012, 1.0, 0.35)
    # Flecken und Schlieren mit dem Luftstrom
    n = rausch(F.x * 0.45, y * 0.45, y * 0 + saat, 4)
    m = rausch(F.x * 6, y * 0.4, y * 0 + saat + 9, 3)
    F.col *= (1 + 0.42 * (n - 0.5) + 0.26 * (m - 0.5))[..., None]
    F.rau += 0.3 * (n - 0.5)
    # Ruder an der Hinterkante: Spalte mit dunklem Grund
    st = ((6.42, 9.1), (9.5, 11.6), (11.85, 13.5), (3.35, 6.2), (0.0, 1.55))
    for k, (a, b) in enumerate(st):
        if k == 3 and ob:
            continue
        wo = (x > a - 0.03) & (x < b + 0.03)
        t = 0.8 * CF if k == 2 else 0.62
        F.naht(h - t, 0.05, wo)
        for r in (a, b):
            if r:
                F.naht(x - r, 0.05, (h < t) & wo)
        F.col *= (1 + 0.07 * (wo & (h < t)))[..., None]
        F.farbe(BAND, F.linie(h - t - 0.07, 0.07) * wo * 0.6)
        for r in np.arange(a + 0.45, b - 0.2, 0.9):       # Beschläge
            F.farbe(KANTE, F.flaeche(np.maximum(np.abs(x - r) - 0.045, np.abs(h - t) - 0.13)) * wo * 0.7)
    F.farbe(rgb(20, 21, 23), F.flaeche(np.maximum(h - 0.8 * CF + 0.02, np.maximum(11.87 - x, x - 13.48))) * 0.95)   # unter den Spreizklappen
    # Hinterkante abgestoßen
    F.farbe(KANTE, F.flaeche(h - 0.07) * 0.8)
    # Vorderkante: dunkler Streifen mit gezacktem Rand und hellem Band davor, in Stücke geteilt
    r = p - 0.42 - 0.16 * dreieck(w, 0.58)
    F.farbe(KANTE, F.flaeche(r) * 0.92)
    F.setze(F.flaeche(r), rau=0.42)
    F.farbe(BAND if ob else BAND * 1.16, F.flaeche(np.abs(r - 0.035) - 0.035) * 0.8)
    F.naht(r, 0.016)
    F.naht((w + 0.7) % 1.45 - 0.7, 0.018, r < 0)
    F.farbe(rgb(120, 126, 132), stufe(0.05, 0.0, p) * stufe(0.45, 0.7, rausch(F.x * 7, y * 7, F.z * 7)) * 0.6)


def pfeil(F, a, b, ca, cb, l, farbe, deck=0.9):
    """kleiner Pfeil in Richtung +a"""
    x, y = a - ca, np.abs(b - cb)
    d = np.minimum(np.maximum(np.abs(x + l * 0.2) - l * 0.3, y - l * 0.07), np.maximum(-(x - l * 0.05), y - (l * 0.45 - x) * 0.55))
    F.farbe(farbe, F.flaeche(d) * deck)


def abgas(F):
    """Rinne hinter dem Auslass: Hitzekacheln, von Bronze über Violett zu Grau verfärbt, dahinter Ruß"""
    x, y = F.ax, F.y
    q = np.abs(x - GONDEL)
    rin = F.flaeche(q - 1.02) * stufe(-1.6, -1.75, y)
    t = np.clip((-2.0 - y) / 2.2, 0, 1)
    c = np.stack([np.interp(t, (0, 0.18, 0.4, 0.65, 1), v) for v in ((176, 164, 132, 112, 88), (150, 138, 116, 108, 90), (122, 116, 122, 114, 96))], -1).astype(f32) / 255
    r = rausch(F.x * 5, y * 0.7, y * 0 + 3, 3)
    c *= (0.72 + 0.56 * r)[..., None]
    F.col += (c - F.col) * (rin * 0.92)[..., None]
    F.setze(rin, rau=0.42, met=0.45)
    ka, kb = (x - GONDEL + 1.02) / 0.34, (y + 6) / 0.42
    F.col *= (1 + rin * (zufall(np.floor(ka), np.floor(kb), 2) - 0.5) * 0.2)[..., None]
    F.naht((ka % 1 - 0.5) * 0.34, 0.012, rin, 0.55)
    F.naht((kb % 1 - 0.5) * 0.42, 0.012, rin, 0.55)
    F.farbe(RUSS, rin * np.exp(-((q - 1.0) / 0.2) ** 2) * 0.6)
    F.farbe(RUSS, np.exp(-(q / 0.95) ** 4) * stufe(-3.1, -5.0, y) * (0.35 + 0.8 * (r - 0.3)) * 0.7)
    F.naht(q - 1.03, 0.03, y < -1.7)
    # unter der Gondel dunkel: man schaut in Einlauf und Auslass hinein
    s = gondel_s(x, np.clip(y, -3, 3))
    vor, hin = lippe_v(np.clip(s, -1, 1)) - y, y - lippe_h(np.clip(s, -1, 1))
    drin = (np.abs(s) < 0.95) * stufe(-0.02, 0.05, vor) * stufe(-0.02, 0.05, hin)
    F.farbe(rgb(15, 16, 18), drin * (0.7 + 0.3 * stufe(0.0, 0.5, np.minimum(vor, hin))))
    F.setze(drin, rau=0.9, met=0.0)
    F.fuge *= 1 - drin
    # Grenzschicht vor dem Einlauf: gezackter dunkler Streifen
    F.farbe(KANTE, F.flaeche(np.maximum(np.abs(s) - 1.0, np.abs(vor + 0.62) - 0.05)) * 0.6)
    F.farbe(rgb(30, 32, 36), F.flaeche(np.maximum(np.abs(s) - 0.93, np.abs(vor + 0.15) - 0.17)) * 0.85)


def oben(F):
    grund(F, 3)
    x, y = F.x, F.y
    abgas(F)
    if F.name == 'oben':
        # Tankstutzen hinter der Kanzel mit Einweisungsstrichen, Klappen auf dem Rücken
        d = klappe(F, x, y, 0, 1.45, 0.62, 0.95, 0.31, -0.12, tief=0.1)
        F.farbe(TINTE, F.linie(np.maximum(np.abs(x) - 0.42, np.abs(y - 1.45) - 0.62), 0.035) * 0.6)
        for k in (-1, 1):
            F.farbe(TINTE, F.flaeche(np.maximum(np.abs(x - 0.2 * k) - 0.018, np.abs(y - 2.25) - 0.4)) * 0.7)
        F.schrift('REFUEL', x, y, 0, 0.68, 0.11, TINTE, 0.75)
        klappe(F, x, y, 0, -1.4, 1.3, 1.1, 0.43, 0.05)
        klappe(F, x, y, 0, -2.95, 0.9, 1.0, 0.45, -0.05)
        for s in (-1, 1):
            klappe(F, x, y, 5.72 * s, 0.6, 0.7, 1.3, 0.35, -0.06)
            klappe(F, x, y, 5.72 * s, -2.1, 0.62, 0.9, 0.31, 0.06)
            klappe(F, x, y, 1.92 * s, -3.05, 0.5, 0.8, 0.25, 0.05)
            F.schrift('NO STEP', x, y, 5.7 * s, -3.4, 0.13, TINTE, 0.7)
            F.schrift('NO STEP', x, y, 1.05 * s, -4.3, 0.12, TINTE, 0.7)
            # Messöffnungen des Fluglagerechners hinter der Vorderkante
            for a, b in ((1.05, 5.0), (1.3, 4.83), (1.55, 4.66)):
                F.rund(x, y, a * s * 1.5, b, 0.055, rgb(150, 152, 150))
                F.rund(x, y, a * s * 1.5, b, 0.025, rgb(20, 21, 22))
        F.schrift('207', x, y, 0, -4.05, 0.3, TINTE, 0.55)
        # begehbarer Streifen neben dem Buckel
        F.farbe(TINTE, F.linie(F.ax - 2.08, 0.03) * ((y % 0.42) < 0.27) * (np.abs(y + 0.6) < 2.6) * 0.5)
    rng = np.random.default_rng(11)
    F.fahnen(-y, x, [(-rng.uniform(-3.5, 3.5), rng.uniform(-13, 13), rng.uniform(0.6, 2.2), rng.uniform(0.02, 0.06), rng.uniform(0.15, 0.45)) for _ in range(70)], (0.2, 0.2, 0.21))


def fluegel(F):
    grund(F, 3 if F.oberseite else 8)
    if F.oberseite:
        abgas(F)
    w, p = F.w, F.p
    s = 1 if 'R' in F.name else -1
    a = w * s                                   # in Leserichtung: oben von hinten gesehen, unten von vorn
    if not F.oberseite:
        a = -a
    g = s if F.oberseite else -s
    for q, b, br, l, ton in ((8.6, 1.6, 0.7, 0.75, -0.07), (10.9, 1.15, 0.55, 0.55, 0.06), (13.3, 1.75, 0.8, 0.6, -0.05), (16.2, 1.2, 0.5, 0.5, 0.06), (18.0, 1.3, 0.4, 0.5, -0.05)):
        klappe(F, a, -p, q * g, -b, br, l, br / 2, ton, tief=0.1)
    if F.oberseite:
        for q in (9.6, 12.3, 15.0):
            F.schrift('NO STEP', a, -p, q * g, -2.62, 0.13, TINTE, 0.7)
    else:
        # Fanggurte und Hebepunkte, Peilfenster nahe der Spitze
        F.rund(a, p, 11.9 * g, 1.7, 0.09, rgb(160, 160, 152))
        F.schrift('JACK POINT', a, -p, 11.9 * g, -2.0, 0.09, KANTE, 0.8)
        F.schrift('NO PUSH', a, -p, 14.6 * g, -2.6, 0.12, KANTE, 0.8)
        d = klappe(F, a, -p, 15.1 * g, -1.0, 0.5, 0.4, 0.25, tief=0.08)
        F.farbe(rgb(74, 66, 50), F.flaeche(d + 0.03) * 0.8)
        F.setze(F.flaeche(d + 0.03), rau=0.15, met=0.6)
    rng = np.random.default_rng(21 + s)
    F.fahnen(-F.y, F.ax, [(-rng.uniform(-4, 1.5), rng.uniform(6.3, 16), rng.uniform(0.5, 1.8), rng.uniform(0.02, 0.05), rng.uniform(0.15, 0.4)) for _ in range(50)], (0.2, 0.2, 0.21))


def schachtrand(F):
    return np.maximum(F.ax - SCHACHT, np.maximum(F.y - schacht_v(F.ax), schacht_h(F.ax) - F.y))


def bauch(F):
    """Unterseite in der Mitte: Schacht, Fahrwerksklappen, Wartungsklappen der Triebwerke"""
    grund(F, 8)
    x, y = F.x, F.y
    d = schachtrand(F)
    F.farbe(BAND * 1.16, F.flaeche(np.abs(d - 0.09) - 0.055) * 0.7)
    F.farbe(RUSS, F.flaeche(np.abs(d) - 0.02) * 0.9)
    F.naht(d - 0.15, 0.014, 1, 0.6)
    a = -x                                       # von unten gelesen
    # Bugfahrwerk: Klappe mit Mittelspalt, Hauptfahrwerk: je eine große und eine kleine, alle gezackt
    g = klappe(F, x, y, 0, 4.15, 0.86, 1.7, 0.43, 0.09, tief=0.24, fuge=0.035)
    F.naht(x, 0.03, g < 0)
    F.schrift('207', a, y, 0.0, 4.72, 0.2, KANTE, 0.8, wo=np.abs(x) > 0.02)
    for s in (-1, 1):
        g = klappe(F, x, y, 2.62 * s, -0.25, 1.35, 2.7, 0.45, 0.09, tief=0.3, fuge=0.035)
        F.naht(x - 3.0 * s, 0.03, g < 0)
        F.naht(y - 0.55 + 0.2 * dreieck(x, 0.45), 0.022, (g < 0) & (F.ax < 3.0))
        for b in (-1.0, -0.1, 0.8):              # Scharniere
            F.farbe(KANTE, F.flaeche(np.maximum(np.abs(x - 3.3 * s) - 0.07, np.abs(y - b) - 0.1)) * 0.7)
        klappe(F, x, y, 4.35 * s, 0.7, 1.2, 1.9, 0.4, -0.06, tief=0.2)
        klappe(F, x, y, 4.35 * s, -1.7, 1.2, 1.7, 0.4, 0.05, tief=0.2)
        klappe(F, x, y, 1.75 * s, 3.55, 0.75, 0.9, 0.375, -0.06)
        klappe(F, x, y, 5.75 * s, -0.6, 0.6, 1.0, 0.3, 0.06)
        klappe(F, x, y, 1.6 * s, -3.5, 0.6, 0.7, 0.3, 0.07)
        # Ablass, runde Deckel, Messöffnungen
        for b in (2.2, -2.95):
            F.rund(x, y, 4.35 * s, b, 0.09, rgb(96, 100, 104))
            F.rund(x, y, 4.35 * s, b, 0.035, rgb(24, 25, 26))
        for k in range(3):
            F.rund(x, y, (1.55 + 0.38 * k) * s, 4.9 - 0.25 * k, 0.055, rgb(170, 172, 168))
            F.rund(x, y, (1.55 + 0.38 * k) * s, 4.9 - 0.25 * k, 0.025, rgb(20, 21, 22))
        F.schrift('GROUND HERE', a, y, 1.72 * s, 2.72, 0.085, KANTE, 0.8)
        F.schrift('NO PUSH', a, y, 5.1 * s, -3.6, 0.12, KANTE, 0.8)
        F.schrift('ENGINE ACCESS', a, y, 4.35 * s, 1.77, 0.085, KANTE, 0.8)
    klappe(F, F.w, -F.p, 3.35, -1.12, 1.9, 0.9, 0.475, 0.12, tief=0.14)     # Radarfenster hinter der Vorderkante
    # Sensorfenster unter der Nase
    k = np.abs(x) * 0.9 + np.abs(y - 5.55) - 0.2
    F.farbe(rgb(72, 64, 48), F.flaeche(k) * 0.9)
    F.setze(F.flaeche(k), rau=0.12, met=0.7)
    F.naht(k, 0.02)
    # Öl und Ruß aus den Triebwerksklappen und dem Fahrwerk
    rng = np.random.default_rng(31)
    F.fahnen(-y, x, [(-rng.uniform(-2.8, 1.8), rng.choice((-1, 1)) * rng.uniform(1.3, 5.2), rng.uniform(0.8, 2.6), rng.uniform(0.025, 0.09), rng.uniform(0.25, 0.65)) for _ in range(70)], (0.17, 0.16, 0.15))


def kanzel(F):
    """Fläche um die Scheiben: vier Scheiben mit Rahmen, zwei Notausstiege"""
    oben(F)
    x, y, ax = F.x, F.y, F.ax
    scheiben = [scheibe_d(P, ax, y) for P in SCHEIBEN]
    alle = np.minimum(*scheiben)
    rahmen = F.flaeche(alle - 0.12 - 0.05 * dreieck(x + y, 0.2))
    F.fuge *= 1 - rahmen
    F.farbe(rgb(70, 78, 90), rahmen)
    F.setze(rahmen, rau=0.5)
    F.farbe(BAND, F.linie(alle - 0.135 - 0.05 * dreieck(x + y, 0.2), 0.03) * 0.8)
    F.naht(alle - 0.09, 0.012, 1, 0.6)
    F.nieten(x + y, alle - 0.055, 0.085, 0.009, stark=0.5)
    F.farbe(rgb(16, 17, 19), F.flaeche(np.abs(alle - 0.012) - 0.016))
    glas = F.flaeche(alle)
    c = rgb(58, 66, 70) * (0.62 + 0.75 * stufe(3.6, 5.3, y))[..., None]
    F.col += (c - F.col) * glas[..., None]
    F.setze(glas, rau=0.07, met=0.9)
    F.hoch += 0.004 * rahmen
    # Notausstiege über den Sitzen mit Sprengschnur und Warnung
    for s in (-1, 1):
        d = klappe(F, x, y, 0.5 * s, 3.45, 0.7, 0.95, 0.35, 0.05, tief=0.1)
        F.farbe(rgb(176, 150, 66), F.linie(d + 0.07, 0.022) * (((x + y) % 0.14) < 0.08) * 0.75)
        F.schrift('RESCUE', x, y, 0.5 * s, 3.55, 0.085, rgb(188, 168, 90), 0.9)
        pfeil(F, x * s, y, 0.5, 3.36, 0.22, rgb(188, 168, 90))
        F.schrift('CANOPY JETTISON', x, y, 0.5 * s, 2.86, 0.05, TINTE, 0.8)


def gondel(F):
    lage(F)
    F.oberseite = True
    x, y = F.ax, F.y
    s = gondel_s(x, np.clip(y, -3, 3))
    grund(F, 3)
    vor, hin = lippe_v(np.clip(s, -1, 1)) - y, y - lippe_h(np.clip(s, -1, 1))
    # Lippe wie die Vorderkante, hinten warm verfärbt
    r = vor - 0.3
    F.farbe(KANTE, F.flaeche(r) * 0.9)
    F.farbe(BAND, F.flaeche(np.abs(r - 0.04) - 0.035) * 0.8)
    F.naht(r, 0.016)
    r = hin - 0.34
    F.farbe(rgb(126, 116, 106), stufe(0.9, 0.1, hin) * 0.55)
    F.farbe(rgb(140, 124, 106) * 0.9, F.flaeche(r) * (0.6 + 0.4 * rausch(F.x * 8, y * 2, y * 0)))
    F.setze(F.flaeche(r), rau=0.42, met=0.4)
    F.naht(r, 0.02)
    klappe(F, s, y, 0, 0.75, 1.0, 1.5, 0.25, 0.05, tief=0.22)
    klappe(F, s, y, 0, -0.85, 0.8, 0.9, 0.2, -0.05, tief=0.16)
    F.schrift('NO STEP', F.x, y, GONDEL, -0.15, 0.13, TINTE, 0.75)


def innen(F):
    """Bombenschacht: heller Anstrich, Nieten, Kabel, Schmutz"""
    name = F.name
    a, b = F.u, F.v
    F.farbe(WEISS, 1.0)
    F.setze(np.ones_like(a), rau=0.6, met=0.0)
    n = rausch(F.x * 3, F.y * 3, F.z * 3, 3)
    F.col *= (0.86 + 0.28 * n)[..., None]
    if name in ('wand', 'schott', 'decke'):
        F.naht((a + 0.3) % 0.59 - 0.3, 0.016)
        F.doppel(b, (a + 0.3) % 0.59 - 0.3, 0.08)
        F.naht((b + 5.2) % 0.62 - 0.31, 0.014, 1, 0.7)
        F.nieten(a, (b + 5.2) % 0.62 - 0.27, 0.08)
        rng = np.random.default_rng(5)
        for _ in range(16):
            F.deckel(a, b, rng.uniform(-2, 2), rng.uniform(-1, 0.6), rng.uniform(0.15, 0.35), rng.uniform(0.12, 0.25), r=0.03, ton=rng.uniform(-0.25, 0.05))
        F.farbe(rgb(110, 98, 78), stufe(0.55, 0.75, n) * 0.35)
        if name == 'schott':
            F.farbe(rgb(196, 150, 40), F.flaeche(np.abs(F.z + 0.86) - 0.07) * ((a + b) % 0.24 < 0.12) * 0.85)
        if name == 'wand':
            F.schrift('NO HANDHOLD', a, b, 0.0, 0.05, 0.1, rgb(150, 40, 34), 0.8)


def torA(F):
    grund(F, 8)
    x, y = F.ax, F.y
    d = schachtrand(F)
    band(F, np.abs(y + 0.3) - 1.1)
    F.farbe(BAND * 1.16, F.flaeche(np.abs(d + 0.07) - 0.05) * 0.6)
    F.naht(d + 0.13, 0.014, 1, 0.6)
    F.farbe(RUSS, F.flaeche(x - 0.03) * 0.8)


def torI(F):
    innen(F)
    x, y = F.ax, F.y
    for q in (-1.27, -0.42, 0.43, 1.28):
        for a in (0.29, 0.83):
            d = smax(np.abs(x - a) - 0.19, np.abs(y - q) - 0.3, r=0.08)
            F.farbe(rgb(140, 145, 142), F.flaeche(d))
            F.naht(d, 0.02)
            F.hoch -= 0.012 * F.flaeche(d)
    F.farbe(rgb(170, 44, 36), F.flaeche(x - 0.045) * 0.85)


EINFACH = {   # Farbe, Rauheit, Metall, Streuung
    'kanal': (rgb(26, 28, 31), 0.85, 0.0, 0.4), 'dunkel': (rgb(36, 39, 43), 0.8, 0.1, 0.3), 'heiss': (rgb(96, 82, 70), 0.5, 0.6, 0.9),
    'metall': (rgb(142, 145, 146), 0.35, 0.75, 0.3), 'leitung': (rgb(186, 152, 58), 0.55, 0.0, 0.3), 'geraet': (rgb(74, 82, 78), 0.6, 0.1, 0.3),
    'traeger': (rgb(120, 128, 134), 0.5, 0.35, 0.3), 'spant': (WEISS * 0.86, 0.6, 0.0, 0.2), 'torK': (WEISS * 0.8, 0.6, 0.0, 0.2),
}


def malen(m):
    for name in m.netz.felder:
        F = m.feld(name)
        F.oberseite = name in ('oben', 'kanzel', 'scheibe', 'fluegelRO', 'fluegelLO')
        lage(F)
        if name in EINFACH:
            c, rau, met, streu = EINFACH[name]
            F.farbe(c, 1.0)
            F.setze(np.ones_like(F.u), rau=rau, met=met)
            F.col *= (1 - streu / 2 + streu * rausch(F.x * 6, F.y * 6, F.z * 6))[..., None]
            if name == 'spant':
                d = np.hypot((F.v % 0.3) - 0.15, F.u) if F.u.max() - F.u.min() < F.v.max() - F.v.min() else np.hypot((F.u % 0.3) - 0.15, F.v)
                F.farbe(rgb(60, 63, 62), F.flaeche(d - 0.028))
            elif name == 'geraet':
                F.deckel(F.u, F.v, 0, 0, 0.3, 0.24, r=0.02, ton=0.15)
                F.farbe(rgb(190, 196, 192), F.flaeche(np.maximum(np.abs(F.u) - 0.08, np.abs(F.v - 0.05) - 0.03)) * 0.7)
            elif name == 'kanal':
                F.col *= (0.25 + 0.75 * stufe(1.4, 0.1, F.v - F.v.min()))[..., None]
        elif name in ('oben', 'gondel', 'kanzel'):
            globals()[name](F)
        elif name == 'scheibe':
            kanzel(F)
        elif name.startswith('fluegel'):
            fluegel(F)
        elif name == 'unten':
            bauch(F)
        elif name in ('torA', 'torI'):
            globals()[name](F)
        elif name in ('wand', 'schott', 'decke'):
            innen(F)
        elif name == 'lippe':
            F.farbe(KANTE, 1.0)
            F.setze(np.ones_like(F.u), rau=0.45, met=0.05)
            F.col *= (0.85 + 0.3 * rausch(F.x * 6, F.y * 6, F.z * 6))[..., None]
        elif name == 'bremse':
            F.farbe(OBEN * 1.1, 1.0)
            F.setze(np.ones_like(F.u), rau=0.6, met=0.06)
            F.col *= (0.86 + 0.28 * rausch(F.x * 2, F.y * 2, F.z * 2))[..., None]
            F.farbe(BAND, F.linie(F.v - 0.68, 0.07) * 0.7)
            F.farbe(KANTE, F.flaeche(F.v - 0.07) * 0.8)
            for r in (12.4, 12.95):
                F.naht(F.u - r, 0.016)


INNERE = ('wand', 'schott', 'decke', 'spant', 'traeger', 'leitung', 'geraet')
# Klappen (beim Backen nicht dabei) und Kleinteile, die sich ein Feld teilen: ohne gebackene Schatten
OHNE_AO = ('torA', 'torI', 'torK', 'spant', 'traeger', 'leitung', 'geraet', 'metall')


def haut(netz, o, skin, N):
    """Bilder malen (falls nötig) und ans Material hängen; gemalt wird auf allen Teilen, gebacken ohne die Klappen"""
    ht.haut(netz, o, skin, N, ort=ORT, neu='BOMBER_NEU', bilder=BILDER, wer='Bomber', malen=malen, innere=INNERE, schatten=0.8,
            ohne_ao=OHNE_AO)
