# macht aus tabelle.txt, gemessen.json und schleifen.json die Datei src/engine/klaenge.js
import json, os, re, sys
os.chdir(os.path.dirname(os.path.abspath(__file__))); WT = '../..'; T = WT + '/public/assets/sounds'
L = json.load(open('schleifen.json')); G = json.load(open('gemessen.json')) if os.path.exists('gemessen.json') else {}
Z = [z.rstrip('\n').split('|') for z in open('tabelle.txt', encoding='utf8') if z.strip() and z[0] != '#']
def zahl(name):
    if os.path.exists(f'{T}/{name}.mp3'): return 1
    n = 0
    while os.path.exists(f'{T}/{name}-{n + 1}.mp3'): n += 1
    assert n, name; return n
rund = lambda v: float(f'{v:.3g}')
# Verstaerkung: so laut wie frueher (erzeugter Klang) plus delta
def ziel(name, delta):
    if delta.startswith('='):
        a, d = delta[1:].split(':'); z = {r[0]: r for r in Z}[a]; return ziel(a, z[2]) + float(d)
    return G[name]['alt'] + float(delta)
satz = {}; zeilen = []
for r in Z:
    name, auf, delta, hall = r[:4]; ref = r[4] if len(r) > 4 else ''; ex = r[5].split() if len(r) > 5 else []; satz[auf] = zahl(auf)
    g = 1 if name not in G or 'neu' not in G[name] else rund(10 ** ((ziel(name, delta) - G[name]['neu']) / 20))
    f = [f"set: '{auf}'", f'gain: {g:g}'] + ([f'hall: {hall}'] if hall != '0' else []) + ([f'ref: {ref}'] if ref else []) + (['air: true'] if 'luft' in ex else []) + (['lokal: true'] if 'lokal' in ex else []) + (['fest: true'] if 'fest' in ex else [])
    zeilen.append(f'  {name}: {{ {", ".join(f)} }},')
extra = ['schritt-metall', 'schuss-rakete', 'heli-mg', 'suchkopf-suche']
for e in extra: satz[e] = zahl(e)
schl = [n for n in L if not n.startswith('umgebung')]
kopf = open('kopf.js', encoding='utf8').read()
def feld(d, k=6):
    e = [f"{a if re.fullmatch('[A-Za-z]+', a) else chr(39) + a + chr(39)}: {b}" for a, b in d.items()]; return '\n'.join('  ' + ', '.join(e[i:i + k]) + ',' for i in range(0, len(e), k))
js = kopf.replace('//SATZ//', feld(satz)).replace('//KLANG//', '\n'.join(zeilen)).replace('//LAENGE//', feld({n: L[n] for n in L}))
open(WT + '/src/engine/klaenge.js', 'w', encoding='utf8', newline='').write(js.replace('\r', '').replace('\n', '\r\n'))
print(len(zeilen), 'Klaenge,', sum(satz.values()) + len(L), 'Dateien')
