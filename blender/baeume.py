# Bäume des Spiels (seit 25.12.2026): Olivenbaum, Schirmpinie und Zypresse der Insel, dazu Palme, Laubbaum und Tanne
# der Landschaft. Alles entsteht hier per Rechnung, nach Vorbildern aus dem Mittelmeerraum.
#
#   blender --background --factory-startup --python blender/baeume.py -- <Teile>
#
# Teile (mehrere hintereinander möglich):
#   zweige   Zweige mit einzelnen Blättern und Nadeln modellieren und von vorn aufnehmen (Cycles, durchsichtiger
#            Hintergrund): Farbe mit eigener Verschattung, dazu das Relief. Je Art ein einzelner Zweig für die nahen
#            Bäume und ein ganzes Büschel für die einfachen Stufen. -> Blatt-Atlas
#   rinde    kachelnde Rinden (vier Streifen nebeneinander) -> textures/baeume/{diff,nor,arm}.jpg
#   baeume   Stamm und Äste wachsen lassen, Zweige daran verteilen, Feinheitsstufen, Verschattung der Krone
#   fern     Bilder ganzer Bäume für die ganz ferne Stufe
#   glb      alles in models/baeume.glb packen
#   schau    Vorschaubilder nach blender/preview/baeume/
# Zwischenstände liegen in blender/preview/baeume (nicht im Repo), so lässt sich jeder Teil einzeln wiederholen.
#
# Maße in Metern wie im Spiel (y nach oben); erst für Blender wird umgerechnet.

import json
import math
import os
import struct
import subprocess
import sys

import bpy
import numpy as np

HIER = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HIER, '..'))
TEX = os.path.join(ROOT, 'public', 'assets', 'textures', 'baeume')
GLB = os.path.join(ROOT, 'public', 'assets', 'models', 'baeume.glb')
TMP = os.path.join(HIER, 'preview', 'baeume')
os.makedirs(TMP, exist_ok=True)
os.makedirs(TEX, exist_ok=True)

# Felder im Blatt-Atlas (Bildpunkte: x, y von oben, Breite, Höhe). _b: ganzes Büschel statt einzelner Zweig
BLATT = (2048, 1024)
FELDER = {
    'olive': (0, 0, 512, 512), 'olive_b': (512, 0, 512, 512), 'pinie': (1024, 0, 512, 512), 'pinie_b': (1536, 0, 512, 512),
    'zypresse': (0, 512, 320, 512), 'zypresse_b': (320, 512, 320, 512), 'laub_b': (640, 512, 512, 512),
    'tanne': (1152, 512, 512, 512), 'palme': (1664, 512, 192, 512), 'palme_alt': (1856, 512, 192, 512),
}
RAND = 7  # freier Rand je Feld, sonst laufen die Felder in den kleinen Mipmaps ineinander

Z = np.array([0.0, 0.0, 1.0])
GOLD = math.pi * (3 - math.sqrt(5))


