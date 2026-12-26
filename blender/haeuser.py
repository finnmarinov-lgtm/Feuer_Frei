"""Häuser der Insel: Oberflächen (Kalkputz, Bruchstein, Quader, Hohlziegel, Bretter, Blech, Fliesen), ein Blatt mit
Bauteilen (Läden, Türen, Gewände, Traufe, Säcke ...) und Modelle (Glocke, Laterne, Boot ...) nach Vorbildern aus Korsika,
Sardinien und Kreta.

Jede Oberfläche entsteht als Höhenbild in Metern: Steine, Ziegel und Bretter werden einzeln gesetzt, jeder mit eigenem Ton,
eigener Neigung und eigenem Schaden. Daraus kommen Relief und Verschattung; die Verschattung steckt auch im Farbbild,
damit die Häuser auf der Stufe "Sehr niedrig" (nur Farbbild) nicht flach wirken.

  blender --background --factory-startup --python blender/haeuser.py -- putz bruch quader ziegel bretter blech fliesen blatt modelle roh=<Ordner>
"""
import json
import math
import os
import struct
import subprocess
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import OUT_DIR, ROOT, TEX_DIR  # noqa: E402

ARG = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OPT = dict(a.split('=', 1) for a in ARG if '=' in a)
WAS = [a for a in ARG if '=' not in a]
ROH = OPT.get('roh') or os.path.join(ROOT, 'blender', 'roh')
ZIEL = os.path.join(TEX_DIR, 'haeuser')
os.makedirs(ROH, exist_ok=True)
F = np.float32


# ---------- Werkzeug ----------

def rausch(h, w, cut, fall, seed, tief=0, zug=(1, 1)):
    """kachelbares Rauschen, Mittel 0, Streuung 1. cut: feinste Schwingung je Bildbreite, zug: Streckung (senkrecht, waagerecht)"""
    r = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None] * w * zug[0]
    fx = np.fft.rfftfreq(w)[None, :] * w * zug[1]
    k = np.sqrt(fx * fx + fy * fy)
    k[0, 0] = 1
    amp = np.exp(-(k / cut) ** 2) / k ** fall
    if tief:
        amp[k < tief] = 0
    amp[0, 0] = 0
    o = np.fft.irfft2(np.fft.rfft2(r.normal(size=(h, w))) * amp, s=(h, w))
    return ((o - o.mean()) / max(1e-9, o.std())).astype(F)


def weich(a, s):
    if a.ndim == 3:
        return np.stack([weich(a[..., c], s) for c in range(a.shape[2])], -1)
    h, w = a.shape
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None, :]
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (np.pi * s) ** 2 * (fx * fx + fy * fy)), s=(h, w)).astype(F)


