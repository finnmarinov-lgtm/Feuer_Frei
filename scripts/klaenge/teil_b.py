# Handgriffe an der Waffe, Bewegung, Granaten, Messer, Treffer, Einschlaege
from dsp import *
from klang import klang, schleifen
from teil_a import kasten, saege, band

# ---------- Handgriffe an der Waffe ----------
@klang('abzug-leer', 'Leeres Magazin: Abzug klickt', 'Waffen')
def _():
    return [ende(mix((abkling(st(kante(E('switch/small', i)), 1), 0.03), 0, 0), (abkling(st(kante(E('stapler/desk', i), 0.2), 2), 0.02), 0.004, -5))[:int(0.12 * SR)]) for i in range(2)]
@klang('magazin-faellt', 'Leeres Magazin fällt auf den Boden', 'Waffen')
def _():
    return [ende(mix((abkling(st(E('metal/drop', i, cut=(0.03, 0.5)), 7), 0.045), 0, 0), (st(kante(E('knock/plastic', 0)), 2), 0, -3), (abkling(st(E('metal/drop', i + 1, cut=(0.03, 0.4)), 9), 0.03), 0.095 + 0.02 * i, -7), (st(kante(E('knock/plastic', 0)), 5), 0.17 + 0.02 * i, -13))[:int(0.36 * SR)]) for i in range(2)]
@klang('pumpe', 'Schrotflinte durchladen', 'Waffen')
def _():
    out = []
    for i in range(2):
        r = E('curtain/draw', 0, cut=(1.45 + i * 0.3, 1.62 + i * 0.3)); r = fade(hp(r, 500), 0.02, 0.04); a = abkling(st(E('lock/latch', i, cut=(0.02, 0.25)), -2), 0.05); b = abkling(st(E('lock/latch', 2 - i, cut=(0.02, 0.28)), -4), 0.07); g = kante(E('gun/reload', i, cut=(0.35, 0.62) if i % 2 == 0 else (0.22, 0.42)))
        x = mix((r, 0, -12), (a, 0.085, -2), (abkling(st(E('car_trunk/slam', i), 5), 0.03), 0.085, -9), (st(r[::-1], -2), 0.17, -13), (b, 0.275, 0), (abkling(g, 0.06), 0.275, -5), (abkling(st(E('car_trunk/slam', i), 3), 0.04), 0.275, -7)); out.append(ende(x[:int(0.55 * SR)]))
    return out
@klang('patrone-rein', 'Schrotpatrone einschieben', 'Waffen')
def _():
    return [ende(mix((abkling(kante(E('tap/finger', i % 2)), 0.03), 0, -4), (fade(hp(E('curtain/draw', 0, cut=(1.5 + 0.1 * i, 1.57 + 0.1 * i)), 900), 0.01, 0.02), 0, -12), (abkling(st(E('lock/latch', i, cut=(0.03, 0.2)), 3 + i), 0.03), 0.055, 0), (abkling(kante(E('gun/reload', 1, cut=(0.0, 0.14))), 0.03), 0.055, -5))[:int(0.22 * SR)]) for i in range(3)]
@klang('repetieren', 'Scharfschützengewehr: Verschluss öffnen und schließen', 'Waffen')
def _():
    out = []
    for i in range(2):
        r = fade(hp(E('drawer/slide', 0, cut=(0.35, 0.5)), 400), 0.02, 0.04); a = lambda p, s: abkling(st(E('lock/latch', s, cut=(0.02, 0.25)), p), 0.045)
        g = kante(E('gun/reload', i, cut=(0.36, 0.55) if i == 0 else (0.24, 0.4)))
        x = mix((a(4, 0), 0, -6), (r, 0.05, -13), (a(-1, 1), 0.16, -3), (abkling(g, 0.05), 0.165, -7), (r[::-1], 0.25, -14), (a(1, 2), 0.35, -2), (a(-3, 0), 0.43, 0), (abkling(st(E('car_trunk/slam', i), 6), 0.03), 0.43, -8)); out.append(ende(x[:int(0.68 * SR)]))
    return out
