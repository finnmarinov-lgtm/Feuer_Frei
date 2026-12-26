"""Bilder für Rauch, Feuer, Explosionen, Mündungsfeuer und Einschläge (Aufruf über Blender):

    blender --background --factory-startup --python blender/effekte.py -- sim explosion qualm flamme staub
    blender --background --factory-startup --python blender/effekte.py -- atlas          (oder nur Teile: atlas flamme staub)
    blender --background --factory-startup --python blender/effekte.py -- marken

sim: rechnet echte Gas-Simulationen (Mantaflow) und legt Dichte und Glut je Bild als Zwischenstand im Temp-Ordner ab.
atlas: macht daraus ein gemeinsames Bild mit allen Bildfolgen (public/assets/textures/effekte/atlas.webp, 2048, und die
kleine Fassung atlas_klein.webp, 1024, für Niedrig und Sehr niedrig). marken: Einschusslöcher und Brandflecken.

Statt fertiger Farben stehen im Atlas Messwerte, damit das Spiel den Rauch mit seiner eigenen Sonne beleuchten kann:
  Rauch, Staub:  Rot = Licht von rechts, Grün = Licht von links, Blau = Licht von oben, Alpha = Dichte
  Feuerball:     Rot = Glut, Grün = Licht von rechts, Blau = Licht von oben, Alpha = Dichte
  Flamme, Mündungsfeuer: Rot = Glut, Alpha = Dichte
Das Licht im Rauch ist gerechnet, nicht gemalt: je Richtung die Dichte auf dem Weg zur Lampe aufsummiert und in drei
Stufen abgeschwächt (grobe Näherung für mehrfach gestreutes Licht, sonst wird dichter Rauch innen schwarz).
Aufteilung (Zellen zu 256 von 2048, Zeile von oben): 0 bis 2 Feuerball (24 Bilder), 3 und 4 zwei Rauchballen (je 8),
5 Flamme (16 Bilder zu 128 x 256, endlos), 6 Staubstoß (8), 7 Mündungsfeuer (4 von der Seite, 4 von vorn).
"""
import json
import os
import random
import subprocess
import sys
import time

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUS = os.path.join(ROOT, 'public', 'assets', 'textures', 'effekte')
TMP = os.path.join(os.environ.get('TEMP', '.'), 'ff_effekte')
N = 256