def glatt(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def misch(a, b, t):
    """a und b sind Farben (Feld oder eine Farbe), t ein Feld"""
    return a + (np.asarray(b, F) - a) * t[..., None]


def srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v < 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def halb(a):
    h, w = a.shape[0] // 2, a.shape[1] // 2
    return a[:h * 2, :w * 2].reshape(h, 2, w, 2, *a.shape[2:]).mean((1, 3))


def neigung(h, ppm, stark=1.0):
    """Relief (x nach rechts, y nach oben) aus einem Höhenbild in Metern; ppm: Bildpunkte je Meter (waagerecht, senkrecht)"""
    px, py = ppm if isinstance(ppm, tuple) else (ppm, ppm)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * px * stark
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * 0.5 * py * stark
    l = np.sqrt(1 + dx * dx + dy * dy)
    return np.dstack([-dx / l, -dy / l, 1 / l])


def himmel(h, ppm, weit=0.12):
    """Himmelslicht je Bildpunkt über dem Höhenbild (1 = frei): in acht Richtungen der steilste Winkel, der es verstellt"""
    px, py = ppm if isinstance(ppm, tuple) else (ppm, ppm)
    aus = np.zeros_like(h, F)
    for k in range(8):
        a = math.pi * 2 * (k + 0.5) / 8
        t = np.zeros_like(h, F)
        s = 1.0
        while s <= weit * px and s < min(h.shape) / 2:
            dx, dy = round(math.cos(a) * s), round(math.sin(a) * s * py / px)
            if dx or dy:
                np.maximum(t, (np.roll(h, (dy, dx), (0, 1)) - h) / math.hypot(dx / px, dy / py), out=t)
            s = s * 1.6 + 0.4
        aus += t * t / (1 + t * t)
    return 1 - aus / 8


def zellen(n, S, pts, gew, streck, dreh, warp, R=0.5):
    """Zellen um Punkte auf einer Kachel (n x n, S Meter): Abstand zur Zellgrenze, Nummer, Lage im Stein (x, y)"""
    f1, f2 = np.full((n, n), 9, F), np.full((n, n), 9, F)
    ids = np.zeros((n, n), np.int32)
    lx, ly = np.zeros((n, n), F), np.zeros((n, n), F)
    px = S / n
    r = int(R / px)
    for i, (x, y) in enumerate(pts):
        jx, jy = np.arange(int(x / px) - r, int(x / px) + r + 1), np.arange(int(y / px) - r, int(y / px) + r + 1)
        if len(jx) > n:
            jx, jy = np.arange(int(x / px) - n // 2, int(x / px) + n // 2), np.arange(int(y / px) - n // 2, int(y / px) + n // 2)
        sub = np.ix_(jy % n, jx % n)
        dx = (jx * px - x)[None, :] + warp[0][sub]
        dy = (jy * px - y)[:, None] + warp[1][sub]
        c, s = math.cos(dreh[i]), math.sin(dreh[i])
        u, v = dx * c + dy * s, -dx * s + dy * c
        d = np.sqrt((u / streck[i][0]) ** 2 + (v / streck[i][1]) ** 2) - gew[i]
        a, b = f1[sub], f2[sub]
        nah = d < a
        f2[sub] = np.where(nah, a, np.minimum(b, d))
        f1[sub] = np.where(nah, d, a)
        ids[sub] = np.where(nah, i, ids[sub])
        lx[sub] = np.where(nah, u, lx[sub])
        ly[sub] = np.where(nah, v, ly[sub])
    return (f2 - f1) * 0.5, ids, lx, ly


def vielecke(h, w, ppm, polys, warp=None, kachel=None):
    """Steine als Vielecke (Ecken gegen den Uhrzeigersinn, Meter, y nach oben): Abstand zum Rand (außen negativ), Nummer, Lage im Stein"""
    e = np.full((h, w), -1, F)
    ids = np.zeros((h, w), np.int32)
    lx, ly = np.zeros((h, w), F), np.zeros((h, w), F)
    X = np.broadcast_to(((np.arange(w) + 0.5) / ppm).astype(F)[None, :], (h, w))
    Y = np.broadcast_to(((h - 0.5 - np.arange(h)) / ppm).astype(F)[:, None], (h, w))
    if warp is not None:
        X, Y = X + warp[0], Y + warp[1]
    for i, p in enumerate(polys):
        p = np.asarray(p, float)
        for sx in ((0,) if kachel is None else (-kachel, 0, kachel)):
            for sy in ((0,) if kachel is None else (-kachel, 0, kachel)):
                q = p + (sx, sy)
                a0, b0 = q.min(0) - 0.05
                a1, b1 = q.max(0) + 0.05
                j0, j1 = max(0, int(a0 * ppm)), min(w, int(a1 * ppm) + 1)
                i0, i1 = max(0, int(h - b1 * ppm)), min(h, int(h - b0 * ppm) + 1)
                if j0 >= j1 or i0 >= i1:
                    continue
                sub = (slice(i0, i1), slice(j0, j1))
                d = np.full((i1 - i0, j1 - j0), 9, F)
                for k in range(len(q)):
                    a, b = q[k], q[(k + 1) % len(q)]
                    l = math.hypot(*(b - a))
                    np.minimum(d, ((b[0] - a[0]) * (Y[sub] - a[1]) - (b[1] - a[1]) * (X[sub] - a[0])) / l, out=d)
                m = d > e[sub]
                e[sub] = np.where(m, d, e[sub])
                ids[sub] = np.where(m, i, ids[sub])
                c = q.mean(0)
                lx[sub] = np.where(m, X[sub] - c[0], lx[sub])
                ly[sub] = np.where(m, Y[sub] - c[1], ly[sub])
    return e, ids, lx, ly


def steinwerk(e, ids, lx, ly, ppm, seed, pal, moertel, rund=(0.012, 0.035), hoch=0.022, kipp=0.05, rau=1.0, fuge=0.005, flechte=1.0, voll=0.0):
    """aus den Steinen Höhe (m) und Farbe machen; voll: wie weit der Mörtel die Fugen füllt (Meter über dem Grund)"""
    h_, w_ = e.shape
    r = np.random.default_rng(seed)
    k = int(ids.max()) + 1
    b = w_ / ppm
    n0 = rausch(h_, w_, b / 0.10, 0.8, seed + 1, tief=min(3, b / 0.5))
    n1 = rausch(h_, w_, b / 0.030, 0.7, seed + 2, tief=b / 0.3)
    n2 = rausch(h_, w_, b / 0.007, 0.35, seed + 3, tief=b / 0.05)
    lage = rausch(h_, w_, b / 0.012, 0.6, seed + 4, tief=b / 0.2, zug=(1, 7))
    rand = np.clip(e / r.uniform(*rund, k)[ids], 0, 1)
    dom = np.sqrt(np.clip(1 - (1 - rand) ** 2, 0, 1))
    ax, ay = r.normal(0, kipp, k)[ids], r.normal(0, kipp, k)[ids]
    hs = dom * hoch + (r.uniform(0, 0.4, k) * hoch)[ids] + ax * lx + ay * ly + rau * (0.0026 * n0 + 0.0016 * n1 + 0.0005 * n2 + 0.0007 * lage) * dom
    hm = voll + 0.0022 * n1 + 0.0007 * n2
    stein = glatt(e, fuge * 0.55, fuge * 1.25)
    h = hm + (np.maximum(hs, hm * 0.6) - hm) * stein
    ton = np.asarray(pal, F)[r.integers(len(pal), size=k)] * (1 + r.normal(0, 0.11, (k, 1)))
    ton = ton * (1 + r.normal(0, 0.025, (k, 3)))
    f = ton[ids].astype(F) * (1 + 0.09 * n0 + 0.11 * n1 + 0.09 * n2 + 0.07 * lage)[..., None]
    # Verwitterung: helle Kanten, graue Krusten, Flechten
    f *= (1 + 0.10 * glatt(e, 0.003, 0.010) * (1 - glatt(e, 0.012, 0.03)))[..., None]
    f = misch(f, f.mean((0, 1)) * (0.62, 0.64, 0.66), 0.55 * glatt(n0 + 0.5 * n1, 0.9, 2.3))
    if flechte:
        fl = rausch(h_, w_, b / 0.035, 0.5, seed + 5, tief=b / 0.25) + 0.45 * n2
        f = misch(f, (0.50, 0.49, 0.38), 0.6 * flechte * glatt(fl, 1.7, 2.3))
        f = misch(f, (0.50, 0.28, 0.07), 0.6 * flechte * glatt(np.roll(fl, h_ // 3, 0), 2.35, 2.75))
    m = np.asarray(moertel, F) * (1 + 0.10 * n1 + 0.10 * n2 + 0.06 * n0)[..., None]
    f = misch(m, f, stein)
    return h.astype(F), np.maximum(f, 0.004)


def webp(arr, pfad, q):
    h, w, k = arr.shape
    roh = os.path.join(ROH, 'bild.roh')
    np.round(np.clip(arr, 0, 1) * 255).astype(np.uint8).tofile(roh)
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba' if k == 4 else 'rgb24', '-s', f'{w}x{h}', '-i', roh,
                    '-c:v', 'libwebp', '-quality', str(q), '-compression_level', '6', pfad], check=True)
    os.remove(roh)
    print(f'BILD {os.path.relpath(pfad, ROOT)} {w}x{h} {os.path.getsize(pfad) / 1024:.0f} KB', flush=True)


def ablegen(name, farbe, h, ppm, q=(72, 66), stark=1.0, hoehe=False, alpha=None, arm=None, fein=True, klein=1, dunkel=0.75, weit=0.1):
    """Farbbild (mit Verschattung) und Relief speichern: klein = wie oft halbiert wird, dazu fein die doppelte Größe"""
    ao = himmel(h, ppm, weit)
    f = farbe * (1 - dunkel + dunkel * ao)[..., None]
    nor = neigung(h, ppm, stark)
    lo, hi = np.percentile(h, [0.5, 99.5])
    hn = np.clip((h - lo) / (hi - lo), 0, 1)
    d = os.path.join(ZIEL, name)
    a = alpha
    for k in range(klein + 1):
        if k == klein or (fein and k == klein - 1):
            aus = '' if k == klein else '_fein'
            col = srgb(f)
            webp(col if a is None else np.dstack([col, a]), os.path.join(d, f'diff{aus}.webp'), q[0] - (8 if aus else 0))
            nn = nor / np.maximum(1e-4, np.sqrt((nor ** 2).sum(-1, keepdims=True)))
            webp(np.dstack([nn[..., 0] * 0.5 + 0.5, nn[..., 1] * 0.5 + 0.5, hn if hoehe else nn[..., 2] * 0.5 + 0.5]), os.path.join(d, f'nor{aus}.webp'), q[1] - (8 if aus else 0))
            if not aus:
                webp(np.full((8, 8, 3), 1.0) if arm is None else np.dstack([arm] * 3), os.path.join(d, 'arm.webp'), 62)
        f, nor, hn = halb(f), halb(nor), halb(hn)
        if a is not None:
            a = halb(a)
        if arm is not None:
            arm = halb(arm)
    print(f'{name}: Mittel (linear) {np.round(f.mean((0, 1)), 3)}', flush=True)


# ---------- Oberflächen, die sich wiederholen ----------

def rang(q):
    """gleichmäßig verteilt von 0 bis 1: Der Wert ist dann der Anteil der Fläche darunter"""
    o = np.empty(q.size, F)
    o[np.argsort(q, axis=None)] = np.linspace(0, 1, q.size, dtype=F)
    return o.reshape(q.shape)


def putz():
    """Kalkputz, von Hand geglättet (3 m). arm: wie fest der Putz sitzt (0 bis 1), danach blättert er im Spiel ab"""
    n, S = 2048, 3.0
    ppm = n / S
    gross, mittel = rausch(n, n, 7, 1.2, 1), rausch(n, n, 40, 1.0, 2, tief=4)
    wo = glatt(rausch(n, n, 9, 1.0, 5), -0.6, 0.6)
    kelle = rausch(n, n, 230, 0.95, 3, tief=9, zug=(1.0, 3.4)) * wo + rausch(n, n, 230, 0.95, 4, tief=9, zug=(3.0, 1.0)) * (1 - wo)
    korn = rausch(n, n, 800, 0.15, 6, tief=160)
    h = 0.0024 * gross + 0.0010 * mittel + 0.0008 * kelle + 0.00014 * korn
    r = np.random.default_rng(7)
    m = 15
    warp = [0.05 * rausch(n, n, 30, 0.9, s, tief=3) for s in (8, 9)]
    e, _, _, _ = zellen(n, S, r.uniform(0, S, (m, 2)), np.zeros(m), np.ones((m, 2)), np.zeros(m), warp, R=1.45)
    riss = (1 - glatt(e, 0.0004, 0.0026)) * glatt(rausch(n, n, 6, 1.0, 10), 0.15, 0.6)
    h -= 0.0018 * riss
    hell = 0.775 * (1 + 0.030 * mittel + 0.035 * rausch(n, n, 16, 0.8, 11) + 0.022 * kelle + 0.016 * korn)
    f = np.repeat(hell[..., None], 3, -1)
    f *= 1 - glatt(rausch(n, n, 10, 0.9, 12), 0.5, 2.2)[..., None] * np.array([0.10, 0.15, 0.24], F)
    lauf = glatt(rausch(n, n, 90, 0.7, 13, tief=5, zug=(13, 1)), 0.7, 2.4) * glatt(rausch(n, n, 5, 1.0, 14), -0.4, 1.0)
    f *= 1 - lauf[..., None] * np.array([0.21, 0.23, 0.25], F)
    f *= 1 - 0.5 * riss[..., None]
    # Haftung: große weiche Felder, dazu kantige Schollen
    m = 30
    g = (np.stack(np.meshgrid(np.arange(m), np.arange(m)), -1).reshape(-1, 2) + r.uniform(0.05, 0.95, (m * m, 2))) * S / m
    _, ids, _, _ = zellen(n, S, g, np.zeros(m * m), np.ones((m * m, 2)), np.zeros(m * m), [w * 0.25 for w in warp], R=0.24)
    haft = rang(0.95 * rausch(n, n, 8, 1.0, 15) + 0.40 * rausch(n, n, 60, 0.9, 16, tief=6) + 1.05 * (r.uniform(0, 1, m * m)[ids] - 0.5))
    ablegen('putz', f, h, ppm, q=(66, 62), arm=weich(haft, 0.8), stark=1.15, dunkel=0.6)


KALK = [(0.40, 0.335, 0.25), (0.47, 0.385, 0.275), (0.33, 0.295, 0.245), (0.53, 0.46, 0.35), (0.37, 0.27, 0.19), (0.285, 0.26, 0.23), (0.44, 0.33, 0.215), (0.50, 0.44, 0.36)]


def bruch():
    """Bruchsteinmauer: große und kleine Steine, Kalkmörtel (3 m). Blau im Relief ist die Höhe"""
    n, S = 2048, 3.0
    ppm = n / S
    r = np.random.default_rng(21)
    nx, ny = 10, 15
    g = np.stack(np.meshgrid(np.arange(nx), np.arange(ny)), -1).reshape(-1, 2).astype(float)
    g[:, 0] += (g[:, 1] % 2) * 0.5
    g = (g + r.uniform(0.12, 0.88, g.shape)) * (S / nx, S / ny)
    g = g[r.random(len(g)) > 0.16]
    klein = r.uniform(0, S, (150, 2))
    pts = np.vstack([g, klein]) % S
    a, b = len(g), len(klein)
    gew = np.concatenate([r.uniform(0.0, 0.055, a), r.uniform(-0.075, -0.045, b)])
    streck = np.vstack([np.column_stack([r.uniform(1.15, 1.65, a), r.uniform(0.78, 1.0, a)]), np.column_stack([r.uniform(1.0, 1.4, b), r.uniform(0.75, 1.0, b)])])
    dreh = np.concatenate([r.normal(0, 0.16, a), r.normal(0, 0.5, b)])
    warp = [0.012 * rausch(n, n, 34, 0.7, s, tief=5) + 0.0035 * rausch(n, n, 150, 0.6, s + 5, tief=30) for s in (22, 23)]
    e, ids, lx, ly = zellen(n, S, pts, gew, streck, dreh, warp, R=0.42)
    h, f = steinwerk(e, ids, lx, ly, ppm, 30, KALK, (0.50, 0.43, 0.33), rund=(0.018, 0.045), hoch=0.030, kipp=0.055, rau=1.25, fuge=0.0085, voll=0.006)
    ablegen('bruch', f, h, ppm, q=(66, 62), hoehe=True, dunkel=0.85)


def quader():
    """Quadermauer der Burg: Lagen verschiedener Höhe, abgestoßene Kanten, Krusten und Moos (3 m)"""
    n, S = 2048, 3.0
    ppm = n / S
    r = np.random.default_rng(41)
    hoehen = r.uniform(0.34, 0.52, 7)
    hoehen *= S / hoehen.sum()
    polys, y = [], 0.0
    for hh in hoehen:
        b = r.uniform(0.42, 0.95, 5)
        b *= S / b.sum()
        x = r.uniform(0, 0.6)
        for bb in b:
            polys.append([(x, y), (x + bb, y), (x + bb, y + hh), (x, y + hh)])
            x += bb
        y += hh
    warp = [0.0065 * rausch(n, n, 26, 0.8, s, tief=4) + 0.0028 * rausch(n, n, 140, 0.6, s + 5, tief=30) for s in (42, 43)]
    e, ids, lx, ly = vielecke(n, n, ppm, polys, warp, kachel=S)
    # ausgebrochene Ecken
    e -= 0.035 * glatt(rausch(n, n, 26, 0.8, 47, tief=4), 1.5, 2.8)
    pal = [(0.45, 0.375, 0.27), (0.50, 0.42, 0.30), (0.41, 0.35, 0.27), (0.47, 0.36, 0.24), (0.38, 0.33, 0.27)]
    h, f = steinwerk(e, ids, lx, ly, ppm, 50, pal, (0.33, 0.28, 0.21), rund=(0.016, 0.04), hoch=0.024, kipp=0.016, rau=1.5, fuge=0.008, voll=0.004)
    moos = glatt(rausch(n, n, 14, 0.9, 58) + 0.6 * rausch(n, n, 200, 0.5, 59, tief=20) + 1.2 * (1 - glatt(e, 0.0, 0.03)), 1.5, 2.7)
    f = misch(f, (0.115, 0.13, 0.05), 0.7 * moos)
    lauf = glatt(rausch(n, n, 70, 0.7, 60, tief=4, zug=(9, 1)), 0.7, 2.4)
    f *= 1 - 0.32 * lauf[..., None]
    ablegen('quader', f, h, ppm, q=(66, 60), dunkel=0.85, fein=False)


ZIEGEL = [(0.43, 0.190, 0.105), (0.50, 0.265, 0.155), (0.48, 0.315, 0.205), (0.375, 0.150, 0.085), (0.55, 0.375, 0.250), (0.30, 0.145, 0.095), (0.46, 0.225, 0.125), (0.52, 0.30, 0.17)]


def ziegel():
    """Dach aus Mönch und Nonne (2,4 m: 10 Wellen zu 24 cm, 6 Reihen zu 40 cm); y zeigt zum First"""
    n, S = 2048, 2.4
    ppm = n / S
    r = np.random.default_rng(71)
    h = np.full((n, n), -0.06, F)
    ids = np.zeros((n, n), np.int32)
    lang = np.zeros((n, n), F)
    art = np.zeros((n, n), F)
    k = 0
    for typ in (0, 1):
        for reihe in range(6):
            for welle in range(10):
                L = 0.475
                x0 = (welle + 0.5 * (1 - typ)) * 0.24 + r.normal(0, 0.0035)
                y0 = reihe * 0.40 + r.normal(0, 0.007)
                dreh = r.normal(0, 0.014)
                jx = np.arange(int((x0 - 0.125) * ppm), int((x0 + 0.125) * ppm))
                jy = np.arange(int(y0 * ppm), int((y0 + L) * ppm))
                sub = np.ix_((n - 1 - jy) % n, jx % n)
                Y = ((jy + 0.5) / ppm - y0)[:, None]
                X = ((jx + 0.5) / ppm - x0)[None, :] + dreh * (Y - L / 2)
                lage = 0.024 * (1 - Y / L) + r.normal(0, 0.0015)
                ende = 0.010 * (1 - glatt(Y, 0.0, 0.014))
                if typ:
                    R = 0.0865 - 0.013 * Y / L
                    q = R * R - X * X
                    z = 0.012 + lage + np.sqrt(np.maximum(q, 0)) * 0.86 - ende
                else:
                    R = 0.093 + 0.010 * Y / L
                    q = R * R - X * X
                    z = 0.052 + lage - np.sqrt(np.maximum(q, 0)) * 0.72 - ende
                z = np.where((q > 0) & (Y > 0), z, -1)
                m = z > h[sub]
                h[sub] = np.where(m, z, h[sub])
                ids[sub] = np.where(m, k, ids[sub])
                lang[sub] = np.where(m, Y / L, lang[sub])
                art[sub] = np.where(m, typ, art[sub])
                k += 1
    n1, n2 = rausch(n, n, 90, 0.8, 72, tief=8), rausch(n, n, 520, 0.4, 73, tief=60)
    gross = rausch(n, n, 9, 1.0, 74)
    ton = np.asarray(ZIEGEL, F)[r.integers(len(ZIEGEL), size=k)] * (1 + r.normal(0, 0.09, (k, 1)))
    ton[r.random(k) < 0.05] *= 0.62
    f = ton[ids].astype(F) * (1 + 0.10 * n1 + 0.09 * n2)[..., None]
    f *= (1.05 - 0.22 * glatt(lang, 0.35, 0.95))[..., None]
    # ausgebleicht, Flechten an den unteren Enden, Schwarzalgen in den Rinnen
    f = misch(f, (0.50, 0.36, 0.26), 0.30 * glatt(gross + 0.4 * n1, 0.0, 1.8))
    fl = rausch(n, n, 85, 0.55, 75, tief=10) + 0.5 * n2 + 0.7 * (1 - glatt(lang, 0.0, 0.4)) * art
    f = misch(f, (0.47, 0.45, 0.33), 0.62 * glatt(fl, 1.6, 2.5))
    f = misch(f, (0.55, 0.36, 0.09), 0.5 * glatt(np.roll(fl, 700, 1), 2.7, 3.1))
    f = misch(f, (0.085, 0.07, 0.055), 0.55 * glatt(gross * 0.6 + n1 * 0.7 + 1.1 * (1 - art), 1.0, 2.6))
    h += 0.0009 * n1 + 0.0004 * n2
    ablegen('ziegel', f, h, ppm, q=(70, 62), dunkel=0.88, weit=0.16)


def maserung(h_, w_, ppm, seed):
    """Holz mit senkrechten Fasern: Helligkeit (um 0) und Höhe (m)"""
    b = w_ / ppm
    faser = rausch(h_, w_, b / 0.0035, 0.25, seed, tief=b / 0.05, zug=(26, 1))
    band = rausch(h_, w_, b / 0.02, 0.7, seed + 1, tief=min(4, b / 0.3), zug=(12, 1))
    welle = rausch(h_, w_, b / 0.12, 0.8, seed + 2, zug=(5, 1))
    X = (np.arange(w_, dtype=F) / ppm)[None, :]
    ring = np.sin(2 * math.pi * (X / 0.021 + 1.15 * welle))
    riss = glatt(rausch(h_, w_, b / 0.004, 0.3, seed + 3, tief=b / 0.06, zug=(34, 1)) + 0.4 * band, 2.1, 3.0)
    return 0.10 * faser + 0.13 * band + 0.09 * ring - 0.75 * riss, 0.00035 * faser + 0.0003 * ring - 0.0022 * riss


def bretterwand(h_, w_, ppm, grenzen, seed, pal, stoss=True, fuge=0.0032, takt=1.2, kachel=True):
    """senkrechte Bretter nebeneinander (grenzen in m): Höhe, Farbe"""
    r = np.random.default_rng(seed)
    px, py = ppm if isinstance(ppm, tuple) else (ppm, ppm)
    hell, hh = maserung(h_, w_, px, seed + 10)
    fleck = rausch(h_, w_, w_ / px / 0.2, 0.9, seed + 20, zug=(3, 1))
    X, Y = (np.arange(w_, dtype=F) + 0.5) / px, (h_ - 0.5 - np.arange(h_, dtype=F)) / py
    H, farbe = np.full((h_, w_), -0.012, F), np.full((h_, w_, 3), 0.03, F)
    hoehe = h_ / py
    for a, b in zip(grenzen[:-1], grenzen[1:]):
        j = np.where((X >= a) & (X < b))[0]
        if not len(j):
            continue
        q, t = r.integers(h_), r.integers(w_)
        g, gh = hell[(np.arange(h_) + q) % h_][:, (j + t) % w_], hh[(np.arange(h_) + q) % h_][:, (j + t) % w_]
        e = np.minimum(X[j] - a, b - X[j])[None, :]
        z = 0.0022 * r.normal() + 0.0016 * ((X[j] - (a + b) / 2) / (b - a) * 2)[None, :] ** 2 * r.choice([-1, 1]) + 0.003 * r.normal() * ((X[j] - a) / (b - a))[None, :]
        ton = np.asarray(pal, F)[r.integers(len(pal))] * (1 + r.normal(0, 0.09))
        col = ton * np.maximum(0.12, 1 + g + 0.13 * fleck[:, j])[..., None]
        zz = z + gh - 0.006 * (1 - glatt(np.broadcast_to(e, g.shape), 0, 0.006)) ** 2
        # Stoß zweier Bretter und Nägel
        naegel = np.arange(0.12, hoehe, takt)
        if stoss:
            y0 = r.uniform(0.3, hoehe - 0.3)
            zz = np.where(np.abs(Y - y0)[:, None] < 0.0035, -0.012, zz)
            naegel = np.append(naegel, [y0 - 0.05, y0 + 0.05])
        for y in naegel:
            for x in (a + (b - a) * 0.25, a + (b - a) * 0.75):
                d = np.hypot(X[j][None, :] - x, (Y - y)[:, None])
                i = d < 0.0045
                col[i] = (0.10, 0.075, 0.06)
                zz = zz + 0.0016 * (1 - glatt(d, 0.002, 0.0055))
                # Rostfahne unter dem Nagel
                fahne = np.exp(-((X[j][None, :] - x) / 0.006) ** 2) * glatt((y - Y)[:, None], -0.002, 0.01) * np.exp(-np.maximum(0, (y - Y))[:, None] / 0.10)
                col = misch(col, (0.12, 0.075, 0.05), 0.55 * fahne.astype(F))
        ok = np.broadcast_to(e > fuge * 0.5, g.shape)
        H[:, j] = np.where(ok, zz, H[:, j])
        farbe[:, j] = np.where(ok[..., None], col, farbe[:, j])
    return H, farbe


def bretter():
    """verwitterte Bretterwand der Scheune (2,4 m breit, 4,8 m hoch)"""
    n = 2048
    r = np.random.default_rng(91)
    g = np.concatenate([[0], np.cumsum(r.uniform(0.12, 0.20, 15))])
    g *= 2.4 / g[-1]
    pal = [(0.33, 0.255, 0.185), (0.38, 0.325, 0.265), (0.29, 0.215, 0.15), (0.42, 0.375, 0.32), (0.35, 0.285, 0.22), (0.25, 0.185, 0.135)]
    ppm = (n / 2.4, n / 4.8)
    h, f = bretterwand(n, n, ppm, g, 92, pal)
    ablegen('bretter', f, h, ppm, q=(66, 60), stark=1.4, dunkel=0.9, weit=0.05, fein=False)


def blech():
    """gestrichenes Wellblech (2,4 m, Wellen zu 7,5 cm): Tafeln, Schrauben, Kratzer. Alpha: 1 Lack, darunter Rost"""
    n, S = 2048, 2.4
    ppm = n / S
    X = ((np.arange(n, dtype=F) + 0.5) / ppm)[None, :]
    Y = ((n - 0.5 - np.arange(n, dtype=F)) / ppm)[:, None]
    n0, n1, n2 = rausch(n, n, 7, 1.1, 101), rausch(n, n, 60, 0.8, 102, tief=6), rausch(n, n, 420, 0.4, 103, tief=50)
    h = 0.0085 * np.cos(2 * math.pi * X / 0.075) + 0.0016 * n0 + 0.0004 * n1
    h = np.broadcast_to(h, (n, n)).copy()
    # Stöße: Tafeln 80 cm breit, 1,2 m versetzt überlappt
    for k in range(3):
        h += 0.0016 * glatt(np.abs((X - 0.8 * k - 0.4 + 1.2) % 2.4 - 1.2), 0.004, 0.0)
        h -= 0.0014 * glatt(np.abs((X - 0.8 * k - 0.392 + 1.2) % 2.4 - 1.2), 0.005, 0.0)
    quer = np.abs((Y - 1.21 + 1.2) % 2.4 - 1.2)
    h += 0.003 * glatt(Y - 1.2, -0.003, 0.003) * glatt(1.6 - Y, 0, 0.4)
    rost = 1.25 * glatt(n1 * 0.7 + n0 * 0.8, 1.3, 2.7) + 0.55 * glatt(0.06 - quer, 0, 0.05) * glatt(n1, 0.1, 1.6)
    lauf = np.zeros((n, n), F)
    for y in (0.06, 0.66, 1.26, 1.86):
        for i in range(0, 32, 3):
            x = 0.0375 + (i + 0.5) * 0.075
            j = np.abs((X[0] - x + 1.2) % 2.4 - 1.2) < 0.03
            d = np.hypot(X[:, j] - x, (Y - y + 1.2) % 2.4 - 1.2)
            h[:, j] += 0.0035 * (1 - glatt(d, 0.004, 0.0085))
            tief = (y - Y) % 2.4
            r = np.random.default_rng(i * 7 + int(y * 100))
            lauf[:, j] += r.uniform(0.1, 0.9) * np.exp(-((X[:, j] - x) / 0.006) ** 2) * np.exp(-tief / r.uniform(0.05, 0.22)) + 0.8 * (1 - glatt(d, 0.007, 0.012))
    rost = np.clip(rost + lauf * glatt(n1 * 0.5 + 0.8, 0, 1), 0, 1) * np.clip(0.8 + 0.3 * n2, 0, 1)
    lack = 0.80 * (1 + 0.035 * n1 + 0.045 * n0 + 0.03 * n2)
    f = np.repeat(lack[..., None], 3, -1)
    f *= 1 - 0.24 * glatt(rausch(n, n, 110, 0.6, 104, tief=6, zug=(16, 1)), 0.6, 2.4)[..., None]
    rf = np.asarray((0.25, 0.105, 0.045), F) * (1 + 0.28 * n1 + 0.25 * n2)[..., None]
    f = misch(f, 0, rost) + rf * rost[..., None]
    ablegen('blech', np.maximum(f, 0.01), h, ppm, q=(66, 58), alpha=1 - 0.8 * rost, dunkel=0.8, weit=0.05, fein=False)


def fliesen():
    """Boden aus Tonfliesen, 30 cm, ausgetreten (2,4 m)"""
    n, S = 1024, 2.4
    ppm = n / S
    r = np.random.default_rng(111)
    polys = [[(i * 0.3, j * 0.3), (i * 0.3 + 0.3, j * 0.3), (i * 0.3 + 0.3, j * 0.3 + 0.3), (i * 0.3, j * 0.3 + 0.3)] for i in range(8) for j in range(8)]
    warp = [0.0012 * rausch(n, n, 60, 0.7, s, tief=8) for s in (112, 113)]
    e, ids, lx, ly = vielecke(n, n, ppm, polys, warp, kachel=S)
    pal = [(0.37, 0.185, 0.115), (0.42, 0.225, 0.14), (0.33, 0.155, 0.095), (0.45, 0.265, 0.175), (0.36, 0.20, 0.135)]
    h, f = steinwerk(e, ids, lx, ly, ppm, 114, pal, (0.36, 0.31, 0.25), rund=(0.004, 0.009), hoch=0.004, kipp=0.006, rau=0.35, fuge=0.0045, flechte=0, voll=0.0005)
    f *= 1 - 0.2 * glatt(rausch(n, n, 8, 1.0, 119), 0.2, 2.0)[..., None]
    ablegen('fliesen', f, h, ppm, q=(66, 58), dunkel=0.7, fein=False)


# ---------- Blatt mit Bauteilen ----------

class Blatt:
    """ein Bauteil von vorn gesehen: Höhe (m), Farbe, Alpha; x nach rechts, y nach oben (m)"""

    def __init__(self, b, h, ppm, grund=None):
        self.b, self.hh, self.ppm = b, h, ppm
        self.w, self.h = round(b * ppm), round(h * ppm)
        self.X = np.broadcast_to(((np.arange(self.w, dtype=F) + 0.5) / ppm)[None, :], (self.h, self.w))
        self.Y = np.broadcast_to(((self.h - 0.5 - np.arange(self.h, dtype=F)) / ppm)[:, None], (self.h, self.w))
        self.z = np.full((self.h, self.w), -0.06 if grund is None else 0.0, F)
        self.f = np.empty((self.h, self.w, 3), F)
        self.f[:] = (0.02, 0.018, 0.015) if grund is None else grund
        self.a = np.full((self.h, self.w), 0.0 if grund is None else 1.0, F)

    def setze(self, maske, z, farbe, immer=False):
        m = (maske > 0.5) if immer else (maske > 0.5) & (z > self.z)
        self.z = np.where(m, z, self.z)
        self.f = np.where(m[..., None], np.asarray(farbe, F), self.f)
        self.a = np.where(m, 1, self.a)

    def kasten(self, x0, x1, y0, y1, z, farbe, fase=0.004, korn=None):
        e = np.minimum(np.minimum(self.X - x0, x1 - self.X), np.minimum(self.Y - y0, y1 - self.Y))
        zz = z - fase * (1 - np.sqrt(np.clip(1 - (1 - np.clip(e / fase, 0, 1)) ** 2, 0, 1)))
        c = np.asarray(farbe, F)
        if korn is not None:
            c = c * np.maximum(0.15, 1 + korn[0])[..., None]
            zz = zz + korn[1]
        self.setze(e > 0, zz, c)

    def kugel(self, x, y, r, z, farbe, flach=1.0):
        q = r * r - (self.X - x) ** 2 - (self.Y - y) ** 2
        self.setze(q > 0, z + flach * np.sqrt(np.maximum(q, 0)), farbe)

    def strich(self, x0, y0, x1, y1, r, z, farbe, rund=1.0):
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((self.X - x0) * dx + (self.Y - y0) * dy) / max(1e-9, dx * dx + dy * dy), 0, 1)
        q = r * r - (self.X - x0 - t * dx) ** 2 - (self.Y - y0 - t * dy) ** 2
        self.setze(q > 0, z + rund * np.sqrt(np.maximum(q, 0)), farbe)

    def ring(self, x, y, r, dick, z, farbe, a0=None, a1=None, hoch=1.0):
        d = np.hypot(self.X - x, self.Y - y)
        m = np.abs(d - r) < dick / 2
        if a0 is not None:
            w = np.degrees(np.arctan2(self.Y - y, self.X - x)) % 360
            m &= (w >= a0) & (w <= a1)
        self.setze(m, z + hoch * np.sqrt(np.maximum(0, (dick / 2) ** 2 - (d - r) ** 2)), farbe)

    def altern(self, seed, stark=0.12):
        k = self.w / self.ppm
        t = rausch(self.h, self.w, k / 0.02, 0.6, seed, tief=min(3, k / 0.2)) * stark * 0.6 + rausch(self.h, self.w, k / 0.12, 0.8, seed + 1) * stark * 0.7
        self.f = self.f * np.maximum(0.1, 1 + t)[..., None]


def schrift(text, w, h, gr, font='georgiab.ttf'):
    """Text als Feld (0 bis 1), mittig"""
    roh = os.path.join(ROH, 'text.roh')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', f'color=black:s={w}x{h}', '-vf',
                    f"drawtext=fontfile='C\\:/Windows/Fonts/{font}':text='{text}':fontsize={gr}:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2",
                    '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', roh], check=True)
    a = np.fromfile(roh, np.uint8).reshape(h, w).astype(F) / 255
    os.remove(roh)
    return a


