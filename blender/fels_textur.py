"""Kalkstein für die Felsen der Insel (seit 25.12.2026), wie an den Küsten Sardiniens: helles, warmes Grau, waagerechte
Schichten, Risse, vom Regen ausgewaschene Löcher, dazu schwarze, graugrüne und orange Flechten. Nahtlos kachelbar.

Aufruf (rechnet nur mit numpy, das bringt Blender mit):
  blender --background --factory-startup --python blender/fels_textur.py

Ergebnis in public/assets/textures/kalkfels/: diff.jpg (Farbe), nor.jpg (Relief, OpenGL-Richtung), arm.jpg (R: Verdeckung,
G: Rauheit, B: wo Moos wächst, wenn die Fläche nach oben zeigt). Eine Kachel ist im Spiel 2,2 m breit.
"""
import os
import subprocess

import numpy as np

N = 1024
AUS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets', 'textures', 'kalkfels')


def filtern(img, g):
    return np.real(np.fft.ifft2(np.fft.fft2(img) * g))


_f = np.fft.fftfreq(N)
_k = np.hypot(*np.meshgrid(_f, _f))
_k[0, 0] = 1


def rauschen(grenze, abfall, seed, flach=1.0):
    """kachelbares Rauschen (1/f^abfall bis zur Grenzfrequenz), 0 bis 1; flach kleiner 1: waagerecht gestreckt"""
    r = np.random.default_rng(seed)
    fx, fy = np.meshgrid(_f, _f)
    k = np.hypot(fx / flach, fy)
    k[0, 0] = 1
    amp = 1 / k ** abfall
    amp[k > grenze / N] = 0
    amp[0, 0] = 0
    out = filtern(r.normal(size=(N, N)), amp)
    lo, hi = np.percentile(out, [0.5, 99.5])
    return np.clip((out - lo) / (hi - lo), 0, 1)


def weich(img, s):
    return filtern(img, np.exp(-2 * (np.pi * s) ** 2 * np.where(_k == 1, 0, _k) ** 2))


def st(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


Y, X = np.mgrid[0:N, 0:N] / N
w1, w2 = rauschen(14, 1.4, 1), rauschen(14, 1.4, 2)


def zellen(g, seed, bieg=0.05):
    """Zellmuster (kachelbar): Abstand zum nächsten und übernächsten Punkt, Zufallswert der Zelle"""
    r = np.random.default_rng(seed)
    px, py, wert = r.random((g, g)), r.random((g, g)), r.random((g, g))
    u, v = (X + bieg * (w1 - 0.5)) * g, (Y + bieg * (w2 - 0.5)) * g
    iu, iv = np.floor(u).astype(int), np.floor(v).astype(int)
    f1, f2, z = np.full((N, N), 9.0), np.full((N, N), 9.0), np.zeros((N, N))
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            ci, cj = (iu + di) % g, (iv + dj) % g
            d = np.hypot(iu + di + px[cj, ci] - u, iv + dj + py[cj, ci] - v)
            nah = d < f1
            f2 = np.where(nah, f1, np.minimum(f2, d))
            z = np.where(nah, wert[cj, ci], z)
            f1 = np.where(nah, d, f1)
    return f1, f2, z


gross, mittel, fein = rauschen(9, 1.5, 3), rauschen(60, 1.15, 4), rauschen(380, 0.75, 5)
quer = rauschen(120, 1.2, 6, 5.0)
# Schichten: acht Bänke je Kachel, wellig, jede springt etwas anders vor; dazwischen eine dunkle Fuge
s = Y * 8 + 0.9 * (gross - 0.5) + 0.35 * (mittel - 0.5)
bank = np.random.default_rng(7).random(8)[np.floor(s).astype(int) % 8]
rand = np.minimum(s % 1, 1 - s % 1)
fuge = np.exp(-(rand / 0.07) ** 2) * st(rauschen(10, 1.2, 8), 0.3, 0.6)
# Risse: grob und fein, nicht jede Zellgrenze ist offen
a1, a2, _ = zellen(5, 11, 0.12)
riss = (1 - st(a2 - a1, 0.0, 0.05)) * st(rauschen(12, 1.3, 9), 0.38, 0.62)
b1, b2, block = zellen(13, 12, 0.10)
riss2 = (1 - st(b2 - b1, 0.0, 0.07)) * st(rauschen(16, 1.2, 10), 0.45, 0.7)
# ausgewaschene Löcher und Näpfe
c1, _, cz = zellen(30, 13, 0.03)
loch = (1 - st(c1, 0.08, 0.16 + 0.34 * cz)) * (cz > 0.52) * st(rauschen(10, 1.3, 14), 0.35, 0.65)
h = 0.34 * gross + 0.24 * mittel + 0.07 * fein + 0.10 * quer + 0.16 * bank + 0.07 * block - 0.20 * fuge - 0.36 * riss - 0.13 * riss2 - 0.15 * loch
h = weich(h, 0.7)
ao = np.clip(1 - 3.2 * np.maximum(0, weich(h, 9) - h) - 2.6 * np.maximum(0, weich(h, 3) - h), 0.25, 1)


def mischen(c, farbe, m):
    return c + (np.array(farbe) / 255 - c) * m[..., None]


c = np.zeros((N, N, 3)) + np.array([176, 168, 152]) / 255
c = mischen(c, (202, 194, 178), st(mittel, 0.45, 0.9) * 0.8)
c = mischen(c, (138, 134, 126), st(rauschen(22, 1.2, 15), 0.45, 0.85) * 0.75)
c = mischen(c, (192, 158, 114), st(rauschen(12, 1.4, 16), 0.58, 0.85) * 0.5)
c = mischen(c, (160, 142, 116), st(bank, 0.6, 0.9) * 0.3)
# Flechten: schwarze Krusten, graugrüne Flecken, wenige orange Rosetten
f = rauschen(200, 0.9, 17)
c = mischen(c, (74, 72, 68), st(rauschen(34, 1.05, 18) + 0.25 * (f - 0.5), 0.66, 0.80) * 0.72)
c = mischen(c, (150, 158, 128), st(rauschen(26, 1.05, 19) + 0.3 * (f - 0.5), 0.68, 0.82) * 0.6)
c = mischen(c, (196, 130, 50), st(rauschen(46, 1.0, 20) + 0.3 * (f - 0.5), 0.80, 0.90) * st(rauschen(8, 1.4, 21), 0.5, 0.7) * 0.75)
c = mischen(c, (66, 58, 48), np.clip(riss * 0.75 + riss2 * 0.4 + fuge * 0.45 + loch * 0.35, 0, 0.85))
c = c * (0.90 + 0.20 * fein)[..., None] * (0.55 + 0.45 * ao)[..., None]

gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
n = np.stack([-gx * 26, gy * 26, np.ones_like(h)], -1)
n = n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5
moos = np.clip(0.75 * rauschen(20, 1.2, 22) + 0.35 * f - 0.1, 0, 1)
arm = np.stack([ao, np.clip(0.94 - 0.1 * mittel, 0, 1), moos], -1)


def speichern(img, name, q):
    os.makedirs(AUS, exist_ok=True)
    roh = os.path.join(AUS, name + '.rgb')
    np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8).tofile(roh)
    ziel = os.path.join(AUS, name + '.jpg')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{N}x{N}', '-i', roh, '-q:v', str(q), ziel], check=True)
    os.remove(roh)
    print(f'BILD {name}.jpg {os.path.getsize(ziel) / 1024:.0f} KB')


speichern(c, 'diff', 5)
speichern(n, 'nor', 6)
speichern(arm, 'arm', 9)
