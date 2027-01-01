"""Haut des Kampfhubschraubers (apache.py), selbst gemalt nach Fotos des AH-64D: mattes dunkles Oliv, Blechfelder mit Fugen und
Nieten, Klappen der Avionik-Backen mit Verschlüssen, Trittflächen, Ruß hinter den Auslässen, abgegriffene Kanten, Cockpit mit
Bildschirmen, Zieloptik, Waffen.

Rastern, Fugen, Schrift, Umgebungsverdeckung und Sichern kommen aus hercules_textur.py, hier steht nur, was wo hinkommt.
Ergebnis: drei Bilder in blender/apache/ (Farbe, Relief, Rauheit und Metall). Liegen sie schon da, nimmt build_heli sie; neu
malen: Umgebungsvariable HELI_NEU=1. Keine echten Abzeichen und Verbände: Nummern und Beschriftung sind erfunden.
"""
import math
import os
import numpy as np
import hercules_textur as ht
from hercules_textur import f32, rausch, rgb, smax, stufe, zufall
from apache import AUSSEN, HB, HINTEN, LAUF, LENK, MUENDUNG, POD, POD_L, ROHRE, ROHR_R, VB, VORN, haelfte, weg

ORT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'apache')
BILDER = ('haut', 'nor', 'arm')
OLIV = rgb(97, 101, 80)          # mattes Oliv der Heereshubschrauber
OLIV_H = rgb(112, 116, 94)      # von der Sonne ausgeblichen
OLIV_D = rgb(74, 77, 62)
TINTE = rgb(34, 36, 31)         # Beschriftung, dunkel und unauffällig
TRITT = rgb(48, 50, 45)         # Rutschschutz
STAUB = rgb(126, 114, 90)
RUSS = rgb(30, 29, 28)
STAHL = rgb(126, 126, 122)
WAFFE = rgb(56, 58, 58)
GELB = rgb(188, 154, 44)
GUMMI = rgb(30, 30, 30)
KABINE = rgb(104, 109, 108)        # Innenraum dunkelgrau
F_ = 0.009                      # Breite einer Fuge


# ---------- Bausteine ----------
def grund(F, saat, farbe=OLIV, streu=1.0, rau=0.62, met=0.04):
    """Grundton mit Flecken und Schlieren, oben ausgeblichen, unten staubig"""
    F.farbe(farbe, 1.0)
    F.setze(np.ones_like(F.u), rau=rau, met=met)
    n = rausch(F.x * 1.3, F.y * 1.3 + saat, F.z * 1.3, 4)
    m = rausch(F.x * 9, F.y * 9 + saat, F.z * 9, 3)
    F.col *= (1 + (0.5 * (n - 0.5) + 0.22 * (m - 0.5)) * streu)[..., None]
    F.rau += 0.22 * (n - 0.5) * streu
    nz = F.n[..., 2]
    F.farbe(OLIV_H, np.clip(nz, 0, 1) ** 2 * (0.25 + 0.6 * n) * 0.55 * streu)


def wetter(F, saat, staub=1.0):
    """Schlieren vom Regen an den Seiten, Staub und Spritzer unten"""
    nz = F.n[..., 2]
    seite = 1 - np.abs(nz)
    lauf = rausch(F.y * 14, F.z * 1.1, F.x * 0 + saat, 3)
    F.col *= (1 - 0.2 * np.clip(lauf - 0.5, 0, 1) * seite)[..., None]
    n = rausch(F.x * 5, F.y * 2.2, F.z * 5 + saat, 4)
    F.farbe(STAUB, stufe(0.05, -0.62, F.z) * (0.25 + 0.9 * np.clip(n - 0.35, 0, 1)) * 0.5 * staub)


def abrieb(F, d, breite=0.012, stark=0.8, saat=0):
    """blanke, abgegriffene Kante: d = Abstand zur Kante"""
    n = rausch(F.x * 16 + saat, F.y * 16, F.z * 16, 3)
    a = np.exp(-(d / breite) ** 2) * stufe(0.46, 0.68, n) * stark
    F.farbe(rgb(128, 126, 114), a)
    F.setze(a, rau=0.42, met=0.35)


def ton(F, a, saat, k=0.14):
    """Blechfelder verschieden hell: a = ganzzahlige Nummer je Feld"""
    F.col *= (1 + (zufall(a, a * 0 + saat) - 0.5) * k)[..., None]


def klappe(F, a, b, ca, cb, w, h, ton_=0.0, r=0.03, schloss=True, wo=1.0, unten=True):
    """Wartungsklappe: Fuge, Schrauben, unten Schnellverschlüsse, oben Scharnierband, ringsum etwas abgegriffen"""
    d = F.deckel(a, b, ca, cb, w, h, r=r, ton=ton_, wo=wo, fuge=F_ * 1.3, schrauben=not schloss)
    if schloss:
        k = max(2, int(round(w / 0.2)))
        for i in range(k):
            x = ca - w / 2 + w * (i + 0.5) / k
            q = np.maximum(np.abs(a - x) - 0.022, np.abs(b - (cb - h / 2 + 0.028 if unten else cb + h / 2 - 0.028)) - 0.011)
            F.farbe(OLIV_D * 0.8, F.flaeche(q - 0.004) * wo)
            F.farbe(STAHL, F.flaeche(q + 0.003) * wo * 0.8)
        F.naht(np.where(np.abs(a - ca) < w / 2 - 0.03, b - (cb + h / 2 - 0.014 if unten else cb - h / 2 + 0.014), 9), 0.006, wo, 0.7)
        F.nieten(a, np.where(d < 0, b - (cb + h / 2 - 0.028 if unten else cb - h / 2 + 0.028), 9), 0.035, 0.004, wo=wo, stark=0.5)
    n = rausch(F.x * 20, F.y * 20, F.z * 20, 3)
    F.farbe(rgb(116, 116, 100), np.exp(-(d / 0.012) ** 2) * stufe(0.52, 0.72, n) * 0.6 * wo)
    return d


def gitterfenster(F, a, b, ca, cb, w, h, p=0.03, laengs=False, wo=1.0):
    """Lüftungsgitter: dunkle Öffnung mit Lamellen"""
    d = smax(np.abs(a - ca) - w / 2, np.abs(b - cb) - h / 2, r=0.012)
    g = F.flaeche(d) * wo
    F.fuge *= 1 - g
    F.farbe(rgb(20, 21, 20), g)
    q = ((a if laengs else b) / p) % 1
    F.farbe(OLIV_D, F.flaeche((np.abs(q - 0.5) - 0.24) * p) * F.flaeche(d + 0.006) * wo)
    F.hoch += 0.012 * F.flaeche((np.abs(q - 0.5) - 0.24) * p) * g
    F.naht(d - 0.012, F_, wo)


def dreieck(F, a, b, ca, cb, h, farbe, wo=1.0):
    d = np.maximum(np.abs(a - ca) * 1.6 - (h / 2 - (b - cb)) * 0.9, -(b - cb) - h / 2)
    F.farbe(farbe, F.flaeche(d) * wo * 0.9)


def pfeil(F, a, b, ca, cb, l, farbe, wo=1.0):
    x, y = a - ca, np.abs(b - cb)
    d = np.minimum(np.maximum(np.abs(x + l * 0.2) - l * 0.3, y - l * 0.09), np.maximum(-(x - l * 0.05), y - (l * 0.45 - x) * 0.6))
    F.farbe(farbe, F.flaeche(d) * 0.9 * wo)


