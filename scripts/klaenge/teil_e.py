# Umgebung je Karte: leise, lange Schleifen
from dsp import *
from klang import klang, schleifen
from teil_a import band
# Platz fuer Schritte: um 1,8 kHz leiser
def STILL(x): return eq(x, 1800, -8, 0.5)
def bett(x, L, ab=0.5): return ring(gleich(x, 1.5, 0.75), L, 1.0, 0.0, ab)
@schleifen('umgebung-hof', 'Umgebung Hof: Wind zwischen den Mauern, ferne Stadt', 'Umgebung', fest=True, kbit=24)
def _():
    L = 9.0; w = bett(E('wind/open', 0, 14), L); s = bett(E('city/distant', 0, 20), L); k = kreis(L, [(st(E('gate/metal', 0, cut=(0.02, 0.5)), -3), 3.1, -3), (st(E('gate/metal', 2, cut=(0.02, 0.45)), -5), 7.4, -6)])
    return ringfilter(lagen(L, (w, 0), (s, -6), (ringfilter(k, lambda z: lp(z, 1800)), -21)), lambda z: STILL(hp(lp(z, 9000, 2), 70, 2))), L
@schleifen('umgebung-halle', 'Umgebung Halle: Brummen, Zug, knackendes Blech', 'Umgebung', fest=True, kbit=24)
def _():
    L = 9.0; r = np.random.default_rng(4); h = bett(E('fridge/hum', 0, 20), L); w = bett(E('wind/window', 0, 12), L); f = bett(st(E('factory/workshop', 0, 20), -5), L); ev = []
    for t in (1.7, 4.4, 4.62, 7.9): ev.append((raum(abkling(st(E('hit/metal', r.integers(2), cut=(0, 0.5)), r.uniform(-14, -8)), 0.08), 0.6, 1600, -4), t, r.uniform(-6, 0)))
    return ringfilter(lagen(L, (h, -7), (w, 0), (ringfilter(f, lambda z: lp(z, 1200)), -12), (kreis(L, ev), -17)), lambda z: STILL(hp(z, 45, 2))), L
@schleifen('umgebung-hafen', 'Umgebung Hafen: Wasser am Kai, Wind, Möwe', 'Umgebung', fest=True, kbit=24)
def _():
    L = 10.0; w = bett(E('waves/rocks', 0, 20), L); a = bett(E('waves/sand', 0, 20), L); v = bett(E('wind/open', 1, 14), L); ev = []
    # Moewe: gleitender Ruf mit Obertoenen, weit weg
    def ruf(f, d):
        n = int(d * SR); t = np.linspace(0, 1, n); g = f * (0.86 + 0.24 * np.sin(np.pi * t ** 0.6)); p = 2 * np.pi * np.cumsum(g) / SR; return sum(np.sin(k * p) / k ** 0.8 for k in range(1, 7)) * np.sin(np.pi * t) ** 0.7 * (1 + 0.25 * np.sin(2 * np.pi * 24 * t * d))
    for t, f, d, g in ((2.2, 1150, 0.42, 0), (2.75, 1100, 0.3, -2), (3.12, 1060, 0.26, -4), (3.45, 1040, 0.24, -6), (8.1, 1230, 0.5, -5)): ev.append((lp(raum(ruf(f, d), 0.5, 2200, -10), 3200), t, g))
    kl = st(E('lock/latch', 0, cut=(0.02, 0.3)), -8); ev += [(kl, 5.7, -7), (kl, 6.05, -11)]
    return ringfilter(lagen(L, (w, 0), (a, -5), (v, -7), (kreis(L, ev), -20)), lambda z: STILL(hp(z, 60, 2))), L
@schleifen('umgebung-insel', 'Umgebung Insel: Wind in den Bäumen, Grillen, Vögel', 'Umgebung', fest=True, kbit=24)
def _():
    L = 10.0; t = bett(E('wind/trees', 0, 20), L); m = bett(E('waves/sand', 0, 20), L, 3.0); g = bett(E('night/crickets', 0, 20), L); v = bett(E('forest/morning', 0, 20), L)
    return ringfilter(lagen(L, (t, 0), (ringfilter(m, lambda z: lp(z, 900)), -10), (g, -17), (v, -15)), lambda z: STILL(hp(lp(z, 11000, 2), 70, 2))), L
