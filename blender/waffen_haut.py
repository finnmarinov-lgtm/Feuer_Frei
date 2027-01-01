"""Haut der Waffen (waffen_bau.py): Werkstoffe, Abnutzung, Aufschriften, gemalt im Raum statt auf dem Bild.

Vor dem Malen backt Cycles zwei Bilder: ao (wo wenig Licht hinkommt, dort sammelt sich Schmutz) und kante (wo eine Ecke
vorsteht, dort ist der Lack ab). Jeder Werkstoff (STOFFE) malt sein Feld damit an, danach kommen die Besonderheiten der
Waffe (Aufschriften, Fugen, Ruß). Ergebnis in blender/waffen/: <name>_haut.webp (Farbe), <name>_nor.webp (Relief) und
<name>_arm.webp (rot Verdeckung, grün Rauheit, blau Metall). Liegen sie da, werden sie genommen; neu malen: WAFFEN_NEU=1.
"""
import math
import os
import bpy
import numpy as np
from lib import _bsdf, empty, parent_all
from hercules_textur import Feld, Maler as _Maler, ausdehnen, halbieren, rausch, rgb, sichern, stufe, weich
from waffen_bau import Bau, dreiecke, objekt, packen

ORT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'waffen')
f32 = np.float32

STAUB = rgb(122, 110, 88)
RUSS = rgb(22, 20, 19)
BLANK = rgb(152, 152, 150)
WEISS = rgb(206, 204, 190)
GELB = rgb(204, 160, 40)
ROT = rgb(150, 38, 28)


class Maler(_Maler):
    """wie bei den Flugzeugen, aber sparsamer (kein Licht) und mit den gebackenen Bildern"""

    def __init__(self, netz, objekte, N, ao, kante):
        self.netz, self.N = netz, N
        self.P, self.Nr = np.zeros((N, N, 3), f32), np.zeros((N, N, 3), f32)
        self.da = np.zeros((N, N), bool)
        for o in objekte:
            self.rastern(o)
        self.col = np.zeros((N, N, 3), f32)
        self.rau, self.met = np.full((N, N), 0.5, f32), np.zeros((N, N), f32)
        self.hoch, self.fuge = np.zeros((N, N), f32), np.zeros((N, N), f32)
        self.niet = self.schmutz = self.fuge
        self.licht = np.broadcast_to(np.zeros(1, f32), (N, N, 3))
        self.ao, self.kante = ao, kante

    def feld(self, name):
        F = Feld(self, name)
        F.ao, F.kante = self.ao[F.s], self.kante[F.s]
        F.rng = np.random.default_rng(sum(ord(c) * (i + 3) for i, c in enumerate(name)))
        return F


# ---------- Werkzeuge ----------
def r3(F, k, o=3, s=0.0, y=None):
    """Rauschen im Raum, k = Zellen je Meter (y: entlang der Waffe anders gestreckt)"""
    return rausch((F.x + s) * k, (F.y + s) * (k if y is None else y), (F.z + s) * k, o)


def kratzer(F, zahl, lang=(0.01, 0.06), breit=0.0004, laengs=0.7):
    """feine Kratzer (Maske), meist längs"""
    m = np.zeros_like(F.u)
    u0, u1, v0, v1 = F.u.min(), F.u.max(), F.v.min(), F.v.max()
    zahl = int(zahl * max(1, (u1 - u0) * (v1 - v0) / 0.01))
    for _ in range(min(zahl, 260)):
        a = F.rng.normal(0, 0.16) if F.rng.random() < laengs else F.rng.random() * math.pi
        l = lang[0] + F.rng.random() ** 2 * (lang[1] - lang[0])
        cu, cv = u0 + F.rng.random() * (u1 - u0), v0 + F.rng.random() * (v1 - v0)
        c, s = math.cos(a), math.sin(a)
        i0 = (np.abs(F.u - cu) < l) & (np.abs(F.v - cv) < l)
        if not i0.any():
            continue
        du, dv = F.u[i0] - cu, F.v[i0] - cv
        t = du * c + dv * s
        d = -du * s + dv * c + math.sin(cu * 999) * 0.12 * t * t / l
        st = (0.35 + 0.65 * F.rng.random()) * np.clip(1 - (2 * t / l) ** 2, 0, 1) ** 0.5
        m[i0] = np.maximum(m[i0], st * np.clip(max(breit * F.k, 1) / 2 + 0.5 - np.abs(d) * F.k, 0, 1))
    return m