@klang('ziehen', 'Waffe ziehen', 'Waffen')
def _():
    return [ende(mix((E('leather/grab', i), 0, -4), (st(E('cloth/rustle', i, cut=(0.08, 0.4)), 1), 0.02, -7), (abkling(st(E('lock/latch', i, cut=(0.02, 0.2)), 2 + i), 0.035), 0.17, 0), (abkling(kante(E('switch/small', i)), 0.02), 0.2, -8))[:int(0.42 * SR)]) for i in range(2)]
@klang('zielfernrohr', 'Durch die Optik schauen', 'Waffen')
def _():
    return [ende(mix((fade(st(E('cloth/rustle', 1, cut=(0.1, 0.3)), 2), 0.02, 0.08), 0, -10), (abkling(kante(E('tick/key', 1)), 0.02), 0.02, 0))[:int(0.18 * SR)])]

# ---------- Bewegung ----------
@klang('schritt-metall', 'Schritt auf Metall', 'Bewegung')
def _():
    out = []
    for i, p in enumerate((-6, -8, -5, -7)):
        s = E('step/concrete', i, cut=(0, 0.26)); m = abkling(st(E('metal/drop', i % 3, cut=(0.03, 0.35)), p), 0.05); k = abkling(st(E('saucepan/hit', i % 3, cut=(0, 0.3)), -12 - i), 0.06)
        out.append(ende(mix((s, 0, -3), (m, 0.004, 0), (k, 0, -8), (m, 0.075 + 0.01 * i, -11))[:int(0.3 * SR)]))
    return out
@klang('landen', 'Nach einem Sprung landen', 'Bewegung')
def _():
    ge = lambda i: abkling(st(E('belt/buckle', i % 2, cut=(0.2, 0.45)), -2), 0.08)
    return [ende(mix((st(E('land/dirt', i), -3), 0, 0), (st(E('land/concrete', i), -4), 0.004, -3), (ge(i), 0.05, -16), (st(E('cloth/rustle', i, cut=(0.08, 0.4)), -2), 0.03, -14))[:int(0.45 * SR)]) for i in range(3)]
@klang('rutschen', 'Rutschen', 'Bewegung')
def _():
    out = []
    for i in range(2):
        b = E('broom/sweep', i, cut=(0.45, 1.3)); g = np.concatenate([st(E('step/pebbles', k, cut=(0, 0.35)), -3) for k in (0, 1)]); c = st(E('swipe/cloth', i), -3)
        x = mix((abkling(fade(st(b, -7), 0.02), 0.35, 0.15), 0, 0), (abkling(g, 0.25), 0, -5), (c, 0, -6), (st(E('land/dirt', i), -4), 0, -4)); t = np.linspace(0, 1, len(x)); out.append(ende(fade(lp(x, 6500) * (1 - t) + lp(x, 1500) * t, 0, 0.2)[:int(0.8 * SR)]))
    return out
@klang('hochziehen', 'An einer Kante hochziehen', 'Bewegung')
def _():
    return [ende(mix((st(E('hit/slap', i, cut=(0, 0.12)), -7), 0, -4), (st(E('leather/grab', i), -3), 0.0, -4), (st(E('cloth/rustle', i), -3), 0.1, -3), (st(E('swipe/cloth', i), -2), 0.16, -6), (st(E('land/concrete', i + 1), -3), 0.4, 0), (abkling(st(E('belt/buckle', i, cut=(0.2, 0.45)), -2), 0.07), 0.44, -15))[:int(0.75 * SR)]) for i in range(2)]

# ---------- Granaten ----------
@klang('granate-stift', 'Granate: Stift ziehen', 'Granaten')
def _():
    out = []
    for i in range(2):
        ring_ = modal([3380 + 90 * i, 5210, 7350, 9400], [1, 0.55, 0.3, 0.18], [0.055, 0.04, 0.03, 0.02], 0.3, i, 0.5); x = mix((abkling(kante(E('clip/snap', i, cut=(0.68, 0.9)), 0.1), 0.03), 0, -2), (fade(hp(E('keys/bunch', 0, cut=(0.3, 0.42)), 1800), 0.01, 0.05), 0.01, -10), (ring_, 0.045, -4), (abkling(st(kante(E('lock/latch', i, cut=(0.02, 0.2))), 6), 0.02), 0.05, -5), (ring_, 0.12, -13)); out.append(ende(x[:int(0.4 * SR)]))
    return out
