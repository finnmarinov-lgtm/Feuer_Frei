"""Haut der B-52H (bomber.py), selbst gemalt nach Fotos echter Maschinen: mattes dunkles Grau, Blechfelder mit Fugen und Nieten,
die typischen Falten im Blech des Vorderrumpfs, Klappen und Ruder, Ruß hinter den Triebwerken, Ölfahnen am Bauch, dazu
Cockpit, Piloten und Bombenschacht.

Rastern, Fugen, Schrift, Umgebungsverdeckung und Sichern kommen aus hercules_textur.py, hier steht nur, was wo hinkommt.
Gemalt wird im Raum mit echten Metern: x rechts, y vorn, z oben, s = Meter hinter der Nase, c = Anteil der Flügeltiefe.
Rechte und linke Rumpf- und Flossenseite haben eigene Felder, dort steht Schrift; Tragflächen, Triebwerke und Tanks teilen
sich ihre Felder und tragen deshalb keine. Ergebnis: drei Bilder in blender/bomber/ (Farbe, Relief, Rauheit und Metall).
Liegen sie schon da, nimmt build_bomber sie; neu malen: Umgebungsvariable BOMBER_NEU=1. Keine echten Abzeichen, Nummer und
Beschriftung sind erfunden.
"""
import math
import os
import numpy as np
import hercules_textur as ht
from hercules_textur import f32, rausch, rgb, stufe, zufall
from bomber import BUG, DOPPEL, ECKEN, HELM_Z, INNEN, KANZEL_S, KUPPEL, PYLONE, SCHACHT, SCHACHT_S, halb, hk, in_vieleck, rund, vk

ORT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bomber')
BILDER = ('haut', 'nor', 'arm')
GRAU = rgb(92, 98, 104)         # mattes dunkles Grau
UNTEN = rgb(124, 131, 138)      # unten heller gemalt: von dort sieht man den Bomber nur im Schatten
RADOM = rgb(60, 64, 68)
SCHWARZ = rgb(30, 32, 34)
TINTE = rgb(156, 162, 166)      # Kennung und Wartungsschrift
GELB = rgb(188, 158, 70)
ROT = rgb(150, 52, 42)
WEISS = rgb(196, 200, 196)      # Bombenschacht
RUSS = rgb(40, 38, 37)
STREIF = rgb(178, 190, 126)     # Leuchtstreifen fürs Fliegen im Verband
RINGE = [1.62, 2.68, 6.08, 7.55, 9.1, 10.9, 12.8, SCHACHT_S[0] - 0.12, 17.6, 19.9, 22.1, SCHACHT_S[1] + 0.12, 25.9, 28.0, 30.2, 32.4, 34.6, 36.7, 38.8, 41.0, 43.0, 45.0, 46.7, 47.7]
STRINGER = [0.115, 0.255, 0.4, 0.55, 0.69, 0.83]


def altern(F, x, y, z, saat, stark=1.0):
    """Flecken und Schlieren mit dem Luftstrom, für alle Teile der Außenhaut"""
    grob = rausch(x * 0.35, y * 0.35, z * 0.35 + saat, 4)
    zug = rausch(x * 5, y * 0.3, z * 5 + saat, 3)
    F.col *= (1 + stark * (0.34 * (grob - 0.5) + 0.26 * (zug - 0.5)))[..., None]
    F.rau += 0.25 * (grob - 0.5)


def flicken(F, a, b, zahl, bereich, saat):
    """ausgebesserte Bleche: kleine Rechtecke in etwas anderem Ton"""
    rng = np.random.default_rng(saat)
    for _ in range(zahl):
        d = np.maximum(np.abs(a - rng.uniform(*bereich[:2])) - rng.uniform(0.12, 0.6), np.abs(b - rng.uniform(*bereich[2:])) - rng.uniform(0.08, 0.35))
        F.col *= (1 + rng.uniform(-0.14, 0.14) * F.flaeche(d))[..., None]
        F.naht(d, 0.012, 1.0, 0.3)


def zeilen(F, a, b, ca, cb, n, h=0.05, l=0.5, farbe=TINTE, wo=1.0):
    """Wartungshinweis: winzige Schrift, als Zeilen aus kurzen Strichen angedeutet"""
    for i in range(n):
        y = cb - i * h * 1.7
        t = (np.abs(b - y) < h / 2) & (np.abs(a - ca) < l * (0.5 if i % 2 else 0.42))
        F.farbe(farbe, t * (zufall(np.floor(a * 26), i, 3) > 0.32) * 0.6 * wo)


