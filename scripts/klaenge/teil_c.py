# Oberflaeche und Tonfiguren: echte Instrumente (Klavier, Harfe, Marimba, Pizzicato), Schlagwerk, Mechanik, Erkennungsmarken
from dsp import *
from klang import klang, schleifen
from teil_a import kasten, saege, band, quad
def N(inst, midi, energie=0.0, laenge=None, seed=0):
    """ein echter Ton (earshot, aus gemeinfreien Einzeltoenen gelernt)"""
    f = os.path.join(ROH, f'ton-{inst}-{midi}-{energie}-{laenge}-{seed}.npy')
    if not os.path.exists(f):
        from earshot.synth import played
        name = {'klavier': 'upright_piano', 'harfe': 'harp'}.get(inst, inst); lo, hi = played.instruments()[name]['range']; m = min(hi, max(lo, midi))
        np.save(f, st(played.note(name, m, energie, laenge, seed).mean(axis=1), midi - m).astype(np.float32))
    return norm(np.load(f).astype(float))
def glas(f, d, ta, hell=0.3): return modal([f, f * 2.76, f * 5.4, f * 2], [1, hell, hell * 0.35, 0.18], [ta, ta * 0.45, ta * 0.2, ta * 0.5], d, int(f), 0.2)
tief = lambda i=0, p=-4: abkling(st(E('hit/punch', i), p), 0.06)

# ---------- Erkennungsmarken (Spielwaehrung): duennes Stahlplaettchen mit Gummirand an der Kugelkette ----------
def marke(i, ta=1.0, d=0.22, tonh=1.0):
    """zwei Marken schlagen aneinander: heller, kurzer Metallklang, der Gummirand daempft ihn schnell"""
    f = (3150, 3380, 2960, 3560)[i % 4] * tonh; a = [1, 0.75, 0.5, 0.35, 0.2]; v = [1, 1.47, 2.13, 2.74, 3.61]; T = [0.05, 0.04, 0.03, 0.022, 0.015]
    x = modal([f * k for k in v], a, [t * ta for t in T], d, 40 + i, 0.35); y = modal([f * 1.09 * k for k in v], a, [t * ta * 0.8 for t in T], d, 50 + i, 0.3)
    return mix((x, 0, 0), (y, 0.019 + 0.006 * (i % 3), -5), (x, 0.052 + 0.007 * (i % 2), -13))
def kette(i, d=0.12):
    """Kugelkette rieselt: viele winzige, helle Beruehrungen"""
    r = np.random.default_rng(70 + i); L = []
    for k in range(int(d * 260)): f = r.uniform(6200, 11500); L.append((modal([f, f * 1.33], [1, 0.5], [0.005, 0.003], 0.03, k), abs(r.normal(0, d * 0.45)), r.uniform(-16, 0)))
    return mix(*L)
@klang('muenzeRein', 'Marke in den Zähler', 'Oberfläche')
def _():
    return [ende(fade(mix((marke(i), 0, 0), (kette(i), 0.006, -11), (abkling(kante(E('tap/fingertip', i % 2)), 0.012), 0, -12))[:int(0.2 * SR)], 0, 0.05)) for i in range(3)]
@klang('muenzenFertig', 'Marken fertig gezählt', 'Oberfläche')
def _():
    r = np.random.default_rng(5); L = [(marke(k, 1.0 + 0.1 * k), 0.03 + 0.055 * k + r.uniform(0, 0.015), -2 - 1.2 * abs(k - 2)) for k in range(5)] + [(kette(4, 0.32), 0.05, -13), (kette(5, 0.2), 0.3, -17)]
    # kleiner, warmer Schlusston: Marimba und Harfe, G und C
    L += [(N('marimba', 67, -0.2), 0.3, -4), (N('marimba', 72, 0.0), 0.38, -1), (N('harfe', 60, -0.2, 0.9), 0.38, -7)]; return [ende(fade(mix(*L)[:int(1.25 * SR)], 0, 0.35))]