HOLZ = [(0.30, 0.20, 0.125), (0.26, 0.17, 0.105), (0.34, 0.235, 0.15), (0.22, 0.145, 0.095)]
LACK = (0.80, 0.79, 0.76)


def t_laden_l(t):
    """Klappladen mit Lamellen, hell gestrichen (Farbe kommt im Spiel dazu)"""
    k = maserung(t.h, t.w, t.ppm, 201)
    k = (k[0] * 0.28, k[1])
    p, s = 0.043, 0.062
    y = (t.Y - 0.08) / p
    fr = y - np.floor(y)
    innen = (t.X > s - 0.01) & (t.X < t.b - s + 0.01) & (t.Y > 0.07) & (t.Y < t.hh - 0.07)
    t.setze(innen, -0.006 + 0.020 * (1 - fr) - 0.02 * glatt(fr, 0.9, 1.0) + k[1], np.asarray(LACK, F) * (0.9 + 0.1 * (1 - fr) + 0.7 * k[0])[..., None])
    for a in ((0, s, 0, t.hh), (t.b - s, t.b, 0, t.hh)):
        t.kasten(*a, 0.024, LACK, 0.005, k)
    for a, b in ((0, 0.085), (t.hh * 0.47, t.hh * 0.47 + 0.07), (t.hh - 0.075, t.hh)):
        t.kasten(s - 0.002, t.b - s + 0.002, a, b, 0.022, LACK, 0.004, k)
    for y in (0.16, t.hh - 0.16):
        t.kasten(0, 0.16, y - 0.013, y + 0.013, 0.029, (0.10, 0.095, 0.09), 0.003)