# ---------- Rumpf ----------
def rumpf(F, seite):
    """Rumpf und Cockpit (seite: 1 rechts, -1 links, 0 beide)"""
    s, z, ax, y = BUG - F.y, F.z, F.ax, F.y
    w = np.abs(F.v)
    nz = F.n[..., 2]
    ys = np.linspace(BUG - 48.5, BUG, 500)
    um = np.interp(y, ys, halb(ys)).astype(f32)
    t = w / np.maximum(um, 0.05)
    haut = s > RINGE[0]
    # am Bug sehen beide Seiten gleich aus, sonst gäbe es eine Naht zum gemeinsamen Feld um die Scheiben
    sa = np.where(s < 7.55, 0, seite)
    sx = np.where(s < 7.55, ax, F.x)
    F.farbe(UNTEN, stufe(0.1, -0.6, nz) * haut)
    R = np.array(RINGE)
    i = np.searchsorted(R, s)
    versatz = np.where(i % 2 == 0, 0.0, 0.045)
    j = np.searchsorted(np.array(STRINGER), t - versatz)
    F.col *= (1 + haut * ((zufall(i, j, 5 + sa) - 0.5) * 0.17 + (zufall(i, j * 3 + 1, np.floor(s * 0.9)) - 0.5) * 0.05))[..., None]
    for r in RINGE:
        F.naht(s - r, 0.02)
        F.doppel(w, s - r, wo=haut)
    for q in STRINGER:
        d = (t - versatz - q) * um
        F.naht(d, 0.016, haut)
        F.doppel(s, d, wo=haut)
    F.nieten(w, (s + 0.2) % 0.51 - 0.255, 0.11, wo=haut, stark=0.32)
    F.nieten(s, (w % 0.45) - 0.225, 0.11, wo=haut, stark=0.24)
    # Blech zwischen den Spanten leicht eingefallen, an den Seiten des Vorder- und Hinterrumpfs schräge Falten
    F.hoch += haut * 0.0028 * np.cos((s + 0.2) / 0.51 * 2 * math.pi) * (0.5 + 0.5 * np.cos(w / 0.45 * 2 * math.pi))
    falt = haut * stufe(0.72, 0.4, np.abs(nz)) * (stufe(5.6, 7.0, s) * stufe(15, 12.5, s) + 0.8 * stufe(24.5, 26, s) * stufe(40, 36, s)) * stufe(0.38, 0.62, rausch(s * 0.55, z * 0.8, ax * 0 + sa * 3, 2))
    welle = np.sin((s * 1.15 - z * 1.0 + 0.5 * rausch(s * 0.6, z * 0.6, ax * 0 + 5, 2)) * 2 * math.pi / 0.62)
    F.hoch += 0.011 * falt * welle
    F.col *= (1 + 0.075 * falt * np.roll(welle, 1))[..., None]

    # Radarnase: dunkler Kunststoff mit Blitzschutzstreifen, vorn abgeschliffen
    nase = F.flaeche(s - RINGE[0])
    F.farbe(RADOM, nase)
    F.setze(nase, rau=0.45, met=0.0)
    win = np.arctan2(F.x, z + 0.62) + math.pi / 8
    F.farbe(rgb(120, 124, 126), nase * F.linie(((win / (math.pi / 4)) % 1 - 0.5) * math.pi / 4 * np.hypot(ax, z + 0.62), 0.022) * stufe(0.25, 0.4, s) * 0.8)
    F.farbe(rgb(104, 107, 108), nase * stufe(0.45, 0.0, s) * (0.3 + 0.5 * rausch(ax * 6, y * 6, z * 6)))
    F.nieten(w, s - RINGE[0] - 0.05, 0.14, stark=0.6)
    F.naht(s - 2.02, 0.016, nz < 0.75)
    # Blendschutz vor den Scheiben
    blend = F.flaeche(np.maximum(np.maximum(ax - 0.98 - (s - 2.4) * 0.12, s - 3.05), np.maximum(RINGE[0] - s + 0.02, 0.62 - z)))
    F.farbe(SCHWARZ, blend * 0.96)
    F.setze(blend, rau=0.85)

    if seite:
        a = y * seite           # Leserichtung: rechts steht der Bug rechts, links steht er links
        o = lambda q: (BUG - q) * seite
        # Warndreieck Schleudersitz, Rettungshinweise unter den Seitenfenstern
        d = np.maximum(np.abs(s - 6.4) * 0.87 - (0.02 + (0.42 - z) * 0.5), np.maximum(z - 0.4, 0.12 - z))
        F.farbe(rgb(190, 188, 180), F.flaeche(np.abs(d + 0.012) - 0.016) * 0.9)
        F.farbe(ROT, F.flaeche(d + 0.035) * 0.9)
        F.schrift('RESCUE', a, z, o(7.0), 0.38, 0.13, GELB)
        F.farbe(GELB, F.flaeche(np.maximum(np.abs(z - 0.22) - 0.022, np.abs(s - 6.98) - 0.24)) * 0.9)
        d = np.maximum(np.abs(z - 0.22) - (s - 6.66) * 0.55, s - 6.82)
        F.farbe(GELB, F.flaeche(d) * (s > 6.6) * 0.9)
        zeilen(F, a, z, o(7.0), 0.1, 3, 0.035, 0.6)
        F.schrift('DANGER', a, z, o(6.4), 0.02, 0.07, ROT, 0.9)
        # Kennung
        F.schrift('207', a, z, o(8.55), 0.72, 0.62, TINTE, 0.82)
        F.schrift('NO STEP', a, z, o(13.2), 1.05, 0.09, TINTE, 0.8)
        F.schrift('NO PUSH', a, z, o(29.0), -0.3, 0.11, TINTE, 0.75)
        for q, h in ((9.7, -0.4), (11.6, 0.2), (28.6, 0.6), (33.4, 0.1), (39.4, 0.7)):
            zeilen(F, a, z, o(q), h, 3, 0.03, 0.42, wo=0.8)
        # Leuchtstreifen
        for q, h, l in ((11.35, 0.32, 0.6), (38.0, 0.78, 0.55), (4.95, 0.42, 0.42)):
            d = np.maximum(np.abs(s - q) - l, np.abs(z - h) - 0.045)
            F.farbe(STREIF, F.flaeche(d))
            F.naht(d - 0.025, 0.014)
            F.setze(F.flaeche(d), rau=0.35)
        # Wartungsdeckel an den Seiten
        for q, h, b, k, ton in ((7.9, -0.25, 0.5, 0.42, -0.06), (8.9, -0.75, 0.7, 0.42, 0.05), (9.9, 0.55, 0.42, 0.3, 0.07), (10.5, -0.9, 0.55, 0.5, -0.05), (12.0, -0.35, 0.4, 0.55, 0.06), (26.8, 0.3, 0.6, 0.4, 0.05),
                                (28.3, -0.75, 0.5, 0.36, -0.07), (30.9, 0.45, 0.7, 0.34, 0.06), (32.0, -0.55, 0.44, 0.44, -0.05), (35.3, 0.2, 0.6, 0.4, 0.05), (37.6, 0.1, 0.42, 0.3, -0.06), (41.8, 0.35, 0.5, 0.3, 0.06),
                                (44.2, 1.15, 0.6, 0.26, -0.05), (46.3, 0.9, 0.4, 0.3, 0.07)):
            F.deckel(s, z, q + 0.1 * seite, h, b, k, ton=ton, wo=np.abs(nz) < 0.8)
        # Lüftungsgitter
        for q, h in ((11.2, -0.45), (26.6, -0.6)):
            for r in np.arange(-0.3, 0.31, 0.1):
                F.farbe(SCHWARZ, F.linie(s - q - r, 0.05) * (np.abs(z - h) < 0.16) * 0.85)
    # Luken: Schleudersitze der Piloten (um die Dachfenster), zwei dahinter, unten zwei und der Einstieg
    ob, un = nz > 0.35, nz < -0.4
    for q, m, l, b in ((4.68, 0.74, 1.5, 0.86), (6.82, 0.62, 0.95, 0.72)):
        d = F.deckel(s, w, q, m, l, b, r=0.12, ton=0.03, wo=ob)
        F.farbe(GELB, F.linie(d + 0.06, 0.028) * ob * ((s + w) % 0.2 < 0.12) * 0.75)
    for q, m, l, b in ((4.9, 0.62, 1.05, 0.8), (6.7, 0.0, 1.15, 0.9)):
        d = F.deckel(s, ax, q, m, l, b, r=0.1, ton=0.05, wo=un, fuge=0.028)
        F.farbe(GELB, F.linie(d + 0.06, 0.026) * un * ((s + ax) % 0.2 < 0.12) * 0.6)
    # Luftbetankung: Klappen auf dem Rücken mit Einweisungsstrichen
    d = F.deckel(s, ax, 8.35, 0.0, 1.0, 0.56, r=0.04, ton=-0.16, wo=ob, fuge=0.028)
    F.naht(ax, 0.024, ob & (d < 0))
    F.farbe(TINTE, F.linie(np.maximum(np.abs(s - 8.35) - 0.62, ax - 0.4), 0.045) * ob * 0.8)
    F.farbe(TINTE, F.flaeche(np.maximum(np.abs(ax - 0.27) - 0.028, np.abs(s - 7.1) - 0.45)) * ob * 0.8)
    F.farbe(RUSS, ob * np.exp(-(ax / 0.3) ** 2) * stufe(8.8, 9.0, s) * stufe(12, 9, s) * 0.35 * rausch(ax * 9, s * 0.6, z))
    # Trittstreifen am Rücken
    F.farbe(TINTE, F.linie(ax - 0.62, 0.035) * ob * (s % 0.6 < 0.38) * ((np.abs(s - 11.3) < 2.2) | (np.abs(s - 31) < 5)) * 0.5)
    F.deckel(s, ax, 26.0, 0.0, 0.7, 0.62, r=0.1, ton=0.05, wo=ob)
    F.deckel(s, ax, 34.0, 0.0, 0.5, 0.5, r=0.1, ton=-0.05, wo=ob)
    # Bombenschacht: Rand, Dichtung
    d = np.maximum(ax - SCHACHT, np.maximum(SCHACHT_S[0] - s, s - SCHACHT_S[1]))
    un2 = z < -1.0
    F.farbe(SCHWARZ, F.flaeche(np.abs(d) - 0.025) * un2 * 0.9)
    F.naht(d - 0.11, 0.016, un2)
    F.doppel(s, d - 0.16, wo=un2 & (np.abs(d - 0.16) < 0.1), ab=0.02)
    # Hauptfahrwerk vor und hinter dem Schacht: je zwei große Klappen um die untere Kante
    for q0, q1 in ((11.7, 14.9), (24.5, 27.7)):
        g = np.maximum(np.maximum(q0 - s, s - q1), np.maximum(z + 0.95, 0.03 - ax))
        F.naht(g, 0.035, z < -0.6)
        F.naht(g + 0.09, 0.013, z < -0.7)
        in_g = g < 0
        F.naht(ax - 1.18, 0.02, in_g & un)
        F.col *= (1 + 0.07 * in_g)[..., None]
        for r in np.arange(q0 + 0.4, q1, 0.8):              # Scharniere
            F.farbe(SCHWARZ, F.flaeche(np.maximum(np.abs(s - r) - 0.11, np.abs(z + 0.95) - 0.05)) * 0.75)
        F.farbe(RUSS, stufe(q0 - 0.2, q0 + 0.4, s) * stufe(q1 + 5, q1, s) * stufe(-0.8, -1.7, z) * 0.35 * (0.3 + rausch(ax * 5, s * 0.5, z * 0, 3)))
    # Deckel am Bauch
    for q, m, l, b, ton in ((8.2, 0.45, 0.8, 0.6, 0.05), (9.6, 0.5, 0.6, 0.5, -0.05), (10.7, 0.0, 0.7, 0.6, 0.06), (29.2, 0.4, 0.9, 0.6, -0.05), (31.0, 0.0, 0.8, 0.7, 0.06), (34.4, 0.45, 0.6, 0.4, 0.05), (37.8, 0.0, 0.7, 0.6, -0.06),
                            (41.0, 0.0, 0.6, 0.5, 0.05)):
        F.deckel(s, ax, q, m, l, b, ton=ton, wo=un)
    for q in (9.0, 28.4, 32.6):
        F.rund(s, ax, q, 0.7, 0.07, rgb(150, 154, 154), wo=un)
        F.rund(s, ax, q, 0.7, 0.03, SCHWARZ, wo=un)
    # Heck: Platte statt der früheren Kanone
    F.farbe(rgb(74, 78, 82), F.flaeche(47.75 - s) * 0.9)
    F.nieten(w, s - 47.82, 0.12)

    # Schmutz
    flicken(F, s, z, 34, (8.2, 46, -1.6, 1.7), 40 + seite)
    altern(F, sx, y, z, 3 + sa, haut * 1.0)
    lauf = rausch(s * 5, z * 0.3, ax * 0.3 + 7, 3)
    F.col *= (1 - haut * 0.3 * np.clip(lauf - 0.5, 0, 1) * stufe(1.8, 0.4, z))[..., None]
    F.farbe(rgb(70, 66, 60), un * haut * (0.08 + 0.55 * np.clip(rausch(s * 0.4, ax * 5, z * 0, 3) - 0.38, 0, 1)))
    # hinter der Flügelwurzel und den inneren Triebwerken ein Hauch Ruß
    F.farbe(RUSS, haut * stufe(23.5, 27, s) * stufe(46, 30, s) * np.exp(-((z - 0.55) / 0.55) ** 2) * 0.28 * (0.3 + rausch(s * 0.35, z * 6, ax * 3)))
    rng = np.random.default_rng(31 + seite)
    F.fahnen(s, w, [(rng.uniform(7, 45), rng.uniform(0.5, 5.4), rng.uniform(0.8, 3.0), rng.uniform(0.02, 0.055), rng.uniform(0.2, 0.55)) for _ in range(80)])
    F.fahnen(s, ax, [(rng.uniform(12, 30), rng.uniform(0.05, 1.3), rng.uniform(1.5, 5.0), rng.uniform(0.03, 0.09), rng.uniform(0.3, 0.7)) for _ in range(22)], (0.13, 0.12, 0.11))