def schmutz(F, stark=0.6, farbe=STAUB, ab=0.75):
    """Staub und Fett in Ecken und Fugen"""
    a = stufe(ab, 0.15, F.ao + (r3(F, 90) - 0.5) * 0.35) * stark
    F.farbe(farbe * 0.55, a)
    F.setze(a, rau=0.88, met=0.0)


def abrieb(F, farbe, rau, met, stark=0.9, ab=0.42, weit=0.3, k=(70, 300)):
    """vorstehende Kanten: Lack oder Brünierung fleckig ab"""
    a = stufe(ab, ab + weit, F.kante + (r3(F, k[0], 3) - 0.5) * 0.75 + (r3(F, k[1], 2) - 0.5) * 0.35) * stark
    F.farbe(farbe, a)
    F.setze(a, rau=rau, met=met)
    return a


def grundton(F, farbe, rau, met, wolke=0.16, korn=0.06):
    n, g = r3(F, 26, 4), r3(F, 900, 2)
    F.farbe(np.asarray(farbe, f32), np.ones_like(F.u))
    F.col *= (1 + (n - 0.5) * 2 * wolke + (g - 0.5) * 2 * korn)[..., None]
    F.setze(np.ones_like(F.u), rau=rau, met=met)
    F.rau += (n - 0.5) * 0.18 + (g - 0.5) * 0.1


def rillen(F, a, teilung, tief=0.0003, wo=1.0, dunkel=0.25):
    """Rändelung oder Griffrillen quer zu a (Meter)"""
    w = 0.5 + 0.5 * np.cos(2 * math.pi * a / teilung)
    F.hoch += tief * w * wo
    F.col *= (1 - dunkel * (1 - w) * wo)[..., None]


def karo(F, a, b, teilung, tief=0.0003, wo=1.0):
    """Fischhaut: zwei Scharen schräger Rillen"""
    p, q = (a + b) / teilung, (a - b) / teilung
    w = np.minimum(np.abs((p % 1) - 0.5), np.abs((q % 1) - 0.5)) * 2
    F.hoch += tief * w * wo
    F.col *= (1 - 0.3 * (1 - w) * wo)[..., None]


def schweissnaht(F, d, laengs, breit=0.004, wo=1.0):
    """Schweißraupe: geschuppter Wulst, daneben Anlauffarben"""
    w = stufe(1.0, 0.35, np.abs(d) / (breit / 2)) * wo
    schuppe = 0.5 + 0.5 * np.cos(2 * math.pi * (laengs / 0.0016 + 3 * (d / breit) ** 2))
    F.hoch += w * (0.0006 + 0.0003 * schuppe)
    F.farbe(rgb(74, 66, 58), stufe(3.2, 1.0, np.abs(d) / (breit / 2)) * 0.35 * wo)
    F.farbe(rgb(92, 88, 84), w * (0.35 + 0.4 * schuppe))
    F.setze(w, rau=0.5, met=0.9)


def einschnitt(F, d, w=0.0006, tief=0.0004, wo=1.0):
    """Fuge oder Gravur: d = Abstand zur Linie"""
    l = F.linie(d, w) * wo
    F.col *= (1 - 0.72 * l)[..., None]
    F.hoch -= tief * l
    F.setze(l, rau=0.85)


def rahmen(a, b, ca, cb, w, h, r=0.002):
    """Abstand zum Rand eines gerundeten Rechtecks (innen negativ)"""
    qx, qy = np.abs(a - ca) - w / 2 + r, np.abs(b - cb) - h / 2 + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def aufkleber(F, a, b, ca, cb, w, h, farbe, rand=None, deck=0.94, r=0.0015):
    """Aufkleber: leicht erhaben, an den Ecken abgewetzt; liefert die Maske"""
    d = rahmen(a, b, ca, cb, w, h, r)
    ab = stufe(0.72, 0.56, r3(F, 160, 3) - 0.10 * stufe(-0.004, 0.0, d) * 1.6)
    m = F.flaeche(d) * ab * deck
    F.farbe(farbe, m)
    F.setze(m, rau=0.45, met=0.0)
    F.hoch += 0.00012 * F.flaeche(d)
    if rand is not None:
        F.farbe(rand, F.linie(d + 0.0011, 0.0007) * m)
    return m