def norm(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def linear(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.04045, x / 12.92, np.power((x + 0.055) / 1.055, 2.4))


# ---------------------------------------------------------------- Blätter, Nadeln, Stängel als Netz

class Teile:
    """Netz aus Vierecken: Ecken, Normalen, Farbe der Ober- und der Unterseite"""

    def __init__(self):
        self.v, self.n, self.q, self.o, self.u, self.k = [], [], [], [], [], 0

    def add(self, v, n, q, o, u):
        self.v.append(v)
        self.n.append(n)
        self.q.append(q + self.k)
        self.o.append(o)
        self.u.append(u)
        self.k += len(v)

    def fertig(self):
        return tuple(np.concatenate(a) for a in (self.v, self.n, self.q, self.o, self.u))

    def dazu(self, teil, R, T, s=1.0):
        """ein fertiges Netz gedreht (Spalten von R: rechts, längs, nach vorn), vergrößert und verschoben dazu"""
        v, n, q, o, u = teil
        self.add(v @ R.T * s + T, n @ R.T, q, o, u)


def blaetter(t, B, D, N, L, W, form, falte, bogen, oben, unten, nt=6, rippe=0.18):
    """m Blätter auf einmal: Ansatz B, Richtung D, Oberseite N, Länge L, Breite W; form(0..1): Umriss,
    falte: Ränder höher als die Mittelrippe, bogen: Spitze hängt nach unten"""
    m = len(B)
    S = norm(np.cross(D, N))
    N = np.cross(S, D)
    tt = np.linspace(0, 1, nt + 1)
    bogen = np.broadcast_to(bogen, (m,))
    C = B[:, None] + D[:, None] * (L[:, None] * tt)[..., None] - N[:, None] * ((L * bogen)[:, None] * tt ** 2)[..., None]
    hw = (W[:, None] * 0.5 * form(tt))[..., None]
    V = np.stack([C - S[:, None] * hw + N[:, None] * hw * falte, C, C + S[:, None] * hw + N[:, None] * hw * falte], 2)
    Nt = norm(N[:, None] + D[:, None] * (2 * bogen[:, None] * tt)[..., None])
    nn = np.stack([norm(Nt + S[:, None] * falte), Nt, norm(Nt - S[:, None] * falte)], 2)
    base = (np.arange(m) * (nt + 1) * 3)[:, None] + np.arange(nt)[None] * 3
    a = base.ravel()[:, None]
    q = np.concatenate([a + [0, 1, 4, 3], a + [1, 2, 5, 4]])
    hell = np.ones((nt + 1, 3))
    hell[:, 1] += rippe
    hell *= (0.9 + 0.2 * tt)[:, None]
    o = (oben[:, None, None] * hell[None, ..., None]).reshape(-1, 3)
    u = (unten[:, None, None] * hell[None, ..., None]).reshape(-1, 3)
    t.add(V.reshape(-1, 3), nn.reshape(-1, 3), q, o, u)


def rohre(t, B, D, L, r, form, farbe, spitze=None, seiten=3, nt=3, G=None, bieg=0.0):
    """m dünne Rohre (Nadeln, Stängel, Schuppenzweige): Ansatz B, Richtung D, Länge L, Radius r; G, bieg: Krümmung"""
    m = len(B)
    H = np.where(np.abs(D[:, 1:2]) > 0.9, [[1.0, 0, 0]], [[0, 1.0, 0]])
    S = norm(np.cross(D, H))
    T = np.cross(D, S)
    w = np.arange(seiten) / seiten * 2 * math.pi
    rad = S[:, None] * np.cos(w)[None, :, None] + T[:, None] * np.sin(w)[None, :, None]
    tt = np.linspace(0, 1, nt + 1)
    C = B[:, None] + D[:, None] * (L[:, None] * tt)[..., None]
    if G is not None:
        C = C + G[:, None] * ((L * bieg)[:, None] * tt ** 2)[..., None]
    V = C[:, :, None] + rad[:, None] * (r[:, None] * form(tt))[..., None, None]
    n = np.broadcast_to(rad[:, None], V.shape)
    base = (np.arange(m) * (nt + 1) * seiten)[:, None, None]
    j = (np.arange(nt) * seiten)[None, :, None]
    k = np.arange(seiten)[None, None]
    a = (base + j + k).ravel()
    b = (base + j + (k + 1) % seiten).ravel()
    q = np.stack([a, b, b + seiten, a + seiten], 1)
    spitze = farbe if spitze is None else spitze
    col = farbe[:, None] * (1 - tt)[None, :, None] + spitze[:, None] * tt[None, :, None]
    col = np.repeat(col[:, :, None], seiten, 2).reshape(-1, 3)
    t.add(V.reshape(-1, 3), n.reshape(-1, 3), q, col, col)


def linie(pts, s):
    """Punkte und Richtungen auf einem Linienzug bei den Längen s"""
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    P = np.stack([np.interp(s, d, pts[:, i]) for i in range(3)], 1)
    U = np.stack([np.interp(s, (d[1:] + d[:-1]) / 2, np.diff(pts[:, i]) / np.maximum(np.diff(d), 1e-9)) for i in range(3)], 1)
    return P, norm(U), d[-1]


def staengel(t, pts, r0, r1, farbe):
    a, b = pts[:-1], pts[1:]
    L = np.linalg.norm(b - a, axis=1)
    f = np.linspace(1, 0, len(a))
    rohre(t, a, norm(b - a), L * 1.05, r1 + (r0 - r1) * f, lambda x: np.ones_like(x), np.tile(farbe, (len(a), 1)), seiten=5, nt=1)


def farben(rng, m, basis, streu=0.16, gelb=0.0):
    """Farbe je Blatt: heller und dunkler, einzelne gelblicher"""
    c = np.tile(np.array(basis, float), (m, 1)) * rng.uniform(1 - streu, 1 + streu, (m, 1))
    c *= 1 + rng.normal(0, 0.05, (m, 3))
    g = (rng.random((m, 1)) < gelb) * rng.uniform(0.4, 1, (m, 1))
    return c * (1 - g) + g * np.array(basis) * [1.9, 1.55, 0.95]


def quer(U, ref=Z):
    A = norm(np.cross(U, ref) + 1e-6)
    return A, np.cross(U, A)


def zweig_olive(rng):
    """Olivenzweig, gut 50 cm: schmale Blätter in Paaren, jedes Paar um 90 Grad gedreht, unten silbrig"""
    t = Teile()
    L = 0.5
    y = np.linspace(0, L, 24)
    haupt = np.stack([0.02 * np.sin(y / L * 4.3 + 0.6), y, 0.02 * np.sin(y / L * 3 + 1)], 1)
    haupt -= haupt[0]
    achsen = [(haupt, 0.0034)]
    s, seite = 0.022, 1
    while s < L * 0.94:
        P, U, _ = linie(haupt, np.array([s]))
        f = s / L
        w = math.radians(rng.uniform(66, 80) if f < 0.14 else rng.uniform(40, 60)) * seite
        d = np.array([U[0, 0] * math.cos(w) + U[0, 1] * math.sin(w), -U[0, 0] * math.sin(w) + U[0, 1] * math.cos(w), rng.normal(0, 0.3)])
        l = (0.23 * (1 - f) ** 0.7 + 0.065) * rng.uniform(0.85, 1.12)
        x = np.linspace(0, 1, 9)[:, None]
        achsen.append((P + norm(d) * l * x + np.array([0, 1, -0.15]) * l * 0.16 * x ** 2, 0.0022))
        seite = -seite
        s += rng.uniform(0.022, 0.034)
    for pts, dick in achsen:
        staengel(t, pts, dick, 0.0009, [0.2, 0.18, 0.12])
        lang = linie(pts, np.array([0.0]))[2]
        ks = np.arange(0.016, lang + 0.004, 0.0136)
        P, U, _ = linie(pts, ks)
        A, Q = quer(U)
        psi = np.arange(len(ks)) * math.pi / 2 + rng.normal(0, 0.3, len(ks)) + rng.uniform(0, 3)
        for wende in (0, math.pi):
            rho = A * np.cos(psi + wende)[:, None] + Q * np.sin(psi + wende)[:, None]
            eps = np.radians(60 - 34 * ks / lang + rng.normal(0, 7, len(ks)))[:, None]
            D = norm(U * np.cos(eps) + rho * np.sin(eps))
            N = norm(U * np.sin(eps) - rho * np.cos(eps) + Z * rng.uniform(0.3, 1.5, (len(ks), 1)) + rng.normal(0, 0.28, (len(ks), 3)))
            ll = rng.uniform(0.046, 0.066, len(ks)) * (0.72 + 0.28 * np.minimum(1, (lang - ks) / 0.05 + 0.3))
            blaetter(t, P + rho * 0.0015, D, N, ll, ll * rng.uniform(0.2, 0.27, len(ks)),
                     lambda x: np.clip(4 * x * (1 - x), 0, 1) ** 0.72 * (1.08 - 0.22 * x) + 0.03, 0.22, rng.uniform(-0.06, 0.16, len(ks)),
                     farben(rng, len(ks), [0.135, 0.165, 0.082], 0.2, 0.06), farben(rng, len(ks), [0.36, 0.39, 0.3], 0.1))
    return t.fertig()


def zweig_pinie(rng):
    """Zweig der Schirmpinie, gut 50 cm: Triebe mit Bürsten aus Nadelpaaren (11 bis 14 cm)"""
    t = Teile()
    haupt = np.stack([0.012 * np.sin(np.linspace(0, 3.4, 12)), np.linspace(0, 0.4, 12), 0.01 * np.sin(np.linspace(0, 4, 12))], 1)
    triebe = [haupt]
    for i, (f, w) in enumerate([(0.06, 82), (0.1, -80), (0.3, 62), (0.38, -58), (0.58, 46), (0.66, -44)]):
        P, U, _ = linie(haupt, np.array([f * 0.4]))
        w = math.radians(w + rng.uniform(-6, 6))
        d = norm(np.array([math.sin(w), math.cos(w), rng.uniform(-0.3, 0.45)]))
        l = 0.2 * (1 - f) + 0.075
        x = np.linspace(0, 1, 8)[:, None]
        triebe.append(P + d * l * x + np.array([0, 1, 0]) * l * 0.22 * x ** 2)
    for pts in triebe:
        lang = linie(pts, np.array([0.0]))[2]
        staengel(t, pts, 0.0062, 0.0036, [0.2, 0.115, 0.06])
        n = int(210 * (lang / 0.25) ** 0.5)
        u = rng.uniform(0.22, 1, n) ** 0.72
        P, U, _ = linie(pts, u * lang)
        A, Q = quer(U)
        psi = rng.uniform(0, 2 * math.pi, n)
        eps = np.radians(76 - 54 * u ** 1.4 + rng.normal(0, 8, n))
        for k in (-1, 1):
            rho = A * np.cos(psi + k * 0.09)[:, None] + Q * np.sin(psi + k * 0.09)[:, None]
            e = (eps + k * 0.03)[:, None]
            D = norm(U * np.cos(e) + rho * np.sin(e))
            alt = (u < 0.42)[:, None]
            c = farben(rng, n, [0.125, 0.172, 0.045], 0.2, 0.05)
            c = np.where(alt, c * [0.66, 0.66, 0.7], c)
            c = np.where((rng.random((n, 1)) < 0.03) & alt, np.array([[0.27, 0.15, 0.06]]), c)
            rohre(t, P, D, rng.uniform(0.098, 0.135, n), np.full(n, 0.0015), lambda x: 1.05 - 0.75 * x ** 2.2, c * 0.86, c * [1.24, 1.2, 1.1],
                  seiten=3, nt=3, G=U, bieg=rng.uniform(0.04, 0.2, n))
    return t.fertig()


def zweig_zypresse(rng):
    """Schuppenzweig der Zypresse, gut 55 cm: feine Verzweigungen in drei Stufen, steil nach oben"""
    t = Teile()
    L = 0.56
    y = np.linspace(0, L, 20)
    haupt = np.stack([0.012 * np.sin(y / L * 3.7), y, 0.015 * np.sin(y / L * 2.6)], 1)
    staengel(t, haupt, 0.0042, 0.0016, [0.11, 0.1, 0.05])
    B, D, LL, F = [], [], [], []
    s, seite = 0.012, 1
    schuppe = np.array([0.062, 0.105, 0.04])
    while s < L * 0.985:
        f = s / L
        P, U, _ = linie(haupt, np.array([s]))
        for _k in range(2):
            w = math.radians(rng.uniform(26, 38) + (18 if f < 0.12 else 0)) * seite
            d = norm(np.array([math.sin(w), math.cos(w), rng.normal(0, 0.33)]))
            l = (0.185 * (1 - f) ** 0.75 + 0.03) * rng.uniform(0.8, 1.15)
            x = np.linspace(0, 1, 7)[:, None]
            ast = P + d * l * x + np.array([-seite * 0.1, 1, 0]) * l * 0.12 * x ** 2
            staengel(t, ast, 0.0027, 0.0016, schuppe * 0.8)
            ks = np.arange(0.008, l, 0.0088)
            p, u, _ = linie(ast, ks)
            sg = np.where(np.arange(len(ks)) % 2, 1.0, -1.0)
            wi = np.radians(rng.uniform(34, 50, len(ks))) * sg
            dd = norm(np.stack([u[:, 0] * np.cos(wi) + u[:, 1] * np.sin(wi), -u[:, 0] * np.sin(wi) + u[:, 1] * np.cos(wi),
                                u[:, 2] + rng.normal(0, 0.45, len(ks))], 1))
            ll = (0.02 + 0.034 * (1 - ks / l)) * rng.uniform(0.75, 1.2, len(ks))
            B.append(p); D.append(dd); LL.append(ll); F.append(np.full(len(ks), f))
            # dritte Stufe: je zwei kurze Spitzen
            for g in (-1, 1):
                m = p + dd * (ll * 0.45)[:, None]
                wi2 = np.radians(rng.uniform(32, 48, len(ks))) * g
                d3 = norm(np.stack([dd[:, 0] * np.cos(wi2) + dd[:, 1] * np.sin(wi2), -dd[:, 0] * np.sin(wi2) + dd[:, 1] * np.cos(wi2),
                                    dd[:, 2] + rng.normal(0, 0.4, len(ks))], 1))
                B.append(m); D.append(d3); LL.append(ll * rng.uniform(0.45, 0.7, len(ks))); F.append(np.full(len(ks), f))
            seite = -seite
        s += rng.uniform(0.016, 0.022)
    B, D, LL = np.concatenate(B), np.concatenate(D), np.concatenate(LL)
    c = farben(rng, len(B), schuppe, 0.2, 0.05)
    rohre(t, B, D, LL, np.full(len(B), 0.0026), lambda x: (0.85 + 0.25 * np.abs(np.sin(x * 9.4))) * (1 - 0.55 * x ** 3), c * 0.85,
          c * [1.5, 1.38, 1.15], seiten=3, nt=4)
    return t.fertig()


def zweig_laub(rng):
    """kurzer Laubzweig mit breiten Blättern (9 bis 12 cm)"""
    t = Teile()
    L = 0.4
    y = np.linspace(0, L, 12)
    haupt = np.stack([0.02 * np.sin(y * 9), y, 0.02 * np.cos(y * 7)], 1)
    haupt -= haupt[0]
    staengel(t, haupt, 0.004, 0.0015, [0.16, 0.12, 0.07])
    ks = np.concatenate([np.arange(0.05, L, 0.026), [L]])
    n = len(ks)
    P, U, _ = linie(haupt, ks)
    A, Q = quer(U)
    psi = np.arange(n) * 2.4 + rng.normal(0, 0.3, n)
    rho = A * np.cos(psi)[:, None] + Q * np.sin(psi)[:, None]
    eps = np.radians(62 - 40 * ks / L + rng.normal(0, 9, n))[:, None]
    D = norm(U * np.cos(eps) + rho * np.sin(eps))
    N = norm(U * np.sin(eps) - rho * np.cos(eps) + Z * rng.uniform(0.3, 1.4, (n, 1)) + rng.normal(0, 0.3, (n, 3)))
    ll = rng.uniform(0.085, 0.12, n)
    blaetter(t, P + D * 0.02, D, N, ll, ll * rng.uniform(0.56, 0.7, n), lambda x: np.sin(math.pi * np.clip(x, 0, 1) ** 0.72) ** 0.8 + 0.01, 0.16,
             rng.uniform(0.0, 0.25, n), farben(rng, n, [0.1, 0.165, 0.042], 0.2, 0.08), farben(rng, n, [0.17, 0.225, 0.1], 0.1), nt=8)
    return t.fertig()


def zweig_tanne(rng):
    """flacher Tannenzweig, knapp 1 m: Seitentriebe mit kurzen Nadeln in zwei Zeilen"""
    t = Teile()
    L = 0.92
    y = np.linspace(0, L, 24)
    haupt = np.stack([0.015 * np.sin(y * 5), y, -0.03 * (y / L) ** 2], 1)
    achsen = [(haupt, 0.007)]
    s = 0.04
    while s < L * 0.96:
        P, _, _ = linie(haupt, np.array([s]))
        for seite in (-1, 1):
            f = s / L
            w = math.radians(rng.uniform(50, 62) + (14 if f < 0.1 else 0)) * seite
            d = norm(np.array([math.sin(w), math.cos(w), rng.normal(0, 0.12)]))
            l = (0.42 * (1 - f) ** 0.85 + 0.05) * rng.uniform(0.85, 1.1)
            x = np.linspace(0, 1, 10)[:, None]
            ast = P + d * l * x + np.array([0, 1, -0.2]) * l * 0.1 * x ** 2
            achsen.append((ast, 0.0035))
            for g in np.arange(0.09, l * 0.8, 0.07):
                p, u, _ = linie(ast, np.array([g]))
                for k in (-1, 1):
                    wi = math.radians(48) * k
                    dd = norm(np.array([u[0, 0] * math.cos(wi) + u[0, 1] * math.sin(wi), -u[0, 0] * math.sin(wi) + u[0, 1] * math.cos(wi), rng.normal(0, 0.15)]))
                    achsen.append((p + dd * (0.05 + 0.4 * (l - g) * 0.5) * np.linspace(0, 1, 5)[:, None], 0.0022))
        s += rng.uniform(0.045, 0.06)
    for pts, dick in achsen:
        lang = linie(pts, np.array([0.0]))[2]
        staengel(t, pts, dick, 0.0014, [0.15, 0.1, 0.06])
        n = max(6, int(lang / 0.0021))
        ks = np.sort(rng.uniform(0.004, lang, n))
        P, U, _ = linie(pts, ks)
        A, Q = quer(U)
        psi = np.where(rng.random(n) < 0.5, 0, math.pi) + rng.normal(0, 0.55, n)
        rho = A * np.cos(psi)[:, None] + Q * np.sin(psi)[:, None]
        eps = np.radians(60 - 26 * (ks / lang) ** 4 + rng.normal(0, 8, n))[:, None]
        c = farben(rng, n, [0.05, 0.092, 0.048], 0.22, 0.04)
        rohre(t, P, norm(U * np.cos(eps) + rho * np.sin(eps)), rng.uniform(0.017, 0.024, n), np.full(n, 0.0016), lambda x: 1.0 - 0.5 * x ** 2, c * 0.85, c * 1.25,
              seiten=3, nt=2)
    return t.fertig()


def wedel_palme(rng, alt=False):
    """Palmwedel, gut 3 m: Fiedern in mehreren Ebenen an einer kräftigen Rippe; alt: vertrocknet (hängt am Stamm)"""
    t = Teile()
    L = 3.0
    y = np.linspace(0, L, 30)
    haupt = np.stack([0.03 * np.sin(y * 1.3), y, 0 * y], 1)
    staengel(t, haupt, 0.02, 0.004, [0.3, 0.23, 0.11] if alt else [0.24, 0.26, 0.1])
    ks = np.arange(0.26, L, 0.03)
    n = len(ks)
    f = ks / L
    P, U, _ = linie(haupt, ks)
    for seite in (-1, 1):
        w = np.radians(66 - 46 * f ** 1.2 + rng.normal(0, 5, n)) * seite
        D = norm(np.stack([U[:, 0] * np.cos(w) + U[:, 1] * np.sin(w), -U[:, 0] * np.sin(w) + U[:, 1] * np.cos(w), rng.uniform(-0.35, 0.45, n)], 1))
        ll = (0.62 * np.sin(math.pi * (0.13 + 0.8 * f)) ** 0.75) * rng.uniform(0.88, 1.06, n)
        N = norm(np.tile(Z, (n, 1)) + rng.normal(0, 0.3, (n, 3)))
        if alt:
            o, u = farben(rng, n, [0.33, 0.235, 0.12], 0.25), farben(rng, n, [0.3, 0.22, 0.12], 0.2)
        else:
            o, u = farben(rng, n, [0.105, 0.155, 0.05], 0.2, 0.1), farben(rng, n, [0.16, 0.2, 0.1], 0.1)
        blaetter(t, P, D, N, ll, np.full(n, 0.036), lambda x: np.clip(1.15 - x, 0, 1) ** 0.6 * np.clip(x * 9 + 0.35, 0, 1), 0.45,
                 rng.uniform(0.02, 0.3 if alt else 0.16, n), o, u, nt=5)
    return t.fertig()


def dreibein(D, F):
    """Drehung, die y auf D und z möglichst nach F legt"""
    D = norm(D)
    F = norm(F - D * np.dot(F, D))
    return np.stack([np.cross(D, F), D, F], 1)


def bueschel(zweig, rng, n, R, laenge, tief=0.55, hoch=1.0):
    """viele Zweige, die von einer Mitte nach vorn und zu den Seiten zeigen: ein Stück Krone von außen gesehen"""
    t = Teile()
    for i in range(n):
        z = 1 - (i + 0.5) / n * 1.18
        phi = i * GOLD + rng.normal(0, 0.2)
        rho = math.sqrt(max(0, 1 - z * z))
        c, s = math.cos(phi), math.sin(phi)
        # bis in die Ecken des Felds: Quadrat statt Kreis
        ecke = 1 / max(abs(c), abs(s)) ** 0.75
        d = np.array([c * rho, s * rho, z])
        spitze = np.array([c * rho * R * ecke, s * rho * R * ecke * hoch, z * R * tief])
        D = norm(d * [1, 1, 0.75] + rng.normal(0, 0.16, 3) + np.array([0, 0.12, 0]))
        F = Z + rng.normal(0, 0.45, 3) + np.array([0, 0.3, 0])
        s1 = laenge * rng.uniform(0.86, 1.1)
        t.dazu(zweig, dreibein(D, F), spitze - D * 0.5 * s1, s1)
    return t.fertig()


def bueschel_zypresse(zweig, rng):
    t = Teile()
    for y in np.arange(-0.72, 0.4, 0.105):
        for x in (-0.31, -0.1, 0.1, 0.31):
            x1 = x + rng.normal(0, 0.05)
            D = norm(np.array([x1 * 0.75 + rng.normal(0, 0.1), 1, rng.uniform(0.0, 0.5)]))
            s = rng.uniform(0.85, 1.15)
            t.dazu(zweig, dreibein(D, Z + rng.normal(0, 0.4, 3)), np.array([x1 * 0.85, y + rng.normal(0, 0.04), rng.uniform(-0.25, 0.1)]), s)
    return t.fertig()


def einpassen(teil, feld, mitte):
    """Netz in sein Feld rücken. Liefert (Netz in Atlas-Einheiten, Breite und Höhe des Felds in Metern)"""
    v, n, q, o, u = teil
    x0, y0, w, h = FELDER[feld]
    if mitte:
        # einzelne Spitzen dürfen herausragen, sie fallen weg
        k = min((w / 2 - RAND) / np.percentile(np.abs(v[:, 0]), 98.5), (h / 2 - RAND) / np.percentile(np.abs(v[:, 1]), 98.5))
        px, py = x0 + w / 2 + v[:, 0] * k, y0 + h / 2 - v[:, 1] * k
    else:
        lo, hi = 0.0, np.percentile(v[:, 1], 99.7)
        k = min((w / 2 - RAND) / np.percentile(np.abs(v[:, 0]), 98.5), (h - 2 * RAND) / (hi - lo))
        px, py = x0 + w / 2 + v[:, 0] * k, y0 + h - RAND - (v[:, 1] - lo) * k
    ok = (px > x0 + 3) & (px < x0 + w - 3) & (py > y0 + 3) & (py < y0 + h - 1)
    q = q[ok[q].all(1)]
    V = np.stack([px / 512, (BLATT[1] - py) / 512, v[:, 2] * k / 512], 1)
    col = np.where(n[:, 2:3] >= 0, o, u)
    return (V, q, col), (w / k, h / k)


# ---------------------------------------------------------------- Blender: Netz, Aufnahme

def leeren():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights, bpy.data.images):
        for d in list(coll):
            coll.remove(d)


