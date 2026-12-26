# Bäume des Spiels (seit 25.12.2026): Olivenbaum, Schirmpinie und Zypresse der Insel, dazu Palme, Laubbaum und Tanne
# der Landschaft. Alles entsteht hier per Rechnung, nach Vorbildern aus dem Mittelmeerraum.
#
#   blender --background --factory-startup --python blender/baeume.py -- <Teile>
#
# Teile (mehrere hintereinander möglich):
#   zweige   Zweige mit einzelnen Blättern und Nadeln modellieren und von vorn aufnehmen (Cycles, durchsichtiger
#            Hintergrund): Farbe mit eigener Verschattung, dazu das Relief. Je Art ein einzelner Zweig für die nahen
#            Bäume und ein ganzes Büschel für die einfachen Stufen. -> Blatt-Atlas und Zuschnitt der Karten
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


def zweig_olive(rng, blatt=1.0):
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
        w = math.radians(rng.uniform(58, 86) if f < 0.3 else rng.uniform(38, 60)) * seite
        d = np.array([U[0, 0] * math.cos(w) + U[0, 1] * math.sin(w), -U[0, 0] * math.sin(w) + U[0, 1] * math.cos(w), rng.normal(0, 0.3)])
        l = (0.225 * (1 - f) ** 0.7 + 0.07) * rng.uniform(0.8, 1.1)
        x = np.linspace(0, 1, 9)[:, None]
        achsen.append((P + norm(d) * l * x + np.array([0, 1, -0.15]) * l * 0.16 * x ** 2, 0.0022))
        seite = -seite
        s += rng.uniform(0.012, 0.022)
    for pts, dick in achsen:
        staengel(t, pts, dick, 0.0009, [0.2, 0.18, 0.12])
        lang = linie(pts, np.array([0.0]))[2]
        ks = np.arange(0.016, lang + 0.004, 0.0136 * blatt)
        P, U, _ = linie(pts, ks)
        A, Q = quer(U)
        psi = np.arange(len(ks)) * math.pi / 2 + rng.normal(0, 0.3, len(ks)) + rng.uniform(0, 3)
        for wende in (0, math.pi):
            rho = A * np.cos(psi + wende)[:, None] + Q * np.sin(psi + wende)[:, None]
            eps = np.radians(60 - 34 * ks / lang + rng.normal(0, 7, len(ks)))[:, None]
            D = norm(U * np.cos(eps) + rho * np.sin(eps))
            N = norm(U * np.sin(eps) - rho * np.cos(eps) + Z * rng.uniform(0.3, 1.5, (len(ks), 1)) + rng.normal(0, 0.28, (len(ks), 3)))
            ll = blatt * rng.uniform(0.046, 0.066, len(ks)) * (0.72 + 0.28 * np.minimum(1, (lang - ks) / 0.05 + 0.3))
            blaetter(t, P + rho * 0.0015, D, N, ll, ll * rng.uniform(0.2, 0.27, len(ks)),
                     lambda x: np.clip(4 * x * (1 - x), 0, 1) ** 0.72 * (1.08 - 0.22 * x) + 0.03, 0.22, rng.uniform(-0.06, 0.16, len(ks)),
                     farben(rng, len(ks), [0.122, 0.158, 0.068], 0.2, 0.06), farben(rng, len(ks), [0.26, 0.3, 0.195], 0.1))
    return t.fertig()