def warndreieck(F, a, b, ca, cb, h, farbe=GELB):
    """dreieckiges Warnzeichen mit Ausrufezeichen, h = Höhe"""
    x, y = a - ca, b - cb + h / 3
    s = h / math.sqrt(3) * 2
    d = np.maximum(-y, np.abs(x) * math.cos(math.pi / 6) + y * 0.5 - s * 0.5 * math.cos(math.pi / 6))
    F.farbe(rgb(24, 22, 20), F.flaeche(d))
    F.farbe(farbe, F.flaeche(d + h * 0.07))
    F.farbe(rgb(24, 22, 20), F.flaeche(np.maximum(np.abs(x) - h * 0.045, np.abs(y - h * 0.42) - h * 0.17)) + F.flaeche(np.hypot(x, y - h * 0.16) - h * 0.05))


def druck(F, text, a, b, ca, cb, h, farbe=WEISS, deck=0.85, abgewetzt=0.5):
    """aufgemalte Schrift, stellenweise abgerieben"""
    F.schrift(text, a, b, ca, cb, h, farbe, deck, 1 - abgewetzt * stufe(0.5, 0.68, r3(F, 110, 3)))


# ---------- Werkstoffe ----------
def stahl(F, ton=1.0, rau=0.42, ab=0.40, stark=0.85, kratz=9, dreck=0.5):
    """brünierter Waffenstahl"""
    grundton(F, rgb(60, 61, 65) * ton, rau, 0.86, 0.12, 0.05)
    k = kratzer(F, kratz)
    F.farbe(rgb(112, 112, 114), k * 0.5)
    F.setze(k * 0.5, rau=0.3)
    schmutz(F, dreck)
    abrieb(F, BLANK * 0.86, 0.3, 1.0, stark, ab)
    F.hoch += (r3(F, 700, 2) - 0.5) * 0.00002


def lack(F, farbe=rgb(92, 98, 70), rau=0.66, ab=0.36, stark=0.92, kratz=7, dreck=0.6, grund=rgb(58, 56, 50), flecken=0.5):
    """Tarnlack auf Metall: an den Kanten erst Grundierung, dann blankes Metall"""
    grundton(F, farbe, rau, 0.0, 0.10, 0.05)
    b = r3(F, 9, 3)
    F.farbe(np.clip(np.asarray(farbe) * 1.22 + 0.02, 0, 1), stufe(0.5, 0.8, b) * 0.35)
    k = kratzer(F, kratz)
    F.farbe(np.clip(np.asarray(farbe) * 1.45 + 0.05, 0, 1), k * 0.55)
    schmutz(F, dreck)
    abrieb(F, grund, 0.6, 0.3, stark, ab - 0.06, 0.12)
    abrieb(F, BLANK * 0.8, 0.36, 1.0, stark, ab + 0.10, 0.16)
    if flecken:                                              # einzelne abgeplatzte Stellen in der Fläche
        a = stufe(0.735, 0.76, r3(F, 48, 3, 3.1)) * flecken
        F.farbe(grund, a)
        F.setze(a, rau=0.55, met=0.4)
        F.hoch -= a * 0.00008
    F.hoch += (r3(F, 520, 2) - 0.5) * 0.00003


def gfk(F, farbe=rgb(94, 99, 72), rau=0.6, kratz=10, dreck=0.45):
    """Startrohr aus Glasfaser: mattes Oliv, Wickelspuren, lange helle Scheuerstellen"""
    grundton(F, farbe, rau, 0.0, 0.10, 0.05)
    w = np.sin((F.u * 0.72 + F.v) / 0.0052 * math.pi) * np.sin((F.u * 0.72 - F.v) / 0.0052 * math.pi)
    F.hoch += w * 0.00003
    F.col *= (1 + 0.022 * w)[..., None]
    scheuer = stufe(0.56, 0.78, rausch(F.u * 7, F.v * 46, F.u * 0, 4))
    F.farbe(np.clip(np.asarray(farbe) * 1.28 + 0.03, 0, 1), scheuer * 0.4)
    F.setze(scheuer * 0.6, rau=0.5)
    k = kratzer(F, kratz, (0.012, 0.09))
    F.farbe(rgb(168, 164, 132), k * 0.5)
    schmutz(F, dreck)
    abrieb(F, rgb(150, 144, 112), 0.7, 0.0, 0.8, 0.44)