def regen(n, d, seed, beginn=0.0):
    """viele Marken fallen klimpernd aufeinander"""
    r = np.random.default_rng(seed); return [(marke(k % 4, r.uniform(0.7, 1.2), 0.2, r.uniform(0.9, 1.12)), beginn + (k + r.uniform(0, 0.8)) * d / n, r.uniform(-12, -5)) for k in range(n)] + [(kette(6, d * 0.5), beginn + d * 0.3, -18)]

# ---------- Menue ----------
@klang('menue-klick', 'Menü: Knopf gedrückt', 'Oberfläche')
def _():
    return [ende(mix((abkling(kante(E('keyboard/mechanical', i)), 0.03), 0, 0), (abkling(st(kante(E('switch/small', i % 2)), -3), 0.02), 0, -6))[:int(0.12 * SR)]) for i in range(2)]
@klang('menue-zurueck', 'Menü: zurück, schließen', 'Oberfläche')
def _():
    return [ende(mix((abkling(st(kante(E('keyboard/mechanical', 1)), -4), 0.035), 0, 0), (abkling(st(E('cloth/rustle', 1, cut=(0.1, 0.3)), 2), 0.05), 0.0, -16))[:int(0.14 * SR)])]
@klang('kaufen', 'Kaufmenü: gekauft', 'Oberfläche')
def _():
    return [ende(fade(mix((abkling(st(E('lock/latch', 1, cut=(0.02, 0.25)), 1), 0.04), 0, -2), (E('leather/grab', 1, cut=(0.08, 0.35)), 0, -9), (N('marimba', 76, 0, 0.3), 0.02, -5), (N('marimba', 81, 0.1, 0.4), 0.09, -2), (marke(1, 0.8), 0.02, -13))[:int(0.45 * SR)], 0, 0.1))]
@klang('nein', 'Geht nicht', 'Oberfläche')
def _():
    b = fade(lp(saege(0.13, 165, 2, 0, 6), 1400), 0.004, 0.05); return [ende(mix((b, 0, 0), (abkling(st(kante(E('knock/wood', 0)), -4), 0.04), 0, -3)))]
@klang('piep', 'Piepton (Countdown, Hinweise)', 'Oberfläche')
def _():
    # 880 Hz, im Spiel hoeher oder tiefer abgespielt
    return [fade(ton(0.16, 880, None, 0.05) + 0.22 * ton(0.16, 1760, None, 0.03) + 0.1 * ton(0.16, 2640, None, 0.02), 0.003, 0.03)]
@klang('chat', 'Nachricht im Chat', 'Oberfläche')
def _():
    return [ende(fade(mix((N('marimba', 84, -0.3), 0, -2), (N('marimba', 89, -0.2), 0.075, 0), (abkling(kante(E('tap/fingertip', 0)), 0.02), 0, -12))[:int(0.4 * SR)], 0, 0.12))]
@klang('ping', 'Markierung eines Mitspielers', 'Oberfläche')
def _():
    return [ende(mix((glas(1568, 0.25, 0.06), 0, -1), (glas(2093, 0.45, 0.1), 0.06, 0), (N('harfe', 91, 0, 0.3), 0.0, -8)))]
@klang('ping-gegner', 'Gegner markiert', 'Oberfläche')
def _():
    p = fade(kasten(saege(0.08, 1319, 3, 0, 4)), 0.003, 0.03); return [ende(mix((p, 0, 0), (p, 0.11, 0), (abkling(kante(E('knock/wood', 1)), 0.03), 0, -8), (abkling(kante(E('knock/wood', 1)), 0.03), 0.11, -8)))]

# ---------- Runde ----------
@klang('runde-start', 'Runde beginnt', 'Runde')
def _():
    return [ende(fade(mix((st(E('timpani/hit', 1), -3), 0, -3), (E('snare/tight', 0), 0, -9), (st(N('klavier', 40, 0.4, 0.9), 0), 0, -6), (N('klavier', 64, 0.4, 0.35), 0, -2), (N('harfe', 64, 0.4), 0, -6), (N('klavier', 71, 0.5, 0.9), 0.15, 0), (N('harfe', 71, 0.5), 0.15, -4), (N('klavier', 59, 0.4, 0.9), 0.15, -5))[:int(1.15 * SR)], 0, 0.4))]