@klang('granate-wurf', 'Granate werfen', 'Granaten')
def _():
    return [ende(mix((st(E('swish/cane', i), -4), 0, 0), (st(E('cloth/rustle', i, cut=(0.08, 0.45)), -1), 0, -9), (st(E('swipe/cloth', i % 2), 1), 0.02, -8))[:int(0.42 * SR)]) for i in range(3)]
@klang('granate-aufprall', 'Granate prallt auf', 'Granaten')
def _():
    out = []
    for i, p in enumerate((4, 2.5, 5.5, 3)):
        m = abkling(st(E('metal/drop', i % 3, cut=(0.03, 0.4)), p), 0.045); d = abkling(st(E('dumbbell/grab', i % 2, cut=(0.02, 0.3)), 3 + i), 0.035); out.append(ende(mix((m, 0, 0), (d, 0, -3), (st(E('land/concrete', i % 3, cut=(0, 0.15)), 4), 0, -5))[:int(0.24 * SR)]))
    return out
@klang('blendgranate', 'Blendgranate', 'Granaten', q=4)
def _():
    out = []
    for i in range(2):
        a = st(kante(E('explosion/near', i)), 4); b = st(E('balloon/burst', i, cut=(0.02, 0.35)), -4); c = kante(E('cap_gun/shot', i, cut=(0, 0.25))); d = kante(E('thunder/crack', i, cut=(0.4, 1.8)), 0.3)
        x = mix((abkling(a, 0.12), 0, 0), (b, 0, -1), (hp(c, 1500), 0, -1), (ton(0.2, 120, 45, 0.05), 0, -5), (abkling(st(d, 3), 0.3), 0.01, -11)); out.append(ende(sat(norm(x), 2.6)[:int(1.1 * SR)]))
    return out
@klang('rauchgranate', 'Rauchgranate zischt', 'Granaten', q=6)
def _():
    d = 3.4; n = int(d * SR); a = np.resize(gleich(st(E('spray_can/spray', 0, cut=(0.15, 0.75)), -3), 0.1), n); b = np.resize(gleich(st(E('gas_stove/ignite', 0, cut=(0.6, 1.9)), -5), 0.2), n); s = np.resize(gleich(E('water/sizzle', 0, cut=(0.1, 0.9)), 0.2), n)
    t = np.arange(n) / SR; h = np.minimum(1, t / 0.12) * np.where(t < 1.0, 1, np.exp(-(t - 1.0) / 0.95)); x = (norm(bp(b, 500, 7000)) + 0.45 * norm(hp(a, 1500)) + 0.3 * norm(s)) * h; x = x * (0.86 + 0.14 * lp(rausch(d, 'weiss', 9), 9, 1) / 0.05).clip(0.5, 1.2)
    return [mix((abkling(st(E('party_popper/pop', 0, cut=(0.09, 0.5)), -3), 0.06), 0, 0), (fade(x, 0, 0.7), 0.02, -5))]
@klang('brandgranate', 'Brandgranate zerspringt und fängt Feuer', 'Granaten', q=5)
def _():
    out = []
    for i in range(2):
        g = E('break/glass', i); f = kante(E('fire/whoosh', i), 0.1); f2 = E('fire/whoosh', 2, cut=(0.5, 2.0)); out.append(ende(mix((g, 0, -1), (E('glass/break', i, cut=(0, 0.6)), 0.01, -7), (abkling(fade(st(f, -3), 0.03), 0.6, 0.3), 0.05, 0), (abkling(f2, 0.5), 0.1, -6), (ton(0.4, 90, 42, 0.12), 0.06, -7))[:int(1.7 * SR)]))
    return out
@schleifen('feuer', 'Feuer brennt', 'Granaten')
def _():
    a = gleich(E('fire/large', 0, 12, cut=(1, 9)), 0.8, 0.7); b = E('fire/camp', 0, 20, cut=(2, 10)); n = min(len(a), len(b)); return hp(norm(a[:n]) + norm(sat(norm(hp(b[:n], 700)), 2)) * 0.6, 60, 2), 5.0