def holz(F, farbe=rgb(126, 74, 38), rau=0.46, dreck=0.7):
    """lackiertes Nussholz mit Maserung längs, Dellen und dunklen, speckigen Stellen"""
    warp = r3(F, 14, 3, y=3.2)
    ringe = 0.5 + 0.5 * np.sin(2 * math.pi * (F.x * 95 + F.z * 60 + warp * 5.2))
    fein = rausch(F.x * 900, F.y * 26, F.z * 900, 2)
    pore = stufe(0.62, 0.8, rausch(F.x * 1500 + 5, F.y * 60, F.z * 1500, 2))
    grundton(F, farbe, rau, 0.0, 0.10, 0.0)
    F.col *= (1.08 - 0.34 * stufe(0.55, 0.98, ringe) - 0.26 * (fein - 0.5) - 0.28 * pore)[..., None]
    F.farbe(rgb(58, 32, 18), stufe(0.52, 0.8, r3(F, 11, 3, 4.0, 5)) * 0.4)
    F.rau += (fein - 0.5) * 0.1 + pore * 0.2
    F.hoch += -pore * 0.00006 + (fein - 0.5) * 0.00004
    k = kratzer(F, 6, (0.006, 0.03), 0.0006, 0.4)
    F.farbe(rgb(74, 44, 26), k * 0.7)
    F.hoch -= k * 0.00012
    schmutz(F, dreck, rgb(66, 48, 32), 0.8)
    abrieb(F, rgb(176, 122, 70), 0.62, 0.0, 0.75, 0.40)


def polymer(F, farbe=rgb(42, 43, 45), rau=0.6, dreck=0.45, narbe=0.00005):
    grundton(F, farbe, rau, 0.0, 0.08, 0.05)
    F.hoch += (r3(F, 850, 2) - 0.5) * narbe * 2
    k = kratzer(F, 6)
    F.farbe(np.asarray(farbe) * 1.7 + 0.03, k * 0.5)
    schmutz(F, dreck)
    abrieb(F, np.asarray(farbe) * 1.65 + 0.04, 0.42, 0.0, 0.7, 0.40)


def gummi(F, farbe=rgb(30, 30, 31), dreck=0.5):
    grundton(F, farbe, 0.86, 0.0, 0.10, 0.08)
    schmutz(F, dreck)
    abrieb(F, rgb(66, 64, 60), 0.78, 0.0, 0.6, 0.45)


def seele(F):
    """Innenseite des Rohrs: Ruß"""
    grundton(F, RUSS, 0.82, 0.2, 0.3, 0.05)
    F.farbe(rgb(70, 62, 54), stufe(0.5, 0.75, r3(F, 40)) * 0.35)


def blank(F, ton=1.0, rau=0.34, dreck=0.6):
    """blankes Metall (Edelstahl, Aluminium)"""
    grundton(F, BLANK * ton, rau, 1.0, 0.07, 0.04)
    k = kratzer(F, 12)
    F.farbe(BLANK * 0.6, k * 0.5)
    F.rau += k * 0.12
    schmutz(F, dreck)
    F.col *= (0.9 + 0.2 * r3(F, 300, 2, y=40))[..., None]


def messing(F):
    grundton(F, rgb(178, 138, 72), 0.34, 1.0, 0.12, 0.04)
    schmutz(F, 0.6, rgb(80, 60, 36))


def gurt(F, farbe=rgb(98, 94, 66)):
    """Trageriemen: Gewebe, an den Kanten ausgefranst"""
    grundton(F, farbe, 0.93, 0.0, 0.14, 0.08)
    a, b = np.sin(F.u / 0.0011 * math.pi), np.sin(F.v / 0.0016 * math.pi)
    w = np.where(np.sign(a) * np.sign(b) > 0, np.abs(a), np.abs(b))
    F.hoch += w * 0.00022
    F.col *= (0.78 + 0.34 * w)[..., None]
    schmutz(F, 0.5)
    abrieb(F, np.asarray(farbe) * 1.3, 0.95, 0.0, 0.5, 0.45)


