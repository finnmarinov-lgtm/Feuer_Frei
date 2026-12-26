"""Bausteine der Fernsicht (blender/fernsicht.py, blender/ferninseln.py): Rauschen, Erosion, Stoffe mit Dunst, Haeuser,
Strassen, Baeume, Aufnahme als Rundbild. Koordinaten wie im Spiel (x, y nach oben, z); erst beim Bauen der Netze wird
daraus Blenders (x, -z, y)."""
import json, math, os, base64, subprocess
try:
    import bpy
except ImportError:  # fern_bilder.py laeuft auch mit Blenders Python allein
    bpy = None
import numpy as np

HAZE = (0.5457, 0.6105, 0.6724)
# Weite, nach der die Luft 63 % der Farbe verschluckt hat (rot, gruen, blau): Fernes wird blaeulich, nicht grau
LUFT = (6400.0, 5300.0, 3900.0)
PANO_MAX = 3.0


# ---------------------------------------------------------------- Rechnen
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def bilinear(A, u, v):
    u, v = np.asarray(u, np.float32), np.asarray(v, np.float32)
    h, w = A.shape
    u, v = np.clip(u, 0, w - 1.001), np.clip(v, 0, h - 1.001)
    i, j = u.astype(np.int32), v.astype(np.int32)
    f, g = u - i, v - j
    return (A[j, i] * (1 - f) + A[j, i + 1] * f) * (1 - g) + (A[j + 1, i] * (1 - f) + A[j + 1, i + 1] * f) * g


def _zahl(i, j, s):
    n = (i.astype(np.uint32) * np.uint32(374761393) + j.astype(np.uint32) * np.uint32(668265263) + np.uint32((s * 2246822519) & 0xffffffff))
    n = (n ^ (n >> np.uint32(13))) * np.uint32(1274126177)
    return ((n ^ (n >> np.uint32(16))) & np.uint32(0xffffff)).astype(np.float32) / 16777215


def noise(x, y, s):
    x, y = np.broadcast_arrays(np.asarray(x, np.float32), np.asarray(y, np.float32))
    i, j = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    f, g = x - i, y - j
    f, g = f * f * f * (f * (f * 6 - 15) + 10), g * g * g * (g * (g * 6 - 15) + 10)
    a, b, c, d = _zahl(i, j, s), _zahl(i + 1, j, s), _zahl(i, j + 1, s), _zahl(i + 1, j + 1, s)
    return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g


def fbm(x, y, s, o=5):
    v, a, t = 0, 0.5, 0
    for k in range(o):
        v, t, a = v + a * noise(x, y, s + k * 7), t + a, a * 0.5
        x, y = x * 1.62 - y * 1.21 + 3.1, x * 1.21 + y * 1.62 - 1.7
    return v / t


def grate(x, y, s, o=6):
    """scharfe Grate (0 bis 1): oben spitz, Einzelheiten nur dort, wo es schon hoch ist"""
    v, a, t, w = 0, 0.5, 0, 1.0
    for k in range(o):
        n = 1 - np.abs(noise(x, y, s + k * 7) * 2 - 1)
        n = n * n * w
        w = np.clip(n * 1.9, 0, 1)
        v, t, a = v + n * a, t + a, a * 0.52
        x, y = x * 1.62 - y * 1.21 + 3.1, x * 1.21 + y * 1.62 - 1.7
    return v / t