@klang('runde-gewonnen', 'Runde gewonnen', 'Runde')
def _():
    L = [(st(E('bass_drum/orchestral', 0), 0), 0.33, -7), (abkling(E('cymbal/orchestral', 0), 0.55), 0.33, -13)]
    for i, m in enumerate((60, 64, 67, 72)):
        l = 0.3 if i < 3 else 1.5; L += [(N('klavier', m, 0.5, l), i * 0.11, -1 if i < 3 else 0), (N('klavier', m + 12, 0.4, l), i * 0.11, -7), (N('harfe', m + 12, 0.4), i * 0.11, -5)]
    L += [(N('klavier', m, 0.5, 1.5), 0.33, -5) for m in (48, 64, 67)]; return [ende(fade(raum(mix(*L), 0.25, 4000, -18)[:int(1.9 * SR)], 0, 0.7))]
@klang('runde-verloren', 'Runde verloren', 'Runde')
def _():
    L = [(st(E('timpani/hit', 0), -5), 0.32, -4)]
    for i, m in enumerate((55, 52, 48)): L += [(N('klavier', m, 0.1, 0.4 if i < 2 else 1.4), i * 0.16, 0), (N('pizzicato', m, 0.2), i * 0.16, -6)]
    L += [(N('klavier', 36, 0.1, 1.4), 0.32, -4), (N('klavier', 51, -0.1, 1.4), 0.32, -7)]; return [ende(fade(raum(mix(*L), 0.25, 2500, -18)[:int(1.8 * SR)], 0, 0.7))]
@klang('serie-bereit', 'Abschussserie bereit', 'Runde')
def _():
    L = [(tief(1, -7), 0, -3), (kante(E('switch/industrial', 0, cut=(0, 0.5))), 0, -9)]
    for i, m in enumerate((64, 69, 76)): L += [(N('klavier', m, 0.5, 0.25 if i < 2 else 0.9), i * 0.09, -1), (N('harfe', m, 0.5), i * 0.09, -4), (N('klavier', m - 12, 0.3, 0.3 if i < 2 else 0.9), i * 0.09, -7)]
    return [ende(fade(mix(*L)[:int(1.1 * SR)], 0, 0.4))]
@klang('atombombe-bereit', 'Atombombe verdient', 'Runde', q=6)
def _():
    b = lambda p, s: st(E('brass/low', 0), p + s); L = [(b(0, -8), 0, 0), (b(0, -1), 0.02, -3), (b(0, -8.1), 0.0, -5), (st(E('timpani/hit', 0), -6), 0, -3), (st(E('timpani/hit', 0), -6), 0.5, -4), (fade(E('swell/air', 0, cut=(0.6, 2.5)), 0.1, 0.2), 0, -12)]
    for i, m in enumerate((57, 61, 64)): L += [(N('klavier', m, 0.5, 1.0), 0.62 + i * 0.12, -5), (N('klavier', m + 12, 0.4, 1.0), 0.62 + i * 0.12, -8)]
    return [ende(fade(raum(mix(*L), 0.3, 2500, -17)[:int(2.4 * SR)], 0.01, 0.9))]
@klang('medaille', 'Medaille: Mehrfachschlag', 'Runde')
def _():
    out = []; H = (76, 80, 83, 88, 92)
    for n in (2, 3, 4, 5):
        L = [(tief(0, -3), 0, -4)] + [(N('harfe', H[i], 0.4), i * 0.055, -4) for i in range(n)] + [(N('marimba', H[i], 0.4), i * 0.055, -1) for i in range(n)] + [(marke(2, 1.0), (n - 1) * 0.055, -9)]; out.append(ende(fade(mix(*L)[:int((0.45 + n * 0.06) * SR)], 0, 0.2)))
    return out
@klang('feuerwerk', 'Feuerwerk nach dem Sieg', 'Runde', q=6)
def _():
    out = []; c = hp(E('fire/camp', 0, 20), 1500)
    pk, _ = signal.find_peaks(np.abs(c), height=np.abs(c).max() * 0.3, distance=int(0.02 * SR)); pk = [p for p in pk if 200 < p < len(c) - 2000]
    for i in range(3):
        r = np.random.default_rng(i); L = [(abkling(st(kante(E('explosion/near', i)), -2), 0.25), 0, 0), (st(E('party_popper/pop', 0, cut=(0.09, 0.6)), -8 + i), 0, -5)]
        for k in range(46): p = pk[r.integers(len(pk))]; L.append((fade(c[p - 60:p + 700], 0.0005, 0.01), 0.18 + r.gamma(2.2, 0.2), r.uniform(-24, -12)))
        out.append(ende(lp(mix(*L), 9000)[:int(1.6 * SR)]))
    return out