def t_laden_b(t):
    """Brettladen mit Querleisten"""
    h, f = bretterwand(t.h, t.w, t.ppm, [0, 0.135, 0.275, 0.415, 0.55], 211, [(0.80, 0.79, 0.76), (0.76, 0.75, 0.72)], stoss=False, takt=9)
    t.setze(np.ones_like(h), h, f, True)
    k = maserung(t.w, t.h, t.ppm, 212)
    k = (k[0].T[::-1] * 0.3, k[1].T[::-1])
    k = (np.resize(k[0], (t.h, t.w)), np.resize(k[1], (t.h, t.w)))
    for y in (0.16, t.hh - 0.26):
        t.kasten(0.02, t.b - 0.02, y, y + 0.10, 0.022, LACK, 0.004, k)
        t.kasten(0, 0.30, y + 0.035, y + 0.065, 0.028, (0.10, 0.095, 0.09), 0.003)
        for x in (0.07, 0.2, 0.34, 0.48):
            t.kugel(x, y + 0.05, 0.007, 0.022, (0.13, 0.11, 0.10), 0.6)


def t_tuer(t):
    """Brettertür mit geschmiedeten Bändern und Nägeln"""
    h, f = bretterwand(t.h, t.w, t.ppm, [0, 0.128, 0.27, 0.40, 0.55], 221, HOLZ, stoss=False, takt=9)
    t.setze(np.ones_like(h), h, f, True)
    eisen = (0.075, 0.07, 0.068)
    for y in (0.28, 1.12, 1.92):
        spitz = np.clip((t.X - 0.36) / 0.13, 0, 1)
        t.setze(np.abs(t.Y - y) < 0.026 * (1 - 0.75 * spitz), np.where(t.X < 0.49, 0.007, -1), eisen)
        for x in (0.05, 0.14, 0.23, 0.32, 0.41):
            t.kugel(x, y, 0.0085, 0.006, (0.11, 0.10, 0.095), 0.7)
    for y in np.arange(0.12, t.hh, 0.21):
        for x in (0.064, 0.20, 0.335, 0.475):
            t.kugel(x, y, 0.0065, 0.0, (0.09, 0.08, 0.075), 0.7)
    t.ring(0.47, 1.02, 0.030, 0.012, 0.008, (0.12, 0.11, 0.10))
    t.f *= (1 - 0.35 * np.exp(-t.Y / 0.12))[..., None]


def t_tuer2(t):
    """gestrichene Rahmentür mit drei Füllungen"""
    k = maserung(t.h, t.w, t.ppm, 231)
    k = (k[0] * 0.25, k[1])
    t.kasten(-0.01, t.b + 0.01, -0.01, t.hh + 0.01, 0.0, LACK, 0.003, k)
    for a, b in ((0.16, 0.62), (0.75, 1.30), (1.43, 2.04)):
        e = np.minimum(np.minimum(t.X - 0.09, t.b - 0.09 - t.X), np.minimum(t.Y - a, b - t.Y))
        t.setze(e > 0, np.where(e < 0.022, -0.012 * glatt(e, 0, 0.008), -0.012 + 0.012 * glatt(e, 0.026, 0.055)) + k[1], np.asarray(LACK, F) * (1 + k[0])[..., None], True)
    t.kugel(0.505, 1.02, 0.024, 0.012, (0.34, 0.25, 0.10), 0.9)
    t.f *= (1 - 0.3 * np.exp(-t.Y / 0.10))[..., None]


def _steine(t, polys, seed, pal, warp=0.004, **kw):
    b = t.w / t.ppm
    wp = [warp * rausch(t.h, t.w, b / 0.09, 0.7, seed + s, tief=min(2, b / 0.4)) + warp * 0.4 * rausch(t.h, t.w, b / 0.02, 0.5, seed + s + 3, tief=b / 0.08) for s in (0, 1)]
    e, ids, lx, ly = vielecke(t.h, t.w, t.ppm, polys, wp)
    h, f = steinwerk(e, ids, lx, ly, t.ppm, seed + 10, pal, (0.46, 0.40, 0.31), **kw)
    return e, h, f


HAUSTEIN = [(0.47, 0.40, 0.30), (0.52, 0.45, 0.345), (0.43, 0.37, 0.285), (0.49, 0.405, 0.29)]
KW = dict(rund=(0.008, 0.018), hoch=0.014, kipp=0.012, rau=0.8, fuge=0.004, voll=0.003, flechte=0.7)


def t_gewaende(t):
    """Türgewände: hochkant gestapelte Werksteine"""
    r = np.random.default_rng(241)
    y, polys = -0.05, []
    while y < t.hh:
        d = r.uniform(0.30, 0.52)
        polys.append([(-0.02, y), (t.b + 0.02, y), (t.b + 0.02, y + d), (-0.02, y + d)])
        y += d
    _, h, f = _steine(t, polys, 242, HAUSTEIN, **KW)
    t.setze(np.ones_like(h), h, f, True)


def t_sturz(t):
    """scheitrechter Sturz: Keilsteine über einer geraden Öffnung"""
    polys, m, n = [], t.b / 2, 7
    for k in range(n):
        a, b = -1 + 2 * k / n, -1 + 2 * (k + 1) / n
        o = 0.035 if k == n // 2 else 0.0 if k % 2 else -0.035
        polys.append([(m + a * m * 0.80, 0.0), (m + b * m * 0.80, 0.0), (m + b * m * 0.985, t.hh - 0.04 + o), (m + a * m * 0.985, t.hh - 0.04 + o)])
    e, h, f = _steine(t, polys, 252, HAUSTEIN, warp=0.003, **KW)
    t.setze(e > -0.003, h, f, True)