def zweig_pinie(rng):
    """Zweig der Schirmpinie, gut 50 cm: Triebe mit Bürsten aus Nadelpaaren (11 bis 14 cm)"""
    t = Teile()
    haupt = np.stack([0.012 * np.sin(np.linspace(0, 3.4, 12)), np.linspace(0, 0.4, 12), 0.01 * np.sin(np.linspace(0, 4, 12))], 1)
    triebe = [haupt]
    for i, (f, w) in enumerate([(0.06, 82), (0.1, -80), (0.3, 62), (0.38, -58), (0.58, 46), (0.66, -44), (0.2, 24), (0.3, -20)]):
        P, U, _ = linie(haupt, np.array([f * 0.4]))
        w = math.radians(w + rng.uniform(-6, 6))
        d = norm(np.array([math.sin(w), math.cos(w), 0.9 if i > 5 else rng.uniform(-0.3, 0.45)]))
        l = 0.2 * (1 - f) + 0.075
        x = np.linspace(0, 1, 8)[:, None]
        triebe.append(P + d * l * x + np.array([0, 1, 0]) * l * 0.22 * x ** 2)
    for pts in triebe:
        lang = linie(pts, np.array([0.0]))[2]
        staengel(t, pts, 0.0062, 0.0036, [0.2, 0.115, 0.06])
        n = int(200 * (lang / 0.25) ** 0.5)
        # Nadeln in Bündeln mit Lücken dazwischen: Einzeln verschwimmen sie schon auf wenige Meter zu einem glatten Lappen
        b = rng.integers(0, max(5, n // 9), n)
        u = np.clip((rng.uniform(0.2, 1, b.max() + 1) ** 0.72)[b] + rng.normal(0, 0.02, n), 0.1, 1)
        P, U, _ = linie(pts, u * lang)
        A, Q = quer(U)
        psi = rng.uniform(0, 2 * math.pi, b.max() + 1)[b] + rng.normal(0, 0.09, n)
        eps = np.radians(78 - 52 * u ** 1.4 + rng.normal(0, 9, b.max() + 1)[b] + rng.normal(0, 3, n))
        hell_ = rng.uniform(0.72, 1.3, b.max() + 1)[b][:, None]
        for k in (-1, 1):
            rho = A * np.cos(psi + k * 0.09)[:, None] + Q * np.sin(psi + k * 0.09)[:, None]
            e = (eps + k * 0.03)[:, None]
            D = norm(U * np.cos(e) + rho * np.sin(e))
            alt = (u < 0.42)[:, None]
            c = farben(rng, n, [0.108, 0.162, 0.045], 0.2, 0.05)
            c = np.where(alt, c * [0.5, 0.5, 0.55], c) * hell_
            c = np.where((rng.random((n, 1)) < 0.03) & alt, np.array([[0.27, 0.15, 0.06]]), c)
            rohre(t, P, D, rng.uniform(0.098, 0.135, n), np.full(n, 0.0023), lambda x: 1.05 - 0.8 * x ** 2.2, c * 0.86, c * [1.24, 1.2, 1.1],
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
             rng.uniform(0.0, 0.25, n), farben(rng, n, [0.1, 0.165, 0.042], 0.2), farben(rng, n, [0.17, 0.225, 0.1], 0.1), nt=8)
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
    """viele Zweige, die von einer Mitte nach vorn und zu den Seiten zeigen: ein Stück Krone von außen gesehen. Den Rand
    bilden ganze Zweigspitzen, in Lappen verschieden weit draußen: Einem geraden Rand sähe man das Viereck der Karte an"""
    t = Teile()
    la = rng.uniform(0, 6.28, 2)
    for i in range(n):
        z = 1 - (i + 0.5) / n * 1.12
        phi = i * GOLD + rng.normal(0, 0.2)
        rho = math.sqrt(max(0, 1 - z * z))
        c, s = math.cos(phi), math.sin(phi)
        grenze = R * (0.95 + 0.13 * math.sin(3 * phi + la[0]) + 0.09 * math.sin(7 * phi + la[1]))
        d = np.array([c * rho, s * rho, z])
        ort = np.array([c * rho * R, s * rho * R * hoch, z * R * tief])
        D = norm(d * [1, 1, 0.75] + rng.normal(0, 0.16, 3) + np.array([0, 0.3, 0]))
        M = dreibein(D, Z + rng.normal(0, 0.45, 3) + np.array([0, 0.3, 0]))
        s1 = laenge * rng.uniform(0.72, 1.08)
        for _ in range(12):
            v = zweig[0] @ M.T * s1 + ort - D * 0.5 * s1
            if np.percentile(np.hypot(v[:, 0], v[:, 1]), 99.5) < grenze:
                break
            ort, s1 = ort * [0.92, 0.92, 1], s1 * 0.97
        t.dazu(zweig, M, ort - D * 0.5 * s1, s1)
    return t.fertig()


# Büschel der einfachen Stufen für Pinie, Olive und Zypresse. Eine solche Karte ist im Spiel meist nur 30 bis 100
# Bildpunkte groß: Einzelne Nadeln und Blättchen fließen dort zu einer glatten Fläche zusammen, und die Krone sieht aus
# wie aus Kohlblättern. Deshalb sind sie hier zu kräftigen Bündeln zusammengefasst, die in getrennten Schöpfen stehen:
# Der Umriss bleibt fransig, zwischen den Schöpfen ist es dunkel, oder man sieht den Himmel.

def schopf_pinie(rng):
    """Nadelschopf am Ende eines Triebs, gut 40 cm breit; Ursprung: Ende des Triebs"""
    t = Teile()
    for n, lang, dick, hell in ((62, (0.15, 0.205), 0.0095, 1.0), (56, (0.19, 0.24), 0.0048, 1.15)):
        u = (np.arange(n) + rng.random(n)) / n
        w = np.arange(n) * GOLD + rng.normal(0, 0.3, n)
        # hinten am Trieb stehen die Nadeln fast quer, vorn zeigen sie in seine Richtung
        eps = np.radians(102 - 90 * u ** 0.85 + rng.normal(0, 8, n))
        D = norm(np.stack([np.sin(eps) * np.cos(w), np.cos(eps), np.sin(eps) * np.sin(w)], 1))
        c = farben(rng, n, [0.112, 0.166, 0.046], 0.2, 0.1) * hell
        rohre(t, np.stack([0 * u, -0.14 * (1 - u), 0 * u], 1), D, rng.uniform(*lang, n), np.full(n, dick), lambda x: 1 - 0.93 * x ** 1.8,
              c * 0.3, c * [1.5, 1.42, 1.15], seiten=3, nt=3, G=np.tile([0.0, 1.0, 0.0], (n, 1)), bieg=rng.uniform(0.05, 0.3, n))
    return t.fertig()


def ast_olive(rng):
    """ganzer Olivenzweig mit etwas größeren Blättern; Ursprung: Spitze"""
    v, *rest = zweig_olive(rng, 1.3)
    return (v - [0, 0.5, 0], *rest)


def flamme_zypresse(rng):
    """aufrechtes Zweigbündel der Zypresse, gut 70 cm, unten buschig, oben spitz; Ursprung: Spitze"""
    t = Teile()
    n = 210
    u = (np.arange(n) + rng.random(n)) / n
    w = np.arange(n) * GOLD + rng.normal(0, 0.3, n)
    r = 0.035 * np.sin(math.pi * np.clip(0.2 + 0.8 * u, 0, 1)) ** 0.7
    eps = np.radians(36 - 20 * u + rng.normal(0, 7, n))
    D = norm(np.stack([np.sin(eps) * np.cos(w), np.cos(eps), np.sin(eps) * np.sin(w)], 1))
    c = farben(rng, n, [0.062, 0.105, 0.04], 0.22, 0.06)
    rohre(t, np.stack([r * np.cos(w), -0.72 + 0.62 * u, r * np.sin(w)], 1), D, rng.uniform(0.11, 0.17, n) * (1 - 0.35 * u), np.full(n, 0.0088),
          lambda x: (1 - 0.92 * x ** 1.7) * (0.9 + 0.15 * np.abs(np.sin(x * 8))), c * 0.32, c * [1.6, 1.45, 1.2], seiten=3, nt=4)
    return t.fertig()


# Schöpfe eines Büschels: Ende des Triebs (x, y in m, das Büschel ist gut 1 m groß), vorn 1, Mitte 0, hinten -1, Größe
PINIE_B = [(-0.34, 0.21, 0, 0.95), (0.01, 0.17, -1, 0.95), (0.34, 0.18, 0, 0.95), (-0.17, 0.35, 1, 1.0), (0.18, 0.33, 1, 1.0), (-0.41, 0.47, 0, 1.0),
           (0.02, 0.51, -1, 1.0), (0.41, 0.45, 0, 1.0), (-0.21, 0.61, 1, 1.05), (0.21, 0.59, 1, 1.0), (-0.40, 0.76, -1, 1.0), (0.00, 0.76, 1, 1.05),
           (0.38, 0.73, 0, 1.0), (-0.21, 0.92, 0, 1.0), (0.18, 0.93, 0, 1.0)]
OLIVE_B = [(-0.50, 0.27, 0, 1.0), (0.50, 0.31, 0, 1.0), (-0.20, 0.44, -1, 1.0), (0.22, 0.47, -1, 1.0), (-0.49, 0.62, 1, 1.0), (0.48, 0.66, 1, 1.0),
           (0.01, 0.66, 1, 1.0), (-0.27, 0.92, 0, 1.0), (0.26, 0.95, 0, 1.0), (0.00, 1.05, -1, 1.0)]
ZYPRESSE_B = [(-0.30, 0.42, -1, 1.05), (0.14, 0.66, -1, 1.1), (0.36, 0.34, -1, 1.0), (-0.08, 0.50, -1, 1.1), (-0.17, 0.62, 0, 1.0), (0.04, 0.79, 0, 1.0),
              (0.26, 0.50, 0, 1.0), (-0.38, 0.14, 0, 0.95), (0.40, 0.02, 0, 0.95), (-0.22, 0.14, 1, 0.95), (0.00, 0.28, 1, 1.0), (0.20, 0.10, 1, 0.95),
              (-0.10, -0.02, -1, 1.0), (0.24, -0.06, -1, 0.95),
              (-0.34, -0.20, 1, 0.8), (-0.06, -0.20, 1, 0.82), (0.32, -0.28, 1, 0.72), (0.12, -0.36, 1, 0.6), (-0.22, -0.42, 1, 0.52), (0.00, -0.50, 0, 0.4)]


def gruppe(rng, orte, teil, achse, mitte=0.0, stiel=0.0, holz=(0.15, 0.09, 0.05)):
    """Schöpfe zu einem Büschel zusammensetzen, die hinteren dunkler; stiel: so weit hinter der Spitze sitzt der Schopf am Holz"""
    t = Teile()
    for x, y, vorn, gr in orte:
        p = np.array([x, y, 0.11 * vorn]) + rng.normal(0, 0.016, 3)
        a = norm(np.array(achse(x, y, vorn), float) + [0, 0, rng.normal(0, 0.14)])
        v, n, q, o, u = teil(rng)
        h = rng.uniform(0.88, 1.12) * (0.5, 0.82, 1.08)[vorn + 1]
        t.dazu((v, n, q, o * h, u * h), dreibein(a, Z + rng.normal(0, 0.35, 3)), p, gr)
        if stiel:
            staengel(t, bogen_linie(np.array([0, -0.02, -0.03]), np.array([x * 0.25, y * 0.5, 0]), p - a * stiel * gr, 9), 0.0075, 0.0045, holz)
    v, *rest = t.fertig()
    return (v - [0, mitte, 0], *rest)


def bueschel_pinie(rng):
    return gruppe(rng, PINIE_B, schopf_pinie, lambda x, y, v: (x * 1.25, 0.45 + 0.5 * y, 0.22 + 0.2 * v), 0.53, 0.1)


def bueschel_olive(rng):
    return gruppe(rng, OLIVE_B, ast_olive, lambda x, y, v: (x * 1.15, 0.12 + 0.75 * y, 0.1 + 0.2 * v), 0.52, 0.5, (0.17, 0.15, 0.1))


def bueschel_zypresse(rng):
    return gruppe(rng, ZYPRESSE_B, flamme_zypresse, lambda x, y, v: (x * 0.3, 1, 0.12 * v))


def einpassen(teil, feld, mitte):
    """Netz in sein Feld rücken. Liefert (Netz in Atlas-Einheiten, Breite und Höhe des Felds in Metern)"""
    v, n, q, o, u = teil
    x0, y0, w, h = FELDER[feld]
    if mitte:
        # einzelne Spitzen dürfen herausragen, sie fallen weg
        k = min((w / 2 - RAND) / np.percentile(np.abs(v[:, 0]), 99.97), (h / 2 - RAND) / np.percentile(np.abs(v[:, 1]), 99.97))
        px, py = x0 + w / 2 + v[:, 0] * k, y0 + h / 2 - v[:, 1] * k
    else:
        lo, hi = 0.0, v[:, 1].max()
        k = min((w / 2 - RAND) / np.percentile(np.abs(v[:, 0]), 99.7), (h - 2 * RAND) / (hi - lo))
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
        'olive': (ol, False), 'olive_b': (bueschel_olive(rng), True),
        'pinie': (pi, False), 'pinie_b': (bueschel_pinie(rng), True),
        'zypresse': (zy, False), 'zypresse_b': (bueschel_zypresse(rng), True),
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
    # Himmel und etwas Sonne von oben: Jedes Büschel wird oben hell, unten und in den Lücken dunkel
    sonne = bpy.data.lights.new('sonne', 'SUN')
    sonne.energy, sonne.angle = 2.4, 1.1
    so = bpy.data.objects.new('sonne', sonne)
    so.rotation_euler = (math.radians(-50), 0, 0)
    bpy.context.scene.collection.objects.link(so)
    m_farbe = stoff('farbe', lambda nt: _leuchten(nt, _attr(nt)))
    m_norm = stoff('normale', lambda nt: _leuchten(nt, _normale(nt)))

    def weiss(nt):
        d = nt.nodes.new('ShaderNodeBsdfDiffuse')
        d.inputs['Color'].default_value = (1, 1, 1, 1)
        return d.outputs[0]
    m_licht = stoff('licht', weiss)
    farbe = aufnahme('z_farbe', m_farbe)
    nor = aufnahme('z_normale', m_norm)
    bpy.context.scene.cycles.samples = 20
    bpy.context.scene.cycles.diffuse_bounces = 0
    licht = aufnahme('z_licht', m_licht, True)
    np.savez_compressed(os.path.join(TMP, 'zweige.npz'), farbe=farbe.astype(np.float32), nor=nor.astype(np.float32), licht=licht.astype(np.float32))
    json.dump(masse, open(os.path.join(TMP, 'masse.json'), 'w'))
    zweige_fertig()


def zuschnitt(a):
    """Karten eng um das Laub schneiden, als Trapez (ein Abschnitt) und als Sechseck (zwei): Durchsichtige Fläche kostet
    schwache Chips fast so viel wie Laub. Liefert {Abschnitte: [[Höhe, links, rechts], ...]}, alles 0 bis 1, von unten"""
    m = 64
    z = (a[::-1] > 0.2).reshape(m, a.shape[0] // m, a.shape[1]).any(1)
    w, da = a.shape[1], z.any(1)
    t = np.r_[np.arange(m) / m, (np.arange(m) + 1) / m]
    rand = 0.012
    seiten = [np.where(da, 0.5 - z.argmax(1) / w, 0), np.where(da, 0.5 - z[:, ::-1].argmax(1) / w, 0)]
    seiten = [np.tile(np.clip(b + rand, 0.03, 0.5), 2) for b in seiten]

    def enge(b, tm):
        """Fläche und Abstände von der Mitte an den Knoten (unten, bei tm, oben), kleinste Fläche"""
        beste = (9, None)
        for g in np.linspace(0.03, 0.5, 48):
            if tm is None:
                if g < b[t < 1e-6].max():
                    continue
                k = t > 1e-6
                o = max(0.03, ((b[k] - g * (1 - t[k])) / t[k]).max())
                if o <= 0.5 + 1e-9 and (g + o) / 2 < beste[0]:
                    beste = ((g + o) / 2, [g, o])
                continue
            u, o = t < tm - 1e-6, t > tm + 1e-6
            if g < b[~u & ~o].max():
                continue
            f = t[u] / tm
            unten = max(0.03, ((b[u] - g * f) / (1 - f)).max())
            f = (t[o] - tm) / (1 - tm)
            oben = max(0.03, ((b[o] - g * (1 - f)) / f).max())
            fl = (tm * (unten + g) + (1 - tm) * (g + oben)) / 2
            if max(unten, oben) <= 0.5 + 1e-9 and fl < beste[0]:
                beste = (fl, [unten, g, oben])
        return beste
    out = {}
    for teile, mitten in ((1, [None]), (2, [k / m for k in range(12, 53, 4)])):
        moeglich = [(sum(e[0] for e in es), tm, es) for tm in mitten for es in [[enge(b, tm) for b in seiten]] if all(e[1] for e in es)]
        if not moeglich:
            continue
        _, tm, (l, r) = min(moeglich, key=lambda e: e[0])
        out[teile] = [[round(float(x), 3) for x in (h, 0.5 - a1, 0.5 + b1)] for h, a1, b1 in zip([0, 1] if tm is None else [0, tm, 1], l[1], r[1])]
    return out


def zweige_fertig():
    """aus den drei Aufnahmen den Atlas mischen (ohne neu zu rechnen, zum Abstimmen der Farben)"""
    d = np.load(os.path.join(TMP, 'zweige.npz'))
    farbe, nor, licht = d['farbe'], d['nor'], d['licht']
    a = np.clip(farbe[..., 3], 0, 1)
    # Verschattung der Blätter untereinander: in der Tiefe dunkler, aber nie schwarz
    ao = np.clip(licht[..., :3].mean(-1) / 1.5, 0, 1.15)
    k = 0.15 + 1.08 * ao
    rgb = farbe[..., :3] * k[..., None]
    # Büschel der einfachen Stufen: starkes Hell-Dunkel zwischen Spitzen und Lücken, im Mittel aber fast so hell wie der
    # einzelne Zweig, sonst wechselt die Krone mit der Stufe die Farbe
    for art in ('olive', 'pinie', 'zypresse'):
        (x, y, w, h), (x1, y1, w1, h1) = FELDER[art], FELDER[art + '_b']
        im, imb = (slice(y, y + h), slice(x, x + w)), (slice(y1, y1 + h1), slice(x1, x1 + w1))
        hell = lambda c, i: (c * a[i][..., None]).sum() / a[i].sum()
        neu = farbe[imb][..., :3] * (0.03 + 1.3 * ao[imb] ** 1.4)[..., None]
        rgb[imb] = neu * 0.95 * hell(rgb[im], im) / hell(neu, imb)
    bild = np.concatenate([srgb(rgb), a[..., None]], -1)
    webp(bild, os.path.join(TMP, 'zweige.webp'), 84)
    n = nor[..., :3] * 2 - 1
    n = norm(np.where(a[..., None] > 0.02, n, [0, 0, 1]))
    # halbe Größe reicht: den Hauptteil der Beleuchtung macht die Kronenhülle
    webp(norm(n[::2, ::2] + n[1::2, ::2] + n[::2, 1::2] + n[1::2, 1::2]) * 0.5 + 0.5, os.path.join(TEX, 'zweige_nor.webp'), 76)
    # für die Fernbilder: Farbe und Deckung getrennt (Blender verrechnet sie sonst)
    ffmpeg(srgb(np.where(a[..., None] > 0.05, rgb, [0.08, 0.1, 0.04])), os.path.join(TMP, 'zweige_rgb.png'), [])
    ffmpeg(np.repeat(a[..., None], 3, 2), os.path.join(TMP, 'zweige_a.png'), [])
    for name, (x, y, w, h) in FELDER.items():
        aa = a[y:y + h, x:x + w]
        c = (rgb[y:y + h, x:x + w] * aa[..., None]).sum((0, 1)) / aa.sum()
        print(f'{name}: gefuellt {100 * (aa > 0.5).mean():.0f} %, mittlere Farbe (linear) {np.round(c, 3)}')
    schnitt = []
    for name, (x, y, w, h) in FELDER.items():
        schnitt.append(zuschnitt(a[y:y + h, x:x + w]))
        print(f'{name}: Zuschnitt', {t: round(sum((o[0] - u[0]) * (u[2] - u[1] + o[2] - o[1]) / 2 for u, o in zip(z, z[1:])), 2) for t, z in schnitt[-1].items()})
    json.dump(schnitt, open(os.path.join(TMP, 'schnitt.json'), 'w'))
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
    furche = np.abs(_rauschen(2, 3, 60, 1.0, 3.2) + 0.35 * w)
    h = 1 - np.exp(-furche * 1.5)
    risse = np.abs(_rauschen(3, 10, 130, 0.7, 5))
    h = h * 0.75 + 0.25 * (1 - np.exp(-risse * 2.2)) + 0.05 * _rauschen(4, 30, 200, 0.3)
    c = _mische([0.075, 0.057, 0.042], [0.25, 0.202, 0.152], _stufe(h, 0.08, 0.85))
    fl = _stufe(_rauschen(5, 3, 60, 1.1), 0.7, 1.7) * _stufe(h, 0.35, 0.7)
    c = _mische(c, [0.3, 0.29, 0.22], fl * 0.55)
    c = c * (1 + 0.09 * _rauschen(6, 2, 8, 0.5))[..., None]
    return h, c, 5.5


def rinde_pinie():
    """längliche Schuppenplatten in Schichten, graubraun verwittert, an frischen Stellen rötlich, dazwischen schmale Furchen"""
    wx, wy = _rauschen(11, 3, 40, 1.45) * 7, _rauschen(12, 3, 40, 1.45) * 11
    d, nr = _zellen(13, 9, 4, wx, wy)
    d2, nr2 = _zellen(14, 18, 10, wx * 1.4, wy * 1.2)
    r = np.random.default_rng(15)
    platte = _stufe(d, 0.5, 12)
    schicht = r.uniform(0, 1, nr2.max() + 1)[nr2]
    blatt = _stufe(d2, 0.2, 4)
    fein = _rauschen(16, 14, 160, 0.6, 2)
    breit = _rauschen(17, 1, 5, 0.6)
    h = platte * (0.55 + 0.3 * schicht * blatt + 0.08 * blatt) + 0.045 * fein * platte
    ton = r.uniform(0, 1, nr.max() + 1)[nr] * 0.45 + schicht * 0.4 + 0.12 * breit
    c = _mische([0.165, 0.112, 0.083], [0.33, 0.252, 0.198], np.clip(ton * 0.85 + 0.1 * fein, 0, 1.2))
    # Oberseite der Platten verwittert grau, frische Bruchstellen rötlich
    c = _mische(c, [0.33, 0.285, 0.245], _stufe(schicht + 0.12 * fein, 0.55, 0.95) * 0.6)
    c = _mische(c, [0.33, 0.185, 0.112], _stufe(0.3 - schicht + 0.12 * fein, 0.0, 0.3) * 0.5)
    # Furchen dunkelbraun, nicht schwarz: Sonst sieht der Stamm aus der Nähe gemalt aus
    c = _mische([0.13, 0.09, 0.068], c * 1.28, _stufe(platte * (0.55 + 0.45 * blatt), 0.06, 0.6))
    return h, c, 6.0


def rinde_zypresse():
    """graubraune, schmale Faserstreifen, längs"""
    s = _rauschen(21, 4, 90, 0.75, 9) + 0.3 * _rauschen(22, 3, 20, 1.2, 3)
    h = 1 - np.exp(-np.abs(s) * 1.4) + 0.06 * _rauschen(23, 40, 220, 0.2, 3)
    c = _mische([0.10, 0.07, 0.05], [0.33, 0.26, 0.2], _stufe(h, 0.1, 0.85))
    return h, c * (1 + 0.08 * _rauschen(24, 2, 9, 0.6))[..., None], 5.0


def rinde_palme():
    """Stamm der Palme: Rauten aus alten Blattansätzen, faserig"""
    yy, xx = np.mgrid[0:RN, 0:RN].astype(float)
    wx, wy = _rauschen(31, 3, 30, 1.2) * 4, _rauschen(32, 3, 30, 1.2) * 4
    u, v = (xx + wx) / RN * 6, (yy + wy) / RN * 8
    a, b = u + v, u - v
    # je Raute: unten hoch (abgeschnittener Ansatz), nach oben fallend
    lage = ((v * 2) % 1)
    h = _stufe(0.5 - np.maximum(np.abs((a % 1) - 0.5), np.abs((b % 1) - 0.5)), 0.02, 0.16) * (0.65 + 0.35 * lage)
    faser = _rauschen(33, 12, 160, 0.4, 4)
    h = np.clip(h + 0.05 * faser, 0, 1.2)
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
    jpg(diff, os.path.join(TEX, 'diff_fein.jpg'), 5)
    jpg(nor, os.path.join(TEX, 'nor_fein.jpg'), 9)
    halb = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    jpg(srgb(halb(linear(diff))), os.path.join(TEX, 'diff.jpg'), 4)
    jpg(halb(nor), os.path.join(TEX, 'nor.jpg'), 9)
    jpg(halb(halb(halb(arm))), os.path.join(TEX, 'arm.jpg'), 6)
    # Vorschau: schräg beleuchtet
    n = nor * 2 - 1
    li = np.clip((n * norm(np.array([0.6, 0.5, 0.62]))).sum(-1), 0, 1)[..., None]
    jpg(srgb(linear(diff) * (0.35 + 1.1 * li)), os.path.join(TMP, 'schau_rinde.jpg'), 3)


# ---------------------------------------------------------------- Teil: baeume

OBEN = np.array([0.0, 1.0, 0.0])
NAMEN = list(FELDER)
# Streifen im Rindenbild und wie viele Meter eine Kachel misst
RINDE = {'olive': (0, 1.15), 'pinie': (1, 1.55), 'zypresse': (2, 0.9), 'palme': (3, 1.3), 'laub': (0, 1.3), 'tanne': (1, 1.6)}


def kugel(n, unten=-1.0):
    """n gleichmäßig verteilte Richtungen (Höhe von 1 bis unten)"""
    y = 1 - (np.arange(n) + 0.5) / n * (1 - unten)
    a = np.arange(n) * GOLD
    r = np.sqrt(np.maximum(0, 1 - y * y))
    return np.stack([np.cos(a) * r, y, np.sin(a) * r], 1)


def bogen_linie(a, b, c, n):
    """Bogen von a über den Zug von b nach c"""
    t = np.linspace(0, 1, n)[:, None]
    return a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t


class Astwerk:
    """Knoten mit Elternknoten; wächst auf Zielpunkte zu (space colonization)"""

    def __init__(self, stamm):
        self.P = [np.array(p, float) for p in stamm]
        self.E = list(range(-1, len(stamm) - 1))
        self.stamm = len(stamm)

    def ast(self, von, pts):
        for p in pts:
            self.P.append(np.array(p, float))
            self.E.append(von)
            von = len(self.P) - 1
        return von

    def wachsen(self, ziele, schritt, reich, nah, rng, zug=(0, 0, 0), streu=0.1, ab=0, runden=260):
        """Jeder Zielpunkt zieht am nächsten Knoten, erreichte fallen weg; ab: erst ab diesem Knoten treibt etwas aus"""
        Zi, zug = ziele.copy(), np.array(zug, float)
        for _ in range(runden):
            if not len(Zi):
                break
            K = np.array(self.P)
            d = np.linalg.norm(Zi[:, None] - K[None, ab:], axis=2)
            i, m = d.argmin(1) + ab, d.min(1)
            da = m > nah
            Zi, i, m = Zi[da], i[da], m[da]
            if not len(Zi):
                break
            w = m < max(reich, m.min() + 1e-6)
            neu = 0
            for k in np.unique(i[w]):
                r = norm(norm(norm(Zi[w][i[w] == k] - K[k]).sum(0)) + zug + rng.normal(0, streu, 3))
                q = K[k] + r * schritt
                if np.linalg.norm(K - q, axis=1).min() < schritt * 0.45:
                    continue
                self.P.append(q)
                self.E.append(int(k))
                neu += 1
            if not neu:
                Zi = np.delete(Zi, m.argmin(), 0)

    def fertig(self, spitze, wurzel, n=2.3, glatt=2):
        """Dicken nach dem Röhrenmodell (Querschnitt der Äste zusammen wie der des Stamms), Knicke glätten"""
        P, E = np.array(self.P), np.array(self.E)
        q = np.zeros(len(P))
        for i in range(len(P) - 1, -1, -1):
            q[i] = q[i] or spitze ** n
            if E[i] >= 0:
                q[E[i]] += q[i]
        r = q ** (1 / n)
        self.r = spitze * (r / spitze) ** (math.log(wurzel / spitze) / math.log(r[0] / spitze))
        self.kinder = [[] for _ in P]
        for i, e in enumerate(E):
            if e >= 0:
                self.kinder[e].append(i)
        haupt = np.array([max(k, key=lambda j: self.r[j]) if k else -1 for k in self.kinder])
        m = (E >= 0) & (haupt >= 0)
        m[:self.stamm] = False
        for _ in range(glatt):
            P[m] = 0.5 * P[m] + 0.25 * P[E[m]] + 0.25 * P[haupt[m]]
        self.P, self.E = P, E
        return self

    def straenge(self):
        """Linienzüge von der Gabel bis zur Spitze (der dickste Ast läuft durch)"""
        out, stapel = [], [(j, i) for i in range(self.stamm) for j in self.kinder[i] if j >= self.stamm]
        while stapel:
            i, von = stapel.pop()
            s = [von]
            while True:
                s.append(i)
                k = sorted(self.kinder[i], key=lambda j: -self.r[j])
                if not k:
                    break
                stapel.extend((j, i) for j in k[1:])
                i = k[0]
            out.append(np.array(s))
        return out


class Rohre:
    """Stamm und Äste als Netz mit Rindenkoordinaten"""

    def __init__(self, art):
        self.streifen, self.kachel = RINDE[art]
        self.p, self.n, self.t, self.q, self.k = [], [], [], [], 0

    def rohr(self, pts, rad, seiten, quer=None, voll=False, versatz=0.0):
        pts, rad = np.asarray(pts, float), np.asarray(rad, float)
        T = norm(np.gradient(pts, axis=0))
        A = np.zeros_like(pts)
        a = np.array([1.0, 0, 0]) if abs(T[0, 0]) < 0.8 else np.array([0, 0, 1.0])
        for i in range(len(pts)):
            a = a - T[i] * np.dot(a, T[i])
            a /= np.linalg.norm(a)
            A[i] = a
        B = np.cross(T, A)
        w = np.linspace(0, 2 * math.pi, seiten + 1)
        R = np.repeat(rad[:, None], seiten + 1, 1)
        if quer is not None:
            R = R * quer(w[None], pts[:, 1:2])
        V = pts[:, None] + (A[:, None] * np.cos(w)[None, :, None] + B[:, None] * np.sin(w)[None, :, None]) * R[..., None]
        ring = V[:, :-1]
        N = norm(np.cross(np.roll(ring, -1, 1) - np.roll(ring, 1, 1), np.gradient(ring, axis=0)))
        N = np.concatenate([N, N[:, :1]], 1)
        lang = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
        if voll:
            # einmal ganz herum: die Kachel schließt sich an der Naht
            u = 0.006 + 0.988 * w / (2 * math.pi)
        else:
            # hin und zurück, dann gibt es keine Naht
            u = 0.03 + versatz * 0.4 + min(0.5, max(0.1, math.pi * rad.max() / self.kachel)) * (1 - np.abs(1 - w / math.pi))
        uv = np.stack([np.broadcast_to((self.streifen + u) / 4, R.shape), np.broadcast_to((lang / self.kachel + versatz)[:, None], R.shape)], -1)
        s = seiten + 1
        i, k = np.meshgrid(np.arange(len(pts) - 1), np.arange(seiten), indexing='ij')
        a = (i * s + k).ravel() + self.k
        self.p.append(V.reshape(-1, 3))
        self.n.append(N.reshape(-1, 3))
        self.t.append(uv.reshape(-1, 2))
        self.q.append(np.stack([a, a + 1, a + s + 1, a + s], 1))
        self.k += V.shape[0] * V.shape[1]

    def fertig(self):
        return {'p': np.concatenate(self.p), 'n': np.concatenate(self.n), 't': np.concatenate(self.t), 'q': np.concatenate(self.q)}


def aeste_bauen(R, A, stufe, rng, ab=(0.0075, 0.017, 0.042), schritt=(1, 2, 4), quer=None):
    """Äste einer Feinheitsstufe: dünne fallen weg, weniger Seiten, weniger Ringe"""
    seiten = [[(0.1, 10), (0.05, 7), (0.022, 5), (0.012, 4), (0, 3)], [(0.1, 7), (0.05, 5), (0.022, 4), (0, 3)], [(0.1, 5), (0.05, 4), (0, 3)]][stufe]
    for s in A.straenge():
        r = A.r[s].copy()
        r[0] = min(r[0], r[1] * 1.2)
        if r.max() < ab[stufe]:
            continue
        ende = max(2, int((r > ab[stufe] * 0.55).sum()))
        s, r = s[:ende + 1], r[:ende + 1]
        w = np.unique(np.r_[np.arange(0, len(s), schritt[stufe]), len(s) - 1])
        r = r[w]
        r[-1] *= 0.35
        R.rohr(A.P[s[w]], r, next(n for g, n in seiten if r.max() >= g), quer if r.max() > 0.05 and stufe < 2 else None, versatz=rng.random())


class Karten:
    """Zweigkarten: Ansatz B, Richtung D (zur Spitze), Vorderseite F, Länge L, Biegung, Feld im Atlas, Normale der Kronenhülle"""

    def __init__(self):
        self.d = {k: [] for k in 'B D F L k feld um N ph'.split()}

    def add(self, B, D, F, L, feld, N, k=0.0, um=None, rng=None):
        m = len(B)
        D = norm(D)
        F = norm(F - D * (F * D).sum(1, keepdims=True))
        d = self.d
        d['B'].append(B)
        d['D'].append(D)
        d['F'].append(F)
        d['N'].append(norm(N))
        d['L'].append(np.broadcast_to(L, (m,)))
        d['k'].append(np.broadcast_to(k, (m,)))
        d['feld'].append(np.full(m, NAMEN.index(feld)))
        d['um'].append(rng.integers(0, 2, m) if um is None else np.full(m, um))
        d['ph'].append(rng.random(m))

    def fertig(self):
        return {k: np.concatenate(v) for k, v in self.d.items()}


MASSE = json.load(open(os.path.join(TMP, 'masse.json'))) if os.path.exists(os.path.join(TMP, 'masse.json')) else {}


def breite(K):
    return K['L'] * np.array([FELDER[n][2] / FELDER[n][3] for n in NAMEN])[K['feld']]


class Krone:
    """Ballen (Mitten C, Halbachsen R) einer Krone um m mit Halbachsen r: liefert die weiche Normale der Hülle"""

    def __init__(self, C, R, m, r):
        self.C, self.R, self.m, self.r = np.array(C, float), np.array(R, float), np.array(m, float), np.array(r, float)

    def ballen(self, p):
        d = np.linalg.norm((p[:, None] - self.C[None]) / self.R[None], axis=2)
        return d.argmin(1), d.min(1)

    def aussen(self, p, b):
        return norm((p - self.C[b]) / self.R[b] ** 2 + 1e-6)

    def normale(self, p, b, eigen=0.6, auf=0.12):
        return norm(self.aussen(p, b) * eigen + norm((p - self.m) / self.r ** 2) * (1 - eigen) + OBEN * auf)

    def ziele(self, n, rng, innen=0.3, aussen=0.82, unten=-1.0):
        """Zielpunkte für das Astwerk in den Ballen"""
        out = []
        for c, r in zip(self.C, self.R):
            v = norm(rng.normal(size=(n, 3)))
            v[:, 1] = np.maximum(v[:, 1], unten)
            out.append(c + v * r * rng.uniform(innen ** 3, aussen ** 3, (n, 1)) ** (1 / 3))
        return np.concatenate(out)


def zweige_verteilen(K, A, kr, feld, n, lang, rng, dick=0.02, aus=0.55, quer_=0.85, auf=0.15, folge=0.35, biegung=(-0.25, 0.1), oben=0.0, streu=0.2):
    """Zweige an die dünnen Äste setzen: schräg nach außen, die Fläche ungefähr zur Hülle"""
    kand = np.where((A.r < dick) & (np.arange(len(A.r)) >= A.stamm))[0]
    b, q = kr.ballen(A.P[kand])
    g = (0.2 + np.minimum(q, 1.3) ** 2) * np.maximum(0.12, 1 + oben * kr.aussen(A.P[kand], b)[:, 1])
    w = rng.choice(len(kand), n, p=g / g.sum())
    i, b = kand[w], b[w]
    p = A.P[i] + (A.P[A.E[i]] - A.P[i]) * rng.random((n, 1))
    out = kr.aussen(p, b)
    t = norm(np.cross(out, norm(rng.normal(size=(n, 3)))))
    D = norm(out * aus * rng.uniform(0.5, 1.5, (n, 1)) + t * quer_ + norm(A.P[i] - A.P[A.E[i]]) * folge + OBEN * auf)
    L = lang * rng.uniform(1 - streu, 1 + streu, n)
    F = out + rng.normal(0, 0.34, (n, 3))
    K.add(p - D * L[:, None] * 0.06, D, F, L, feld, kr.normale(p + D * L[:, None] * 0.5, b), rng.uniform(*biegung, n), rng=rng)


def bueschel_verteilen(K, kr, feld, je, gross, rng, tief=0.6, unten=-0.8, kippen=0.25, auf=None):
    """ganze Büschel auf die Ballen setzen, die Fläche nach außen"""
    for b in range(len(kr.C)):
        d = kugel(je, unten)
        a = rng.uniform(0, 2 * math.pi)
        d = np.stack([d[:, 0] * math.cos(a) - d[:, 2] * math.sin(a), d[:, 1], d[:, 0] * math.sin(a) + d[:, 2] * math.cos(a)], 1)
        m = kr.C[b] + d * kr.R[b] * tief
        D = norm(np.cross(d, norm(rng.normal(size=(je, 3))))) if auf is None else np.tile(auf, (je, 1)) + rng.normal(0, 0.2, (je, 3))
        L = gross * rng.uniform(0.88, 1.12, je)
        F = norm(d + rng.normal(0, kippen, (je, 3)))
        Do = norm(D - F * (D * F).sum(1, keepdims=True))
        K.add(m - Do * L[:, None] * 0.5, Do, F, L, feld, kr.normale(m, np.full(je, b)), 0.0, rng=rng)


def verschatten(K, punkte, zelle=0.2, dichte=0.5):
    """wie viel Himmel ein Punkt durch das Laub sieht (0 bis 1): Laub in Würfel einsortieren und entlang vieler Strahlen aufsummieren"""
    B = breite(K)
    lo = punkte.min(0) - 1
    n = np.ceil((punkte.max(0) + 1 - lo) / zelle).astype(int)
    G = np.zeros(n)
    S = np.cross(K['D'], K['F'])
    for u in (-0.33, 0, 0.33):
        for t in (0.17, 0.5, 0.83):
            i = ((K['B'] + K['D'] * (K['L'] * t)[:, None] + S * (B * u)[:, None] - lo) / zelle).astype(int)
            i = np.clip(i, 0, n - 1)
            np.add.at(G, (i[:, 0], i[:, 1], i[:, 2]), K['L'] * B * 0.5 / 9)
    G /= zelle ** 3
    for ax in range(3):
        G = (np.roll(G, 1, ax) + 2 * G + np.roll(G, -1, ax)) / 4
    schritt = np.arange(0.12, 3.0, 0.22)
    out, summe = np.zeros(len(punkte)), 0
    for d in kugel(42):
        w = 0.4 + 0.6 * d[1] if d[1] > 0 else 0.16 * (1 + 0.6 * d[1])
        i = np.clip(((punkte[:, None] + d * schritt[:, None] - lo) / zelle).astype(int), 0, n - 1)
        out += w * np.exp(-G[i[..., 0], i[..., 1], i[..., 2]].sum(1) * 0.22 * dichte)
        summe += w
    return out / summe


def abschliessen(art, rinden, karten):
    """Verschattung je Stufe rechnen (gemessen an der dichten Krone der nahen Stufe), Zahlen melden"""
    voll = karten[0]
    out = {'art': art, 'rinde': [], 'karten': []}
    for K in karten:
        n = len(K['B'])
        ao = verschatten(voll, np.concatenate([K['B'], K['B'] + K['D'] * K['L'][:, None]]))
        K['a0'], K['a1'] = ao[:n], ao[n:]
        out['karten'].append(K)
    for R in rinden:
        # am Fuß etwas dunkler, sonst schwebt der Stamm über dem Boden
        R['ao'] = np.clip(verschatten(voll, R['p']), 0, 1) * (0.6 + 0.4 * _stufe(R['p'][:, 1], -0.1, 0.55))
        out['rinde'].append(R)
    print(art, 'Rinde', [2 * len(R['q']) for R in rinden], 'Karten', [len(K['B']) for K in karten],
          'Laubflaeche', [round(float((K['L'] * breite(K)).sum())) for K in karten], 'Hoehe', round(max((K['B'] + K['D'] * K['L'][:, None])[:, 1].max() for K in karten), 2))
    return out


def wulst(phase, a=0.13, b=0.08, dreh=2.1):
    """Querschnitt alter Stämme: Wülste, die sich um den Stamm winden"""
    return lambda w, y: 1 + a * np.cos(3 * w + dreh * y + phase) + b * np.cos(5 * w - 1.4 * dreh * y + 2 * phase) + 0.04 * np.cos(8 * w + 5 * y)


def baum_olive(seed):
    rng = np.random.default_rng(seed)
    wl, lehn = rng.uniform(0, 2 * math.pi), rng.uniform(0.12, 0.26)
    y = np.linspace(-0.15, 1.3, 16)
    t = (y + 0.15) / 1.45
    stamm = np.stack([math.cos(wl) * lehn * t ** 1.4 + 0.03 * np.sin(y * 3.4 + seed), y, math.sin(wl) * lehn * t ** 1.4 + 0.03 * np.cos(y * 2.9 + seed)], 1)
    kopf = stamm[-1]
    C, R = [[kopf[0] * 0.6, 3.3, kopf[2] * 0.6]], [[0.74, 0.56, 0.74]]
    m = 7
    w0 = rng.uniform(0, 6)
    for i in range(m):
        a, q = w0 + i / m * 2 * math.pi + rng.normal(0, 0.16), rng.uniform(1.0, 1.42)
        C.append([math.cos(a) * q, 2.62 + 0.36 * (i % 2) + rng.normal(0, 0.1), math.sin(a) * q])
        R.append([rng.uniform(0.56, 0.78), rng.uniform(0.46, 0.62), rng.uniform(0.56, 0.78)])
    for i in range(3):
        a = w0 + 0.5 + i * 2.1 + rng.normal(0, 0.3)
        C.append([math.cos(a) * 0.85, rng.uniform(3.1, 3.5), math.sin(a) * 0.85])
        R.append([0.56, 0.42, 0.56])
    kr = Krone(C, R, (0, 2.55, 0), (2.1, 1.15, 2.1))
    A = Astwerk(stamm)
    aeste = 3 + seed % 2
    for i in range(aeste):
        a = wl + 0.6 + i / aeste * 2 * math.pi + rng.normal(0, 0.18)
        von = 15 - (i % 3) * 2
        s = np.array(A.P[von])
        r = np.array([math.cos(a), 0, math.sin(a)])
        ziel = np.array([0, rng.uniform(2.3, 2.55), 0]) + r * rng.uniform(0.85, 1.05)
        pts = bogen_linie(s, s + r * 0.42 + OBEN * 0.42, ziel, 8)[1:] + rng.normal(0, 0.022, (7, 3))
        A.ast(von, pts)
    A.ast(15, bogen_linie(kopf, kopf + OBEN * 0.5, np.array([kopf[0] * 0.4 + 0.12, 2.75, kopf[2] * 0.4]), 7)[1:] + rng.normal(0, 0.03, (6, 3)))
    A.wachsen(kr.ziele(34, rng), 0.15, 1.3, 0.2, rng, (0, 0.06, 0), 0.14, ab=A.stamm)
    A.fertig(0.0062, 0.3)
    rad = 0.225 * (1 + 0.5 * np.exp(-(y + 0.15) / 0.17)) * (1 + 0.05 * np.sin(y * 5 + seed)) * (1 + 0.16 * _stufe(y, 0.85, 1.25))
    kopfe = np.array([kopf + OBEN * h for h in (0.07, 0.12, 0.145)])
    stamm2, rad2 = np.concatenate([stamm, kopfe]), np.r_[rad, rad[-1] * 0.86, rad[-1] * 0.55, 0.01]
    rinden, karten = [], []
    for st, (seiten, w) in enumerate([(20, slice(None)), (11, [0, 2, 5, 9, 13, 15, 17, 18]), (7, [0, 3, 9, 15, 18])]):
        T = Rohre('olive')
        T.rohr(stamm2[w], rad2[w], seiten, wulst(seed, *((0.13, 0.08) if st < 2 else (0.07, 0.0))), voll=True)
        aeste_bauen(T, A, st, rng, quer=wulst(seed + 1, 0.07, 0.05, 1.2))
        rinden.append(T.fertig())
        K = Karten()
        if st < 2:
            zweige_verteilen(K, A, kr, 'olive', (880, 350)[st], (0.56, 0.78)[st], rng, aus=0.8, biegung=(-0.35, 0.1), streu=0.38)
        bueschel_verteilen(K, kr, 'olive_b', (2, 3, 6)[st], (0.85, 0.95, 1.2)[st], rng, (0.2, 0.3, 0.58)[st])
        karten.append(K.fertig())
    K = Karten()
    zweige_verteilen(K, A, kr, 'olive_b', 62, 0.76, rng, aus=0.8, biegung=(-0.3, 0.1), streu=0.25)
    bueschel_verteilen(K, kr, 'olive_b', 5, 0.84, rng, 0.56)
    karten.insert(2, K.fertig())
    return abschliessen('olive', rinden, karten)


def baum_pinie(seed):
    rng = np.random.default_rng(seed)
    wl, lehn = rng.uniform(0, 2 * math.pi), rng.uniform(0.3, 0.6)
    y = np.linspace(-0.15, 6.35, 17)
    t = (y + 0.15) / 6.5
    q = lehn * (t ** 1.7) + 0.07 * np.sin(t * 7 + seed)
    stamm = np.stack([math.cos(wl) * q, y, math.sin(wl) * q], 1)
    kopf = stamm[-1]
    n, Rk = 25, 3.2
    C, R = [], []
    for i in range(n):
        d, a = Rk * math.sqrt((i + 0.35) / n), i * GOLD + rng.normal(0, 0.12)
        C.append([kopf[0] * 0.7 + math.cos(a) * d, 7.72 - 0.98 * (d / Rk) ** 2.1 + rng.normal(0, 0.09), kopf[2] * 0.7 + math.sin(a) * d])
        R.append([rng.uniform(0.74, 0.98), rng.uniform(0.44, 0.58), rng.uniform(0.74, 0.98)])
    kr = Krone(C, R, (kopf[0] * 0.7, 5.6, kopf[2] * 0.7), (3.6, 2.6, 3.6))
    A = Astwerk(stamm)
    m = 7
    for i in range(m):
        a = wl + i / m * 2 * math.pi + rng.normal(0, 0.15)
        von = 16 - (i * 2) % 5
        s = np.array(A.P[von])
        r = np.array([math.cos(a), 0, math.sin(a)])
        weit = rng.uniform(1.5, 2.15)
        ziel = np.array([kopf[0], 0, kopf[2]]) + r * weit + OBEN * (7.15 - 0.2 * weit + rng.normal(0, 0.08))
        A.ast(von, bogen_linie(s, s + r * weit * 0.42 + OBEN * 0.28, ziel, 9)[1:] + rng.normal(0, 0.03, (8, 3)))
    A.ast(16, bogen_linie(kopf, kopf + OBEN * 0.4, kopf + np.array([0.15, 1.05, 0.1]), 5)[1:])
    Zi = kr.ziele(17, rng, 0.1, 0.8, -0.75)
    A.wachsen(Zi, 0.2, 1.8, 0.28, rng, (0, 0.05, 0), 0.12, ab=A.stamm)
    A.fertig(0.0075, 0.3, 2.4)
    rad = (0.262 - 0.115 * t ** 1.3) * (1 + 0.32 * np.exp(-(y + 0.15) / 0.2))
    stamm2, rad2 = np.concatenate([stamm, [kopf + OBEN * 0.12, kopf + OBEN * 0.2]]), np.r_[rad, rad[-1] * 0.7, 0.01]
    rinden, karten = [], []
    for st, (seiten, w) in enumerate([(16, slice(None)), (10, [0, 1, 3, 6, 9, 12, 16, 17, 18]), (6, [0, 1, 6, 12, 18])]):
        T = Rohre('pinie')
        T.rohr(stamm2[w], rad2[w], seiten, wulst(seed, 0.03, 0.02, 0.4), voll=True)
        aeste_bauen(T, A, st, rng, ab=(0.0085, 0.02, 0.05))
        # abgestorbene Aststummel unter der Krone
        for i in range(5 if st == 0 else 0):
            k = rng.integers(8, 14)
            a = rng.uniform(0, 6.28)
            d = norm(np.array([math.cos(a), rng.uniform(-0.1, 0.35), math.sin(a)]))
            T.rohr([stamm[k], stamm[k] + d * 0.3, stamm[k] + d * rng.uniform(0.45, 0.8) + OBEN * 0.05], [0.035, 0.026, 0.012], 5)
        rinden.append(T.fertig())
        K = Karten()
        if st < 2:
            zweige_verteilen(K, A, kr, 'pinie', (1150, 300)[st], (0.52, 0.7)[st], rng, 0.024, 0.6, 0.5, 0.8, biegung=(-0.12, 0.3), oben=0.45, streu=0.3)
        if st == 1:
            zweige_verteilen(K, A, kr, 'pinie_b', 130, 0.7, rng, 0.024, 0.6, 0.5, 0.8, biegung=(-0.1, 0.2), oben=0.45, streu=0.2)
        bueschel_verteilen(K, kr, 'pinie_b', (2, 3, 5)[st], (0.8, 0.76, 1.2)[st], rng, (0.2, 0.45, 0.55)[st], -0.3, 0.35, OBEN if st else None)
        karten.append(K.fertig())
    K = Karten()
    zweige_verteilen(K, A, kr, 'pinie_b', 130, 0.74, rng, 0.024, 0.6, 0.45, 0.8, biegung=(-0.1, 0.2), oben=0.45, streu=0.2)
    bueschel_verteilen(K, kr, 'pinie_b', 4, 0.78, rng, 0.66, -0.35, 0.4, OBEN)
    karten.insert(2, K.fertig())
    return abschliessen('pinie', rinden, karten)


def baum_zypresse(seed):
    rng = np.random.default_rng(seed)
    spitzen = [(rng.uniform(0, 6.28), rng.uniform(5.0, 6.8)) for _ in range(3)]
    wellen = [(rng.integers(1, 5), rng.uniform(0.8, 2.6), rng.uniform(0, 6.28), rng.uniform(0.03, 0.06)) for _ in range(5)]

    def umriss(y, a):
        """Halbmesser der Säule in Höhe y: unten schmaler, dann bauchig, lange Spitze, unregelmäßiger Rand"""
        f = np.clip(0.52 + 0.48 * _stufe(y, 0.1, 2.2), 0, 1) * np.clip(1 - np.clip((y - 2.6) / 5.75, 0, 1) ** 1.55, 0, 1) ** 0.85
        for n, k, ph, st in wellen:
            f = f * (1 + st * np.sin(n * a + k * y + ph))
        for w, h in spitzen:
            f = f * (1 + 0.13 * np.exp(-((np.angle(np.exp(1j * (a - w)))) / 0.5) ** 2) * _stufe(y, 1.5, 3) * (1 - _stufe(y, h - 0.5, h)))
        return 0.98 * f

    def schale(K, n, feld, lang, tief, steil, y0, y1):
        # Höhe so würfeln, dass auf jedem Quadratmeter der Säule gleich viel sitzt
        yy = np.linspace(y0, y1, 200)
        g = np.cumsum(np.maximum(umriss(yy, 0 * yy), 0.16))
        u = (np.arange(n) + rng.random(n)) / n
        h = np.interp(u * g[-1], g, yy)
        a = np.arange(n) * GOLD + rng.normal(0, 0.15, n)
        r = umriss(h, a)
        out = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
        L = lang * rng.uniform(0.85, 1.15, n)
        D = norm(OBEN + out * (steil * rng.uniform(0.6, 1.5, n))[:, None] + np.cross(OBEN, out) * rng.normal(0, 0.16, (n, 1)))
        # die Spitze der Zweige liegt auf dem Umriss, der Ansatz weiter innen
        p = out * np.maximum(0.02, r * tief)[:, None] + OBEN * h[:, None]
        F = out + rng.normal(0, 0.3, (n, 3))
        N = norm(out + OBEN * 0.22 + norm(rng.normal(size=(n, 3))) * 0.14)
        K.add(p - D * (L * 0.35)[:, None], D, F, L, feld, N, rng.uniform(-0.25, 0.05, n), rng=rng)

    y = np.array([-0.15, 0.1, 0.35, 0.8, 1.6, 3.2, 5.2, 7.4])
    stamm = np.stack([0.02 * np.sin(y + seed), y, 0.02 * np.cos(y * 1.3 + seed)], 1)
    rad = np.array([0.23, 0.185, 0.165, 0.15, 0.13, 0.1, 0.06, 0.02])
    rinden, karten = [], []
    for st in range(3):
        T = Rohre('zypresse')
        w = [slice(None), [0, 1, 3, 5, 7], [0, 2, 5]][st]
        T.rohr(stamm[w], rad[w], (10, 7, 5)[st], wulst(seed, 0.07, 0.04, 1.0) if st < 2 else None, voll=True)
        rinden.append(T.fertig())
        K = Karten()
        if st < 2:
            schale(K, (900, 360)[st], 'zypresse', (0.58, 0.82)[st], (0.86, 0.82)[st], 0.3, 0.32, 8.1)
        else:
            schale(K, 12, 'zypresse', 1.15, 0.6, 0.12, 6.7, 7.75)
        schale(K, (40, 46, 56)[st], 'zypresse_b', (1.0, 1.15, 1.45)[st], (0.5, 0.62, 0.76)[st], 0.12, 0.62, 7.4)
        karten.append(K.fertig())
    K = Karten()
    schale(K, 96, 'zypresse_b', 1.02, 0.78, 0.16, 0.5, 7.4)
    schale(K, 12, 'zypresse', 0.95, 0.6, 0.12, 6.9, 7.85)
    karten.insert(2, K.fertig())
    return abschliessen('zypresse', rinden, karten)


def baum_palme(seed):
    """Dattelpalme der Landschaft: 11 m hoch, Krone gut 6 m breit"""
    rng = np.random.default_rng(seed)
    wl, lehn = rng.uniform(0, 6.28), rng.uniform(0.2, 0.9)
    y = np.linspace(-0.3, 8.5, 14)
    t = (y + 0.3) / 8.8
    stamm = np.stack([math.cos(wl) * lehn * t ** 2, y, math.sin(wl) * lehn * t ** 2], 1)
    rad = (0.2 - 0.03 * t) * (1 + 0.5 * np.exp(-(y + 0.3) / 0.35)) * (1 + 0.35 * _stufe(t, 0.9, 0.99))
    kopf = stamm[-1]
    rinden, karten = [], []
    for st, (seiten, w) in enumerate([(12, slice(None)), (9, [0, 1, 4, 8, 11, 13]), (5, [0, 6, 13])]):
        T = Rohre('palme')
        T.rohr(np.concatenate([stamm[w], [kopf + OBEN * 0.25]]), np.r_[rad[w], 0.03], seiten, voll=True)
        rinden.append(T.fertig())
        K = Karten()
        n = (62, 44, 24)[st]
        u = (np.arange(n) + 0.5) / n
        a = np.arange(n) * GOLD
        # junge Wedel stehen steil, alte hängen
        e = np.radians(82 - 122 * u ** 1.1 + rng.normal(0, 5, n))
        D = np.stack([np.cos(a) * np.cos(e), np.sin(e), np.sin(a) * np.cos(e)], 1)
        L = np.where(u < 0.12, 2.3, 3.15) * rng.uniform(0.9, 1.06, n) * (1.06 if st == 2 else 1)
        F = OBEN * np.where(e > 1.2, 0.2, 1)[:, None] + D * 0 + np.stack([np.cos(a), 0 * a, np.sin(a)], 1) * -0.35 + rng.normal(0, 0.3, (n, 3))
        N = norm(np.stack([np.cos(a) * 0.75, 0.55 + 0.5 * np.sin(e), np.sin(a) * 0.75], 1))
        K.add(np.tile(kopf + OBEN * 0.05, (n, 1)), D, F, L, 'palme', N, -0.62 + 0.25 * u, rng=rng)
        n = (22, 14, 7)[st]
        a = np.arange(n) * GOLD + 1
        e = np.radians(rng.uniform(-80, -52, n))
        D = np.stack([np.cos(a) * np.cos(e), np.sin(e), np.sin(a) * np.cos(e)], 1)
        aus = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
        K.add(np.tile(kopf - OBEN * 0.1, (n, 1)) + aus * 0.12, D, aus + OBEN * 0.3, rng.uniform(1.5, 2.3, n), 'palme_alt', norm(aus + OBEN * 0.1), 0.1, rng=rng)
        karten.append(K.fertig())
    return abschliessen('palme', rinden, karten)


def baum_laub(seed):
    """Laubbaum der Landschaft (Platane, Eiche): 11 m hoch, Krone knapp 8 m breit"""
    rng = np.random.default_rng(seed)
    y = np.linspace(-0.3, 3.4, 9)
    stamm = np.stack([0.06 * np.sin(y + seed), y, 0.06 * np.cos(y * 1.2)], 1)
    C, R = [], []
    for i, d in enumerate(kugel(15, -0.55)):
        C.append(np.array([0, 6.7, 0]) + d * [2.35, 2.5, 2.35] * rng.uniform(0.9, 1.08))
        R.append(np.array([1.5, 1.2, 1.5]) * rng.uniform(0.82, 1.1))
    kr = Krone(C, R, (0, 6.4, 0), (3.9, 3.9, 3.9))
    A = Astwerk(stamm)
    for i in range(6):
        a = i / 6 * 6.28 + rng.normal(0, 0.2)
        r = np.array([math.cos(a), 0, math.sin(a)])
        s = np.array(A.P[8 - i % 3])
        A.ast(8 - i % 3, bogen_linie(s, s + r * 0.8 + OBEN * 1.1, s + r * 1.7 + OBEN * rng.uniform(2.2, 3.6), 8)[1:])
    A.wachsen(kr.ziele(9, rng), 0.4, 3.5, 0.6, rng, (0, 0.08, 0), 0.1, ab=A.stamm)
    A.fertig(0.014, 0.28)
    rad = 0.26 * (1 + 0.45 * np.exp(-(y + 0.3) / 0.35)) * (1 - 0.05 * y)
    rinden, karten = [], []
    for st, (seiten, w) in enumerate([(12, slice(None)), (8, [0, 2, 5, 8]), (5, [0, 3, 8])]):
        T = Rohre('laub')
        # ohne Äste (einfache Stufe) reicht der Stamm selbst bis in die Krone, sonst schwebt sie
        T.rohr(np.concatenate([stamm[w], [stamm[-1] + OBEN * (2.2 if st == 2 else 0.3)]]), np.r_[rad[w], 0.07], seiten, voll=True)
        aeste_bauen(T, A, st, rng, ab=(0.02, 0.05, 0.12))
        rinden.append(T.fertig())
        K = Karten()
        bueschel_verteilen(K, kr, 'laub_b', (16, 10, 5)[st], (1.3, 1.7, 2.45)[st], rng, (0.8, 0.72, 0.6)[st], -0.9)
        karten.append(K.fertig())
    return abschliessen('laub', rinden, karten)


def baum_tanne(seed):
    """Tanne der Landschaft: 14 m hoch, unten knapp 6 m breit"""
    rng = np.random.default_rng(seed)
    y = np.array([-0.3, 0.3, 2.0, 6.0, 10.0, 13.6])
    stamm = np.stack([0 * y, y, 0 * y], 1)
    rad = np.array([0.32, 0.23, 0.2, 0.14, 0.07, 0.01])
    rinden, karten = [], []
    for st in range(3):
        T = Rohre('tanne')
        w = [slice(None), [0, 2, 4, 5], [0, 2, 5]][st]
        T.rohr(stamm[w], rad[w], (9, 6, 4)[st], voll=True)
        rinden.append(T.fertig())
        K = Karten()
        quirl, je = (26, 19, 10)[st], (9, 7, 6)[st]
        h = np.repeat(np.linspace(1.1, 13.3, quirl) + rng.normal(0, 0.06, quirl), je)
        n = len(h)
        a = np.arange(n) * 2 * math.pi / je + np.repeat(np.arange(quirl) * 0.7, je) + rng.normal(0, 0.12, n)
        lang = (2.85 * (1 - h / 14.2) ** 0.82 + 0.35) * rng.uniform(0.86, 1.1, n) * (1.08 if st == 2 else 1)
        aus = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
        hang = np.radians(np.interp(h, [1, 13.5], [-24, 34]) - (8 if st == 2 else 0))
        D = aus * np.cos(hang)[:, None] + OBEN * np.sin(hang)[:, None]
        F = OBEN * 0.75 + aus * 0.5 + np.cross(OBEN, aus) * rng.normal(0, 0.55, (n, 1))
        K.add(OBEN * h[:, None], D, F, lang, 'tanne', norm(aus + OBEN * 0.42), rng.uniform(-0.2, 0.12, n), rng=rng)
        karten.append(K.fertig())
    return abschliessen('tanne', rinden, karten)


ARTEN = [('olive', baum_olive, (3, 12)), ('pinie', baum_pinie, (5, 14)), ('zypresse', baum_zypresse, (2, 9)),
         ('palme', baum_palme, (4, 8)), ('laub', baum_laub, (6, 11)), ('tanne', baum_tanne, (3, 7))]


def baeume():
    import pickle
    global MASSE
    MASSE = json.load(open(os.path.join(TMP, 'masse.json')))
    alle = [bau(s) for _, bau, seeds in ARTEN for s in seeds]
    pickle.dump(alle, open(os.path.join(TMP, 'baeume.pkl'), 'wb'))


def laden():
    import pickle
    return pickle.load(open(os.path.join(TMP, 'baeume.pkl'), 'rb'))


def karten_netz(K, teile=2):
    """Zweigkarten zu Vierecken ausklappen (dieselbe Rechnung wie in src/world/baumvorlagen.js)"""
    n, w = len(K['B']), breite(K)
    S = np.cross(K['D'], K['F'])
    f = np.array([FELDER[k] for k in NAMEN], float)[K['feld']]
    V, N, U, A = [], [], [], []
    for j in range(teile + 1):
        t = j / teile
        c = K['B'] + K['D'] * (K['L'] * t)[:, None] + K['F'] * (K['L'] * K['k'] * t * t * 0.5)[:, None]
        for s in (0, 1):
            p = c + S * (w * (s - 0.5))[:, None]
            V.append(p)
            N.append(norm(K['N'] + (p - K['B'] - K['D'] * (K['L'] * 0.5)[:, None]) / (K['L'] * 0.5)[:, None] * 0.35))
            su = np.where(K['um'] > 0, 1 - s, s)
            U.append(np.stack([(f[:, 0] + 2 + su * (f[:, 2] - 4)) / BLATT[0], 1 - (f[:, 1] + 2 + (1 - t) * (f[:, 3] - 4)) / BLATT[1]], 1))
            A.append(K['a0'] * (1 - t) + K['a1'] * t)
    V, N, U, A = (np.stack(x, 1).reshape((n * (teile + 1) * 2,) + np.shape(x[0])[1:]) for x in (V, N, U, A))
    b = (np.arange(n) * (teile + 1) * 2)[:, None] + np.arange(teile)[None] * 2
    b = b.ravel()[:, None]
    return V, b + [0, 1, 3, 2], U, N, A


# ---------------------------------------------------------------- Teil: fern (Bilder ganzer Bäume)

FERN = (1024, 512)
SCHMAL = ('zypresse', 'tanne')


def fernfelder(alle):
    """je Baum drei Felder: von vorn, von der Seite, von oben (schmale Arten nur halb so breit)"""
    out, x, y, sx = [], 0, 0, 0
    breit = [i for i, b in enumerate(alle) if b['art'] not in SCHMAL]
    felder = {}
    for i in breit:
        felder[i] = []
        for _ in range(3):
            felder[i].append((x, y, 128, 128))
            x += 128
            if x >= FERN[0]:
                x, y = 0, y + 128
    for i in range(len(alle)):
        if i in felder:
            continue
        felder[i] = []
        for _ in range(3):
            felder[i].append((x, y, 64, 128))
            x += 64
            if x >= FERN[0]:
                x, y = 0, y + 128
    assert y + 128 <= FERN[1] or (x == 0 and y == FERN[1])
    return [felder[i] for i in range(len(alle))]


def fern():
    alle = laden()
    felder = fernfelder(alle)
    leeren()
    masse = []
    rgb = bpy.data.images.load(os.path.join(TMP, 'zweige_rgb.png'))
    dek = bpy.data.images.load(os.path.join(TMP, 'zweige_a.png'))
    dek.colorspace_settings.name = 'Non-Color'
    rinde_ = bpy.data.images.load(os.path.join(TEX, 'diff_fein.jpg'))

    def bild(nt, img):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        return t.outputs['Color']

    def mal(nt, a, b):
        m = nt.nodes.new('ShaderNodeVectorMath')
        m.operation = 'MULTIPLY'
        nt.links.new(a, m.inputs[0])
        nt.links.new(b, m.inputs[1])
        return m.outputs[0]

    def laub(nt):
        e = _leuchten(nt, mal(nt, bild(nt, rgb), _attr(nt)))
        m = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(bild(nt, dek), m.inputs[0])
        nt.links.new(nt.nodes.new('ShaderNodeBsdfTransparent').outputs[0], m.inputs[1])
        nt.links.new(e, m.inputs[2])
        return m.outputs[0]
    m_laub = stoff('laub', laub)
    m_rinde = stoff('rinde', lambda nt: _leuchten(nt, mal(nt, bild(nt, rinde_), _attr(nt))))
    for i, (b, fe) in enumerate(zip(alle, felder)):
        V, Q, U, N, A = karten_netz(b['karten'][0])
        R = b['rinde'][0]
        P = np.concatenate([V, R['p']])
        # Umfang um den Stamm: der äußerste halbe Prozent (einzelne Zweigspitzen) fällt weg
        r = max(np.percentile(np.abs(P[:, 0]), 99.7), np.percentile(np.abs(P[:, 2]), 99.7)) * 1.02
        h = np.percentile(P[:, 1], 99.95) * 1.01
        gross = max(h, 2 * r) if b['art'] not in SCHMAL else max(h, 4 * r)
        # Kronenmitte für die Karte von oben: Schwerpunkt des Laubs, etwas angehoben
        mitte = float(np.percentile(V[:, 1], 62))
        masse.append({'gross': gross, 'oben': mitte})
        hell = lambda a: 0.34 + 0.66 * np.clip(a / 0.62, 0, 1) ** 0.8
        for (x, y, w, hh), art in zip(fe, ('vorn', 'seite', 'oben')):
            k = 128 / gross / 128
            cx, cy = (x + w / 2) / 128, (FERN[1] - y - hh) / 128
            for name, p, q, u, a, m in (('laub', V, Q, U, A, m_laub), ('rinde', R['p'], R['q'], R['t'], R['ao'], m_rinde)):
                if art == 'vorn':
                    v = p * [1, 1, 1]
                elif art == 'seite':
                    v = np.stack([-p[:, 2], p[:, 1], p[:, 0]], 1)
                else:
                    v = np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)
                v = v * k
                v[:, 0] += cx
                v[:, 1] += cy + (hh / 256 if art == 'oben' else 0.012)
                ok = (v[:, 0] > x / 128 + 0.012) & (v[:, 0] < (x + w) / 128 - 0.012) & (v[:, 1] < cy + hh / 128 - 0.012) & (v[:, 1] > cy)
                q = q[ok[q].all(1)]
                o = netz(f'{name}{i}{art}', v, q, np.repeat(hell(a)[:, None], 3, 1), u)
                o.data.materials.append(m)
    s = szene(FERN, 24)
    s.cycles.transparent_max_bounces = 64
    kamera((4, 2, 20), (4, 2, 0), 8)
    f = aufnahme('f_farbe')
    a = np.clip(f[..., 3], 0, 1)
    webp(np.concatenate([srgb(np.clip(f[..., :3], 0, 1)), a[..., None]], -1), os.path.join(TMP, 'fern.webp'), 86)
    jpg(srgb(f[..., :3] * a[..., None] + linear(np.full_like(f[..., :3], 0.6)) * (1 - a[..., None])), os.path.join(TMP, 'schau_fern.jpg'))
    json.dump({'felder': felder, 'masse': masse}, open(os.path.join(TMP, 'fern.json'), 'w'))


# ---------------------------------------------------------------- Teil: glb

MASS = 16.0  # Lagen als 16-Bit-Zahlen: 32767 entspricht so vielen Metern


def glb():
    """GLB von Hand schreiben: Stamm und Äste als Netze, das Laub nur als Liste von Karten (ein Punkt je Karte, das Spiel
    klappt sie auf). So bleiben alle Stufen zusammen unter einem halben Megabyte."""
    alle, ferne = laden(), json.load(open(os.path.join(TMP, 'fern.json')))
    out, views, accs, knoten, netze = bytearray(), [], [], [], []

    def roh(d, **mehr):
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(d), **mehr})
        out.extend(d + b'\0' * (-len(d) % 4))
        return len(views) - 1

    def feld(a, typ, genormt=False, grenzen=False, index=False):
        a = np.ascontiguousarray(a)
        n = a.shape[1] if a.ndim > 1 else 1
        art = {np.dtype('int8'): 5120, np.dtype('uint8'): 5121, np.dtype('int16'): 5122, np.dtype('uint16'): 5123, np.dtype('uint32'): 5125}[a.dtype]
        gr = a.itemsize * n
        if not index and gr % 4:
            a = np.pad(a, ((0, 0), (0, (4 - gr % 4) // a.itemsize)))
        v = roh(a.tobytes(), **({'target': 34963} if index else {'target': 34962, 'byteStride': a.itemsize * a.shape[1]}))
        acc = {'bufferView': v, 'componentType': art, 'count': len(a), 'type': typ}
        if genormt:
            acc['normalized'] = True
        if grenzen:
            acc['min'], acc['max'] = [int(x) for x in a[:, :n].min(0)], [int(x) for x in a[:, :n].max(0)]
        accs.append(acc)
        return len(accs) - 1

    i8 = lambda x: np.round(np.clip(x, -1, 1) * 127).astype('i1')
    u8 = lambda x: np.round(np.clip(x, 0, 1) * 255).astype('u1')
    lage = lambda p: np.round(np.clip(p / MASS, -1, 1) * 32767).astype('<i2')

    def knoten_neu(name, attr, modus, idx=None, stoff_=0, mehr=None):
        netze.append({'primitives': [{'attributes': attr, 'mode': modus, 'material': stoff_, **({} if idx is None else {'indices': idx})}]})
        knoten.append({'name': name, 'mesh': len(netze) - 1, **({'extras': mehr} if mehr else {})})
    zahl = {}
    for i, b in enumerate(alle):
        v = zahl[b['art']] = zahl.get(b['art'], -1) + 1
        for st, R in enumerate(b['rinde']):
            q = R['q']
            tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).ravel().astype('<u2')
            uv = np.stack([np.round(R['t'][:, 0] * 32767), np.round(R['t'][:, 1] * 2048)], 1).astype('<i2')
            knoten_neu(f"{b['art']}{v}_rinde{st}", {
                'POSITION': feld(lage(R['p']), 'VEC3', True, True), 'NORMAL': feld(i8(R['n']), 'VEC3', True), '_T': feld(uv, 'VEC2'),
                '_A': feld(np.repeat(u8(R['ao'])[:, None], 4, 1), 'VEC4', True)}, 4, feld(tri, 'SCALAR', index=True), 1)
        for st, K in enumerate(b['karten']):
            knoten_neu(f"{b['art']}{v}_laub{st}", {
                'POSITION': feld(lage(K['B']), 'VEC3', True, True),
                '_D': feld(i8(np.c_[K['D'], K['k']]), 'VEC4', True), '_F': feld(i8(np.c_[K['F'], K['um']]), 'VEC4', True),
                '_N': feld(i8(np.c_[K['N'], K['ph']]), 'VEC4', True),
                '_A': feld(np.c_[u8(K['a0']), u8(K['a1']), K['feld'].astype('u1'), np.round(K['L'] * 50).astype('u1')], 'VEC4')}, 0)
    bilder = []
    for name in ('zweige.webp', 'fern.webp'):
        d = open(os.path.join(TMP, name), 'rb').read()
        bilder.append({'bufferView': roh(d), 'mimeType': 'image/webp'})
    # nur, damit der Lader auch das Fernbild lädt
    knoten_neu('fern', {'POSITION': feld(np.zeros((1, 3), '<i2'), 'VEC3', True, True)}, 0, None, 2)
    j = {
        'asset': {'version': '2.0', 'generator': 'blender/baeume.py'},
        'extensionsUsed': ['EXT_texture_webp', 'KHR_mesh_quantization'], 'extensionsRequired': ['EXT_texture_webp', 'KHR_mesh_quantization'],
        'scene': 0,
        'scenes': [{'nodes': list(range(len(knoten))), 'extras': {
            'mass': MASS, 'blatt': BLATT, 'felder': [FELDER[n] for n in NAMEN], 'fernblatt': FERN, 'schnitt': json.load(open(os.path.join(TMP, 'schnitt.json'))),
            'fern': {f"{b['art']}{sum(c['art'] == b['art'] for c in alle[:i])}": {'felder': ferne['felder'][i], **ferne['masse'][i]} for i, b in enumerate(alle)},
        }}],
        'nodes': knoten, 'meshes': netze, 'accessors': accs, 'bufferViews': views,
        'images': bilder, 'textures': [{'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(2)],
        'materials': [{'name': 'Zweige', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}}}, {'name': 'Rinde'},
                      {'name': 'Fern', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 1}}}],
        'buffers': [{'byteLength': len(out)}],
    }
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(GLB, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\0') + bytes(out))
    print(f'GLB {os.path.getsize(GLB) / 1024:.0f} KB')


TEILE = {'zweige': zweige, 'zweigfarben': zweige_fertig, 'rinde': rinde, 'baeume': baeume, 'fern': fern, 'glb': glb}

if __name__ == '__main__':
    for teil in sys.argv[sys.argv.index('--') + 1:]:
        TEILE[teil]()
