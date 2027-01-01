# Pistolen und Maschinenpistolen (Finn, 01.01.2027: „der pistolen sound [soll] auch [besser werden]“): trockener Knall aus
# echten Aufnahmen (Gewehr im Freien, Zuendplaettchen, Peitsche, platzender Ballon), Druck in den Tiefen, der Schlitten
# laeuft zurueck und wieder vor, die Huelse klimpert auf den Boden. Der Nachhall der Karte kommt im Spiel dazu.
import numpy as np
from dsp import *
from klang import klang
def huelse(i, hoch, d=0.26):
    """leere Messinghuelse springt zwei-, dreimal auf: sehr kurze, helle Toene, dazu das Ticken"""
    r = np.random.default_rng(70 + i); x = np.zeros(int(d * SR)); t = 0; v = 1.0
    for k in range(3):
        f = hoch * r.uniform(0.96, 1.05); p = modal([f, f * 1.47, f * 2.18], [1, 0.6, 0.35], [0.022, 0.014, 0.008], 0.09, seed=i * 7 + k); q = hp(abkling(kante(E('nail/drop', i % 2, cut=(0, 0.5)), 0.2), 0.006), 2500)
        p = norm(p) + 0.0; p[:len(q)] += 0.5 * norm(q)[:len(p)][:len(q)] if len(q) <= len(p) else 0.5 * norm(q)[:len(p)]; n = int(t * SR); m = min(len(p), len(x) - n); x[n:n + m] += v * p[:m]; t += r.uniform(0.065, 0.085) * (1 - 0.25 * k); v *= 0.5
    return x
def schlitten(i, tief, weg):
    """Schlitten schlaegt hinten an und schnappt nach weg Sekunden wieder vor"""
    a = abkling(kante(E('lock/latch', i % 3, cut=(0.03, 0.2)), 0.15), 0.012); b = abkling(kante(E('stapler/desk', i % 2), 0.25), 0.014)
    return mix((hp(st(a, tief + 2), 900), 0, -2), (hp(st(b, tief), 700), weg, 0))
def schuss(i, hoehe, knall, druck, schlag, treib, schlitt, hue, laenge, hell):
    """hoehe: Halbtoene gegen das Gewehr; knall: Ausklingen; druck: (Hz, Hz, s, dB) tiefer Stoss; schlitt: (wann, tief, weg, dB); hue: (wann, Hz, dB)"""
    g = kante(E('gunshot/rifle', i % 4, cut=(0, 0.9))); c = kante(E('cap_gun/shot', i % 2), 0.2); w = kante(E('whip/crack', i % 3, cut=(0, 0.5)), 0.4); b = kante(E('balloon/burst', i % 2), 0.2)
    x = mix((abkling(st(g, hoehe), knall, 0.004), 0, 0), (abkling(st(b, schlag), knall * 0.5), 0, -4), (hp(abkling(st(c, hoehe - 2), 0.010), 1400), 0, hell), (hp(abkling(st(w, hoehe - 3), 0.007), 2200), 0.0004, hell - 2),
            (ton(0.25, druck[0], druck[1], druck[2]), 0.0005, druck[3]), (lp(abkling(st(g, hoehe - 1), knall * 3.2), 5000), 0.004, -11))
    x = sat(norm(x), treib); x = eq(hp(x, 45, 2), 320, -2.0)
    s = schlitten(i, schlitt[1], schlitt[2]); h = huelse(i, hue[1]); y = mix((norm(x), 0, 0), (norm(s), schlitt[0] + 0.003 * (i % 3), schlitt[3]), (norm(h), hue[0] + 0.03 * ((i * 2) % 3), hue[2]))
    return ende(fade(y[:int(laenge * SR)], 0, 0.06), 0.002)
@klang('schuss-natter', 'Natter: Schuss (9 mm)', 'Pistolen', q=3)
def _(): return [schuss(i, 3.2 + 0.5 * (i % 3), 0.036, (190, 78, 0.024, -10), 1, 2.4, (0.042, 1, 0.042, -12.5), (0.27, 5200, -27), 0.58, -5) for i in range(4)]
@klang('schuss-kobra', 'Kobra: Schuss (schweres Kaliber)', 'Pistolen', q=3)
def _(): return [schuss(i, -3.6 - 0.5 * (i % 3), 0.085, (118, 42, 0.070, -8), -5, 3.0, (0.070, -4, 0.062, -13), (0.42, 3700, -28), 0.85, -7) for i in range(4)]
@klang('schuss-mp', 'Falke und Hornisse: Schuss der Maschinenpistole', 'Pistolen', q=3)
def _(): return [schuss(i, 1.2 + 0.5 * (i % 3), 0.026, (185, 90, 0.016, -11), 2, 2.2, (0.026, -1, 0.030, -10), (0.24, 5600, -32), 0.36, -8) for i in range(4)]