def t_tympanon(t):
    """Bogen über dem Kirchenportal: Keilsteine, darin ein Relief mit Kreuz"""
    m, polys, n = t.b / 2, [], 13
    for k in range(n):
        a, b = math.pi * k / n, math.pi * (k + 1) / n
        o = 0.05 if k == n // 2 else 0
        ri, ra = 1.10, 1.40 + o
        polys.append([(m + math.cos(a) * ri, math.sin(a) * ri), (m + math.cos(a) * ra, math.sin(a) * ra), (m + math.cos(b) * ra, math.sin(b) * ra), (m + math.cos(b) * ri, math.sin(b) * ri)])
    e, h, f = _steine(t, polys, 262, HAUSTEIN, **KW)
    t.setze((np.hypot(t.X - m, t.Y) < 1.12) & (t.Y > 0), np.full_like(h, -0.03), (0.55, 0.50, 0.42), True)
    for a in ((m - 0.045, m + 0.045, 0.14, 0.92), (m - 0.24, m + 0.24, 0.55, 0.64)):
        t.kasten(*a, 0.0, (0.50, 0.44, 0.34), 0.012)
    t.ring(m, 0.0, 1.03, 0.05, -0.028, (0.47, 0.41, 0.32))
    for s in (-1, 1):
        for k in range(5):
            t.ring(m + s * (0.36 + 0.10 * k), 0.16 + 0.10 * k * (1 - 0.18 * k), 0.07, 0.022, -0.03, (0.50, 0.45, 0.36))
    t.setze(e > -0.003, h, f, True)
    t.altern(263, 0.08)


def t_ecke(t):
    """Eckquader, abwechselnd lang und kurz; die Hauskante liegt links"""
    polys, y, k = [], 0.0, 0
    n = 4
    for k in range(n):
        d, b = t.hh / n, (t.b - 0.02) if k % 2 == 0 else (t.b * 0.62)
        polys.append([(-0.05, y), (b, y), (b, y + d), (-0.05, y + d)])
        y += d
    e, h, f = _steine(t, polys, 272, HAUSTEIN, warp=0.0045, **KW)
    t.setze(e > -0.002, h, f, True)


def t_band(t):
    """Werksteine in einer Reihe: Sockel, Mauerkrone, Brunnenrand, Stufen"""
    r = np.random.default_rng(281)
    b = r.uniform(0.34, 0.62, 5)
    b *= t.b / b.sum()
    x, polys = 0.0, []
    for d in b:
        polys.append([(x, 0), (x + d, 0), (x + d, t.hh), (x, t.hh)])
        x += d
    _, h, f = _steine(t, polys, 282, HAUSTEIN, **KW)
    t.setze(np.ones_like(h), h, f, True)


def t_gesims(t):
    """Gesims mit Profil"""
    y = t.Y / t.hh
    z = 0.05 * np.select([y > 0.80, y > 0.42, y > 0.28], [np.ones_like(y), 0.30 + 0.62 * np.sin(np.clip((y - 0.42) / 0.38, 0, 1) * math.pi / 2), np.full_like(y, 0.26)], 0.05 + 0.10 * y)
    n1 = rausch(t.h, t.w, 60, 0.7, 291, tief=6)
    n2 = rausch(t.h, t.w, 300, 0.4, 292, tief=40)
    fuge = 1 - glatt(np.abs((t.X + 0.02) % 0.6 - 0.3), 0.002, 0.006)
    t.setze(np.ones_like(z), z + 0.0012 * n1 + 0.0005 * n2 - 0.004 * fuge, np.asarray((0.53, 0.46, 0.355), F) * (1 + 0.10 * n1 + 0.08 * n2 - 0.4 * fuge)[..., None], True)


def _ton(t, seed, k):
    r = np.random.default_rng(seed)
    return np.asarray(ZIEGEL, F)[r.integers(len(ZIEGEL), size=k)] * (1 + r.normal(0, 0.10, (k, 1)))


def t_first(t):
    """Firstziegel, abgewickelt: sechs Hohlziegel hintereinander in Mörtel"""
    ton = _ton(t, 301, 6)
    k = np.clip((t.X / 0.4).astype(int), 0, 5)
    l = t.X / 0.4 - k
    n1, n2 = rausch(t.h, t.w, 80, 0.7, 302, tief=6), rausch(t.h, t.w, 380, 0.4, 303, tief=50)
    z = 0.020 * l + 0.0012 * n1 - 0.012 * (1 - glatt(l, 0, 0.02))
    f = ton[k] * (1 + 0.12 * n1 + 0.10 * n2)[..., None]
    f = misch(f, (0.48, 0.46, 0.34), 0.6 * glatt(rausch(t.h, t.w, 70, 0.5, 304, tief=8) + 0.4 * n2, 1.4, 2.4))
    t.setze(np.ones_like(z), z, f, True)
    m = np.minimum(t.Y, t.hh - t.Y) < 0.022 + 0.005 * n1
    t.setze(m, 0.012 + 0.003 * n1, np.asarray((0.50, 0.45, 0.37), F) * (1 + 0.12 * n2)[..., None], True)


def t_stirn(t):
    """Traufe von vorn: Enden der Mönche und Nonnen, dazwischen Schatten; oben und unten freigestellt"""
    ton = _ton(t, 311, 21)
    n2 = rausch(t.h, t.w, 300, 0.5, 312, tief=20)
    for k in range(11):
        x, y = k * 0.24, 0.058
        d = np.hypot(t.X - x, (t.Y - y) / 0.90)
        # Hohlraum unter dem Mönch, zum Teil mit Mörtel zu
        t.setze((d < 0.076) & (t.Y > y - 0.01), np.full_like(d, -0.05), np.asarray((0.055, 0.04, 0.03), F) * (1 + 0.1 * n2)[..., None], True)
        if k % 3 == 1:
            t.setze((d < 0.070) & (t.Y > y - 0.01) & (d > 0.02 + 0.01 * n2), -0.02 + 0.004 * n2, np.asarray((0.42, 0.37, 0.30), F) * (1 + 0.1 * n2)[..., None], True)
    for k in range(10):
        x, y = k * 0.24 + 0.12, 0.085
        d = np.hypot(t.X - x, (t.Y - y) / 0.74)
        t.setze((d < 0.101) & (d > 0.080) & (t.Y < y), 0.006 - 0.004 * np.abs(d - 0.09) / 0.01, ton[k] * (0.92 + 0.1 * n2)[..., None], True)
        t.setze((d <= 0.080) & (t.Y < y) & (t.Y > y - 0.075), np.full_like(d, -0.04), np.asarray((0.13, 0.075, 0.05), F) * (1 + 0.1 * n2)[..., None])
    for k in range(11):
        x, y = k * 0.24, 0.058
        d = np.hypot(t.X - x, (t.Y - y) / 0.90)
        t.setze((d < 0.0935) & (d > 0.0745) & (t.Y > y - 0.012), 0.016 - 0.005 * np.abs(d - 0.084) / 0.01, ton[11 + k % 10] * (1 + 0.1 * n2)[..., None], True)


def t_genoise(t):
    """Traufgesims aus zwei Reihen Hohlziegeln (Génoise), in Mörtel gesetzt; oben kragt es weiter aus"""
    n1, n2 = rausch(t.h, t.w, 60, 0.7, 321, tief=6), rausch(t.h, t.w, 300, 0.4, 322, tief=40)
    t.setze(np.ones_like(n1), 0.002 * n1 + 0.02 * t.Y / t.hh, np.asarray((0.60, 0.54, 0.45), F) * (1 + 0.08 * n1 + 0.06 * n2)[..., None], True)
    ton = _ton(t, 323, 40)
    for i, (y, z) in enumerate(((0.012, 0.0), (0.150, 0.04))):
        t.setze((t.Y > y + 0.108) & (t.Y < y + 0.130), z + 0.022 + 0.001 * n1, np.asarray((0.45, 0.24, 0.145), F) * (1 + 0.14 * n1 + 0.08 * n2)[..., None], True)
        for k in range(-1, 11):
            x = k * 0.24 + 0.12 * (i % 2) + 0.12
            d = np.hypot(t.X - x, t.Y - y)
            drin = (d < 0.090) & (t.Y > y)
            t.setze(drin, z - 0.028 + 0.002 * n1, np.asarray((0.30, 0.255, 0.20), F) * (1 + 0.12 * n2)[..., None], True)
            t.setze((d < 0.108) & (d > 0.088) & (t.Y > y), z + 0.018 - 0.004 * np.abs(d - 0.098) / 0.01, ton[(k + 1 + 13 * i) % 40] * (1 + 0.1 * n2)[..., None], True)


def t_sparren(t):
    """Dachüberstand von unten: Schalung, davor Sparren alle 60 cm"""
    b, f = bretterwand(t.w, t.h, t.ppm, [0, 0.15, 0.31, 0.46], 331, HOLZ, stoss=False, takt=9)
    t.setze(np.ones((t.h, t.w)), b.T[::-1], f.transpose(1, 0, 2)[::-1] * 1.05, True)
    k = maserung(t.h, t.w, t.ppm, 332)
    for i in range(4):
        t.kasten(0.26 + 0.6 * i, 0.26 + 0.6 * i + 0.085, -0.02, t.hh + 0.02, 0.09, (0.27, 0.18, 0.115), 0.006, (k[0], k[1]))


def t_bohle(t):
    """gesägter Balken, waagerechte Fasern"""
    k = maserung(t.w, t.h, t.ppm, 341)
    g, gh = k[0].T[::-1], k[1].T[::-1]
    fl = rausch(t.h, t.w, 14, 0.8, 342)
    t.setze(np.ones_like(g), gh, np.asarray((0.34, 0.265, 0.19), F) * np.maximum(0.15, 1 + 1.1 * g + 0.10 * fl)[..., None], True)


def t_eisen(t):
    n1, n2 = rausch(t.h, t.w, 30, 0.7, 351), rausch(t.h, t.w, 120, 0.4, 352, tief=10)
    f = misch(np.full((t.h, t.w, 3), (0.085, 0.083, 0.085), F), (0.20, 0.085, 0.035), 0.75 * glatt(n1 + 0.4 * n2, 0.9, 2.0))
    t.setze(np.ones_like(n1), 0.0006 * n1 + 0.0004 * n2, f * (1 + 0.10 * n2)[..., None], True)


def t_rinne(t):
    """Zinkblech (Dachrinne, Fallrohr) mit Naht und Schelle"""
    n1 = rausch(t.h, t.w, 26, 0.7, 361, zug=(1, 3))
    n2 = rausch(t.h, t.w, 160, 0.4, 362, tief=10)
    f = np.asarray((0.40, 0.41, 0.41), F) * (1 + 0.12 * n1 + 0.05 * n2)[..., None]
    t.setze(np.ones_like(n1), 0.0005 * n1, misch(f, (0.60, 0.61, 0.60), 0.4 * glatt(n1, 1.0, 2.0)), True)
    t.kasten(0.55, 0.585, -0.01, t.hh + 0.01, 0.004, (0.30, 0.305, 0.31), 0.002)
    t.kasten(1.15, 1.156, -0.01, t.hh + 0.01, 0.002, (0.34, 0.345, 0.35), 0.001)