# ---------- Kisten ----------
@klang('kiste-tick', 'Kiste: Rolle läuft über eine Karte', 'Kisten')
def _():
    return [ende(mix((abkling(kante(E('tick/key', i)), 0.012), 0, 0), (abkling(st(kante(E('knock/wood', i % 2)), 4), 0.012), 0, -5))[:int(0.07 * SR)]) for i in range(2)]
@klang('kiste-auf', 'Kiste geht auf', 'Kisten')
def _():
    return [ende(fade(mix((st(E('lock/latch', 0, cut=(0.02, 0.3)), -2), 0, -1), (st(E('belt/buckle', 0, cut=(0.22, 0.48)), 0), 0.05, -5), (st(E('bin/lid', 0, cut=(0, 0.35)), 3), 0.09, -8), (fade(E('drawer/slide', 0, cut=(0.1, 0.6)), 0.05, 0.15), 0.1, -9), (E('whoosh/airy', 0), 0.12, -7), (marke(0, 1), 0.33, -13), (kette(3, 0.2), 0.3, -17))[:int(0.75 * SR)], 0, 0.15))]
@klang('kiste-gewinn', 'Kiste: Gewinn (selten, episch, besonders, legendär)', 'Kisten')
def _():
    out = []
    for i, S_ in enumerate(((72, 79), (72, 76, 83), (74, 78, 81, 86), (72, 76, 79, 84, 88))):
        n = len(S_); L = [(tief(0, -4), 0, -7)] + regen(4 + 3 * i, 0.3 + 0.12 * i, i, 0.08 * n)
        for k, m in enumerate(S_): e = k == n - 1; L += [(N('harfe', m, 0.4), k * 0.08, -1), (N('marimba', m, 0.3), k * 0.08, -4), (N('klavier', m - 12, 0.2, 1.0 if e else 0.3), k * 0.08, -7)]
        if i == 3: L += [(N('klavier', m, 0.3, 1.3), 0.32, -6) for m in (60, 64, 67)] + [(E('shine/sweep', 0), 0.3, -15), (abkling(E('cymbal/orchestral', 0), 0.4), 0.32, -17)]
        out.append(ende(fade(mix(*L)[:int((0.75 + 0.2 * i) * SR)], 0, 0.35)))
    return out
@klang('jackpot', 'Jackpot in der Kiste', 'Kisten', q=6)
def _():
    L = [(st(E('bass_drum/orchestral', 0), 0), 0.54, -5), (abkling(E('cymbal/orchestral', 0), 0.8), 0.54, -12), (st(E('timpani/hit', 1), 0), 0, -6)]
    for k, m in enumerate((60, 64, 67, 72, 76, 79)): L += [(N('klavier', m, 0.6, 0.25), k * 0.09, -2), (N('harfe', m + 12, 0.5), k * 0.09, -3)]
    L += [(N('klavier', m, 0.6, 2.0), 0.54, -3) for m in (48, 60, 67, 72, 76, 84)] + [(N('harfe', m, 0.5), 0.56 + k * 0.03, -5) for k, m in enumerate((72, 79, 84, 88))]
    L += regen(26, 1.5, 9, 0.65); return [ende(fade(raum(mix(*L), 0.25, 5000, -18)[:int(2.7 * SR)], 0, 1.0))]
@klang('banane-da', 'Goldene Banane ist aufgetaucht', 'Kisten')
def _():
    L = [(E('shine/sweep', 0), 0.1, -10)]
    for k, m in enumerate((79, 83, 86, 91, 95)): L += [(N('harfe', m, 0.4), k * 0.07, -1), (glas(440 * 2 ** ((m - 69) / 12), 0.5, 0.09), k * 0.07, -11)]
    L += [(N('harfe', 100, 0.3), 0.38, -3), (glas(2637, 0.9, 0.25), 0.38, -8)]; return [ende(fade(raum(mix(*L), 0.3, 7000, -16)[:int(1.5 * SR)], 0, 0.6))]