def netz(name, V, Q, col=None, uv=None, normalen=None):
    me = bpy.data.meshes.new(name)
    k = Q.shape[1]
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    me.loops.add(Q.size)
    me.loops.foreach_set('vertex_index', Q.astype(np.int32).ravel())
    me.polygons.add(len(Q))
    me.polygons.foreach_set('loop_start', np.arange(len(Q), dtype=np.int32) * k)
    me.polygons.foreach_set('loop_total', np.full(len(Q), k, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(Q), dtype=bool))
    if col is not None:
        a = me.color_attributes.new('farbe', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1))], 1).astype(np.float32).ravel())
    if uv is not None:
        l = me.uv_layers.new(name='uv')
        l.data.foreach_set('uv', uv[Q.ravel()].astype(np.float32).ravel())
    if normalen is not None:
        me.normals_split_custom_set_from_vertices(normalen.astype(np.float32))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def stoff(name, bau):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    aus = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(bau(nt), aus.inputs['Surface'])
    return m


def _leuchten(nt, farbe):
    e = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(farbe, e.inputs['Color'])
    return e.outputs[0]


def _attr(nt, name='farbe'):
    a = nt.nodes.new('ShaderNodeAttribute')
    a.attribute_name = name
    return a.outputs['Color']


def _normale(nt, um=False):
    """Normale zur Kamera als Farbe; um: Blender-Achsen in die des Bilds (Kamera waagerecht)"""
    g = nt.nodes.new('ShaderNodeNewGeometry')
    v = g.outputs['Normal']
    if um:
        t = nt.nodes.new('ShaderNodeVectorTransform')
        t.vector_type, t.convert_from, t.convert_to = 'NORMAL', 'WORLD', 'CAMERA'
        nt.links.new(v, t.inputs[0])
        v = t.outputs[0]
        k = nt.nodes.new('ShaderNodeVectorMath')
        k.operation = 'MULTIPLY'
        k.inputs[1].default_value = (1, 1, -1)
        nt.links.new(v, k.inputs[0])
        v = k.outputs[0]
    m = nt.nodes.new('ShaderNodeVectorMath')
    m.operation = 'MULTIPLY_ADD'
    m.inputs[1].default_value = (0.5, 0.5, 0.5)
    m.inputs[2].default_value = (0.5, 0.5, 0.5)
    nt.links.new(v, m.inputs[0])
    return m.outputs[0]


