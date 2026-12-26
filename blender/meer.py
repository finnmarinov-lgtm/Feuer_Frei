"""Wellen und Schaum des Meeres als kachelbare Bilder:

    blender --background --factory-startup --python blender/meer.py

wellen.jpg: aus dem Ocean-Modifier (Seegang nach Phillips, spitze Kämme durch waagerechte Verschiebung). Rot, Grün: Neigung in
x und z, Blau: Höhe. schaum.jpg: Rot: Netz aus Schaum (auch für Lichtflecken am Grund), Grün: große Flecken (Seegras, Fels),
Blau: Windfelder, die das Meer stellenweise dunkler und rauer machen. Alles 512 x 512 und nahtlos.
"""
import os
import subprocess

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUS = os.path.join(ROOT, 'public', 'assets', 'textures', 'meer')
N = 512
WEITE = 40.0


def bilinear(f, y, x):
    """nahtlos an gebrochenen Stellen lesen (y, x in Punkten)"""
    h, w = f.shape[:2]
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    ty, tx = y - y0, x - x0
    if f.ndim == 3:
        ty, tx = ty[..., None], tx[..., None]
    return ((f[y0 % h, x0 % w] * (1 - tx) + f[y0 % h, (x0 + 1) % w] * tx) * (1 - ty)
            + (f[(y0 + 1) % h, x0 % w] * (1 - tx) + f[(y0 + 1) % h, (x0 + 1) % w] * tx) * ty)


