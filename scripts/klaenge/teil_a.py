# Fahrzeuge: Panzer, Hubschrauber, Raketen, Flugzeuge, Drohne
from dsp import *
from klang import klang, schleifen

# ---------- Panzer (Leopard 2: Zwoelfzylinder-Diesel, im Stand etwa 80 Zuendungen pro Sekunde) ----------
@schleifen('panzer-motor', 'Panzer: Motor (im Stand)', 'Panzer')
def _():
    # Aufnahme eines Traktors, dreimal so tief und schwer: grosse Zylinder, dazu das Rollen einer zweiten Aufnahme
    a = gleich(st(E('tractor/idle', 0, cut=(1.0, 8.2)), -7)); b = gleich(st(E('tractor/idle', 1, cut=(0.6, 7.6)), -5))
    n = min(len(a), len(b)); x = norm(a[:n]) + norm(lp(b[:n], 260)) * 0.55
    x = eq(eq(lp(x, 5200, 2), 62, 3, 1.0), 1000, 5, 0.7)
    return sat(norm(x), 1.3), 4.0
@schleifen('panzer-fahrt', 'Panzer: Motor unter Last (fährt)', 'Panzer')
def _():
    a = gleich(st(E('tractor/idle', 2, cut=(2.6, 8.4)), -3)); b = gleich(st(E('truck/reverse', 0, cut=(0.2, 7.6)), -4)); b = lp(b, 700)
    n = min(len(a), len(b)); x = norm(a[:n]) + norm(b[:n]) * 0.5
    # Pfeifen der beiden Turbolader, leise
    tb = np.resize(gleich(st(E('vacuum/cleaner', 0, cut=(1.4, 3.6)), -4)), n); x = norm(x) + norm(bp(tb, 700, 5200)) * 0.12
    x = eq(eq(lp(x, 6500, 2), 95, 4, 0.9), 1400, 2, 0.8)
    return sat(norm(x), 1.5), 4.0