def glas(F, farbe=rgb(74, 34, 10)):
    """vergütete Linse: dunkel, spiegelnd, zum Rand dunkler"""
    F.farbe(farbe, np.ones_like(F.u))
    F.col *= (0.55 + 0.6 * F.ao)[..., None]
    F.setze(np.ones_like(F.u), rau=0.05, met=0.55)


def schraubenkopf(F, schlitz=True):
    """Pol am Ende von u: Schlitz und Rand gemalt"""
    stahl(F, 1.15, 0.36, 0.5, 0.6, 2, 0.3)
    R = F.v.max() / (2 * math.pi) if F.v.max() > 0 else 0.004
    rad = np.maximum(0, F.u.max() - 4 / F.k - F.u)
    w = F.v / R
    F.col *= (1 - 0.35 * stufe(R * 0.75, R * 0.95, rad))[..., None]
    if schlitz:
        d = np.where(rad < R * 0.8, np.abs(rad * np.sin(w)) - R * 0.13, 1)
        m = F.flaeche(d)
        F.farbe(RUSS, m * 0.9)
        F.setze(m, rau=0.9, met=0.1)


STOFFE = {'stahl': stahl, 'lack': lack, 'gfk': gfk, 'holz': holz, 'polymer': polymer, 'gummi': gummi, 'seele': seele, 'blank': blank,
          'messing': messing, 'gurt': gurt, 'glas': glas, 'schraube': schraubenkopf}