def cockpit(F):
    """Fläche um die Scheiben. In der groben Fassung sind die Scheiben gemalt, in der feinen sind dort echte Öffnungen."""
    rumpf(F, 0)
    q = np.stack([F.y.ravel() * 0 + F.u.ravel(), F.v.ravel()], -1).astype(float)
    alle = np.min([in_vieleck(q, rund(E, mitte=i == 0)) for i, E in enumerate(ECKEN)], 0).reshape(F.u.shape).astype(f32)
    r = F.flaeche(alle - 0.075)
    F.fuge *= 1 - r
    F.niet *= 1 - r
    F.farbe(rgb(66, 71, 75), r)
    F.hoch *= 1 - r
    F.hoch += 0.012 * stufe(0.085, 0.065, alle)
    F.naht(alle - 0.085, 0.012)
    F.nieten((F.u + F.v) * 0.8, alle - 0.045, 0.07, 0.008, stark=0.7)
    F.farbe(rgb(150, 150, 144), r * stufe(0.05, 0.0, alle) * stufe(0.5, 0.7, rausch(F.x * 9, F.y * 9, F.z * 9)) * 0.4)
    glas = F.flaeche(alle)
    F.farbe(rgb(17, 18, 19), F.linie(alle - 0.008, 0.024))
    F.col += (rgb(34, 42, 47)[None, None] * (0.7 + 0.5 * stufe(0.7, 1.7, F.z))[..., None] - F.col) * glas[..., None]
    F.setze(glas, rau=0.07, met=0.75)
    # Scheibenwischer
    s = BUG - F.y
    for x0, s0, x1, s1 in ((0.56, 3.0, 0.72, 3.66),):
        l = math.hypot(x1 - x0, s1 - s0)
        tx, ty = (x1 - x0) / l, (s1 - s0) / l
        a, b = (F.ax - x0) * tx + (s - s0) * ty, -(F.ax - x0) * ty + (s - s0) * tx
        F.farbe(SCHWARZ, F.flaeche(np.maximum(np.abs(b) - 0.012, np.maximum(-a, a - l))))