# ---------- Rumpf ----------
def ecken(hinten):
    """Lage der fünf Kanten auf dem Umfang, je Stelle y"""
    t = HINTEN if hinten else VORN
    ys = np.linspace(t[0, 0], t[-1, 0], 160)
    V = np.array([weg(haelfte(y, hinten))[[2, 5, 8, 11, 14, 16]] for y in ys])
    return ys, V


def rumpf(F, hinten, seite):
    x, y, z, v = F.ax, F.y, F.z, F.v
    s = 1 if seite == 'R' else -1
    a = y * s                                   # Leserichtung: rechts nach vorn, links nach hinten
    A = lambda q: q * s
    ys, V = ecken(hinten)
    K = [np.interp(-y, -ys, V[:, i]).astype(f32) for i in range(6)]
    grund(F, 3 + s)
    wetter(F, 5 + s)
    # Zonen: Rücken, Seite oben, Oberseite der Backe, Backe, Schräge, Bauch
    zone = sum((v > k).astype(int) for k in K[:5])
    if hinten:
        S = [0.53, -0.05, -0.62, -1.3, -2.02, -2.8, -3.75, -4.75, -5.75, -6.75, -7.5]
    else:
        S = [5.06, 4.72, 4.32, 3.52, 2.72, 1.92, 1.32]
    feld = np.searchsorted(-np.array(S), -y)
    ton(F, feld * 7 + zone * 31, 11 + s)
    for q in S:
        F.naht(y - q, F_)
        F.doppel(v, y - q, 0.055, ab=0.022, stark=0.6)
    if hinten:
        for q in (0.3, -0.12):                  # Längsstöße an der Seite
            wo = (y > -2.8) & (np.abs(F.n[..., 2]) < 0.75)
            F.naht(z - q, F_, wo)
            F.doppel(y, z - q, 0.055, wo=wo, ab=0.022, stark=0.6)
        wo = (y < -2.8) & (np.abs(F.n[..., 2]) < 0.8)
        F.nieten(y, z - 0.42 - 0.012 * (y + 7), 0.06, 0.005, wo=wo, stark=0.6)
        for q in np.arange(-7.2, -2.9, 0.33):   # Spanten des Auslegers
            F.nieten(v, y - q, 0.05, 0.0045, stark=0.4)
        F.naht(v - K[0] - 0.03, F_)
        F.doppel(y, v - K[0] - 0.03, 0.06, ab=0.02, stark=0.6)
    else:
        for i, off in ((0, 0.05), (1, -0.02), (4, -0.02)):
            F.naht(v - K[i] - off, F_, y < 4.9)
            F.nieten(y, v - K[i] - off - 0.02, 0.05, 0.005, wo=y < 4.9, stark=0.6)

    if not hinten:
        # Avionik-Backe: Klappen mit Verschlüssen, vorn ein Lüftungsgitter
        mitte, hoehe = (K[2] + K[3]) / 2, K[3] - K[2]
        b = mitte - v                           # nach oben positiv
        wo = (zone == 3).astype(f32)
        for q, w, t in ((3.92, 0.68, 0.05), (3.12, 0.7, -0.05), (2.32, 0.7, 0.04), (1.62, 0.5, -0.04)):
            klappe(F, a, b, A(q), 0.0, w, 0.41, t, wo=wo)
        gitterfenster(F, y, b, 4.44, 0.0, 0.13, 0.3, wo=wo)
        F.rund(a, b, A(2.32), 0.06, 0.05, OLIV_D, wo)
        F.schrift('417', a, b, A(3.92), 0.03, 0.15, TINTE, 0.85, wo=wo)
        F.schrift('AVIONICS BAY', a, b, A(3.12), 0.1, 0.03, TINTE, 0.8, wo=wo)
        F.schrift('EXT POWER 115V AC', a, b, A(2.32), -0.04, 0.024, TINTE, 0.8, wo=wo)
        F.schrift('GROUND HERE', a, b, A(1.62), 0.09, 0.026, TINTE, 0.8, wo=wo)
        # Oberseite der Backe: Trittfläche mit Rand
        o = (K[1] + K[2]) / 2 - v
        br = (K[2] - K[1]) / 2 - 0.03
        d = smax(np.abs(o) - br, np.abs(y - 2.7) - 1.42, r=0.03)
        F.farbe(TRITT, F.flaeche(d) * 0.92 * (0.75 + 0.25 * stufe(0.3, 0.6, rausch(F.x * 9, y * 9, z * 9))))
        F.setze(F.flaeche(d), rau=0.92)
        F.hoch += 0.003 * F.flaeche(d) * rausch(F.x * 90, y * 90, z * 90, 1)
        # Seite unter den Scheiben: Rettungshinweise, Griffmulden, kleine Klappen
        wo = (zone == 1).astype(f32)
        for q, zz in ((3.62, 0.36), (2.18, 0.5)):
            F.schrift('RESCUE', a, z, A(q), zz + 0.02, 0.045, GELB, 0.85, wo=wo)
            pfeil(F, a, z, A(q) + 0.17, zz + 0.02, 0.1, GELB, wo)
            F.schrift('PUSH BUTTON - TURN HANDLE', a, z, A(q), zz - 0.035, 0.016, TINTE, 0.8, wo=wo)
            F.rund(a, z, A(q) - 0.17, zz + 0.015, 0.022, rgb(140, 40, 32), wo)
        F.deckel(a, z, A(4.36), 0.23, 0.16, 0.08, r=0.02, ton=-0.05, wo=wo, fuge=F_)
        F.deckel(a, z, A(2.72), 0.36, 0.2, 0.13, r=0.02, ton=0.06, wo=wo, fuge=F_)
        F.deckel(a, z, A(1.55), 0.42, 0.24, 0.18, r=0.02, ton=-0.06, wo=wo, fuge=F_)
        dreieck(F, a, z, A(3.03), 0.33, 0.07, rgb(150, 44, 34), wo)
        # Bauch
        wo = (zone >= 5).astype(f32)
        F.naht(x, F_, wo)
        for q, w in ((4.3, 0.5), (2.5, 0.7), (1.6, 0.55)):
            klappe(F, y, F.x, q, 0.23 * s, w, 0.3, 0.05, wo=wo)
        for q in (4.7, 2.05, 1.15):
            F.rund(y, F.x, q, 0.2 * s, 0.03, rgb(70, 72, 62), wo)
        # Nase: blanke Stellen, wo der Sand schmirgelt
        F.farbe(rgb(112, 112, 96), stufe(4.95, 5.34, y) * stufe(0.42, 0.62, rausch(F.x * 14, y * 14, z * 14)) * 0.55)
        for i, st in ((0, 0.75), (2, 0.9), (3, 0.6), (4, 0.4)):
            abrieb(F, v - K[i], 0.011, st, i)
        abrieb(F, (v - (K[1] + K[2]) / 2) * 0.5, 0.06, 0.35, 9)
    else:
        nz = F.n[..., 2]
        side = (np.abs(nz) < 0.8).astype(f32)
        # Geräteraum hinter dem Flügel, Tritte, Tankstutzen, Bodenstrom
        klappe(F, a, z, A(-1.66), 0.1, 0.56, 0.34, 0.05, wo=side)
        klappe(F, a, z, A(-2.42), 0.36, 0.6, 0.3, -0.05, wo=side)
        klappe(F, a, z, A(-0.33), 0.09, 0.46, 0.3, -0.04, wo=side)
        d = F.rund(a, z, A(-0.98), 0.12, 0.075, OLIV_D, side)
        F.farbe(rgb(140, 40, 34), F.linie(d - 0.02, 0.012) * side * 0.8)
        F.schrift('FUEL JP-8', a, z, A(-0.98), 0.245, 0.032, TINTE, 0.85, wo=side)
        F.schrift('CLOSED CIRCUIT ONLY', a, z, A(-0.98), -0.0, 0.017, TINTE, 0.8, wo=side)
        for q, zz in ((-2.95, 0.18), (-2.95, 0.55), (-2.08, -0.1)):
            t = smax(np.abs(a - A(q)) - 0.07, np.abs(z - zz) - 0.035, r=0.02)
            F.farbe(rgb(18, 19, 18), F.flaeche(t) * side)
            F.farbe(rgb(120, 120, 106), F.linie(t - 0.008, 0.012) * side * 0.6)
        F.schrift('NO STEP', a, z, A(-1.62), 0.62, 0.05, TINTE, 0.8, wo=side)
        # Ausleger: erfundene Nummer, Warnung vor dem Heckrotor
        F.schrift('26 417', a, z, A(-4.72), 0.43, 0.17, TINTE, 0.88, wo=side)
        F.schrift('DANGER', a, z, A(-6.72), 0.46, 0.07, rgb(150, 44, 34), 0.85, wo=side)
        F.schrift('KEEP AWAY - TAIL ROTOR', a, z, A(-6.72), 0.385, 0.022, TINTE, 0.85, wo=side)
        pfeil(F, -y, z, 7.08, 0.46, 0.13, rgb(150, 44, 34), side)
        for q in (-3.3, -5.35, -6.2, -7.2):
            F.deckel(a, z, A(q), 0.3 + 0.012 * (-q - 3), 0.24, 0.11, r=0.02, ton=0.06 if q > -6 else -0.06, wo=side, fuge=F_)
        # Rücken: Trittflächen neben dem Mast, Gitter der Getriebekühlung, Klappen
        top = (nz > 0.8).astype(f32)
        for q, w in ((-0.36, 0.44), (-1.62, 0.36)):
            klappe(F, y, F.x, q, 0.17 * s, w, 0.24, 0.05, wo=top)
        gitterfenster(F, y, F.x, -0.78, 0.19 * s, 0.22, 0.2, wo=top, laengs=True)
        d = smax(np.abs(x - 0.31) - 0.035, np.abs(y + 0.4) - 1.0, r=0.02)
        F.farbe(TRITT, F.flaeche(d) * 0.85)
        # Flanke des Triebwerksdecks
        wo = ((z > 0.62) & (np.abs(nz) < 0.8)).astype(f32)
        gitterfenster(F, y, z, -1.95, 0.86, 0.3, 0.13, wo=wo)
        # Bauch
        wo = (nz < -0.8).astype(f32)
        F.naht(x, F_, wo)
        for q, w in ((0.25, 0.5), (-0.35, 0.45), (-1.0, 0.5)):
            klappe(F, y, F.x, q, 0.2 * s, w, 0.27, 0.05, wo=wo)
        # Ruß der Auslässe auf Ausleger und Rücken, Öl unter dem Getriebe
        n = rausch(F.x * 3, y * 0.7, z * 3, 4)
        r = stufe(-2.1, -3.2, y) * stufe(-8.4, -4.2, y) * stufe(0.1, 0.85, z + 0.05 * (-3 - y))
        F.farbe(RUSS, r * (0.08 + 0.75 * np.clip(n - 0.35, 0, 1)) * 0.9)
        F.rau += 0.15 * r
        for i, st in ((0, 0.7), (4, 0.35)):
            abrieb(F, v - K[i], 0.012, st, i)
        abrieb(F, y + 8.3, 0.05, 0.4, 3)
    rng = np.random.default_rng(31 + s + 5 * hinten)
    y0, y1 = (-3.6, 0.9) if hinten else (1.0, 4.7)
    # Schmutzfahnen aus den Fugen nach hinten und unten
    F.fahnen(-y, v, [(-rng.uniform(y0, y1), rng.uniform(0.2, 2.5), rng.uniform(0.25, 0.8), rng.uniform(0.008, 0.02), rng.uniform(0.2, 0.5)) for _ in range(46)], (0.15, 0.14, 0.11))
    F.fahnen(-z, y, [(-rng.uniform(-0.3, 0.9), rng.uniform(y0, y1), rng.uniform(0.12, 0.4), rng.uniform(0.005, 0.014), rng.uniform(0.2, 0.5)) for _ in range(46)], (0.14, 0.13, 0.1))


