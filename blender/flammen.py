"""Flammen der Brandgranate und brennender Stellen: 16 Bilder zu 128 x 256, die ohne Sprung im Kreis laufen.

Eine Gas-Simulation in dieser Größe wird zu einer gefüllten Wolke, einzelne Zungen sieht man kaum. Deshalb sind die Flammen
hier gerechnet: mehrere Zungen, die nach oben schmaler werden, vom aufsteigenden Rauschen verbogen und oben abgerissen.
Das Rauschen ist in der Höhe endlos und steigt je Schleife um ganze Kacheln, so passt das letzte Bild an das erste.

  python blender/flammen.py [<Vorschau.png>]    ersetzt nur Zeile 5 in atlas.webp und atlas_klein.webp (braucht numpy und ffmpeg)
  effekte.py benutzt flammen() beim Neubau des ganzen Atlas.
Rot = Glut (schon mit der Deckung malgenommen), Alpha = Deckung.
"""
import os
import subprocess
import sys

import numpy as np

H, B, BILDER = 256, 128, 16
AUS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'assets', 'textures', 'effekte')


def rauschen(saat, fx, fy, stufen=3):
    """glattes Rauschen (-1 bis 1), in beiden Richtungen endlos; fx, fy: Wellen je Kachel (2 x 256 breit, 256 hoch)"""
    r = np.random.default_rng(saat)
    y, x = np.fft.fftfreq(H)[:, None] * H, np.fft.fftfreq(2 * B)[None] * 2 * B
    f = np.zeros((H, 2 * B))
    for i in range(stufen):
        k = 2 ** i
        ring = np.exp(-((np.hypot(x / (fx * k), y / (fy * k)) - 1) / 0.45) ** 2)
        g = np.real(np.fft.ifft2(np.fft.fft2(r.standard_normal((H, 2 * B))) * ring))
        f += g / g.std() * 0.55 ** i
    return np.clip(f / f.std() / 2.2, -1.4, 1.4)