# ---------- Tragflächen ----------
def fluegel(F, oben):
    x, y = F.ax, F.y
    le, te = vk(x).astype(f32), hk(x).astype(f32)
    tiefe = le - te
    c = (le - y) / tiefe
    F.farbe(GRAU if oben else UNTEN, 1.0)
    # Rippen quer zum Holm, innen gerade; Holme und Bleche entlang
    q = x * 0.83 + (9.6 - y) * 0.557
    lage = np.where(x > 3.4, q, x + 60)
    fest = c < 0.75
    rip = 1.42
    i = np.floor(lage / rip)
    j = np.searchsorted([0.13, 0.36, 0.56, 0.75], c)
    F.col *= (1 + (zufall(i, j, 3 + oben) - 0.5) * 0.17 + (zufall(np.floor(x * 0.7), j, 8) - 0.5) * 0.05)[..., None]
    d = (lage % rip) - rip / 2
    F.naht(d, 0.016, fest)
    F.doppel(y * 1.2, d, wo=fest)
    F.nieten(y * 1.2, (lage % (rip / 3)) - rip / 6, 0.11, stark=0.3, wo=fest)
    for r in (0.13, 0.36, 0.56):
        F.naht((c - r) * tiefe, 0.017)
        F.doppel(x * 1.2, (c - r) * tiefe)
    for r in (0.2, 0.28, 0.43, 0.5, 0.63, 0.7):
        F.nieten(x * 1.2, (c - r) * tiefe, 0.11, stark=0.3)
    F.hoch += fest * 0.0026 * np.cos(lage / (rip / 3) * 2 * math.pi)
    # Vorderkante: glatter, vom Regen abgeschliffen, in Stücke geteilt
    v = F.flaeche((c - 0.06) * tiefe)
    F.farbe(rgb(74, 80, 86), v * 0.7)
    F.naht((c - 0.06) * tiefe, 0.018)
    F.naht(x % 1.9 - 0.95, 0.018, c < 0.06)
    F.farbe(rgb(142, 146, 146), stufe(0.022, 0.0, c) * stufe(0.42, 0.7, rausch(x * 7, y * 7, F.z * 7)) * 0.75)
    # große Landeklappen: innen und außen, dazwischen festes Stück hinter dem inneren Triebwerk
    kl = 0.77 if oben else 0.72
    for a, b in ((1.75, 9.1), (12.2, 18.2)):
        w = (x > a) & (x < b)
        F.naht((c - kl) * tiefe, 0.06, w)
        F.farbe(rgb(20, 21, 22), F.linie((c - kl) * tiefe, 0.045) * w * 0.9)
        F.farbe(rgb(138, 143, 146), F.linie((c - kl) * tiefe - 0.07, 0.035) * w * 0.45)
        for r in (a, b):
            F.naht(x - r, 0.05, c > kl - 0.01)
        F.col *= (1 - 0.05 * (w & (c > kl)))[..., None]
        for r in np.arange(a + 0.7, b, 0.72):
            F.nieten(y, x - r, 0.11, wo=c > kl + 0.03, stark=0.4)
        for r in np.linspace(a + 0.5, b - 0.5, 5):              # Schienen
            F.farbe(SCHWARZ, F.flaeche(np.maximum(np.abs(x - r) - 0.07, np.abs((c - kl) * tiefe) - 0.24)) * 0.7)
    # außen das ehemalige Querruder, heute fest
    F.naht((c - 0.8) * tiefe, 0.022, (x > 18.4) & (x < 27.3))
    F.naht(x - 27.35, 0.03)
    F.farbe(rgb(110, 116, 120), F.flaeche(27.35 - x) * 0.6)
    rng = np.random.default_rng(5 + oben)
    if oben:
        # sieben Störklappen je Seite vor den äußeren Landeklappen
        for k in range(7):
            m = 11.5 + 1.02 * k
            d = np.maximum(np.abs(x - m) - 0.47, np.abs(c - 0.695) * tiefe - 0.055 * tiefe)
            F.naht(d, 0.032)
            F.nieten(x, d + 0.05, 0.11, wo=d < 0, stark=0.5)
            F.col *= (1 + rng.uniform(-0.07, 0.07) * F.flaeche(d))[..., None]
        # Wirbelbleche: schräg gestellte Reihen, die den Luftstrom am Flügel halten
        for c0, x0, x1 in ((0.3, 13.5, 27.0), (0.44, 19.0, 27.0)):
            k = np.floor((x - x0) / 0.3)
            u = (x - x0) % 0.3 - 0.15
            schr = np.where(k % 2 == 0, 0.35, -0.35)
            l = (c - c0) * tiefe
            t = F.linie(u - l * schr, 0.022) * (np.abs(l) < 0.1) * (x > x0) * (x < x1)
            F.farbe(rgb(46, 49, 52), t * 0.9)
            F.hoch += 0.03 * t
        for r in (4.6, 8.6, 14.8, 20.2, 25.4):
            F.rund(x, (c - 0.42) * tiefe, r, 0, 0.14, rgb(108, 112, 114))
            F.rund(x, (c - 0.42) * tiefe, r, 0, 0.07, ROT)
        # Trittstreifen
        for r in (0.17, 0.6):
            F.farbe(TINTE, F.linie((c - r) * tiefe, 0.04) * (x > 2.0) * (x < 17) * (x % 0.62 < 0.4) * 0.5)
        lin = np.maximum(np.abs(x - 2.5) - 0.7, np.abs((c - 0.38) * tiefe) - 1.6)
        F.farbe(rgb(66, 70, 73), F.flaeche(lin) * (0.7 + 0.3 * rausch(x * 5, y * 5, y * 0)))
        F.setze(F.flaeche(lin), rau=0.9)
    else:
        for r in (3.0, 5.2, 7.7, 13.8, 16.2, 19.6, 25.0, 26.4):     # Tankdeckel und Ablässe
            F.deckel(x, (c - 0.33) * tiefe, r, 0, 0.62, 0.42, r=0.2, ton=rng.choice([-0.07, 0.06]))
        for r in (6.4, 15.2, 21.9):
            F.rund(x, (c - 0.5) * tiefe, r, 0, 0.09, rgb(160, 164, 164))
            F.rund(x, (c - 0.5) * tiefe, r, 0, 0.035, SCHWARZ)
        # Landescheinwerfer in der Unterseite
        d = np.hypot(x - 13.0, (c - 0.1) * tiefe) - 0.13
        F.farbe(rgb(190, 194, 190), F.flaeche(d))
        F.setze(F.flaeche(d), rau=0.15, met=0.4)
        F.naht(d - 0.02, 0.02)
    for r in (2.7, 4.0, 6.6, 9.8, 11.6, 14.1, 17.1, 19.3, 21.0, 22.6, 24.4, 26.0):
        k = rng.choice([0.22, 0.47, 0.64])
        F.deckel(x, (c - k) * tiefe, r, 0, rng.uniform(0.35, 0.65), rng.uniform(0.25, 0.45), r=0.1, ton=rng.choice([-0.07, 0.06]))
    flicken(F, x, c * tiefe, 40, (2, 27, 0.6, 5.5), 60 + oben)
    altern(F, F.x, y, y * 0, 12 + oben)
    # Ruß hinter den Triebwerken: unten kräftig, oben ein Hauch an der Hinterkante
    for k, x0 in enumerate(PYLONE):
        for e in (-DOPPEL, DOPPEL):
            b = np.exp(-(np.abs(x - x0 - e) / 0.62) ** 2.2)
            hinten = stufe(0.72, 1.0, c) * 0.45 if oben else stufe(0.12, 0.6, c) * 0.8
            r = rausch(x * 7, y * 0.6, x * 0 + k + 3 * oben, 3)
            F.farbe(RUSS, b * hinten * (0.35 + 0.95 * r))
    F.fahnen(-y + x * 0.0, x, [(-rng.uniform(-13, 7), rng.uniform(1.8, 27), rng.uniform(0.6, 2.6), rng.uniform(0.02, 0.055), rng.uniform(0.2, 0.55)) for _ in range(90)], (0.16, 0.15, 0.14))
    F.farbe(rgb(116, 118, 116), stufe(0.975, 1.0, c) * rausch(x * 8, y * 8, x * 0) * 0.7)