def t_sack(t):
    """gestapelte Sandsäcke: sieben Lagen im Verband, von links nach rechts nahtlos"""
    r = np.random.default_rng(371)
    n1, n2 = rausch(t.h, t.w, 26, 0.8, 372, tief=3), rausch(t.h, t.w, 330, 0.2, 373, tief=80)
    falte = rausch(t.h, t.w, 60, 0.7, 374, tief=8, zug=(3, 1))
    t.setze(np.ones_like(n1), np.full_like(n1, -0.05), (0.06, 0.05, 0.035), True)
    for i in range(7):
        for k in range(-1, 4):
            b, hh = 0.5 + r.normal(0, 0.012), 0.166
            q = np.random.default_rng((k % 3) * 11 + i * 97)
            x, y = k * 0.5 + 0.25 + 0.25 * (i % 2) + q.normal(0, 0.01), i * 0.15 + 0.074 + q.normal(0, 0.003)
            u, v = (t.X - x) / (0.5 * b), (t.Y - y - 0.02 * q.normal() * (t.X - x)) / (0.5 * hh)
            s = 1 - np.abs(u) ** 5 - np.abs(v) ** 2.6
            z = 0.07 * np.maximum(s, 0) ** 0.5 + 0.006 * n1 + 0.0035 * falte + 0.02 * q.random()
            ton = np.asarray((0.43, 0.36, 0.235), F) * (1 + q.normal(0, 0.09)) * np.array([1, 1 + q.normal(0, 0.02), 1 + q.normal(0, 0.05)])
            # Naht an den Enden
            naht = (1 - glatt(np.abs(np.abs(u) - 0.90), 0.012, 0.03)) * 0.35
            t.setze(s > 0, z, ton * (1 + 0.08 * n1 + 0.10 * n2 + 0.06 * falte - naht)[..., None])


def t_stroh(t):
    """Strohballen von der Seite, zwei Schnüre"""
    r = np.random.default_rng(381)
    n1 = rausch(t.h, t.w, 20, 0.8, 382)
    halm = rausch(t.h, t.w, 300, 0.2, 383, tief=60, zug=(1, 9)) + rausch(t.h, t.w, 260, 0.2, 384, tief=50, zug=(3.5, 4))
    t.setze(np.ones_like(n1), 0.010 * n1 + 0.0035 * halm, np.asarray((0.46, 0.34, 0.14), F) * np.maximum(0.2, 1 + 0.13 * n1 + 0.22 * halm)[..., None], True)
    for _ in range(420):
        x, y, a, l = r.uniform(0, t.b), r.uniform(0, t.hh), r.normal(0, 0.5), r.uniform(0.05, 0.16)
        c = np.asarray((0.56, 0.43, 0.20)) * r.uniform(0.7, 1.15)
        x0, x1 = x - math.cos(a) * l / 2, x + math.cos(a) * l / 2
        y0, y1 = y - math.sin(a) * l / 2, y + math.sin(a) * l / 2
        i0, i1 = max(0, int((t.hh - max(y0, y1) - 0.01) * t.ppm)), min(t.h, int((t.hh - min(y0, y1) + 0.01) * t.ppm))
        j0, j1 = max(0, int((min(x0, x1) - 0.01) * t.ppm)), min(t.w, int((max(x0, x1) + 0.01) * t.ppm))
        s = (slice(i0, i1), slice(j0, j1))
        d = np.abs((x1 - x0) * (t.Y[s] - y0) - (y1 - y0) * (t.X[s] - x0)) / l
        m = d < 0.0022
        t.z[s] = np.where(m, t.z[s] + 0.004, t.z[s])
        t.f[s] = np.where(m[..., None], c.astype(F), t.f[s])
    for x in (0.38, 0.92):
        t.z -= 0.03 * np.exp(-((t.X - x) / 0.03) ** 2)
        m = np.abs(t.X - x - 0.004 * n1) < 0.005
        t.f = np.where(m[..., None], np.asarray((0.50, 0.30, 0.12), F), t.f)


def t_uhr(t):
    """Kirchturmuhr: emailliertes Blatt, römische Zahlen, Steinrahmen"""
    m = t.b / 2
    d = np.hypot(t.X - m, t.Y - m)
    t.setze(d < m, 0.035 * glatt(m - d, 0, 0.02) * (1 - glatt(m - d, 0.05, 0.09)), (0.47, 0.41, 0.31), True)
    t.setze(d < m - 0.09, np.full_like(d, 0.0), (0.74, 0.72, 0.66), True)
    schwarz = (0.045, 0.045, 0.05)
    t.ring(m, m, m - 0.13, 0.008, 0.0, schwarz, hoch=0.1)
    t.ring(m, m, m - 0.28, 0.006, 0.0, schwarz, hoch=0.1)
    for k in range(60):
        a = math.radians(k * 6)
        g = 0.024 if k % 5 == 0 else 0.012
        t.strich(m + math.sin(a) * (m - 0.105), m + math.cos(a) * (m - 0.105), m + math.sin(a) * (m - 0.105 - g), m + math.cos(a) * (m - 0.105 - g), 0.004 if k % 5 == 0 else 0.0022, 0.0, schwarz, 0.1)
    zahl = [2, 1, 2, 3, 3, 1, 2, 3, 4, 3, 1, 2]
    for k in range(12):
        # Striche je Zahl angedeutet, wie man sie von unten sieht
        a = math.radians(k * 30)
        for j in range(zahl[k]):
            v = (j - (zahl[k] - 1) / 2) * 0.026
            ca, sa = math.cos(a), math.sin(a)
            r0, r1 = m - 0.255, m - 0.15
            schief = 0.012 if (k in (4, 5, 6, 8, 9, 10, 11) and j == 0) else 0
            t.strich(m + sa * r0 + ca * (v - schief), m + ca * r0 - sa * (v - schief), m + sa * r1 + ca * (v + schief), m + ca * r1 - sa * (v + schief), 0.0055, 0.0, schwarz, 0.1)
    for a, l, w in ((302, 0.27, 0.014), (58, 0.42, 0.010)):
        a = math.radians(a)
        t.strich(m - math.sin(a) * 0.09, m - math.cos(a) * 0.09, m + math.sin(a) * l, m + math.cos(a) * l, w, 0.012, schwarz, 0.4)
    t.kugel(m, m, 0.028, 0.012, (0.30, 0.22, 0.09), 0.6)
    t.altern(391, 0.06)


def t_rose(t):
    """Rosette: Maßwerk aus Stein, dahinter bunte Scheiben in Blei"""
    m = t.b / 2
    d = np.hypot(t.X - m, t.Y - m)
    w = np.degrees(np.arctan2(t.Y - m, t.X - m)) % 360
    bunt = [(0.030, 0.055, 0.16), (0.16, 0.035, 0.03), (0.17, 0.115, 0.03), (0.035, 0.11, 0.075), (0.06, 0.05, 0.15)]
    ring = np.select([d < 0.22, d < 0.52], [0, 1], 2)
    feld = (np.floor(w / 15).astype(int) * 3 + ring * 7 + np.floor(d / 0.13).astype(int)) % 5
    t.setze(d < m, np.full_like(d, -0.07), np.asarray(bunt, F)[feld] * (1.05 + 0.25 * rausch(t.h, t.w, 30, 0.6, 401))[..., None], True)
    blei = (np.abs(w % 15 - 7.5) * np.radians(1) * d < 0.0) | (np.abs(d % 0.13 - 0.065) < 0.004)
    t.f = np.where((blei & (d < m))[..., None], np.asarray((0.03, 0.03, 0.032), F), t.f)
    st = (0.52, 0.455, 0.35)
    for k in range(12):
        a = math.radians(k * 30 + 15)
        t.strich(m + math.cos(a) * 0.20, m + math.sin(a) * 0.20, m + math.cos(a) * 0.66, m + math.sin(a) * 0.66, 0.024, -0.05, st, 1.2)
        b = math.radians(k * 30)
        t.ring(m + math.cos(b) * 0.655, m + math.sin(b) * 0.655, 0.150, 0.036, -0.05, st, hoch=1.3)
    for r_, q in ((0.20, 0.05), (0.095, 0.03)):
        t.ring(m, m, r_, q, -0.045, st, hoch=1.2)
    for r_, q, z in ((0.845, 0.075, -0.03), (0.93, 0.10, 0.0), (m - 0.015, 0.03, 0.02)):
        t.ring(m, m, r_, q, z, st, hoch=0.8)
    fuge = (np.abs((w + 11) % 22.5 - 11.25) * np.radians(1) * d < 0.003) & (d > 0.88)
    t.z = np.where(fuge, t.z - 0.006, t.z)
    t.altern(402, 0.12)


def _blaetter(t, n, r, ort, gr, farben, hell=(0.7, 1.25), falte=0.4):
    """viele kleine Blätter übereinander: ort(k) liefert x, y, z"""
    for k in range(n):
        x, y, z = ort(k)
        l, b, a = r.uniform(*gr), r.uniform(0.55, 0.95), r.uniform(0, 6.283)
        i0, i1 = max(0, int((t.hh - y - l) * t.ppm)), min(t.h, int((t.hh - y + l) * t.ppm) + 1)
        j0, j1 = max(0, int((x - l) * t.ppm)), min(t.w, int((x + l) * t.ppm) + 1)
        if i0 >= i1 or j0 >= j1:
            continue
        s = (slice(i0, i1), slice(j0, j1))
        X, Y = t.X[s] - x, t.Y[s] - y
        u, v = (X * math.cos(a) + Y * math.sin(a)) / l, (-X * math.sin(a) + Y * math.cos(a)) / (l * b)
        q = 1 - u * u - v * v
        zz = z + r.normal(0, 0.35) * u * l + r.normal(0, 0.35) * v * l - falte * np.abs(v) * l * 0.5
        c = np.asarray(farben[r.integers(len(farben))]) * r.uniform(*hell)
        m = (q > 0) & (zz > t.z[s])
        t.z[s] = np.where(m, zz, t.z[s])
        t.f[s] = np.where(m[..., None], (c * (1 - 0.25 * (np.abs(v) < 0.06)[..., None])).astype(F), t.f[s])
        t.a[s] = np.where(m, 1, t.a[s])


GRUEN = [(0.075, 0.135, 0.030), (0.10, 0.17, 0.045), (0.055, 0.105, 0.028), (0.13, 0.19, 0.05)]


def t_geranie(t):
    """hängende Geranien für Blumenkästen: oben grün, darunter rote und rosa Dolden"""
    r = np.random.default_rng(411)
    _blaetter(t, 620, r, lambda k: (r.uniform(0.03, t.b - 0.03), t.hh - 0.03 - abs(r.normal(0, 0.16)) * (0.6 + 0.6 * math.sin(k * 0.7) ** 2), r.uniform(0, 0.05)), (0.018, 0.034), GRUEN)
    for _ in range(34):
        x, y = r.uniform(0.05, t.b - 0.05), t.hh - 0.05 - abs(r.normal(0, 0.15))
        c = [(0.50, 0.025, 0.02), (0.55, 0.06, 0.12), (0.58, 0.16, 0.24)][r.integers(3)]
        _blaetter(t, 20, r, lambda k: (x + r.normal(0, 0.016), y + r.normal(0, 0.014), 0.055 + r.uniform(0, 0.02)), (0.008, 0.013), [c], falte=0.1)