def flosse(F, s):
    y, z = F.y, F.z
    a = y * s
    grund(F, 8 + s)
    for q in (0.62, 0.98, 1.36, 1.74, 2.05):
        F.naht(z - q, F_)
        F.doppel(y, z - q, 0.05, ab=0.02, stark=0.6)
    hk = np.interp(z, (0.22, 0.5, 1.0, 1.6, 2.2), (-8.72, -8.84, -8.95, -9.05, -9.17))
    vk = np.interp(z, (0.22, 0.5, 0.72, 1.0, 1.6, 2.2), (-7.5, -7.42, -7.62, -7.78, -8.1, -8.5))
    F.naht(y - hk - 0.3, F_ * 1.4)
    F.naht(vk - y - 0.17, F_)
    F.nieten(z, vk - y - 0.19, 0.045, 0.005, stark=0.6)
    F.nieten(z, y - hk - 0.32, 0.045, 0.005, stark=0.6)
    ton(F, np.searchsorted((0.62, 0.98, 1.36, 1.74, 2.05), z) + 9 * (y - hk < 0.3), 5 + s)
    klappe(F, a, z, -8.32 * s, 0.8, 0.3, 0.2, 0.06)
    klappe(F, a, z, -8.5 * s, 1.17, 0.26, 0.22, -0.05)
    F.schrift('417', a, z, -8.62 * s, 1.88, 0.14, TINTE, 0.85)
    F.schrift('NO STEP', a, z, -8.2 * s, 0.53, 0.035, TINTE, 0.8)
    n = rausch(F.x, y * 1.2, z * 5, 4)
    F.farbe(RUSS, np.clip(n - 0.4, 0, 1) * 0.8 * stufe(2.2, 1.2, z))
    abrieb(F, vk - y, 0.03, 0.9)
    abrieb(F, y - hk, 0.012, 0.6, 3)


def flaeche(F, oben, quer, vk, hk, saat, ruder):
    """Stummelflügel und Höhenflosse: quer = Stöße in Richtung der Spannweite, ruder = Tiefe des hinteren Teils"""
    x, y = F.ax, F.y
    grund(F, saat)
    V, H = np.interp(x, *vk).astype(f32), np.interp(x, *hk).astype(f32)
    for q in quer:
        F.naht(x - q, F_)
        F.doppel(y, x - q, 0.05, ab=0.02, stark=0.6)
    for d in (V - y - 0.2 * (V - H), y - H - ruder):
        F.naht(d, F_)
        F.doppel(x, d, 0.05, ab=0.02, stark=0.6)
    F.naht(y - H - ruder, F_ * 1.6)
    ton(F, np.searchsorted(quer, x) + 10 * (y - H < ruder), saat)
    abrieb(F, V - y, 0.028, 1.0)
    abrieb(F, y - H, 0.012, 0.7, 4)
    if not oben:
        wetter(F, saat)