def tropfen(H, cell, maske, rng, runden=12, n=90000, schritte=56, kraft=1.0):
    """Erosion: Regentropfen laufen bergab, nehmen am Steilen Gestein mit und lassen es unten liegen"""
    h = (H / cell).astype(np.float32).ravel()
    m = maske.astype(np.float32).ravel()
    w = H.shape[1]
    wo = np.flatnonzero(m > 0.04)
    if not len(wo):
        return H
    for _ in range(runden):
        k = rng.choice(wo, n)
        x, y = (k % w) + rng.random(n), (k // w) + rng.random(n)
        x, y = x.astype(np.float32), y.astype(np.float32)
        dx = np.zeros(n, np.float32)
        dy, sed, v, wasser = dx.copy(), dx.copy(), dx + 1, dx + 1
        for _ in range(schritte):
            ok = (x > 1) & (x < w - 2) & (y > 1) & (y < w - 2)
            if not ok.all():
                x, y, dx, dy, sed, v, wasser = (a[ok] for a in (x, y, dx, dy, sed, v, wasser))
            i, j = x.astype(np.int32), y.astype(np.int32)
            f, g = x - i, y - j
            p = j * w + i
            a, b, c, d = h[p], h[p + 1], h[p + w], h[p + w + 1]
            gx, gy = (b - a) * (1 - g) + (d - c) * g, (c - a) * (1 - f) + (d - b) * f
            alt = a * (1 - f) * (1 - g) + b * f * (1 - g) + c * (1 - f) * g + d * f * g
            dx, dy = dx * 0.25 - gx * 0.75, dy * 0.25 - gy * 0.75
            l = np.sqrt(dx * dx + dy * dy) + 1e-6
            dx, dy = dx / l, dy / l
            x2, y2 = x + dx, y + dy
            i2, j2 = x2.astype(np.int32), y2.astype(np.int32)
            f2, g2 = x2 - i2, y2 - j2
            q = np.clip(j2 * w + i2, 0, w * w - w - 2)
            neu = (h[q] * (1 - f2) + h[q + 1] * f2) * (1 - g2) + (h[q + w] * (1 - f2) + h[q + w + 1] * f2) * g2
            dh = neu - alt
            trag = np.maximum(-dh, 0.012) * v * wasser * 5.0
            ab = np.where(dh > 0, np.minimum(dh, sed), np.where(sed > trag, (sed - trag) * 0.12, -np.minimum((trag - sed) * 0.32 * kraft, np.maximum(-dh, 0) * 0.9)))
            sed = sed - ab
            ab = ab * m[p]
            # viele Tropfen in derselben Rinne: je Schritt nur eine duenne Schicht, sonst schaukelt es sich auf
            neu = np.bincount(np.concatenate([p, p + 1, p + w, p + w + 1]), np.concatenate([ab * (1 - f) * (1 - g), ab * f * (1 - g), ab * (1 - f) * g, ab * f * g]), len(h))
            h += np.clip(neu, -0.035, 0.035).astype(np.float32)
            v = np.sqrt(np.clip(v * v - dh * 2.2, 0.05, 25))
            wasser = wasser * 0.982
            x, y = x2, y2
    out = h.reshape(H.shape) * cell
    # einzelne Loecher und Zacken glaetten
    s = out.copy()
    s[1:-1, 1:-1] = (out[1:-1, 1:-1] * 4 + out[:-2, 1:-1] + out[2:, 1:-1] + out[1:-1, :-2] + out[1:-1, 2:]) / 8
    return H * (1 - np.clip(maske * 3, 0, 1)) + s * np.clip(maske * 3, 0, 1)


def hang(H, cell, steil, runden, maske):
    """lockeres Gestein rutscht nach, bis der Hang hoechstens so steil ist"""
    H = H.copy()
    for _ in range(runden):
        for a, b in (((slice(1, None), slice(None)), (slice(None, -1), slice(None))), ((slice(None), slice(1, None)), (slice(None), slice(None, -1)))):
            d = H[a] - H[b]
            zu = np.sign(d) * np.maximum(np.abs(d) - steil * cell * 1.5, 0) * 0.22 * maske[a]
            H[a] -= zu
            H[b] += zu
    return H


def dicht(p, s):
    out = []
    for a, b in zip(p[:-1], p[1:]):
        n = max(1, int(round(float(np.hypot(*(b - a))) / s)))
        out += [a + (b - a) * k / n for k in range(n)]
    out.append(p[-1])
    return np.array(out, np.float32)


def quer(p):
    d = np.gradient(p, axis=0)
    d /= np.hypot(d[:, 0], d[:, 1])[:, None] + 1e-6
    return np.stack([-d[:, 1], d[:, 0]], 1)


# ---------------------------------------------------------------- Bilder
def bild_lesen(f):
    im = bpy.data.images.load(os.path.abspath(f))
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(im.size[1], im.size[0], 4)[::-1].copy()
    bpy.data.images.remove(im)
    a[..., :3] = np.where(a[..., :3] <= 0.04045, a[..., :3] / 12.92, ((a[..., :3] + 0.055) / 1.055) ** 2.4)
    return a


def exr_lesen(f):
    im = bpy.data.images.load(os.path.abspath(f))
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(im.size[1], im.size[0], 4)[::-1].copy()
    bpy.data.images.remove(im)
    return a


def roh(a, f, q=None, extra=()):
    """RGB(A)-Feld (0 bis 1, oben zuerst) ueber ffmpeg als WebP oder JPEG speichern"""
    a = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    fmt = 'rgba' if a.shape[2] == 4 else 'rgb24'
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', fmt, '-s', f'{a.shape[1]}x{a.shape[0]}', '-i', '-', *extra]
    cmd += ['-c:v', 'libwebp', '-quality', str(q or 75), '-compression_level', '6', '-preset', 'photo'] if f.endswith('.webp') else ['-q:v', '3']
    subprocess.run(cmd + [f], input=a.tobytes(), check=True)


def vorschau(A, f, spalten=2048):
    """ungefaehr so, wie das Spiel es zeigt (Himmel dahinter, Belichtung 0,9), in Streifen untereinander"""
    a = A[..., 3:4]
    y = np.linspace(1, 0, A.shape[0])[:, None, None]
    c = A[..., :3] + np.array([0.33, 0.45, 0.68]) * (1 - a) * (1.25 - 0.55 * y)
    c = c * 0.9
    c = np.clip(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0, 1) ** (1 / 2.2)
    n = math.ceil(A.shape[1] / spalten)
    roh(np.concatenate([c[:, k * spalten:(k + 1) * spalten] for k in range(n) if c[:, k * spalten:(k + 1) * spalten].shape[1] == spalten], 0), f)


# ---------------------------------------------------------------- Licht und Stoffe
def welt(L):
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    w = bpy.data.worlds.new('Himmel')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    # Umgebungslicht als Mittelwert und Richtung (Lichtsonde des Spiels), nicht als Bild: reicht fuer matte Flaechen
    g = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(g.outputs['Incoming'], sep.inputs[0])
    kanal = []
    for k in range(3):
        v = L['uAmb0'][k]
        summe = None
        for achse, wert in ((0, L['uAmbX'][k]), (2, L['uAmbY'][k]), (1, -L['uAmbZ'][k])):
            m = nt.nodes.new('ShaderNodeMath')
            m.operation = 'MULTIPLY_ADD'
            nt.links.new(sep.outputs[achse], m.inputs[0])
            m.inputs[1].default_value = -1.5 * wert
            if summe is None:
                m.inputs[2].default_value = v
            else:
                nt.links.new(summe, m.inputs[2])
            summe = m.outputs[0]
        kanal.append(summe)
    co = nt.nodes.new('ShaderNodeCombineColor')
    for k in range(3):
        nt.links.new(kanal[k], co.inputs[k])
    bg = nt.nodes.new('ShaderNodeBackground')
    out = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(co.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])
    s = bpy.data.lights.new('Sonne', 'SUN')
    # Sonne samt hellem Himmel um sie herum (uGlare), im Spiel getrennt gerechnet
    v = [(a + 0.92 * b) * math.pi for a, b in zip(L['uSunColor'], L['uGlare'])]
    s.energy = max(v)
    s.color = [x / max(v) for x in v]
    s.angle = 0.03
    o = bpy.data.objects.new('Sonne', s)
    sc.collection.objects.link(o)
    d = L['uSunDir']
    from mathutils import Vector
    o.rotation_euler = Vector((d[0], -d[2], d[1])).to_track_quat('Z', 'Y').to_euler()
    globals()['SONNE'] = (d[0], -d[2], d[1])


TIEFE = False  # statt der Farben die Entfernung schreiben (Meter / 4000), fuer den Dunst in fern_bilder.py