def flosse(F, seite):
    y, z = F.y, F.z
    s = BUG - y
    le = np.interp(z, (1.85, 2.0, 2.25, 2.6, 8.3, 8.72), (36.3, 37.2, 38.1, 38.75, 43.86, 44.9)).astype(f32)
    te = np.interp(z, (1.4, 8.3), (46.36, 47.18)).astype(f32)
    c = (s - le) / (te - le)
    rud = np.interp(z, (2.25, 8.3), (45.15, 46.35)).astype(f32)
    zs = [2.9, 3.75, 4.6, 5.45, 6.3, 7.15, 7.95]
    j = (s > rud) * 9 + np.searchsorted([0.1, 0.3, 0.52, 0.72], c)
    F.col *= (1 + (zufall(np.searchsorted(zs, z), j, 21 + seite) - 0.5) * 0.16)[..., None]
    fest = (s < rud) | (z < 2.25)
    for q in zs:
        F.naht(z - q, 0.016)
        F.doppel(s, z - q)
    F.nieten(s, (z % 0.425) - 0.21, 0.11, stark=0.3)
    for q in (0.1, 0.3, 0.52, 0.72):
        F.naht((c - q) * (te - le), 0.016, fest & (z > 2))
        F.doppel(z * 1.2, (c - q) * (te - le), wo=fest & (z > 2))
    F.farbe(rgb(142, 146, 146), stufe(0.03, 0.0, c) * stufe(0.42, 0.7, rausch(y * 7, z * 7, y * 0)) * 0.7)
    # schmales Seitenruder
    r = (z > 2.25) & (z < 8.3)
    F.naht(s - rud, 0.06, r)
    F.farbe(rgb(138, 143, 146), F.linie(s - rud - 0.06, 0.035) * r * 0.4)
    for q in (2.25, 8.3):
        F.naht(z - q, 0.045, s > rud - 0.02)
    for q in (3.0, 4.4, 5.8, 7.2):
        F.farbe(SCHWARZ, F.flaeche(np.maximum(np.abs(z - q) - 0.06, np.abs(s - rud) - 0.17)) * 0.7)
    # Kappe aus Kunststoff, dunkles Band, Kennung
    F.farbe(rgb(66, 70, 74), F.flaeche(8.28 - z) * 0.85)
    F.naht(z - 8.28, 0.02)
    band = np.abs(z - 7.55) - 0.27
    F.farbe(rgb(168, 98, 40), F.flaeche(band) * 0.88)
    F.farbe(rgb(34, 36, 38), F.linie(band, 0.07) * 0.9)
    a = y * seite
    o = lambda q: (BUG - q) * seite
    F.schrift('207', a, z, o(43.5), 5.35, 0.95, TINTE, 0.85)
    F.schrift('FF', a, z, o(43.7), 6.55, 0.5, TINTE, 0.0)
    F.schrift('NO STEP', a, z, o(40.6), 2.62, 0.1, TINTE, 0.75)
    zeilen(F, a, z, o(42.0), 3.4, 4, 0.035, 0.5)
    for q, h in ((41.4, 3.3), (43.2, 4.2), (44.6, 6.8), (43.0, 2.5)):
        F.deckel(s, z, q, h, 0.5, 0.34, ton=0.06 if seite > 0 else -0.06)
    # Leuchtstreifen
    d = np.maximum(np.abs(s - 42.3) - 0.5, np.abs(z - 2.35) - 0.045)
    F.farbe(STREIF, F.flaeche(d))
    flicken(F, s, z, 9, (39, 46, 2.4, 7), 80 + seite)
    altern(F, F.x, y, z, 21 + seite)
    F.col *= (1 - 0.2 * np.clip(rausch(s * 5, z * 0.35, y * 0 + 4, 3) - 0.5, 0, 1))[..., None]
    rng = np.random.default_rng(50 + seite)
    F.fahnen(s, z, [(rng.uniform(39, 46), rng.uniform(2.0, 8.2), rng.uniform(0.6, 2.0), rng.uniform(0.02, 0.05), rng.uniform(0.2, 0.45)) for _ in range(26)])


def hoehe(F, oben):
    x, s = F.ax, BUG - F.y
    le = np.interp(x, (0.6, 7.2, 7.92), (40.0, 45.65, 46.6)).astype(f32)
    te = np.interp(x, (0.6, 7.2, 7.92), (46.15, 47.48, 47.45)).astype(f32)
    tiefe = te - le
    c = (s - le) / tiefe
    F.farbe(GRAU if oben else UNTEN, 1.0)
    rippen = np.array([1.9, 3.0, 4.1, 5.2, 6.3, 7.2])
    ge = 0.74
    F.col *= (1 + (zufall(np.searchsorted(rippen, x), np.searchsorted([0.12, 0.42], c) + 3 * (c > ge), 31 + oben) - 0.5) * 0.16)[..., None]
    for r in rippen:
        F.naht(x - r, 0.016, c < ge)
        F.doppel(s, x - r, wo=c < ge)
    F.nieten(s, (x % 0.4) - 0.2, 0.11, stark=0.3)
    for q in (0.12, 0.42):
        F.naht((c - q) * tiefe, 0.016)
        F.doppel(x * 1.2, (c - q) * tiefe)
    F.farbe(rgb(142, 146, 146), stufe(0.03, 0.0, c) * stufe(0.42, 0.7, rausch(x * 7, s * 7, x * 0)) * 0.7)
    ru = (x > 1.3) & (x < 7.5)
    F.naht((c - ge) * tiefe, 0.055, ru)
    F.farbe(rgb(138, 143, 146), F.linie((c - ge) * tiefe - 0.055, 0.035) * ru * 0.4)
    for r in (1.3, 7.5):
        F.naht(x - r, 0.045, c > ge)
    for r in (2.0, 3.8, 5.6, 7.0):
        F.farbe(SCHWARZ, F.flaeche(np.maximum(np.abs(x - r) - 0.06, np.abs((c - ge) * tiefe) - 0.16)) * 0.65)
    F.deckel(x, (c - 0.9) * tiefe, 3.4, 0, 2.2, 0.28, r=0.02, schrauben=False, fuge=0.022, wo=c > 0.78)
    altern(F, F.x, F.y, F.y * 0, 40 + oben)
    rng = np.random.default_rng(41 + oben)
    F.fahnen(s, x, [(rng.uniform(40.5, 46.5), rng.uniform(1, 7.6), rng.uniform(0.5, 1.8), rng.uniform(0.02, 0.05), rng.uniform(0.2, 0.45)) for _ in range(24)])


# ---------- Triebwerke ----------
def haube(F):
    d, v = F.u, F.v
    um = np.abs(v)
    F.farbe(GRAU * 1.03, 1.0)
    F.col *= (1 + (zufall(np.searchsorted([0.42, 0.98, 1.72], d), np.floor((v + 2.7) / 0.9), 40) - 0.5) * 0.17)[..., None]
    for q in (0.42, 0.98, 1.72, 2.2):
        F.naht(d - q, 0.02)
        F.doppel(v, d - q)
    F.nieten(v, (d % 0.3) - 0.15, 0.1, stark=0.3)
    for q in (0.75, 1.65, 2.62):
        F.naht(um - q, 0.018, d > 0.42)
        F.doppel(d, um - q, wo=d > 0.42)
        for r in np.arange(0.62, 2.2, 0.42):
            F.farbe(rgb(170, 172, 170), F.flaeche(np.maximum(np.abs(d - r) - 0.05, np.abs(um - q) - 0.026)) * 0.8)     # Verschlüsse
    # blanke Lippe, dahinter die Reihe der Zusatzluftklappen
    F.farbe(rgb(150, 151, 148), F.flaeche(d - 0.24) * 0.9)
    F.setze(F.flaeche(d - 0.24), rau=0.36, met=0.6)
    F.naht(d - 0.25, 0.02)
    k = (v + 3) % 0.44 - 0.22
    kl = np.maximum(np.abs(k) - 0.17, np.abs(d - 0.7) - 0.15)
    F.farbe(rgb(68, 73, 78), F.flaeche(kl) * 0.6)
    F.naht(kl, 0.018)
    F.deckel(d, v, 1.36, 0.35, 0.5, 0.5, ton=0.07)
    F.deckel(d, v, 1.36, -1.2, 0.42, 0.42, ton=-0.07)
    F.farbe(RUSS, stufe(2.05, 2.25, d) * 0.5)
    r = rausch(d * 0.9, v * 6, v * 0, 3)
    F.col *= (1 - 0.35 * np.clip(r - 0.42, 0, 1))[..., None]
    rng = np.random.default_rng(77)
    F.fahnen(d, v, [(rng.uniform(0.3, 2.0), rng.uniform(-2.6, 2.6), rng.uniform(0.4, 1.4), rng.uniform(0.02, 0.05), rng.uniform(0.3, 0.7)) for _ in range(34)], (0.13, 0.12, 0.11))


