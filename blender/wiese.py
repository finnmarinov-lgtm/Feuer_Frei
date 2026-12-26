# Boden und Kräuter der Insel (seit 25.12.2026), alles modelliert und von oben bzw. von der Seite gerendert:
#   gras      dichte Wiese: gebogene Halme, Klee, Blattrosetten
#   trocken   ausgeblichenes, dünnes Gras auf nackter Erde
#   weg       festgefahrene helle Erde mit Kies
#   pflaster  abgetretene Kalksteinplatten verschiedener Größe, Fugen mit Erde und Moos (Dorfplatz); dazu platten.png:
#             zu welcher Platte jeder Bildpunkt gehört. Mit px=2048 entsteht auch die feine Fassung
#   nah       Halme, Kies und Büschel aus gras, weg und trocken in einem Bild, für die schwachen Stufen (danach aufrufen)
#   kraut     Atlas mit Blumen, Ähren, Klee, Strandgras, Lavendel, Laub und Zweigen (webp mit Alpha)
#
# Aufruf: blender --background --factory-startup --python blender/wiese.py -- gras weg [px=1024] [proben=64]
#
# Je Kachel entstehen diff.jpg (Farbe samt weichem Schatten zwischen den Halmen) und nor.jpg, das hier anders belegt ist
# als sonst: Rot und Grün sind die Neigung, Blau ist die Höhe (boden.js mischt danach; nur das Pflaster hat ein
# gewöhnliches Relief). Alles wiederholt sich nahtlos, weil die Kachel in Blender ringsum noch acht Mal daneben liegt.
# Große Flecken innerhalb der Kachel werden herausgerechnet: Die malt das Spiel selbst (bodenkarte.js), sonst sähe man
# von oben das Karomuster.

import math
import os
import subprocess
import sys
import time

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import ROOT, TEX_DIR, _new_material, reset  # noqa: E402

ARG = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OPT = dict(a.split('=', 1) for a in ARG if '=' in a)
WAS = [a for a in ARG if '=' not in a] or ['gras', 'trocken', 'weg', 'pflaster', 'kraut']
PX = int(OPT.get('px', 1024))
PROBEN = int(OPT.get('proben', 64))
FEIN = '_fein' if PX > 1024 else ''
ROH = os.path.join(OPT.get('roh', os.path.join(ROOT, 'blender', 'preview')), 'wiese')
os.makedirs(ROH, exist_ok=True)
LUM = np.array([0.2126, 0.7152, 0.0722])


# ---------- Netze ----------

def netz(name, co, ecken, col, material):
    """Netz aus numpy-Feldern: Ecken (n x 3), Flächen (m x 3 oder 4), Farbe je Ecke (linear)"""
    me = bpy.data.meshes.new(name)
    n, (m, k) = len(co), ecken.shape
    me.vertices.add(n)
    me.vertices.foreach_set('co', co.astype(np.float32).ravel())
    me.loops.add(m * k)
    me.loops.foreach_set('vertex_index', ecken.astype(np.int32).ravel())
    me.polygons.add(m)
    me.polygons.foreach_set('loop_start', np.arange(0, m * k, k, dtype=np.int32))
    me.update(calc_edges=True)
    me.shade_smooth()
    rgba = np.ones((n, 4), np.float32)
    rgba[:, :3] = col
    me.color_attributes.new('Farbe', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', rgba.ravel())
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def stoff(name, durch=0.0):
    """matt in der Farbe der Ecken; durch: wie viel Licht durch das Blatt kommt"""
    m = _new_material(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    att = nt.nodes.new('ShaderNodeAttribute')
    att.attribute_name = 'Farbe'
    d = nt.nodes.new('ShaderNodeBsdfDiffuse')
    nt.links.new(att.outputs['Color'], d.inputs['Color'])
    if durch <= 0:
        nt.links.new(d.outputs[0], out.inputs['Surface'])
        return m
    t = nt.nodes.new('ShaderNodeBsdfTranslucent')
    nt.links.new(att.outputs['Color'], t.inputs['Color'])
    mix = nt.nodes.new('ShaderNodeMixShader')
    mix.inputs[0].default_value = durch
    nt.links.new(d.outputs[0], mix.inputs[1])
    nt.links.new(t.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m


def halme(rng, x, y, laenge, breite, weit, hoch, azimut, unten, oben, z0=0.0, teile=3, dreh=0.6, spitz=0.75):
    """
    Halme als gebogene Streifen: Fuß (x, y), Länge, Breite, weit: wie weit die Spitze waagerecht reicht (Anteil der
    Länge), hoch: wie hoch sie kommt, Farben am Fuß und an der Spitze (n x 3)
    """
    n = len(x)
    t = np.linspace(0, 1, teile + 1)[None, :]
    r = (laenge * weit)[:, None] * t ** 1.55
    z = z0 + (laenge * hoch)[:, None] * (t - 0.32 * t * t) / 0.68
    a = azimut[:, None] + (rng.uniform(-dreh, dreh, n))[:, None] * t
    cx, cy = x[:, None] + np.cos(a) * r, y[:, None] + np.sin(a) * r
    w = breite[:, None] * 0.5 * np.clip(1.02 - t ** 1.7, 0.03, 1) ** spitz * (0.75 + 1.2 * t * (1 - t))
    b = azimut + np.pi / 2 + rng.uniform(-0.5, 0.5, n)
    dx, dy = np.cos(b)[:, None] * w, np.sin(b)[:, None] * w
    kipp = w * rng.uniform(-0.7, 0.7, n)[:, None]
    co = np.stack([np.stack([cx - dx, cy - dy, z - kipp], -1), np.stack([cx + dx, cy + dy, z + kipp], -1)], 2).reshape(-1, 3)
    f = (0.25 + 0.75 * t)[..., None]
    col = np.repeat(unten[:, None, :] * (1 - f) + oben[:, None, :] * f, 2, axis=1).reshape(-1, 3)
    i = (np.arange(n)[:, None] * (teile + 1) * 2 + np.arange(teile)[None, :] * 2).ravel()
    return co, np.stack([i, i + 1, i + 3, i + 2], -1), col


def kugelnetz(fein):
    """grobe Kugel aus einem Ikosaeder, fein: einmal geteilt (42 statt 12 Ecken)"""
    p = (1 + 5 ** 0.5) / 2
    v = [(-1, p, 0), (1, p, 0), (-1, -p, 0), (1, -p, 0), (0, -1, p), (0, 1, p), (0, -1, -p), (0, 1, -p), (p, 0, -1), (p, 0, 1), (-p, 0, -1), (-p, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    v = [np.array(q) / np.linalg.norm(q) for q in v]
    if not fein:
        return np.array(v), np.array(f)
    cache, out = {}, []

    def mitte(a, b):
        k = (min(a, b), max(a, b))
        if k not in cache:
            m = v[a] + v[b]
            v.append(m / np.linalg.norm(m))
            cache[k] = len(v) - 1
        return cache[k]
    for a, b, c in f:
        ab, bc, ca = mitte(a, b), mitte(b, c), mitte(c, a)
        out += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
    return np.array(v), np.array(out)


def steine(rng, x, y, r, z, col, flach=(0.45, 0.8), streck=(0.7, 1.35), fein=False):
    """Kiesel: verbeulte, gedrehte Kugeln, halb im Boden; r Halbmesser, z Höhe des Bodens"""
    v, f = kugelnetz(fein)
    n, k = len(x), len(v)
    beule = 1 + 0.16 * np.sin(v @ rng.normal(0, 2.2, (3, n)) + rng.uniform(0, 6.28, n)).T
    p = v[None] * beule[..., None]
    p = p * np.stack([rng.uniform(*streck, n), rng.uniform(*streck, n), rng.uniform(*flach, n)], -1)[:, None, :] * r[:, None, None]
    a = rng.uniform(0, 6.28, n)
    c, s = np.cos(a)[:, None], np.sin(a)[:, None]
    co = np.stack([x[:, None] + p[..., 0] * c - p[..., 1] * s, y[:, None] + p[..., 0] * s + p[..., 1] * c, z[:, None] + p[..., 2] + (r * 0.12)[:, None]], -1)
    farbe = np.repeat(col[:, None, :], k, 1) * (0.92 + 0.16 * rng.random((n, k, 1)))
    return co.reshape(-1, 3), (f[None] + (np.arange(n) * k)[:, None, None]).reshape(-1, 3), farbe.reshape(-1, 3)


# ---------- kachelbares Rauschen ----------

def rausch(n, cut, falloff, seed, tief=0):
    """weißes Rauschen im Frequenzraum gefiltert (1/f^falloff), Mittel 0, Streuung 1; tief: Schwingungen darunter weglassen"""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(n) * n
    k = np.sqrt(f[None, :] ** 2 + f[:, None] ** 2)
    k[0, 0] = 1
    amp = np.exp(-(k / cut) ** 2) / k ** falloff
    amp[k < tief] = 0
    amp[0, 0] = 0
    o = np.real(np.fft.ifft2((r.normal(size=(n, n)) + 1j * r.normal(size=(n, n))) * amp))
    return (o - o.mean()) / o.std()


def weichz(img, takt):
    """kachelbarer Weichzeichner: lässt etwa takt Schwingungen je Kachel übrig"""
    s = img.shape[0] / (2 * np.pi * takt)
    f, g = np.fft.fftfreq(img.shape[0]), np.fft.fftfreq(img.shape[1])
    q = np.exp(-2 * (np.pi * s) ** 2 * (f[:, None] ** 2 + g[None, :] ** 2))
    if img.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(img) * q))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(img[..., c]) * q)) for c in range(img.shape[2])], -1)