def t_ranke(t):
    """Bougainvillea an der Wand: dichtes Laub, darauf Wolken aus Blüten"""
    r = np.random.default_rng(421)
    m = t.b / 2

    def ort(k):
        a, q = r.uniform(0, 6.283), abs(r.normal(0, 0.55))
        q = min(q, 1.0) * (0.92 + 0.14 * math.sin(a * 5 + 1) + 0.10 * math.sin(a * 9))
        return m + math.cos(a) * q * m * 0.95, m + math.sin(a) * q * m * 0.95, r.uniform(0, 0.05) * (1 - 0.5 * q)
    _blaetter(t, 1500, r, ort, (0.017, 0.034), GRUEN)
    for _ in range(46):
        x, y, z = ort(0)
        c = [(0.46, 0.030, 0.17), (0.54, 0.055, 0.24), (0.40, 0.022, 0.12)][r.integers(3)]
        s = r.uniform(0.025, 0.06)
        _blaetter(t, 34, r, lambda k: (x + r.normal(0, s), y + r.normal(0, s * 0.8), z + 0.03 + r.uniform(0, 0.02)), (0.010, 0.018), [c], falte=0.5)


def t_markise(t):
    """Markisenstoff, grün-weiß gestreift, ausgeblichen, unten Bogenkante"""
    n1, n2 = rausch(t.h, t.w, 12, 0.8, 431), rausch(t.h, t.w, 300, 0.2, 432, tief=90)
    s = (np.floor(t.X / 0.125).astype(int) % 2)[..., None]
    f = np.where(s, np.asarray((0.62, 0.59, 0.51), F), np.asarray((0.055, 0.16, 0.095), F)) * (1 + 0.08 * n1 + 0.05 * n2)[..., None]
    b = np.abs((t.X % 0.25) - 0.125) / 0.125
    m = t.Y > 0.045 * (1 - np.sqrt(np.maximum(0, 1 - (1 - b) ** 2)))
    t.setze(m, 0.002 * n1, f, True)
    t.z = np.where(np.abs(t.Y - 0.17) < 0.004, t.z - 0.003, t.z)


def t_tuch(t):
    """Wäschestoff mit Falten (weiß, Farbe kommt im Spiel dazu)"""
    n1, n2 = rausch(t.h, t.w, 14, 0.9, 441, zug=(3, 1)), rausch(t.h, t.w, 200, 0.2, 442, tief=60)
    t.setze(np.ones_like(n1), 0.008 * n1, np.asarray((0.80, 0.79, 0.76), F) * (1 + 0.05 * n1 + 0.03 * n2)[..., None], True)


def t_netz(t):
    """Fischernetz auf einem Haufen"""
    r = np.random.default_rng(451)
    w = [0.05 * rausch(t.h, t.w, 7, 1.0, s) for s in (452, 453)]
    a, b = (t.X + w[0] + t.Y + w[1]), (t.X + w[0] - t.Y - w[1])
    p = 0.05
    d = np.minimum(np.abs(a % p - p / 2), np.abs(b % p - p / 2))
    rand = np.hypot(t.X / t.b - 0.5, t.Y / t.hh - 0.5) + 0.05 * rausch(t.h, t.w, 8, 0.8, 454)
    n1 = rausch(t.h, t.w, 9, 0.8, 455)
    t.setze(rand < 0.46, 0.02 * n1 - 0.03, np.asarray((0.045, 0.075, 0.060), F) * (1 + 0.3 * n1)[..., None], True)
    t.setze((rand < 0.47) & (d < 0.0062), 0.02 * n1, np.asarray((0.13, 0.27, 0.21), F) * (1 + 0.25 * n1)[..., None], True)
    for _ in range(9):
        x, y = r.uniform(0.2, 0.8), r.uniform(0.2, 0.8)
        t.kugel(x * t.b, y * t.hh, 0.035, 0.03, (0.62, 0.30, 0.06), 0.9)


def t_nummern(t):
    """Hausnummern 1 bis 10 auf blauen Emailschildern (5 x 2 Felder)"""
    z = np.zeros((t.h, t.w), F)
    for k in range(10):
        i, j = k // 5, k % 5
        h, w = t.h // 2, t.w // 5
        z[i * h:i * h + h, j * w:j * w + w] = schrift(str(k + 1), w, h, int(h * 0.62))
    fx, fy = (t.X / t.b * 5) % 1, (t.Y / t.hh * 2) % 1
    e = np.minimum(np.minimum(fx, 1 - fx) * 1.3, np.minimum(fy, 1 - fy))
    f = np.where(((e > 0.05) & (e < 0.085))[..., None], np.asarray((0.72, 0.72, 0.68), F), np.asarray((0.030, 0.075, 0.24), F))
    t.setze(np.ones_like(e), 0.003 * glatt(e, 0, 0.06), misch(f, (0.74, 0.74, 0.70), z), True)
    t.altern(461, 0.08)


def t_schilder(t):
    """gemalte Schilder: Holztafeln mit Schrift (4 untereinander)"""
    h = t.h // 4
    k = maserung(t.w, t.h, t.ppm, 471)
    g = k[0].T[::-1]
    for i, (text, grund, farbe) in enumerate((('BAR', (0.055, 0.13, 0.085), (0.66, 0.58, 0.38)), ('PANIFICIO', (0.36, 0.10, 0.055), (0.70, 0.64, 0.50)),
                                             ('ALIMENTARI', (0.045, 0.10, 0.20), (0.68, 0.65, 0.56)), ('PORTO', (0.60, 0.57, 0.50), (0.05, 0.10, 0.20)))):
        z = np.zeros((t.h, t.w), F)
        z[i * h:i * h + h] = schrift(text, t.w, h, int(h * 0.62))
        y1 = t.hh - i * h / t.ppm
        e = np.minimum(np.minimum(t.X, t.b - t.X), np.minimum(t.Y - (y1 - h / t.ppm), y1 - t.Y))
        f = misch(np.full((t.h, t.w, 3), grund, F), farbe, np.maximum(z, ((e > 0.012) & (e < 0.018)).astype(F)))
        t.setze(e >= 0, 0.012 * glatt(e, 0, 0.008) + 0.001 * z, f * np.maximum(0.3, 1 + 0.45 * g)[..., None], True)


def t_lack(t):
    n1, n2 = rausch(t.h, t.w, 10, 0.8, 481), rausch(t.h, t.w, 90, 0.4, 482, tief=10)
    t.setze(np.ones_like(n1), 0.0004 * n1, np.asarray((0.80, 0.80, 0.79), F) * (1 + 0.035 * n1 + 0.03 * n2 - 0.3 * glatt(n2 + 0.6 * n1, 2.0, 2.8))[..., None], True)


def t_glas(t):
    """dunkle Scheibe, in der sich der Himmel spiegelt"""
    y = t.Y / t.hh
    f = misch(np.full((t.h, t.w, 3), (0.030, 0.042, 0.048), F), (0.20, 0.27, 0.34), glatt(y + 0.25 * (t.X / t.b), 0.45, 1.15) * 0.8)
    t.setze(np.ones_like(y), np.zeros_like(y), f * (1 + 0.1 * rausch(t.h, t.w, 6, 1.0, 491))[..., None], True)


def t_fenster(t):
    """geschlossenes Sprossenfenster, zwei Flügel zu je drei Scheiben"""
    glas = np.empty((t.h, t.w, 3), F)
    glas[:] = (0.028, 0.036, 0.040)
    glas = misch(glas, (0.17, 0.225, 0.28), 0.75 * glatt(t.Y / t.hh + 0.3 * t.X / t.b + 0.12 * rausch(t.h, t.w, 5, 1.0, 501), 0.5, 1.3))
    t.setze(np.ones((t.h, t.w)), np.full((t.h, t.w), -0.05), glas, True)
    k = maserung(t.h, t.w, t.ppm, 502)
    k = (k[0] * 0.25, k[1])
    m = t.b / 2
    for a in ((0, 0.05, 0, t.hh), (t.b - 0.05, t.b, 0, t.hh), (m - 0.055, m + 0.055, 0, t.hh), (0, t.b, 0, 0.06), (0, t.b, t.hh - 0.05, t.hh)):
        t.kasten(*a, 0.0, LACK, 0.006, k)
    for y in (0.36, 0.69):
        t.kasten(0, t.b, y, y + 0.022, -0.012, LACK, 0.005, k)
    t.kasten(m - 0.004, m + 0.004, 0, t.hh, 0.004, (0.45, 0.44, 0.42), 0.002)


def t_ton(t):
    n1, n2 = rausch(t.h, t.w, 9, 0.8, 511), rausch(t.h, t.w, 80, 0.4, 512, tief=10)
    f = np.asarray((0.42, 0.20, 0.115), F) * (1 + 0.10 * n1 + 0.08 * n2)[..., None]
    t.setze(np.ones_like(n1), 0.0005 * n1, misch(f, (0.55, 0.47, 0.38), 0.55 * glatt(n1 + 0.5 * n2, 0.9, 2.2)), True)


def t_seil(t):
    """Tau, gedreht"""
    v = np.clip((t.Y / t.hh - 0.5) * 2, -1, 1)
    p = ((t.X / 0.05) + v * 0.55) % 1
    z = 0.012 * np.sqrt(np.maximum(0, 1 - v * v)) + 0.004 * np.sin(p * math.pi)
    n2 = rausch(t.h, t.w, 200, 0.4, 521, tief=20)
    t.setze(np.ones_like(z), z, np.asarray((0.43, 0.35, 0.23), F) * (0.55 + 0.5 * np.sin(p * math.pi) + 0.12 * n2)[..., None], True)


def t_gitter(t):
    """Lüftungsgitter und Zählerkasten"""
    t.kasten(0, t.b, 0, t.hh, 0.0, (0.40, 0.41, 0.40), 0.006)
    fr = (t.Y / 0.045) % 1
    m = (t.X > 0.05) & (t.X < t.b - 0.05) & (t.Y > 0.045) & (t.Y < t.hh - 0.045)
    t.setze(m, -0.03 + 0.026 * (1 - fr), np.asarray((0.36, 0.37, 0.36), F) * (0.5 + 0.5 * (1 - fr))[..., None], True)
    t.altern(531, 0.14)


def t_draht(t):
    """Stacheldrahtrolle auf der Mauer"""
    r = np.random.default_rng(541)
    for k in range(13):
        x = k * t.b / 12
        t.ring(x + r.normal(0, 0.02), t.hh * 0.5, t.hh * 0.44, 0.0105, 0.01 * (k % 2), (0.27, 0.265, 0.255))
        for a in range(0, 360, 36):
            b = math.radians(a + r.uniform(0, 20))
            px, py = x + math.cos(b) * t.hh * 0.44, t.hh * 0.5 + math.sin(b) * t.hh * 0.44
            q = r.uniform(0, 3.14)
            t.strich(px - math.cos(q) * 0.018, py - math.sin(q) * 0.018, px + math.cos(q) * 0.018, py + math.sin(q) * 0.018, 0.0045, 0.012, (0.30, 0.295, 0.28))


def t_kiste(t):
    """Beschriftung für Container (erfundene Reedereien), weiß zum Einfärben, vom Wetter angegriffen: 4 Zeilen"""
    h = t.h // 4
    a = np.zeros((t.h, t.w), F)
    for i, (text, gr) in enumerate((('SOLE E MARE', 0.80), ('VENTO SUD', 0.86), ('TMRU 230714 5   22G1', 0.50), ('MAX GROSS 30 480 KG', 0.50))):
        a[i * h:i * h + h] = schrift(text, t.w, h, int(h * gr), 'arialbd.ttf')
    ab = rausch(t.h, t.w, 26, 0.7, 611) + 0.7 * rausch(t.h, t.w, 160, 0.4, 612, tief=20)
    a *= ab < 1.75
    n = rausch(t.h, t.w, 40, 0.6, 613)
    t.z[:] = 0
    t.f[:] = np.asarray((0.74, 0.74, 0.72), F) * (1 + 0.06 * n)[..., None]
    t.a = a.astype(F)


