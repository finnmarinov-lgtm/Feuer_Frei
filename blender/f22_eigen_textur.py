"""Haut der F-22 (blender/f22_eigen.py) als Bild: Zweifarbentarnung, helle Kanten, Blechstöße mit Zackenrand, Gebrauchsspuren.
Nach Fotos der U.S. Air Force, selbst gemalt. Aufruf: python blender/f22_eigen_textur.py  (braucht numpy und Pillow)

Ein Bild (2048 x 2048), 100 Pixel je Meter, d = Abstand von der Nasenspitze (nach rechts):
  Zeile OBEN   Draufsicht, x = Abstand von der Mitte (nach unten); beide Seiten teilen sie sich
  Zeile UNTEN  dasselbe von unten
  Zeile SEITE  Rumpf von der Seite, z von oben nach unten
  Zeile FLOSSE drei Bilder der Seitenleitwerke: außen rechts, außen links, innen
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

N = 2048
PX = 100
OX = 60                      # Rand links
OBEN, UNTEN, SEITE, FLOSSE = 20, 740, 1460, 1690   # erste Bildzeile je Ansicht
Z_TOP = 1.1                  # Höhe in der ersten Zeile der Seitenansicht
FIN_D0, FIN_W = 12.8, 460    # Flosse: Anfang (d) und Breite je Bild
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'f22_eigen_haut.png')

WING = [(8.25, 1.8), (8.7, 2.3), (12.63, 6.78), (13.77, 6.78), (14.55, 6.03), (15.52, 3.05), (14.6, 1.95)]
STAB = [(14.75, 1.75), (17.2, 4.5), (18.45, 4.5), (18.92, 2.9), (17.6, 1.6)]
INTAKE = [(4.9, 0.98), (5.6, 1.93), (8.7, 2.27)]
FIN = [(13.0, 0.0), (14.4, 3.2), (15.8, 3.2), (17.1, 0.0)]

S = 2  # Überabtastung beim Zeichnen


def noise(shape, cell, seed, octaves=3):
    rng = np.random.default_rng(seed)
    out = np.zeros(shape, np.float32)
    amp = 1.0
    tot = 0
    for o in range(octaves):
        c = max(2, cell / 2 ** o)
        g = rng.random((int(shape[0] / c) + 3, int(shape[1] / c) + 3)).astype(np.float32)
        im = Image.fromarray(g, 'F').resize((int(g.shape[1] * c), int(g.shape[0] * c)), Image.BICUBIC)
        out += amp * np.asarray(im)[:shape[0], :shape[1]]
        tot += amp
        amp *= 0.5
    return out / tot


def layer():
    im = Image.new('L', (N * S, N * S), 0)
    return im, ImageDraw.Draw(im)


def done(im, blur=0):
    im = im.resize((N, N), Image.LANCZOS)
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(im, np.float32) / 255


def top(row):
    return lambda p: ((OX + p[0] * PX) * S, (row + p[1] * PX) * S)


side = lambda p: ((OX + p[0] * PX) * S, (SEITE + (Z_TOP - p[1]) * PX) * S)
fin = lambda k: (lambda p: ((20 + k * (FIN_W + 20) + (p[0] - FIN_D0) * PX) * S, (FLOSSE + (3.3 - p[1]) * PX) * S))


def band(d, f, pts, width, closed=False):
    q = [f(p) for p in pts]
    if closed:
        q.append(q[0])
    d.line(q, fill=255, width=int(width * PX * S), joint='curve')


def zig(a, b, step=0.22, amp=0.09):
    """gezackte Naht von a nach b (Klappen der F-22 haben Sägezahnkanten)"""
    a, b = np.array(a, float), np.array(b, float)
    L = np.linalg.norm(b - a)
    n = max(1, int(round(L / step)))
    t = (b - a) / L
    q = np.array([-t[1], t[0]])
    pts = []
    for i in range(n):
        pts += [tuple(a + t * L * i / n), tuple(a + t * L * (i + 0.5) / n + q * amp)]
    return pts + [tuple(b)]


def main():
    light = np.array([0.50, 0.505, 0.50])     # FS 36251, im Sonnenlicht fast silbern
    dark = np.array([0.30, 0.305, 0.31])      # FS 36176
    edge = np.array([0.60, 0.605, 0.59])      # Radarkante

    # Tarnung: große weiche Flecken
    n1 = noise((N, N), 210, 11, 2)
    camo = np.clip((n1 - 0.5) * 16 + 0.35, 0, 1)
    # auf Flügel und Leitwerk immer ein dunkler Kern
    im, d = layer()
    for row in (OBEN, UNTEN):
        f = top(row)
        d.polygon([f(p) for p in [(9.6, 2.6), (12.6, 6.0), (13.5, 6.0), (14.0, 5.2), (14.5, 3.2), (12.5, 2.5)]], fill=255)
        d.polygon([f(p) for p in [(15.7, 2.3), (17.3, 3.95), (18.1, 3.9), (18.35, 2.9), (17.2, 2.0)]], fill=255)
    for k in range(3):
        f = fin(k)
        d.polygon([f(p) for p in [(14.2, 0.7), (14.8, 2.4), (15.3, 2.5), (15.5, 1.4), (15.3, 0.5)]], fill=255)
    core = done(im, 14)
    camo = np.clip(np.maximum(camo * 0.9, np.clip((core + (n1 - 0.5) * 1.3 - 0.45) * 7, 0, 1)), 0, 1)
    col = light + (dark - light) * camo[..., None]

    # Nase (Radom) etwas glatter und heller, mit klarer Kante
    im, d = layer()
    for f in (top(OBEN), top(UNTEN)):
        d.polygon([f(p) for p in [(-0.3, -0.1), (1.75, -0.1), (1.95, 0.3), (1.75, 0.8), (-0.3, 0.8)]], fill=255)
    d.polygon([side(p) for p in [(-0.3, 1), (1.75, 1), (1.95, 0.1), (1.75, -0.9), (-0.3, -0.9)]], fill=255)
    m = done(im, 0.8)[..., None] * 0.75
    col = col * (1 - m) + (light * 0.93) * m

    # Tonunterschiede einzelner Bleche
    rng = np.random.default_rng(5)
    im, d = layer()
    for _ in range(420):
        x, y = rng.uniform(0, N), rng.uniform(0, N)
        w, h = rng.uniform(20, 130), rng.uniform(14, 70)
        k = 0.45 * h * rng.choice([-1, 1])
        d.polygon([((a) * S, (b) * S) for a, b in [(x, y), (x + w, y), (x + w + k, y + h), (x + k, y + h)]], fill=int(rng.uniform(60, 255)))
    col *= 1 + (done(im, 0.6)[..., None] - 0.4) * 0.07

    # helle Kanten rundum
    im, d = layer()
    for row in (OBEN, UNTEN):
        f = top(row)
        band(d, f, [(8.7, 2.3), (12.63, 6.78), (13.77, 6.78), (14.55, 6.03), (15.52, 3.05)], 0.42)
        band(d, f, [(14.75, 1.75), (17.2, 4.5), (18.45, 4.5), (18.92, 2.9), (17.6, 1.6)], 0.4)
        band(d, f, INTAKE, 0.3)
    for k in range(3):
        band(d, fin(k), FIN, 0.42)
    m = done(im, 0.7)[..., None]
    col = col * (1 - m) + edge * m

    # Blechstöße: Klappen, Ruder, Schächte
    lines, dl = layer()
    fine, df = layer()
    W = 0.022
    for row in (OBEN, UNTEN):
        f = top(row)
        band(dl, f, [(9.15, 2.3), (12.85, 6.55)], W)                       # Vorflügel
        band(dl, f, [(13.55, 6.05), (14.45, 3.2), (15.4, 3.05)], W)        # Klappen
        band(dl, f, [(13.95, 4.75), (14.95, 4.8)], W * 1.6)
        band(dl, f, [(13.35, 6.1), (14.5, 6.05)], W * 1.6)
        for a, b in (((10.0, 3.2), (14.2, 3.2)), ((11.3, 4.6), (13.9, 4.6)), ((10.2, 2.4), (14.6, 2.4))):
            band(df, f, [a, b], W * 0.8)
        for x in (3.4, 4.1, 5.2):
            band(df, f, [(8.9 + (x - 2.3) * 0.88, x), (13.9, x - 0.7)], W * 0.8)
        band(df, f, [(16.0, 2.0), (17.9, 3.6)], W * 0.8)
        band(df, f, [(5.6, 0.95), (12.8, 1.15), (15.6, 1.15)], W)
        for y in (7.4, 9.3, 11.9, 13.4):
            band(df, f, zig((y, 0.0), (y, 1.2)), W)
        band(df, f, [(2.2, 0.35), (4.7, 0.62)], W)
    f = top(OBEN)
    band(dl, f, [(2.45, 0), (2.9, 0.36), (3.7, 0.54), (5.3, 0.54), (6.0, 0.34), (6.35, 0)], 0.05)     # Kanzelrahmen
    for x0 in (0.35, 0.75):
        band(dl, f, zig((6.9, x0), (7.7, x0), 0.2, 0.05), W)
    band(dl, f, zig((9.7, 0.35), (10.6, 0.35)) + zig((10.6, 0.95), (9.7, 0.95)), W, True)
    band(dl, f, [(10.35, 0), (10.6, 0.2), (11.2, 0.2), (11.45, 0)], W)
    band(dl, f, [(9.3, 1.42), (10.9, 1.42), (11.1, 1.6), (10.9, 1.78), (9.3, 1.78)], W, True)
    f = top(UNTEN)
    # Waffenschacht: zwei Klappen je Seite, Enden gezackt; dahinter Fahrwerksschacht
    band(dl, f, zig((6.9, 0.02), (6.9, 1.2), 0.3, 0.14) + zig((11.2, 1.2), (11.2, 0.02), 0.3, 0.14), W * 1.5, True)
    band(dl, f, [(6.9, 0.62), (11.2, 0.62)], W * 1.3)
    band(dl, f, [(4.4, 0.02), (4.55, 0.24), (6.3, 0.24), (6.45, 0.02)], W * 1.3)
    band(dl, f, zig((11.7, 1.0), (13.1, 1.0), 0.28, 0.1) + [(13.1, 1.9), (11.7, 1.9)], W * 1.3, True)
    # Seite: Schacht für die Sidewinder, Fahrwerksklappe, Radom
    band(dl, side, zig((7.1, 0.1), (11.4, 0.1), 0.35, 0.0) + [(11.6, -0.2), (11.4, -0.5), (7.1, -0.5), (6.9, -0.2)], W * 1.3, True)
    band(dl, side, [(11.8, 0.15), (13.2, 0.15), (13.35, -0.15), (13.2, -0.45), (11.8, -0.45)], W * 1.3, True)
    band(df, side, [(2.0, 0.18), (6.0, 0.3)], W)
    for y in (3.1, 4.4, 8.6, 10.0, 14.2, 15.4):
        band(df, side, [(y, 0.9), (y, -0.8)], W)
    for f in (top(OBEN), top(UNTEN)):
        band(dl, f, [(1.75, 0), (1.95, 0.3), (1.75, 0.8)], W)
    band(dl, side, [(1.75, 0.9), (1.95, 0.1), (1.75, -0.7)], W)
    for k in range(3):
        f = fin(k)
        band(dl, f, [(15.75, 0.25), (15.35, 2.75), (15.45, 3.2)], W * 1.4)   # Seitenruder
        band(dl, f, [(15.75, 0.25), (17.0, 0.25)], W * 1.2)
        band(df, f, [(13.9, 0.5), (15.6, 0.5)], W)
        band(df, f, [(14.3, 1.7), (15.5, 1.7)], W)
        band(df, f, [(14.4, 0.2), (15.0, 3.1)], W)
    L, F = done(lines, 0.35), done(fine, 0.45)
    # daneben ein feiner heller Strich: die Kante fängt Licht, wirkt wie eine Fuge
    hi = np.roll(L, (2, 1), (0, 1)) * (1 - L)
    col *= (1 - 0.62 * L - 0.26 * F)[..., None]
    col += (hi * 0.05)[..., None]

    # kleine dunkle Fenster der Sensoren
    im, d = layer()
    for row in (OBEN, UNTEN):
        f = top(row)
        for (a, b, s) in ((5.6, 1.2, 0.17), (6.1, 1.5, 0.13), (13.0, 6.35, 0.1), (8.95, 1.6, 0.12)):
            d.polygon([f(p) for p in [(a - s, b), (a, b + s * 0.6), (a + s, b), (a, b - s * 0.6)]], fill=255)
    d.polygon([side(p) for p in [(1.9, 0.02), (2.15, 0.06), (2.4, 0.02), (2.15, -0.04)]], fill=255)
    m = done(im, 0.4)[..., None]
    col = col * (1 - m) + np.array([0.09, 0.085, 0.08]) * m
    # Lufteinlassgitter hinter der Kanzel
    im, d = layer()
    f = top(OBEN)
    for i in range(6):
        band(d, f, [(6.95 + i * 0.13, 0.4), (6.95 + i * 0.13, 0.7)], 0.06)
    for i in range(5):
        band(d, f, [(9.8 + i * 0.17, 0.42), (9.8 + i * 0.17, 0.88)], 0.035)
    col *= (1 - 0.55 * done(im, 0.3))[..., None]

    # Kennung am Leitwerk (nur außen): FF, wie beim 1. Jagdgeschwader in Langley, und die Baunummer darunter
    im, d = layer()
    big = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 62 * S)
    small = ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf', 24 * S)
    for k in (0, 1):
        # rechte Flosse außen: Nase zeigt im Blick von außen nach rechts, das Bild liegt also gespiegelt auf ihr
        t = Image.new('L', (130 * S, 100 * S), 0)
        td = ImageDraw.Draw(t)
        td.text((65 * S, 36 * S), 'FF', font=big, fill=255, anchor='mm')
        td.text((65 * S, 84 * S), 'AF 26-223', font=small, fill=255, anchor='mm')
        if k == 0:
            t = t.transpose(Image.FLIP_LEFT_RIGHT)
        x, y = fin(k)((14.35, 1.75))
        im.paste(t, (int(x), int(y)))
    m = done(im, 0.3)[..., None]
    col = col * (1 - m) + np.array([0.66, 0.67, 0.67]) * m

    # Gebrauch: Schlieren nach hinten, feiner Schmutz, Ruß an den Triebwerken
    n2 = noise((N, N // 12), 5, 3, 2)
    streak = np.asarray(Image.fromarray(n2, 'F').resize((N, N), Image.BICUBIC))
    dirt = noise((N, N), 40, 8, 4)
    col *= (1 + (streak - 0.5) * 0.16 + (dirt - 0.5) * 0.14)[..., None]
    dd = (np.arange(N) - OX) / PX
    soot = np.clip((dd - 14.2) / 2.4, 0, 1)[None, :]
    rows = np.arange(N)[:, None]
    near = lambda row: np.exp(-(((rows - row) / PX - 0.6) / 0.55) ** 2) * ((rows >= row - 10) & (rows < row + 700))
    s = soot * (near(OBEN) + near(UNTEN))
    col *= (1 - 0.32 * s)[..., None]
    col = np.clip(col, 0, 1)

    # Rauheit: matte Farbe, Kanten glatter; Fugen rau (grüner Kanal wie in glTF, blau = Metall)
    rough = 0.47 + (dirt - 0.5) * 0.22 + 0.2 * L - 0.05 * camo
    Image.fromarray((col * 255).astype(np.uint8)).save(OUT)
    arm = np.stack([np.ones_like(rough), np.clip(rough, 0, 1), np.full_like(rough, 0.42)], -1)
    Image.fromarray((arm * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(OUT.replace('haut', 'arm'))
    print('geschrieben', OUT)


if __name__ == '__main__':
    main()