def kern(F):
    d, v = F.u, F.v
    F.farbe(GRAU * 0.95, 1.0)
    # hinten blankes, hitzeverfärbtes Blech
    h = stufe(1.5, 2.6, d)
    r = rausch(d * 1.2, v * 5, v * 0, 3)
    t = np.clip((d - 1.5) / 1.9, 0, 1)
    c = np.stack([np.interp(t, (0, 0.35, 0.7, 1), q) for q in ((118, 132, 112, 74), (114, 118, 96, 66), (108, 100, 88, 62))], -1).astype(f32) / 255
    F.col += (c * (0.7 + 0.6 * r)[..., None] - F.col) * h[..., None]
    F.setze(h, rau=0.42, met=0.55)
    for q in (0.72, 1.5, 2.3, 2.95):
        F.naht(d - q, 0.02)
        F.doppel(v, d - q)
    for q in (0.6, 1.5):
        F.naht(np.abs(v) - q, 0.016, d < 2.4)
        F.doppel(d, np.abs(v) - q, wo=d < 2.4)
    F.deckel(d, v, 1.1, 0.0, 0.5, 0.5, ton=0.08)
    F.farbe(RUSS, (stufe(2.4, 3.4, d) * 0.55 + 0.25) * (0.3 + r))
    rng = np.random.default_rng(78)
    F.fahnen(d, v, [(rng.uniform(0.2, 2.4), rng.uniform(-1.9, 1.9), rng.uniform(0.5, 1.4), rng.uniform(0.03, 0.07), rng.uniform(0.4, 0.8)) for _ in range(26)], (0.11, 0.1, 0.09))


def pylon(F):
    u, v = F.u, F.v
    F.farbe(GRAU, 1.0)
    for q in (2.4, 1.1, -0.3, -1.7, -2.8):
        F.naht(u - q - v * 0.4, 0.018)
        F.doppel(v, u - q - v * 0.4)
    F.naht(v + 0.72, 0.018)
    F.doppel(u, v + 0.72)
    F.deckel(u, v, 0.4, -1.05, 0.6, 0.34, ton=0.07)
    F.deckel(u, v, -1.2, -0.45, 0.6, 0.3, ton=-0.06)
    r = rausch(u * 0.8, v * 6, v * 0, 3)
    F.col *= (1 - 0.35 * np.clip(r - 0.42, 0, 1))[..., None]
    F.farbe(RUSS, stufe(0.4, -2.6, u) * 0.6 * (0.3 + r))


def tank(F):
    d, v = F.u, F.v
    F.farbe(GRAU, 1.0)
    F.farbe(UNTEN, stufe(-0.1, 0.5, np.abs(v) - 0.76) * 0.0)
    for q in (0.9, 2.2, 3.5, 4.7):
        F.naht(d - q, 0.02)
        F.doppel(v, d - q)
    F.naht(np.abs(v) - 0.76, 0.016)
    F.doppel(d, np.abs(v) - 0.76)
    F.col *= (1 + (zufall(np.searchsorted([0.9, 2.2, 3.5, 4.7], d), np.abs(v) > 0.76, 60) - 0.5) * 0.15)[..., None]
    F.farbe(rgb(142, 146, 146), stufe(0.5, 0.0, d) * rausch(F.x * 7, F.y * 7, F.z * 7) * 0.8)
    altern(F, F.x, F.y, F.z, 70)
    rng = np.random.default_rng(88)
    F.fahnen(d, v, [(rng.uniform(0.5, 4.8), rng.uniform(-1.4, 1.4), rng.uniform(0.6, 2), rng.uniform(0.02, 0.05), rng.uniform(0.25, 0.5)) for _ in range(20)])


def fan(F):
    r = np.hypot(F.u, F.v)
    F.farbe(rgb(13, 14, 15), 1.0)
    F.setze(np.ones_like(r), rau=0.7, met=0.2)
    # in der groben Fassung sind die Schaufeln gemalt
    w = np.arctan2(F.u, F.v) + r * 0.5
    k = (w / (2 * math.pi) * 19) % 1
    F.farbe(rgb(92, 95, 98), (k < 0.62) * (0.35 + 0.65 * k / 0.62) * (r > 0.17) * stufe(0.665, 0.64, r) * 0.85)
    F.farbe(rgb(120, 122, 122), F.flaeche(r - 0.18))


def bauch_innen(F):
    """Bombenschacht: heller Anstrich, Nieten, Schmutz"""
    a, b = F.u, F.v
    F.farbe(WEISS, 1.0)
    F.setze(np.ones_like(a), rau=0.6, met=0.0)
    n = rausch(F.x * 2, F.y * 2, F.z * 2, 3)
    F.col *= (0.84 + 0.32 * n)[..., None]
    F.naht((a + 0.3) % 0.92 - 0.46, 0.022)
    F.doppel(b, (a + 0.3) % 0.92 - 0.46, 0.12)
    F.naht((b + 5.2) % 0.8 - 0.4, 0.02, 1, 0.7)
    rng = np.random.default_rng(5)
    if F.name in ('wand', 'schott'):
        for _ in range(18):
            F.deckel(a, b, rng.uniform(a.min(), a.max()), rng.uniform(-1.3, 0.6), rng.uniform(0.2, 0.5), rng.uniform(0.18, 0.36), r=0.04, ton=rng.uniform(-0.25, 0.05))
    F.farbe(rgb(110, 98, 78), stufe(0.55, 0.75, n) * 0.35)
    if F.name == 'schott':
        F.farbe(rgb(196, 150, 40), F.flaeche(np.abs(F.z + 1.25) - 0.1) * ((a + b) % 0.36 < 0.18) * 0.85)


def tor(F, aussen):
    x, s = F.ax, BUG - F.y
    if aussen:
        F.farbe(UNTEN, 1.0)
        F.col *= (1 + (zufall(np.floor((s - SCHACHT_S[0]) / 2.15), x > 0.6, 9) - 0.5) * 0.14)[..., None]
        for q in (2.15, 4.3, 6.45):
            F.naht(s - SCHACHT_S[0] - q, 0.02)
            F.doppel(x, s - SCHACHT_S[0] - q)
        F.naht(x - 0.62, 0.016)
        F.doppel(s, x - 0.62)
        F.nieten(x, (s % 0.54) - 0.27, 0.11, stark=0.35)
        F.farbe(SCHWARZ, F.flaeche(x - 0.035) * 0.85)
        altern(F, x, F.y, F.z, 90)
        F.farbe(rgb(70, 66, 60), 0.1 + 0.5 * np.clip(rausch(s * 0.4, x * 5, x * 0, 3) - 0.38, 0, 1))
        rng = np.random.default_rng(91)
        F.fahnen(s, x, [(rng.uniform(15.5, 23), rng.uniform(0.05, 1.15), rng.uniform(1.0, 3.5), rng.uniform(0.03, 0.08), rng.uniform(0.3, 0.6)) for _ in range(16)], (0.13, 0.12, 0.11))
        return
    bauch_innen(F)
    for q in np.arange(SCHACHT_S[0] + 0.98, SCHACHT_S[1], 1.12):
        for m in (0.32, 0.86):
            d = ht.smax(np.abs(x - m) - 0.19, np.abs(s - q) - 0.36, r=0.1)
            F.farbe(rgb(136, 141, 138), F.flaeche(d))
            F.naht(d, 0.026)
            F.hoch -= 0.015 * F.flaeche(d)
    F.farbe(rgb(170, 44, 36), F.flaeche(x - 0.06) * 0.85)


# ---------- Cockpit ----------
DUNKEL = 0.62      # das Spiel wirft keinen Schatten ins Innere: gleich dunkler malen


def uhr(F, a, b, ca, cb, r, zeiger=0.7, rand=rgb(120, 124, 124)):
    """rundes Instrument: schwarzes Blatt, Skala, Zeiger"""
    d, w = np.hypot(a - ca, b - cb), np.arctan2(a - ca, b - cb)
    F.farbe(rand, F.flaeche(d - r))
    F.farbe(rgb(12, 13, 14), F.flaeche(d - r * 0.88))
    F.farbe(rgb(214, 216, 208), F.flaeche(np.abs(d - r * 0.72) - r * 0.08) * ((w / (math.pi / 6)) % 1 < 0.35) * 0.9)
    q = (a - ca) * math.sin(zeiger) + (b - cb) * math.cos(zeiger)
    p = (a - ca) * math.cos(zeiger) - (b - cb) * math.sin(zeiger)
    F.farbe(rgb(232, 232, 222), F.flaeche(np.maximum(np.abs(p) - r * 0.07, np.maximum(-q - r * 0.1, q - r * 0.62))))