def _luft():
    g = bpy.data.node_groups.get('Luft')
    if g:
        return g
    g = bpy.data.node_groups.new('Luft', 'ShaderNodeTree')
    g.interface.new_socket('T', in_out='OUTPUT', socket_type='NodeSocketColor')
    g.interface.new_socket('E', in_out='OUTPUT', socket_type='NodeSocketColor')
    N, V = g.nodes, g.links
    cam, lp, geo = N.new('ShaderNodeCameraData'), N.new('ShaderNodeLightPath'), N.new('ShaderNodeNewGeometry')
    out, ct, ce = N.new('NodeGroupOutput'), N.new('ShaderNodeCombineColor'), N.new('ShaderNodeCombineColor')

    def rech(op, a, b=None, c=None):
        m = N.new('ShaderNodeMath')
        m.operation = op
        for i, x in enumerate((a, b, c)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                m.inputs[i].default_value = x
            else:
                V.new(x, m.inputs[i])
        return m.outputs[0]
    dot = N.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    V.new(geo.outputs['Incoming'], dot.inputs[0])
    dot.inputs[1].default_value = [-x for x in SONNE]
    ton = N.new('ShaderNodeMapRange')
    ton.interpolation_type = 'SMOOTHSTEP'
    V.new(dot.outputs['Value'], ton.inputs['Value'])
    ton.inputs['From Min'].default_value, ton.inputs['From Max'].default_value = -0.55, 0.95
    d = rech('MAXIMUM', rech('SUBTRACT', cam.outputs['View Distance'], 120.0), 0.0)
    kam = lp.outputs['Is Camera Ray']
    for k in range(3):
        t = rech('EXPONENT', rech('MULTIPLY', d, -1 / LUFT[k]))
        if TIEFE:
            V.new(rech('SUBTRACT', 1.0, kam), ct.inputs[k])
            V.new(rech('MULTIPLY', rech('MULTIPLY', cam.outputs['View Distance'], 1 / 4000), kam), ce.inputs[k])
            continue
        t1 = rech('ADD', rech('MULTIPLY', t, kam), rech('SUBTRACT', 1.0, kam))
        V.new(t1, ct.inputs[k])
        a, b = (0.86, 0.95, 1.07)[k], (1.2, 1.09, 0.95)[k]
        n = rech('MULTIPLY_ADD', ton.outputs['Result'], b - a, a)
        V.new(rech('MULTIPLY', rech('MULTIPLY', rech('SUBTRACT', 1.0, t), kam), rech('MULTIPLY', n, HAZE[k])), ce.inputs[k])
    V.new(ct.outputs[0], out.inputs['T'])
    V.new(ce.outputs[0], out.inputs['E'])
    return g


def stoff(name, schnee=0.0, koernung=(1.0, 0.2), fels=0.0, hoeckerig=0.0, ziegel=False, rauh=None, blatt=None, zufall=0.0, farbe=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, V = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')

    def knoten(art, **k):
        n = N.new(art)
        for a, b in k.items():
            setattr(n, a, b)
        return n

    def mal(a, b, f=1.0, art='MULTIPLY'):
        n = knoten('ShaderNodeMix', data_type='RGBA', blend_type=art, clamp_factor=True)
        for i, x in ((0, f), (6, a), (7, b)):
            if hasattr(x, 'links') or hasattr(x, 'is_linked'):
                V.new(x, n.inputs[i])
            else:
                n.inputs[i].default_value = x if i == 0 else (*x, 1)
        return n.outputs[2]
    geo = knoten('ShaderNodeNewGeometry')
    if farbe:
        c = knoten('ShaderNodeRGB')
        c.outputs[0].default_value = (*farbe, 1)
        c = c.outputs[0]
    else:
        c = knoten('ShaderNodeAttribute', attribute_name='Farbe').outputs['Color']
    alpha = None
    if blatt:
        t = knoten('ShaderNodeTexImage', interpolation='Linear')
        t.image = bpy.data.images.load(os.path.abspath(blatt), check_existing=True)
        uv = knoten('ShaderNodeUVMap', uv_map='UV')
        V.new(uv.outputs[0], t.inputs[0])
        c = mal(c, t.outputs['Color'])
        alpha = t.outputs['Alpha']
    bump = None
    if koernung and not blatt:
        r = knoten('ShaderNodeTexNoise', noise_dimensions='3D')
        r.inputs['Scale'].default_value = koernung[0]
        r.inputs['Detail'].default_value = 5
        V.new(geo.outputs['Position'], r.inputs['Vector'])
        mr = knoten('ShaderNodeMapRange')
        V.new(r.outputs['Fac'] if 'Fac' in r.outputs else r.outputs[0], mr.inputs['Value'])
        mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 0.3, 0.7
        mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = 1 - koernung[1], 1 + koernung[1]
        gr = knoten('ShaderNodeCombineColor')
        for i in range(3):
            V.new(mr.outputs[0], gr.inputs[i])
        c = mal(c, gr.outputs[0])
        bump = mr.outputs[0]
    if fels:
        # Klueftung im Gestein: senkrecht gestreckt, grob und fein, nur am Hang (in der Ebene liegt Erde)
        st = knoten('ShaderNodeVectorMath', operation='MULTIPLY')
        st.inputs[1].default_value = (1, 1, 0.42)
        V.new(geo.outputs['Position'], st.inputs[0])
        r = knoten('ShaderNodeTexNoise')
        r.inputs['Scale'].default_value, r.inputs['Detail'].default_value, r.inputs['Roughness'].default_value = 0.045, 9, 0.72
        V.new(st.outputs[0], r.inputs['Vector'])
        mr = knoten('ShaderNodeMapRange')
        V.new(r.outputs[0], mr.inputs['Value'])
        mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 0.33, 0.62
        mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = 1 - fels, 1 + fels * 0.55
        gr = knoten('ShaderNodeCombineColor')
        for i in range(3):
            V.new(mr.outputs[0], gr.inputs[i])
        nz = knoten('ShaderNodeSeparateXYZ')
        V.new(geo.outputs['Normal'], nz.inputs[0])
        am = knoten('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        V.new(nz.outputs[2], am.inputs['Value'])
        am.inputs['From Min'].default_value, am.inputs['From Max'].default_value = 0.93, 0.72
        c = mal(c, gr.outputs[0], am.outputs[0])
        bump = mr.outputs[0]
    if ziegel:
        uv = knoten('ShaderNodeUVMap', uv_map='UV')
        w = knoten('ShaderNodeTexWave', wave_type='BANDS', bands_direction='X', wave_profile='SIN')
        w.inputs['Scale'].default_value = 1.35
        V.new(uv.outputs[0], w.inputs[0])
        w2 = knoten('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Y', wave_profile='SAW')
        w2.inputs['Scale'].default_value = 0.8
        V.new(uv.outputs[0], w2.inputs[0])
        c = mal(c, w.outputs['Color'], 0.45)
        c = mal(c, w2.outputs['Color'], 0.3)
        bump = w.outputs['Fac'] if 'Fac' in w.outputs else w.outputs[1]
    if zufall:
        oi = knoten('ShaderNodeObjectInfo')
        mr = knoten('ShaderNodeMapRange')
        V.new(oi.outputs['Random'], mr.inputs['Value'])
        mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = 1 - zufall, 1 + zufall
        gr = knoten('ShaderNodeCombineColor')
        V.new(mr.outputs[0], gr.inputs[0])
        V.new(mr.outputs[0], gr.inputs[1])
        gr.inputs[2].default_value = 1
        c = mal(c, gr.outputs[0])
    if schnee:
        nz = knoten('ShaderNodeSeparateXYZ')
        V.new(geo.outputs['Normal'], nz.inputs[0])
        r = knoten('ShaderNodeTexNoise')
        r.inputs['Scale'].default_value = 0.09 if not blatt else 1.2
        r.inputs['Detail'].default_value = 8
        V.new(geo.outputs['Position'], r.inputs['Vector'])
        ad = knoten('ShaderNodeMath', operation='MULTIPLY_ADD')
        V.new(r.outputs[0], ad.inputs[0])
        ad.inputs[1].default_value = 0.55
        if blatt:
            ab = knoten('ShaderNodeMath', operation='ABSOLUTE')
            V.new(nz.outputs[2], ab.inputs[0])
            V.new(ab.outputs[0], ad.inputs[2])
        else:
            V.new(nz.outputs[2], ad.inputs[2])
        mr = knoten('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        V.new(ad.outputs[0], mr.inputs['Value'])
        a, b = (0.55, 1.1) if blatt else (0.92, 1.12)
        mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = a, b
        mr.inputs['To Max'].default_value = min(1, schnee) * (0.8 if blatt else 0.97)
        c = mal(c, (0.60, 0.64, 0.70), mr.outputs[0], 'MIX')
    lu = knoten('ShaderNodeGroup')
    lu.node_tree = _luft()
    c = mal(c, lu.outputs['T'])
    em = knoten('ShaderNodeEmission')
    V.new(lu.outputs['E'], em.inputs[0])
    df = knoten('ShaderNodeBsdfDiffuse')
    V.new(c, df.inputs[0])
    if bump is not None and (hoeckerig or ziegel):
        b = knoten('ShaderNodeBump')
        b.inputs['Strength'].default_value = 0.6 if ziegel else hoeckerig
        b.inputs['Distance'].default_value = 0.08 if ziegel else 5.0
        V.new(bump, b.inputs['Height'])
        V.new(b.outputs[0], df.inputs['Normal'])
    sh = df.outputs[0]
    if blatt or zufall:
        tr = knoten('ShaderNodeBsdfTranslucent')
        V.new(c, tr.inputs[0])
        mx = knoten('ShaderNodeMixShader')
        mx.inputs[0].default_value = 0.4
        V.new(sh, mx.inputs[1])
        V.new(tr.outputs[0], mx.inputs[2])
        sh = mx.outputs[0]
    if rauh is not None:
        gl = knoten('ShaderNodeBsdfGlossy')
        gl.inputs['Roughness'].default_value = rauh
        gl.inputs[0].default_value = (0.8, 0.85, 0.9, 1)
        mx = knoten('ShaderNodeMixShader')
        mx.inputs[0].default_value = 0.16
        V.new(sh, mx.inputs[1])
        V.new(gl.outputs[0], mx.inputs[2])
        sh = mx.outputs[0]
    ad = knoten('ShaderNodeAddShader')
    V.new(sh, ad.inputs[0])
    V.new(em.outputs[0], ad.inputs[1])
    sh = ad.outputs[0]
    if alpha is not None:
        tp = knoten('ShaderNodeBsdfTransparent')
        mx = knoten('ShaderNodeMixShader')
        gt = knoten('ShaderNodeMath', operation='GREATER_THAN')
        gt.inputs[1].default_value = 0.45
        V.new(alpha, gt.inputs[0])
        V.new(gt.outputs[0], mx.inputs[0])
        V.new(tp.outputs[0], mx.inputs[1])
        V.new(sh, mx.inputs[2])
        sh = mx.outputs[0]
    V.new(sh, out.inputs[0])
    return m


# ---------------------------------------------------------------- Netze
def netz(name, V, F, stoffe, farbe=None, uv=None, glatt=False, ecken=4, welt_an=True, mat_i=None):
    """V in Spielkoordinaten (n, 3), F (m, ecken); farbe je Ecke des Netzes, uv je Flaechenecke"""
    V = np.asarray(V, np.float32)
    F = np.asarray(F, np.int32)
    me = bpy.data.meshes.new(name)
    co = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)
    me.vertices.add(len(co))
    me.vertices.foreach_set('co', co.ravel())
    me.loops.add(F.size)
    me.loops.foreach_set('vertex_index', F.ravel())
    me.polygons.add(len(F))
    me.polygons.foreach_set('loop_start', np.arange(len(F), dtype=np.int32) * ecken)
    if mat_i is not None:
        me.polygons.foreach_set('material_index', np.asarray(mat_i, np.int32))
    if farbe is not None:
        a = me.attributes.new('Farbe', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.concatenate([np.asarray(farbe, np.float32), np.ones((len(V), 1), np.float32)], 1).ravel())
    if uv is not None:
        u = me.uv_layers.new(name='UV')
        u.data.foreach_set('uv', np.asarray(uv, np.float32).ravel())
    me.update(calc_edges=True)
    if not glatt:
        me.shade_flat()
    for m in stoffe if isinstance(stoffe, (list, tuple)) else [stoffe]:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    if welt_an:
        bpy.context.scene.collection.objects.link(o)
    return o


def netz_ringe(name, X, Y, Z, farbe, m, zu=True):
    n, k = X.shape
    i = np.arange(n * k, dtype=np.int32).reshape(n, k)
    r = np.roll(i, -1, 1) if zu else i[:, 1:]
    l = i if zu else i[:, :-1]
    # Flaechen zeigen nach oben (im Spiel laeuft der Winkel im Uhrzeigersinn)
    F = np.stack([l[:-1], r[:-1], r[1:], l[1:]], -1).reshape(-1, 4)
    return netz(name, np.stack([X, Y, Z], -1).reshape(-1, 3), F, m, farbe.reshape(-1, 3), glatt=True)


def dreiecke(name, p, c, m):
    if len(p):
        netz(name, p, np.arange(len(p)).reshape(-1, 3), m, c, ecken=3)


class Bau:
    """sammelt Vierecke je Stoff"""

    def __init__(self):
        self.q = {}

    def viele(self, m, V, c, uv=None):
        V = np.asarray(V, np.float32)
        c = np.broadcast_to(np.asarray(c, np.float32), (len(V), 3)) if np.ndim(c) == 1 else np.asarray(c, np.float32)
        self.q.setdefault(m, []).append((V, c, np.zeros((len(V), 4, 2), np.float32) if uv is None else np.asarray(uv, np.float32)))

    def flaeche(self, m, pts, c, uv=None):
        if len(pts) == 3:
            pts = [*pts, pts[2]]
            uv = [*uv, uv[2]] if uv else None
        self.viele(m, [pts], np.asarray(c, np.float32)[None], [uv] if uv else None)

    def kasten(self, m, x, y, z, hw, hd, h, yaw, c, oben=None):
        cs, sn = math.cos(yaw), math.sin(yaw)
        e = [(x + u * cs - v * sn, z + u * sn + v * cs) for u, v in ((-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd))]
        V = [[(e[i][0], y, e[i][1]), (e[j][0], y, e[j][1]), (e[j][0], y + h, e[j][1]), (e[i][0], y + h, e[i][1])] for i, j in ((0, 1), (1, 2), (2, 3), (3, 0))]
        V.append([(a, y + h, b) for a, b in e])
        self.viele(m, V, np.array([c] * 4 + [oben or c], np.float32))

    def bauen(self, stoffe):
        for m, l in self.q.items():
            V, c, uv = (np.concatenate([a[i] for a in l]) for i in range(3))
            n = len(V)
            netz(m, V.reshape(-1, 3), np.arange(n * 4).reshape(-1, 4), stoffe[m], np.repeat(c, 4, 0), uv)


def band_legen(B, p, y, ok, a, b, hoch, c, m, hoehe):
    q = quer(p)
    l, r = p + q * a, p + q * b
    yl, yr = np.maximum(hoehe(l[:, 0], l[:, 1]), y - 0.1) + hoch, np.maximum(hoehe(r[:, 0], r[:, 1]), y - 0.1) + hoch
    L, R = np.stack([l[:, 0], yl, l[:, 1]], 1), np.stack([r[:, 0], yr, r[:, 1]], 1)
    V = np.stack([L[:-1], L[1:], R[1:], R[:-1]], 1)[ok[:-1] & ok[1:]]
    if len(V):
        B.viele(m, V, c)


def masten(B, p, q, ok, weit, hoehe, nah, schritt=13):
    holz, draht = [0.2, 0.15, 0.1], [0.05, 0.05, 0.05]
    vor = None
    for i in range(0, len(p), schritt):
        a = p[i] + q[i] * weit
        if not ok[i] or math.hypot(*a) < nah + 8 or math.hypot(*a) > 1100:
            vor = None
            continue
        y = float(hoehe(a[0], a[1]))
        w = math.atan2(q[i][1], q[i][0])
        B.kasten('ding', a[0], y - 0.5, a[1], 0.15, 0.15, 9.6, w, holz)
        B.kasten('ding', a[0], y + 8.3, a[1], 1.1, 0.07, 0.16, w, holz)
        spitz = [(a[0] + math.cos(w) * u, y + 8.6, a[1] + math.sin(w) * u) for u in (-1, 0, 1)]
        if vor:
            for s, e in zip(vor, spitz):
                s, e = np.array(s), np.array(e)
                k = [s + (e - s) * t - np.array([0, 4 * 0.9 * t * (1 - t), 0]) for t in np.linspace(0, 1, 7)]
                for u, v in zip(k[:-1], k[1:]):
                    B.flaeche('ding', [u, v, v + [0, 0.05, 0], u + [0, 0.05, 0]], draht)
        vor = spitz


def haus(B, h, y0, rng, laeden, art, fenster=True):
    w, d, yaw, x, z = h['w'], h['d'], h['yaw'], h['x'], h['z']
    if d > w:
        w, d, yaw = d, w, yaw + math.pi / 2
    cs, sn = math.cos(yaw), math.sin(yaw)
    W, D, Y = w / 2, d / 2, h['h'] + 0.4
    T = lambda u, y, v: (x + u * cs - v * sn, y0 + y, z + u * sn + v * cs)
    flach = h['roof'] == 'flat'
    oben = Y + (h.get('par', 0.8) if flach else 0)
    wand = np.array(h['wall']) * 0.94
    sockel = wand * 0.72
    laden = laeden[rng.integers(len(laeden))]
    hat = rng.random() < (0.35 if art == 'wueste' else 0.8)
    zahl = max(1, int(round(h['h'] / 3.4)))
    rahmen = [0.62, 0.59, 0.53] if art != 'gruen' else [0.66, 0.66, 0.64]
    for n, (a, b, len_) in enumerate((((-W, D), (W, D), w), ((W, -D), (-W, -D), w), ((W, D), (W, -D), d), ((-W, -D), (-W, D), d))):
        P = lambda t, y, r=0.0: T(a[0] + (b[0] - a[0]) * t + nx * r, y, a[1] + (b[1] - a[1]) * t + nz * r)
        nx, nz = (0, 1) if n == 0 else (0, -1) if n == 1 else (1, 0) if n == 2 else (-1, 0)
        B.flaeche('putz', [P(0, 0.9), P(1, 0.9), P(1, oben), P(0, oben)], wand)
        B.flaeche('putz', [P(0, -1), P(1, -1), P(1, 0.9), P(0, 0.9)], sockel)
        if not fenster:
            continue
        sp = max(1, int((len_ - 1.0) / (3.4 if art == 'wueste' else 3.0)))
        fw, fh = (0.42, 1.05) if art == 'wueste' else (0.5, 1.4)
        for s in range(zahl):
            for i in range(sp):
                if rng.random() < 0.12:
                    continue
                t = (i + 0.5) / sp
                g = lambda u: t + u / len_
                y1 = s * 3.4 + 0.4 + (0.95 if fh > 1.2 else 1.15)
                if s == 0 and n == 0 and i == sp // 2:
                    # Tuer
                    B.flaeche('putz', [P(g(-0.7), 0.3, 0.04), P(g(0.7), 0.3, 0.04), P(g(0.7), 2.75, 0.04), P(g(-0.7), 2.75, 0.04)], rahmen)
                    B.flaeche('ding', [P(g(-0.52), 0.3, 0.07), P(g(0.52), 0.3, 0.07), P(g(0.52), 2.55, 0.07), P(g(-0.52), 2.55, 0.07)], laden)
                    continue
                B.flaeche('putz', [P(g(-fw - 0.13), y1 - 0.14, 0.05), P(g(fw + 0.13), y1 - 0.14, 0.05), P(g(fw + 0.13), y1 + fh + 0.14, 0.05), P(g(-fw - 0.13), y1 + fh + 0.14, 0.05)], rahmen)
                zu = hat and rng.random() < 0.18
                B.flaeche('ding' if zu else 'glas', [P(g(-fw), y1, 0.08), P(g(fw), y1, 0.08), P(g(fw), y1 + fh, 0.08), P(g(-fw), y1 + fh, 0.08)], laden if zu else [0.035, 0.045, 0.055])
                if hat and not zu:
                    for q in (-1, 1):
                        k0, k1 = sorted((q * (fw + 0.1), q * (fw * 2 + 0.06)))
                        B.flaeche('ding', [P(g(k0), y1 - 0.05, 0.11), P(g(k1), y1 - 0.05, 0.11), P(g(k1), y1 + fh + 0.05, 0.11), P(g(k0), y1 + fh + 0.05, 0.11)], laden)
    top = h['top']
    if flach:
        t = 0.3
        B.flaeche('putz', [T(-W, Y, D), T(W, Y, D), T(W, Y, -D), T(-W, Y, -D)], top)
        for u0, v0, u1, v1 in ((-W, D - t, W, D), (-W, -D, W, -D + t), (-W, -D, -W + t, D), (W - t, -D, W, D)):
            B.flaeche('putz', [T(u0, oben, v0), T(u1, oben, v0), T(u1, oben, v1), T(u0, oben, v1)], wand * 1.05)
        for q in ((-W + t, D - t, W - t, D - t), (W - t, -D + t, -W + t, -D + t), (-W + t, -D + t, -W + t, D - t), (W - t, D - t, W - t, -D + t)):
            B.flaeche('putz', [T(q[0], Y, q[1]), T(q[2], Y, q[3]), T(q[2], oben, q[3]), T(q[0], oben, q[1])], wand * 0.9)
        for e in h.get('extras') or []:
            ex, ez = x + e['u'] * cs - e['v'] * sn, z + e['u'] * sn + e['v'] * cs
            B.kasten('putz', ex, y0 + Y, ez, e['w'] / 2, e['d'] / 2, e['h'], yaw, e.get('c') or list(wand))
        return
    pi, o = h.get('pitch') or 0.6, 0.55
    g, e = Y + pi * D, Y - pi * o
    sl = math.hypot(D + o, g - e)
    dk = np.array(top) * (0.85 + 0.3 * rng.random()) * [1.12, 0.98, 0.9]
    dick = 0.2
    if h['roof'] == 'gable':
        for s in (1, -1):
            B.flaeche('dach', [T(-W - o, e, s * (D + o)), T(W + o, e, s * (D + o)), T(W + o, g, 0), T(-W - o, g, 0)], dk, [(-W - o, 0), (W + o, 0), (W + o, sl), (-W - o, sl)])
            B.flaeche('putz', [T(-W - o, e - dick, s * (D + o)), T(W + o, e - dick, s * (D + o)), T(W + o, e, s * (D + o)), T(-W - o, e, s * (D + o))], [0.3, 0.22, 0.15])
            B.flaeche('putz', [T(s * W, Y, D), T(s * W, Y, -D), T(s * W, g, 0)], wand)
            for q in (1, -1):
                B.flaeche('putz', [T(s * (W + o), e - dick, q * (D + o)), T(s * (W + o), g - dick, 0), T(s * (W + o), g, 0), T(s * (W + o), e, q * (D + o))], [0.36, 0.28, 0.2])
    else:
        r = max(0, W - D)
        for s in (1, -1):
            B.flaeche('dach', [T(-W - o, e, s * (D + o)), T(W + o, e, s * (D + o)), T(r, g, 0), T(-r, g, 0)], dk, [(-W - o, 0), (W + o, 0), (r, sl), (-r, sl)])
            B.flaeche('dach', [T(s * (W + o), e, D + o), T(s * (W + o), e, -D - o), T(s * r, g, 0)], dk * 0.97, [(-D - o, 0), (D + o, 0), (0, sl)])
            B.flaeche('putz', [T(-W - o, e - dick, s * (D + o)), T(W + o, e - dick, s * (D + o)), T(W + o, e, s * (D + o)), T(-W - o, e, s * (D + o))], [0.3, 0.22, 0.15])
            B.flaeche('putz', [T(s * (W + o), e - dick, D + o), T(s * (W + o), e - dick, -D - o), T(s * (W + o), e, -D - o), T(s * (W + o), e, D + o)], [0.3, 0.22, 0.15])
    if rng.random() < 0.8:
        u, v = (rng.random() - 0.5) * W, D * 0.35 * (1 if rng.random() < 0.5 else -1)
        q = T(u, Y + pi * D * 0.4, v)
        B.kasten('putz', q[0], q[1], q[2], 0.35, 0.35, pi * D * 0.75 + 0.5, yaw, list(wand * 0.8), [0.1, 0.09, 0.08])


def kirche(B, x, z, y, yaw, K, art):
    cs, sn = math.cos(yaw), math.sin(yaw)
    wand = [0.68, 0.62, 0.52] if art != 'gruen' else [0.7, 0.69, 0.65]
    B.kasten('putz', x, y, z, 3, 3, 19, yaw, wand)
    for k in range(4):
        w = yaw + k * math.pi / 2
        p = (x + math.cos(w) * 3.06, z + math.sin(w) * 3.06)
        B.kasten('glas', p[0], y + 14, p[1], 0.05, 0.6, 2.6, w, [0.03, 0.03, 0.03])
        a = [(x + u * math.cos(w) - v * math.sin(w), y + 19, z + u * math.sin(w) + v * math.cos(w)) for u, v in ((3.4, -3.4), (3.4, 3.4))]
        B.flaeche('dach', [a[0], a[1], (x, y + 25, z)], [0.36, 0.14, 0.08], [(-3, 0), (3, 0), (0, 6)])


def schiff(B, x, y, z, lang, breit, yaw, rng):
    """Containerfrachter: Rumpf mit Bug, Aufbau mit Fensterbaendern, Schornstein, gestapelte Ladung"""
    cs, sn = math.cos(yaw), math.sin(yaw)
    lang *= 1.25
    T = lambda u, h, v: (x + u * lang * cs - v * breit / 2 * sn, y + h, z + u * lang * sn + v * breit / 2 * cs)
    rumpf = [[0.05, 0.075, 0.13], [0.22, 0.045, 0.035], [0.03, 0.032, 0.035], [0.06, 0.13, 0.11]][rng.integers(4)]
    form = [(-0.5, 0.78, 0.92), (-0.43, 0.97, 1), (0.27, 1, 1), (0.38, 0.8, 0.94), (0.45, 0.42, 0.68), (0.5, 0.03, 0.2)]
    for s in (1, -1):
        for (u0, a0, b0), (u1, a1, b1) in zip(form[:-1], form[1:]):
            h0, h1 = 8.2 + max(0, u0 - 0.3) * 16, 8.2 + max(0, u1 - 0.3) * 16
            B.flaeche('ding', [T(u0, -3, s * a0), T(u1, -3, s * a1), T(u1, 2.2, s * mix(a1, b1, 0.4)), T(u0, 2.2, s * mix(a0, b0, 0.4))], [0.26, 0.05, 0.035])
            B.flaeche('ding', [T(u0, 2.2, s * mix(a0, b0, 0.4)), T(u1, 2.2, s * mix(a1, b1, 0.4)), T(u1, h1, s * b1), T(u0, h0, s * b0)], rumpf)
            if s == 1:
                B.flaeche('ding', [T(u0, 7.4, b0), T(u1, 7.4, b1), T(u1, 7.4, -b1), T(u0, 7.4, -b0)], [0.25, 0.09, 0.06])
    B.flaeche('ding', [T(-0.5, -3, -0.78), T(-0.5, -3, 0.78), T(-0.5, 8.2, 0.92), T(-0.5, 8.2, -0.92)], rumpf)
    m = lambda u, v=0: T(u, 0, v)
    weiss = [0.74, 0.74, 0.71]
    a = m(-0.385)
    B.kasten('ding', a[0], y + 7.4, a[2], lang * 0.055, breit * 0.4, 13, yaw, weiss)
    for k in range(4):
        B.kasten('glas', a[0], y + 9 + k * 3, a[2], lang * 0.0555, breit * 0.385, 1.0, yaw, [0.03, 0.04, 0.05])
    B.kasten('ding', a[0], y + 20.4, a[2], lang * 0.04, breit * 0.52, 0.5, yaw, weiss)
    b = m(-0.452)
    B.kasten('ding', b[0], y + 7.4, b[2], lang * 0.018, breit * 0.13, 11.5, yaw, rumpf, [0.02, 0.02, 0.02])
    B.kasten('ding', a[0], y + 20.8, a[2], 0.25, 0.25, 6, yaw, [0.5, 0.5, 0.5])
    farben = [[0.42, 0.10, 0.06], [0.07, 0.17, 0.33], [0.10, 0.25, 0.17], [0.55, 0.27, 0.05], [0.5, 0.5, 0.48], [0.25, 0.05, 0.05], [0.09, 0.3, 0.33]]
    n = max(2, int(lang * 0.62 / 12.8))
    sp = max(2, int(breit * 0.92 / 2.6))
    for i in range(n):
        u = -0.27 + (i + 0.5) / n * 0.64
        hoch = rng.integers(2, 5)
        for j in range(sp):
            v = ((j + 0.5) / sp * 2 - 1) * 0.92 * (1 if u < 0.27 else 0.8)
            for k in range(max(0, hoch - rng.integers(0, 2))):
                q = m(u, v)
                B.kasten('ding', q[0], y + 8 + k * 2.6, q[2], 6.05, 1.22, 2.55, yaw, farben[rng.integers(len(farben))])


# ---------------------------------------------------------------- Pflanzen und Felsen
def baeume_lesen(daten, schnee):
    J = json.load(open(f'{daten}/baeume.json'))
    f = lambda s, t=np.float32: np.frombuffer(base64.b64decode(s), t)
    rinde = stoff('Rinde', schnee=0, farbe=(0.13, 0.095, 0.065))
    laub = stoff('Laub', schnee=schnee, blatt=f'{daten}/zweige.png')
    G = {}
    for art, l in J.items():
        for s in l:
            p1, p2 = f(s['laub']['pos']).reshape(-1, 3), f(s['rinde']['pos']).reshape(-1, 3)
            i1, i2 = f(s['laub']['idx'], np.uint32).astype(np.int32).reshape(-1, 3), f(s['rinde']['idx'], np.uint32).astype(np.int32).reshape(-1, 3)
            F = np.concatenate([i1, i2 + len(p1)])
            uv = np.concatenate([f(s['laub']['uv']).reshape(-1, 2), f(s['rinde']['uv']).reshape(-1, 2)])
            uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1)[F.ravel()]
            c = np.concatenate([f(s['laub']['col']).reshape(-1, 3) * [1.35, 1.25, 1.1], np.ones_like(p2)])
            o = netz(art, np.concatenate([p1, p2]), F, [laub, rinde], c, uv, ecken=3, welt_an=False, mat_i=[0] * len(i1) + [1] * len(i2))
            G.setdefault(art, []).append(([o], s['hoehe']))
    return G


def _blaetter(rng, p, gross, runter=0.0):
    """kleine Vierecke in zufaelliger Lage um die Punkte p: gibt der Krone eine lockere Kante"""
    n = len(p)
    a, b = rng.normal(size=(n, 3)), rng.normal(size=(n, 3))
    a[:, 1] -= runter
    a /= np.linalg.norm(a, axis=1)[:, None]
    b = np.cross(a, b)
    b /= np.linalg.norm(b, axis=1)[:, None]
    g = gross * (0.6 + 0.8 * rng.random((n, 1)))
    return np.stack([p - a * g - b * g * 0.7, p + a * g - b * g * 0.5, p + a * g + b * g * 0.6, p - a * g + b * g * 0.8], 1).reshape(-1, 3)


def fernbaeume(schnee):
    rng = np.random.default_rng(5)
    m = {'fernnadel': stoff('Nadelwald', schnee=schnee, zufall=0.25, koernung=(0.6, 0.3)), 'fernlaub': stoff('Laubwald', schnee=schnee, zufall=0.35, koernung=(0.6, 0.3)),
         'busch': stoff('Busch', schnee=schnee, zufall=0.4, koernung=(2.0, 0.3))}
    out = {}
    for name in m:
        for _ in range(3):
            n = 330 if name != 'busch' else 170
            if name == 'fernnadel':
                y = rng.random(n) ** 1.35
                r = (1 - y) * 0.2 * (0.75 + 0.25 * np.cos(y * 60)) + 0.01
                w = rng.random(n) * 6.283
                p = np.stack([np.cos(w) * r, 0.1 + y * 0.9, np.sin(w) * r], 1)
                V, c0, c1 = _blaetter(rng, p, 0.05, 0.5), [0.034, 0.052, 0.024], [0.115, 0.15, 0.068]
            else:
                k = 5 if name == 'fernlaub' else 4
                mitte = rng.normal(size=(k, 3)) * ([0.17, 0.1, 0.17] if name == 'fernlaub' else [0.26, 0.05, 0.26]) + ([0, 0.62, 0] if name == 'fernlaub' else [0, 0.3, 0])
                d = rng.normal(size=(n, 3))
                d /= np.linalg.norm(d, axis=1)[:, None]
                p = mitte[rng.integers(k, size=n)] + d * (0.24 if name == 'fernlaub' else 0.26) * (0.75 + 0.3 * rng.random((n, 1)))
                p[:, 1] = np.maximum(p[:, 1], 0.03)
                V = _blaetter(rng, p, 0.075)
                c0, c1 = ([0.05, 0.07, 0.024], [0.18, 0.21, 0.08]) if name == 'fernlaub' else ([0.085, 0.095, 0.042], [0.25, 0.25, 0.13])
            t = np.clip((V[:, 1:2] - 0.1) / 0.8, 0, 1) * 0.8 + 0.2 * rng.random((len(V), 1))
            o = netz(name, V, np.arange(len(V)).reshape(-1, 4), m[name], np.array(c0) + (np.array(c1) - c0) * t, welt_an=False)
            out.setdefault(name, []).append(o)
    return out


def felsen(m, farbe):
    import bmesh
    rng = np.random.default_rng(9)
    out = []
    for k in range(3):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.5)
        V = np.array([v.co[:] for v in bm.verts], np.float32)
        F = np.array([[v.index for v in f.verts] for f in bm.faces], np.int32)
        bm.free()
        # kantig: an zufaelligen Ebenen abgeschnitten
        for _ in range(11):
            n = rng.normal(size=3)
            n /= np.linalg.norm(n)
            t = V @ n - (0.27 + 0.16 * rng.random())
            V -= np.maximum(t, 0)[:, None] * n
        V *= 1 + 0.12 * (noise(V[:, 0:1] * 7 + 9, V[:, 1:2] * 7 + V[:, 2:3] * 5, k) - 0.5)
        V[:, 1] = V[:, 1] * 0.8 + 0.2
        out.append(netz(f'Fels{k}', V, F, m, np.broadcast_to(farbe, V.shape), ecken=3, welt_an=False))
    return out


def streuen(name, teile, x, y, z, gross, dreh):
    """je Stelle ein kleines Viereck, auf dem Blender die Vorlage wiederholt (Groesse = Kantenlaenge)"""
    n = len(x)
    if not n:
        return
    g, d = np.asarray(gross, np.float32) / 2, np.asarray(dreh, np.float32)
    e = [(np.cos(d + a) * g * math.sqrt(2), np.sin(d + a) * g * math.sqrt(2)) for a in (0.785, 2.356, 3.927, 5.498)]
    V = np.stack([np.stack([x + a, y, z - b], 1) for a, b in e], 1).reshape(-1, 3)
    o = netz(name, V, np.arange(n * 4).reshape(-1, 4), [])
    o.instance_type = 'FACES'
    o.use_instance_faces_scale = True
    o.show_instancer_for_render = False
    for t in teile:
        k = bpy.data.objects.new(f'{name}-{t.name}', t.data)
        k.parent = o
        bpy.context.scene.collection.objects.link(k)


def see(y):
    m = bpy.data.materials.new('Meer')
    m.use_nodes = True
    m.node_tree.nodes.clear()
    h, out = m.node_tree.nodes.new('ShaderNodeHoldout'), m.node_tree.nodes.new('ShaderNodeOutputMaterial')
    m.node_tree.links.new(h.outputs[0], out.inputs[0])
    netz('Meer', [(-9000, y, -9000), (9000, y, -9000), (9000, y, 9000), (-9000, y, 9000)], [[0, 1, 2, 3]], m)


# ---------------------------------------------------------------- Aufnahme
def rundbild(auge, unten, oben, w, h, proben, datei, von=-180.0, bis=180.0, dreh=0.0):
    """Zylinderbild: Mitte des vollen Kreises zeigt nach -z des Spiels, nach rechts im Uhrzeigersinn"""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('Auge')
    o = bpy.data.objects.new('Auge', cam)
    sc.collection.objects.link(o)
    o.location = (0, 0, auge)
    o.rotation_euler = (math.pi / 2, 0, -dreh)
    cam.type = 'PANO'
    cam.clip_start, cam.clip_end = 1, 20000
    c = cam if hasattr(cam, 'panorama_type') else cam.cycles
    c.panorama_type = 'EQUIRECTANGULAR'
    c.latitude_min, c.latitude_max = math.radians(unten), math.radians(oben)
    c.longitude_min, c.longitude_max = math.radians(von), math.radians(bis)
    sc.camera = o
    r = sc.render
    r.engine = 'CYCLES'
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    r.film_transparent = True
    r.threads_mode, r.threads = 'FIXED', 6
    r.filter_size = 1.2
    y = sc.cycles
    y.device = 'CPU'
    y.samples = proben
    y.use_adaptive_sampling = True
    y.adaptive_threshold = 0.06
    y.adaptive_min_samples = 8
    y.use_denoising = True
    y.denoiser = 'OPENIMAGEDENOISE'
    y.max_bounces, y.diffuse_bounces, y.glossy_bounces, y.transmission_bounces, y.transparent_max_bounces = 3, 2, 1, 2, 16
    y.caustics_reflective = y.caustics_refractive = False
    s = r.image_settings
    s.file_format, s.color_mode, s.color_depth = 'OPEN_EXR', 'RGBA', '16'
    r.filepath = os.path.abspath(datei)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(o)