def lies(feld, x, y, S):
    """Feld (n x n über die Kachel S) an Stellen x, y"""
    n = feld.shape[0]
    return feld[(np.floor(y / S * n).astype(int)) % n, (np.floor(x / S * n).astype(int)) % n]


def erdboden(S, n, hoehe, farbe, material):
    """Bodenfläche als Raster über die ganze Kachel (Zeile = y)"""
    g = np.arange(n + 1) / n * S
    x, y = np.meshgrid(g, g)
    h = np.pad(hoehe, ((0, 1), (0, 1)), mode='wrap')
    c = np.pad(farbe, ((0, 1), (0, 1), (0, 0)), mode='wrap')
    co = np.stack([x, y, h], -1).reshape(-1, 3)
    i = (np.arange(n)[:, None] * (n + 1) + np.arange(n)[None, :]).ravel()
    return netz('Erde', co, np.stack([i, i + 1, i + n + 2, i + n + 1], -1), c.reshape(-1, 3), material)


# ---------- Rendern ----------

def szene(px, proben, breit, mitte, oben=1.0, unten=1.0):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = proben
    sc.cycles.max_bounces = 5
    sc.cycles.diffuse_bounces = 4
    sc.cycles.use_denoising = True
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 6
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '16'
    w = bpy.data.worlds.new('Himmel')
    sc.world = w
    if w.node_tree is None:
        w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    bg, out = nt.nodes.new('ShaderNodeBackground'), nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(bg.outputs[0], out.inputs[0])
    if oben != unten:
        # von oben heller als von unten: Pflanzen von der Seite bekommen so eine weiche Form
        geo, sep = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeSeparateXYZ')
        ran = nt.nodes.new('ShaderNodeMapRange')
        nt.links.new(geo.outputs['Incoming'], sep.inputs[0])
        nt.links.new(sep.outputs['Z'], ran.inputs['Value'])
        ran.inputs['From Min'].default_value, ran.inputs['From Max'].default_value = 1, -1
        ran.inputs['To Min'].default_value, ran.inputs['To Max'].default_value = unten, oben
        nt.links.new(ran.outputs[0], bg.inputs['Strength'])
        bg.inputs[0].default_value = (1, 1, 1, 1)
    else:
        bg.inputs[0].default_value = (oben, oben, oben, 1)
    cd = bpy.data.cameras.new('Kamera')
    cd.type = 'ORTHO'
    cd.ortho_scale = breit
    cam = bpy.data.objects.new('Kamera', cd)
    cam.location = mitte
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc, cam


def rendern(name):
    t0 = time.time()
    p = os.path.join(ROH, name + '.exr')
    bpy.context.scene.render.filepath = p
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(p)
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    os.remove(p)
    print(f'GERENDERT {name} {time.time() - t0:.0f} s')
    # oberste Zeile zuerst, wie in einer Bilddatei
    return a.reshape(h, w, 4)[::-1].astype(np.float64)


def lagestoff(z0, z1):
    """statt Licht: Neigung (rot, grün) und Höhe (blau) als Farbe"""
    m = _new_material('Lage')
    nt = m.node_tree
    nt.nodes.clear()
    neu, link = nt.nodes.new, nt.links.new
    geo, sn, sp = neu('ShaderNodeNewGeometry'), neu('ShaderNodeSeparateXYZ'), neu('ShaderNodeSeparateXYZ')
    link(geo.outputs['Normal'], sn.inputs[0])
    link(geo.outputs['Position'], sp.inputs[0])
    kom = neu('ShaderNodeCombineXYZ')
    for k, (src, a, b) in enumerate([(sn.outputs['X'], 0.5, 0.5), (sn.outputs['Y'], 0.5, 0.5), (sp.outputs['Z'], 1 / (z1 - z0), -z0 / (z1 - z0))]):
        mu = neu('ShaderNodeMath')
        mu.operation = 'MULTIPLY_ADD'
        link(src, mu.inputs[0])
        mu.inputs[1].default_value, mu.inputs[2].default_value = a, b
        link(mu.outputs[0], kom.inputs[k])
    em, out = neu('ShaderNodeEmission'), neu('ShaderNodeOutputMaterial')
    link(kom.outputs[0], em.inputs['Color'])
    link(em.outputs[0], out.inputs['Surface'])
    return m


def kachel(name, S, teile, z0, z1):
    """Kachel von oben: Farbe mit Himmelslicht, danach Neigung und Höhe"""
    sc, _ = szene(PX, PROBEN, S, (S / 2, S / 2, 3))
    for ob in teile:
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                if i or j:
                    k = bpy.data.objects.new(ob.name + '_K', ob.data)
                    k.location = (i * S, j * S, 0)
                    sc.collection.objects.link(k)
    farbe = rendern(name + '_farbe')[..., :3]
    bpy.context.view_layer.material_override = lagestoff(z0, z1)
    sc.cycles.use_denoising = False
    sc.cycles.samples = 12
    sc.cycles.max_bounces = 0
    lage = rendern(name + '_lage')[..., :3]
    bpy.context.view_layer.material_override = None
    return farbe, lage


def eben(farbe, weg=0.92, takt=5, hell=0.2):
    """große Flecken innerhalb der Kachel herausrechnen, Helligkeit auf ein mittleres Grau bringen"""
    tief = weichz(farbe, takt)
    mittel = farbe.mean((0, 1))
    farbe = farbe * (mittel / np.maximum(1e-3, tief * weg + mittel * (1 - weg)))
    return farbe * (hell / (farbe @ LUM).mean())


def srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v < 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def speichern(img, ordner, name, q, voll=False):
    """img: Zeile 0 oben, Werte 0 bis 1; voll: Farbe ohne Verkleinerung (nötig für die Neigung)"""
    d = os.path.join(TEX_DIR, ordner)
    os.makedirs(d, exist_ok=True)
    raw = os.path.join(ROH, 'roh.rgb')
    np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8).tofile(raw)
    p = os.path.join(d, name + '.jpg')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{img.shape[1]}x{img.shape[0]}', '-i', raw,
                    '-pix_fmt', 'yuvj444p' if voll else 'yuvj420p', '-q:v', str(q), p], check=True)
    os.remove(raw)
    print(f'TEXTUR {ordner}/{name}.jpg {os.path.getsize(p) / 1024:.0f} KB')


def ablegen(name, farbe, lage, takt=5, q=(5, 6), kontrast=1.0, korn=0.0):
    f = eben(farbe, takt=takt)
    if korn:
        f *= (1 + korn * rausch(f.shape[0], f.shape[0] * 0.42, 0.15, 7))[..., None]
    if kontrast != 1:
        f = f.mean((0, 1)) * (np.maximum(f, 0) / f.mean((0, 1))) ** kontrast
        f *= 0.2 / (f @ LUM).mean()
    n = (lage[..., :2] - 0.5) * 2
    n -= n.mean((0, 1))
    h = lage[..., 2]
    h = h - weichz(h, takt) * 0.8
    lo, hi = np.percentile(h, [1, 99])
    h = np.clip((h - lo) / (hi - lo), 0, 1)
    speichern(srgb(f), name, 'diff' + FEIN, q[0])
    speichern(np.dstack([n * 0.5 + 0.5, h]), name, 'nor' + FEIN, q[1], True)
    if not FEIN:
        # der Lader erwartet drei Dateien je Ordner; die dritte braucht dieser Boden nicht
        speichern(np.full((8, 8, 3), [1, 0.95, 0]), name, 'arm', 5)
    print(f'{name}: Mittel {np.round(srgb(f.mean((0, 1))), 3)}, Neigung {np.abs(n).mean():.3f}')