# ---------- Backen ----------
def _backen(o, skin, N, art, weit, proben):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = proben
    sc.cycles.use_denoising = False
    sc.render.threads_mode, sc.render.threads = 'FIXED', 6
    sc.world = sc.world or bpy.data.worlds.new('W')
    im = bpy.data.images.new('back', N, N, alpha=False, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    nt = skin.node_tree
    aus = next(q for q in nt.nodes if q.type == 'OUTPUT_MATERIAL')
    alt = aus.inputs['Surface'].links[0].from_socket
    k, a, e = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeAmbientOcclusion'), nt.nodes.new('ShaderNodeEmission')
    k.image = im
    a.inside = art == 'kante'
    a.samples = 6
    a.inputs['Distance'].default_value = weit
    nt.links.new(a.outputs['AO'], e.inputs['Color'])
    nt.links.new(e.outputs['Emission'], aus.inputs['Surface'])
    nt.nodes.active = k
    for q in sc.objects:
        q.select_set(q is o)
    bpy.context.view_layer.objects.active = o
    sc.render.bake.margin = 4
    bpy.ops.object.bake(type='EMIT')
    w = np.zeros(N * N * 4, f32)
    im.pixels.foreach_get(w)
    nt.links.new(alt, aus.inputs['Surface'])
    for q in (k, a, e):
        nt.nodes.remove(q)
    bpy.data.images.remove(im)
    return w.reshape(N, N, 4)[::-1, :, 0].copy()


def _doppelt(a):
    return np.repeat(np.repeat(a, 2, 0), 2, 1)


def malen(name, n, N, extra, weit=0.05, scharf=0.0035, guete=(82, 76, 74), ohne=('Flug',), aufraeumen=None):
    """backen, malen, sichern. extra: {Feld: Funktion(F)}, ohne: bewegliche Teile, die beim Backen fehlen"""
    skin = bpy.data.materials.new('Backen')
    if skin.node_tree is None:
        skin.use_nodes = True
    teile = set(n.teile)
    haupt = objekt(n, 'Backen', skin, N, teile - set(ohne))
    ao = _doppelt(weich(_backen(haupt, skin, N // 2, 'ao', weit, 20), 2))
    kante = 1 - weich(_backen(haupt, skin, N, 'kante', scharf, 6), 2)
    liste = [haupt]
    fest = {f for f, t in zip(n.feld, n.teile) if t not in ohne}
    rest = objekt(n, 'Rest', skin, N, teile & set(ohne), nur=set(n.feld) - fest)
    if rest:
        liste.append(rest)
    m = Maler(n, liste, N, ao, kante)
    for f, stoff in n.stoffe.items():
        F = m.feld(f)
        if f not in fest:
            F.ao[...] = 1
            F.kante[...] = 0
        art, mehr = (stoff, {}) if isinstance(stoff, str) else stoff
        STOFFE[art](F, **mehr)
        for q, fn in extra.items():
            if f == q or (q.endswith('*') and f.startswith(q[:-1])):
                fn(F)
    a = np.clip(m.ao, 0, 1)
    # die Schatten halb in die Farbe (auch bei hellem Himmel sichtbar), ganz in den roten Kanal für Skins
    m.col *= (0.42 + 0.58 * a ** 0.9)[..., None]
    m.col = np.clip(m.col, 0, 1)
    rau = np.clip(m.rau, 0.04, 1)
    met = np.clip(m.met, 0, 1)
    ausdehnen(m.da, m.col, m.hoch, rau, met, a, n=6)
    k = np.full((N, N), 1000.0, f32)
    for f in n.felder.values():
        k[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']] = f['k']
    h = m.hoch
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
    nor = np.stack([-dx, dy, np.ones_like(h)], -1)
    if N > 1024:
        nor = halbieren(nor)
        rau, met, a = halbieren(rau), halbieren(met), halbieren(a)
    nor /= np.linalg.norm(nor, axis=-1, keepdims=True)
    sichern(name + '_haut', m.col, guete[0], ORT)
    sichern(name + '_nor', nor * 0.5 + 0.5, guete[1], ORT)
    sichern(name + '_arm', np.stack([a, rau, met], -1), guete[2], ORT)
    for o in liste:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.materials.remove(skin)


def werkstoff(name, bild):
    """Material der Waffe mit den gemalten Bildern"""
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    nt, b = m.node_tree, _bsdf(m)

    def tex(art, farbe):
        t = nt.nodes.new('ShaderNodeTexImage')
        n = f'{bild}_{art}'
        t.image = bpy.data.images.get(n) or bpy.data.images.load(os.path.join(ORT, n + '.webp'))
        t.image.name = n
        t.image.colorspace_settings.name = 'sRGB' if farbe else 'Non-Color'
        return t.outputs['Color']
    nt.links.new(tex('haut', True), b.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex('arm', False), sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tex('nor', False), nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


def bauen(titel, bild, form, N, extra, punkte, skala=24.0, weit=0.05, scharf=0.0035, arme=None):
    """ganze Waffe: feine und grobe Fassung auf einer Haut. form(n) baut die Teile, punkte: {Name: Ort} der Leerobjekte und
    Gelenke (Gelenke heißen wie die beweglichen Teile), arme(): Hände und Ärmel der Ich-Ansicht (build_models.py)"""
    root = empty(titel)
    n = Bau(True)
    form(n)
    packen(n, N, 4, skala)
    g = Bau(False, n)
    form(g)
    if os.environ.get('WAFFEN_NEU') or not all(os.path.exists(os.path.join(ORT, f'{bild}_{k}.webp')) for k in ('haut', 'nor', 'arm')):
        malen(bild, n, N, extra, weit, scharf)
    knoten = {k: empty(k, p) for k, p in punkte.items()}
    zahl = {}
    for gruppe, tag in (('lack', 'Lack'), ('teile', 'Haut')):
        if gruppe not in n.gruppen:
            continue
        m = werkstoff(titel + tag, bild)
        for netz, art in ((n, 'Fein'), (g, 'Grob')):
            for t in dict.fromkeys(netz.teile):
                # die Rakete im Flug sieht man nur von außen, da reicht die grobe Fassung
                if t == 'Flug' and art == 'Fein':
                    continue
                o = objekt(netz, f'{"" if t == "fest" else t}{"" if gruppe == "teile" else "Lack"}{art}', m, N, {t}, gruppe, knoten.get(t))
                if o:
                    zahl[art, t] = zahl.get((art, t), 0) + dreiecke(o)
    print(f'{titel}: ' + ', '.join(f'{a} {t} {z}' for (a, t), z in zahl.items()))
    if arme:
        arme()
    parent_all(root)
    return root