def schirm(F, a, b, ca, cb, w, h, farbe, saat):
    d = np.maximum(np.abs(a - ca) - w / 2, np.abs(b - cb) - h / 2)
    F.farbe(rgb(28, 30, 31), F.flaeche(d - 0.02))
    F.farbe(np.asarray(farbe) * 0.28, F.flaeche(d))
    p = rausch((a - ca) * 26, (b - cb) * 26, a * 0 + saat, 2)
    F.farbe(farbe, F.flaeche(d + 0.008) * ((p > 0.56) * 0.75 + F.linie((b - cb) - 0.2 * (a - ca), 0.008) * 0.9))


def tafel(F):
    """Instrumentenbrett: links und rechts Fluglage, Kompass und Bildschirm, in der Mitte acht Spalten für acht Triebwerke"""
    a, b = F.u, F.v
    F.farbe(rgb(62, 66, 67), 1.0)
    F.setze(np.ones_like(a), rau=0.6, met=0.0)
    rng = np.random.default_rng(3)
    for sg in (-1, 1):
        schirm(F, a, b, sg * 0.72, 0.84, 0.25, 0.21, rgb(96, 206, 118), 2 + sg)
        d = np.hypot(a - sg * 0.72, b - 0.6)
        F.farbe(rgb(130, 134, 134), F.flaeche(d - 0.1))
        F.farbe(rgb(70, 118, 170), F.flaeche(d - 0.085) * (b > 0.6 + 0.1 * (a - sg * 0.72)))
        F.farbe(rgb(110, 74, 44), F.flaeche(d - 0.085) * (b <= 0.6 + 0.1 * (a - sg * 0.72)))
        F.farbe(rgb(240, 240, 230), F.flaeche(np.maximum(np.abs(b - 0.6) - 0.006, np.abs(a - sg * 0.72) - 0.05)))
        for x, y in ((0.47, 0.9), (0.47, 0.74), (0.47, 0.58), (0.97, 0.9), (0.97, 0.74), (0.97, 0.58), (0.6, 0.45), (0.84, 0.45), (1.1, 0.8), (1.1, 0.64)):
            uhr(F, a, b, sg * x, y, 0.062, rng.uniform(-2.4, 2.4))
    for i in range(8):
        for j in range(5):
            uhr(F, a, b, (i - 3.5) * 0.082, 0.95 - j * 0.092, 0.036, rng.uniform(0.2, 1.2))
    for i in range(16):
        F.farbe(rgb(200, 60, 40) if i % 5 == 0 else rgb(206, 170, 60), F.flaeche(np.maximum(np.abs(a - (i - 7.5) * 0.05) - 0.012, np.abs(b - 0.445) - 0.009)) * 0.9)
    F.col *= 0.95


def schalter(F, a, b, na, nb, farbe=rgb(38, 41, 42)):
    """Bedienfeld: Gehäuse mit Reihen von Schaltern, Knöpfen und kleinen Anzeigen"""
    F.farbe(farbe, 1.0)
    F.setze(np.ones_like(a), rau=0.6, met=0.0)
    ia, ib = np.floor(a / na), np.floor(b / nb)
    da, db = (a / na % 1 - 0.5) * na, (b / nb % 1 - 0.5) * nb
    z = zufall(ia, ib, 4)
    F.naht(np.maximum(np.abs((a / (na * 4) % 1 - 0.5) * na * 4) - na * 1.92, np.abs((b / (nb * 3) % 1 - 0.5) * nb * 3) - nb * 1.42), 0.012)
    d = np.hypot(da, db)
    F.farbe(rgb(176, 180, 178), F.flaeche(d - min(na, nb) * 0.17) * (z < 0.55))
    F.farbe(rgb(16, 17, 18), F.flaeche(d - min(na, nb) * 0.3) * (z > 0.8))
    F.farbe(rgb(206, 208, 200), F.flaeche(np.maximum(np.abs(da) - na * 0.3, np.abs(db - nb * 0.38) - nb * 0.05)) * 0.7)
    F.farbe(rgb(190, 58, 40), F.flaeche(d - min(na, nb) * 0.2) * (z > 0.955))
    F.farbe(rgb(90, 190, 110), F.flaeche(np.maximum(np.abs(da) - na * 0.32, np.abs(db) - nb * 0.2)) * (np.abs(z - 0.72) < 0.03))


def innenraum(F):
    n = F.name
    a, b = F.u, F.v
    nur = rausch(F.x * 6, F.y * 6, F.z * 6, 3)
    if n == 'tafel':
        tafel(F)
    elif n in ('konsole', 'dachtafel'):
        schalter(F, a, b, 0.05, 0.055)
        if n == 'konsole':
            F.farbe(rgb(24, 26, 27), F.flaeche(np.maximum(np.abs(a) - 0.19, np.abs(b + 0.2) - 0.17)))
            for k in range(8):
                F.farbe(rgb(90, 94, 94), F.linie(a - (k - 3.5) * 0.042 - 0.004, 0.008) * (np.abs(b + 0.2) < 0.15))
    elif n == 'konsole2':
        schalter(F, a, b, 0.075, 0.08, rgb(52, 56, 56))
    elif n in ('liner', 'liner2'):
        F.farbe(rgb(104, 114, 104), 1.0)
        F.setze(np.ones_like(a), rau=0.85, met=0.0)
        F.farbe(rgb(80, 88, 80), F.linie((a + 0.1) % 0.42 - 0.21, 0.07))
        F.naht((b + 0.2) % 0.4 - 0.2, 0.02)
        F.nieten(b, (a + 0.1) % 0.42 - 0.27, 0.1)
    elif n == 'rueckwand':
        F.farbe(rgb(86, 95, 88), 1.0)
        F.setze(np.ones_like(a), rau=0.85, met=0.0)
        d = F.deckel(a, b, 0.0, 0.62, 0.62, 1.3, r=0.12, ton=-0.25, fuge=0.04)
        for q in (0.72, 1.02):
            F.farbe(rgb(44, 48, 48), F.flaeche(np.maximum(np.abs(F.ax - q) - 0.12, np.abs(b - 0.8) - 0.32)) * (d > 0))
            F.farbe(rgb(190, 192, 184), F.flaeche(np.maximum(np.abs(F.ax - q) - 0.07, np.abs((b - 0.8) % 0.16 - 0.08) - 0.018)) * (np.abs(b - 0.8) < 0.3) * 0.7)
    elif n == 'weste':
        F.farbe(rgb(74, 82, 62), 1.0)
        F.setze(np.ones_like(a), rau=0.95, met=0.0)
        w = np.abs((a / 0.72) % 1 - 0.5) * 2
        for q in (0.3, 0.62):
            F.farbe(rgb(44, 48, 40), F.linie((w - q) * 0.36, 0.035))
        F.farbe(rgb(120, 122, 112), F.linie(b - 0.84, 0.035) + F.linie(b - 1.03, 0.03))
        F.farbe(rgb(170, 176, 170), F.flaeche(np.maximum(np.abs((w - 0.3) * 0.36) - 0.022, np.abs(b - 0.93) - 0.02)))
    elif n == 'anzug':
        F.farbe(rgb(94, 102, 76), 1.0)
        F.setze(np.ones_like(a), rau=0.95, met=0.0)
    elif n == 'helm':
        # vorn das dunkle Visier, oben ein heller Streifen
        F.farbe(rgb(178, 180, 174), 1.0)
        F.setze(np.ones_like(a), rau=0.35, met=0.0)
        m = F.y - (BUG - 4.72 - 0.07)
        v = F.flaeche(np.maximum(0.02 - m + 9 * (F.z - HELM_Z) ** 2, np.abs(F.z - HELM_Z + 0.005) - 0.085))
        F.farbe(rgb(14, 15, 17), v)
        F.setze(v, rau=0.08, met=0.6)
        F.farbe(rgb(168, 98, 40), F.linie(F.ax - 0.7, 0.05) * (F.z > HELM_Z + 0.06) * 0.9)
    else:
        c, rau, met = {'boden': (rgb(58, 62, 60), 0.9, 0.0), 'blende': (rgb(22, 23, 24), 0.95, 0.0), 'grau': (rgb(96, 101, 102), 0.6, 0.2), 'griff': (rgb(26, 27, 28), 0.7, 0.0), 'sitz': (rgb(72, 76, 72), 0.8, 0.1),
                       'kissen': (rgb(104, 40, 32), 0.95, 0.0), 'rahmen': (rgb(46, 49, 51), 0.7, 0.0)}[n]
        F.farbe(c, 1.0)
        F.setze(np.ones_like(a), rau=rau, met=met)
        if n == 'sitz':
            F.naht((b + 0.3) % 0.2 - 0.1, 0.02)
    F.col *= (0.84 + 0.32 * nur)[..., None] * DUNKEL