# ---------- Farben (linear) ----------

GRUEN = np.array([[0.075, 0.125, 0.030], [0.105, 0.155, 0.040], [0.145, 0.185, 0.055], [0.175, 0.195, 0.075], [0.09, 0.13, 0.045]])
STROH = np.array([[0.42, 0.33, 0.16], [0.52, 0.43, 0.24], [0.33, 0.26, 0.12], [0.46, 0.40, 0.22]])
ERDE = np.array([0.27, 0.175, 0.10])
KIES = np.array([[0.52, 0.46, 0.38], [0.42, 0.36, 0.29], [0.60, 0.55, 0.47], [0.36, 0.30, 0.24], [0.50, 0.40, 0.29], [0.44, 0.42, 0.39]])


def waehle(rng, tab, n, streu=0.16):
    return tab[rng.integers(0, len(tab), n)] * rng.uniform(1 - streu, 1 + streu, (n, 1))


def klee(rng, x, y, z, r):
    """dreiteilige Kleeblätter von oben: je Blättchen ein Herz mit hellem Bogen"""
    n = len(x)
    um = np.array([[1.0 - 0.18 * (1 - abs(q)) - 0.55 * abs(q) ** 3, q * 0.58] for q in np.linspace(-1, 1, 7)])
    lok = np.vstack([[[0.04, 0]], um * 0.62, um])
    dre = [(0, 1 + i, 2 + i) for i in range(6)]
    for i in range(6):
        dre += [(1 + i, 8 + i, 9 + i), (1 + i, 9 + i, 2 + i)]
    dre = np.array(dre)
    k = len(lok)
    a0 = rng.uniform(0, 6.28, n)
    co, col, ec = [], [], []
    basis = waehle(rng, np.array([[0.065, 0.125, 0.035], [0.085, 0.15, 0.045], [0.055, 0.105, 0.03]]), n, 0.12)
    neig = rng.normal(0, 0.28, (n, 2))
    f = np.ones((k, 1))
    f[1:8] = 1.75
    f[0] = 0.8
    for t in range(3):
        a = a0 + t * 2.094 + rng.normal(0, 0.1, n)
        c, s = np.cos(a)[:, None], np.sin(a)[:, None]
        l, q = lok[None, :, 0] * r[:, None], lok[None, :, 1] * r[:, None]
        px, py = l * c - q * s, l * s + q * c
        pz = z[:, None] + px * neig[:, :1] + py * neig[:, 1:] - 0.10 * np.abs(q) + 0.12 * l
        co.append(np.stack([x[:, None] + px, y[:, None] + py, pz], -1).reshape(-1, 3))
        col.append((basis[:, None] * f[None]).reshape(-1, 3))
        ec.append((dre[None] + (np.arange(n) * k)[:, None, None]).reshape(-1, 3) + t * n * k)
    return np.vstack(co), np.vstack(ec), np.vstack(col)


# ---------- Kacheln ----------

def gras():
    S = 2.4
    rng = np.random.default_rng(31)
    blatt, erd = stoff('Halm', 0.3), stoff('Boden')
    N = 192
    teile = [erdboden(S, N, rausch(N, 40, 0.8, 1) * 0.004, np.array([0.085, 0.066, 0.04])[None, None] * (1 + 0.15 * rausch(N, 90, 0.4, 2))[..., None], erd)]
    # Klee wächst in Nestern, dort stehen weniger Halme
    nest = rausch(N, 14, 1.0, 5, 3)
    M = 92000
    x, y = rng.uniform(0, S, M), rng.uniform(0, S, M)
    halten = rng.random(M) > np.clip((lies(nest, x, y, S) - 0.8) * 0.9, 0, 0.75)
    x, y = x[halten], y[halten]
    M = len(x)
    # in Büscheln: Halme desselben Büschels neigen sich voneinander weg
    B = 4200
    bx, by = rng.uniform(0, S, B), rng.uniform(0, S, B)
    wer = rng.integers(0, B, M)
    im = rng.random(M) < 0.55
    ab = rng.normal(0, 0.022, (M, 2))
    x, y = np.where(im, bx[wer] + ab[:, 0], x), np.where(im, by[wer] + ab[:, 1], y)
    az = np.where(im, np.arctan2(ab[:, 1], ab[:, 0]) + rng.normal(0, 0.5, M), rng.uniform(0, 6.28, M))
    trocken_ = rng.random(M) < 0.17 + 0.06 * lies(rausch(N, 30, 0.6, 9, 4), x, y, S)
    ob = np.where(trocken_[:, None], waehle(rng, STROH, M), waehle(rng, GRUEN, M, 0.22) * rng.uniform(0.85, 1.25, (M, 1)))
    un = ob * np.where(trocken_, 0.75, 0.6)[:, None] * np.array([1.05, 1.0, 0.95])
    weit = rng.uniform(0.35, 0.98, M)
    hoch = np.sqrt(np.clip(1 - weit ** 2, 0.02, 1)) * 0.75 + 0.05
    co, ec, col = halme(rng, x, y, rng.gamma(9, 0.0098, M), rng.uniform(0.0029, 0.0056, M), weit, hoch, az, un, ob)
    teile.append(netz('Halme', co, ec, col, blatt))
    K = 8000
    x, y = rng.uniform(0, S, K), rng.uniform(0, S, K)
    da = rng.random(K) < np.clip((lies(nest, x, y, S) - 0.7) * 0.8, 0.01, 0.9)
    x, y = x[da], y[da]
    co, ec, col = klee(rng, x, y, rng.uniform(0.03, 0.065, len(x)), rng.uniform(0.009, 0.0155, len(x)))
    teile.append(netz('Klee', co, ec, col, blatt))
    # Blattrosetten (Wegerich, Löwenzahn): breite, flache Blätter
    R, je = 30, 8
    rx, ry = rng.uniform(0, S, R), rng.uniform(0, S, R)
    a = (np.arange(je)[None] / je * 6.283 + rng.uniform(0, 6.28, R)[:, None] + rng.normal(0, 0.2, (R, je))).ravel()
    n = R * je
    c = waehle(rng, np.array([[0.09, 0.15, 0.045], [0.12, 0.17, 0.055]]), n, 0.12)
    co, ec, col = halme(rng, np.repeat(rx, je), np.repeat(ry, je), rng.uniform(0.045, 0.085, n), rng.uniform(0.011, 0.018, n),
                        np.full(n, 0.95), np.full(n, 0.3), a, c * 0.75, c, z0=0.018, teile=6, dreh=0.2, spitz=0.5)
    teile.append(netz('Rosetten', co, ec, col, blatt))
    farbe, lage = kachel('gras', S, teile, -0.01, 0.10)
    ablegen('gras', farbe, lage, q=(6, 9))


def erde_farbe(N, seed, basis):
    """Erde: fleckig, mit hellen, trockenen Krusten"""
    a, b, c = rausch(N, 60, 0.9, seed, 3), rausch(N, 200, 0.4, seed + 1), rausch(N, 24, 0.8, seed + 2, 3)
    f = basis[None, None] * (1 + 0.13 * a + 0.09 * b)[..., None]
    k = np.clip(0.5 + 0.4 * c, 0, 1)[..., None]
    return np.clip(f * (1 - 0.35 * k) + np.array([0.40, 0.30, 0.19]) * 0.35 * k * (1 + 0.1 * b)[..., None], 0.02, 1)


