"""Oberflächen und Bauteile der Karten Hof, Halle und Hafen: Seecontainer, Stahlbau, Backstein, Ware.

Wie bei den Häusern (haeuser.py, daher kommen auch die Werkzeuge) entsteht alles als Höhenbild in Metern: Sicken, Beschläge,
Schrauben und Beulen werden einzeln gesetzt, daraus kommen Relief und Verschattung.

  blender --background --factory-startup --python blender/arenen.py -- kasten makro backstein beton kiste blatt roh=<Ordner>

kasten: Blech mit Sicken (Kachel 2,8 x 2,6 m). Das Farbbild trägt Werte statt Farben: R Lack, G wie fest der Lack sitzt
        (danach rostet er im Spiel weg), B Kratzer. Die Farbe kommt je Container aus dem Spiel (stoffe.js, kasten).
kiste:  Holzkiste, vier Ansichten von je 1 m (kiste.js)
makro:  acht Zeilen mit ganzen Containerseiten: R Rost, G Schmutz, B Schriftzug mit weichem Rand (bleibt so aus der Nähe scharf)
blatt:  einzelne Bauteile (Türen, Fahrerhaus, Räder, Rolltor, Kartons ...). Was grau ist, färbt das Spiel ein.
"""
import json
import math
import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import haeuser as H  # noqa: E402
from haeuser import F, OPT, WAS, Blatt, glatt, halb, himmel, maserung, misch, neigung, rang, rausch, schrift, srgb, steinwerk, vielecke, webp, weich  # noqa: E402
from lib import ROOT, TEX_DIR  # noqa: E402

H.ZIEL = ZIEL = os.path.join(TEX_DIR, 'arenen')
FETT, SCHMAL = 'arialbd.ttf', 'arialnb.ttf'


# ---------- Blech der Container ----------

SICKE = 0.28


def sicken(x):
    """Querschnitt der Sicken nach echtem Maß: außen 7 cm flach, Schräge, 3,6 cm tiefer wieder flach"""
    p = (x / SICKE) % 1
    return -0.036 * (glatt(p, 0.26, 0.50) - glatt(p, 0.76, 1.0))


def kasten():
    n, B, C = 2048, 2.8, 2.6
    ppm = (n / B, n / C)
    X = ((np.arange(n, dtype=F) + 0.5) / ppm[0])[None, :]
    Y = ((n - 0.5 - np.arange(n, dtype=F)) / ppm[1])[:, None]
    n0, n1, n2 = rausch(n, n, 5, 1.1, 901), rausch(n, n, 60, 0.7, 902, tief=6), rausch(n, n, 420, 0.4, 903, tief=50)
    s = weich(np.broadcast_to(sicken(X), (n, n)).astype(F), 3)
    h = s + 0.0022 * n0 + 0.00025 * n1
    # Beulen vom Stapeln und von Gabelzinken
    r = np.random.default_rng(904)
    for _ in range(5):
        x, y, a, b, t = r.uniform(0, B), r.uniform(0, C), r.uniform(0.07, 0.2), r.uniform(0.06, 0.16), r.uniform(0.006, 0.014)
        dx, dy = (X - x + B / 2) % B - B / 2, (Y - y + C / 2) % C - C / 2
        h -= t * np.exp(-(dx / a) ** 2 - (dy / b) ** 2)
    # Naht der Blechtafeln
    h += 0.0022 * glatt(np.abs((X - 0.035 + B / 2) % B - B / 2), 0.006, 0.0)
    p = (X / SICKE) % 1
    # ohne Relief (Stufe "Sehr niedrig") sollen die Schrägen trotzdem zu sehen sein
    seite = 1 + 0.10 * glatt(p, 0.76, 0.84) * glatt(1.0 - p, 0, 0.06) - 0.17 * glatt(p, 0.26, 0.34) * glatt(0.50 - p, 0, 0.06) - 0.06 * glatt(p, 0.5, 0.54) * glatt(0.76 - p, 0, 0.05)
    lauf = rausch(n, n, 130, 0.55, 905, tief=8, zug=(18, 1))
    lack = 0.78 * (1 + 0.03 * n0 + 0.03 * n1 + 0.035 * n2 + 0.035 * lauf) * seite
    # Kratzer: lange waagerechte vom Schieben, kurze wirre
    kr = np.zeros((n, n), F)
    for i in range(70):
        lang = r.uniform(0.06, 0.7) if i < 34 else r.uniform(0.02, 0.09)
        a = r.normal(0, 0.06) if i < 34 else r.uniform(0, 3)
        x0, y0 = r.uniform(0, B), r.uniform(0, C)
        for q in np.arange(0, lang, 0.0009):
            i1, j1 = int((n - (y0 + q * math.sin(a)) * ppm[1])) % n, int((x0 + q * math.cos(a)) * ppm[0]) % n
            # nur auf den vorstehenden Flächen
            if s[i1, j1] > -0.008:
                kr[i1, j1] = max(kr[i1, j1], r.uniform(0.4, 1))
    kr = np.clip(weich(kr, 0.8) * 2.2, 0, 1)
    lack *= 1 + 0.16 * kr
    haft = rang(0.9 * n1 + 0.75 * rausch(n, n, 22, 0.7, 906, tief=3) + 0.5 * n2 + 0.45 * lauf - 0.5 * kr)
    f = np.dstack([lack, np.clip(haft, 0.004, 1), np.clip(0.12 + 0.6 * kr, 0, 1)])
    H.ablegen('kasten', f, h, ppm, q=(80, 66), dunkel=0.55, weit=0.09)


def marke(art, X, Y, x, y, r):
    """Zeichen der erfundenen Reedereien um (x, y): Abstand zum Rand in Metern (innen positiv)"""
    dx, dy = X - x, Y - y
    d = np.hypot(dx, dy)
    if art == 'welle':
        q = r - d
        for k in (-0.42, 0.0, 0.42):
            q = np.minimum(q, np.abs(dy - (k * r + 0.10 * r * np.sin(dx / r * 5.2))) - 0.085 * r)
        return q
    if art == 'stern':
        w = np.arctan2(dx, dy)
        k = 2 * math.pi / 8
        w = np.abs((w + k / 2) % k - k / 2)
        spitz = np.where((np.floor((np.arctan2(dx, dy) + k / 2) / k) % 2) == 0, 1.0, 0.62)
        return (r * spitz * 0.30 - d * (np.sin(w) * 1.6 + np.cos(w) * 0.30)) * 0.8
    if art == 'raute':
        q = r - (np.abs(dx) + np.abs(dy)) * 0.9
        return np.minimum(q, np.abs(np.abs(dx) + np.abs(dy) - 0.52 * r) - 0.10 * r)
    # Dreiecke: Segel
    q = np.minimum(np.minimum(dy + 0.7 * r, (0.05 * r - dx)), (r + dx * 1.5 - dy) * 0.55)
    return np.maximum(q, np.minimum(np.minimum(dy + 0.7 * r, dx - 0.12 * r), (0.6 * r - dx * 1.1 - dy) * 0.6))