def fluegel(F, oben):
    flaeche(F, oben, (0.82, 1.25, 1.75, 2.1, 2.45), ((0.5, 0.75, 2.5, 2.62), (1.0, 0.97, 0.86, 0.75)), ((0.5, 0.75, 2.5, 2.62), (-0.14, -0.12, 0.02, 0.1)), 21 + oben, 0.27)
    x, y = F.ax, F.y
    if oben:
        d = smax(np.abs(x - 1.02) - 0.19, np.abs(y - 0.5) - 0.24, r=0.03)
        F.farbe(TRITT, F.flaeche(d) * 0.9)
        F.setze(F.flaeche(d), rau=0.92)
        abrieb(F, d, 0.02, 0.5, 6)
        for q in (1.5, 2.28):
            F.deckel(x, y, q, 0.48, 0.24, 0.2, r=0.03, ton=0.05, fuge=F_)
    else:
        for q in (1.02, 1.93):
            klappe(F, x, y, q, 0.45, 0.26, 0.24, 0.05)


def hoehe(F, oben):
    flaeche(F, oben, (0.4, 0.8, 1.2, 1.55), ((0.0, 0.9, 1.7), (-8.02, -8.1, -8.24)), ((0.0, 0.9, 1.7), (-9.0, -8.98, -8.92)), 31 + oben, 0.24)
    if oben:
        n = rausch(F.x * 5, F.y * 0.9, F.y * 0, 4)
        F.farbe(RUSS, np.clip(n - 0.36, 0, 1) * 0.9 * stufe(1.4, 0.5, F.ax))


def gondel(F):
    """Triebwerksgondel: große Wartungstüren mit Verschlüssen, Gitter, warm verfärbtes Ende"""
    x, y, z = F.ax, F.y, F.z
    grund(F, 41)
    nx, nz = F.n[..., 0] * np.sign(F.x + 1e-6), F.n[..., 2]
    S = (0.74, 0.16, -0.62, -1.2, -1.62)
    for q in S:
        F.naht(y - q, F_ * 1.2)
        F.doppel(F.v, y - q, 0.05, ab=0.02, stark=0.6)
    wo = (y < 0.74) & (y > -1.62)
    for q in (1.24, 0.74):
        F.naht(z - q, F_ * 1.2, wo & (nx > 0.3))
        F.nieten(y, z - q - 0.02, 0.05, 0.005, wo=wo & (nx > 0.3), stark=0.6)
    ton(F, np.searchsorted(-np.array(S), -y) + 7 * (z > 1.24) + 14 * (z < 0.74), 43)
    aus = (nx > 0.6).astype(f32)
    for q in (0.45, -0.23, -0.9):               # Verschlüsse der Türen
        for dy in (-0.16, 0.0, 0.16):
            for zz in (0.77, 1.21):
                t = np.maximum(np.abs(y - q - dy) - 0.02, np.abs(z - zz) - 0.012)
                F.farbe(OLIV_D * 0.7, F.flaeche(t - 0.004) * aus)
                F.farbe(STAHL, F.flaeche(t + 0.003) * aus * 0.8)
    gitterfenster(F, y, z, -1.41, 1.0, 0.24, 0.24, wo=aus)
    F.deckel(y, z, 0.45, 1.0, 0.22, 0.16, r=0.03, ton=0.07, wo=aus, fuge=F_)
    F.rund(y, z, -0.23, 0.98, 0.05, OLIV_D, aus)
    F.farbe(rgb(150, 44, 34), F.linie(y - 0.69, 0.02) * (nx > 0.2) * 0.75)       # roter Strich: Turbinenebene
    dreieck(F, y, z, -0.36, 1.08, 0.07, GELB, aus)
    # Rücken: Tritt; Ende warm verfärbt; Öl aus den unteren Türen
    d = smax(np.abs(x - 0.93) - 0.13, np.abs(y + 0.15) - 0.5, r=0.03)
    F.farbe(TRITT, F.flaeche(d) * (nz > 0.7) * 0.85)
    n = rausch(F.x * 4, y * 4, z * 4, 4)
    F.farbe(rgb(74, 62, 50), stufe(-1.3, -1.8, y) * (0.3 + 0.7 * n) * 0.8)
    rng = np.random.default_rng(45)
    F.fahnen(-y, z, [(-rng.uniform(-1.5, 0.7), rng.uniform(0.6, 1.3), rng.uniform(0.3, 0.9), rng.uniform(0.008, 0.02), rng.uniform(0.25, 0.6)) for _ in range(40)], (0.12, 0.11, 0.09))
    F.fahnen(-z, y, [(-rng.uniform(0.7, 1.25), rng.uniform(-1.6, 0.7), rng.uniform(0.15, 0.4), rng.uniform(0.006, 0.014), rng.uniform(0.25, 0.55)) for _ in range(30)], (0.12, 0.11, 0.09))
    abrieb(F, y - 0.99, 0.04, 1.0)


def auslass(F):
    """Abgaskanal: vorn Lack, nach oben hin angelaufenes Blech und Ruß"""
    t = np.clip(F.u / max(float(F.u.max()), 1e-3), 0, 1)
    grund(F, 51, OLIV_D)
    n = rausch(F.x * 6, F.y * 6, F.z * 6, 4)
    F.farbe(rgb(104, 84, 64), stufe(0.25, 0.7, t + 0.3 * (n - 0.5)) * 0.8)
    F.farbe(rgb(70, 66, 76), stufe(0.55, 0.9, t + 0.4 * (n - 0.5)) * 0.6)
    F.farbe(RUSS, stufe(0.72, 1.0, t + 0.35 * (n - 0.5)) * 0.75)
    F.setze(stufe(0.3, 0.8, t), rau=0.5, met=0.45)
    for q in (0.08, 0.38, 0.72):
        F.naht(F.u - q, F_)
        F.doppel(F.v, F.u - q, 0.05, ab=0.02, stark=0.6)
    F.naht(F.u - F.u.max() + 0.03, F_)


# ---------- Cockpit ----------
def kabine(F):
    F.farbe(KABINE, 1.0)
    F.setze(np.ones_like(F.u), rau=0.8, met=0.0)
    n = rausch(F.x * 7, F.y * 7, F.z * 7, 3)
    F.col *= (0.8 + 0.4 * n)[..., None]
    if F.name == 'wanne':
        v0 = 0.1                                # unter dem Süll
        F.farbe(GUMMI, F.flaeche(v0 - 0.03 - F.v) * 0.9)
        for q in np.arange(1.0, 4.6, 0.42):
            F.naht(F.y - q, F_)
            F.deckel(F.y, F.v, q + 0.2, 0.26, 0.3, 0.16, r=0.015, ton=-0.35, fuge=F_)
            for k in range(3):
                F.farbe(rgb(168, 168, 160), F.flaeche(np.hypot(F.y - q - 0.12 - 0.08 * k, F.v - 0.26) - 0.012))
        F.farbe(rgb(150, 126, 44), F.linie(F.v - 0.42, 0.012) * 0.8)
    if F.name == 'schott':
        F.nieten(F.u, (F.v % 0.3) - 0.15, 0.06, 0.005, stark=0.5)
        F.deckel(F.u, F.v, 0.0, 1.0, 0.36, 0.3, r=0.02, ton=-0.25, fuge=F_)
        F.farbe(rgb(140, 40, 34), F.flaeche(np.maximum(np.abs(np.abs(F.u) - 0.3) - 0.03, np.abs(F.v - 1.05) - 0.09)))
    if F.name == 'boden':
        F.farbe(TRITT, 0.8)
        F.farbe(rgb(110, 108, 100), stufe(0.55, 0.75, n) * 0.5)