# ---------- Simulationen ----------
def szene(res, groesse, bilder, ordner, **werte):
    """leere Szene mit einem Gas-Gebiet (Boden in Höhe 0, sonst offen)"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.threads_mode = 'FIXED'
    s.render.threads = 6
    s.render.fps = 30
    s.frame_start, s.frame_end = 1, bilder
    b, h = groesse
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, h / 2 - 0.03 * h))
    o = bpy.context.object
    o.scale = (b, b, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    m = o.modifiers.new('Gas', 'FLUID')
    m.fluid_type = 'DOMAIN'
    d = m.domain_settings
    d.domain_type = 'GAS'
    d.resolution_max = res
    d.cache_type = 'REPLAY'
    d.cache_directory = os.path.join(TMP, ordner)
    d.cache_frame_start, d.cache_frame_end = 1, bilder
    d.use_adaptive_domain = False
    for k in ('left', 'right', 'front', 'back', 'top'):
        setattr(d, 'use_collision_border_' + k, False)
    d.use_collision_border_bottom = True
    for k, v in werte.items():
        setattr(d, k, v)
    return s, o


def quelle(ort, radius, bis, art='BOTH', tempo=(0, 0, 0), normal=0.0, zufall=0.0, dichte=0.7, glut=1.0, hitze=1.0):
    """Kugel, aus der bis zum Bild `bis` Rauch oder Feuer strömt (0 = immer)"""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=ort, segments=16, ring_count=8)
    f = bpy.context.object.modifiers.new('Gas', 'FLUID')
    f.fluid_type = 'FLOW'
    w = f.flow_settings
    w.flow_type, w.flow_behavior = art, 'INFLOW'
    w.density, w.fuel_amount, w.temperature = dichte, glut, hitze
    w.use_initial_velocity = True
    w.velocity_normal, w.velocity_random, w.velocity_coord = normal, zufall, tempo
    if bis:
        w.use_inflow = True
        w.keyframe_insert('use_inflow', frame=bis)
        w.use_inflow = False
        w.keyframe_insert('use_inflow', frame=bis + 1)
    return w


def rechne(name, s, o, bilder):
    t0 = time.time()
    raus = {}
    for f in range(1, max(bilder) + 1):
        s.frame_set(f)
        if f not in bilder:
            continue
        d = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).modifiers[0].domain_settings
        nx, ny, nz = d.domain_resolution
        for k, g in (('d', d.density_grid), ('f', d.flame_grid), ('h', d.heat_grid)):
            a = np.zeros(nx * ny * nz, np.float32)
            if len(g) == len(a):
                g.foreach_get(a)
            raus[f'{k}{f}'] = a.reshape(nz, ny, nx).astype(np.float16)
    np.savez(os.path.join(TMP, name + '.npz'), bilder=np.array(bilder), **raus)
    print(f'{name}: {time.time() - t0:.0f} s, Gitter {nx} x {ny} x {nz}', flush=True)


# 24 Zeitpunkte des Feuerballs: am Anfang dicht beieinander, weil dort am meisten passiert
FEUERBALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 21, 24, 27, 30, 34, 38, 43, 48, 54, 60]


def sim_explosion():
    s, o = szene(120, (3.6, 3.6), 60, 'c1', vorticity=0.35, alpha=0.4, beta=1.6, burning_rate=0.8, flame_smoke=2.2, flame_vorticity=0.9,
                 flame_max_temp=2.6, flame_ignition=1.4, use_dissolve_smoke=False, time_scale=1.0)
    r = random.Random(11)
    quelle((0, 0, 0.42), 0.3, 3, normal=6.5, zufall=2, tempo=(0, 0, 2.5), dichte=0.9, glut=1.7, hitze=2.2)
    for i in range(11):
        a = i * 2.39996 + r.random() * 0.5
        hoch = 0.1 + 0.9 * r.random()
        flach = (1 - hoch * hoch) ** 0.5
        v = 7 + 5 * r.random()
        quelle((0.3 * flach * np.cos(a), 0.3 * flach * np.sin(a), 0.36 + 0.26 * hoch), 0.1 + 0.09 * r.random(), 2 + i % 3, normal=2.5, zufall=2,
               tempo=(v * flach * np.cos(a), v * flach * np.sin(a), v * hoch), dichte=0.9, glut=1.5 + 0.4 * r.random(), hitze=2)
    rechne('explosion', s, o, FEUERBALL)


def sim_qualm():
    """dichter, runder Rauchballen, der in sich rollt: eine Kugel voller Stöße, die durcheinander wirbeln, kaum Auftrieb"""
    s, o = szene(80, (2.7, 2.7), 34, 'q1', vorticity=0.4, alpha=0.0, beta=0.25, use_dissolve_smoke=False)
    r = random.Random(5)
    for i in range(22):
        z = 1 - 2 * (i + 0.5) / 22
        a = i * 2.39996 + r.random()
        q = (1 - z * z) ** 0.5
        weit = 0.56 * (0.35 + 0.65 * r.random() ** 0.5)
        v = 2.6 * weit
        w = [2.0 * (r.random() - 0.5) for _ in range(3)]
        quelle((weit * q * np.cos(a), weit * q * np.sin(a), 1.3 + weit * z), 0.17 + 0.12 * r.random(), 2 + i % 4, art='SMOKE', normal=1.0, zufall=1.5,
               tempo=(v * q * np.cos(a) + w[0], v * q * np.sin(a) + w[1], v * z + w[2]), dichte=1.0, hitze=0.4)
    rechne('qualm', s, o, [6, 10, 14, 18, 22, 26, 30, 34])


def sim_flamme():
    """loderndes Feuer am Boden: kleine Quellen, Zungen, die sich nach oben verjüngen und abreißen"""
    s, o = szene(96, (0.9, 1.6), 76, 'f1', vorticity=0.45, alpha=0.2, beta=1.5, burning_rate=2.3, flame_smoke=0.2, flame_vorticity=1.0,
                 flame_max_temp=2.0, flame_ignition=1.2)
    r = random.Random(4)
    for i in range(6):
        a = i * 1.047 + 0.4 * r.random()
        q = 0.17 if i % 2 else 0.1
        quelle((q * np.cos(a), q * np.sin(a), 0.02), 0.06 + 0.035 * r.random(), 0, normal=0.25, zufall=1.0, tempo=(0, 0, 0.45), dichte=0.1, glut=1.0 + 0.5 * r.random(), hitze=1.4)
    rechne('flamme', s, o, list(range(36, 76)))


def sim_staub():
    """Staubstoß aus einer Wand oder dem Boden: schneller Strahl, der sich ausbreitet und zerfasert"""
    s, o = szene(112, (2.2, 2.6), 40, 's1', vorticity=0.3, alpha=0.35, beta=0.0, use_dissolve_smoke=False)
    r = random.Random(8)
    quelle((0, 0, 0.06), 0.13, 3, art='SMOKE', normal=3, zufall=1.5, tempo=(0, 0, 9), dichte=1.0, hitze=0.0)
    for i in range(9):
        a = i * 2.39996
        q = 0.35 + 0.5 * r.random()
        v = 5 + 5 * r.random()
        quelle((0.07 * np.cos(a), 0.07 * np.sin(a), 0.07), 0.05 + 0.03 * r.random(), 2 + i % 3, art='SMOKE', normal=1, zufall=2,
               tempo=(v * q * np.cos(a), v * q * np.sin(a), v), dichte=1.0, hitze=0.0)
    rechne('staub', s, o, [2, 4, 6, 9, 13, 18, 25, 34])


# ---------- aus den Gittern werden Bilder ----------
def zoom(a, achse, stellen):
    """a entlang einer Achse an diesen (gebrochenen) Stellen lesen, außerhalb 0"""
    n = a.shape[achse]
    i = np.floor(stellen).astype(int)
    f = (stellen - i).astype(np.float32)
    form = [1] * a.ndim
    form[achse] = -1
    da = lambda k: np.take(a, np.clip(k, 0, n - 1), achse) * ((k >= 0) & (k < n)).astype(np.float32).reshape(form)
    return da(i) * (1 - f).reshape(form) + da(i + 1) * f.reshape(form)


_rauschen = {}


def rauschfeld(form, zellen, saat):
    """weiches Rauschen (-1 bis 1) in 3D"""
    k = (form, zellen, saat)
    if k not in _rauschen:
        g = np.random.default_rng(saat).random((zellen + 2,) * 3, np.float32) * 2 - 1
        for achse in range(3):
            x = np.linspace(0, zellen, form[achse], endpoint=False)
            i = np.floor(x)
            t = x - i
            g = zoom(g, achse, i + t * t * (3 - 2 * t))
        _rauschen[k] = g
    return _rauschen[k]


def fbm(form, zellen, saat, stufen=3):
    return sum(rauschfeld(form, zellen * 2 ** i, saat + i) * 0.5 ** i for i in range(stufen)) / (2 - 0.5 ** (stufen - 1))


def ausschnitt(p, mitte_x, unten, breite, hoehe, form, box):
    """Gitter p (z, y, x) auf ein Feld form = (z, y, x) umrechnen, das diesen Ausschnitt in Metern zeigt"""
    nz, ny, nx = p.shape
    b, h = box
    x = ((mitte_x - breite / 2 + (np.arange(form[2]) + 0.5) / form[2] * breite) / b + 0.5) * nx - 0.5
    y = (((np.arange(form[1]) + 0.5) / form[1] - 0.5) * breite / b + 0.5) * ny - 0.5
    z = (unten + (np.arange(form[0]) + 0.5) / form[0] * hoehe + 0.03 * h) / h * nz - 0.5
    return zoom(zoom(zoom(p, 2, x), 1, y), 0, z)


def licht(tau):
    return 0.52 * np.exp(-tau) + 0.33 * np.exp(-0.32 * tau) + 0.15 * np.exp(-0.09 * tau)


def bild(d, k, glut=None, kg=1.0, detail=0.0, saat=1):
    """Dichtefeld (z, y, x; Kamera schaut entlang +y) -> rechts, links, oben, Glut, Alpha; oben im Bild = oben"""
    if detail:
        r = fbm(d.shape, 9, saat, 4)
        d = np.maximum(0, d * (1 + detail * r) - detail * 0.12 * d.max() * np.maximum(0, -r))
    s = d * k / d.shape[2]
    rechts = np.cumsum(s[:, :, ::-1], 2)[:, :, ::-1] - s
    links = np.cumsum(s, 2) - s
    oben = np.cumsum(s[::-1], 0)[::-1] - s
    s *= d.shape[2] / d.shape[1]
    weg = np.cumsum(s, 1)
    t = np.exp(-(weg - s))
    w = t * (1 - np.exp(-s))
    a = w.sum(1)
    teil = lambda q: (w * licht(q)).sum(1) / np.maximum(a, 1e-4)
    g = (t * np.exp(-0.5 * s) * glut).sum(1) * kg / d.shape[1] if glut is not None else a * 0
    return [q[::-1] for q in (teil(rechts), teil(links), teil(oben), g, a)]


def rand(n=N, m=N, breit=0.06):
    """zur Zellgrenze hin auf 0 ausblenden, damit nichts angeschnitten wirkt oder in die Nachbarzelle läuft"""
    y = np.minimum(np.arange(n) + 0.5, n - np.arange(n) - 0.5) / n
    x = np.minimum(np.arange(m) + 0.5, m - np.arange(m) - 0.5) / m
    s = lambda q: np.clip((q - 0.008) / breit, 0, 1) ** 2 * (3 - 2 * np.clip((q - 0.008) / breit, 0, 1))
    return (s(y)[:, None] * s(x)[None, :]).astype(np.float32)


def lade(name):
    z = np.load(os.path.join(TMP, name + '.npz'))
    return [(z[f'd{f}'].astype(np.float32), z[f'f{f}'].astype(np.float32), z[f'h{f}'].astype(np.float32)) for f in z['bilder']]


def umriss(dichte, box, grenze=0.02):
    """Mitte x, unten, oben, halbe Breite des sichtbaren Teils in Metern"""
    b, h = box
    nz, ny, nx = dichte.shape
    q = dichte.sum(1) / ny * b
    an = q > grenze * max(q.max(), 1e-3)
    x = np.where(an.any(0))[0]
    z = np.where(an.any(1))[0]
    if not len(x):
        return -0.1, 0.1, 0.0, 0.2
    return (x[0] / nx - 0.5) * b, (x[-1] / nx - 0.5) * b, z[0] / nz * h - 0.03 * h, z[-1] / nz * h - 0.03 * h


def fuelle(farbe, a):
    """Farbe auch unter durchsichtigen Stellen sinnvoll (sonst dunkle Säume beim Verkleinern)"""
    ganz = (farbe * a[..., None]).sum((0, 1)) / max(a.sum(), 1e-3)
    q = np.clip(a / 0.06, 0, 1)[..., None]
    return farbe * q + ganz * (1 - q)


def srgb8(x):
    return (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)


def webp(bild, pfad, q):
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    h, w = bild.shape[:2]
    fmt = 'rgba' if bild.shape[2] == 4 else 'rgb24'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', fmt, '-s', f'{w}x{h}', '-i', '-', '-c:v', 'libwebp',
                    '-quality', str(q), '-compression_level', '6', pfad], input=bild.tobytes(), check=True)
    print(os.path.basename(pfad), w, h, os.path.getsize(pfad) // 1024, 'KB', flush=True)


def halb(a):
    """halbe Größe, Farbe nach Alpha gewichtet"""
    f, g = a[..., :3].astype(np.float32), a[..., 3:].astype(np.float32) + 0.5
    s = lambda q: q[::2, ::2] + q[1::2, ::2] + q[::2, 1::2] + q[1::2, 1::2]
    gs = s(g)
    return np.concatenate([s(f * g) / gs, np.maximum(0, gs / 4 - 0.5)], -1).round().astype(np.uint8)


def atlas(nur=()):
    """nur: einzelne Teile neu rechnen (feuerball, qualm, flamme, staub, muendung), der Rest bleibt vom letzten Mal"""
    os.makedirs(AUS, exist_ok=True)
    fertig, zahlen = os.path.join(TMP, 'atlas.npy'), os.path.join(ROOT, 'src', 'effects', 'atlas.json')
    a = np.load(fertig) if nur else np.zeros((2048, 2048, 4), np.float32)
    mass = json.load(open(zahlen, encoding='utf8')) if nur else {}
    dran = lambda teil: not nur or teil in nur
    r = rand()

    def setze(z, s, rgb, alpha, m=N, licht=True):
        # Glut ohne Rauch wird addiert: dort muss die Farbe außen wirklich 0 sein
        f = np.stack(rgb, -1)
        a[z * N:(z + 1) * N, s:s + m] = np.concatenate([fuelle(f, alpha) if licht else f, alpha[..., None]], -1)

    # Feuerball: jede Zelle zeigt genau den Teil der Simulation, in dem etwas ist; Größe und Höhe je Bild kommen als
    # Zahlenreihe ins Spiel (so ist auch das kleine erste Bild scharf und es wird wenig Leeres gezeichnet)
    if dran('feuerball'):
        box = (3.6, 3.6)
        daten = lade('explosion')
        roh = [umriss(d + f * 0.6, box) for d, f, _ in daten]
        groesse = np.array([max(x1 - x0, 1.0 * (z1 - z0)) * 1.14 for x0, x1, z0, z1 in roh])
        mitte = np.array([(z0 + z1) / 2 for *_, z0, z1 in roh])
        glatt = lambda v: np.convolve(np.pad(v, 1, 'edge'), [0.25, 0.5, 0.25], 'valid')
        groesse, mitte = np.maximum.accumulate(glatt(groesse)), np.maximum.accumulate(glatt(mitte))
        for i, (d, f, h) in enumerate(daten):
            g = groesse[i]
            schnitt = lambda p: ausschnitt(p, 0, mitte[i] - g / 2, g, g, (N, 128, N), box)
            dd, ff, hh = schnitt(d), schnitt(f), schnitt(h)
            glut = np.clip(ff * 1.5, 0, 1.6) ** 1.6 + 0.55 * np.clip((hh - 0.75) * 1.6, 0, 1) ** 2 * dd
            re, li, ob, gl, al = bild(dd + ff * 0.35, 26 * g / 1.6, glut, 9 * g, detail=0.75, saat=21)
            al = np.clip(al * 1.04, 0, 1) * r
            # gegen Ende stößt der Qualm an die Decke der Simulation: dort auslaufen lassen, statt ihn gerade abzuschneiden
            hoehe = mitte[i] + g * (0.5 - np.arange(N)[:, None] / N)
            al = al * np.clip((box[1] - hoehe) / 0.55, 0, 1) ** 0.7
            setze(i // 8, i % 8 * N, (np.clip(1 - np.exp(-gl), 0, 1), re, ob), al)
        mass['feuerball'] = {'groesse': [round(float(v), 3) for v in groesse], 'mitte': [round(float(v), 3) for v in mitte]}
        print('Feuerball', mass['feuerball'], flush=True)

    # zwei Rauchballen: alle Bilder im selben Maß, damit der Ballen nicht pumpt
    if dran('qualm'):
        box = (2.7, 2.7)
        # nur die erste Hälfte der Simulation: danach zerfällt der Ballen in Arme und stößt an die Wände. Rund auslaufend,
        # sonst stünden in der Wolke gerade Kanten
        folge = [d for d, *_ in lade('qualm')]
        y, x = np.mgrid[0:N, 0:N] / (N - 1) * 2 - 1
        rund = np.clip((1.0 - np.hypot(x, y)) / 0.3, 0, 1)
        rund = rund * rund * (3 - 2 * rund)
        for k in range(2):
            for i in range(8):
                t = i * 0.5
                d = folge[int(t)] * (1 - t % 1) + folge[int(t) + 1] * (t % 1)
                # der zweite Ballen ist derselbe, von der Seite gesehen
                d = np.swapaxes(d, 1, 2)[:, :, ::-1] if k else d
                x0, x1, z0, z1 = umriss(d, box, 0.05)
                g = max(x1 - x0, z1 - z0) * 1.06
                dd = ausschnitt(d, (x0 + x1) / 2, (z0 + z1) / 2 - g / 2, g, g, (N, 128, N), box)
                re, li, ob, _, al = bild(dd / max(dd.max(), 1e-3), 34, detail=0.9, saat=41 + k * 7)
                setze(3 + k, i * N, (re, li, ob), np.clip(al * 1.05, 0, 1) * rund)

    # Flamme: 16 Bilder, die ohne Sprung wieder von vorn anfangen (Ende und Anfang überblendet)
    if dran('flamme'):
        box = (0.9, 1.6)
        daten = lade('flamme')
        r2 = rand(N, 128, 0.09)
        r2[-24:] = r2[N // 2]
        # der Fuß läuft rund und weich aus, eine gerade Unterkante sähe aus wie Pappe
        y, x = np.mgrid[0:N, 0:128]
        r2 = r2 * np.clip(((N - 1 - y) / N - 0.09 * (x / 63.5 - 1) ** 2) / 0.1, 0, 1) ** 0.8
        n, schritt = 16, 1.5
        bei = lambda x: [(1 - x % 1) * p + (x % 1) * q for p, q in zip(daten[int(x)], daten[min(int(x) + 1, len(daten) - 1)])]
        for i in range(n):
            # ab dem elften Bild schon das einblenden, was dem ersten vorausging
            u, x = max(0.0, (i - (n - 5)) / 5), 10 + i * schritt
            f = bei(x)[1] * (1 - u) + (bei(x - n * schritt)[1] * u if u else 0)
            schnitt = lambda p: ausschnitt(p, 0, 0.0, 0.56, 0.84, (N, 64, 128), box)
            ff = schnitt(f)
            glut = np.clip(ff * 1.4, 0, 1.4) ** 2.4
            *_, gl, al = bild(ff, 8, glut, 3.4, detail=0.9, saat=61)
            gl = np.clip(1 - np.exp(-gl), 0, 1) * r2
            setze(5, i * 128, (gl, gl, gl), np.clip(al * 1.1, 0, 1) * r2, 128, licht=False)

    # Staubstoß: der Fuß sitzt in der Mitte der unteren Kante
    if dran('staub'):
        box = (2.2, 2.6)
        daten = lade('staub')
        hoch = np.maximum.accumulate(np.array([umriss(d, box, 0.03)[3] for d, *_ in daten])) * 1.08
        breit = np.maximum.accumulate(np.array([max(-umriss(d, box, 0.03)[0], umriss(d, box, 0.03)[1]) * 2 for d, *_ in daten])) * 1.08
        g = np.maximum(hoch, breit)
        r3 = rand()
        r3[-20:] = r3[N // 2]
        for i, (d, *_) in enumerate(daten):
            dd = ausschnitt(d, 0, 0.0, g[i], g[i], (N, 128, N), box)
            re, li, ob, _, al = bild(dd, 30 * g[i], detail=1.1, saat=71)
            setze(6, i * N, (re, li, ob), np.clip(al, 0, 1) * r3)
        mass['staub'] = [round(float(v), 3) for v in g]
        print('Staub', mass['staub'], flush=True)

    if dran('muendung'):
        muendung(setze, r)
    np.save(fertig, a)
    p = srgb8(a)
    webp(p, os.path.join(AUS, 'atlas.webp'), 80)
    webp(halb(p), os.path.join(AUS, 'atlas_klein.webp'), 76)
    with open(zahlen, 'w', encoding='utf8') as f:
        json.dump(mass, f)
        f.write('\n')
    vorschau(a)


def muendung(setze, r):
    """Mündungsfeuer als leuchtendes Gas: Strahl nach vorn und Strahlen aus den Schlitzen der Mündungsbremse"""
    form = (128, 128, 128)
    ax = lambda v: ((np.arange(v) + 0.5) / v * 2 - 1).astype(np.float32)
    z, y, x = np.meshgrid(ax(128), ax(128), ax(128), indexing='ij')
    for v in range(4):
        rr = np.random.default_rng(100 + v)
        wx, wy, wz = (fbm(form, 5, 200 + v * 10 + i * 3) for i in range(3))
        w = 0.11
        q = (x + wx * w, y + wy * w, z + wz * w)
        # x ist die Schussrichtung, die Mündung liegt bei x = -0.7
        e = np.zeros(form, np.float32)
        strahlen = [((1, 0.0, 0.0), 1.45 + 0.2 * rr.random(), 0.30, 1.0)]
        n = [5, 4, 6, 3][v]
        dreh = rr.random() * 6.28
        for i in range(n):
            a = dreh + i / n * 6.283 + rr.random() * 0.25
            strahlen.append(((0.3 + 0.3 * rr.random(), np.cos(a), np.sin(a)), 0.72 + 0.34 * rr.random(), 0.1, 1.0))
        for (rx, ry, rz), lang, dick, kraft in strahlen:
            l = (rx * rx + ry * ry + rz * rz) ** 0.5
            rx, ry, rz = rx / l, ry / l, rz / l
            px, py, pz = q[0] + 0.7, q[1], q[2]
            t = (px * rx + py * ry + pz * rz) / lang
            ab = np.sqrt(np.maximum(0, px * px + py * py + pz * pz - (t * lang) ** 2))
            breite = dick * (0.25 + 1.1 * np.clip(t, 0, 1) * (1.15 - np.clip(t, 0, 1)) * 2.2)
            e += kraft * np.clip(1 - ab / breite, 0, 1) ** 1.6 * np.clip(1 - t, 0, 1) ** 1.3 * (t > 0)
        kern = np.clip(1 - np.sqrt((q[0] + 0.62) ** 2 + q[1] ** 2 + q[2] ** 2) / 0.17, 0, 1)
        e = e * np.clip(1 + 0.9 * fbm(form, 11, 300 + v * 5), 0.1, 2) + 2.2 * kern
        for s, sicht in ((v, e.sum(1)[::-1]), (4 + v, e.sum(2)[::-1])):
            b = zoom(zoom(sicht, 0, (np.arange(N) + 0.5) / 2 - 0.5), 1, (np.arange(N) + 0.5) / 2 - 0.5)
            b = 1 - np.exp(-b * (0.12 if s < 4 else 0.085))
            b = b * r
            setze(7, s * N, (b, b, b), np.clip(b * 1.6, 0, 1) * r, licht=False)


def glutfarbe(h):
    """wie im Shader (src/effects/sprites.js): dunkelrot, orange, gelbweiß"""
    return np.stack([2.5 * h * (0.55 + 0.45 * h), 1.8 * h ** 2, 0.5 * h ** 4], -1)


def vorschau(a):
    """so sieht der Atlas im Spiel etwa aus: Sonne von rechts oben, grauer Hintergrund"""
    v = np.zeros((2048, 2048, 3), np.float32)
    hg = np.array([0.32, 0.4, 0.5], np.float32)
    r, g, b, al = (a[..., i] for i in range(4))
    rauch = 0.55 * (0.25 + 0.55 * r + 0.5 * b)[..., None] * np.array([1, 0.98, 0.95])
    feuer = 0.16 * (0.3 + 0.6 * g + 0.5 * b)[..., None] * np.array([1, 0.95, 0.9]) + glutfarbe(r)
    gas = glutfarbe(r)
    v[:768] = feuer[:768] * al[:768, :, None] + hg * (1 - al[:768, :, None])
    v[768:1280] = rauch[768:1280] * al[768:1280, :, None] + hg * (1 - al[768:1280, :, None])
    v[1280:1536] = gas[1280:1536] + hg
    v[1536:1792] = (rauch * np.array([1.1, 0.95, 0.75]))[1536:1792] * al[1536:1792, :, None] + hg * (1 - al[1536:1792, :, None])
    v[1792:] = gas[1792:] + hg * 0.6
    v = np.clip(1 - np.exp(-1.6 * v), 0, 1) ** (1 / 2.0)
    pfad = os.path.join(TMP, 'vorschau.jpg')
    p = srgb8(v)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '2048x2048', '-i', '-', '-vf', 'scale=1536:-1', '-q:v', '3', pfad],
                   input=p.tobytes(), check=True)
    print('Vorschau', pfad, flush=True)


def flaeche(n, zellen, saat, stufen=4):
    """weiches Rauschen (-1 bis 1) auf einem Bild von n Punkten"""
    raus, kraft = np.zeros((n, n), np.float32), 0
    for i in range(stufen):
        k = zellen * 2 ** i
        g = np.random.default_rng(saat * 31 + i).random((k + 2, k + 2), np.float32) * 2 - 1
        x = np.linspace(0, k, n, endpoint=False)
        j = np.floor(x)
        t = x - j
        for achse in (0, 1):
            g = zoom(g, achse, j + t * t * (3 - 2 * t))
        raus += g * 0.5 ** i
        kraft += 0.5 ** i
    return raus / kraft


def stufe(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def loch(art, saat, n):
    """eine Marke: Farbe (linear), Alpha, Höhe (in halben Zellbreiten)"""
    v = (np.arange(n) + 0.5) / n * 2 - 1
    x, y = np.meshgrid(v, -v)
    zufall = np.random.default_rng(saat)
    grob, fein = flaeche(n, 5, saat), flaeche(n, 24, saat + 1, 3)
    # verbogene Koordinaten: nichts ist kreisrund
    qx, qy = x + 0.07 * grob, y + 0.07 * flaeche(n, 5, saat + 2)
    if art == 'holz':
        qx = qx * 1.9 + 0.12 * flaeche(n, 9, saat + 3)
    r = np.hypot(qx, qy)
    w = np.arctan2(qy, qx)
    # Umriss der Abplatzung: wenige grobe Zacken
    k = zufall.random(9) * 2 - 1
    zacken = np.interp((w + np.pi) / (2 * np.pi) * 8, np.arange(9), np.append(k[:8], k[0]))
    aus = np.zeros((n, n, 3), np.float32)
    farbe = lambda c: np.array(c, np.float32)
    if art == 'stein':
        kante = 0.44 + 0.13 * zacken + 0.05 * fein
        innen = stufe(0.03, -0.03, r - kante)
        kern = stufe(0.02, -0.03, r - 0.115 - 0.03 * fein)
        tief = innen * (0.12 + 0.16 * np.clip(1 - r / 0.5, 0, 1)) + 0.05 * innen * fein + kern * 0.35
        aus[:] = farbe([0.66, 0.62, 0.55]) * (0.82 + 0.3 * grob + 0.2 * fein)[..., None]
        # Bleispur um das Loch, dann das dunkle Loch selbst, dunkle Kante oben (Schatten)
        aus *= 1 - (0.55 * stufe(0.3, 0.1, r))[..., None]
        aus = aus * (1 - kern[..., None]) + farbe([0.025, 0.023, 0.022]) * kern[..., None]
        risse = np.zeros((n, n), np.float32)
        for i in range(6):
            a0 = zufall.random() * 6.283
            d = np.abs(np.angle(np.exp(1j * (w - a0 - 0.35 * grob * r))))
            lang = 0.62 + 0.3 * zufall.random()
            risse = np.maximum(risse, stufe(0.022, 0.006, d * r) * stufe(lang, lang - 0.3, r) * (r > 0.3))
        staub = 0.3 * stufe(0.95, 0.4, r + 0.12 * fein) * (1 - innen)
        alpha = np.maximum(np.maximum(innen, risse * 0.75), staub)
        aus = aus * innen[..., None] + (1 - innen[..., None]) * (farbe([0.6, 0.56, 0.5]) * (1 - risse[..., None]) + farbe([0.07, 0.065, 0.06]) * risse[..., None])
        hoehe = -tief - 0.03 * risse
    elif art == 'metall':
        kern = stufe(0.02, -0.02, r - 0.2 - 0.02 * zacken)
        lack = stufe(0.03, -0.03, r - 0.42 - 0.12 * zacken - 0.05 * fein)
        wulst = np.exp(-((r - 0.25) / 0.055) ** 2)
        riefen = flaeche(n, 40, saat + 5, 2) * 0.25
        aus[:] = farbe([0.5, 0.5, 0.5]) * (0.75 + riefen + 0.7 * wulst)[..., None]
        aus *= 1 - (0.5 * stufe(0.34, 0.2, r) * (1 - wulst))[..., None]
        aus = aus * (1 - kern[..., None]) + 0.012 * kern[..., None]
        russ = 0.4 * stufe(0.75, 0.3, r + 0.1 * grob)
        alpha = np.maximum(np.maximum(lack, kern), russ)
        aus = aus * lack[..., None] + farbe([0.06, 0.055, 0.05]) * (1 - lack[..., None])
        hoehe = 0.14 * wulst - 0.5 * kern - 0.12 * stufe(0.6, 0.25, r)
    elif art == 'holz':
        # längs der Faser aufgesplittert (senkrecht im Bild)
        fasern = flaeche(n, 6, saat + 7, 2)
        streif = np.random.default_rng(saat + 9).random(n // 5 + 2)
        faser = np.interp((np.arange(n) + 6 * grob[n // 2]) / 5, np.arange(len(streif)), streif)[None, :] * np.ones((n, 1))
        kante = 0.5 + 0.2 * (faser - 0.5) * 2 + 0.06 * fein
        innen = stufe(0.04, -0.04, r - kante)
        kern = stufe(0.04, -0.04, np.hypot(x + 0.03 * grob, y + 0.03 * grob) - 0.15)
        aus[:] = farbe([0.6, 0.41, 0.22]) * (0.62 + 0.6 * faser + 0.15 * fein + 0.1 * fasern)[..., None]
        aus = aus * (1 - kern[..., None]) + farbe([0.03, 0.02, 0.014]) * kern[..., None]
        alpha = np.maximum(innen, 0.35 * stufe(0.75, 0.35, r))
        aus = aus * innen[..., None] + farbe([0.2, 0.13, 0.07]) * (1 - innen[..., None])
        hoehe = -innen * (0.1 + 0.16 * faser) - 0.4 * kern
    elif art == 'erde':
        rand_ = np.exp(-((r - 0.42 - 0.06 * zacken) / 0.13) ** 2)
        mulde = stufe(0.45, 0.05, r)
        aus[:] = farbe([0.3, 0.215, 0.14]) * (0.85 + 0.5 * fein + 0.25 * grob)[..., None]
        aus *= (1 - 0.72 * mulde)[..., None]
        brocken = stufe(0.12, 0.3, flaeche(n, 16, saat + 4, 2)) * stufe(0.95, 0.5, r)
        alpha = np.clip(stufe(0.62, 0.3, r + 0.12 * fein) + 0.8 * brocken, 0, 1) * 0.94
        hoehe = 0.16 * rand_ * (1 + fein) - 0.4 * mulde + 0.1 * brocken
    else:
        # Brandfleck: Ruß in Strahlen nach außen, in der Mitte aufgeworfener heller Grund
        ringsum = lambda v: np.interp((w + np.pi) / (2 * np.pi) * len(v), np.arange(len(v) + 1), np.append(v, v[0]))
        strahl = 0.5 * ringsum(zufall.random(48)) + 0.5 * ringsum(zufall.random(13))
        weit = 0.42 + 0.5 * strahl
        russ = stufe(1.0, 0.25, r / weit * 0.9 + 0.18 * fein + 0.12 * grob)
        mitte = stufe(0.24, 0.08, r + 0.05 * grob)
        aus[:] = farbe([0.022, 0.018, 0.015]) * (1 + 0.8 * fein)[..., None]
        aus += (farbe([0.13, 0.1, 0.075]) * (0.7 + 0.8 * fein)[..., None]) * mitte[..., None]
        alpha = np.clip(russ * 0.9, 0, 0.9)
        hoehe = -0.16 * stufe(0.35, 0.05, r) + 0.05 * np.exp(-((r - 0.36) / 0.08) ** 2) + 0.03 * fein * russ
    ende = stufe(1.0, 0.86, np.maximum(abs(x), abs(y)))
    return np.maximum(aus, 0), np.clip(alpha, 0, 1) * ende, hoehe * ende


def marken():
    """Einschusslöcher (Zellen 256 von 1024): Zeile 0 Stein, 1 Metall und Holz, rechts unten Erde; links unten der Brandfleck"""
    a = np.zeros((1024, 1024, 4), np.float32)
    nor = np.zeros((1024, 1024, 3), np.float32)
    plan = [(0, i, 256, 'stein', 3 + i) for i in range(4)] + [(1, 0, 256, 'metall', 11), (1, 1, 256, 'metall', 12), (1, 2, 256, 'holz', 21), (1, 3, 256, 'holz', 22)]
    plan += [(2 + i // 2, 2 + i % 2, 256, 'erde', 31 + i) for i in range(4)] + [(2, 0, 512, 'brand', 41)]
    for z, sp, n, art, saat in plan:
        # doppelt so fein rechnen und verkleinern: glatte Kanten
        f, al, h = loch(art, saat, n * 2)
        gy, gx = np.gradient(h, 4 / (n * 2) if n == 256 else 8 / (n * 2))
        nn = np.stack([-gx, gy, np.ones_like(gx)], -1)
        nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
        klein = lambda q: (q[::2, ::2] + q[1::2, ::2] + q[::2, 1::2] + q[1::2, 1::2]) / 4
        f, nn = np.stack([klein(f[..., i]) for i in range(3)], -1), np.stack([klein(nn[..., i]) for i in range(3)], -1)
        al = klein(al)
        y, x = z * 256, sp * 256
        f = np.where(f < 0.0031308, f * 12.92, 1.055 * np.maximum(f, 1e-5) ** (1 / 2.4) - 0.055)
        a[y:y + n, x:x + n] = np.concatenate([fuelle(np.clip(f, 0, 1), al), al[..., None]], -1)
        nor[y:y + n, x:x + n] = nn * 0.5 + 0.5
    p = srgb8(a)
    webp(p, os.path.join(AUS, 'marken.webp'), 84)
    webp(srgb8(nor), os.path.join(AUS, 'marken_nor.webp'), 78)
    v = a[..., :3] * a[..., 3:] + 0.62 * (1 - a[..., 3:])
    pfad = os.path.join(TMP, 'marken.jpg')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1024x1024', '-i', '-', '-q:v', '3', pfad], input=srgb8(v).tobytes(), check=True)
    print('Vorschau', pfad, flush=True)


if __name__ == '__main__':
    os.makedirs(TMP, exist_ok=True)
    arg = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['atlas']
    if arg[0] == 'sim':
        for n in arg[1:]:
            {'explosion': sim_explosion, 'qualm': sim_qualm, 'flamme': sim_flamme, 'staub': sim_staub}[n]()
    elif arg[0] == 'atlas':
        atlas(arg[1:])
    elif arg[0] == 'marken':
        marken()