def trocken():
    S = 2.4
    rng = np.random.default_rng(77)
    blatt, erd, st = stoff('Halm', 0.2), stoff('Boden'), stoff('Stein')
    N = 512
    h = rausch(N, 60, 1.1, 21, 3) * 0.004 + rausch(N, 240, 0.6, 22) * 0.0012
    teile = [erdboden(S, N, h, erde_farbe(N, 23, ERDE), erd)]
    dicht = rausch(N, 16, 0.9, 25, 3)
    # umgefallenes, ausgeblichenes Gras liegt kreuz und quer, dazwischen stehen noch kurze Büschel
    M = 62000
    x, y = rng.uniform(0, S, M), rng.uniform(0, S, M)
    da = rng.random(M) < np.clip(0.5 + 0.35 * lies(dicht, x, y, S), 0.08, 1)
    x, y = x[da], y[da]
    M = len(x)
    ob = waehle(rng, STROH, M, 0.2) * np.where(rng.random(M) < 0.3, 0.7, 1.0)[:, None]
    co, ec, col = halme(rng, x, y, rng.gamma(7, 0.0115, M), rng.uniform(0.0028, 0.005, M), np.full(M, 0.97), rng.uniform(0.02, 0.12, M), rng.uniform(0, 6.28, M), ob * 0.8, ob, z0=0.004)
    teile.append(netz('Stroh', co, ec, col, blatt))
    B, je = 900, 22
    bx, by = rng.uniform(0, S, B), rng.uniform(0, S, B)
    da = rng.random(B) < np.clip(0.45 + 0.4 * lies(dicht, bx, by, S), 0.05, 1)
    bx, by = bx[da], by[da]
    n = len(bx) * je
    ab = rng.normal(0, 0.012, (n, 2))
    ob = np.where((rng.random(n) < 0.42)[:, None], waehle(rng, GRUEN, n), waehle(rng, STROH, n))
    weit = rng.uniform(0.45, 0.98, n)
    co, ec, col = halme(rng, np.repeat(bx, je) + ab[:, 0], np.repeat(by, je) + ab[:, 1], rng.gamma(9, 0.0075, n), rng.uniform(0.0026, 0.0042, n),
                        weit, np.sqrt(1 - weit ** 2) * 0.7 + 0.05, np.arctan2(ab[:, 1], ab[:, 0]) + rng.normal(0, 0.45, n), ob * 0.6, ob)
    teile.append(netz('Bueschel', co, ec, col, blatt))
    K = 1500
    x, y = rng.uniform(0, S, K), rng.uniform(0, S, K)
    r = np.clip(0.0022 * (1 - rng.random(K)) ** -0.5, 0.0022, 0.014)
    co, ec, col = steine(rng, x, y, r, lies(h, x, y, S), waehle(rng, KIES, K, 0.12) * 0.85, fein=True)
    teile.append(netz('Kiesel', co, ec, col, st))
    farbe, lage = kachel('trocken', S, teile, -0.015, 0.075)
    ablegen('trocken', farbe, lage, q=(6, 9), korn=0.03)


def weg():
    S = 2.4
    rng = np.random.default_rng(55)
    erd, st, blatt = stoff('Boden'), stoff('Stein'), stoff('Halm', 0.15)
    N = 640
    # festgefahren: flach, mit feiner Körnung und einzelnen flachen Rissen
    riss = np.abs(rausch(N, 26, 0.9, 41, 3))
    h = rausch(N, 50, 1.2, 42, 3) * 0.0028 + rausch(N, 290, 0.35, 43) * 0.0009 - 0.0009 * np.exp(-(riss / 0.035) ** 2)
    f = np.array([0.40, 0.315, 0.215])[None, None] * (1 + 0.09 * rausch(N, 70, 0.8, 44, 3) + 0.10 * rausch(N, 290, 0.2, 45))[..., None]
    f = f * (1 - 0.07 * np.exp(-(riss / 0.045) ** 2))[..., None]
    teile = [erdboden(S, N, h, np.clip(f, 0.03, 1), erd)]
    dicht = rausch(N, 20, 0.7, 46, 4)
    for K, r0, fein in ((34000, 0.0019, False), (3400, 0.0044, True)):
        x, y = rng.uniform(0, S, K), rng.uniform(0, S, K)
        r = np.clip(r0 * (1 - rng.random(K)) ** -0.45, r0, 0.0055 if not fein else 0.018)
        da = rng.random(K) < np.clip(0.45 + 0.35 * lies(dicht, x, y, S), 0.05, 1)
        x, y, r = x[da], y[da], r[da]
        co, ec, col = steine(rng, x, y, r, lies(h, x, y, S) - r * 0.05, waehle(rng, KIES, len(x), 0.16) * 0.92, fein=fein)
        teile.append(netz('Kies', co, ec, col, st))
    M = 380
    ob = waehle(rng, STROH, M)
    co, ec, col = halme(rng, rng.uniform(0, S, M), rng.uniform(0, S, M), rng.uniform(0.02, 0.09, M), rng.uniform(0.002, 0.0032, M), np.full(M, 0.98), np.full(M, 0.03),
                        rng.uniform(0, 6.28, M), ob * 0.9, ob, z0=0.004)
    teile.append(netz('Halme', co, ec, col, blatt))
    farbe, lage = kachel('weg', S, teile, -0.012, 0.018)
    ablegen('weg', farbe, lage, q=(5, 8), kontrast=1.1, korn=0.05)


