# Grastextur für die Insel (Karte seit 11.12.2026): kurzes, sommerlich trockenes Gras mit etwas Erde
# und Steinchen dazwischen, nahtlos kachelbar. Erzeugt diff.jpg (Farbe, sRGB), nor.jpg (Relief, OpenGL-
# Richtung wie bei Poly Haven) und arm.jpg (R: Umgebungsverdeckung, G: Rauheit, B: Metall) in
# public/assets/textures/gras/.
#
# Aufruf: python blender/gras_textur.py   (braucht numpy und ffmpeg im Pfad; kein Blender nötig)
#
# Alles entsteht auf einem Ring (Koordinaten modulo der Größe), deshalb passt der rechte Rand an den
# linken und der obere an den unteren. Große Flecken (grüner, trockener, Erde) malt das Spiel selbst
# über die Eckpunktfarben des Bodens (insel.js), die Textur bleibt dafür gleichmäßig.

import os
import subprocess
import numpy as np

N = 1024
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'textures', 'gras')
rng = np.random.default_rng(1211)


def fractal(cut, falloff, seed):
    """kachelbares Rauschen: weißes Rauschen im Frequenzraum gefiltert (1/f^falloff), Werte 0..1"""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(N)
    fx, fy = np.meshgrid(f, f)
    k = np.sqrt(fx * fx + fy * fy)
    k[0, 0] = 1
    amp = 1 / k ** falloff
    amp[k > cut / N] = 0
    amp[0, 0] = 0
    spec = (r.normal(size=(N, N)) + 1j * r.normal(size=(N, N))) * amp
    out = np.real(np.fft.ifft2(spec))
    out -= out.min()
    return out / out.max()


def blur(img, s):
    """kachelbarer Weichzeichner (Gauß im Frequenzraum)"""
    f = np.fft.fftfreq(N)
    fx, fy = np.meshgrid(f, f)
    g = np.exp(-2 * (np.pi * s) ** 2 * (fx * fx + fy * fy))
    if img.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(img) * g))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(img[..., c]) * g)) for c in range(img.shape[2])], -1)


# kleine Flecken innerhalb der Kachel: wo Erde durchschaut, wo das Gras grüner ist
soil = fractal(60, 1.2, 1)
soil = np.clip((soil - 0.58) * 4, 0, 1)
green = fractal(50, 1.1, 2)
fine = fractal(400, 0.7, 3)

# Halme: Striche in alle Richtungen (von oben gesehen), zur Spitze hin heller. Gemalt wird wie mit dem
# Pinsel: späte Halme liegen über früheren (keine Mittelung über alle)
height = np.zeros((N, N))
color = np.zeros((N, N, 3))
cover = np.zeros((N, N))
M = 260000
px = rng.uniform(0, N, M)
py = rng.uniform(0, N, M)
keep = rng.uniform(0, 1, M) > soil[py.astype(int) % N, px.astype(int) % N] * 0.85
px, py = px[keep], py[keep]
M = len(px)
ang = rng.uniform(0, np.pi * 2, M)
ln = rng.uniform(10, 30, M)
gpick = green[py.astype(int) % N, px.astype(int) % N]
dry = np.clip(rng.uniform(0, 1, M) ** 1.4 * 0.95 + (0.45 - gpick) * 0.9, 0, 1)
c_green = np.array([0.30, 0.39, 0.12])
c_mid = np.array([0.47, 0.5, 0.2])
c_dry = np.array([0.69, 0.62, 0.36])
t = dry[:, None]
bc = np.where(t < 0.5, c_green + (c_mid - c_green) * (t / 0.5), c_mid + (c_dry - c_mid) * ((t - 0.5) / 0.5))
bc = bc * rng.uniform(0.78, 1.12, M)[:, None]
steps = 12
for s in range(steps):
    f = s / (steps - 1)
    x = (px + np.cos(ang) * ln * f).astype(int) % N
    y = (py + np.sin(ang) * ln * f).astype(int) % N
    shade = 0.62 + 0.5 * f
    np.maximum.at(height, (y, x), 0.4 + 0.6 * f)
    color[y, x] = bc * shade
    cover[y, x] = 1
    # breitere Halme unten: ein Nachbarpunkt mit
    if f < 0.45:
        x2 = (x + 1) % N
        color[y, x2] = bc * shade * 0.92
        cover[y, x2] = 1
        np.maximum.at(height, (y, x2), 0.35 + 0.6 * f)

# Steinchen in der Erde
S = 3200
sx = rng.uniform(0, N, S)
sy = rng.uniform(0, N, S)
on_soil = soil[sy.astype(int) % N, sx.astype(int) % N] > 0.25
sx, sy = sx[on_soil], sy[on_soil]
stones = np.zeros((N, N))
yy, xx = np.mgrid[-5:6, -5:6]
for r in (2.0, 3.2, 4.5):
    pick = rng.uniform(0, 1, len(sx)) < 0.33
    for dx, dy in zip(xx.ravel(), yy.ravel()):
        d = np.hypot(dx, dy)
        if d > r:
            continue
        np.maximum.at(stones, ((sy[pick].astype(int) + dy) % N, (sx[pick].astype(int) + dx) % N), 1 - (d / (r + 0.6)) ** 2)
stones = np.clip(stones, 0, 1)

earth = np.array([0.34, 0.27, 0.19])[None, None, :] * (0.78 + 0.4 * fine[..., None])
earth = earth * (1 - stones[..., None]) + np.array([0.56, 0.53, 0.48]) * (0.8 + 0.3 * fine[..., None]) * stones[..., None]
# zwischen den Halmen ist es dunkel (Schatten im Gras), auf freier Erde nicht
dens = blur(cover, 3)
gap = np.array([0.11, 0.12, 0.06]) * (0.8 + 0.4 * fine[..., None])
under = gap * dens[..., None] + earth * (1 - np.clip(dens * 1.6, 0, 1))[..., None]
diff = under * (1 - cover[..., None]) + color * cover[..., None]
diff = np.clip(diff * (0.92 + 0.16 * fine[..., None]), 0, 1)

h = height * 0.8 + stones * 0.7 + fine * 0.1
h = blur(h, 0.6)
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
s = 3.0
nx, ny, nz = -gx * s, gy * s, np.ones_like(h)
ll = np.sqrt(nx * nx + ny * ny + nz * nz)
nor = np.stack([nx / ll, ny / ll, nz / ll], -1) * 0.5 + 0.5

ao = np.clip(0.55 + 0.45 * (h / max(h.max(), 1e-6)) + 0.25 * (1 - dens), 0.4, 1)
rough = np.clip(0.9 + 0.06 * fine - 0.15 * stones, 0, 1)
arm = np.stack([ao, rough, np.zeros_like(h)], -1)


def save(img, name, q):
    os.makedirs(OUT, exist_ok=True)
    raw = os.path.join(OUT, name + '.rgb')
    data = np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8)
    data.tofile(raw)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{N}x{N}',
                    '-i', raw, '-q:v', str(q), os.path.join(OUT, name + '.jpg')], check=True)
    os.remove(raw)


save(diff, 'diff', 3)
save(nor, 'nor', 3)
save(arm, 'arm', 5)
print('fertig:', os.path.normpath(OUT))