def t_rost(t):
    """Rost, der an einer Unterkante hochkriecht: unten geschlossen, nach oben ausgefranst"""
    n0, n1, n2 = rausch(t.h, t.w, 9, 0.7, 621), rausch(t.h, t.w, 46, 0.6, 622), rausch(t.h, t.w, 190, 0.4, 623, tief=20)
    rand = 0.24 + 0.12 * n0 + 0.10 * n1 + 0.05 * n2
    f = misch(np.full((t.h, t.w, 3), (0.215, 0.090, 0.038), F), (0.10, 0.052, 0.032), glatt(n1 + 0.5 * n2, -0.2, 1.6))
    f = misch(f, (0.33, 0.155, 0.06), 0.7 * glatt(n2 - 0.4 * n1, 0.8, 2.0))
    t.z[:] = 0.0012 * n1 + 0.0006 * n2
    t.f[:] = f
    t.a = (t.Y / t.hh < np.clip(rand * 1.4, 0.05, 0.97)).astype(F)


def t_kraut(t):
    """Gras und Kraut am Mauerfuß: verdeckt die harte Kante zwischen Wand und Boden"""
    r = np.random.default_rng(631)
    dicht = lambda x: 0.35 + 0.65 * (0.5 + 0.5 * math.sin(x * 5.236 + 0.6)) * (0.6 + 0.4 * math.sin(x * 13.09 + 2.0))
    farben = [(0.16, 0.20, 0.055), (0.22, 0.24, 0.08), (0.11, 0.16, 0.045), (0.34, 0.30, 0.13), (0.28, 0.26, 0.11)]
    for k in range(560):
        x = r.uniform(0.02, t.b - 0.02)
        d = dicht(x)
        if r.random() > d:
            continue
        l = r.uniform(0.07, 0.27) * (0.55 + 0.45 * d)
        neig, c = r.normal(0, 0.35), np.asarray(farben[r.integers(5)]) * r.uniform(0.75, 1.25)
        x1, y1 = x + neig * l * 0.4, l * 0.6
        x2, y2 = x + neig * l * 1.1, l * r.uniform(0.86, 1.0)
        t.strich(x, -0.01, x1, y1, 0.0042, r.uniform(0, 0.05), c * 0.8, 0.5)
        t.strich(x1, y1, x2, y2, 0.0030, r.uniform(0, 0.05), c, 0.5)
    _blaetter(t, 420, r, lambda k: ((lambda x: (x, abs(r.normal(0, 0.06)) * dicht(x) + 0.008, r.uniform(0.01, 0.06)))(r.uniform(0.02, t.b - 0.02))), (0.012, 0.026), GRUEN)


# Name: Breite, Höhe (m), Bildpunkte je Meter im großen Blatt, Funktion, durchscheinend (Alpha)
TEILE = {
    'stirn': (2.4, 0.155, 426, t_stirn, 1), 'first': (2.4, 0.32, 426, t_first, 0), 'sparren': (2.4, 0.46, 380, t_sparren, 0), 'genoise': (2.4, 0.29, 426, t_genoise, 0),
    'band': (2.4, 0.28, 426, t_band, 0), 'gesims': (2.4, 0.20, 426, t_gesims, 0), 'bohle': (2.4, 0.20, 426, t_bohle, 0), 'draht': (2.4, 0.42, 260, t_draht, 1),
    'laden_l': (0.55, 1.10, 380, t_laden_l, 0), 'laden_b': (0.55, 1.10, 380, t_laden_b, 0), 'tuer': (0.55, 2.20, 380, t_tuer, 0), 'tuer2': (0.55, 2.20, 380, t_tuer2, 0),
    'gewaende': (0.20, 2.40, 426, t_gewaende, 0), 'ecke': (0.46, 1.68, 426, t_ecke, 1), 'sturz': (1.60, 0.36, 426, t_sturz, 1), 'tympanon': (2.90, 1.48, 200, t_tympanon, 1),
    'uhr': (1.30, 1.30, 230, t_uhr, 1), 'rose': (2.00, 2.00, 210, t_rose, 1), 'sack': (1.50, 1.05, 250, t_sack, 0), 'stroh': (1.30, 0.80, 250, t_stroh, 0),
    'geranie': (0.80, 0.50, 400, t_geranie, 1), 'ranke': (1.10, 1.10, 260, t_ranke, 1), 'markise': (1.00, 0.70, 200, t_markise, 1), 'tuch': (0.80, 0.80, 140, t_tuch, 0),
    'netz': (1.00, 1.00, 190, t_netz, 1), 'nummern': (1.00, 0.30, 480, t_nummern, 0), 'schilder': (1.60, 1.20, 200, t_schilder, 0), 'fenster': (1.10, 1.10, 220, t_fenster, 0),
    'lack': (0.40, 0.40, 240, t_lack, 0), 'glas': (0.40, 0.40, 200, t_glas, 0), 'ton': (0.40, 0.40, 220, t_ton, 0), 'eisen': (0.60, 0.16, 400, t_eisen, 0),
    'kiste': (2.00, 0.80, 230, t_kiste, 1), 'rost': (2.40, 0.20, 290, t_rost, 1), 'kraut': (2.40, 0.30, 300, t_kraut, 1),
    'rinne': (1.20, 0.14, 400, t_rinne, 0), 'seil': (1.00, 0.06, 420, t_seil, 0), 'gitter': (0.60, 0.42, 300, t_gitter, 0),
}
BLATT = 2048


def packen():
    """Bauteile aufs Blatt setzen: {Name: (x, y, Breite, Höhe)} in Bildpunkten, y von oben. Probiert mehrere Reihenfolgen"""
    rand = 6
    gr = {k: (round(v[0] * v[2]), round(v[1] * v[2])) for k, v in TEILE.items()}
    folgen = [lambda k: -max(gr[k]), lambda k: -gr[k][0] * gr[k][1], lambda k: -gr[k][1], lambda k: -gr[k][0], lambda k: -sum(gr[k])]
    for folge in folgen:
        for wahl in range(6):
            frei, ort = [(0, 0, BLATT, BLATT)], {}
            for k in sorted(gr, key=lambda k: (folge(k), k)):
                w, h = gr[k][0] + 2 * rand, gr[k][1] + 2 * rand
                guete = [(lambda f: min(f[2] - w, f[3] - h)), (lambda f: f[2] * f[3] - w * h), (lambda f: (f[1], f[0]))][wahl % 3]
                passt = [(guete(f), i) for i, f in enumerate(frei) if f[2] >= w and f[3] >= h]
                if not passt:
                    break
                x, y, fw, fh = frei.pop(min(passt)[1])
                ort[k] = (x + rand, y + rand, *gr[k])
                # Rest in zwei Rechtecke teilen
                if ((fw - w) * fh > fw * (fh - h)) == (wahl < 3):
                    frei += [(x + w, y, fw - w, fh), (x, y + h, w, fh - h)]
                else:
                    frei += [(x + w, y, fw - w, h), (x, y + h, fw, fh - h)]
                frei = [f for f in frei if f[2] > 12 and f[3] > 12]
            if len(ort) == len(gr):
                return ort
    raise SystemExit('Blatt voll')


def felder():
    """Lage der Bauteile fürs Spiel: [u0, v0, u1, v1, Breite, Höhe], v von unten"""
    o = {}
    for k, (x, y, w, h) in packen().items():
        i = 0.75
        o[k] = [round((x + i) / BLATT, 6), round(1 - (y + h - i) / BLATT, 6), round((x + w - i) / BLATT, 6), round(1 - (y + i) / BLATT, 6), TEILE[k][0], TEILE[k][1]]
    return o


def blatt():
    ort = packen()
    farbe, nor, alpha = np.zeros((BLATT, BLATT, 3), F), np.zeros((BLATT, BLATT, 3), F), np.zeros((BLATT, BLATT), F)
    nor[..., 2] = 1
    farbe[:] = (0.2, 0.17, 0.13)
    nur = OPT.get('nur', '').split(',') if OPT.get('nur') else None
    for k, (x, y, w, h) in ort.items():
        if nur and k not in nur:
            continue
        b, hh, ppm, fn, frei = TEILE[k]
        t = Blatt(b, hh, ppm)
        fn(t)
        # Rand spiegeln, damit das Licht nicht vom gegenüberliegenden Rand kommt
        p = 40
        z = np.pad(t.z, p, mode='edge')
        ao = himmel(z, ppm, 0.10)[p:-p, p:-p]
        n = neigung(z, ppm, 1.1)[p:-p, p:-p]
        f = t.f * (0.22 + 0.78 * ao)[..., None]
        if frei:
            # Farbe unter die freigestellten Stellen ziehen
            for s in (2, 6, 20, 60):
                g = weich(np.pad(np.dstack([f * t.a[..., None], t.a]), ((s, s), (s, s), (0, 0)), mode='edge'), s)[s:-s, s:-s]
                f = np.where((t.a > 0.5)[..., None], f, np.where((g[..., 3:] > 0.02), g[..., :3] / np.maximum(g[..., 3:], 0.02), f))
        r = 6
        sub = (slice(y - r, y + h + r), slice(x - r, x + w + r))
        farbe[sub] = np.pad(f, ((r, r), (r, r), (0, 0)), mode='edge')
        nor[sub] = np.pad(n, ((r, r), (r, r), (0, 0)), mode='edge')
        alpha[sub] = 0 if frei else 1
        alpha[y:y + h, x:x + w] = t.a if frei else 1
    d = os.path.join(ZIEL, 'blatt')
    a = np.maximum(alpha, 0.02)
    for aus in ('_fein', ''):
        webp(np.dstack([srgb(farbe), a]), os.path.join(d, f'diff{aus}.webp'), 66 if aus else 74)
        nn = nor / np.maximum(1e-4, np.sqrt((nor ** 2).sum(-1, keepdims=True)))
        webp(nn * 0.5 + 0.5, os.path.join(d, f'nor{aus}.webp'), 58 if aus else 66)
        farbe, nor, a = halb(farbe), halb(nor), halb(a)
    webp(np.full((8, 8, 3), 1.0), os.path.join(d, 'arm.webp'), 60)
    with open(os.path.join(ROOT, 'src', 'world', 'haeuserblatt.json'), 'w', newline='\n') as f:
        f.write(json.dumps(felder(), separators=(', ', ': ')).replace('], ', '],\n') + '\n')
    voll = sum(v[2] * v[3] for v in ort.values()) / BLATT ** 2
    print(f'Blatt: {len(ort)} Teile, {voll * 100:.0f} % belegt', flush=True)


def vorschau():
    """alle Farbbilder und Reliefs klein auf ein Bild"""
    namen = ['putz', 'bruch', 'quader', 'ziegel', 'bretter', 'blech', 'fliesen']
    ein, f, l = [], '', ''
    for i, (n, k) in enumerate([(n, k) for k in ('diff', 'nor') for n in namen]):
        ein += ['-i', os.path.join(ZIEL, n, k + '.webp')]
        f += f'[{i}:v]scale=480:480,format=rgb24[v{i}];'
        l += f'[v{i}]'
    lage = '|'.join(f'{(i % 7) * 480}_{(i // 7) * 480}' for i in range(14))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *ein, '-filter_complex', f'{f}{l}xstack=inputs=14:layout={lage}', '-frames:v', '1', '-q:v', '3', os.path.join(ROH, 'vorschau.jpg')], check=True)


if __name__ == '__main__':
    for was in WAS:
        t0 = time.time()
        globals()[was]()
        print(f'FERTIG {was} {time.time() - t0:.0f} s', flush=True)