def pflaster():
    S = 4.0
    rng = np.random.default_rng(92)
    st, erd, blatt, moos = stoff('Stein'), stoff('Boden'), stoff('Halm', 0.25), stoff('Moos')
    N = 1024
    fein, mittel = rausch(N, 220, 0.5, 61), rausch(N, 40, 1.0, 62, 2)
    # Platten von 25 cm bis 1 m auf einem Raster, über den Rand der Kachel hinweg gelegt: keine langen geraden Fugen.
    # Erst ein paar große irgendwohin, dann der Reihe nach auffüllen
    F, feld = 16, S / 16
    frei = np.ones((F, F), bool)
    form = [(3, 2, 5), (2, 3, 4), (3, 3, 2.5), (2, 2, 5), (4, 2, 2), (2, 4, 1.5), (4, 3, 1), (2, 1, 2.5), (1, 2, 2), (3, 1, 0.8), (1, 1, 0.8)]
    platten = []

    def lege(j, i, moegl):
        gew = np.array([q[2] for q in moegl], float)
        for n in rng.choice(len(moegl), len(moegl), replace=False, p=gew / gew.sum()):
            w, h = moegl[n][:2]
            wo = np.ix_((j + np.arange(h)) % F, (i + np.arange(w)) % F)
            if frei[wo].all():
                frei[wo] = False
                platten.append((i * feld, j * feld, w * feld, h * feld))
                return
    for _ in range(26):
        j, i = rng.integers(0, F, 2)
        if frei[j, i]:
            lege(j, i, form[:7])
    for j in range(F):
        for i in range(F):
            if frei[j, i]:
                lege(j, i, form)
    # von Hand gelegt: das ganze Raster ist sanft verzogen
    vx, vy = rausch(N, 5, 0.6, 71, 1) * 0.024, rausch(N, 5, 0.6, 72, 1) * 0.024

    def verzug(x, y):
        return x + lies(vx, x, y, S), y + lies(vy, x, y, S)
    G = 72
    u = np.linspace(-1, 1, G)
    # am Rand engere Reihen, damit die Kante rund wird
    u = np.sign(u) * (1 - (1 - np.abs(u)) ** 1.4)
    U, V = np.meshgrid(u, u)
    co, ec, col, nr = [], [], [], []
    ton = np.array([[0.40, 0.362, 0.297], [0.42, 0.385, 0.325], [0.38, 0.34, 0.275], [0.41, 0.37, 0.295], [0.39, 0.367, 0.325]])
    for k, (x0, y0, w, b) in enumerate(platten):
        fuge = rng.uniform(0.006, 0.013)
        hx, hy = w / 2 - fuge, b / 2 - fuge
        rund = rng.uniform(0.06, 0.16)
        X = U * (1 - rund * V ** 8 * 0.6) * hx
        Y = V * (1 - rund * U ** 8 * 0.6) * hy
        # ausgebrochene Ecken, wellige Kanten
        for sx in (-1, 1):
            for sy in (-1, 1):
                if rng.random() < 0.3:
                    a = np.clip((sx * U + sy * V - 1.45) / 0.55, 0, 1) * rng.uniform(0.01, 0.045)
                    X, Y = X - sx * a, Y - sy * a
        ph = rng.uniform(0, 6.28, 6)
        X += (0.005 * np.sin(V * 3.1 + ph[0]) + 0.003 * np.sin(V * 11 + ph[1]) + 0.0015 * np.sin(V * 27 + ph[4])) * np.abs(U)
        Y += (0.005 * np.sin(U * 3.3 + ph[2]) + 0.003 * np.sin(U * 12 + ph[3]) + 0.0015 * np.sin(U * 25 + ph[5])) * np.abs(V)
        dreh = rng.normal(0, 0.012)
        X, Y = X - Y * dreh + x0 + w / 2, Y + X * dreh + y0 + b / 2
        rand = np.minimum((1 - np.abs(U)) * hx, (1 - np.abs(V)) * hy)
        # abgetretene Kanten: breit gerundet, in der Mitte leicht ausgelaufen
        kante = np.clip(rand / 0.026, 0, 1)
        z = 0.022 * np.sqrt(np.clip(1 - (1 - kante) ** 2.2, 0, 1)) - 0.012
        z += rng.uniform(-0.003, 0.003) + rng.normal(0, 0.003) * U + rng.normal(0, 0.003) * V
        z -= 0.0028 * np.clip(1 - U ** 2 - V ** 2, 0, 1) * rng.random()
        z += 0.0019 * lies(mittel, X, Y, S) + 0.0006 * lies(fein, X, Y, S)
        # kleine Löcher im Kalk
        z -= 0.004 * np.clip(lies(fein, X + 0.7, Y + 0.3, S) - 1.5, 0, 1)
        F_ = (ton[rng.integers(0, len(ton))] * rng.uniform(0.95, 1.05))[None, None] * (1 + 0.07 * lies(mittel, X, Y, S) + 0.05 * lies(fein, X, Y, S))[..., None]
        # am Rand sammelt sich Schmutz
        F_ = F_ * (1 - (0.38 * (1 - np.clip(rand / 0.04, 0, 1)))[..., None] * np.array([1.0, 0.88, 1.05]))
        X, Y = verzug(X, Y)
        i = (np.arange(G - 1)[:, None] * G + np.arange(G - 1)[None, :]).ravel() + k * G * G
        co.append(np.stack([X, Y, z], -1).reshape(-1, 3))
        col.append(F_.reshape(-1, 3))
        nr.append(np.full(G * G, (k + 1) / 256))
        ec.append(np.stack([i, i + 1, i + G + 1, i + G], -1))
    stein = netz('Platten', np.vstack(co), np.vstack(ec), np.clip(np.vstack(col), 0.02, 1), st)
    zahl = np.concatenate(nr)
    stein.data.color_attributes.new('Nr', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.repeat(zahl[:, None], 4, 1).astype(np.float32).ravel())
    n = 400
    teile = [stein, erdboden(S, n, rausch(n, 80, 0.8, 65) * 0.0015 - 0.006, erde_farbe(n, 66, np.array([0.21, 0.165, 0.11])), erd)]
    # Moos und Gräser nur in den Fugen, mal mehr und mal weniger; ein wenig wächst über die Kanten
    M = 200000
    x, y = rng.uniform(0, S, M), rng.uniform(0, S, M)
    ab = np.full(M, 9.0)
    for x0, y0, w, b in platten:
        for ox in (0, -S):
            for oy in (0, -S):
                innen = np.maximum(np.abs(x - (x0 + ox + w / 2)) - w / 2, np.abs(y - (y0 + oy + b / 2)) - b / 2)
                ab = np.minimum(ab, np.where(innen < 0, -innen, 9))
    viel = np.clip(0.42 + 0.5 * lies(rausch(n, 9, 0.8, 67, 1), x, y, S), 0, 1)
    da = (ab < 0.006 + 0.016 * viel) & (rng.random(M) < viel)
    x, y, viel = x[da], y[da], viel[da]
    x, y = verzug(x, y)
    K = len(x)
    gr = waehle(rng, np.array([[0.085, 0.125, 0.035], [0.12, 0.145, 0.045], [0.065, 0.095, 0.030], [0.14, 0.13, 0.055]]), K, 0.2)
    teile.append(netz('Moos', *steine(rng, x, y, rng.uniform(0.003, 0.0075, K), np.full(K, -0.004), gr, (0.7, 1.1)), moos))
    P = min(K, 7000)
    wahl = rng.permutation(K)[:P]
    ob = np.where((rng.random(P) < 0.25)[:, None], waehle(rng, STROH, P), waehle(rng, GRUEN, P))
    teile.append(netz('Halme', *halme(rng, x[wahl], y[wahl], rng.gamma(4, 0.0085, P), rng.uniform(0.0022, 0.004, P), np.full(P, 0.8), np.full(P, 0.5), rng.uniform(0, 6.28, P),
                                      ob * 0.6, ob, z0=0.0), blatt))
    farbe, lage = kachel('pflaster', S, teile, -0.012, 0.022)
    n2 = (lage[..., :2] - 0.5) * 2
    n2 -= n2.mean((0, 1))

    # noch einmal ohne Licht: welche Platte liegt an welchem Bildpunkt, und aus welcher Nachbarkachel kommt sie
    m = _new_material('Nummer')
    nt = m.node_tree
    nt.nodes.clear()
    neu, link = nt.nodes.new, nt.links.new
    att, ort, sa, so, kom, em, out = (neu(q) for q in ('ShaderNodeAttribute', 'ShaderNodeObjectInfo', 'ShaderNodeSeparateXYZ', 'ShaderNodeSeparateXYZ', 'ShaderNodeCombineXYZ', 'ShaderNodeEmission', 'ShaderNodeOutputMaterial'))
    att.attribute_name = 'Nr'
    link(att.outputs['Color'], sa.inputs[0])
    link(ort.outputs['Location'], so.inputs[0])
    link(sa.outputs['X'], kom.inputs[0])
    for k, a in ((1, 'X'), (2, 'Y')):
        mu = neu('ShaderNodeMath')
        mu.operation = 'MULTIPLY_ADD'
        mu.inputs[1].default_value, mu.inputs[2].default_value = 1 / (4 * S), 0.5
        link(so.outputs[a], mu.inputs[0])
        link(mu.outputs[0], kom.inputs[k])
    link(kom.outputs[0], em.inputs['Color'])
    link(em.outputs[0], out.inputs['Surface'])
    leer = _new_material('Leer')
    leer.node_tree.nodes.clear()
    e2, o2 = leer.node_tree.nodes.new('ShaderNodeEmission'), leer.node_tree.nodes.new('ShaderNodeOutputMaterial')
    e2.inputs['Color'].default_value = (0, 0, 0, 1)
    leer.node_tree.links.new(e2.outputs[0], o2.inputs['Surface'])
    for ob in teile:
        ob.data.materials[0] = m if ob is stein else leer
    sc = bpy.context.scene
    sc.cycles.samples, sc.cycles.use_denoising = 1, False
    sc.cycles.pixel_filter_type, sc.cycles.filter_width = 'BOX', 0.01
    q = rendern('pflaster_nummer')[..., :3]
    num = np.round(q[..., 0] * 256).astype(int) - 1
    oi, oj = np.round((q[..., 1] - 0.5) * 4).astype(int), np.round((q[..., 2] - 0.5) * 4).astype(int)
    mitte = np.array([[(x0 + w / 2) / S, (y0 + b / 2) / S, min(1, max(w, b) / 2 + 0.02)] for x0, y0, w, b in platten])
    auf = num >= 0

    # Risse, Flechten und feines Korn im Stein direkt im Bild
    px = farbe.shape[0]
    gx, gy = np.meshgrid((np.arange(px) + 0.5) / px * S, (px - np.arange(px) - 0.5) / px * S)
    wob = lies(mittel, gx, gy, S) * 0.008 + lies(fein, gx, gy, S) * 0.0015
    for k in np.where(np.max([[w, b] for _, _, w, b in platten], 1) > 0.45)[0]:
        if rng.random() > 0.24:
            continue
        w = rng.uniform(0, 3.14)
        d = (gx - (mitte[k, 0] + oi) * S) * math.cos(w) + (gy - (mitte[k, 1] + oj) * S) * math.sin(w) + rng.uniform(-0.12, 0.12) + wob
        r = np.where(num == k, np.exp(-(d / 0.0024) ** 2), 0)
        farbe = farbe * (1 - 0.62 * r)[..., None]
        n2 = n2 + (d / 0.0024 * r * 0.5)[..., None] * np.array([math.cos(w), math.sin(w)])
    hellf = np.clip(rausch(px, 80, 0.8, 81, 8) - 1.25, 0, 1) * auf
    dunkel = np.clip(rausch(px, 110, 0.7, 82, 10) - 1.5, 0, 1) * auf
    farbe = farbe * (1 + 0.32 * hellf - 0.38 * dunkel + 0.05 * rausch(px, px * 0.42, 0.1, 64))[..., None]
    f = eben(farbe, 0.6, 2, 0.25)

    def halb(a):
        return a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, -1).mean((1, 3))
    if px == 2048:
        speichern(srgb(f), 'pflaster', 'diff_fein', 7)
        f, n2, lage = halb(f), halb(n2), halb(lage)
    speichern(srgb(f), 'pflaster', 'diff', 4)
    # Rot und Grün Neigung, Blau Höhe wie bei den anderen Böden; die dritte Datei erwartet nur der Lader
    speichern(np.dstack([n2 * 0.5 + 0.5, np.clip(lage[..., 2], 0, 1)]), 'pflaster', 'nor', 7, True)
    speichern(np.full((8, 8, 3), [1, 0.85, 0]), 'pflaster', 'arm', 5)

    # platten.png: Rot und Grün die Mitte der Platte (1/128 Kachel, 64 = linker bzw. unterer Rand dieser Kachel), Blau
    # der Halbmesser (127 = 1 m), dazu 128, wo wirklich Platte ist und nicht Fuge. Fugen bekommen die nächste Platte
    t = px // 512
    num, oi, oj, da = (a[t // 2::t, t // 2::t] for a in (num, oi, oj, auf))
    cx = np.round((mitte[num, 0] + oi + 0.5) * 128).astype(int)
    cy = np.round((mitte[num, 1] + oj + 0.5) * 128).astype(int)
    cr = np.round(mitte[num, 2] * 127).astype(int)
    voll = da.copy()
    for _ in range(24):
        if voll.all():
            break
        for ax, s, achse, plus in ((1, 1, 0, -128), (1, -1, 0, 128), (0, 1, 1, 128), (0, -1, 1, -128)):
            v = np.roll(voll, s, ax)
            c = [np.roll(a, s, ax).copy() for a in (cx, cy, cr)]
            kante = [slice(None), slice(None)]
            kante[ax] = 0 if s == 1 else -1
            c[achse][tuple(kante)] += plus
            hol = v & ~voll & (c[0] >= 0) & (c[0] < 256) & (c[1] >= 0) & (c[1] < 256)
            for a, b in zip((cx, cy, cr), c):
                a[hol] = b[hol]
            voll |= hol
    print('pflaster: Platten', len(platten), 'Moos', K, 'ohne Nummer', int((~voll).sum()), 'Fugen', round(float(1 - da.mean()), 3), 'Bereich', cx.min(), cx.max(), cy.min(), cy.max())
    roh = os.path.join(ROH, 'roh.rgb')
    np.clip(np.dstack([cx, cy, cr + 128 * da]), 0, 255).astype(np.uint8).tofile(roh)
    p = os.path.join(TEX_DIR, 'pflaster', 'platten.png')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '512x512', '-i', roh, p], check=True)
    os.remove(roh)
    print(f'PLATTEN {os.path.getsize(p) / 1024:.0f} KB')