@klang('banane', 'Goldene Banane eingesammelt', 'Kisten')
def _():
    return [ende(fade(mix((marke(1, 1.2), 0, -7), (N('harfe', 83, 0.5), 0, -1), (N('marimba', 83, 0.4), 0, -4), (N('harfe', 88, 0.5), 0.08, 0), (N('marimba', 88, 0.4), 0.08, -3), (glas(2637, 0.7, 0.2), 0.08, -8), *regen(5, 0.3, 3, 0.1))[:int(0.95 * SR)], 0, 0.4))]

# ---------- Munition, Heilen, Schutz ----------
@klang('munition-deckel', 'Munitionskiste oder Beutekiste öffnen', 'Ausrüstung')
def _():
    return [ende(mix((st(E('belt/buckle', i, cut=(0.2, 0.48)), -1), 0, -2), (st(E('lock/latch', i, cut=(0.02, 0.25)), 2), 0.0, -4), (abkling(st(E('bin/lid', i, cut=(0, 0.4)), 2), 0.08), 0.09, 0), (abkling(st(E('metal/drop', i, cut=(0.03, 0.3)), 3), 0.05), 0.1, -8))[:int(0.42 * SR)]) for i in range(2)]
@klang('munition-nehmen', 'Munition aufnehmen', 'Ausrüstung')
def _():
    out = []
    for i in range(2):
        # Patronen klimpern (Messing), dann rastet das Magazin ein
        r = np.random.default_rng(i + 3); L = [(modal([f, f * 2.3, f * 3.9], [1, 0.5, 0.25], [0.03, 0.018, 0.01], 0.12, k, 0.5), 0.01 + k * 0.03 + r.uniform(0, 0.015), r.uniform(-13, -6)) for k, f in enumerate(r.uniform(1900, 3300, 9))]
        L += [(st(E('coins/handful', i, cut=(0, 0.3)), -2), 0, -7), (kante(E('gun/reload', 1 + 2 * i, cut=(0.2, 0.45))), 0.3, 0), (abkling(st(E('lock/latch', i, cut=(0.02, 0.25)), -3), 0.04), 0.3, -2)]; out.append(ende(mix(*L)[:int(0.55 * SR)]))
    return out
@klang('munition-neu', 'Neue Munitionskiste steht da', 'Ausrüstung')
def _():
    return [ende(mix((st(E('land/dirt', 1), -5), 0, 0), (abkling(st(E('heavy_drop/floor', 1, cut=(0, 0.6)), -3), 0.07), 0, -4), (st(E('coins/handful', 0, cut=(0, 0.25)), -6), 0.03, -13))[:int(0.45 * SR)])]
@klang('heilen-start', 'Heilen: Verband aufreißen', 'Ausrüstung')
def _():
    return [ende(mix((st(E('envelope/tear', 0, cut=(0.3, 0.75)), 1), 0, 0), (E('crisp_packet/rustle', 0, cut=(0.6, 1.1)), 0.0, -8), (st(E('cloth/rustle', 0), 1), 0.3, -4))[:int(0.8 * SR)])]
@klang('heilen-fertig', 'Heilen: Verband sitzt', 'Ausrüstung')
def _():
    return [ende(fade(mix((st(E('swipe/cloth', 0), 2), 0, -3), (st(E('hands/rub', 0, cut=(0.4, 0.7)), 0), 0.02, -12), (N('harfe', 76, -0.1), 0.14, -3), (N('marimba', 76, -0.2), 0.14, -5), (N('harfe', 83, 0), 0.25, -1), (N('marimba', 83, -0.2), 0.25, -4))[:int(0.9 * SR)], 0, 0.35))]
@klang('platte-start', 'Schutzplatte: Klettverschluss auf', 'Ausrüstung')
def _():
    return [ende(mix((st(E('velcro/rip', 0, cut=(0.35, 0.75)), -2), 0, 0), (st(E('cloth/rustle', 1), -1), 0.05, -9))[:int(0.45 * SR)])]