def stufe(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bei(tex, x, y):
    """Rauschbild an der Stelle x (0 bis 1 = Breite der Flamme), y (0 bis 1 = Höhe) weich ablesen"""
    u, v = (x * B) % (2 * B), (y * H) % H
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    s, t = u - i, v - j
    p = lambda a, b: tex[(j + b) % H, (i + a) % (2 * B)]
    return (p(0, 0) * (1 - s) + p(1, 0) * s) * (1 - t) + (p(0, 1) * (1 - s) + p(1, 1) * s) * t


def flammen():
    """(16, 256, 128) Glut und Deckung, Zeile 0 ist oben"""
    x, y = np.meshgrid((np.arange(B) + 0.5) / B, 1 - (np.arange(H) + 0.5) / H)
    gross, mittel, fein = rauschen(3, 2.2, 1.6, 2), rauschen(8, 5, 3, 3), rauschen(21, 13, 5, 3)
    # Zungen: Mitte, Höhe, halbe Breite am dicksten Punkt, Phase, wie oft sie je Schleife hochschlägt
    zungen = [(0.50, 0.90, 0.150, 0.0, 1), (0.34, 0.66, 0.115, 2.1, 2), (0.67, 0.72, 0.120, 4.0, 1), (0.23, 0.42, 0.085, 1.0, 2),
              (0.79, 0.45, 0.085, 5.2, 2), (0.44, 0.60, 0.090, 3.1, 1), (0.58, 0.52, 0.090, 0.7, 2)]
    glut, deckt = np.zeros((BILDER, H, B)), np.zeros((BILDER, H, B))
    for n in range(BILDER):
        t = n / BILDER
        # aufsteigende Wirbel: unten ruhig, nach oben immer stärker verbogen
        w = 0.17 * y ** 0.9 * bei(gross, x, y * 0.8 - t) + 0.055 * (0.25 + y) * bei(mittel, x + 0.3, y - 2 * t)
        q = x + w
        f = np.zeros((H, B))
        for m, hoch, dick, ph, mal in zungen:
            h = hoch * (0.84 + 0.16 * np.sin(2 * np.pi * mal * t + ph))
            s = np.clip(y / h, 0, 1.4)
            # Tropfenform: unten etwas eingezogen, dick bei einem Fünftel, spitz nach oben
            form = dick * (0.62 + 0.38 * stufe(0, 0.2, s)) * np.clip(1 - s, 0, 1) ** 0.62
            d = (1 - np.abs(q - m) / np.maximum(form, 1e-3)) * (s < 0.97)
            f = np.maximum(f, np.clip(d, 0, 1) * (1 - 0.35 * s)) + 0.22 * np.clip(d, 0, 1) * np.minimum(f, 1)
        # Fasern und Löcher, die mit hochlaufen; oben fressen sie die Zungen auf, bis sie abreißen
        faser = 0.6 * bei(mittel, x * 1.1 + 0.55 * w, y - 2 * t) + 0.5 * bei(fein, x + 0.8 * w, y - 3 * t)
        f = np.where(f > 0, f - (0.12 + 0.62 * y) * (0.45 + 0.6 * faser) + 0.05, 0)
        # weicher Fuß: Feuer hat keine Unterkante
        fuss = stufe(0.0, 0.13 + 0.05 * bei(mittel, x, -t), y - 0.012 - 0.42 * (x - 0.5) ** 2)
        rand = stufe(0, 0.07, x) * stufe(0, 0.07, 1 - x) * stufe(0, 0.05, 1 - y)
        deckt[n] = stufe(0.0, 0.3, f) * fuss * rand
        # innen und unten am heißesten, an den Rändern und Spitzen orange bis rot
        warm = stufe(0.05, 0.95, f) * (1 - 0.55 * y) * (0.82 + 0.34 * faser)
        glut[n] = np.clip(0.27 + 0.62 * warm, 0, 1) * deckt[n]
    return glut, np.clip(deckt * 0.96, 0, 1)


def ersetze(name, teiler, guete):
    pfad = os.path.join(AUS, name)
    n = 2048 // teiler
    a = np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', pfad, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], capture_output=True, check=True).stdout,
                      np.uint8).reshape(n, n, 4).copy()
    g, d = flammen()
    if teiler == 2:
        halb = lambda v: (v[:, ::2, ::2] + v[:, 1::2, ::2] + v[:, ::2, 1::2] + v[:, 1::2, 1::2]) / 4
        g, d = halb(g), halb(d)
    z, b = H // teiler, B // teiler
    for i in range(BILDER):
        a[5 * z:6 * z, i * b:(i + 1) * b] = (np.stack([g[i], g[i], g[i], d[i]], -1) * 255 + 0.5).astype(np.uint8)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{n}x{n}', '-i', '-', '-c:v', 'libwebp', '-quality', str(guete),
                    '-compression_level', '6', pfad], input=a.tobytes(), check=True)
    print(name, os.path.getsize(pfad) // 1024, 'KB')


def vorschau(pfad):
    """so etwa im Spiel, auf mittelhellem Grund"""
    g, d = flammen()
    farbe = np.stack([2.5 * g * (0.55 + 0.45 * g), 1.8 * g ** 2, 0.5 * g ** 4], -1) * 1.15 / np.maximum(d, 0.3)[..., None]
    v = farbe * d[..., None] * 0.94 + np.array([0.30, 0.24, 0.18]) * (1 - 0.94 * d[..., None])
    v = np.clip(v / (1 + 0.25 * v), 0, 1) ** (1 / 2.2)
    v = np.concatenate([np.concatenate(list(v[:8]), 1), np.concatenate(list(v[8:]), 1)], 0)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{8 * B}x{2 * H}', '-i', '-', pfad], input=(v * 255).astype(np.uint8).tobytes(), check=True)


if __name__ == '__main__':
    if len(sys.argv) > 1:
        vorschau(sys.argv[1])
    else:
        ersetze('atlas.webp', 1, 84)
        ersetze('atlas_klein.webp', 2, 80)