# ---------- Messer ----------
@klang('messer-schwung', 'Messer: Hieb in die Luft', 'Messer')
def _():
    return [ende(mix((fade(E('knife/swish', i, cut=(0.02, 0.42)), 0.03, 0.05), 0, 0), (E('swish/blade', i), 0.03, -4), (st(E('cloth/rustle', i, cut=(0.08, 0.3)), 0), 0, -14))[:int(0.36 * SR)]) for i in range(3)]
@klang('messer-treffer', 'Messer trifft', 'Messer')
def _():
    return [ende(mix((kante(E('knife/slice', i, cut=(0, 0.14))), 0, -3), (st(kante(E('punch/body', i), 0.2), -2), 0, 0), (abkling(E('apple/bite', 0, cut=(0.02, 0.3)), 0.05), 0.015, -10), (abkling(st(E('cloth/tear', i, cut=(0.02, 0.16)), -2), 0.05), 0.02, -11), (E('hit/slap', i, cut=(0, 0.12)), 0, -6))[:int(0.34 * SR)]) for i in range(2)]
@klang('messer-fang', 'Messer nach dem Hochwerfen fangen', 'Messer')
def _():
    return [ende(mix((st(E('clap/hands', 0), -5), 0, 0), (st(E('leather/grab', 0, cut=(0.12, 0.35)), 1), 0, -5), (abkling(modal([2900, 4600, 7100], [1, 0.6, 0.4], [0.03, 0.025, 0.02], 0.15, 3), 0.03), 0.008, -13))[:int(0.24 * SR)])]

# ---------- Treffer ----------
@klang('treffer-koerper', 'Treffer am Körper', 'Treffer')
def _():
    out = []
    for i, p in enumerate((-1, 0.5, -2, 1)):
        a = abkling(st(E('hit/punch', i % 3), p), 0.045); b = abkling(st(E('hit/slap', i % 3, cut=(0, 0.12)), -5 + p), 0.025); c = abkling(st(kante(E('punch/body', i % 3), 0.2), 2 + p), 0.04); out.append(ende(mix((lp(a, 3500), 0, 0), (b, 0, -7), (c, 0.002, -5), (ton(0.1, 170, 85, 0.03), 0, -5))[:int(0.17 * SR)]))
    return out
@klang('treffer-weste', 'Treffer an der Weste', 'Treffer')
def _():
    out = []
    for i in range(3):
        p = abkling(st(E('knock/plastic', 0), -3 + 1.5 * i), 0.02); s = abkling(st(hp(kante(E('break/rock', i, cut=(0, 0.3))), 900), 5), 0.022); t = abkling(st(E('hit/wood', i), 1 + i), 0.03); out.append(ende(mix((t, 0, 0), (p, 0, -2), (s, 0, -3), (abkling(st(E('hit/punch', i), 1), 0.03), 0, -5))[:int(0.16 * SR)]))
    return out
@klang('treffer-kopf', 'Kopftreffer (Helm)', 'Treffer')
def _():
    # wie bisher ein klarer, heller Metallton um 1,9 kHz, jetzt mit echtem Anschlag und Stahlklang darunter
    out = []
    for i, f in enumerate((1900, 1960, 2020)):
        m = modal([f, f * 1.51, f * 2.76, f * 4.1, f * 5.4], [1, 0.28, 0.5, 0.24, 0.12], [0.11, 0.05, 0.07, 0.04, 0.025], 0.45, i, 0.9); a = abkling(st(E('anvil/strike', i, cut=(0, 0.5)), -1 + i), 0.07); out.append(ende(mix((m, 0, 0), (a, 0, -6), (abkling(st(E('hit/punch', i), 1), 0.035), 0, -5), (hp(kante(E('cap_gun/shot', i % 2, cut=(0, 0.08))), 3000), 0, -8))))
    return out
@klang('kopf-abschuss', 'Abschuss mit Kopftreffer', 'Treffer')
def _():
    g = lambda f, d, ta: modal([f, f * 2.76, f * 5.4, f * 2], [1, 0.3, 0.12, 0.2], [ta, ta * 0.4, ta * 0.2, ta * 0.5], d, int(f), 0.25)
    x = mix((abkling(st(E('hit/punch', 1), -3), 0.05), 0, -5), (g(1175, 0.3, 0.07), 0, -3), (g(1568, 0.3, 0.07), 0.06, -2), (g(2349, 0.8, 0.2), 0.12, 0), (fade(hp(E('keys/bunch', 0, cut=(0.3, 0.9)), 5000), 0.02, 0.3), 0.12, -15), (abkling(E('shine/blade', 0), 0.2), 0.1, -13)); return [ende(raum(x, 0.12, 6000, -17))]