def schirmbild(F, a, b, ca, cb, w, h, art=0):
    """Bildschirm mit Rahmen und Tasten: Karte, Wärmebild oder Anzeige"""
    d = smax(np.abs(a - ca) - w / 2, np.abs(b - cb) - h / 2, r=0.008)
    F.farbe(rgb(22, 23, 24), F.flaeche(d - 0.022))
    F.naht(d - 0.022, 0.005)
    for q in np.linspace(-0.4, 0.4, 5):         # Tasten ringsum
        for t in (np.maximum(np.abs(a - ca - q * w) - 0.006, np.abs(np.abs(b - cb) - h / 2 - 0.011) - 0.004),
                  np.maximum(np.abs(b - cb - q * h) - 0.006, np.abs(np.abs(a - ca) - w / 2 - 0.011) - 0.004)):
            F.farbe(rgb(120, 122, 118), F.flaeche(t))
    g = F.flaeche(d)
    x, y = (a - ca) / w, (b - cb) / h
    n = rausch(a * 34 + art * 7, b * 34, a * 0 + art, 3)
    if art == 0:                                 # bewegte Karte
        c = rgb(60, 104, 66)[None, None] * (0.6 + 0.8 * n)[..., None]
        c = c + (rgb(170, 190, 120) - c) * F.linie(b - cb - 0.4 * (a - ca) - 0.008 * np.sin(a * 90), 0.004)[..., None]
        c = c + (rgb(110, 220, 230) - c) * F.linie(np.hypot(a - ca, b - cb + 0.02) - 0.035, 0.003)[..., None]
    elif art == 1:                               # Wärmebild mit Fadenkreuz
        c = np.repeat((0.18 + 0.6 * n * stufe(0.35, -0.2, y))[..., None], 3, 2) * rgb(190, 230, 190)
        kreuz = np.maximum(F.linie(a - ca, 0.003) * (np.abs(y) < 0.3), F.linie(b - cb, 0.003) * (np.abs(x) < 0.3))
        c = c + (rgb(210, 255, 200) - c) * kreuz[..., None]
    else:                                        # Triebwerksdaten: Balken und Zeilen
        c = np.zeros(F.col.shape, f32) + rgb(8, 14, 10)
        balken = (np.abs((x * 6) % 1 - 0.5) < 0.25) & (y < zufall(np.floor(x * 6), x * 0 + art) * 0.6 - 0.25) & (y > -0.4)
        c[balken] = rgb(70, 200, 110)
        c[(np.abs((y * 11) % 1 - 0.5) < 0.2) & (y > 0.2) & (n > 0.45)] = rgb(150, 220, 160)
    F.col += (np.minimum(c.astype(f32) * 1.9, 0.9) - F.col) * g[..., None]     # sie leuchten, sonst verschwänden sie im Dunkeln
    F.setze(g, rau=0.12, met=0.0)


def brett(F):
    a, b = -F.x, F.z                             # vom Sitz aus gesehen
    F.farbe(rgb(34, 36, 37), 1.0)
    F.setze(np.ones_like(a), rau=0.7, met=0.0)
    F.col *= (0.85 + 0.3 * rausch(a * 20, b * 20, a * 0))[..., None]
    o = float(F.z[F.da].max())
    vorn = F.name == 'brettV'
    a = F.x                                      # Blick nach vorn: rechts ist +x
    for s in (-1, 1):
        schirmbild(F, a, b, 0.225 * s, o - 0.14, 0.155, 0.155, (0 if s < 0 else 2) if vorn else (2 if s < 0 else 0))
    if not vorn:
        schirmbild(F, a, b, 0.0, o - 0.08, 0.12, 0.05, 2)
        for x, z in ((-0.045, 0.2), (0.045, 0.2), (0.0, 0.3)):     # Notinstrumente
            d = np.hypot(a - x, b - o + z) - 0.036
            F.farbe(rgb(12, 12, 13), F.flaeche(d))
            F.farbe(rgb(196, 196, 186), F.linie(d + 0.006, 0.004))
            F.farbe(rgb(220, 218, 200), F.linie((a - x) * 0.8 - (b - o + z) * 0.6, 0.004) * F.flaeche(d + 0.01))
    # Schalterfelder darunter
    for q in np.arange(-0.27, 0.28, 0.06):
        for r in (0.29, 0.34, 0.39):
            if vorn or abs(q) > 0.1:
                F.farbe(rgb(20, 21, 22), F.flaeche(np.maximum(np.abs(a - q) - 0.02, np.abs(b - o + r) - 0.018)))
                F.farbe(np.array(((0.62, 0.62, 0.58), (0.62, 0.62, 0.58), (0.7, 0.5, 0.12))[int(abs(q * 100) + r * 100) % 3], f32), F.flaeche(np.hypot(a - q, b - o + r) - 0.007))


def konsole(F):
    a, b = F.y, F.x
    F.farbe(rgb(36, 38, 39), 1.0)
    F.setze(np.ones_like(a), rau=0.7, met=0.0)
    for q in np.arange(1.2, 4.1, 0.16):
        F.naht(a - q, 0.006)
        k = int(q * 100) % 4
        for i in range(4):
            c = (rgb(170, 170, 160), rgb(180, 140, 50), rgb(60, 64, 66), rgb(150, 48, 40))[(k + i) % 4]
            F.farbe(c, F.flaeche(np.hypot(a - q - 0.03 - 0.034 * i, F.ax - 0.375) - 0.009))
            F.farbe(rgb(120, 122, 116), F.flaeche(np.maximum(np.abs(a - q - 0.03 - 0.034 * i) - 0.011, np.abs(F.ax - 0.425) - 0.007)) * 0.8)