def szene(res, samples, welt=(1, 1, 1), stark=1.0, gpu=False):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    if gpu:
        p = bpy.context.preferences.addons['cycles'].preferences
        try:
            p.compute_device_type = 'OPTIX'
            p.get_devices()
            for d in p.devices:
                d.use = d.type == 'OPTIX'
            s.cycles.device = 'GPU'
        except TypeError:
            pass
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = False
    s.cycles.use_denoising = False
    s.cycles.max_bounces = 2
    s.cycles.diffuse_bounces = 1
    s.cycles.transparent_max_bounces = 32
    s.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
    s.cycles.filter_width = 1.2
    s.render.threads_mode = 'FIXED'
    s.render.threads = 6
    s.render.resolution_x, s.render.resolution_y = res
    s.render.resolution_percentage = 100
    s.render.film_transparent = True
    w = s.world or bpy.data.worlds.new('Welt')
    s.world = w
    if w.node_tree is None:
        w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (*welt, 1)
    bg.inputs['Strength'].default_value = stark
    return s


def kamera(ort, ziel, breite, s=None):
    c = bpy.data.cameras.new('Kamera')
    c.type = 'ORTHO'
    c.ortho_scale = breite
    c.clip_end = 1000
    o = bpy.data.objects.new('Kamera', c)
    bpy.context.scene.collection.objects.link(o)
    from mathutils import Vector
    o.location = ort
    d = Vector(ziel) - Vector(ort)
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = o
    return o