@klang('platte-rein', 'Schutzplatte sitzt', 'Ausrüstung')
def _():
    return [ende(mix((st(E('bag/drop', 0, cut=(0.12, 0.5)), -2), 0, -2), (abkling(st(E('knock/plastic', 0), -6), 0.04), 0.03, 0), (abkling(st(E('break/rock', 0, cut=(0, 0.2)), 0), 0.03), 0.03, -5), (st(E('belt/buckle', 1, cut=(0.2, 0.45)), 1), 0.16, -7), (st(E('velcro/rip', 1, cut=(0.5, 0.6)), -4), 0.2, -13))[:int(0.45 * SR)])]
@klang('deckung-auf', 'Mobile Deckung aufstellen', 'Ausrüstung')
def _():
    k = lambda i, p: abkling(st(E('lock/latch', i, cut=(0.02, 0.28)), p), 0.05); return [ende(mix((k(0, -3), 0, -4), (st(E('drawer/slide', 0, cut=(0.3, 0.6)), 3), 0.02, -9), (k(1, -1), 0.09, -3), (st(E('car_trunk/slam', 0), -1), 0.17, 0), (abkling(st(E('metal/drop', 0), -5), 0.06), 0.17, -5), (k(2, 2), 0.26, -8))[:int(0.65 * SR)])]
@klang('deckung-faellt', 'Mobile Deckung fällt um', 'Ausrüstung')
def _():
    return [ende(mix((st(E('gate/metal', 1, cut=(0.0, 0.5)), -2), 0, -11), (st(E('break/crate', 1, cut=(0, 0.3)), -2), 0, -7), (st(E('car_door/slam', 0), -5), 0.42, 0), (abkling(st(E('metal/drop', 1), -6), 0.1), 0.42, -3), (st(E('bin/lid', 1, cut=(0, 0.6)), -2), 0.45, -8))[:int(1.05 * SR)])]

# ---------- Bombenmodus ----------
@klang('bombe-taste', 'Bombe legen: Tastendruck', 'Bombe')
def _():
    return [ende(fade(mix((abkling(st(kante(E('keyboard/mechanical', i)), 1), 0.025), 0, 0), (fade(ton(0.06, f, None) + 0.3 * ton(0.06, f * 2), 0.002, 0.02), 0.012, -10))[:int(0.1 * SR)], 0, 0.01)) for i, f in enumerate((1850, 2060, 2210))]
@klang('bombe-piep', 'Bombe piept', 'Bombe')
def _():
    x = fade(ton(0.1, 2800) + 0.25 * ton(0.1, 5600) + 0.3 * ton(0.1, 1400), 0.0015, 0.035); return [ende(raum(x, 0.04, 6000, -20))]
@klang('bombe-gelegt', 'Bombe ist scharf', 'Bombe')
def _():
    b = lambda f, d: fade(kasten(saege(d, f, 2, 0, 5)), 0.002, 0.03); return [ende(fade(mix((b(988, 0.09), 0, -4), (b(988, 0.09), 0.12, -4), (b(1318, 0.12), 0.24, -3), (st(E('timpani/hit', 0), -4), 0.36, 0), (N('klavier', 40, 0.4, 0.8), 0.36, -3), (N('klavier', 52, 0.4, 0.8), 0.36, -5))[:int(1.3 * SR)], 0, 0.5))]
@klang('entschaerfen-tick', 'Bombe entschärfen: Zange am Draht', 'Bombe')
def _():
    return [ende(mix((abkling(st(kante(E('scissors/snip', i % 2, cut=(0.0, 0.3))), 3 + i), 0.03), 0, 0), (abkling(kante(E('switch/small', i % 2)), 0.02), 0.045, -5))[:int(0.13 * SR)]) for i in range(3)]
@klang('entschaerft', 'Bombe entschärft', 'Bombe')
def _():
    d = 0.6; x = ton(d, 1500, 240, 0.25) + 0.3 * ton(d, 3000, 480, 0.12); return [ende(fade(mix((abkling(E('scissors/snip', 0, cut=(0, 0.3)), 0.05), 0, 0), (kasten(x), 0.05, -5), (st(E('switch/industrial', 0, cut=(0, 0.6)), -2), 0.62, -4))[:int(1.1 * SR)], 0, 0.3))]