def mensch(F):
    """Overall, Weste mit Gurten, Helm; oben heller, damit man die Figuren durch die Scheiben erkennt"""
    n = rausch(F.x * 12, F.y * 12, F.z * 12, 4)
    hell = 0.72 + 0.34 * np.clip(F.n[..., 2] * 0.7 + 0.5, 0, 1)
    if F.name == 'kombi':
        F.farbe(rgb(124, 120, 88), 1.0)
        F.setze(np.ones_like(n), rau=0.95, met=0.0)
        F.col *= ((0.72 + 0.56 * n) * hell)[..., None]
        F.hoch += 0.004 * rausch(F.x * 28, F.y * 28, F.z * 28, 2)
    elif F.name == 'weste':
        F.farbe(rgb(78, 82, 60), 1.0)
        F.setze(np.ones_like(n), rau=0.95, met=0.0)
        F.col *= ((0.75 + 0.5 * n) * hell)[..., None]
        z = F.u                                  # Weg die Weste hinauf
        for q in (0.12, 0.22, 0.32):             # Taschen
            t = smax(np.abs(np.abs(F.x) - 0.08) - 0.05, np.abs(z - q) - 0.035, r=0.012)
            F.farbe(rgb(94, 98, 72), F.flaeche(t) * (F.n[..., 1] > 0.2))
            F.naht(t, 0.006, F.n[..., 1] > 0.2)
        for t in (np.abs(F.x) - 0.105, z - 0.03):                 # Gurte
            F.farbe(rgb(52, 54, 44), F.linie(t, 0.042))
            F.naht(np.abs(t) - 0.021, 0.005)
        F.farbe(rgb(176, 176, 168), F.flaeche(np.hypot(F.x, z - 0.17) - 0.03) * (F.n[..., 1] > 0.2))
        F.farbe(rgb(170, 126, 98), stufe(0.62, 0.66, z) * 0.9)   # Hals
    else:
        F.farbe(rgb(92, 95, 78), 1.0)
        F.setze(np.ones_like(n), rau=0.5, met=0.0)
        F.col *= ((0.85 + 0.3 * n) * hell)[..., None]
        # Gesicht unter dem Visier, Randwulst, Ohrschalen
        tief = F.v / 0.125                       # Winkel um die Hochachse, vorn = 90 Grad
        ges = F.flaeche(np.maximum(np.abs(tief - math.pi / 2) - 0.75, F.u + 0.055) * 0.12)
        F.farbe(rgb(176, 130, 102), ges)
        F.farbe(rgb(44, 46, 42), F.linie(np.maximum(np.abs(tief - math.pi / 2) - 0.8, F.u + 0.045) * 0.12, 0.014))
        for q in (0.0, math.pi):
            F.farbe(rgb(52, 54, 48), F.flaeche(np.hypot((np.abs(tief - q) % (2 * math.pi)) * 0.12, F.u + 0.03) - 0.05))
        F.farbe(rgb(44, 46, 42), F.linie(np.abs(tief - math.pi / 2) * 0.12, 0.016) * (F.u > 0.07))


# ---------- Zieloptik ----------
def glas(F, d, farbe=rgb(26, 34, 40), tiefe=0.012):
    """Fenster einer Optik: spiegelnd, dunkler Rand, darum ein Rahmen mit Schrauben"""
    F.farbe(rgb(46, 48, 42), F.flaeche(d - 0.018))
    F.naht(d - 0.018, 0.005)
    F.nieten(F.u + F.v, d - 0.009, 0.03, 0.0035, stark=0.8)
    a = F.flaeche(d)
    F.farbe(farbe, a)
    F.farbe(rgb(10, 11, 12), F.linie(d + 0.004, 0.01))
    F.setze(a, rau=0.05, met=0.9)
    F.hoch -= tiefe * a


def optik(F):
    grund(F, 61, OLIV_D * 1.12)
    abrieb(F, np.minimum(np.abs((F.u % 0.12) - 0.06), 0.05), 0.012, 0.3)
    for q in (0.09, 0.3, 0.52):
        F.naht(F.u - q, 0.007)
        F.nieten(F.v, F.u - q - 0.014, 0.04, 0.004, stark=0.6)


def fenster(F):
    grund(F, 62, OLIV_D)
    x, z = F.ax - 0.258, F.z + 0.3
    if F.name == 'optikR':          # Nachtkanal: ein großes Fenster, darin schimmert es bernsteinfarben
        d = smax(np.abs(x) - 0.088, np.abs(z) - 0.112, r=0.03)
        glas(F, d, rgb(84, 62, 34))
        F.farbe(rgb(150, 116, 60), F.flaeche(d + 0.02) * stufe(-0.1, 0.12, z + x) * 0.45)
    elif F.name == 'optikL':        # Tagkanal: Fernsehkamera und Direktsicht, unten der Laser
        d = np.minimum(np.hypot(x + 0.03, z - 0.05) - 0.056, smax(np.abs(x + 0.002) - 0.085, np.abs(z + 0.07) - 0.032, r=0.012))
        d = np.minimum(d, np.hypot(x - 0.068, z - 0.075) - 0.024)
        glas(F, d, rgb(30, 42, 62))
        F.farbe(rgb(90, 110, 150), F.flaeche(np.hypot(x + 0.045, z - 0.065) - 0.02) * 0.6)
    else:                           # Nachtsicht des Piloten
        d = smax(np.abs(F.x) - 0.05, np.abs(F.z - 0.165) - 0.036, r=0.012)
        glas(F, d, rgb(74, 56, 34))


# ---------- Waffen ----------
def behaelter(F):
    grund(F, 71, rgb(80, 84, 66))
    for q in (POD[1] - 0.09, 0.62, 0.24, POD[1] - POD_L + 0.18):
        F.naht(F.y - q, F_)
        F.nieten(F.v, F.y - q - 0.02, 0.05, 0.005, stark=0.7)
    F.farbe(OLIV_D, F.flaeche(np.abs(F.y - 0.43) - 0.03) * 0.8)
    F.farbe(GELB, F.flaeche(np.abs(F.y - 0.98) - 0.012) * 0.7)
    abrieb(F, F.y - POD[1], 0.03, 1.0)
    n = rausch(F.x * 3, F.y * 5, F.z * 5, 3)
    F.farbe(RUSS, stufe(0.86, 1.2, F.y) * np.clip(n - 0.25, 0, 1) * 0.9)


def rohrplatte(F):
    F.farbe(rgb(96, 98, 90), 1.0)
    F.setze(np.ones_like(F.u), rau=0.5, met=0.5)
    n = rausch(F.x * 30, F.y * 30, F.z * 30, 3)
    F.col *= (0.6 + 0.6 * n)[..., None]
    x, z = F.ax - POD[0], F.z - POD[2]
    hinten = F.name == 'rohrheck'
    for a, b in ROHRE:
        k = 0.84 if hinten else 1.0
        d = np.hypot(x - a * k, z - b * k) - (0.026 if hinten else ROHR_R)
        F.farbe(RUSS, np.exp(-np.clip(d, 0, 1) / 0.008) * 0.7)
        F.farbe(rgb(12, 12, 12), F.flaeche(d))
        if hinten:
            F.farbe(rgb(108, 102, 92), F.linie(d + 0.006, 0.006))
            F.farbe(rgb(74, 64, 54), F.flaeche(d + 0.016))


def rohr(F):
    F.farbe(rgb(16, 16, 16), 1.0)
    F.setze(np.ones_like(F.u), rau=0.9, met=0.1)
    F.farbe(rgb(134, 134, 126), F.flaeche(F.u - 0.012))
    F.setze(F.flaeche(F.u - 0.012), rau=0.4, met=0.6)
    F.farbe(rgb(66, 70, 56), F.flaeche(0.1 - F.u) * 0.9)       # Spitze der Rakete im Rohr


def lenkrakete(F):
    y = F.y
    grund(F, 81, rgb(58, 61, 50))
    for q in (0.96, 0.6, 0.2, -0.18):
        F.naht(y - q, F_)
        F.nieten(F.v, y - q - 0.018, 0.05, 0.005, stark=0.7)
    F.farbe(GELB, F.flaeche(np.abs(y - 0.8) - 0.024) * 0.9)      # scharfer Gefechtskopf
    F.farbe(rgb(104, 66, 36), F.flaeche(np.abs(y - 0.1) - 0.024) * 0.9)     # Raketenmotor
    # Suchkopf aus Glas
    a = F.flaeche(1.1 - y)
    F.farbe(rgb(36, 30, 26), a)
    F.farbe(rgb(110, 84, 56), F.flaeche(1.165 - y) * 0.7)
    F.setze(a, rau=0.06, met=0.75)
    F.farbe(STAHL, F.linie(y - 1.095, 0.014))
    F.farbe(rgb(16, 16, 16), F.flaeche(y + 0.415))