def aufnahme(name, stoff_=None, entrauschen=False):
    """Bild rechnen und als Feld liefern (Höhe x Breite x 4, von oben, Farbe linear und nicht mit Alpha verrechnet)"""
    s = bpy.context.scene
    bpy.context.view_layer.material_override = stoff_
    s.cycles.use_denoising = entrauschen
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.color_depth = '32'
    pfad = os.path.join(TMP, name + '.exr')
    s.render.filepath = pfad
    bpy.ops.render.render(write_still=True)
    bild = bpy.data.images.load(pfad)
    w, h = bild.size
    a = np.empty(w * h * 4, np.float32)
    bild.pixels.foreach_get(a)
    bpy.data.images.remove(bild)
    os.remove(pfad)
    a = a.reshape(h, w, 4)[::-1].astype(np.float64)
    a[..., :3] /= np.maximum(a[..., 3:], 1e-4)
    return a


def ffmpeg(arr, pfad, args):
    """numpy-Feld (0 bis 1, 3 oder 4 Kanäle, von oben) über ffmpeg speichern"""
    h, w, k = arr.shape
    raw = pfad + '.roh'
    np.round(np.clip(arr, 0, 1) * 255).astype(np.uint8).tofile(raw)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba' if k == 4 else 'rgb24', '-s', f'{w}x{h}', '-i', raw,
                    *args, pfad], check=True)
    os.remove(raw)
    print(f'BILD {os.path.relpath(pfad, ROOT)} {w}x{h} {os.path.getsize(pfad) / 1024:.0f} KB')