EINFACH = {   # Farbe, Rauheit, Metall, Streuung
    'einlauf': (rgb(120, 125, 128), 0.55, 0.0, 0.3), 'schaufel': (rgb(116, 119, 122), 0.38, 0.6, 0.4), 'nabe': (rgb(112, 115, 117), 0.45, 0.3, 0.3), 'spalt': (rgb(14, 15, 16), 0.9, 0.0, 0.2),
    'heiss': (rgb(52, 44, 38), 0.6, 0.4, 0.8), 'heiss2': (rgb(20, 17, 15), 0.8, 0.2, 0.5), 'kante': (GRAU * 0.9, 0.5, 0.05, 0.3), 'spant': (WEISS * 0.86, 0.6, 0.0, 0.2), 'torK': (WEISS * 0.8, 0.6, 0.0, 0.2),
    'traeger': (rgb(120, 128, 134), 0.5, 0.35, 0.3), 'metall': (rgb(142, 145, 146), 0.35, 0.75, 0.3), 'leitung': (rgb(186, 152, 58), 0.55, 0.0, 0.3), 'geraet': (rgb(74, 82, 78), 0.6, 0.1, 0.3),
    'beule': (GRAU * 0.93, 0.55, 0.05, 0.2), 'kappe': (rgb(70, 74, 77), 0.5, 0.0, 0.2), 'antenne': (rgb(52, 56, 59), 0.95, 0.0, 0.1), 'dunkel': (rgb(38, 41, 43), 0.8, 0.1, 0.3), 'schwarz': (rgb(8, 8, 9), 0.95, 0.0, 0.0),
    'strebe': (GRAU * 0.92, 0.56, 0.05, 0.25), 'wanne': (UNTEN * 0.96, 0.56, 0.05, 0.25), 'kuppel': (rgb(64, 68, 72), 0.5, 0.05, 0.2), 'kuppelglas': (rgb(26, 20, 18), 0.1, 0.8, 0.0),
}


def malen(m):
    for name in m.netz.felder:
        F = m.feld(name)
        F.farbe(GRAU, 1.0)
        F.setze(np.ones_like(F.u), rau=0.58, met=0.05)
        if name.startswith('rumpf'):
            rumpf(F, 1 if name[5] == 'R' else -1)
        elif name in ('fluegelO', 'fluegelU', 'hoeheO', 'hoeheU'):
            (fluegel if name[0] == 'f' else hoehe)(F, int(name[-1] == 'O'))
        elif name in ('flosseR', 'flosseL'):
            flosse(F, 1 if name[-1] == 'R' else -1)
        elif name in ('cockpit', 'haube', 'kern', 'pylon', 'tank', 'fan'):
            globals()[name](F)
        elif name in ('wand', 'schott', 'decke'):
            bauch_innen(F)
        elif name in ('torA', 'torI'):
            tor(F, name == 'torA')
        elif name in INNEN:
            innenraum(F)
        else:
            c, rau, met, streu = EINFACH[name]
            F.farbe(c, 1.0)
            F.setze(np.ones_like(F.u), rau=rau, met=met)
            F.col *= (1 - streu / 2 + streu * rausch(F.x * 4, F.y * 4, F.z * 4))[..., None]
            if name == 'spant':
                quer = F.u.max() - F.u.min() < F.v.max() - F.v.min()
                d = np.hypot((F.v % 0.42) - 0.21, F.u) if quer else np.hypot((F.u % 0.42) - 0.21, F.v)
                F.farbe(rgb(60, 63, 62), F.flaeche(d - 0.036))
            elif name == 'geraet':
                F.deckel(F.u, F.v, 0, 0, 0.42, 0.36, r=0.03, ton=0.15)
                F.farbe(rgb(190, 196, 192), F.flaeche(np.maximum(np.abs(F.u) - 0.12, np.abs(F.v - 0.08) - 0.045)) * 0.7)
            elif name == 'einlauf':
                F.col *= (0.3 + 0.7 * stufe(0.8, 0.1, F.u))[..., None]
                F.farbe(rgb(150, 151, 148), F.flaeche(F.u - 0.06) * 0.9)
            elif name == 'schaufel':
                F.col *= (0.45 + 0.55 * stufe(-0.06, 0.05, F.v))[..., None]
                F.farbe(rgb(168, 170, 170), F.flaeche(0.036 - F.v) * 0.5)
            elif name == 'strebe':
                F.naht(F.u % 1.2 - 0.6, 0.02)
                F.farbe(RUSS, 0.35 * rausch(F.x * 3, F.y * 0.6, F.z * 6))
            elif name == 'wanne':
                F.naht(F.v, 0.025)
                d = np.maximum(np.abs(F.v) - 0.24, np.abs(F.u - 1.35) - 0.95)
                F.naht(d, 0.028)
                altern(F, F.x, F.y, F.z, 97)
            elif name == 'kuppel':
                F.naht(F.y - KUPPEL[1] + 0.25, 0.02)
                F.nieten(F.v, F.y - KUPPEL[1] + 0.3, 0.09)
                F.naht(F.y - KUPPEL[1] - 0.3, 0.016)
            elif name == 'kuppelglas':
                r = np.maximum(np.abs(F.u), np.abs(F.v))
                F.farbe(rgb(60, 64, 68), F.flaeche(0.2 - r))
                F.naht(r - 0.2, 0.014)
            elif name == 'beule':
                F.naht(F.u % 0.8 - 0.4, 0.016, 1, 0.6)


INNERE = ('wand', 'schott', 'decke', 'spant', 'traeger', 'leitung', 'geraet')
# Klappen (beim Backen nicht dabei), Kleinteile, die sich ein Feld teilen, und das Cockpit: ohne gebackene Schatten
OHNE_AO = ('torA', 'torI', 'torK', 'spant', 'traeger', 'leitung', 'geraet', 'metall', 'kante', 'antenne', 'dunkel', 'schwarz', 'kappe', 'fan', 'heiss', 'heiss2', 'schaufel', 'beule', 'kuppelglas', *INNEN)


def haut(netz, o, skin, N):
    """Bilder malen (falls nötig) und ans Material hängen; gemalt wird auf allen Teilen, gebacken ohne die Klappen"""
    ht.haut(netz, o, skin, N, ort=ORT, neu='BOMBER_NEU', bilder=BILDER, wer='Bomber', malen=malen, innere=INNERE, schatten=0.8, ohne_ao=OHNE_AO)