@klang('abschuss', 'Abschuss', 'Treffer')
def _():
    g = lambda f, d, ta: modal([f, f * 2, f * 3.93, f * 9.2], [1, 0.16, 0.22, 0.05], [ta, ta * 0.5, ta * 0.35, ta * 0.1], d, int(f), 0.2)
    return [ende(raum(mix((abkling(st(E('hit/punch', 0), -2), 0.05), 0, -4), (g(880, 0.3, 0.07), 0, -2), (g(1320, 0.5, 0.12), 0.09, 0)), 0.09, 4000, -18))]
@klang('verletzt', 'Selbst getroffen', 'Treffer')
def _():
    return [ende(mix((st(E('punch/body', i), -4), 0, 0), (st(E('hurt/thud', i), -3), 0, -2), (st(E('cloth/rustle', i, cut=(0.08, 0.35)), -2), 0.03, -12))[:int(0.38 * SR)]) for i in range(3)]
@klang('weste-bruch', 'Weste zerbricht', 'Treffer')
def _():
    out = []
    for i in range(2):
        a = st(kante(E('break/rock', i, cut=(0, 0.9))), 3); b = E('plate/break', i, cut=(0, 0.8)); c = abkling(st(E('break/crate', i, cut=(0, 0.4)), 3), 0.1); out.append(ende(mix((c, 0, 0), (hp(a, 200), 0, -2), (abkling(st(b, -3), 0.16), 0.01, -5), (abkling(st(E('hit/punch', i), -2), 0.05), 0, -4))[:int(0.65 * SR)]))
    return out
@klang('schutz', 'Treffer auf einen geschützten Gegner', 'Treffer')
def _():
    n = int(0.3 * SR); t = np.arange(n) / SR; f = 1300 + 700 * np.exp(-t / 0.05); x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.06) + 0.35 * np.sin(2 * np.pi * np.cumsum(f * 2.4) / SR) * np.exp(-t / 0.035); return [ende(mix((x, 0, 0), (abkling(E('whoosh/blade', 0, cut=(0.08, 0.35)), 0.06), 0, -9), (abkling(kante(E('glass/tap', 0)), 0.03), 0, -6)))]

# ---------- Kugeleinschlaege ----------
@klang('einschlag-stein', 'Kugel trifft Stein', 'Einschläge')
def _():
    out = []; r = np.random.default_rng(3)
    for i, p in enumerate((3, 5, 1.5, 4)):
        k = kante(E('break/rock', i % 3)); a = hp(st(k[:int(0.3 * SR)], p), 160); c = kante(E('cap_gun/shot', i % 2, cut=(0, 0.1))); L = [(abkling(a, 0.05), 0, 0), (abkling(hp(c, 1200), 0.012), 0, -2), (abkling(st(E('land/concrete', i % 3, cut=(0, 0.2)), 4), 0.03), 0, -4)]
        # Splitter rieseln
        for j in range(4): L.append((st(E('break/rock', j % 3, cut=(0.35, 0.6)), r.uniform(5, 11)), 0.05 + r.exponential(0.08), r.uniform(-19, -12)))
        out.append(ende(mix(*L)[:int(0.38 * SR)]))
    return out
@klang('einschlag-metall', 'Kugel trifft Metall', 'Einschläge')
def _():
    out = []
    for i, p in enumerate((4, 1, 6, 2.5)):
        a = abkling(st(E(('hit/metal', 'saucepan/hit', 'brake_drum/hit', 'anvil/strike')[i], i % 2, cut=(0, 0.6)), (5, 3, 4, -3)[i]), 0.09); m = abkling(st(E('metal/drop', i % 3, cut=(0.03, 0.3)), p), 0.05); c = kante(E('cap_gun/shot', i % 2, cut=(0, 0.1))); out.append(ende(mix((a, 0, -3), (m, 0, 0), (abkling(hp(c, 1500), 0.012), 0, -2))[:int(0.42 * SR)]))
    return out