def webp(arr, pfad, q):
    ffmpeg(arr, pfad, ['-c:v', 'libwebp', '-quality', str(q), '-compression_level', '6'])


def jpg(arr, pfad, q=3):
    ffmpeg(arr[..., :3], pfad, ['-q:v', str(q)])


# ---------------------------------------------------------------- Teil: zweige

def zweige():
    rng = np.random.default_rng(7)
    ol, pi, zy, la = zweig_olive(rng), zweig_pinie(rng), zweig_zypresse(rng), zweig_laub(rng)
    inhalt = {
        'olive': (ol, False), 'olive_b': (bueschel(ol, rng, 34, 0.66, 1.0), True),
        'pinie': (pi, False), 'pinie_b': (bueschel(pi, rng, 26, 0.66, 1.0, 0.6), True),
        'zypresse': (zy, False), 'zypresse_b': (bueschel_zypresse(zy, rng), True),
        'laub_b': (bueschel(la, rng, 60, 0.66, 1.0), True), 'tanne': (zweig_tanne(rng), False),
        'palme': (wedel_palme(rng), False), 'palme_alt': (wedel_palme(rng, True), False),
    }
    leeren()
    masse = {}
    for name, (teil, mitte) in inhalt.items():
        (V, q, col), masse[name] = einpassen(teil, name, mitte)
        netz(name, V, q, col)
        print(name, len(q), 'Vierecke, Feld', [round(m, 2) for m in masse[name]], 'm')
    szene(BLATT, 16)
    kamera((2, 1, 20), (2, 1, 0), 4)
    m_farbe = stoff('farbe', lambda nt: _leuchten(nt, _attr(nt)))
    m_norm = stoff('normale', lambda nt: _leuchten(nt, _normale(nt)))

    def weiss(nt):
        d = nt.nodes.new('ShaderNodeBsdfDiffuse')
        d.inputs['Color'].default_value = (1, 1, 1, 1)
        return d.outputs[0]
    m_licht = stoff('licht', weiss)
    farbe = aufnahme('z_farbe', m_farbe)
    nor = aufnahme('z_normale', m_norm)
    bpy.context.scene.cycles.samples = 48
    bpy.context.scene.cycles.diffuse_bounces = 0
    licht = aufnahme('z_licht', m_licht, True)
    np.savez_compressed(os.path.join(TMP, 'zweige.npz'), farbe=farbe.astype(np.float32), nor=nor.astype(np.float32), licht=licht.astype(np.float32))
    json.dump(masse, open(os.path.join(TMP, 'masse.json'), 'w'))
    zweige_fertig()