def makro():
    n, zeilen = 1024, 8
    hz = n // zeilen
    aus = np.zeros((n, n, 3), F)
    LANG = [('MARENTA', 'welle', 0.05, 0.34), ('VENTO SUD', 'segel', 0.10, 0.30), ('ISOLANA', None, 0.16, 0.62), (None, 'raute', 0.03, 0.2)]
    KURZ = [('ISOLANA', None, 0.12, 0.6), (None, 'stern', 0.03, 0.2), ('KORALIA', 'welle', 0.06, 0.3), (None, None, 0.2, 0.0), ('VENTO', 'segel', 0.08, 0.3), (None, None, 0.05, 0.0)]
    felder = [(i, 0, 1024, 12.19, *v) for i, v in enumerate(LANG)] + [(4 + i // 2, (i % 2) * 512, 512, 6.06, *v) for i, v in enumerate(KURZ)] + [(7, 0, 1024, 12.0, None, None, 0.02, 0.0)]
    for nr, (zeile, x0, w, L, text, zeichen, alt, wo) in enumerate(felder):
        r = np.random.default_rng(930 + nr * 7)
        X = np.broadcast_to(((np.arange(w, dtype=F) + 0.5) * L / w)[None, :], (hz, w))
        Y = np.broadcast_to(((hz - 0.5 - np.arange(hz, dtype=F)) * 2.6 / hz)[:, None], (hz, w))
        wand = zeile == 7
        k = max(hz, w)
        n0, n1 = rausch(k, k, 9 * L / 6, 0.8, 940 + nr)[:hz, :w], rausch(k, k, 90, 0.5, 960 + nr, tief=9)[:hz, :w]
        lauf = rausch(k, k, 150, 0.4, 980 + nr, tief=12, zug=(30, 1))[:hz, :w]
        rost = 0.015 + alt * 0.35 + 0.0 * X
        rost = rost + (0.5 + alt) * np.exp(-np.maximum(0, Y - 0.12) / 0.10) * np.clip(0.55 + 0.4 * n0, 0, 1)
        rost = rost + (0.22 + alt) * np.exp(-np.maximum(0, 2.46 - Y) / 0.05) * np.clip(0.5 + 0.5 * n0, 0, 1)
        if not wand:
            for q in (0, L):
                rost = rost + (0.3 + alt) * np.exp(-np.abs(X - q) / 0.09) * np.clip(0.35 + 0.5 * n0, 0, 1)
        for _ in range(int((5 if wand else 7) + alt * 60)):
            x, y, a = r.uniform(0.2, L - 0.2), r.uniform(0.15, 2.45), r.uniform(0.05, 0.22) * (1 + 2 * alt)
            st = r.uniform(0.2, 0.75)
            d = np.hypot(X - x, (Y - y) * 1.2) * (1 + 0.35 * n1 + 0.2 * n0)
            rost = np.maximum(rost, st * np.exp(-(d / a) ** 2))
            # Laufspur nach unten
            tief = y - Y
            rost = np.maximum(rost, st * 0.62 * np.exp(-((X - x) / (a * 0.45)) ** 2) * (tief > 0) * np.exp(-np.maximum(tief, 0) / r.uniform(0.25, 0.9)))
        rein = 1 - np.clip(0.10 + 0.10 * lauf + 0.10 * n0, 0, 0.45) * (0.6 + 0.4 * glatt(Y, 0, 2.6)) - 0.30 * np.exp(-Y / 0.22) - 0.10 * np.exp(-(2.6 - Y) / 0.12)
        # ausgebesserte Stelle: frischer Lack im Rechteck
        if not wand and nr % 2 == 0:
            a, b = r.uniform(0.3, L - 1.6), r.uniform(0.3, 1.3)
            q = np.minimum(np.minimum(X - a, a + r.uniform(0.6, 1.3) - X), np.minimum(Y - b, b + r.uniform(0.4, 0.9) - Y))
            m = glatt(q, -0.01, 0.01)
            rein = rein * (1 - m) + m * (0.80 + 0.02 * n1)
            rost = rost * (1 - 0.75 * m)
        zug = np.zeros((hz, w), F)
        if text:
            hoch = 0.95 if L > 8 else 0.62
            breit = min(L * 0.60, hoch * 0.80 * len(text))
            xa, yb = L * wo if zeichen else (L - breit) / 2, 1.12
            i0, i1 = int((2.6 - yb - hoch) / 2.6 * hz), int((2.6 - yb) / 2.6 * hz)
            j0, j1 = int(xa / L * w), int((xa + breit) / L * w)
            bild = schrift(text, 2048, 512, 400 if len(text) < 9 else 330, FETT)
            sp = np.where(bild.max(0) > 0.5)[0]
            ze = np.where(bild.max(1) > 0.5)[0]
            bild = bild[ze[0]:ze[-1] + 1, sp[0]:sp[-1] + 1]
            bh, bw = i1 - i0, j1 - j0
            bild = np.pad(bild, 40)
            bild = weich(bild, 0.6 * bild.shape[0] / bh)
            iy, ix = ((np.arange(bh) + 0.5) / bh * bild.shape[0]).astype(int), ((np.arange(bw) + 0.5) / bw * bild.shape[1]).astype(int)
            zug[i0:i1, j0:j1] = bild[np.ix_(iy, ix)]
        if zeichen:
            rr = 0.62 if L > 8 else 0.45
            xm = L * wo - rr - 0.25 if text else L * wo + rr
            zug = np.maximum(zug, np.clip(0.5 + marke(zeichen, X, Y, xm, 1.62 if text else 1.45, rr if text else rr * 1.35) / 0.05, 0, 1))
        sub = (slice(zeile * hz, zeile * hz + hz), slice(x0, x0 + w))
        aus[sub] = np.dstack([np.clip(rost, 0, 1), np.clip(rein, 0, 1), zug])
    webp(aus, os.path.join(ZIEL, 'kasten', 'arm.webp'), 78)


# ---------- Backstein ----------

def backstein():
    """Hafenspeicher und Uhrturm: Kreuzverband, Fugen ausgewittert (2,4 m)"""
    n, S = 2048, 2.4
    ppm = n / S
    r = np.random.default_rng(1001)
    polys = []
    lagen = 30
    for i in range(lagen):
        y0, y1 = i * S / lagen, (i + 1) * S / lagen
        # Läufer und Binder im Wechsel
        l = 0.24 if i % 2 else 0.12
        ab = (0.06 if i % 4 == 1 else 0.18) if i % 2 else 0.0
        for k in range(round(S / l)):
            x0, x1 = ab + k * l, ab + (k + 1) * l
            j = lambda s=0.0016: r.normal(0, s)
            polys.append([(x0 + j(), y0 + j()), (x1 + j(), y0 + j()), (x1 + j(), y1 + j()), (x0 + j(), y1 + j())])
    warp = (0.0016 * rausch(n, n, 60, 0.6, 1002), 0.0016 * rausch(n, n, 60, 0.6, 1003))
    e, ids, lx, ly = vielecke(n, n, ppm, polys, warp, S)
    pal = [(0.33, 0.125, 0.075), (0.30, 0.105, 0.062), (0.37, 0.155, 0.095), (0.26, 0.09, 0.06), (0.40, 0.19, 0.12), (0.21, 0.085, 0.065), (0.35, 0.14, 0.08)]
    h, f = steinwerk(e, ids, lx, ly, ppm, 1004, pal, (0.40, 0.36, 0.30), rund=(0.004, 0.009), hoch=0.007, kipp=0.012, rau=0.55, fuge=0.0062, flechte=0.25)
    # Ausblühungen, Ruß
    n0 = rausch(n, n, 6, 0.9, 1005)
    f = misch(f, (0.52, 0.47, 0.42), 0.22 * glatt(n0 + 0.5 * rausch(n, n, 60, 0.6, 1006), 1.0, 2.6))
    f = f * (1 - 0.16 * glatt(rausch(n, n, 9, 0.8, 1007), 0.4, 2.2))[..., None]
    H.ablegen('backstein', f, h, ppm, q=(66, 56), dunkel=0.7, weit=0.05, fein=False)


# ---------- Beton ----------

def beton():
    """Mauer aus liegenden Betonfertigteilen (5 x 5 m, vier Platten von 1,25 m): Fugen mit gebrochener Kante, Lunker, Laufspuren, Abplatzer"""
    n, S = 2048, 5.0
    ppm = n / S
    X = np.broadcast_to(((np.arange(n, dtype=F) + 0.5) / ppm)[None, :], (n, n))
    Y = np.broadcast_to(((n - 0.5 - np.arange(n, dtype=F)) / ppm)[:, None], (n, n))
    n0, n1, n2 = rausch(n, n, 7, 0.9, 1601), rausch(n, n, 70, 0.7, 1602), rausch(n, n, 620, 0.4, 1603, tief=60)
    zug = rausch(n, n, 190, 0.55, 1604, tief=6, zug=(16, 1))
    lage = np.floor(Y / 1.25).astype(int) % 4
    d = np.minimum(Y % 1.25, 1.25 - Y % 1.25)
    ton = np.asarray((1.0, 0.93, 1.06, 0.97), F)[lage]
    f = np.broadcast_to(np.asarray((0.43, 0.418, 0.388), F), (n, n, 3)) * (ton * (1 + 0.055 * n0 + 0.05 * n1 + 0.045 * n2))[..., None]
    h = 0.0004 * n1 + 0.00022 * n2 - 0.013 * (1 - glatt(d + 0.0016 * n2, 0.004, 0.017))
    # Abdruck der Schalbretter, kaum zu sehen
    brett = np.abs((Y % 0.156) - 0.078)
    h = h + 0.0005 * glatt(brett, 0.075, 0.078)
    f = f * (1 - 0.05 * glatt(brett, 0.073, 0.078))[..., None]
    # Lunker
    lu = rausch(n, n, 330, 0.3, 1605, tief=90) + 0.55 * n1
    m = glatt(lu, 3.0, 3.5)
    h, f = h - 0.004 * m, f * (1 - 0.5 * m)[..., None]
    # Wasser läuft aus den Fugen: dunkel, dazwischen helle Kalkfahnen
    unter = (1.25 - Y % 1.25) / 1.25
    st = glatt(zug + 0.5 * n0, 0.7, 2.2) * np.exp(-unter / 0.42)
    f = f * (1 - 0.34 * st)[..., None]
    f = misch(f, (0.60, 0.59, 0.56), 0.34 * glatt(-zug + 0.4 * n0, 1.5, 2.6) * np.exp(-unter / 0.3))
    f = f * (1 - 0.42 * np.exp(-d / 0.012))[..., None]
    f = f * (1 - 0.10 * np.exp(-(Y % 1.25) / 0.10) * (1 + 0.4 * n1))[..., None]
    # Risse
    r = np.random.default_rng(1606)
    for _ in range(9):
        x, y, a = r.uniform(0, S), r.uniform(0, S), r.uniform(-2.2, -0.9)
        for _ in range(int(r.uniform(150, 420))):
            a += r.normal(0, 0.25)
            a += (-1.57 - a) * 0.05
            x, y = (x + math.cos(a) / ppm) % S, (y + math.sin(a) / ppm) % S
            i, j = int(n - 1 - y * ppm) % n, int(x * ppm) % n
            h[i, j] -= 0.004
            f[i, j] *= 0.45
    # abgeplatzte Kanten: gröberer, hellerer Bruch, an manchen schaut rostige Bewehrung heraus
    bruch = np.zeros((n, n), F)
    for _ in range(11):
        x, y = r.uniform(0, S), 1.25 * r.integers(0, 4) + r.choice([-0.012, 0.012])
        a, b = r.uniform(0.05, 0.22), r.uniform(0.03, 0.075)
        q = np.hypot(((X - x + S / 2) % S - S / 2) / a, ((Y - y + S / 2) % S - S / 2) / b) + 0.16 * n1 + 0.07 * n2
        bruch = np.maximum(bruch, glatt(q, 1.0, 0.86))
    kies = rausch(n, n, 260, 0.5, 1607, tief=40)
    h = h - bruch * (0.010 + 0.002 * kies)
    f = misch(f, np.asarray((0.47, 0.44, 0.385), F) * (1 + 0.16 * kies)[..., None], bruch)
    H.ablegen('beton', f, h, ppm, q=(66, 58), dunkel=0.7, weit=0.05)


# ---------- Holzkiste ----------

FICHTE = [(0.46, 0.37, 0.255), (0.41, 0.345, 0.255), (0.50, 0.385, 0.245), (0.37, 0.325, 0.255), (0.44, 0.35, 0.235)]
LATTE = [(0.50, 0.40, 0.275), (0.44, 0.365, 0.27)]


def _faser(t, seed, quer):
    """Maserung in Feldgröße: Helligkeit und Höhe, quer = Fasern laufen waagerecht"""
    k = max(t.w, t.h)
    a, b = maserung(k, k, t.ppm, seed)
    if quer:
        a, b = a.T, b.T
    return a[:t.h, :t.w] * 0.85, b[:t.h, :t.w]


def _nagel(t, x, y, seed):
    """Drahtstift, halb versenkt, darunter eine Rostfahne in der Faser"""
    d = np.hypot(t.X - x, t.Y - y)
    fahne = np.exp(-((t.X - x) / 0.005) ** 2) * glatt(y - t.Y, -0.002, 0.008) * np.exp(-np.maximum(0, y - t.Y) / 0.05)
    t.f = misch(t.f, (0.13, 0.075, 0.045), np.clip(0.55 * fahne + 0.5 * np.exp(-(d / 0.0075) ** 2), 0, 1))
    t.f = np.where((d < 0.0042)[..., None], np.asarray((0.17, 0.15, 0.135), F), t.f)
    t.z -= 0.0016 * (1 - glatt(d, 0.0035, 0.0065))


def _latten(t, liste, seed):
    """aufgesetzte Leisten [x0, x1, y0, y1, liegt], je mit eigener Maserung und eigenem Ton, an den Enden genagelt"""
    r = np.random.default_rng(seed)
    for i, (x0, x1, y0, y1, liegt) in enumerate(liste):
        a, b = _faser(t, seed + 7 * i, liegt)
        t.kasten(x0, x1, y0, y1, 0.022 + 0.001 * i, np.asarray(LATTE[i % 2]) * r.uniform(0.92, 1.06), 0.006, (a, b))


def _stempel(t, maske, seed, farbe=(0.035, 0.034, 0.034)):
    """Schablonendruck: sitzt auf den Fasern, in den Rissen und Fugen fehlt er"""
    k = max(t.w, t.h)
    n = rausch(k, k, k / t.ppm / 0.004, 0.4, seed, tief=k / t.ppm / 0.05, zug=(1, 9))[:t.h, :t.w] + 0.6 * rausch(k, k, 14, 0.6, seed + 1)[:t.h, :t.w]
    t.f = misch(t.f, farbe, np.clip(maske, 0, 1) * (0.80 * glatt(n, 1.5, 0.3)) * (t.z < 0.012))


def _schablone(t, s, x0, y0, b, h):
    m = np.zeros((t.h, t.w), F)
    i0, i1, j0, j1 = int((t.hh - y0 - h) * t.ppm), int((t.hh - y0) * t.ppm), int(x0 * t.ppm), int((x0 + b) * t.ppm)
    a = schrift(s, j1 - j0, i1 - i0, int((i1 - i0) * 0.95), FETT)
    # Stege der Schablone
    st = np.abs(((np.arange(j1 - j0) / t.ppm) % 0.052) - 0.026) < 0.0016
    a[:, st] = 0
    m[i0:i1, j0:j1] = a
    return m


def _zeichen(t, art, x, y, g):
    """Handhabungszeichen nach ISO 780: Pfeile nach oben, Glas, Schirm; Mitte unten bei (x, y), g: Höhe"""
    X, Y = (t.X - x) / g, (t.Y - y) / g
    if art == 'oben':
        m = (Y > -0.12) & (Y < -0.05) & (np.abs(X) < 0.42)
        for s in (-0.24, 0.24):
            q = np.abs(X - s)
            m = m | ((q < 0.045) & (Y > 0) & (Y < 0.7)) | ((Y > 0.6) & (Y < 1.0) & (q < (1.0 - Y) * 0.42))
    elif art == 'glas':
        q = np.abs(X)
        m = ((Y > 0.45) & (Y < 1) & (q < 0.13 + 0.16 * np.sqrt(np.clip((Y - 0.45) / 0.55, 0, 1)))) | ((q < 0.035) & (Y > 0.06) & (Y < 0.5)) | ((Y > 0) & (Y < 0.07) & (q < 0.2))
        m = m & ~((np.abs(X - 0.05 - 0.09 * np.sin(Y * 26)) < 0.022) & (Y > 0.62))
    else:
        d = np.hypot(X, Y - 0.55)
        m = ((d < 0.42) & (Y > 0.55) & ~((np.abs(np.abs(X) - 0.21) < 0.07) & (Y < 0.62))) | ((np.abs(X) < 0.028) & (Y > 0.1) & (Y < 0.6)) | ((np.abs(np.hypot(X - 0.07, Y - 0.1) - 0.07) < 0.028) & (Y < 0.1))
    return m.astype(F)


def _kistenseite(art, seed):
    t = Blatt(1.0, 1.0, 1024)
    r = np.random.default_rng(seed)
    # fünf bis sechs Bretter, waagerecht, verschieden breit, mit Spalt
    n = 6 if art in 'ad' else 5 if art == 'b' else 7
    g = np.concatenate([[0], np.cumsum(r.uniform(0.8, 1.2, n))])
    g = g / g[-1]
    H_, f_ = H.bretterwand(1024, 1024, 1024, list(g), seed, FICHTE, stoss=False, fuge=0.005, takt=0.76)
    t.z, t.f, t.a = H_.T[::-1].copy(), np.swapaxes(f_, 0, 1)[::-1].copy(), np.ones((1024, 1024), F)
    # aus dem Spalt schaut nichts heraus
    t.f = np.where((t.z < -0.009)[..., None], np.asarray((0.03, 0.024, 0.018), F), t.f)
    # Äste
    for _ in range(9):
        x, y, a = r.uniform(0.1, 0.9), r.uniform(0.05, 0.95), r.uniform(0.006, 0.015)
        d = np.hypot((t.X - x) / 1.5, t.Y - y) / a
        t.f = misch(t.f, (0.20, 0.125, 0.07), 0.8 * glatt(d, 1.1, 0.8) * (0.75 + 0.25 * np.sin(d * 14)))
        t.f = t.f * (1 - 0.16 * np.exp(-((d - 1.4) / 0.5) ** 2))[..., None]
    if art == 'a':
        _stempel(t, _schablone(t, 'VENTO SUD', 0.115, 0.765, 0.44, 0.085), 31)
        _stempel(t, _schablone(t, 'N. 214', 0.115, 0.665, 0.22, 0.062), 32)
        _stempel(t, np.maximum(_zeichen(t, 'oben', 0.70, 0.15, 0.17), _zeichen(t, 'glas', 0.835, 0.135, 0.17)), 33)
    if art == 'b':
        _stempel(t, _schablone(t, 'FRAGILE', 0.17, 0.60, 0.66, 0.135), 34, (0.26, 0.055, 0.035))
        _stempel(t, np.maximum(np.maximum(_zeichen(t, 'schirm', 0.25, 0.20, 0.18), _zeichen(t, 'oben', 0.41, 0.22, 0.17)), _schablone(t, '86 KG', 0.56, 0.23, 0.27, 0.085)), 35)
    L = 0.082
    if art in 'ad':
        # Strebe: Leiste schräg über die Fläche
        s = 1 if art == 'a' else -1
        u, v = (t.X - 0.5) * s, t.Y - 0.5
        q, w = (u - v) / math.sqrt(2), (u + v) / math.sqrt(2)
        a, b = _faser(t, seed + 90, True)
        jj = np.clip(((w + 0.75) * 680).astype(int), 0, 1023)
        ii = np.clip(((q + 0.75) * 680).astype(int), 0, 1023)
        a, b = a[ii, jj], b[ii, jj]
        e = 0.040 - np.abs(q)
        zz = 0.014 - 0.005 * (1 - np.sqrt(np.clip(1 - (1 - np.clip(e / 0.005, 0, 1)) ** 2, 0, 1))) + b
        t.setze(e > 0, zz, np.asarray(LATTE[1], F) * np.maximum(0.15, 1 + a)[..., None])
        for k in (-0.44, -0.2, 0.05, 0.27, 0.45):
            for o in (-0.018, 0.018):
                _nagel(t, 0.5 + s * (k + o) / math.sqrt(2), 0.5 + (k - o) / math.sqrt(2), 0)
    if art == 'c':
        _latten(t, [(0.2, 0.2 + L, -1, 2, False), (0.8 - L, 0.8, -1, 2, False)], seed + 50)
    else:
        _latten(t, [(-1, 2, 0, L, True), (-1, 2, 1 - L, 1, True), (0, L, -1, 2, False), (1 - L, 1, -1, 2, False)], seed + 50)
        for x in (0.024, 0.058, 0.942, 0.976):
            for y in np.concatenate([[0.022, 0.06, 0.94, 0.978], (g[:-1] + g[1:])[1:-1] / 2 + 0.012 * r.normal(size=n - 2)]):
                _nagel(t, x + r.normal(0, 0.003), y, 0)
        for x in (0.2, 0.37, 0.63, 0.8):
            _nagel(t, x, 0.04 + r.normal(0, 0.006), 0)
            _nagel(t, x, 0.96 + r.normal(0, 0.006), 0)
    if art == 'c':
        for y in (g[:-1] + g[1:]) / 2:
            for x in (0.225, 0.258, 0.742, 0.775):
                _nagel(t, x + r.normal(0, 0.003), y + 0.01 * r.normal(), 0)
    if art == 'd':
        # Brandstempel für behandeltes Holz auf der unteren Leiste
        m = _schablone(t, 'IT 08-214 HT', 0.55, 0.018, 0.28, 0.045)
        t.f = misch(t.f, (0.05, 0.03, 0.02), 0.75 * m)
    # vergraut: außen stärker, in großen Flecken; Ränder abgestoßen (helles, frisches Holz), Schmutz in den Winkeln
    n0, n1 = rausch(1024, 1024, 7, 0.9, seed + 60), rausch(1024, 1024, 160, 0.5, seed + 61, tief=20)
    lum = (t.f @ np.asarray((0.3, 0.59, 0.11), F))[..., None]
    t.f = misch(t.f, lum * np.asarray((1.02, 1.0, 0.95), F), np.clip(0.28 + 0.24 * n0, 0, 0.8))
    z = np.pad(t.z, 24, mode='edge')
    kante = np.clip((z - weich(z, 5))[24:-24, 24:-24] / 0.0028, -1.5, 1.5)
    t.f = misch(t.f, (0.58, 0.46, 0.31), 0.60 * glatt(kante + 0.35 * n1, 0.75, 1.35) * (t.z > 0.006))
    t.f = t.f * (1 - 0.30 * np.clip(-kante, 0, 1) * (t.z > -0.009))[..., None]
    rand = np.minimum(np.minimum(t.X, 1 - t.X), np.minimum(t.Y, 1 - t.Y))
    ab = glatt(rand + 0.006 * n1 + 0.004 * n0, 0.011, 0.002)
    t.f = misch(t.f, (0.55, 0.43, 0.285), 0.55 * ab)
    t.z -= 0.004 * ab
    if art != 'c':
        t.f = t.f * (1 - 0.30 * np.exp(-t.Y / 0.07) * (1 + 0.3 * n0))[..., None]
    return t


def kiste():
    """Versandkiste aus Fichtenbrettern, vier Ansichten auf einem Bild (2 x 2): Strebe und Aufschrift, FRAGILE, Rückseite, Deckel"""
    n = 1024
    farbe, nor = np.zeros((2 * n, 2 * n, 3), F), np.zeros((2 * n, 2 * n, 3), F)
    for k, (art, seed) in enumerate((('a', 1201), ('b', 1311), ('d', 1421), ('c', 1531))):
        t = _kistenseite(art, seed)
        p = 60
        z = np.pad(t.z, p, mode='edge')
        ao = himmel(z, t.ppm, 0.08)[p:-p, p:-p]
        sub = (slice(k // 2 * n, (k // 2 + 1) * n), slice(k % 2 * n, (k % 2 + 1) * n))
        farbe[sub] = t.f * (0.25 + 0.75 * ao)[..., None]
        nor[sub] = neigung(z, t.ppm, 1.0)[p:-p, p:-p]
    d = os.path.join(ZIEL, 'kiste')
    for aus, q in (('_fein', (64, 56)), ('', (72, 64))):
        webp(srgb(farbe), os.path.join(d, f'diff{aus}.webp'), q[0])
        nn = nor / np.maximum(1e-4, np.sqrt((nor ** 2).sum(-1, keepdims=True)))
        webp(nn * 0.5 + 0.5, os.path.join(d, f'nor{aus}.webp'), q[1])
        if not aus:
            print('kiste: Mittel (linear)', np.round(farbe.mean((0, 1)), 3), flush=True)
        farbe, nor = halb(farbe), halb(nor)
    webp(np.full((8, 8, 3), 1.0), os.path.join(d, 'arm.webp'), 60)


# ---------- Blatt der Bauteile ----------

P = (0.78, 0.78, 0.77)
DUNKEL = (0.035, 0.036, 0.038)
STAHL = (0.36, 0.37, 0.38)
GUMMI = (0.030, 0.030, 0.031)
R1, R2, R3 = (0.25, 0.105, 0.042), (0.115, 0.055, 0.032), (0.36, 0.17, 0.065)


def feld(t, farbe=P, z=0.0):
    t.z[:] = z
    t.f[:] = farbe
    t.a[:] = 1


def wetter(t, seed, rost=0.5, schmutz=0.5, unten=0.0, lauf=0.35, nur=None, korn=1.0):
    """Alterung nach der Form: blanke, rostende Kanten, Schmutz in Ecken, Laufspuren, unten mehr (unten: Meter); korn: Größe der Abplatzer"""
    b, k = t.b, max(t.w, t.h)
    n0 = rausch(k, k, max(3, k / t.ppm / 0.14), 0.8, seed)[:t.h, :t.w]
    n1 = rausch(k, k, k / t.ppm / (0.02 * korn), 0.6, seed + 1, tief=2)[:t.h, :t.w]
    n2 = rausch(k, k, k / t.ppm / max(0.0045, 0.008 * korn), 0.35, seed + 2, tief=k / t.ppm / (0.06 * korn))[:t.h, :t.w]
    p = 24
    z = np.pad(t.z, p, mode='edge')
    kante = np.clip((z - weich(z, 0.006 * t.ppm))[p:-p, p:-p] / 0.003, -1.5, 1.5)
    m = np.ones_like(n0) if nur is None else nur
    g = 1 + 0.045 * n0 + 0.035 * n1 + 0.03 * n2 - 0.22 * schmutz * np.clip(-kante, 0, 1) - 0.10 * schmutz * glatt(rausch(k, k, 90, 0.5, seed + 3, tief=8, zug=(14, 1))[:t.h, :t.w], 0.3, 2.3)
    if unten:
        g = g * (1 - 0.35 * schmutz * np.exp(-t.Y / unten))
    t.f = t.f * np.where(m > 0.5, g, 1)[..., None]
    q = n1 + 0.55 * n0 + 0.45 * n2 + 1.0 * np.clip(kante, 0, 1.5) + (1.6 * np.exp(-t.Y / unten) if unten else 0)
    ro = glatt(q, 3.4 - 2.4 * rost, 3.75 - 2.4 * rost)
    if lauf:
        # Rost läuft nach unten: senkrecht verschmieren
        v, acc = np.zeros_like(ro), np.zeros(t.w, F)
        ab = math.exp(-1 / (0.10 * t.ppm))
        for i in range(t.h):
            acc = np.maximum(acc * ab, ro[i])
            v[i] = acc
        streif = np.clip(0.5 + 0.5 * rausch(k, k, k / t.ppm / 0.012, 0.3, seed + 4, tief=6, zug=(20, 1))[:t.h, :t.w], 0, 1)
        t.f = misch(t.f, t.f * np.asarray((0.80, 0.52, 0.34), F), np.clip(lauf * weich(np.pad(v, p, mode='edge'), 1.2)[p:-p, p:-p] * streif, 0, 1) * m)
    rf = misch(np.broadcast_to(np.asarray(R1, F), (t.h, t.w, 3)), R2, glatt(n2 + 0.5 * n1, -0.3, 1.4))
    rf = misch(rf, R3, 0.6 * glatt(n0 - 0.4 * n2, 0.8, 2.0))
    t.f = misch(t.f, rf, ro * m)
    t.z = t.z + 0.0005 * ro * n2


def text(t, s, x0, y0, b, h, farbe, z=0.001, font=FETT, voll=0.78, ab=0.0, seed=1):
    """Schrift in ein Rechteck (Meter)"""
    i0, i1 = int((t.hh - y0 - h) * t.ppm), int((t.hh - y0) * t.ppm)
    j0, j1 = int(x0 * t.ppm), int((x0 + b) * t.ppm)
    i0, j0, i1, j1 = max(0, i0), max(0, j0), min(t.h, i1), min(t.w, j1)
    a = schrift(s, j1 - j0, i1 - i0, int((i1 - i0) * voll), font)
    if ab:
        a = a * (rausch(max(a.shape), max(a.shape), 60, 0.5, seed)[:a.shape[0], :a.shape[1]] < 2.4 - 2 * ab)
    sub = (slice(i0, i1), slice(j0, j1))
    t.f[sub] = misch(t.f[sub], farbe, a)
    t.z[sub] += z * a
    return a


def b_tuer_c(t):
    """Türen eines Seecontainers: zwei Blätter mit Sicken, vier Verschlussstangen, Griffe, Scharniere, Gummidichtung"""
    feld(t, (0.045, 0.045, 0.046), -0.02)
    m = t.b / 2
    for a, b, s in ((0.012, m - 0.008, -1), (m + 0.008, t.b - 0.012, 1)):
        t.kasten(a, b, 0.012, t.hh - 0.012, 0.012, P, 0.006)
        # waagerechte Sicken
        for y0, y1 in ((0.13, 0.60), (0.71, 1.18), (1.29, 1.76), (1.87, 2.20)):
            e = np.minimum(np.minimum(t.X - a - 0.09, b - 0.09 - t.X), np.minimum(t.Y - y0, y1 - t.Y))
            t.z -= 0.022 * glatt(e, 0, 0.035)
        for y in (0.22, 0.86, 1.48, 2.08):
            x = a if s < 0 else b
            t.kasten(x - 0.05, x + 0.05, y - 0.055, y + 0.055, 0.026, (0.70, 0.70, 0.69), 0.006)
            t.strich(x, y - 0.075, x, y + 0.075, 0.012, 0.024, (0.62, 0.62, 0.61))
        for u in (a + 0.27, b - 0.27):
            t.strich(u, 0.02, u, t.hh - 0.02, 0.0165, 0.024, (0.66, 0.66, 0.65))
            for y in (0.10, 0.65, 1.23, 1.81, 2.22):
                t.kasten(u - 0.045, u + 0.045, y - 0.03, y + 0.03, 0.036, (0.60, 0.60, 0.59), 0.006)
            for y in (0.02, t.hh - 0.075):
                t.kasten(u - 0.035, u + 0.035, y, y + 0.055, 0.05, (0.5, 0.5, 0.49), 0.01)
        # Griffe: liegen waagerecht in ihren Haltern
        for u, v, y in ((a + 0.27, a + 0.62, 0.98), (b - 0.27, b - 0.62, 0.90)):
            t.strich(u, y, v, y + 0.01, 0.013, 0.045, (0.58, 0.58, 0.57))
            t.kasten(v - 0.03, v + 0.03, y - 0.04, y + 0.05, 0.05, (0.5, 0.5, 0.49), 0.008)
    # Schildchen
    t.kasten(0.40, 0.58, 0.30, 0.42, -0.006, (0.42, 0.42, 0.40), 0.002)
    t.kasten(1.50, 1.72, 1.40, 1.58, -0.006, (0.60, 0.42, 0.04), 0.002)
    wetter(t, 1101, 0.62, 0.8, 0.16, 0.7)


def b_pfosten(t):
    """Eckpfosten mit den Eckbeschlägen oben und unten (178 x 162 x 118 mm, ovales Loch)"""
    feld(t, P, 0.0)
    t.z -= 0.004 * glatt(np.abs(t.X - t.b / 2), 0.05, 0.02)
    for y in (0.0, t.hh - 0.135):
        t.kasten(-0.01, t.b + 0.01, y, y + 0.135, 0.012, (0.66, 0.66, 0.65), 0.008)
        d = np.hypot(np.maximum(0, np.abs(t.Y - y - 0.068) - 0.018), t.X - t.b / 2)
        m = d < 0.034
        t.z = np.where(m, -0.04, t.z)
        t.f = np.where(m[..., None], np.asarray((0.02, 0.018, 0.016), F), t.f)
    wetter(t, 1111, 0.75, 0.7, 0.2, 0.7)


def b_holm(t):
    feld(t, P, 0.0)
    t.kasten(-1, 9, 0.0, 0.022, 0.012, P, 0.004)
    t.kasten(-1, 9, t.hh - 0.02, t.hh + 0.1, 0.012, P, 0.004)
    for i in range(8):
        x = 0.15 + i * 0.3
        t.strich(x - 0.012, 0.028, x + 0.012, 0.028, 0.006, 0.002, (0.7, 0.7, 0.69))
    wetter(t, 1121, 0.78, 0.6, 0.05, 0.6)


def b_iso(t):
    """Nummern der Container (erfunden), weiß zum Einfärben: fünf Zeilen"""
    h = t.h // 5
    a = np.zeros((t.h, t.w), F)
    for i, (s, gr) in enumerate((('MRNU 417 203 5', 0.86), ('ISLU 890 126 4', 0.86), ('VSDU 305 771 8', 0.86), ('MAX GROSS 30.480 KG', 0.74), ('TARE 3.840 KG   22G1', 0.74))):
        a[i * h:i * h + h] = schrift(s, t.w, h, int(h * gr), FETT)
    a *= rausch(t.w, t.w, 120, 0.5, 1131, tief=10)[:t.h, :t.w] < 1.9
    feld(t, (0.76, 0.76, 0.74), 0)
    t.a = a.astype(F)


def b_platte(t):
    """Blechträger des Krans: Gurte oben und unten, Schweißnähte, Steifen, Schraubreihen, Rostläufer"""
    feld(t, P, 0.0)
    for x in (0.0, 1.2, 2.4):
        t.strich(x, 0, x, t.hh, 0.009, 0.0, (0.74, 0.74, 0.73), 0.5)
    for x in (0.6, 1.8):
        t.kasten(x - 0.012, x + 0.012, 0.05, t.hh - 0.05, 0.010, P, 0.003)
    for y0, y1 in ((-0.01, 0.055), (t.hh - 0.055, t.hh + 0.01)):
        t.kasten(-1, 9, y0, y1, 0.016, P, 0.004)
        for i in range(16):
            t.kugel(0.075 + i * 0.15, (y0 + y1) / 2, 0.012, 0.014, (0.66, 0.66, 0.65), 0.7)
    wetter(t, 1141, 0.46, 0.7, 0.0, 0.75, korn=0.55)


def b_stuetze(t):
    """Kranbein: Kastenträger senkrecht, geschraubter Flansch, Schweißnähte an den Kanten, Mannloch"""
    feld(t, P, 0.0)
    for x in (0.035, t.b - 0.035):
        t.strich(x, -1, x, 9, 0.008, 0.0, (0.74, 0.74, 0.73), 0.6)
    t.strich(-1, 1.2, 9, 1.2, 0.007, 0.0, (0.74, 0.74, 0.73), 0.6)
    for y0, y1 in ((-0.01, 0.05), (t.hh - 0.05, t.hh + 0.01)):
        t.kasten(-1, 9, y0, y1, 0.018, P, 0.004)
        for i in range(8):
            t.kugel(0.0625 + i * 0.125, (y0 + y1) / 2, 0.014, 0.016, (0.64, 0.64, 0.63), 0.8)
    for x in (0.34, 0.66):
        t.kasten(x - 0.008, x + 0.008, 0.06, t.hh - 0.06, 0.006, P, 0.003)
    wetter(t, 1145, 0.62, 0.7, 0.0, 0.8)


def b_leiter(t):
    for x in (0.03, t.b - 0.03):
        t.strich(x, -0.1, x, t.hh + 0.1, 0.022, 0, P)
    for i in range(4):
        t.strich(0.02, 0.15 + 0.3 * i, t.b - 0.02, 0.15 + 0.3 * i, 0.015, 0, (0.70, 0.70, 0.69))
    a = t.a.copy()
    wetter(t, 1151, 0.6, 0.4)
    t.a = a


def b_gitterrost(t):
    feld(t, (0.03, 0.031, 0.033), -0.03)
    for i in range(34):
        t.kasten(i * 0.03 - 0.004, i * 0.03 + 0.004, -1, 9, 0.0, (0.50, 0.51, 0.52), 0.001)
    for i in range(11):
        t.kasten(-1, 9, i * 0.1 - 0.004, i * 0.1 + 0.004, -0.002, (0.44, 0.45, 0.46), 0.001)
    wetter(t, 1161, 0.4, 0.4, 0, 0)


def b_warn(t):
    feld(t)
    d = ((t.X + t.Y) / 0.30) % 1
    m = glatt(np.abs(d - 0.5), 0.243, 0.257)
    t.f = misch(np.broadcast_to(np.asarray((0.66, 0.43, 0.03), F), t.f.shape), (0.032, 0.031, 0.03), m)
    wetter(t, 1171, 0.35, 0.8, 0.04, 0.2)


def b_lackb(t):
    feld(t, P, 0.0004 * rausch(t.h, t.w, 9, 0.8, 1181))
    wetter(t, 1182, 0.44, 0.6, 0, 0.3, korn=0.5)


def b_betonb(t):
    n0, n1, n2 = rausch(t.h, t.w, 5, 0.9, 1191), rausch(t.h, t.w, 40, 0.7, 1192), rausch(t.h, t.w, 140, 0.4, 1193, tief=20)
    feld(t, (0.36, 0.345, 0.315), 0.0012 * n1 + 0.0006 * n2)
    t.f = t.f * (1 + 0.07 * n0 + 0.07 * n1 + 0.06 * n2)[..., None]
    # Lunker, Schalungsnaht
    m = n2 + 0.6 * n1 > 2.6
    t.z = np.where(m, t.z - 0.006, t.z)
    t.f = np.where(m[..., None], t.f * 0.55, t.f)
    t.z += 0.004 * glatt(np.abs(t.Y - 0.5), 0.008, 0)


def b_rad(t):
    """Lkw-Rad von der Seite: Reifenflanke mit Wulst, Felge mit Handlöchern und zehn Muttern"""
    c = t.b / 2
    d = np.hypot(t.X - c, t.Y - c)
    w = np.arctan2(t.Y - c, t.X - c)
    t.setze(d < 0.495, 0.02 * glatt(0.495 - d, 0, 0.05) + 0.004 * np.sin(d * 260) * glatt(d, 0.33, 0.36), GUMMI, True)
    t.setze((np.abs(d - 0.41) < 0.022) & (np.sin(w * 9) > -0.2) & (np.sin(w * 57) > -0.4), 0.026, (0.042, 0.042, 0.043), True)
    t.setze(d < 0.305, 0.026 - 0.05 * glatt(0.29 - d, 0, 0.05), P, True)
    t.setze(d < 0.225, -0.02 + 0.05 * glatt(0.225 - d, 0, 0.06), P, True)
    loch = np.abs((w / (2 * math.pi) * 8) % 1 - 0.5) < 0.2
    m = (np.abs(d - 0.235) < 0.024) & loch
    t.z = np.where(m, -0.05, t.z)
    t.f = np.where(m[..., None], np.asarray((0.012, 0.012, 0.012), F), t.f)
    for i in range(10):
        a = i * math.pi / 5
        t.kugel(c + 0.155 * math.cos(a), c + 0.155 * math.sin(a), 0.015, 0.03, (0.45, 0.45, 0.45), 0.9)
    t.setze(d < 0.10, 0.04 + 0.05 * glatt(0.10 - d, 0, 0.03), (0.62, 0.62, 0.61), True)
    a = t.a.copy()
    wetter(t, 1201, 0.45, 0.9, 0, 0, (d < 0.30).astype(F))
    t.f = t.f + (np.asarray((0.10, 0.085, 0.065), F) * (0.30 * glatt(d, 0.30, 0.5) * np.clip(0.6 + 0.4 * rausch(t.h, t.w, 12, 0.6, 1203), 0, 1))[..., None])
    t.a = a


def b_profil(t):
    """Lauffläche eines Reifens (läuft waagerecht um)"""
    feld(t, GUMMI, 0.0)
    for k in range(4):
        y = t.hh * (k + 1) / 5
        t.z -= 0.012 * glatt(np.abs(t.Y - y + 0.006 * np.sin(t.X * 2 * math.pi / 0.125)), 0.009, 0.004)
    s = np.abs((t.X / 0.125 + 0.5 * np.floor(t.Y / t.hh * 5)) % 1 - 0.5) * 0.125
    t.z -= 0.010 * glatt(s, 0.007, 0.003)
    t.f = t.f + np.asarray((0.05, 0.043, 0.034), F) * np.clip(0.5 + 0.5 * rausch(t.w, t.w, 12, 0.7, 1211)[:t.h, :t.w], 0, 1)[..., None]


def scheibe(t, x0, x1, y0, y1, z=0.0, hell=0.8, seed=3, rahmen=GUMMI):
    """getönte Scheibe mit Himmel darin und Gummirahmen"""
    if rahmen is not None:
        t.kasten(x0 - 0.03, x1 + 0.03, y0 - 0.03, y1 + 0.03, z + 0.012, rahmen, 0.008)
    m = (t.X > x0) & (t.X < x1) & (t.Y > y0) & (t.Y < y1)
    k = max(t.w, t.h)
    v = (t.Y - y0) / (y1 - y0) + 0.35 * (t.X - x0) / (x1 - x0) + 0.05 * rausch(k, k, 5, 1, seed)[:t.h, :t.w]
    f = misch(np.broadcast_to(np.asarray((0.022, 0.030, 0.034), F), t.f.shape), (0.17, 0.235, 0.30), glatt(v, 0.4, 1.3) * hell)
    f = f * (1 + 0.5 * (glatt(np.abs(v - 0.95), 0.10, 0.09)))[..., None]
    t.setze(m, np.full_like(t.X, z), f, True)


def b_front(t):
    """Front einer Zugmaschine (2,5 x 2,4 m): Scheibe, Grill, Scheinwerfer, Stoßstange"""
    feld(t, P, 0.0)
    scheibe(t, 0.14, 2.36, 1.22, 2.12, -0.02, 0.85, 5)
    for s in (0.42, 1.25):
        t.strich(s, 1.20, s + 0.62, 1.32, 0.012, 0.0, DUNKEL)
        t.strich(s + 0.3, 1.27, s + 0.72, 1.27, 0.007, 0.012, DUNKEL)
    # Sonnenblende
    t.kasten(0.06, 2.44, 2.16, 2.36, 0.05, (0.055, 0.056, 0.058), 0.02)
    # Grill mit Lamellen
    t.kasten(0.52, 1.98, 0.62, 1.12, 0.02, (0.05, 0.051, 0.053), 0.01)
    for i in range(6):
        t.kasten(0.56, 1.94, 0.655 + i * 0.075, 0.70 + i * 0.075, 0.04, (0.16, 0.165, 0.17), 0.008)
    t.kasten(1.10, 1.40, 0.88, 0.97, 0.055, (0.55, 0.56, 0.57), 0.01)
    # Stoßstange, Scheinwerfer, Trittstufen
    t.kasten(0.0, 2.5, 0.0, 0.50, 0.04, (0.115, 0.118, 0.122), 0.02)
    for x in (0.10, 1.90):
        t.kasten(x, x + 0.50, 0.17, 0.42, 0.05, (0.028, 0.028, 0.03), 0.02)
        for q in (0.14, 0.36):
            t.kugel(x + q, 0.295, 0.085, 0.03, (0.62, 0.64, 0.66), 0.5)
            t.ring(x + q, 0.295, 0.088, 0.016, 0.055, (0.45, 0.46, 0.47))
        t.kasten(x + 0.02, x + 0.48, 0.185, 0.205, 0.06, (0.66, 0.26, 0.02), 0.004)
    t.kasten(0.99, 1.51, 0.20, 0.32, 0.05, (0.66, 0.66, 0.63), 0.004)
    text(t, 'FF 26 12', 1.0, 0.205, 0.5, 0.11, (0.02, 0.02, 0.02), 0.001, FETT, 0.86)
    t.strich(0.02, 0.53, 2.48, 0.53, 0.008, 0.0, DUNKEL)
    wetter(t, 1221, 0.16, 0.9, 0.22, 0.2)


def b_seite(t):
    """Fahrerhaus von der Seite (2,6 x 2,4 m), vorn ist rechts: Tür, Fenster, Stufen, Radkasten"""
    feld(t, P, 0.0)
    # Türfuge
    for x0, y0, x1, y1 in ((1.10, 0.62, 1.10, 2.20), (1.10, 2.20, 2.34, 2.20), (2.34, 2.20, 2.50, 1.25), (2.50, 1.25, 2.50, 0.62), (1.10, 0.62, 1.42, 0.62)):
        t.strich(x0, y0, x1, y1, 0.007, -0.012, DUNKEL)
    p = [(1.20, 1.28), (2.42, 1.28), (2.27, 2.10), (1.20, 2.10)]
    e = np.full_like(t.X, 9)
    for k in range(4):
        (ax, ay), (bx, by) = p[k], p[(k + 1) % 4]
        e = np.minimum(e, ((bx - ax) * (t.Y - ay) - (by - ay) * (t.X - ax)) / math.hypot(bx - ax, by - ay))
    t.setze(e > -0.03, np.full_like(e, 0.008), GUMMI, True)
    v = (t.Y - 1.28) / 0.82 + 0.3 * (t.X - 1.2)
    t.setze(e > 0, np.full_like(e, -0.004), misch(np.broadcast_to(np.asarray((0.022, 0.030, 0.034), F), t.f.shape), (0.16, 0.22, 0.285), glatt(v, 0.4, 1.4) * 0.8), True)
    t.kasten(1.18, 1.42, 1.10, 1.16, 0.03, (0.06, 0.06, 0.062), 0.012)
    # kleines Fenster der Schlafkabine, Luftleitblech
    scheibe(t, 0.40, 0.82, 1.42, 1.98, 0.0, 0.7, 7)
    t.strich(0.98, 0.0, 0.98, 2.4, 0.006, -0.01, DUNKEL)
    # Radkasten und Stufen
    d = np.hypot(t.X - 1.85, (t.Y + 0.02))
    t.setze(d < 0.62, np.full_like(d, -0.05), (0.012, 0.012, 0.013), True)
    t.setze(np.abs(d - 0.63) < 0.05, 0.02 * np.sqrt(np.clip(1 - ((d - 0.63) / 0.05) ** 2, 0, 1)), (0.10, 0.102, 0.106), True)
    for y in (0.08, 0.36):
        t.kasten(2.52, 2.60, y, y + 0.05, 0.02, (0.35, 0.36, 0.37), 0.006)
        t.kasten(0.55, 1.12, y, y + 0.05, 0.02, (0.35, 0.36, 0.37), 0.006)
    t.kasten(0.0, 0.5, 0.05, 0.50, 0.03, (0.20, 0.205, 0.21), 0.03)
    text(t, 'MARENTA', 0.08, 0.68, 0.84, 0.24, (0.62, 0.62, 0.60), 0.0, FETT, 0.8)
    wetter(t, 1231, 0.16, 0.9, 0.22, 0.25)


def b_fenster_b(t):
    """Bürofenster aus Aluminium mit zwei Flügeln, drinnen Lamellen"""
    feld(t, (0.62, 0.63, 0.63), 0.03)
    for a, b in ((0.07, t.b / 2 - 0.03), (t.b / 2 + 0.03, t.b - 0.07)):
        t.kasten(a - 0.02, b + 0.02, 0.05, t.hh - 0.05, 0.045, (0.70, 0.71, 0.71), 0.006)
        scheibe(t, a + 0.035, b - 0.035, 0.105, t.hh - 0.105, 0.012, 0.75, 9, (0.05, 0.05, 0.05))
    m = (t.Y > t.hh * 0.42) & (t.f[..., 0] < 0.2) & (t.X < t.b / 2)
    t.f = np.where(m[..., None], t.f * 0.55 + np.asarray((0.17, 0.165, 0.15), F) * (0.45 + 0.55 * (np.sin(t.Y * 2 * math.pi / 0.05) > -0.3))[..., None], t.f)
    t.kasten(t.b / 2 - 0.028, t.b / 2 + 0.028, 0.03, t.hh - 0.03, 0.05, (0.66, 0.67, 0.67), 0.006)
    t.strich(t.b / 2 + 0.05, t.hh * 0.45, t.b / 2 + 0.05, t.hh * 0.56, 0.008, 0.052, (0.4, 0.4, 0.4))
    wetter(t, 1241, 0.05, 0.6, 0.05, 0)


def b_tuer_b(t):
    """Stahltür mit kleinem Fenster, Drücker, Lüftungsschlitzen"""
    feld(t, (0.60, 0.60, 0.59), 0.03)
    t.kasten(0.05, t.b - 0.05, 0.01, t.hh - 0.05, 0.015, P, 0.005)
    t.strich(0.047, 0.0, 0.047, t.hh - 0.05, 0.004, 0.0, DUNKEL)
    scheibe(t, 0.32, t.b - 0.32, 1.40, 1.86, 0.0, 0.7, 11, (0.40, 0.40, 0.40))
    for i in range(5):
        t.kasten(0.30, t.b - 0.30, 0.20 + i * 0.05, 0.225 + i * 0.05, 0.026, P, 0.008)
    t.kasten(t.b - 0.17, t.b - 0.12, 0.96, 1.16, 0.024, (0.45, 0.45, 0.44), 0.004)
    t.strich(t.b - 0.145, 1.08, t.b - 0.27, 1.08, 0.011, 0.045, (0.52, 0.52, 0.52))
    for y in (0.3, 1.1, 1.9):
        t.kasten(0.03, 0.065, y - 0.06, y + 0.06, 0.035, (0.5, 0.5, 0.49), 0.006)
    t.kasten(0.12, t.b - 0.12, 0.015, 0.14, 0.017, (0.46, 0.46, 0.46), 0.001)
    wetter(t, 1251, 0.30, 0.8, 0.10, 0.4)


def b_rolltor(t):
    """Rolltor: Lamellen zu 10 cm, unten die Gummileiste kommt aus dem Spiel"""
    p = (t.Y / 0.10) % 1
    feld(t, P, 0.0)
    t.z = 0.014 * np.sqrt(np.clip(1 - ((p - 0.55) / 0.5) ** 2, 0, 1)) - 0.012 * glatt(p, 0.07, 0.03)
    t.f = t.f * (1 - 0.35 * glatt(p, 0.10, 0.03) + 0.05 * glatt(p, 0.6, 0.85))[..., None]
    wetter(t, 1261, 0.40, 0.8, 0.0, 0.45)


def b_schild(t):
    """Schilder: vier Zeilen zu 30 cm"""
    feld(t, (0.62, 0.62, 0.60), 0)
    h = t.hh / 4
    for i, (s, g, f) in enumerate((('HAFENMEISTEREI', (0.030, 0.075, 0.17), (0.72, 0.72, 0.68)), ('25 t', (0.045, 0.045, 0.045), (0.72, 0.52, 0.05)),
                                  ('VORSICHT KRAN', (0.66, 0.43, 0.03), (0.03, 0.03, 0.03)), ('LAGER 3   TOR B', (0.66, 0.66, 0.63), (0.03, 0.045, 0.08)))):
        y = t.hh - (i + 1) * h
        t.kasten(0, t.b, y, y + h, 0.006, g, 0.003)
        text(t, s, 0.04, y + 0.03, t.b - 0.08, h - 0.06, f, 0.0005, FETT, 0.92, 0.12, 1271 + i)
        e = np.minimum(np.minimum(t.X, t.b - t.X), np.minimum(t.Y - y, y + h - t.Y))
        t.f = np.where(((e > 0.012) & (e < 0.02))[..., None], np.asarray(f, F), t.f)
    wetter(t, 1275, 0.25, 0.7, 0, 0.3)


def b_schalt(t):
    """Schaltschrank mit Türfuge, Schloss, Warnzeichen, Lüftung"""
    feld(t, P, 0.0)
    t.kasten(0.02, t.b - 0.02, 0.02, t.hh - 0.02, 0.018, P, 0.008)
    t.strich(t.b / 2, 0.03, t.b / 2, t.hh - 0.03, 0.005, 0.012, DUNKEL)
    for y in (0.35, 0.8):
        t.kasten(t.b / 2 + 0.03, t.b / 2 + 0.06, y, y + 0.09, 0.03, (0.10, 0.10, 0.105), 0.006)
    for i in range(5):
        t.kasten(0.10, 0.30, 0.10 + i * 0.03, 0.116 + i * 0.03, 0.026, (0.6, 0.6, 0.6), 0.005)
    # gelbes Dreieck
    x, y = 0.2, 0.86
    m = (t.Y > y) & ((t.Y - y) < 0.17 - np.abs(t.X - x) * 1.72)
    t.setze(m, np.full_like(t.X, 0.019), (0.70, 0.47, 0.03), True)
    t.strich(x + 0.012, y + 0.12, x - 0.01, y + 0.07, 0.006, 0.02, (0.02, 0.02, 0.02), 0.1)
    t.strich(x - 0.01, y + 0.07, x + 0.012, y + 0.075, 0.005, 0.02, (0.02, 0.02, 0.02), 0.1)
    t.strich(x + 0.012, y + 0.075, x - 0.006, y + 0.025, 0.006, 0.02, (0.02, 0.02, 0.02), 0.1)
    wetter(t, 1281, 0.25, 0.7, 0.06, 0.4)


def b_karton(t):
    """Stapel aus Kartons: drei Lagen, versetzt, Klebeband, Aufdruck"""
    feld(t, (0.05, 0.035, 0.022), -0.05)
    r = np.random.default_rng(1291)
    for i in range(3):
        y0, y1 = i * t.hh / 3, (i + 1) * t.hh / 3
        kanten = [0, 0.38, 0.79, 1.2] if i % 2 == 0 else [0, 0.58, 1.2]
        for a, b in zip(kanten[:-1], kanten[1:]):
            c = np.asarray((0.40, 0.255, 0.135), F) * r.uniform(0.82, 1.12)
            z = r.uniform(-0.012, 0.0)
            t.kasten(a + 0.004, b - 0.004, y0 + 0.003, y1 - 0.004, z, c, 0.008)
            ym = (y0 + y1) / 2
            t.kasten(a + 0.006, b - 0.006, ym - 0.028, ym + 0.028, z + 0.0008, (0.50, 0.36, 0.21), 0.0004)
            t.strich(a + 0.01, ym, b - 0.01, ym, 0.0016, z, (0.16, 0.10, 0.055), 0.0)
            if b - a > 0.4:
                t.kasten(b - 0.19, b - 0.05, y0 + 0.05, y0 + 0.13, z + 0.001, (0.66, 0.66, 0.63), 0.0004)
                for k in range(9):
                    x = b - 0.18 + k * 0.013
                    t.kasten(x, x + r.uniform(0.003, 0.008), y0 + 0.065, y0 + 0.115, z + 0.0012, (0.04, 0.04, 0.04), 0.0001)
                # Pfeile "oben"
                for q in (0.06, 0.13):
                    t.strich(a + q, y0 + 0.24, a + q, y0 + 0.31, 0.006, z, (0.10, 0.065, 0.035), 0.0)
                    t.strich(a + q - 0.025, y0 + 0.285, a + q, y0 + 0.315, 0.005, z, (0.10, 0.065, 0.035), 0.0)
                    t.strich(a + q + 0.025, y0 + 0.285, a + q, y0 + 0.315, 0.005, z, (0.10, 0.065, 0.035), 0.0)
    t.altern(1292, 0.10)


def b_wickel(t):
    """Palette mit Folie umwickelt: Säcke oder Kartons scheinen durch, Falten, Glanz"""
    feld(t, (0.05, 0.05, 0.05), 0.0)
    r = np.random.default_rng(1301)
    for i in range(5):
        y0, h = i * t.hh / 5, t.hh / 5
        for k in range(4):
            x0 = k * 0.4 - (0.0 if i % 2 else 0.2)
            c = np.asarray((0.46, 0.33, 0.20) if (i + k) % 3 else (0.58, 0.57, 0.53), F) * r.uniform(0.85, 1.08)
            t.kasten(x0 + 0.004, x0 + 0.396, y0 + 0.003, y0 + h - 0.003, 0.02, c, 0.012)
            t.setze((np.abs(t.Y - y0 - h * 0.5) < 0.021) & (np.abs(t.X - x0 - 0.2) < 0.194), t.z + 0.0003, c * 0.72)
            t.setze((np.abs(t.Y - y0 - h * 0.78) < 0.012) & (np.abs(t.X - x0 - 0.10) < 0.055), t.z + 0.0003, (0.08, 0.13, 0.22))
    k = max(t.w, t.h)
    # Folie: über den Fugen gespannt, waagerechte Reckfalten, die sich zu den Ecken hin fächern, Bahnen leicht schräg
    p = 40
    t.z = weich(np.pad(t.z, p, mode='edge'), 7)[p:-p, p:-p] * 0.55
    f1 = rausch(k, k, 210, 0.45, 1302, tief=8, zug=(1.0, 11))[:t.h, :t.w]
    f2 = rausch(k, k, 40, 0.6, 1303, tief=3, zug=(1.0, 5))[:t.h, :t.w]
    t.z = t.z + 0.0007 * f1 + 0.0012 * f2
    t.f = misch(t.f, (0.50, 0.54, 0.56), np.clip(0.36 + 0.05 * f2, 0.2, 0.6))
    bahn = (t.Y + 0.045 * t.X) / 0.17
    q = np.abs(bahn - np.round(bahn)) * 0.17
    t.f = misch(t.f, (0.72, 0.76, 0.78), 0.30 * glatt(q, 0.005, 0.0) + 0.10 * (np.floor(bahn) % 2))
    t.f = misch(t.f, (0.90, 0.93, 0.95), 0.62 * glatt(f1 + 0.7 * f2, 2.0, 3.0))
    t.z = t.z + 0.0012 * glatt(q, 0.004, 0.0)
    t.kasten(0.78, 1.0, 0.62, 0.78, 0.012, (0.68, 0.68, 0.65), 0.001)
    text(t, 'ISOLANA', 0.79, 0.70, 0.20, 0.06, (0.03, 0.04, 0.08))
    for i in range(3):
        t.strich(0.80, 0.685 - i * 0.02, 0.96, 0.685 - i * 0.02, 0.003, 0.012, (0.1, 0.1, 0.1), 0)


def b_palette(t):
    """Europalette von vorn: Deckbretter, Klötze, Bodenbrett, dazwischen dunkel"""
    feld(t, (0.012, 0.010, 0.008), -0.10)
    r = np.random.default_rng(1311)
    k = max(t.w, t.h)
    g = rausch(k, k, 200, 0.4, 1312, tief=8, zug=(1, 0.06))[:t.h, :t.w]
    for a, b in ((0.0, 0.10), (0.5275, 0.6725), (1.10, 1.2)):
        t.kasten(a, b, 0.02, 0.10, -0.004, np.asarray((0.36, 0.26, 0.16), F) * r.uniform(0.8, 1.1), 0.003, (0.12 * g, 0.0005 * g))
    t.kasten(0, t.b, 0.0, 0.022, 0.0, (0.34, 0.245, 0.15), 0.002, (0.14 * g, 0.0005 * g))
    t.kasten(0, t.b, 0.10, 0.122, 0.0, (0.38, 0.275, 0.17), 0.002, (0.14 * g, 0.0005 * g))
    t.kasten(0, t.b, 0.122, t.hh, 0.002, (0.42, 0.31, 0.195), 0.002, (0.14 * g, 0.0005 * g))
    t.altern(1313, 0.12)


def b_trasse(t):
    """Kabeltrasse von der Seite: gelochtes Blech, darin Kabel"""
    feld(t, (0.10, 0.10, 0.105), -0.03)
    r = np.random.default_rng(1321)
    for i in range(7):
        y = 0.13 + i * 0.022 + r.normal(0, 0.003)
        c = [(0.03, 0.03, 0.032), (0.03, 0.03, 0.032), (0.22, 0.22, 0.22), (0.30, 0.10, 0.03), (0.03, 0.05, 0.10)][r.integers(5)]
        yy = y + 0.006 * np.sin(t.X * 2 * math.pi / 2.4 * r.integers(1, 4) + r.uniform(0, 6))
        q = 0.012 ** 2 - (t.Y - yy) ** 2
        t.setze(q > 0, -0.005 + np.sqrt(np.maximum(q, 0)), c)
    e = np.minimum(t.Y - 0.0, 0.13 - t.Y)
    t.setze(e > 0, np.full_like(e, 0.02), (0.52, 0.53, 0.54), True)
    m = (np.abs((t.X / 0.05) % 1 - 0.5) < 0.28) & (np.abs(t.Y - 0.065) < 0.02)
    t.z = np.where(m, -0.01, t.z)
    t.f = np.where(m[..., None], np.asarray((0.05, 0.05, 0.052), F), t.f)
    wetter(t, 1322, 0.05, 0.4, 0, 0)


def b_loch(t):
    """Regalständer mit Lochreihen (läuft senkrecht)"""
    feld(t, P, 0.0)
    for x in (0.028, 0.072):
        for i in range(20):
            y = 0.025 + i * 0.05
            m = (np.abs(t.X - x) < 0.007) & (np.abs(t.Y - y) < 0.016)
            t.z = np.where(m, -0.02, t.z)
            t.f = np.where(m[..., None], np.asarray((0.03, 0.03, 0.032), F), t.f)
    t.z -= 0.006 * glatt(np.abs(t.X - 0.05), 0.012, 0.006)
    wetter(t, 1331, 0.30, 0.6, 0, 0.2)


def b_feuer(t):
    """Feuerlöscher unter seinem Schild"""
    t.kasten(0.05, 0.30, 0.66, 0.89, 0.004, (0.55, 0.030, 0.022), 0.002)
    t.strich(0.17, 0.70, 0.17, 0.80, 0.028, 0.004, (0.7, 0.7, 0.68), 0.05)
    t.strich(0.17, 0.82, 0.21, 0.83, 0.008, 0.004, (0.7, 0.7, 0.68), 0.05)
    t.strich(0.175, 0.10, 0.175, 0.44, 0.075, 0.0, (0.50, 0.022, 0.016), 0.9)
    t.kasten(0.115, 0.235, 0.20, 0.33, 0.07, (0.62, 0.61, 0.57), 0.004)
    t.strich(0.175, 0.50, 0.175, 0.55, 0.022, 0.02, (0.05, 0.05, 0.05))
    t.strich(0.12, 0.57, 0.23, 0.56, 0.010, 0.03, (0.05, 0.05, 0.05))
    t.strich(0.19, 0.53, 0.27, 0.42, 0.009, 0.03, (0.03, 0.03, 0.03))
    t.strich(0.27, 0.42, 0.262, 0.16, 0.009, 0.03, (0.03, 0.03, 0.03))


def b_fabrik(t):
    """Fenster des Speichers: Stichbogen aus hochkant gestellten Ziegeln, Eisensprossen, einzelne Scheiben fehlen"""
    feld(t, (0.02, 0.018, 0.016), -0.05)
    r = np.random.default_rng(1341)
    x0, x1, y0, y1 = 0.12, t.b - 0.12, 0.14, 1.58
    # Scheiben
    nx, ny = 6, 5
    for i in range(nx):
        for j in range(ny):
            a, b = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
            c, d = y0 + (y1 + 0.16 - y0) * j / ny, y0 + (y1 + 0.16 - y0) * (j + 1) / ny
            q = r.random()
            if q < 0.10:
                f = np.asarray((0.008, 0.008, 0.009), F)
            elif q < 0.17:
                f = np.asarray((0.26, 0.19, 0.115), F)
            else:
                k = r.uniform(0.5, 1.25)
                f = np.asarray((0.055, 0.072, 0.082), F) * k + np.asarray((0.10, 0.13, 0.155), F) * k * glatt(t.Y - c + 0.4 * (t.X - a), 0.1, 0.5)[..., None]
            m = (t.X >= a) & (t.X < b) & (t.Y >= c) & (t.Y < d)
            t.setze(m, -0.03 + 0.004 * r.normal() * (t.X - a), f, True)
    for i in range(nx + 1):
        x = x0 + (x1 - x0) * i / nx
        t.kasten(x - 0.013, x + 0.013, y0, y1 + 0.2, -0.012, (0.15, 0.155, 0.15), 0.004)
    for j in range(ny + 1):
        y = y0 + (y1 + 0.16 - y0) * j / ny
        t.kasten(x0, x1, y - 0.013, y + 0.013, -0.010, (0.15, 0.155, 0.15), 0.004)
    wetter(t, 1345, 0.38, 0.6, 0, 0.4)
    # Stichbogen: Mitte weit unten
    cx, R = t.b / 2, 3.3
    cy = y1 + 0.17 - R
    d = np.hypot(t.X - cx, t.Y - cy)
    w = (t.X - cx) / np.maximum(0.1, t.Y - cy)
    ueber = d > R
    s = np.abs((w * R / 0.082) % 1 - 0.5) * 0.082
    nr = np.floor(w * R / 0.082).astype(int)
    ton = (0.8 + 0.4 * np.abs(np.sin(nr * 12.9898)))[..., None]
    n1 = rausch(t.w, t.w, 120, 0.5, 1346)[:t.h, :t.w]
    zg = np.asarray((0.34, 0.135, 0.08), F) * ton * (1 + 0.12 * n1)[..., None]
    zg = misch(zg, (0.38, 0.34, 0.285), glatt(np.minimum(0.041 - s, np.minimum(d - R, R + 0.235 - d)), 0.009, 0.005))
    m = ueber & (d < R + 0.24) & (t.Y > y1 - 0.3)
    t.setze(m, np.where(m, 0.012 * glatt(np.minimum(0.041 - s, d - R), 0.003, 0.009), -0.1), zg, True)
    oben = d >= R + 0.24
    # Laibung und Sohlbank
    for a, b in ((0.0, x0), (x1, t.b)):
        m = (t.X >= a) & (t.X <= b) & ~ueber
        lage = np.floor(t.Y / 0.08).astype(int)
        fuge = np.minimum((t.Y / 0.08) % 1, 1 - (t.Y / 0.08) % 1) * 0.08
        f = np.asarray((0.32, 0.125, 0.075), F) * (0.8 + 0.4 * np.abs(np.sin(lage * 7.31 + a * 3)))[..., None] * (1 + 0.12 * n1)[..., None]
        t.setze(m, 0.010 * glatt(fuge, 0.004, 0.008), misch(f, (0.38, 0.34, 0.285), glatt(fuge, 0.007, 0.004)), True)
    t.kasten(0.0, t.b, 0.0, 0.14, 0.05, (0.42, 0.40, 0.36), 0.012)
    t.f[..., 0] *= 1 + 0.05 * n1
    t.a = (~oben).astype(F)


# Name: Breite, Höhe (m), Bildpunkte je Meter im großen Blatt, Funktion, durchscheinend (Alpha)
TEILE = {
    'tuer_c': (2.18, 2.32, 320, b_tuer_c, 0), 'pfosten': (0.16, 2.60, 320, b_pfosten, 0), 'holm': (2.40, 0.14, 320, b_holm, 0), 'iso': (1.80, 0.90, 280, b_iso, 1),
    'platte': (2.40, 1.00, 270, b_platte, 0), 'stuetze': (1.00, 2.40, 270, b_stuetze, 0), 'leiter': (0.50, 1.20, 280, b_leiter, 1), 'gitterrost': (1.00, 1.00, 220, b_gitterrost, 0), 'warn': (1.20, 0.30, 270, b_warn, 0),
    'lackb': (2.40, 0.60, 320, b_lackb, 0), 'betonb': (1.00, 1.00, 240, b_betonb, 0), 'rad': (1.00, 1.00, 330, b_rad, 1), 'profil': (1.00, 0.28, 220, b_profil, 0),
    'front': (2.50, 2.40, 210, b_front, 0), 'seite': (2.60, 2.40, 210, b_seite, 0), 'fenster_b': (1.60, 1.30, 210, b_fenster_b, 0), 'tuer_b': (1.10, 2.20, 230, b_tuer_b, 0),
    'rolltor': (2.40, 1.20, 200, b_rolltor, 0), 'schild': (2.40, 1.20, 200, b_schild, 0), 'schalt': (0.80, 1.20, 230, b_schalt, 0), 'karton': (1.20, 1.10, 290, b_karton, 0),
    'wickel': (1.20, 1.10, 260, b_wickel, 0), 'palette': (1.20, 0.144, 320, b_palette, 0), 'trasse': (2.40, 0.30, 220, b_trasse, 0), 'loch': (0.10, 1.00, 440, b_loch, 0),
    'feuer': (0.35, 0.90, 290, b_feuer, 1), 'fabrik': (2.40, 2.05, 210, b_fabrik, 1),
}


def blatt():
    """setzt die Teile aufs Blatt wie haeuser.blatt, nur mit eigener Liste und eigenem Ordner"""
    H.TEILE = TEILE
    json_ziel = os.path.join(ROOT, 'src', 'world', 'arenenblatt.json')
    haus = os.path.join(ROOT, 'src', 'world', 'haeuserblatt.json')
    with open(haus, 'rb') as f:
        alt = f.read()
    try:
        H.blatt()
        with open(haus, 'rb') as f:
            neu = f.read()
    finally:
        # H.blatt schreibt seine Liste an den Platz der Häuser: dort die alte zurücklegen
        with open(haus, 'wb') as f:
            f.write(alt)
    with open(json_ziel, 'wb') as f:
        f.write(neu)


if __name__ == '__main__':
    for was in WAS:
        t0 = time.time()
        globals()[was]()
        print(f'FERTIG {was} {time.time() - t0:.0f} s', flush=True)