def waffe(F):
    F.farbe(WAFFE, 1.0)
    F.setze(np.ones_like(F.u), rau=0.42, met=0.6)
    n = rausch(F.x * 12, F.y * 12, F.z * 12, 4)
    F.col *= (0.72 + 0.56 * n)[..., None]
    if F.name == 'lauf':
        y = F.y
        q = F.flaeche(np.maximum(np.abs(y - MUENDUNG + 0.14) - 0.09, np.abs(((F.v / 0.44) * 8) % 1 - 0.5) * 0.055 - 0.012))
        F.farbe(rgb(12, 12, 12), q)              # Schlitze des Mündungsfeuerdämpfers
        F.farbe(rgb(84, 74, 70), stufe(MUENDUNG - 0.75, MUENDUNG - 0.35, y) * 0.5)
        F.farbe(rgb(14, 14, 14), F.flaeche(MUENDUNG - 0.004 - y) * 0.8)
    elif F.name == 'verschluss':
        F.farbe(OLIV_D, 0.55)
        for q in (3.05, 3.3, 3.55):
            F.naht(F.y - q, F_)
        F.nieten(F.y, np.abs(F.v) - 0.07, 0.04, 0.005, stark=0.8)
        abrieb(F, np.abs(F.v) - 0.083, 0.012, 1.0)
    elif F.name == 'gurt':
        g = np.abs((F.u / 0.05) % 1 - 0.5) * 2
        F.col *= (0.55 + 0.65 * stufe(0.1, 0.4, g))[..., None]
        F.hoch += 0.008 * stufe(0.1, 0.4, g)
        F.farbe(rgb(150, 128, 70), F.flaeche(np.abs((F.v / 0.05) % 1 - 0.5) * 0.05 - 0.007) * stufe(0.3, 0.5, g) * 0.5)
    elif F.name == 'kranz':
        F.farbe(OLIV_D, 0.7)
        F.nieten(F.v, F.u - 0.03, 0.05, 0.008, stark=0.9)


# ---------- Fahrwerk, Rotor, Kleinteile ----------
def reifen(F):
    F.farbe(GUMMI * 1.15, 1.0)
    F.setze(np.ones_like(F.u), rau=0.92, met=0.0)
    m = (F.u.max() + F.u.min()) / 2
    q = np.abs(F.u - m)
    for r in (0.0, 0.032, 0.062):
        F.farbe(rgb(12, 12, 12), F.linie(q - r, 0.009))
        F.hoch -= 0.004 * F.linie(q - r, 0.009)
    n = rausch(F.x * 9, F.y * 9, F.z * 9, 4)
    F.farbe(STAUB, (0.25 + 0.5 * stufe(0.09, 0.0, q)) * n * 0.55)
    F.naht(q - 0.13, 0.006)


def felge(F):
    grund(F, 91, OLIV, 1.0, 0.55, 0.15)
    r = np.hypot(F.y - (2.55 if F.name else 0), F.z + 1.03)
    klein = F.y < 0
    r = np.where(klein, np.hypot(F.y + 8.04, F.z + 1.17), r)
    w = np.arctan2(F.z + np.where(klein, 1.17, 1.03), F.y - np.where(klein, -8.04, 2.55))
    F.farbe(rgb(24, 24, 22), F.flaeche(np.hypot(((w / (2 * math.pi) * 8) % 1 - 0.5) * 2 * math.pi / 8 * 0.11, r - 0.11) - 0.021))
    F.nieten(w * 0.055, r - 0.055, 0.043, 0.007, stark=1.0)
    F.farbe(STAHL, F.flaeche(r - 0.035) * 0.8)
    F.farbe(STAUB, rausch(F.x * 9, F.y * 9, F.z * 9, 3) * 0.4)


def rotorblatt(F):
    x = F.u                                      # Halbmesser
    F.farbe(rgb(46, 48, 46), 1.0)
    F.setze(np.ones_like(x), rau=0.6, met=0.05)
    n = rausch(x * 2, F.v * 9, x * 0, 4)
    F.col *= (0.8 + 0.4 * n)[..., None]
    F.farbe(rgb(112, 112, 106), F.flaeche(F.v - F.v.min() - 0.045) * (0.45 + 0.55 * stufe(2.0, 6.5, x)))     # Kante vom Sand blank
    F.setze(F.flaeche(F.v - F.v.min() - 0.045), rau=0.4, met=0.5)
    for q in (2.2, 4.6, 6.75):
        F.naht(x - q, F_)
    F.farbe(rgb(150, 146, 126), F.flaeche(np.abs(x - 6.95) - 0.05) * 0.7)
    F.farbe(rgb(70, 72, 66), F.flaeche(np.maximum(np.abs(x - 5.2) - 0.45, F.v.max() - 0.05 - F.v)) * 0.8)     # Trimmkante


def heckblatt(F):
    r = np.hypot(F.y + 8.7, F.z - 1.6)
    F.farbe(rgb(46, 48, 46), 1.0)
    F.setze(np.ones_like(r), rau=0.6, met=0.05)
    F.col *= (0.8 + 0.4 * rausch(F.y * 5, F.z * 5, F.y * 0, 3))[..., None]
    F.farbe(rgb(150, 146, 126), F.flaeche(np.abs(r - 1.25) - 0.045) * 0.75)


def kuppel(F):
    grund(F, 95, rgb(92, 96, 78), 0.8)
    for q in (3.2, 3.37):
        F.naht(F.z - q, F_ * 1.3)
        F.nieten(F.v, F.z - q + 0.025, 0.06, 0.006, stark=0.7)
    w = (F.v / (2 * math.pi * 0.62) * 8) % 1 - 0.5
    F.farbe(OLIV_D, F.linie(w * 0.48, 0.02) * (F.z > 3.38) * 0.7)


def stoersender(F):
    """Glasfacetten des Störsenders, dahinter glimmt es warm"""
    F.farbe(rgb(66, 58, 50), 1.0)
    F.setze(np.ones_like(F.u), rau=0.12, met=0.8)
    a, b = (F.v / 0.052) % 1 - 0.5, (F.u / 0.03) % 1 - 0.5
    F.farbe(rgb(150, 112, 70), F.flaeche(np.maximum(np.abs(a) * 0.052 - 0.018, np.abs(b) * 0.03 - 0.009)) * 0.7)
    F.farbe(OLIV_D, F.flaeche(1.87 - F.z))
    F.setze(F.flaeche(1.87 - F.z), rau=0.6, met=0.05)


def werfer(F):
    grund(F, 97, OLIV_D)
    if F.name == 'werferX':
        a, b = F.y + 3.5, F.z - 0.26
        q = np.maximum(np.abs((a / 0.052) % 1 - 0.5) * 0.052 - 0.019, np.abs((b / 0.043) % 1 - 0.5) * 0.043 - 0.015)
        wo = (np.abs(a) < 0.155) & (np.abs(b) < 0.107)
        F.farbe(rgb(150, 150, 144), F.flaeche(np.maximum(np.abs(a) - 0.16, np.abs(b) - 0.112)) * 0.8)
        F.farbe(rgb(30, 30, 30), F.flaeche(q) * wo)
        F.farbe(rgb(112, 108, 100), F.flaeche(q + 0.007) * wo * 0.6)