def zweige_fertig():
    """aus den drei Aufnahmen den Atlas mischen (ohne neu zu rechnen, zum Abstimmen der Farben)"""
    d = np.load(os.path.join(TMP, 'zweige.npz'))
    farbe, nor, licht = d['farbe'], d['nor'], d['licht']
    a = np.clip(farbe[..., 3], 0, 1)
    # Verschattung der Blätter untereinander: in der Tiefe dunkler, aber nie schwarz
    ao = np.clip(licht[..., :3].mean(-1), 0, 1)
    k = 0.32 + 0.78 * ao ** 0.8
    rgb = farbe[..., :3] * k[..., None]
    bild = np.concatenate([srgb(rgb), a[..., None]], -1)
    webp(bild, os.path.join(TMP, 'zweige.webp'), 84)
    n = nor[..., :3] * 2 - 1
    n = norm(np.where(a[..., None] > 0.02, n, [0, 0, 1]))
    webp(n * 0.5 + 0.5, os.path.join(TEX, 'zweige_nor.webp'), 78)
    for name, (x, y, w, h) in FELDER.items():
        aa = a[y:y + h, x:x + w]
        c = (rgb[y:y + h, x:x + w] * aa[..., None]).sum((0, 1)) / aa.sum()
        print(f'{name}: gefuellt {100 * (aa > 0.5).mean():.0f} %, mittlere Farbe (linear) {np.round(c, 3)}')
    # Ansicht auf grauem Grund
    g = np.full_like(rgb, 0.55)
    jpg(srgb(rgb * a[..., None] + linear(g) * (1 - a[..., None])), os.path.join(TMP, 'schau_zweige.jpg'))


# ---------------------------------------------------------------- Teil: rinde (kachelt in beide Richtungen, reines numpy)

RN = 512


def _rauschen(seed, fmin, fmax, fall, zug=1.0, n=RN):
    """kachelbares Rauschen (Mittel 0, Streuung 1): Wellen von fmin bis fmax je Kachel, zug > 1: längs gestreckt"""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(n) * n
    fx, fy = np.meshgrid(f, f)
    k = np.sqrt(fx ** 2 + (fy * zug) ** 2)
    amp = np.where((k >= fmin) & (k <= fmax), 1 / np.maximum(k, 1e-6) ** fall, 0)
    out = np.real(np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) * amp))
    return (out - out.mean()) / out.std()


def _zellen(seed, nx, ny, warp_x, warp_y, unruhe=0.42):
    """Voronoi auf dem Ring: Abstand zum Rand der Zelle (Pixel) und Nummer der Zelle"""
    r = np.random.default_rng(seed)
    gx, gy = np.meshgrid(np.arange(nx), np.arange(ny))
    px = ((gx + 0.5 + (gy % 2) * 0.5 + r.uniform(-unruhe, unruhe, gx.shape)) * RN / nx).ravel()
    py = ((gy + 0.5 + r.uniform(-unruhe, unruhe, gx.shape)) * RN / ny).ravel()
    yy, xx = np.mgrid[0:RN, 0:RN].astype(np.float32)
    xx, yy = xx + warp_x, yy + warp_y
    streck = (RN / nx) / (RN / ny)
    d1, d2, nr = np.full((RN, RN), 1e9), np.full((RN, RN), 1e9), np.zeros((RN, RN), int)
    for i in range(len(px)):
        dx = (xx - px[i] + RN / 2) % RN - RN / 2
        dy = ((yy - py[i] + RN / 2) % RN - RN / 2) * streck
        d = np.hypot(dx, dy)
        neu = d < d1
        d2 = np.where(neu, d1, np.minimum(d2, d))
        nr = np.where(neu, i, nr)
        d1 = np.where(neu, d, d1)
    return d2 - d1, nr


def _weich(a, s):
    f = np.fft.fftfreq(a.shape[0])
    fx, fy = np.meshgrid(f, f)
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (math.pi * s) ** 2 * (fx ** 2 + fy ** 2))))


def _stufe(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _mische(a, b, t):
    return np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]


def rinde_olive():
    """grau, längs gefurcht, mit Knoten und hellen Flechten"""
    w = _rauschen(1, 2, 12, 1.2)
    grob = _rauschen(2, 3, 40, 1.0, 0.34)
    furche = np.abs(np.roll(grob, (w * 9).astype(int).mean().astype(int), 0) + 0.35 * w)
    h = 1 - np.exp(-furche * 1.5)
    risse = np.abs(_rauschen(3, 10, 90, 0.7, 0.2))
    h = h * 0.75 + 0.25 * (1 - np.exp(-risse * 2.2)) + 0.05 * _rauschen(4, 30, 200, 0.3)
    c = _mische([0.10, 0.085, 0.07], [0.36, 0.33, 0.285], _stufe(h, 0.08, 0.85))
    fl = _stufe(_rauschen(5, 3, 60, 1.1), 0.7, 1.7) * _stufe(h, 0.35, 0.7)
    c = _mische(c, [0.47, 0.48, 0.41], fl * 0.7)
    c = c * (1 + 0.09 * _rauschen(6, 2, 8, 0.5))[..., None]
    return h, c, 5.5