def ozean(seed, wind, richtung, kleinste, choppy):
    """Verschiebung (x, z, Höhe) auf einem Raster von 484 x 484 Punkten"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new('m')
    me.from_pydata([(0, 0, 0), (1, 0, 0), (0, 1, 0)], [], [(0, 1, 2)])
    ob = bpy.data.objects.new('m', me)
    bpy.context.collection.objects.link(ob)
    m = ob.modifiers.new('Ozean', 'OCEAN')
    m.geometry_mode = 'GENERATE'
    m.resolution = m.viewport_resolution = 22
    m.spatial_size = int(WEITE)
    m.size = 1.0
    m.depth = 200
    m.wind_velocity = wind
    m.wave_scale = 1.0
    m.wave_scale_min = kleinste
    m.choppiness = 0.0
    m.wave_alignment = 0.35
    m.wave_direction = richtung
    m.random_seed = seed
    m.time = 3.0

    def punkte():
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me2 = ev.to_mesh()
        v = np.empty(len(me2.vertices) * 3, np.float32)
        me2.vertices.foreach_get('co', v)
        ev.to_mesh_clear()
        return v.reshape(-1, 3)

    ruhe = punkte()
    m.choppiness = choppy
    bewegt = punkte()
    k = 22 * 22
    s = int(round(np.sqrt(len(ruhe))))
    ruhe, bewegt = ruhe.reshape(s, s, 3)[:k, :k], bewegt.reshape(s, s, 3)[:k, :k]
    d = bewegt - ruhe
    # Reihenfolge der Punkte: Achse 1 soll x sein
    if abs(ruhe[0, 1, 0] - ruhe[0, 0, 0]) < 1e-6:
        ruhe, d = ruhe.transpose(1, 0, 2), d.transpose(1, 0, 2)
    print('OZEAN', s, 'Schritt', abs(ruhe[0, 1, 0] - ruhe[0, 0, 0]), 'Hoehe', ruhe[..., 2].min(), ruhe[..., 2].max(), 'Versatz', np.abs(d[..., :2]).max())
    schritt = abs(ruhe[0, 1, 0] - ruhe[0, 0, 0])
    return d[..., 0] / schritt, d[..., 1] / schritt, ruhe[..., 2]


def spitz(dx, dy, z):
    """Höhe an festen Stellen: Welcher Punkt ist hierher gerutscht? (ein paar Schritte annähern)"""
    k = z.shape[0]
    q = np.arange(N) * k / N
    Y, X = np.meshgrid(q, q, indexing='ij')
    u, v = X.copy(), Y.copy()
    f = np.stack([dx, dy, z], -1)
    for _ in range(14):
        g = bilinear(f, v, u)
        u += 0.6 * (X - g[..., 0] - u)
        v += 0.6 * (Y - g[..., 1] - v)
    return bilinear(z, v, u)


def rauschen(n, zellen, rng):
    g = rng.random((zellen, zellen))
    t = np.arange(n) / n * zellen
    i = t.astype(int)
    f = t - i
    f = f * f * (3 - 2 * f)
    j = (i + 1) % zellen
    a = g[i][:, i] * (1 - f) + g[i][:, j] * f
    b = g[j][:, i] * (1 - f) + g[j][:, j] * f
    return a * (1 - f[:, None]) + b * f[:, None]


def fbm(n, zellen, lagen, rng, gain=0.5):
    s, k, g = 0, 1.0, 0.0
    for _ in range(lagen):
        s = s + rauschen(n, zellen, rng) * k
        g += k
        k *= gain
        zellen *= 2
    return s / g


def netz(zellen, rng, zerr):
    """Abstand zur Grenze der nächsten Zelle (Voronoi, nahtlos), verzerrt: 0 auf der Linie"""
    p = (np.stack(np.meshgrid(np.arange(zellen), np.arange(zellen), indexing='ij'), -1) + rng.random((zellen, zellen, 2)) * 0.9) / zellen
    v = np.arange(N) / N
    Y, X = np.meshgrid(v, v, indexing='ij')
    Y = Y + (fbm(N, 6, 5, rng, 0.6) - 0.5) * zerr
    X = X + (fbm(N, 6, 5, rng, 0.6) - 0.5) * zerr
    f1, f2 = np.full((N, N), 9.0), np.full((N, N), 9.0)
    iy, ix = np.floor(Y * zellen).astype(int), np.floor(X * zellen).astype(int)
    for a in range(-2, 3):
        for b in range(-2, 3):
            q = p[(iy + a) % zellen, (ix + b) % zellen]
            dy = np.abs(Y % 1 - q[..., 0])
            dx = np.abs(X % 1 - q[..., 1])
            d = np.hypot(np.minimum(dy, 1 - dy), np.minimum(dx, 1 - dx)) * zellen
            f2 = np.where(d < f1, f1, np.minimum(f2, d))
            f1 = np.minimum(f1, d)
    return f2 - f1


def norm(a, lo=1, hi=99):
    u, o = np.percentile(a, [lo, hi])
    return np.clip((a - u) / (o - u), 0, 1)


def speichern(bild, name, q):
    os.makedirs(AUS, exist_ok=True)
    pfad = os.path.join(AUS, name)
    roh = pfad + '.roh'
    np.round(np.clip(bild, 0, 1) * 255).astype(np.uint8).tofile(roh)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{N}x{N}', '-i', roh,
                    '-pix_fmt', 'yuvj444p', '-q:v', str(q), pfad], check=True)
    os.remove(roh)
    print(f'BILD {name} {os.path.getsize(pfad) / 1024:.0f} KB', bild.reshape(-1, 3).mean(0).round(3), bild.reshape(-1, 3).std(0).round(3))


z = spitz(*ozean(3, 7.0, 0.6, 0.02, 1.3))
z += 0.55 * spitz(*ozean(8, 4.0, 2.0, 0.02, 1.3)) * (z.std() + 1e-6) / z.std()
z = (z - z.mean()) / z.std()
gx = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) / 2
gy = (np.roll(z, -1, 0) - np.roll(z, 1, 0)) / 2
k = 0.5 / np.percentile(np.hypot(gx, gy), 99.4)
speichern(np.stack([0.5 - gx * k, 0.5 - gy * k, 0.5 + z * 0.16], -1), 'wellen.jpg', 3)

rng = np.random.default_rng(5)
l1, l2 = netz(9, rng, 0.11), netz(21, rng, 0.07)
linie = np.maximum(np.exp(-(l1 / 0.13) ** 1.2), 0.75 * np.exp(-(l2 / 0.16) ** 1.2) * norm(fbm(N, 5, 3, rng)))
linie = linie * (0.72 + 0.5 * (fbm(N, 40, 3, rng) - 0.5)) + 0.3 * norm(fbm(N, 12, 5, rng, 0.65)) ** 2
fleck = norm(fbm(N, 4, 6, rng, 0.55))
wind = norm(fbm(N, 3, 5, rng, 0.5))
speichern(np.stack([norm(linie, 1, 99.5), fleck, wind], -1), 'schaum.jpg', 3)