# ---------- Funk und Warnungen ----------
@klang('funk', 'Funkspruch: Luftschlag angefordert', 'Funk')
def _():
    n = lambda d, s: bp(rausch(d, 'weiss', s), 600, 3200, 3); t = np.arange(int(0.26 * SR)) / SR; r = np.random.default_rng(2); h = np.interp(t, np.linspace(0, 0.26, 14), r.uniform(0.25, 1, 14))
    return [ende(mix((abkling(kante(E('switch/small', 0)), 0.02), 0, -4), (fade(n(0.26, 1) * h, 0.004, 0.02), 0.01, -5), (fade(kasten(ton(0.09, 1046)), 0.004, 0.02), 0.29, -8), (fade(kasten(ton(0.13, 1568)), 0.004, 0.03), 0.42, -8), (fade(n(0.07, 3), 0.002, 0.03), 0.57, -8), (abkling(kante(E('switch/small', 1)), 0.02), 0.6, -8)))]
@klang('luftwarnung', 'Warnung: Luftschlag im Anflug', 'Funk')
def _():
    x = np.zeros(int(1.05 * SR))
    for i in range(6): p = fade(saege(0.13, 988 if i % 2 == 0 else 740, 2), 0.004, 0.02); k = int(i * 0.16 * SR); x[k:k + len(p)] += p
    return [ende(kasten(raum(x, 0.06, 4000, -15)))]
@klang('zone-warnung', 'Battle Royale: Die Zone wird kleiner', 'Runde')
def _():
    # Signalhorn, tief und weit weg
    a = st(E('ship_horn/blast', 0, cut=(0.6, 3.2)), 3); b = st(E('brass/low', 0), -3); return [ende(fade(raum(mix((fade(a, 0.08, 0.6), 0, 0), (b, 0, -7), (st(E('timpani/hit', 0), -5), 0, -5)), 0.4, 1800, -14)[:int(2.4 * SR)], 0, 0.8))]
@schleifen('zone', 'Battle Royale: außerhalb der Zone', 'Runde', fest=True)
def _():
    L = 3.0; n = int(L * SR); t = np.arange(n) / SR; g = ring(gleich(st(E('wind/gale', 1, 20, cut=(2, 9)), -5)), L, 0.5); c = ring(hp(E('fire/camp', 0, 20, cut=(2, 7)), 2500), L, 0.3); h = np.sin(2 * np.pi * 52 * t) + 0.6 * np.sin(2 * np.pi * 235 / 3 * t) + 0.4 * np.sin(2 * np.pi * 156 * t)
    return lagen(L, (ringfilter(g, lambda z: bp(z, 90, 1800)), 0), (h, -10), (sat(norm(c), 2), -9)), L

# ---------- Klappziele im Training ----------
@klang('ziel-treffer', 'Training: Stahlziel getroffen', 'Training')
def _():
    return [ende(mix((modal([780 * k, 780 * 1.58 * k, 780 * 2.76 * k, 780 * 4.2 * k, 780 * 5.4 * k], [1, 0.45, 0.5, 0.3, 0.2], [0.2, 0.12, 0.1, 0.06, 0.04], 0.75, i, 0.8), 0, 0), (abkling(st(E('brake_drum/hit', i % 2, cut=(0, 0.6)), -5), 0.12), 0, -5), (abkling(st(E('metal/drop', i, cut=(0.03, 0.3)), 0), 0.04), 0, -5))) for i, k in enumerate((1, 0.97, 1.03))]
@klang('ziel-kopf', 'Training: Kopf des Stahlziels getroffen', 'Training')
def _():
    return [ende(mix((modal([1350 * k, 1350 * 1.52 * k, 1350 * 2.76 * k, 1350 * 4.4 * k, 1350 * 5.4 * k], [1, 0.4, 0.5, 0.25, 0.18], [0.2, 0.1, 0.1, 0.05, 0.035], 0.75, i, 0.9), 0, 0), (abkling(E('anvil/strike', i, cut=(0, 0.6)), 0.12), 0, -5))) for i, k in enumerate((1, 1.03))]