@schleifen('panzer-ketten', 'Panzer: Ketten rasseln und quietschen', 'Panzer', fest=True)
def _():
    # Kettenglieder schlagen etwa 11-mal pro Sekunde auf Laufrollen und Leitrad, jedes etwas anders
    L = 3.2; r = np.random.default_rng(4); ev = []; n = 36
    for i in range(n):
        t = (i + r.uniform(-0.16, 0.16)) * L / n
        m = E('metal/drop', i % 3, cut=(0.03, 0.22)); ev.append((abkling(st(m, r.uniform(-9, -6)), 0.05), t, r.uniform(-7, -1) - (3 if i % 3 else 0)))
        d = E('dumbbell/grab', i % 2, cut=(0.02, 0.2)); ev.append((abkling(st(d, r.uniform(-6, -3)), 0.045), t + 0.02, r.uniform(-9, -4)))
        if i % 2 == 0: ev.append((st(E('chain/rattle', i // 2 % 3, cut=(0.2, 0.62)), -14 + r.uniform(-2, 2)), t, r.uniform(-15, -10)))
    # Quietschen der Kettenbolzen, unregelmaessig
    q = E('gate/metal', 0, cut=(0.02, 0.5)); q2 = E('gate/metal', 2, cut=(0.02, 0.48))
    for t, s, g in ((0.35, 3, -15), (1.25, 5, -17), (1.72, 1, -14), (2.6, 4, -16)): ev.append((fade(bp(st(q if t < 1.5 else q2, s), 600, 5000), 0.05, 0.12), t, g))
    y = kreis(L, ev); k = ring(st(E('garage_door/open', 0, cut=(0.6, 7)), -5), L, 0.4); y = lagen(L, (y, 0), (hp(k, 120), -7))
    return ringfilter(sat(norm(y), 1.6), lambda z: eq(lp(hp(z, 90, 2), 7000, 2), 420, 3, 0.8)), L
@schleifen('panzer-turm', 'Panzer: Turm dreht sich', 'Panzer')
def _():
    # elektrischer Richtantrieb: Surren eines Motors mit Getriebe
    a = gleich(st(E('drill/electric', 0, cut=(0.7, 3.5)), -13)); b = gleich(st(E('drill/electric', 1, cut=(0.7, 3.5)), -20)); n = min(len(a), len(b))
    x = norm(lp(a[:n], 2600)) + 0.6 * norm(lp(b[:n], 900)); return norm(eq(hp(x, 110, 2), 480, 4, 1.2)), 2.4
@klang('panzer-schuss', 'Panzer: Kanone feuert', 'Panzer', q=4)
def _():
    out = []
    for i, p in enumerate((0, -1.2)):
        k = kante(E('gunshot/rifle', i, cut=(0, 1.4))); k = st(k, -8 + p)
        e = st(kante(E('explosion/near', i)), -6 + p); b = st(E('boom/heavy', 0), -4 + p); b = kante(b, 0.3)
        d = st(E('thunder/crack', i, cut=(0.35, 3.4)), -5)
        x = mix((abkling(k, 0.3), 0, -3), (abkling(e, 0.6), 0.004, 0), (abkling(b, 0.35), 0.006, -4), (abkling(fade(d, 0.03), 0.55), 0.06, -9), (ton(0.5, 62, 26, 0.14), 0, -3))
        # Huelse faellt in den Korb
        h = st(E('heavy_drop/floor', 1 + i, cut=(0, 0.7)), -4); x = mix((sat(norm(x), 2.2), 0, 0), (h, 0.62, -27))
        out.append(ende(abkling(hp(x, 24, 2), 0.8, 1.1)[:int(2.5 * SR)]))
    return out
@klang('panzer-luke', 'Panzer: Luke schlägt zu', 'Panzer')
def _():
    out = []
    for i in range(2):
        a = st(E('car_trunk/slam', i), -6 - i); b = st(E('heavy_drop/floor', i, cut=(0, 0.9)), -7); c = st(E('lock/latch', i), -4)
        x = mix((a, 0, 0), (abkling(b, 0.16), 0.035, -8), (c, 0.24, -13)); out.append(ende(raum(eq(x, 260, 3), 0.12, 2500, -18)))
    return out
@klang('panzer-treffer', 'Panzer: Kugel prallt an der Panzerung ab', 'Panzer')
def _():
    out = []
    for i, s in enumerate((-9, -11.5, -7.5, -10)):
        a = abkling(st(E('anvil/strike', i % 3, cut=(0, 0.7)), s), 0.07); b = abkling(st(E('metal/drop', i % 3, cut=(0.03, 0.5)), -3 + i), 0.05); k = E('hit/metal', i % 2, cut=(0, 0.2))
        sp = hp(E('cap_gun/shot', i % 2, cut=(0.02, 0.12)), 2500); x = mix((a, 0, -4), (b, 0, 0), (abkling(st(k, -4), 0.03), 0, -5), (sp, 0, -7))
        out.append(ende(eq(x, 900, 3)))
    return out
@klang('panzer-anstoss', 'Panzer: fährt gegen ein festes Hindernis', 'Panzer')
def _():
    a = st(E('car_door/slam', 0), -8); b = st(E('impact/car', 0), -5); c = st(E('break/rock', 1, cut=(0, 0.8)), -5); d = st(E('gate/metal', 1, cut=(0.45, 1.6)), -6)
    return [ende(abkling(mix((a, 0, 0), (kante(b, 0.3), 0, -3), (c, 0.02, -6), (d, 0.02, -8)), 0.3, 0.25))]
@klang('baum-bruch', 'Umfahren: Baum bricht', 'Panzer')
def _():
    out = []
    for i, p in enumerate((-3, -5, -1.5)):
        # Stamm knackt und reisst, danach rauscht die Krone
        a = E('tree/fall', i, cut=(1.6, 3.2)); b = st(E('break/crate', i), -6 + p); c = st(E('twigs/snap', 1 + i % 2, cut=(0, 0.6)), -7)
        k = E('step/leaves', i); k2 = st(E('step/leaves', (i + 1) % 3), -3)
        r = mix((fade(k, 0.2, 0.2), 0, 0), (fade(k2, 0.2, 0.3), 0.35, -2))
        x = mix((st(a, p), 0, 0), (b, 0, -4), (c, 0.12, -9), (c, 0.3, -12), (lp(r, 9000), 0.3, -9)); out.append(ende(abkling(x, 0.5, 0.7)[:int(1.7 * SR)]))
    return out
@klang('baum-aufschlag', 'Umfahren: Baum schlägt auf', 'Panzer')
def _():
    out = []
    for i in range(2):
        a = st(E('land/dirt', i), -9); b = st(E('bag/drop', i), -7); c = E('step/leaves', i); d = st(E('step/twigs', i), -4); e = st(E('step/leaves', 2 - i), -5)
        x = mix((a, 0, 0), (kante(b, 0.3), 0, -3), (hp(c, 300), 0, -6), (d, 0.05, -8), (fade(e, 0.05, 0.4), 0.1, -9), (ton(0.3, 70, 38, 0.08), 0, -5)); out.append(ende(x))
    return out
@klang('mauer-bruch', 'Umfahren: Mauer bricht', 'Panzer')
def _():
    out = []; r = np.random.default_rng(8)
    for i in range(3):
        L = [(st(E('break/rock', i), -7 + i), 0, 0), (st(E('break/rock', (i + 1) % 3), -3), 0.03, -4), (st(E('impact/car', i % 2, cut=(0.22, 0.53)), -5), 0, -4)]
        # Steine rollen und rieseln nach
        for k in range(16):
            t = 0.12 + r.exponential(0.32)
            if t < 1.3: L.append((st(E('break/rock', k % 3, cut=(0.3, 0.75)) if k % 2 else kante(E('land/concrete', k % 3, cut=(0, 0.2))), r.uniform(-4, 6)), t, r.uniform(-16, -8) - t * 5))
        out.append(ende(mix(*L)[:int(1.7 * SR)]))
    return out
@klang('holz-bruch', 'Umfahren: Holz splittert (Zaun, Kiste)', 'Panzer')
def _():
    return [ende(mix((st(E('break/crate', i), p), 0, 0), (kante(E('hit/wood', i)), 0, -5), (st(E('twigs/snap', 1, cut=(0, 0.4)), -5 + 2 * i), 0.09, -10), (st(E('break/crate', (i + 1) % 3, cut=(0, 0.35)), 3), 0.16, -11))) for i, p in enumerate((-3, -5, -1))]
@klang('metall-bruch', 'Umfahren: Metall wird umgedrückt', 'Panzer')
def _():
    out = []
    for i in range(2):
        a = st(E('gate/metal', 1 + i, cut=(0.42, 2.0)), -3 - i); b = st(E('metal/drop', i), -8); c = st(E('bin/lid', i), -4); d = st(E('garage_door/open', 0, cut=(7.2, 8.4)), -5)
        x = mix((a, 0, 0), (b, 0.02, -3), (c, 0.16, -7), (d, 0.1, -8)); out.append(ende(abkling(x, 0.35, 0.5)[:int(1.5 * SR)]))
    return out
@klang('busch', 'Umfahren: Busch raschelt', 'Panzer')
def _():
    return [ende(mix((fade(E('step/leaves', i), 0.03, 0.1), 0, 0), (E('step/twigs', i + 1), 0.03, -4), (st(E('step/leaves', i + 1), -4), 0.12, -4))[:int(0.8 * SR)]) for i in range(2)]

# ---------- Hubschrauber (Apache: vier Blaetter, gut 19 Schlaege pro Sekunde) ----------
def schlaege():
    """einzelne Blattschlaege aus den Rotoraufnahmen schneiden (Zweiblatt, 10,9 pro Sekunde)"""
    out = []
    for i in range(3):
        x = E('helicopter/rotor', i, cut=(0.4, 4.0)); h = signal.sosfiltfilt(signal.butter(2, 40, 'low', fs=SR, output='sos'), np.abs(x))
        p, _ = signal.find_peaks(h, distance=int(0.075 * SR), height=np.median(h) * 1.15)
        for k in p:
            if k > 1200 and k + 4300 < len(x): out.append(fade(x[k - 1200:k + 4300], 0.012, 0.055))
    return out
def rotor(L, n=44):
    """Vierblattrotor: 44 Schlaege in L Sekunden (19,3 pro Sekunde wie beim Apache), jedes der vier Blaetter klingt etwas anders"""
    r = np.random.default_rng(12); s = schlaege(); v = [s[i] for i in r.choice(len(s), 4, replace=False)]; ton_ = (0, -1.2, 0.6, -0.5); ev = []
    for i in range(n):
        x = st(v[i % 4] if r.random() < 0.7 else s[r.integers(len(s))], ton_[i % 4] + r.uniform(-0.3, 0.3)); ev.append((x, i * L / n + r.uniform(-0.0012, 0.0012), (0, -1.6, -0.6, -2.2)[i % 4] + r.uniform(-0.7, 0.7)))
    return kreis(L, ev)
HL = 44 / 19.33
def band(x, L=HL): return ring(np.resize(gleich(x), int((L + 1) * SR)), L, 0.4)
@schleifen('heli-aussen', 'Hubschrauber von außen: Rotor und Turbinen', 'Hubschrauber', fest=True)
def _():
    x = rotor(HL); g = band(st(E('rocket/launch', 2, cut=(1, 6)), 2)); tb = band(st(E('vacuum/cleaner', 1, cut=(0.9, 3.4)), 1)); f = band(st(E('vacuum/cleaner', 0, cut=(1.4, 3.4)), -9))
    y = lagen(HL, (x, 0), (g, -13), (ringfilter(tb, lambda z: bp(z, 2200, 9000)), -20), (ringfilter(f, lambda z: bp(z, 200, 1200)), -17))
    return ringfilter(sat(norm(y), 1.7), lambda z: eq(eq(z, 85, 4, 0.9), 700, 2, 0.8)), HL
@schleifen('heli-innen', 'Hubschrauber im Cockpit', 'Hubschrauber', fest=True)
def _():
    # gedaempfter Rotor, dafuer Getriebe und Turbinen naeher
    x = ringfilter(rotor(HL), lambda z: lp(z, 480, 2)); g = band(st(E('vacuum/cleaner', 0, cut=(1.4, 3.4)), -5)); tr = band(st(E('drill/electric', 0, cut=(0.7, 3.5)), -9)); w = band(E('wind/gale', 0, 20, cut=(3, 7)))
    y = lagen(HL, (x, 0), (ringfilter(g, lambda z: bp(z, 500, 4200)), -16), (ringfilter(tr, lambda z: bp(z, 350, 1500)), -17), (ringfilter(w, lambda z: bp(z, 250, 6000)), -14))
    return ringfilter(sat(norm(y), 1.4), lambda z: eq(z, 78, 4, 0.9)), HL
@klang('heli-mg', 'Hubschrauber: Bordkanone (30 mm)', 'Hubschrauber', q=4)
def _():
    out = []
    for i in range(4):
        k = kante(E('gunshot/rifle', i, cut=(0, 1.0))); a = abkling(st(k, -7.5 + 0.5 * i), 0.09); e = abkling(st(kante(E('explosion/near', i % 3)), -2), 0.07)
        m = st(E('lock/latch', i % 3, cut=(0.03, 0.2)), -7); x = mix((a, 0, 0), (e, 0, -3), (ton(0.18, 105, 48, 0.05), 0, -4), (m, 0.055, -13))
        out.append(ende(eq(sat(norm(x), 1.8), 180, 2)[:int(0.55 * SR)]))
    return out
@klang('rakete-start', 'Rakete zündet und fliegt weg (Werfer und Hubschrauber)', 'Raketen', q=4)
def _():
    out = []
    for i in range(3):
        z = kante(E('rocket/launch', 1, cut=(0, 0.5))); f = E('fire/whoosh', i); f = kante(f, 0.15); r = E('rocket/launch', 1, cut=(0.7 + 0.8 * i, 2.6 + 0.8 * i)); s = E('spray_can/spray', i % 2)
        # das Fauchen faellt in der Tonhoehe (sie entfernt sich) und wird dumpfer
        r = glide(norm(r), 5, -5, 0.7); r = fade(r, 0.015); r = abkling(r, 0.42, 0.08); s = abkling(st(np.resize(s, int(0.9 * SR)), -4), 0.25)
        x = mix((r, 0.02, 0), (abkling(st(z, 2), 0.06), 0, -2), (abkling(st(f, 3), 0.35), 0, -4), (fade(s, 0.01, 0.2), 0.01, -9)); out.append(ende(sat(norm(x), 1.6)[:int(1.5 * SR)]))
    return out
@klang('schuss-rakete', 'Raketenwerfer: Abschussknall', 'Raketen', q=4)
def _():
    out = []
    for i in range(2):
        a = st(kante(E('explosion/near', 1 + i)), 0); k = st(kante(E('gunshot/rifle', i, cut=(0, 1.2))), -5); r = st(E('boom/heavy', 0), 2); h = st(E('balloon/burst', i), -5)
        x = mix((abkling(a, 0.22), 0, 0), (abkling(k, 0.2), 0, -4), (kante(h, 0.1), 0, -4), (abkling(kante(r, 0.3), 0.2), 0, -8), (ton(0.35, 85, 36, 0.09), 0, -3))
        # Rueckstrahl faucht aus dem Rohr
        f = abkling(E('fire/whoosh', 1, cut=(0.4, 1.6)), 0.35); x = mix((sat(norm(x), 2), 0, 0), (hp(fade(f, 0.05), 200), 0.05, -10)); out.append(ende(x[:int(1.5 * SR)]))
    return out
@schleifen('raketenflug', 'Rakete im Flug (Raketenmotor)', 'Raketen')
def _():
    a = gleich(st(E('rocket/launch', 1, cut=(1.2, 4.6)), 2), 0.3); b = gleich(st(E('gas_stove/ignite', 0, cut=(0.6, 1.9)), -4), 0.2); c = gleich(E('rocket/launch', 2, cut=(1, 4)), 0.3); n = min(len(a), len(c)); b = np.resize(b, n)
    return sat(norm(norm(hp(a[:n], 120)) + norm(hp(b, 900)) * 0.4 + norm(lp(c[:n], 200)) * 0.4), 1.6), 1.8

# ---------- Suchkopf und Warntoene (elektronisch, wie aus einem kleinen Lautsprecher) ----------
def kasten(x):
    """Kopfhoerer oder Cockpit-Lautsprecher: enger Bereich, etwas rau"""
    return bp(sat(norm(x), 1.8), 350, 5200, 2)
def saege(d, f, seed=1, zittern=0.0, form=8):
    n = int(d * SR); r = np.random.default_rng(seed); j = lp(r.standard_normal(n), 30, 2); j = j / (np.abs(j).max() + 1e-9) * zittern
    p = 2 * np.pi * np.cumsum(f * (1 + j)) / SR; return sum(np.sin(k * p) / k for k in range(1, form + 1))
@klang('suchkopf-suche', 'Lenkrakete: Suchkopf sucht (Knurren)', 'Raketen')
def _():
    # Knurren: tiefer, rauer Ton, der schnell flattert
    d = 0.2; t = np.arange(int(d * SR)) / SR; x = saege(d, 430, 3, 0.03) * (0.55 + 0.45 * signal.sawtooth(2 * np.pi * 34 * t)) + 0.25 * rausch(d, 'weiss', 4)
    return [fade(kasten(x), 0.012, 0.05)]
@schleifen('suchkopf-fest', 'Lenkrakete: Ziel fest erfasst (Dauerton)', 'Raketen', fest=True)
def _():
    L = 0.6; n = int(L * SR); t = np.arange(n) / SR; x = sum(a * np.sin(2 * np.pi * f * t) for f, a in ((1150, 1), (2300, 0.45), (3450, 0.25), (1160, 0.5), (4600, 0.1)))
    x *= 0.85 + 0.15 * np.sin(2 * np.pi * 50 * t); return ringfilter(x, kasten), L
@klang('warn-erfasst', 'Hubschrauber: Warnton, ein Gegner zielt auf dich', 'Hubschrauber')
def _():
    x = np.zeros(int(1.05 * SR))
    for i in range(4): p = fade(saege(0.13, 940, 2) , 0.004, 0.02); k = int(i * 0.26 * SR); x[k:k + len(p)] += p
    return [kasten(raum(x, 0.05, 4000, -16))]
@klang('warn-rakete', 'Warnton: Lenkrakete kommt', 'Hubschrauber')
def _():
    x = np.zeros(int(1.05 * SR))
    for i in range(6): p = fade(saege(0.085, 1480 if i % 2 else 1120, 2), 0.003, 0.015); k = int(i * 0.16 * SR); x[k:k + len(p)] += p
    return [kasten(raum(x, 0.05, 4500, -16))]
@klang('heli-absturz', 'Hubschrauber: getroffen, Alarm und stotternde Turbine', 'Hubschrauber', q=5)
def _():
    d = 2.9; t = np.arange(int(d * SR)) / SR; f = np.where((t / 0.19).astype(int) % 2 == 0, 880, 630) * (1 - 0.09 * t / d); a = sum(np.sin(k * 2 * np.pi * np.cumsum(f) / SR) / k for k in range(1, 8))
    a = kasten(a * (0.25 + 0.75 * ((t % 0.19) < 0.165))); m = E('helicopter/rotor', 2, cut=(0.4, 4.2)); m = glide(m, 0, -9, 1.2)[:len(t)]
    g = st(E('gate/metal', 0, cut=(0.0, 0.52)), -6); w = glide(E('vacuum/cleaner', 0, cut=(1.2, 3.6)), 0, -16)[:len(t)]; w = bp(w, 400, 5000)
    x = mix((fade(a, 0, 0.5), 0, -9), (fade(eq(m, 90, 4), 0.02, 0.6), 0, 0), (fade(w, 0.02, 0.5), 0, -9), (g, 0.5, -11), (st(g, -3), 1.35, -10), (st(g, 2), 2.0, -13)); return [x[:len(t)]]
@klang('taeuschkoerper', 'Hubschrauber: Täuschkörper', 'Hubschrauber')
def _():
    L = []
    for i in range(3):
        L += [(abkling(st(E('party_popper/pop', 0, cut=(0.09, 0.5)), -5 + i), 0.07), i * 0.11, 0 - i), (abkling(st(E('match/strike', i % 2), -2), 0.5), i * 0.11 + 0.03, -6)]
    z = abkling(fade(st(np.resize(E('gas_stove/ignite', 0, cut=(0.5, 1.9)), int(1.7 * SR)), -2), 0.1, 0.3), 0.7); f = abkling(E('fire/whoosh', 1, cut=(0.4, 2.0)), 0.5)
    return [ende(mix(*L, (z, 0.12, -10), (f, 0.05, -6)))]

# ---------- Flugzeuge ----------
@schleifen('bomber-aussen', 'Bomber von außen: Triebwerke', 'Flugzeuge')
def _():
    a = gleich(E('pass/jet', 0, cut=(1.0, 5.2)), 0.6, 0.95); b = gleich(st(E('rocket/launch', 0, cut=(0.8, 6.5)), -2), 0.6); n = min(len(a), len(b)); w = np.resize(gleich(st(E('vacuum/cleaner', 1, cut=(0.9, 3.4)), -9)), n)
    return sat(norm(norm(a[:n]) + norm(b[:n]) * 0.55 + norm(bp(w, 700, 4000)) * 0.07), 1.3), 3.6
@schleifen('bomber-innen', 'Bomber im Cockpit', 'Flugzeuge')
def _():
    a = gleich(st(E('rocket/launch', 2, cut=(0.8, 7)), -4), 0.6); b = gleich(E('wind/gale', 1, 20, cut=(4, 11)), 0.8); n = min(len(a), len(b)); w = np.resize(gleich(st(E('vacuum/cleaner', 0, cut=(1.4, 3.4)), -7)), n)
    return norm(norm(lp(a[:n], 500)) + norm(bp(b[:n], 150, 2600)) * 0.4 + norm(bp(w, 500, 2600)) * 0.08), 3.8
@klang('jet', 'Jet fliegt vorbei', 'Flugzeuge', q=5)
def _():
    out = []
    for i in range(2):
        d = 3.6; a = E('pass/jet', i, cut=(0.1, 5.4)); b = E('thunder/crack', i, cut=(0.5, 5)); r = st(E('rocket/launch', 2 - i, cut=(0.6, 6)), 1)
        t = np.arange(int(d * SR)) / SR; h = np.where(t < 2.0, np.exp(-((t - 2.0) / 0.75) ** 2), np.exp(-(t - 2.0) / 0.55)); h = np.maximum(h, 0.02 * (t > 0.2))
        a = glide(a, 5, -5, 1.6)[:len(t)]; r = glide(r, 4, -5, 1.6)[:len(t)]; a = np.pad(gleich(a, 0.5, 0.9), (0, len(t) - len(a))); r = np.pad(gleich(r, 0.4, 0.9), (0, len(t) - len(r)))
        x = norm(a) + norm(r) * 0.8; hell = norm(hp(r, 1500)) * 0.35 * np.exp(-((t - 1.95) / 0.28) ** 2); x = (x + hell) * h
        x = mix((x, 0, 0), (abkling(st(b, -4), 0.7), 2.0, -13)); out.append(fade(sat(norm(x), 1.7), 0.15, 0.5)[:int(d * SR)])
    return out
@klang('bordkanone', 'Luftschlag: Bordkanone des Jets', 'Flugzeuge', q=4)
def _():
    # 65 Schuss pro Sekunde wie die GAU-8: einzelne Knalle so dicht, dass sie zum "Brrrrt" verschmelzen
    r = np.random.default_rng(3); n = int(2.9 * SR); y = np.zeros(n); ks = [abkling(st(kante(E('gunshot/rifle', i, cut=(0, 0.5))), -4), 0.022)[:int(0.12 * SR)] for i in range(4)]; t = 0.0
    while t < 1.2:
        k = ks[r.integers(4)] * r.uniform(0.75, 1.0) * min(1, 0.4 + t * 6); i = int(t * SR); y[i:i + len(k)] += k; t += (1 / 62) * r.uniform(0.93, 1.07)
    b = np.zeros(n); m = int(1.22 * SR); tt = np.arange(m) / SR; b[:m] = signal.sawtooth(2 * np.pi * 62 * tt) * np.minimum(1, tt * 20); b = lp(b, 260)
    e = abkling(st(E('thunder/crack', 1, cut=(0.4, 3)), -3), 0.5); x = mix((sat(norm(y), 2), 0, 0), (b, 0, -7), (fade(e, 0.05), 1.15, -8)); return [ende(raum(norm(x), 0.3, 1800, -17)[:int(2.9 * SR)])]
@klang('kanonen-einschlag', 'Luftschlag: Granate der Bordkanone schlägt ein', 'Flugzeuge')
def _():
    return [ende(mix((abkling(st(kante(E('explosion/near', i)), 2 - i), 0.14), 0, 0), (st(E('break/rock', i), 1), 0, -4), (st(E('land/dirt', i), -3), 0.02, -6), (hp(E('cap_gun/shot', i % 2, cut=(0.02, 0.2)), 900), 0, -7))[:int(0.75 * SR)]) for i in range(3)]
@klang('rumpf-treffer', 'Treffer am eigenen Flugzeug oder Hubschrauber', 'Flugzeuge')
def _():
    return [ende(mix((st(E('car_door/slam', 0), -4 - i), 0, 0), (abkling(st(E('metal/drop', i), -4 + i), 0.12), 0, -3), (st(E('break/glass', i % 2, cut=(0, 0.4)), -3), 0.03, -17), (E('hit/metal', i % 2, cut=(0, 0.15)), 0, -8))[:int(0.6 * SR)]) for i in range(3)]
@klang('bombe-los', 'Bomber: Bombe klinkt aus', 'Flugzeuge')
def _():
    return [ende(mix((st(E('lock/latch', 0), -9), 0, 0), (st(E('car_trunk/slam', 1), -5), 0.02, -3), (st(E('switch/industrial', 0, cut=(0, 0.6)), -6), 0.02, -5), (abkling(st(E('spray_can/spray', 0), -7), 0.2), 0.1, -13), (fade(E('whoosh/low', 0, cut=(0.1, 1.3)), 0.1, 0.4), 0.15, -8)))]
@schleifen('hercules-aussen', 'Transportflugzeug von außen: vier Propeller', 'Flugzeuge', fest=True)
def _():
    return hercules(False)
@schleifen('hercules-innen', 'Transportflugzeug im Laderaum', 'Flugzeuge', fest=True)
def _():
    return hercules(True)
def hercules(innen):
    # C-130: vier Vierblatt-Propeller, 68 Blattschlaege pro Sekunde, nie ganz gleich schnell (Schwebung); L so, dass jede Tonhoehe ganze Schwingungen macht
    L = 4.0; n = int(L * SR); t = np.arange(n) / SR; r = np.random.default_rng(6); y = np.zeros(n)
    for f, g in ((68.0, 1), (68.25, 0.9), (67.75, 0.8), (68.5, 0.7)):
        p = r.uniform(0, 6)
        for k, a in enumerate((1, 0.75, 0.5, 0.38, 0.26, 0.2, 0.14, 0.1, 0.07, 0.05), 1): y += g * a * np.sin(2 * np.pi * f * k * t + p * k + r.uniform(0, 1.2))
    a = ring(gleich(E('pass/jet', 2, cut=(0.6, 5.4)), 0.6, 0.95), L, 0.4); b = ring(gleich(st(E('tractor/idle', 0, cut=(1, 8.5)), 2), 0.5), L, 0.4); w = ring(np.resize(gleich(st(E('vacuum/cleaner', 1, cut=(0.9, 3.4)), -1)), n * 2), L, 0.4)
    o = ring(gleich(E('wind/gale', 0, 20, cut=(2, 9)), 0.8), L, 0.5)
    if innen:
        k = kreis(L, [(st(E('chain/rattle', 0, cut=(0.2, 0.6)), -9), 0.7, 0), (st(E('belt/buckle', 0, cut=(0.2, 0.45)), -5), 2.3, -2), (st(E('metal/drop', 1, cut=(0.03, 0.4)), -6), 3.2, -3)])
        x = lagen(L, (y, 0), (ringfilter(b, lambda z: lp(z, 900)), -5), (ringfilter(o, lambda z: bp(z, 200, 3000)), -6), (k, -22), (ringfilter(w, lambda z: bp(z, 1500, 5000)), -24)); return ringfilter(sat(norm(x), 1.2), lambda z: lp(z, 4200, 2)), L
    return ringfilter(sat(norm(lagen(L, (y, 0), (a, -4), (b, -9), (ringfilter(w, lambda z: bp(z, 1800, 7000)), -19))), 1.4), lambda z: eq(z, 140, 2)), L

# ---------- Spaehdrohne ----------
def quad(d, f=178, seed=2, k=None):
    """vier kleine Motoren mit je zwei Blaettern, leicht verstimmt"""
    n = int(d * SR); r = np.random.default_rng(seed); y = np.zeros(n); k = np.ones(n) if k is None else k
    for v in (1, 1.021, 0.984, 1.043):
        j = lp(r.standard_normal(n), 6, 1); j /= np.abs(j).max() + 1e-9; p = 2 * np.pi * np.cumsum(f * v * k * (1 + 0.006 * j)) / SR + r.uniform(0, 6)
        for h in range(1, 15): y += np.sin(h * p + r.uniform(0, 6)) * (1.0 if h % 2 == 0 else 0.55) / h ** 0.95
    return y
@schleifen('drohne', 'Spähdrohne fliegt', 'Drohne')
def _():
    d = 2.6; y = quad(d); m = np.resize(gleich(st(E('drill/electric', 1, cut=(0.7, 3.5)), -7)), len(y)); w = np.resize(gleich(st(E('vacuum/cleaner', 0, cut=(1.4, 3.4)), 2)), len(y))
    return eq(norm(y) + norm(bp(m, 300, 5000)) * 0.35 + norm(bp(w, 2000, 9000)) * 0.16, 1500, 3), 2.0
@klang('drohne-start', 'Spähdrohne läuft an und hebt ab', 'Drohne')
def _():
    d = 1.3; n = int(d * SR); t = np.linspace(0, 1, n); k = 0.25 + 0.85 * (1 - np.exp(-4.5 * t)); y = fade(quad(d, 178, 5, k) * (1 - np.exp(-6 * t)), 0, 0.45); w = E('whoosh/airy', 0); return [fade(mix((eq(y, 1500, 3), 0, 0), (kante(E('switch/small', 0)), 0, -8), (w, 0.3, -9))[:int(1.35 * SR)], 0.004, 0.3)]
@klang('drohne-absturz', 'Spähdrohne abgeschossen', 'Drohne')
def _():
    d = 0.9; n = int(d * SR); t = np.linspace(0, 1, n); y = quad(d, 190, 7, 1.15 * 0.25 ** t) * np.exp(-2.2 * t); return [ende(mix((abkling(st(kante(E('explosion/near', 2)), 5), 0.12), 0, 0), (st(E('break/crate', 0), 5), 0, -5), (E('break/glass', 1, cut=(0, 0.5)), 0.03, -11), (y, 0.03, -7), (st(E('can/drop', 0), -2), 0.75, -9), (st(E('break/crate', 1, cut=(0, 0.4)), 7), 0.74, -10)))]
@klang('drohne-suchlauf', 'Spähdrohne sucht die Umgebung ab', 'Drohne')
def _():
    d = 0.55; x = ton(d, 1760, 1180, 0.11) + 0.35 * ton(d, 3520, 2360, 0.05); x = mix((x, 0, 0), (lp(x, 2500), 0.16, -9), (lp(x, 1600), 0.32, -17)); return [ende(fade(raum(x, 0.15, 3500, -15), 0.004, 0.1))]
@klang('entdeckt', 'Du wurdest von der Drohne entdeckt', 'Drohne')
def _():
    x = np.zeros(int(0.32 * SR))
    for i in range(3): p = fade(saege(0.05, 1480, 1, 0, 5), 0.002, 0.02); k = int(i * 0.09 * SR); x[k:k + len(p)] += p
    return [kasten(x)]
