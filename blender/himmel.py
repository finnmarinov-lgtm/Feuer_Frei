"""Wolken des Himmels als eigenes Bild (Aufruf über Blender, nur wegen numpy und dem HDR-Leser):

    blender --background --factory-startup --python blender/himmel.py

Liest assets-src/hdri/sky.hdr (das große Original, siehe scripts/himmel-klein.mjs) und trennt die Wolken vom blauen Himmel: Je Bildpunkt wird geschätzt, wie viel Wolke dort
steht (Farbe zwischen klarem Himmel und Grau) und wie hell sie ist. Der blaue Himmel, die Sonne und ihr Lichthof kommen im
Spiel aus einer Formel (src/world/himmel.js), deshalb können die Wolken ziehen, ohne dass die Sonne mitwandert.

Das Bild liegt als Scheibe vor: Zenit in der Mitte, Horizont am Rand (stereografisch, dadurch am Horizont am feinsten).
Rot, Blau: Anteil der Wolke, Grün: Wurzel aus Anteil mal Helligkeit durch HELL. Das HDR hat nur 5,7 Punkte je Grad, am
Bildschirm sieht man 15 bis 20. Deshalb bekommen die Ränder beim Vergrößern zerfaserte und die Flächen blumenkohlartige
Feinheiten aus Rauschen dazu.
"""
import os
import subprocess

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUS = os.path.join(ROOT, 'public', 'assets', 'textures', 'himmel')
HELL = 2.2
RAND = 0.49


def lies(pfad):
    im = bpy.data.images.load(pfad)
    w, h = im.size
    p = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(p)
    return p.reshape(h, w, 4)[::-1, :, :3].copy()


def weich(a, r, rund=True):
    """Kastenfilter dreimal: fast eine Glocke; waagerecht umlaufend"""
    for _ in range(3):
        for achse in (0, 1):
            n = 2 * r + 1
            if achse == 1 and rund:
                b = np.concatenate([a[:, -r - 1:], a, a[:, :r]], 1)
            else:
                b = np.concatenate([np.repeat(np.take(a, [0], achse), r + 1, achse), a, np.repeat(np.take(a, [-1], achse), r, achse)], achse)
            c = np.cumsum(b, achse, dtype=np.float64)
            a = ((np.take(c, range(n, c.shape[achse]), achse) - np.take(c, range(0, c.shape[achse] - n), achse)) / n).astype(np.float32)
    return a