@klang('ziel-hoch', 'Training: Ziel klappt hoch', 'Training')
def _():
    return [ende(mix((fade(st(E('drill/electric', 0, cut=(0.8, 1.2)), -6), 0.05, 0.05), 0, -10), (fade(st(E('gate/metal', 0, cut=(0.02, 0.4)), 2), 0.05, 0.1), 0, -10), (st(E('lock/latch', 0, cut=(0.02, 0.3)), -4), 0.3, 0), (abkling(st(E('metal/drop', 0), -3), 0.07), 0.3, -2))[:int(0.65 * SR)])]
@klang('ziel-runter', 'Training: Ziel fällt um', 'Training')
def _():
    return [ende(mix((fade(st(E('gate/metal', 0, cut=(0.02, 0.35)), 0), 0.05, 0.1), 0, -14), (st(E('car_door/slam', 0), -2), 0.28, 0), (abkling(st(E('brake_drum/hit', 0, cut=(0, 0.8)), -11), 0.18), 0.28, -3), (abkling(st(E('metal/drop', 1), -5), 0.09), 0.28, -3), (abkling(st(E('metal/drop', 2, cut=(0.03, 0.4)), -4), 0.06), 0.42, -11))[:int(0.95 * SR)])]

# ---------- Absprung ----------
@klang('absprung', 'Aus dem Flugzeug springen', 'Absprung')
def _():
    return [ende(fade(mix((fade(E('whoosh_big/gust', 0), 0.05, 0.3), 0, 0), (st(E('land/concrete', 0), -5), 0, -8), (st(E('cloth/flag', 0), -1), 0.25, -6), (fade(E('wind/gale', 0, 20, cut=(5, 6.3)), 0.2, 0.5), 0.1, -4))[:int(1.3 * SR)], 0, 0.4))]
@klang('fallschirm', 'Fallschirm geht auf', 'Absprung')
def _():
    k = [(st(E('cloth/flag', i % 3), -2 + i), 0.05 + 0.13 * i, -6 + i) for i in range(4)]; return [ende(fade(mix((E('zipper/pull', 0, cut=(0.15, 0.4)), 0, -9), (E('cloth/tear', 0, cut=(0.0, 0.18)), 0.06, -9), *k, (st(E('whip/swish', 0), -5), 0.48, -3), (st(E('impact/slam', 0, cut=(0.22, 0.55)), -3), 0.58, 0), (st(E('bag/drop', 1, cut=(0.1, 0.5)), -5), 0.57, -2), (st(E('cloth/flag', 2), -6), 0.68, -4), (st(E('wings/flap', 0, cut=(0.2, 1.3)), -6), 0.75, -7), (st(E('leather/grab', 0), -5), 0.72, -10))[:int(1.9 * SR)], 0, 0.5))]
@schleifen('freifall', 'Fahrtwind im freien Fall und am Fallschirm', 'Absprung', fest=True)
def _():
    L = 4.0; a = ring(gleich(E('wind/gale', 0, 20, cut=(2, 9)), 0.6, 0.9), L, 0.5); b = ring(np.resize(gleich(st(E('spray_can/spray', 0, cut=(0.15, 0.75)), -6), 0.1), int(5 * SR)), L, 0.4); c = ring(gleich(E('rocket/launch', 0, cut=(1, 7)), 0.5), L, 0.4)
    # Kleidung flattert etwa 11-mal pro Sekunde
    r = np.random.default_rng(3); fl = [E('cloth/flag', i) for i in range(3)]; s = []
    for x in fl:
        p, _ = signal.find_peaks(np.abs(x), height=0.35, distance=int(0.05 * SR)); s += [fade(x[max(0, q - 400):q + 3000], 0.004, 0.03) for q in p]
    f = kreis(L, [(st(s[r.integers(len(s))], r.uniform(-6, -2)), (k + r.uniform(-0.3, 0.3)) * L / 44, r.uniform(-9, 0)) for k in range(44)]); return lagen(L, (a, 0), (ringfilter(b, lambda z: hp(z, 1500)), -13), (ringfilter(c, lambda z: bp(z, 60, 400)), -9), (f, -9)), L