EINFACH = {   # Farbe, Rauheit, Metall, Streuung
    'metall': (rgb(112, 113, 108), 0.52, 0.6, 0.5), 'chrom': (rgb(176, 177, 174), 0.16, 0.95, 0.15), 'gummi': (GUMMI, 0.9, 0.0, 0.3), 'geraet': (rgb(40, 42, 43), 0.6, 0.1, 0.4),
    'blende': (rgb(26, 27, 27), 0.95, 0.0, 0.3), 'sitz': (rgb(62, 64, 52), 0.95, 0.0, 0.5), 'panzer': (rgb(82, 86, 76), 0.6, 0.1, 0.4), 'visier': (rgb(18, 22, 24), 0.07, 0.85, 0.1),
    'heiss': (rgb(30, 26, 23), 0.8, 0.3, 0.6), 'kanal': (rgb(24, 25, 26), 0.8, 0.1, 0.3), 'flosse': (rgb(48, 50, 44), 0.55, 0.2, 0.3), 'klarglas': (rgb(190, 196, 196), 0.08, 0.6, 0.1),
    'lichtR': (rgb(30, 190, 90), 0.15, 0.2, 0.2), 'lichtL': (rgb(210, 40, 30), 0.15, 0.2, 0.2),
}


def malen(m):
    for name in m.netz.felder:
        F = m.feld(name)
        if name in EINFACH:
            c, rau, met, streu = EINFACH[name]
            F.farbe(c, 1.0)
            F.setze(np.ones_like(F.u), rau=rau, met=met)
            F.col *= (1 - streu / 2 + streu * rausch(F.x * 14, F.y * 14, F.z * 14, 3))[..., None]
            if name == 'heiss':
                F.farbe(rgb(108, 86, 66), F.flaeche(F.u - 0.06) * 0.8)
                F.setze(F.flaeche(F.u - 0.06), rau=0.45, met=0.6)
            elif name == 'kanal':
                F.col *= (0.35 + 0.65 * stufe(0.35, 0.0, F.u))[..., None]
            elif name == 'sitz':
                F.naht((F.v % 0.14) - 0.07, 0.008)
        elif name in ('bugR', 'bugL', 'heckR', 'heckL'):
            rumpf(F, name[:-1] == 'heck', name[-1])
        elif name in ('flosseR', 'flosseL'):
            flosse(F, 1 if name[-1] == 'R' else -1)
        elif name in ('fluegelO', 'fluegelU'):
            fluegel(F, name[-1] == 'O')
        elif name in ('hoeheO', 'hoeheU'):
            hoehe(F, name[-1] == 'O')
        elif name in ('gondel', 'auslass', 'konsole', 'optik', 'behaelter', 'rohr', 'lenkrakete', 'reifen', 'felge', 'kuppel', 'heckblatt'):
            globals()[name](F)
        elif name in ('wanne', 'boden', 'schott'):
            kabine(F)
        elif name in ('brettV', 'brettH'):
            brett(F)
        elif name == 'schirm':
            schirmbild(F, F.x, F.z, 0.0, 0.42, 0.13, 0.11, 1)
        elif name in ('kombi', 'weste', 'helm'):
            mensch(F)
        elif name in ('optikR', 'optikL', 'nacht'):
            fenster(F)
        elif name in ('rohrplatte', 'rohrheck'):
            rohrplatte(F)
        elif name in ('waffe', 'lauf', 'verschluss', 'gurt', 'kranz'):
            waffe(F)
        elif name in ('blattO', 'blattU'):
            rotorblatt(F)
        elif name == 'spiegelglas':
            stoersender(F)
        elif name in ('werfer', 'werferX'):
            werfer(F)
        elif name == 'lippe':
            F.farbe(rgb(108, 108, 98), 1.0)
            F.setze(np.ones_like(F.u), rau=0.4, met=0.5)
            F.col *= (0.7 + 0.6 * rausch(F.x * 12, F.y * 12, F.z * 12, 3))[..., None]
        elif name in ('nabe', 'taumel', 'griff'):
            grund(F, 99, rgb(74, 76, 66), 1.0, 0.5, 0.35)
            F.nieten(F.v, F.u - 0.05, 0.06, 0.009, stark=0.8)
            for q in (0.12, 0.42, 0.8):
                F.naht(F.u - q, 0.007)
            F.farbe(rgb(60, 48, 30), stufe(0.55, 0.75, rausch(F.x * 9, F.y * 9, F.z * 9, 3)) * 0.6)       # Fett
        elif name == 'bein':
            grund(F, 98, OLIV, 1.0, 0.5, 0.1)
            F.farbe(STAUB, rausch(F.x * 9, F.y * 9, F.z * 9, 3) * 0.35)
            F.naht((F.u % 0.3) - 0.15, 0.007)
        elif name == 'welle':
            grund(F, 96)
            for q in np.arange(-7.2, -2.3, 0.62):
                F.naht(F.y - q, F_)
                F.nieten(F.v, F.y - q - 0.02, 0.04, 0.005, stark=0.7)
            F.farbe(RUSS, stufe(-2.4, -3.4, F.y) * (0.2 + 0.6 * rausch(F.x * 3, F.y, F.z * 3, 3)) * 0.8)
        else:                                    # rahmen, blech, kante, pylon, mastfuss
            grund(F, 94, OLIV * (0.92 if name == 'rahmen' else 1.0))
            if name == 'pylon':
                F.nieten(F.y, (F.z % 0.12) - 0.06, 0.05, 0.005, stark=0.6)
                F.farbe(GELB, F.flaeche(np.hypot(F.y - 0.45, F.z - 0.06) - 0.02) * 0.7)
            elif name == 'mastfuss':
                for q in (1.68, 1.88):
                    F.naht(F.z - q, F_)
                    F.nieten(F.v, F.z - q - 0.02, 0.05, 0.006, stark=0.8)
                F.farbe(rgb(60, 48, 30), stufe(1.75, 1.95, F.z) * rausch(F.x * 8, F.y * 8, F.z * 3, 3) * 0.7)


INNERE = ('wanne', 'boden', 'schott', 'blende', 'brettV', 'brettH', 'schirm', 'konsole', 'geraet', 'sitz', 'panzer', 'weste', 'helm', 'visier', 'kombi')
# bewegliche Blätter und Kleinteile, die sich ein Feld teilen: ohne gebackene Schatten
OHNE_AO = ('blattO', 'blattU', 'heckblatt', 'metall', 'chrom', 'gummi', 'rahmen', 'geraet', 'kante', 'blech', 'flosse', 'lenkrakete', 'rohr', 'rohrplatte', 'rohrheck', 'kombi', 'helm', 'weste', 'sitz',
           'panzer', 'visier', 'schirm', 'reifen', 'felge', 'bein', 'klarglas', 'lichtR', 'lichtL')


def haut(netz, o, skin, N):
    """Bilder malen (falls nötig) und ans Material hängen. Die Haut ist fast dreimal so fein wie die der großen Flugzeuge:
    Das Relief ist deshalb flacher, und die Schatten reichen weniger weit"""
    ht.haut(netz, o, skin, N, ort=ORT, neu='HELI_NEU', bilder=BILDER, wer='Heli', malen=malen, innere=INNERE, schatten=0.85, ohne_ao=OHNE_AO,
            tiefe=0.4, weite=0.9)