@klang('einschlag-holz', 'Kugel trifft Holz', 'Einschläge')
def _():
    return [ende(mix((abkling(st(E('hit/wood', i), 2 * i - 1), 0.05), 0, 0), (abkling(st(E('break/crate', i, cut=(0, 0.25)), 4), 0.035), 0, -4), (abkling(hp(kante(E('cap_gun/shot', i % 2, cut=(0, 0.08))), 1200), 0.01), 0, -6), (st(E('twigs/snap', 1, cut=(0, 0.12)), i), 0.04, -15))[:int(0.26 * SR)]) for i in range(3)]
@klang('einschlag-erde', 'Kugel trifft Sand oder Erde', 'Einschläge')
def _():
    return [ende(mix((abkling(st(E('land/dirt', i % 3, cut=(0, 0.3)), 3 - i), 0.05), 0, 0), (abkling(st(E('step/pebbles', i % 3, cut=(0, 0.3)), 2 + i), 0.06), 0.004, -5), (abkling(st(E('hit/slap', i % 3, cut=(0, 0.1)), -2), 0.015), 0, -6), (fade(hp(E('broom/sweep', i % 2, cut=(0.7, 0.95)), 2500), 0.005, 0.15), 0.02, -14))[:int(0.32 * SR)]) for i in range(4)]
def pfiff(d, f0, f1, seed, taumel=70, tau=0.16, k=0.35):
    """Kugel taumelt durch die Luft: gleitender Ton, der flattert, mit Rauschen drumherum"""
    n = int(d * SR); t = np.arange(n) / SR; r = np.random.default_rng(seed); f = f1 + (f0 - f1) * np.exp(-t / (d * k)); w = 1 + 0.02 * np.sin(2 * np.pi * taumel * t * (1 - 0.35 * t / d) + r.uniform(0, 6))
    p = 2 * np.pi * np.cumsum(f * w) / SR; j = lp(r.standard_normal(n), 260, 2); j /= np.abs(j).max(); x = (np.sin(p) + 0.3 * np.sin(2.01 * p) + 0.12 * np.sin(3.03 * p)) * (0.6 + 0.4 * np.sin(2 * np.pi * taumel * t * (1 - 0.35 * t / d))) + 0.9 * j * np.sin(p + 1)
    return x * (1 - np.exp(-t / 0.01)) * np.exp(-t / tau)
@klang('querschlaeger', 'Querschläger', 'Einschläge')
def _():
    out = []
    for i, (f0, f1, d, tm) in enumerate(((3300, 1250, 0.75, 62), (2500, 900, 0.85, 48), (4100, 1900, 0.6, 85), (2100, 2900, 0.55, 74))):
        a = abkling(st(E('hit/metal', i % 2, cut=(0, 0.2)), 5), 0.02); b = abkling(st(kante(E('break/rock', i % 3, cut=(0, 0.2))), 5), 0.03); x = mix((pfiff(d, f0, f1, i, tm, d * 0.27), 0.006, 0), (a, 0, -5), (hp(b, 300), 0, -2)); out.append(ende(fade(raum(x, 0.1, 5000, -18), 0, 0.1)))
    return out
@klang('vorbeizischen', 'Kugel zischt am Kopf vorbei', 'Einschläge')
def _():
    out = []
    for i in range(4):
        # Ueberschallknall: sehr kurzer, scharfer Schnalzer, danach der Luftzug
        n = int(0.02 * SR); s = np.zeros(n); m = int(0.0009 * SR); s[:m] = np.linspace(1, -1, m); s = hp(s, 500); w = kante(E('whip/crack', i % 3, cut=(0.0, 0.5)), 0.4); w = abkling(hp(st(w, 2 + i), 1200), 0.02); z = st(E('swish/zing', i % 2, cut=(0.02, 0.4)), 7 + 2 * i); z = abkling(hp(z, 1500), 0.07); d = E('swish/fast', i % 2); out.append(ende(mix((s, 0, -1), (w, 0, 0), (kante(z, 0.3), 0.004, -7), (abkling(hp(st(d, 4), 1500), 0.08), 0.0, -11))[:int(0.26 * SR)]))
    return out