def stufe(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def trennen(p):
    """Anteil und Helligkeit der Wolken je Bildpunkt des HDR"""
    h, w = p.shape[:2]
    y = (np.arange(h) + 0.5) / h * np.pi
    x = ((np.arange(w) + 0.5) / w - 0.5) * 2 * np.pi
    hell = p @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    sy, sx = np.unravel_index(hell.argmax(), hell.shape)
    richt = lambda yy, xx: (np.sin(yy) * np.cos(xx), np.cos(yy), np.sin(yy) * np.sin(xx))
    S = richt(y[sy], x[sx])
    D = richt(y[:, None], x[None, :])
    sonne = np.arccos(np.clip(sum(a * b for a, b in zip(S, D)), -1, 1))
    s = p[..., 0] / np.maximum(p[..., 2], 1e-4)
    # Farbe des klaren Himmels je Höhe: die blauesten Stellen der Zeile, geglättet
    blau = np.percentile(s, 6, axis=1)
    blau = np.convolve(np.pad(blau, 12, 'edge'), np.ones(25) / 25, 'valid')
    blau = np.maximum.accumulate(np.where(np.arange(h) > h * 0.3, blau, 0)) * (np.arange(h) > h * 0.3) + blau * (np.arange(h) <= h * 0.3)
    s0 = blau[:, None] + 0.05
    # zur Sonne hin ist auch der klare Himmel blasser
    s0 = s0 + 0.2 * np.exp(-(sonne / 0.42) ** 2)
    a = np.clip((s - s0) / np.maximum(0.7 - s0, 0.08), 0, 1)
    # tief am Horizont ist alles grau: Dort zählt, was heller ist als der Dunst ringsum
    um = weich(hell[..., None], 60)[..., 0]
    kontrast = stufe(0.96, 1.35, hell / um)
    tief = stufe(np.radians(9), np.radians(4), np.pi / 2 - y)[:, None]
    a = a * (1 - tief) + kontrast * tief
    a = np.clip((a - 0.05) / 0.9, 0, 1)
    # Löcher im Inneren (bläuliche Schatten) schließen, einzelne Krümel weg
    a = a + (1 - a) * stufe(0.62, 0.9, weich(a[..., None], 7)[..., 0])
    a = a * stufe(0.03, 0.14, weich(a[..., None], 5)[..., 0])
    # Helligkeit der Wolke allein: Am Rand scheint der dunklere Himmel durch, den abziehen. Wo fast nichts mehr da ist,
    # gilt die Helligkeit von nebenan, sonst bekommen die Wolken dunkle Säume
    klar = np.percentile(hell, 12, axis=1)
    klar = np.convolve(np.pad(klar, 12, 'edge'), np.ones(25) / 25, 'valid')[:, None]
    rein = np.clip((hell - (1 - a) * klar) / np.maximum(a, 0.2), 0, 9)
    g = (a ** 3)[..., None]
    nah = weich(rein[..., None] * g, 4)[..., 0] / np.maximum(weich(g, 4)[..., 0], 1e-4)
    m = stufe(0.35, 0.85, a)
    hell = np.where(weich(g, 4)[..., 0] > 0.002, rein * m + np.maximum(nah, rein * m) * (1 - m), np.maximum(rein, 0.7))
    # Wolken zur Sonne hin sind im HDR um ein Vielfaches heller als gegenüber und wären im Spiel nur weiße Flächen: die
    # Helligkeit im Großen angleichen, die Zeichnung im Kleinen behalten
    g = (a ** 2)[..., None]
    gross = weich(hell[..., None] * g, 26)[..., 0] / np.maximum(weich(g, 26)[..., 0], 1e-3)
    gross = np.clip(gross, 0.35, 9)
    hell = (hell / gross) ** 1.15 * 0.84 * gross ** 0.3
    # unmittelbar vor der Sonne keine Wolke, sonst stünde sie im Spiel dahinter
    a *= 0.25 + 0.75 * stufe(0.05, 0.17, sonne)
    b = np.minimum(hell, HELL) * (1 - 0.35 * np.exp(-(sonne / 0.2) ** 2))
    return a.astype(np.float32), b.astype(np.float32)


def holen(f, y, x):
    """f (h, w, k) an gebrochenen Stellen, kubisch (Catmull-Rom), waagerecht umlaufend"""
    h, w = f.shape[:2]
    y0, x0 = np.floor(y).astype(np.int32), np.floor(x).astype(np.int32)
    ty, tx = (y - y0)[..., None].astype(np.float32), (x - x0)[..., None].astype(np.float32)
    g = lambda t: (((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, (t - 1) * t * t / 2)
    gy, gx = g(ty), g(tx)
    aus = 0
    for j in range(4):
        zeile = 0
        yy = np.clip(y0 + j - 1, 0, h - 1)
        for i in range(4):
            zeile = zeile + f[yy, (x0 + i - 1) % w] * gx[i]
        aus = aus + zeile * gy[j]
    return aus


def rauschen(n, zellen, rng):
    """glattes Rauschen mit so vielen Zellen je Kante, Mittel 0, etwa -1 bis 1"""
    g = rng.random((zellen + 3, zellen + 3), dtype=np.float32) * 2 - 1
    t = np.arange(n, dtype=np.float32) / n * zellen
    i = t.astype(np.int32)
    f = t - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    a = g[i][:, i] * (1 - f) + g[i][:, i + 1] * f
    b = g[i + 1][:, i] * (1 - f) + g[i + 1][:, i + 1] * f
    return a * (1 - f[:, None]) + b * f[:, None]


def fbm(n, zellen, lagen, rng, ballig=False):
    s, k, g = 0, 1.0, 0.0
    for _ in range(lagen):
        r = rauschen(n, zellen, rng)
        s = s + ((1 - 2 * np.abs(r)) if ballig else r) * k
        g += k
        k *= 0.56
        zellen = int(zellen * 1.93)
    return s / g


def scheibe(a, b, n):
    h, w = a.shape
    v = ((np.arange(n, dtype=np.float32) + 0.5) / n - 0.5) / RAND
    X, Z = v[None, :], v[:, None]
    r2 = X * X + Z * Z
    r = np.sqrt(r2)
    hoehe = np.pi / 2 - 2 * np.arctan(r)
    rng = np.random.default_rng(11)
    # Ränder zerfasern: Die Stelle, an der gelesen wird, zittert um ein bis zwei Punkte des HDR
    y = (np.pi / 2 - hoehe) / np.pi * h - 0.5
    x = (np.arctan2(Z, X) / (2 * np.pi) + 0.5) * w - 0.5
    fein = n / 2048
    wx, wy = fbm(n, 90, 5, rng), fbm(n, 90, 5, rng)
    # in Länge ausgedrückt wird es zum Zenit hin mehr
    c = np.maximum(np.cos(hoehe), 0.12)
    f = holen(a[..., None], y + wy * 3.4, x + wx * 3.4 / c)
    a2 = np.clip(f[..., 0], 0, 1)
    # eigene Lesung der Helligkeit, sonst käme sie am Rand aus einer Division kleiner Zahlen
    hell = np.maximum(holen(b[..., None], y + wy * 3.4, x + wx * 3.4 / c)[..., 0], 0)
    n1, n2 = fbm(n, 150, 5, rng), fbm(n, 70, 6, rng, True)
    kante = 4 * a2 * (1 - a2)
    a3 = np.clip(a2 + 0.5 * n1 * kante + 0.14 * n2 * kante, 0, 1)
    a3 = 0.5 * a3 + 0.5 * stufe(0, 1, a3)
    hell = hell * (1 + 0.34 * n2 * stufe(0.35, 0.95, a2) + 0.1 * n1)
    # etwas mehr Zeichnung zwischen Licht und Schatten der Wolke
    hell = np.clip(hell, 0, HELL)
    a3 = a3 * stufe(1.012, 0.995, r)
    bild = np.stack([a3, np.sqrt(np.clip(a3 * hell / HELL, 0, 1)), a3], -1)
    return bild


def speichern(bild, name, q):
    os.makedirs(AUS, exist_ok=True)
    pfad = os.path.join(AUS, name)
    n = bild.shape[0]
    roh = pfad + '.roh'
    np.round(np.clip(bild, 0, 1) * 255).astype(np.uint8).tofile(roh)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{n}x{n}', '-i', roh,
                    '-pix_fmt', 'yuvj444p', '-q:v', str(q), pfad], check=True)
    os.remove(roh)
    print(f'BILD {name} {n}x{n} {os.path.getsize(pfad) / 1024:.0f} KB')


a, b = trennen(lies(os.path.join(ROOT, 'assets-src', 'hdri', 'sky.hdr')))
gross = scheibe(a, b, 2048)
speichern(gross, 'wolken_fein.jpg', 4)
speichern((gross[::2, ::2] + gross[1::2, ::2] + gross[::2, 1::2] + gross[1::2, 1::2]) / 4, 'wolken.jpg', 3)