def nah():
    """
    ein Bild für die schwachen Stufen: Rot Halme, Grün Kies (Helligkeit, 0,5 = mittel), Blau wie hoch die Büschel stehen.
    Das Relief ist schon ins Licht der Sonne gerechnet: Sie steht im Spiel fest (sonne=x,y,z), so braucht es dort keins
    """
    def lade(name):
        roh = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', os.path.join(TEX_DIR, name), '-vf', 'scale=1024:1024', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], check=True, capture_output=True).stdout
        return np.frombuffer(roh, np.uint8).reshape(1024, 1024, 3).astype(np.float64) / 255
    so = np.array([float(v) for v in OPT.get('sonne', '0.55,0.62,0.56').split(',')])

    def licht(n):
        nx, nu = n[..., 0] * 2 - 1, n[..., 1] * 2 - 1
        nz = np.sqrt(np.clip(1 - nx ** 2 - nu ** 2, 0.05, 1))
        return 0.35 + 0.65 * np.clip(nx * so[0] - nu * so[2] + nz * so[1], 0, None) / so[1]

    def hell(name, hoch):
        f = lade(name + '/diff.jpg')
        f = np.where(f < 0.04045, f / 12.92, ((f + 0.055) / 1.055) ** 2.4)
        v = ((f @ LUM) * licht(lade(name + '/nor.jpg'))) ** hoch
        return np.clip(v / v.mean() * 0.5, 0, 1)
    b = lade('trocken/nor.jpg')[..., 2]
    b = weichz(b, 90)
    b = np.clip(0.5 + (b - b.mean()) / b.std() * 0.24, 0, 1)
    speichern(np.dstack([hell('gras', 1.15), hell('weg', 1.1), b]), 'boden', 'nah', 7, True)


# ---------- Kräuter (Atlas) ----------

Z = 0.4          # Kantenlänge einer Zelle in Metern