def rinde_pinie():
    """rotbraune, längliche Schuppenplatten in Schichten, dazwischen tiefe dunkle Furchen"""
    wx, wy = _rauschen(11, 3, 40, 1.15) * 9, _rauschen(12, 3, 40, 1.15) * 13
    d, nr = _zellen(13, 6, 3, wx, wy)
    d2, nr2 = _zellen(14, 13, 8, wx * 1.4, wy * 1.2)
    r = np.random.default_rng(15)
    platte = _stufe(d, 1.5, 15)
    schicht = r.uniform(0, 1, nr2.max() + 1)[nr2]
    blatt = _stufe(d2, 0.3, 4.5)
    fein = _rauschen(16, 14, 160, 0.6, 0.5)
    h = platte * (0.55 + 0.3 * schicht * blatt + 0.08 * blatt) + 0.045 * fein * platte
    ton = r.uniform(0, 1, nr.max() + 1)[nr] * 0.5 + schicht * 0.5
    c = _mische([0.21, 0.105, 0.06], [0.42, 0.265, 0.17], ton * 0.8 + 0.1 * fein)
    # Oberseite der Platten verwittert grau, frische Bruchstellen orange
    c = _mische(c, [0.4, 0.35, 0.3], _stufe(schicht + 0.12 * fein, 0.62, 0.98) * 0.75)
    c = _mische(c, [0.46, 0.22, 0.09], _stufe(0.3 - schicht + 0.12 * fein, 0.0, 0.3) * 0.55)
    c = _mische([0.055, 0.035, 0.026], c, _stufe(platte * (0.55 + 0.45 * blatt), 0.12, 0.72))
    return h, c, 7.0


def rinde_zypresse():
    """graubraune, schmale Faserstreifen, längs"""
    s = _rauschen(21, 4, 70, 0.75, 0.09) + 0.3 * _rauschen(22, 3, 20, 1.2, 0.3)
    h = 1 - np.exp(-np.abs(s) * 1.4) + 0.06 * _rauschen(23, 40, 220, 0.2, 0.3)
    c = _mische([0.10, 0.07, 0.05], [0.33, 0.26, 0.2], _stufe(h, 0.1, 0.85))
    return h, c * (1 + 0.08 * _rauschen(24, 2, 9, 0.6))[..., None], 5.0


def rinde_palme():
    """Stamm der Palme: Rauten aus alten Blattansätzen, faserig"""
    yy, xx = np.mgrid[0:RN, 0:RN].astype(float)
    wx, wy = _rauschen(31, 3, 30, 1.2) * 4, _rauschen(32, 3, 30, 1.2) * 4
    u, v = (xx + wx) / RN * 6, (yy + wy) / RN * 8
    a, b = u + v, u - v
    fa, fb = np.abs(a - np.round(a)), np.abs(b - np.round(b))
    rand = np.minimum(0.5 - np.abs(fa - 0.0), 0.5 - np.abs(fb - 0.0))
    ein = np.minimum(np.abs((a % 1) - 0.5), np.abs((b % 1) - 0.5))
    # je Raute: unten hoch (abgeschnittener Ansatz), nach oben fallend
    lage = ((v * 2) % 1)
    h = _stufe(0.5 - np.maximum(np.abs((a % 1) - 0.5), np.abs((b % 1) - 0.5)), 0.02, 0.16) * (0.65 + 0.35 * lage)
    faser = _rauschen(33, 12, 160, 0.4, 0.25)
    h = np.clip(h + 0.05 * faser, 0, 1.2) + 0 * (rand + ein)
    c = _mische([0.09, 0.065, 0.045], [0.37, 0.29, 0.2], _stufe(h, 0.05, 0.85))
    return h, c * (1 + 0.1 * faser)[..., None], 6.0


def rinde():
    """vier Streifen nebeneinander: Olive, Pinie, Zypresse, Palme"""
    diff, nor, arm = [], [], []
    for h, c, stark in (rinde_olive(), rinde_pinie(), rinde_zypresse(), rinde_palme()):
        # Vertiefungen dunkler: Höhe gegen ihre Umgebung
        tief = np.clip(0.5 + 1.1 * (h - _weich(h, 9)) + 0.5 * (h - _weich(h, 2.5)), 0, 1)
        diff.append(np.clip(c * (0.62 + 0.72 * tief)[..., None], 0, 1))
        hh = _weich(h, 0.7)
        gx, gy = (np.roll(hh, -1, 1) - np.roll(hh, 1, 1)) * 0.5, (np.roll(hh, -1, 0) - np.roll(hh, 1, 0)) * 0.5
        # von oben gespeichert, grün nach oben (OpenGL)
        nor.append(norm(np.stack([-gx * stark * 2.2, gy * stark * 2.2, np.ones_like(h)], -1)) * 0.5 + 0.5)
        arm.append(np.stack([0.5 + 0.5 * tief, np.full_like(h, 0.92), np.zeros_like(h)], -1))
    diff, nor, arm = (np.concatenate(x, 1) for x in (srgb(np.stack(diff)), nor, arm))
    jpg(diff, os.path.join(TEX, 'diff_fein.jpg'), 4)
    jpg(nor, os.path.join(TEX, 'nor_fein.jpg'), 4)
    halb = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    jpg(srgb(halb(linear(diff))), os.path.join(TEX, 'diff.jpg'), 4)
    jpg(halb(nor), os.path.join(TEX, 'nor.jpg'), 4)
    jpg(halb(halb(halb(arm))), os.path.join(TEX, 'arm.jpg'), 6)
    # Vorschau: schräg beleuchtet
    n = nor * 2 - 1
    li = np.clip((n * norm(np.array([0.6, 0.5, 0.62]))).sum(-1), 0, 1)[..., None]
    jpg(srgb(linear(diff) * (0.35 + 1.1 * li)), os.path.join(TMP, 'schau_rinde.jpg'), 3)


TEILE = {'zweige': zweige, 'zweigfarben': zweige_fertig, 'rinde': rinde}

if __name__ == '__main__':
    for teil in sys.argv[sys.argv.index('--') + 1:]:
        TEILE[teil]()