class Topf:
    """sammelt Netze einer Pflanze und stellt sie in ihre Zelle (von vorn gesehen: x nach rechts, z nach oben)"""

    def __init__(self, rng):
        self.rng, self.co, self.ec, self.col, self.n = rng, [], [], [], 0

    def dazu(self, co, ec, col):
        # Dreiecke als Vierecke mit doppelter Ecke, damit alles in ein Netz passt
        self.ec.append((ec if ec.shape[1] == 3 else np.vstack([ec[:, [0, 1, 2]], ec[:, [0, 2, 3]]])) + self.n)
        self.co.append(co)
        self.col.append(np.broadcast_to(col, co.shape))
        self.n += len(co)

    def stiel(self, fuss, spitze, breite, unten, oben, bauch=0.0, teile=7, spitz=0.0):
        """flacher Streifen von fuss nach spitze, zur Kamera gedreht; bauch: seitliche Biegung"""
        t = np.linspace(0, 1, teile + 1)
        p = np.array(fuss, float)[None] * (1 - t)[:, None] + np.array(spitze, float)[None] * t[:, None]
        p[:, 0] += bauch * np.sin(t * np.pi)
        w = breite / 2 * ((1 - t ** 1.6) ** spitz if spitz else np.ones_like(t))
        q = np.gradient(p[:, [0, 2]], axis=0)
        q /= np.linalg.norm(q, axis=1)[:, None] + 1e-9
        s = np.stack([q[:, 1], np.zeros_like(t), -q[:, 0]], -1) * w[:, None]
        i = np.arange(teile) * 2
        f = t[:, None]
        self.dazu(np.stack([p - s, p + s], 1).reshape(-1, 3), np.stack([i, i + 1, i + 3, i + 2], -1), np.repeat(np.array(unten)[None] * (1 - f) + np.array(oben)[None] * f, 2, 0))
        return p

    def lappen(self, mitte, laengs, quer, l, b, woelb, innen, aussen, n=6, form=0.55):
        """gewölbtes Blatt oder Blütenblatt: beginnt in mitte, zeigt nach laengs"""
        mitte, laengs, quer = (np.array(v, float) for v in (mitte, laengs, quer))
        nor = np.cross(laengs, quer)
        s, t = np.meshgrid(np.linspace(0, 1, n), np.linspace(-1, 1, n))
        breit = b * np.sin(np.clip(s, 0.02, 0.98) ** form * np.pi * 0.86) ** 0.8
        p = mitte + laengs * (s * l)[..., None] + quer * (t * breit / 2)[..., None] + nor * (woelb * l * (s * s - 0.35 * t * t * s))[..., None]
        i = (np.arange(n - 1)[:, None] * n + np.arange(n - 1)[None, :]).ravel()
        f = (s ** 0.8)[..., None]
        self.dazu(p.reshape(-1, 3), np.stack([i, i + 1, i + n + 1, i + n], -1), (np.array(innen) * (1 - f) + np.array(aussen) * f).reshape(-1, 3))

    def kugeln(self, p, r, col, flach=(0.8, 1.2), streck=(0.8, 1.2)):
        p = np.array(p, float)
        n = len(p)
        self.dazu(*steine(self.rng, p[:, 0], p[:, 1], np.broadcast_to(r, n).astype(float), p[:, 2], np.broadcast_to(col, (n, 3)).astype(float), flach, streck))

    def bluete(self, m, blick, r, zahl, breite, woelb, innen, aussen, kern=None, kernr=0.0, form=0.55, lagen=1):
        """Blütenblätter ringsum, blick: Achse der Blüte"""
        blick = np.array(blick, float)
        blick /= np.linalg.norm(blick)
        a = np.cross(blick, [0.3, 0.1, 1.0])
        a /= np.linalg.norm(a)
        b = np.cross(blick, a)
        for lage in range(lagen):
            for k in range(zahl):
                w = (k + 0.5 * lage) / zahl * 6.283 + self.rng.normal(0, 0.08)
                l = a * math.cos(w) + b * math.sin(w)
                f = self.rng.uniform(0.85, 1.1)
                self.lappen(np.array(m) + l * kernr * 0.6 - blick * 0.001 * lage, l + blick * woelb * 0.6, np.cross(blick, l), r * self.rng.uniform(0.9, 1.05), breite, -woelb * 0.5,
                            np.array(innen) * f, np.array(aussen) * f, form=form)
        if kern is not None:
            self.kugeln([np.array(m) + blick * kernr * 0.25], kernr, kern, (0.6, 0.7), (1, 1))

    def fertig(self, name, zelle, material):
        co = np.vstack(self.co)
        # was über die Zelle hinausragt, weich hineinziehen, sonst wächst es ins Nachbarbild
        co[:, 0] = np.tanh(co[:, 0] / 0.19) * 0.19
        co[:, 2] = np.where(co[:, 2] > 0.33, 0.33 + 0.05 * np.tanh((co[:, 2] - 0.33) / 0.05), np.maximum(co[:, 2], 0.0))
        co[:, 0] += (zelle % 4 + 0.5) * Z
        co[:, 2] += (3 - zelle // 4) * Z + 0.006
        netz(name, co, np.vstack(self.ec), np.vstack(self.col), material)


def kraut():
    rng = np.random.default_rng(17)
    m = stoff('Kraut', 0.35)
    g0, g1, g2 = np.array([0.07, 0.105, 0.03]), np.array([0.13, 0.175, 0.055]), np.array([0.17, 0.20, 0.08])
    stroh0, stroh1 = np.array([0.30, 0.24, 0.115]), np.array([0.56, 0.47, 0.27])

    def grund(t, n, h, weit=0.1, unten=g0, oben=g1, b=0.0048):
        """Halme am Fuß der Pflanze"""
        for _ in range(n):
            x = rng.normal(0, weit * 0.35)
            t.stiel((x, rng.uniform(-0.03, 0.03), 0), (x * 1.6 + rng.normal(0, weit), rng.uniform(-0.05, 0.05), h * rng.uniform(0.45, 1)), b * rng.uniform(0.7, 1.3), unten * rng.uniform(0.7, 1),
                    oben * rng.uniform(0.75, 1.2), rng.normal(0, 0.02), spitz=0.8)

    def mohn(zelle, blueten, knospen):
        t = Topf(rng)
        grund(t, 16, 0.13)
        # gefiederte Blätter am Grund
        for _ in range(8):
            w, l = rng.uniform(-1.1, 1.1), rng.uniform(0.07, 0.13)
            p = t.stiel((0, 0, 0), (math.sin(w) * l, rng.uniform(-0.03, 0.03), math.cos(w) * l * 0.8 + 0.01), 0.004, g0, g1 * 0.9)
            for q in p[2:]:
                for s in (-1, 1):
                    t.stiel(q, q + np.array([s * math.cos(w) * 0.018, 0, 0.012 - s * math.sin(w) * 0.012]), 0.006, g1 * 0.8, g1, teile=2, spitz=0.7)
        for k in range(blueten + knospen):
            x = (k - (blueten + knospen - 1) / 2) * 0.085 + rng.normal(0, 0.015)
            sp = t.stiel((x * 0.25, rng.uniform(-0.02, 0.02), 0), (x, rng.uniform(-0.03, 0.03), rng.uniform(0.23, 0.325)), 0.0034, g0, g1, rng.normal(0, 0.015), 9)[-1]
            if k < blueten:
                rot = np.array([0.66, 0.035, 0.012]) * rng.uniform(0.85, 1.1)
                t.bluete(sp, (rng.normal(0, 0.45), -0.8, 0.75), 0.043, 2, 0.062, 0.55, rot * 0.25, rot, form=0.8, lagen=2)
                t.kugeln([sp + np.array([0, -0.012, 0.008])], 0.0065, (0.02, 0.022, 0.018))
            else:
                t.kugeln([sp + np.array([0.004, 0, -0.004])], 0.0085, g1 * 0.9, (1.4, 1.6))
        t.fertig(f'Mohn{zelle}', zelle, m)

    mohn(0, 2, 1)
    mohn(1, 3, 1)

    t = Topf(rng)
    grund(t, 22, 0.14)
    for k in range(5):
        x = (k - 2) * 0.05 + rng.normal(0, 0.012)
        p = t.stiel((x * 0.3, 0, 0), (x, rng.uniform(-0.03, 0.02), rng.uniform(0.15, 0.27)), 0.003, g0, g1, rng.normal(0, 0.012), 8)
        t.bluete(p[-1], (rng.normal(0, 0.4), -0.85, 0.7), 0.021, 15, 0.0075, 0.12, (0.70, 0.70, 0.66), (0.80, 0.80, 0.77), (0.66, 0.42, 0.03), 0.0075, form=0.75)
    t.fertig('Margeriten', 2, m)

    t = Topf(rng)
    grund(t, 18, 0.16, oben=np.array([0.15, 0.19, 0.10]))
    # Höhe und Abstand wild gemischt und Blüten verschieden groß: vier gleiche auf einer Linie wurden aus der Ferne, wo
    # die Stiele im Gras verschwinden, zu schnurgeraden blauen Punktreihen (26.12.2026)
    for x, h, r in ((-0.098, 0.165, 0.0135), (-0.052, 0.292, 0.0185), (-0.012, 0.205, 0.0165), (0.022, 0.318, 0.015), (0.083, 0.238, 0.0185), (0.112, 0.135, 0.0125)):
        p = t.stiel((x * 0.3, 0, 0), (x + rng.normal(0, 0.006), rng.uniform(-0.03, 0.02), h), 0.003, g0, np.array([0.14, 0.18, 0.10]), rng.normal(0, 0.015), 8)
        t.kugeln([p[-1] - np.array([0, 0, 0.004])], 0.0062, g1 * 0.8, (1.2, 1.4))
        blau = np.array([0.095, 0.125, 0.46]) * rng.uniform(0.75, 1.15)
        t.bluete(p[-1] + np.array([0, 0, 0.004]), (rng.normal(0, 0.6), -0.8, rng.uniform(0.5, 1.1)), r, 9, r * 0.62, 0.4, blau * 0.55, blau, (0.14, 0.05, 0.30), r * 0.33, form=1.5)
    t.fertig('Kornblumen', 3, m)

    t = Topf(rng)
    grund(t, 14, 0.11)
    for k in range(8):
        x = rng.normal(0, 0.075)
        p = t.stiel((x * 0.4, 0, 0), (x, rng.uniform(-0.04, 0.03), rng.uniform(0.09, 0.2)), 0.0028, g0, g1, rng.normal(0, 0.012), 7)
        for q in p[2:-1:2]:
            for s in (-1, 1):
                t.lappen(q, (s * 0.9, -0.2, 0.45), (0, -0.7, 0.7), 0.02, 0.012, 0.2, g1 * 0.8, g1)
        for _ in range(4):
            g = np.array([0.80, 0.56, 0.02]) * rng.uniform(0.85, 1.1)
            t.bluete(p[-1] + rng.normal(0, 0.006, 3), (rng.normal(0, 0.8), -0.7, 0.6), 0.0125, 5, 0.012, 0.3, g * 0.8, g, form=0.8)
    t.fertig('Hornklee', 4, m)

    t = Topf(rng)
    for k in range(46):
        x = rng.normal(0, 0.075)
        h, y = rng.uniform(0.04, 0.12) * (1 - min(0.6, abs(x) * 3)), rng.uniform(-0.06, 0.06)
        t.stiel((x * 0.6, y, 0), (x, y, h), 0.0022, g0, g1 * 0.8, teile=3)
        r, a = rng.uniform(0.012, 0.018), rng.uniform(0, 6.28)
        f = waehle(rng, np.array([[0.075, 0.14, 0.04], [0.095, 0.165, 0.05], [0.06, 0.115, 0.032]]), 1, 0.12)[0]
        for q in range(3):
            w = a + q * 2.094
            t.lappen((x, y, h), (math.cos(w), math.sin(w) * 0.8, 0.12), (-math.sin(w), math.cos(w) * 0.8, 0.0), r, r * 1.05, 0.15, f * 1.6, f, n=5, form=1.1)
    for k in range(5):
        x, h = rng.normal(0, 0.07), rng.uniform(0.09, 0.155)
        t.stiel((x * 0.6, 0, 0), (x, -0.02, h), 0.0024, g0, g1, teile=4)
        w = rng.normal(0, 1, (40, 3))
        w = w / np.linalg.norm(w, axis=1)[:, None] * 0.0105
        t.kugeln(w + np.array([x, -0.02, h]), 0.0034, np.where(w[:, 2:3] > 0, np.array([[0.72, 0.62, 0.60]]), np.array([[0.60, 0.40, 0.40]])), (0.9, 1.6))
    t.fertig('Klee', 5, m)

    def aehren(zelle, fein):
        t = Topf(rng)
        grund(t, 20, 0.2, 0.07, stroh0 * 0.8, stroh1 * 0.75, 0.0038)
        for k in range(9 if fein else 8):
            x = rng.normal(0, 0.05)
            nick = rng.choice([-1, 1]) * rng.uniform(0.01, 0.05)
            f0, f1 = stroh0 * rng.uniform(0.8, 1.1), stroh1 * rng.uniform(0.8, 1.05)
            p = t.stiel((x * 0.4, rng.uniform(-0.02, 0.02), 0), (x + nick, rng.uniform(-0.03, 0.03), rng.uniform(0.22, 0.35)), 0.0024, f0, f1, -nick * 0.3, 14)
            for q in p[7 if fein else 9:]:
                for s in (-1, 1):
                    if fein:
                        # lockere Rispe: dünne Ästchen mit kleinen Körnern
                        e = q + np.array([s * rng.uniform(0.008, 0.026), rng.uniform(-0.01, 0.01), rng.uniform(0.004, 0.018)])
                        t.stiel(q, e, 0.0011, f1, f1, teile=2)
                        t.kugeln([e], 0.003, f1 * 1.1, (1.6, 2.4), (0.6, 0.9))
                    else:
                        e = q + np.array([s * 0.007, rng.uniform(-0.004, 0.004), 0.014])
                        t.stiel(q, e, 0.0066, f1 * 0.85, f1 * 1.1, teile=3, spitz=0.6)
                        t.stiel(e, e + np.array([s * 0.007, 0, 0.026]), 0.001, f1, f1 * 1.15, teile=2)
        t.fertig('Aehren', zelle, m)

    aehren(6, False)
    aehren(7, True)

    t = Topf(rng)
    a, b = np.array([0.12, 0.13, 0.07]), np.array([0.30, 0.31, 0.19])
    for _ in range(58):
        w, l, x = rng.normal(0, 0.42), rng.uniform(0.17, 0.36), rng.normal(0, 0.018)
        t.stiel((x, rng.uniform(-0.02, 0.02), 0), (x + math.sin(w) * l, rng.uniform(-0.06, 0.06), math.cos(w) * l * 0.95), rng.uniform(0.0033, 0.0056),
                a * rng.uniform(0.7, 1.1), (b if rng.random() < 0.7 else stroh1 * 0.85) * rng.uniform(0.8, 1.15), -math.sin(w) * l * 0.16, 7, 0.7)
    t.fertig('Strandgras', 8, m)

    def lavendel(zelle):
        t = Topf(rng)
        g, gg = np.array([0.105, 0.125, 0.075]), np.array([0.20, 0.23, 0.15])
        for _ in range(120):
            w, l, x = rng.uniform(-1.25, 1.25), rng.uniform(0.07, 0.15), rng.normal(0, 0.03)
            t.stiel((x, rng.uniform(-0.05, 0.05), 0), (x + math.sin(w) * l, rng.uniform(-0.07, 0.07), math.cos(w) * l * 0.9), 0.0044, g * 0.6, gg * rng.uniform(0.7, 1.1), 0, 3, 0.7)
        for _ in range(62):
            w = rng.normal(0, 0.62)
            l, y = rng.uniform(0.24, 0.355) * (1 - 0.16 * abs(w)), rng.uniform(-0.07, 0.05)
            p = t.stiel((rng.normal(0, 0.02), y * 0.4, 0.02), (math.sin(w) * l * 0.62, y, math.cos(w) * l * 0.93), 0.0023, g, gg, -math.sin(w) * 0.01, 14)
            f = np.array([0.24, 0.135, 0.50]) * rng.uniform(0.75, 1.2)
            q = p[9:]
            n = len(q) * 4
            t.kugeln(np.repeat(q, 4, 0) + rng.normal(0, 0.0032, (n, 3)), rng.uniform(0.0034, 0.005, n), f[None] * rng.uniform(0.7, 1.35, (n, 1)), (0.9, 1.4))
        t.fertig('Lavendel', zelle, m)

    lavendel(9)
    lavendel(10)

    t = Topf(rng)
    for _ in range(26):
        w, l, y = rng.normal(0, 0.75), rng.uniform(0.07, 0.17), rng.uniform(-0.05, 0.05)
        f = waehle(rng, np.array([[0.09, 0.14, 0.045], [0.12, 0.165, 0.06], [0.15, 0.18, 0.07]]), 1, 0.15)[0]
        t.lappen((0, y * 0.3, 0.0), (math.sin(w), y * 3, math.cos(w)), (math.cos(w), 0.25, -math.sin(w)), l, l * 0.3, 0.25 * np.sign(w), f * 0.7, f, n=7, form=0.75)
    grund(t, 14, 0.17)
    t.fertig('Staude', 11, m)

    # flach liegend, von oben gesehen (die Zelle zeigt x und y des Bodens)
    t = Topf(rng)
    for _ in range(11):
        w, l = rng.uniform(0, 6.28), rng.uniform(0.04, 0.07)
        f = waehle(rng, np.array([[0.27, 0.17, 0.075], [0.20, 0.12, 0.055], [0.33, 0.25, 0.13], [0.22, 0.19, 0.11]]), 1, 0.2)[0]
        t.lappen((rng.uniform(-0.13, 0.13), rng.uniform(-0.02, 0.02), rng.uniform(0.05, 0.33)), (math.cos(w), rng.uniform(-0.2, 0.2), math.sin(w)), (-math.sin(w), 0, math.cos(w)),
                 l, l * rng.uniform(0.26, 0.4), 0.2, f * 0.8, f, n=7, form=0.85)
    t.fertig('Laub', 12, m)

    t = Topf(rng)
    b0, b1 = np.array([0.13, 0.095, 0.065]), np.array([0.21, 0.165, 0.12])
    p = t.stiel((-0.16, 0, 0.12), (0.15, 0, 0.27), 0.0095, b0, b1, 0.0, 9, 0.35)
    for i, s in ((2, 1), (4, -1), (5, 1), (7, -1)):
        l = rng.uniform(0.05, 0.1)
        q = t.stiel(p[i], p[i] + np.array([0.6 * l, 0, s * l * 0.8]), 0.0058, b0, b1, 0.004, 4, 0.4)
        t.stiel(q[2], q[2] + np.array([0.03, 0, s * 0.008]), 0.0036, b0, b1, 0, 2, 0.4)
    t.fertig('Zweig', 13, m)

    t = Topf(rng)
    for _ in range(190):
        c = np.array([rng.normal(0, 0.075), rng.uniform(-0.01, 0.01), 0.2 + rng.normal(0, 0.07)])
        w = rng.uniform(0, 6.28)
        d = np.array([math.cos(w), 0, math.sin(w)]) * rng.uniform(0.025, 0.05)
        f = waehle(rng, np.array([[0.26, 0.145, 0.06], [0.32, 0.2, 0.09], [0.19, 0.11, 0.05]]), 1, 0.2)[0]
        t.stiel(c - d, c + d, 0.0024, f * 0.8, f, rng.normal(0, 0.004), 3)
    t.fertig('Nadeln', 14, m)

    t = Topf(rng)
    for _ in range(120):
        w, l, x = rng.normal(0, 0.5), rng.uniform(0.1, 0.27), rng.normal(0, 0.05)
        f = (stroh1 * 0.8 if rng.random() < 0.22 else (g1 if rng.random() < 0.6 else g2)) * rng.uniform(0.8, 1.2)
        t.stiel((x, rng.uniform(-0.03, 0.03), 0), (x + math.sin(w) * l, rng.uniform(-0.05, 0.05), math.cos(w) * l), rng.uniform(0.0038, 0.0064), f * 0.45, f, -math.sin(w) * l * 0.12, 6, 0.75)
    t.fertig('Bueschel', 15, m)

    sc, cam = szene(1024, max(48, PROBEN), 4 * Z, (2 * Z, -3, 2 * Z), oben=1.55, unten=0.55)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.film_transparent = True
    a = rendern('kraut')
    al = np.clip(a[..., 3:], 0, 1)
    rgb = a[..., :3] / np.maximum(al, 1e-3)
    # dünne Stiele etwas kräftiger, sonst verschwinden sie beim Ausstanzen
    aus = np.dstack([srgb(rgb), np.clip(al * 1.35, 0, 1)])
    raw = os.path.join(ROH, 'roh.rgba')
    np.clip(aus * 255 + 0.5, 0, 255).astype(np.uint8).tofile(raw)
    ziel = os.path.join(TEX_DIR, 'wiese')
    os.makedirs(ziel, exist_ok=True)
    p = os.path.join(ziel, 'kraut.webp')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '1024x1024', '-i', raw, '-c:v', 'libwebp', '-q:v', '82', '-compression_level', '6', p], check=True)
    os.remove(raw)
    print(f'ATLAS {os.path.getsize(p) / 1024:.0f} KB')


for w_ in WAS:
    reset()
    globals()[w_]()
print('FERTIG')
