# Bausteine fuer bauen.py: earshot-Aufnahmen holen (mit Ablage), schneiden, stimmen, filtern, mischen, Schleifen bauen
import os, hashlib, json
import numpy as np
from scipy import signal
SR = 48000
ROH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'roh')
if not os.path.isdir(ROH):
    os.makedirs(ROH)
db = lambda d: 10 ** (d / 20)
rng = np.random.default_rng(27)

def E(sid, seed=0, dur=None, cut=None, **req):
    """eine Aufnahme aus earshot, mono, Spitze 1. cut: (von, bis) Sekunden"""
    if dur is not None:
        req['dur'] = dur
    key = sid.replace('/', '_') + f'-{seed}' + ('-' + hashlib.md5(json.dumps(req, sort_keys=True).encode()).hexdigest()[:6] if req else '')
    f = os.path.join(ROH, key + '.npy')
    if os.path.exists(f):
        x = np.load(f)
    else:
        from earshot.make import take
        y, meta = take(sid, seed, req)
        y = np.asarray(y, dtype=np.float32)
        x = y.mean(axis=1) if y.ndim == 2 and y.shape[1] <= 2 else (y.mean(axis=0) if y.ndim == 2 else y)
        np.save(f, x.astype(np.float32))
        if not meta['checks']['ok']:
            print('  Hinweis', sid, seed, meta['checks'])
    x = x.astype(np.float64)
    if cut:
        x = x[int(cut[0] * SR): None if cut[1] is None else int(cut[1] * SR)]
        x = fade(x, 0.002, 0.01)
    return norm(x)

def norm(x, peak=1.0):
    m = np.abs(x).max() if len(x) else 0
    return x * (peak / m) if m > 0 else x

def st(x, semis):
    """wie auf Band: tiefer = langsamer und groesser"""
    r = 2 ** (semis / 12)
    if abs(r - 1) < 1e-4: return x
    if r > 1: x = lp(x, min(0.45 * SR, 0.45 * SR / r), 8)
    n = int(len(x) / r)
    pos = np.arange(n) * r
    i = np.clip(pos.astype(int), 1, len(x) - 3); f = pos - i
    a, b, c, d = x[i - 1], x[i], x[i + 1], x[i + 2]
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))

def glide(x, s0, s1, kurve=1.0):
    """Tonhoehe von s0 nach s1 Halbtoenen im Verlauf"""
    n = len(x); out = []; pos = 0.0
    k = np.linspace(0, 1, n * 3) ** kurve
    r = 2 ** ((s0 + (s1 - s0) * k) / 12)
    p = np.concatenate([[0], np.cumsum(r)]); p = p[p < n - 2]
    return np.interp(p, np.arange(n), x)

def lp(x, f, o=4): return signal.sosfilt(signal.butter(o, min(f, SR * 0.49), 'low', fs=SR, output='sos'), x)
def hp(x, f, o=4): return signal.sosfilt(signal.butter(o, f, 'high', fs=SR, output='sos'), x)
def bp(x, a, b, o=2): return signal.sosfilt(signal.butter(o, [a, b], 'band', fs=SR, output='sos'), x)
def eq(x, f, g, q=0.9):
    """Glocke: g dB bei f"""
    A = 10 ** (g / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / (2 * q); c = np.cos(w)
    b = np.array([1 + al * A, -2 * c, 1 - al * A]); a = np.array([1 + al / A, -2 * c, 1 - al / A])
    return signal.lfilter(b / a[0], a / a[0], x)
def lpsweep(x, f0, f1, tau=None):
    """Tiefpass, der im Verlauf von f0 nach f1 geht (blockweise, 1. Ordnung doppelt)"""
    n = len(x); t = np.linspace(0, 1, n)
    f = f0 * (f1 / f0) ** (t if tau is None else 1 - np.exp(-t / tau))
    a = 1 - np.exp(-2 * np.pi * f / SR); y = np.empty(n); u = v = 0.0
    for i in range(n):
        u += a[i] * (x[i] - u); v += a[i] * (u - v); y[i] = v
    return y

def fade(x, i=0.0, o=0.0):
    x = x.copy(); a, b = min(int(i * SR), len(x)), min(int(o * SR), len(x))
    if a: x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    if b: x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x
def abkling(x, tau, ab=0.0):
    """ab Sekunde ab mit Zeitkonstante tau ausklingen"""
    t = np.arange(len(x)) / SR
    return x * np.where(t < ab, 1, np.exp(-np.maximum(t - ab, 0) / tau))
def stille(d): return np.zeros(int(d * SR))
def rausch(d, farbe='weiss', seed=1):
    r = np.random.default_rng(seed); n = int(d * SR); w = r.standard_normal(n)
    if farbe == 'weiss': return norm(w)
    F = np.fft.rfft(w); f = np.maximum(np.fft.rfftfreq(n, 1 / SR), 20)
    F *= f ** (-0.5 if farbe == 'rosa' else -1.0)
    return norm(np.fft.irfft(F, n))
def ton(d, f0, f1=None, tau=None, art='sinus', phase=0.0):
    n = int(d * SR); t = np.linspace(0, 1, n); f = f0 * ((f1 or f0) / f0) ** t
    p = 2 * np.pi * np.cumsum(f) / SR + phase; x = np.sin(p)
    return x * (np.exp(-t * d / tau) if tau else 1)
def sat(x, k=1.5): return np.tanh(x * k) / np.tanh(k)

def mix(*lagen, dauer=None):
    """(Klang, Zeit, dB) ...; jede Lage hat Spitze 1 vor ihrem Pegel"""
    n = max(int(a * SR) + len(x) for x, a, _ in lagen); y = np.zeros(n)
    for x, a, g in lagen:
        i = int(a * SR); y[i:i + len(x)] += norm(x) * db(g)
    return y[:int(dauer * SR)] if dauer else y

def kante(x, schwelle=0.02, vor=0.001):
    """Stille am Anfang weg"""
    i = np.argmax(np.abs(x) > np.abs(x).max() * schwelle)
    return x[max(0, i - int(vor * SR)):]
def ende(x, schwelle=0.004, nach=0.03):
    """unhoerbares Ende weg"""
    h = np.sqrt(signal.fftconvolve(x ** 2, np.ones(480) / 480, 'same').clip(0)); m = h.max()
    i = len(x) - np.argmax(h[::-1] > m * schwelle)
    x = x[:min(len(x), i + int(nach * SR))]
    return fade(x, 0, min(0.04, len(x) / SR * 0.2))

def raum(x, tau=0.25, dämpf=3000, anteil=-14, vor=0.012, seed=5, laenge=None):
    """kleiner Nachhall (Rauschen, das ausklingt)"""
    n = int((laenge or tau * 5) * SR); r = np.random.default_rng(seed).standard_normal(n) * np.exp(-np.arange(n) / SR / tau)
    r = lp(r, dämpf, 2); r /= np.sqrt((r ** 2).sum())
    w = signal.fftconvolve(x, r); y = np.zeros(int(vor * SR) + len(w)); y[:len(x)] = x
    y[int(vor * SR):] += w * db(anteil) * 3
    return y

def schleife(x, L, xf=0.25, rand=0.15, ab=0.0):
    """nahtlos: ein Stueck der Laenge L + xf, dessen Ende in den Anfang ueberblendet. Die Datei enthaelt die Schleife
    etwas laenger (rand vorn und hinten), im Spiel laeuft sie von rand bis rand + L (dann ist der Vorlauf der MP3 egal)."""
    i = int(ab * SR); n = int(L * SR); k = int(xf * SR); s = x[i:i + n + k].copy()
    assert len(s) == n + k, f'zu kurz: {len(x) / SR:.2f} s fuer {L + xf + ab:.2f} s'
    y = s[:n].copy(); w = np.linspace(0, np.pi / 2, k)
    y[:k] = s[:k] * np.sin(w) + s[n:] * np.cos(w)
    m = int(rand * SR)
    return np.concatenate([y[-m:], y, y[:2 * m]])

def gleich(x, fenster=0.4, staerke=0.8):
    """Pegelschwankungen angleichen (fuer Schleifen)"""
    k = int(fenster * SR); h = np.sqrt(signal.fftconvolve(x ** 2, np.hanning(k) / np.hanning(k).sum(), 'same').clip(1e-9))
    return x * (np.median(h) / h) ** staerke

# ---------- Lautheit (BS.1770-Bewertung), fuer Vergleiche ----------
_KS = None
def kgewicht(x):
    global _KS
    if _KS is None:
        a = [1.0, -1.69065929318241, 0.73248077421585]; b = [1.53512485958697, -2.69169618940638, 1.19839281085285]
        _KS = (b, a, [1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621])
    b, a, b2, a2 = _KS
    return signal.lfilter(b2, a2, signal.lfilter(b, a, x))
def laut(x, fenster=0.1):
    """groesste K-bewertete Lautheit in einem Fenster (dB), kurz genug fuer Schlaege"""
    y = kgewicht(np.concatenate([x, np.zeros(int(fenster * SR))])) ** 2; k = int(fenster * SR)
    c = np.cumsum(np.concatenate([[0], y])); m = (c[k:] - c[:-k]) / k
    return -0.691 + 10 * np.log10(m.max() + 1e-12)
def spitze(x, ziel=-1.0): return norm(x, db(ziel))
def satz(xs, ziel=-1.0):
    """Fassungen gleich laut machen, die lauteste Spitze liegt bei ziel dB"""
    ls = [laut(x) for x in xs]; m = np.mean(ls); ys = [x * db(m - l) for x, l in zip(xs, ls)]
    p = max(np.abs(y).max() for y in ys)
    return [y * db(ziel) / p for y in ys]

def schleife_suche(x, L, xf=0.3, such=0.15, ab=0.0, rand=0.15):
    """wie schleife(), aber die Laenge rutscht um hoechstens such Sekunden dorthin, wo Ende und Anfang am besten zusammenpassen"""
    i = int(ab * SR); k = int(xf * SR); kopf = x[i:i + k]; best = (-9, None)
    a = int((L - such) * SR); b = min(int((L + such) * SR), len(x) - i - k)
    h = x[i + a:i + b + k]; c = signal.fftconvolve(h, kopf[::-1], 'valid'); e = np.cumsum(np.concatenate([[0], h ** 2])); e = np.sqrt(e[k:] - e[:-k]) + 1e-9
    j = int(np.argmax(c / e)); r = (c / e)[j] / (np.sqrt((kopf ** 2).sum()) + 1e-9)
    n = (a + j) / SR
    # je aehnlicher, desto gleichmaessiger ueberblenden (gleichfoermig statt leistungsgleich)
    s = x[i:i + int(n * SR) + k].copy(); m = int(n * SR); y = s[:m].copy(); t = np.linspace(0, 1, k)
    p = 0.5 + 0.5 * max(0, r); w1, w0 = t ** p, (1 - t) ** p
    y[:k] = s[:k] * w1 + s[m:m + k] * w0
    q = int(rand * SR)
    return np.concatenate([y[-q:], y, y[:2 * q]]), n, r

def kreis(L, ereignisse, rand=0.15):
    """Schleife aus einzelnen Ereignissen (Klang, Zeit, dB), die ueber das Ende hinaus in den Anfang klingen"""
    n = int(L * SR); y = np.zeros(n)
    for x, a, g in ereignisse:
        x = norm(x) * db(g); i = int(a * SR) % n
        while len(x):
            k = min(len(x), n - i); y[i:i + k] += x[:k]; x = x[k:]; i = 0
    return y
def runden(y, rand=0.15):
    q = int(rand * SR); return np.concatenate([y[-q:], y, y[:2 * q]])
def ringfilter(y, f):
    """Filter auf einer Schleife ohne Einschwingen an der Naht: f auf drei Runden anwenden, mittlere nehmen"""
    n = len(y); return f(np.tile(y, 3))[n:2 * n]
def lagen(L, *ls):
    """mehrere gleich lange Schleifen (ohne Rand) mischen: (y, dB)"""
    n = min(len(y) for y, _ in ls); return sum(norm(y[:n]) * db(g) for y, g in ls)
def ring(x, L, xf=0.3, such=0.0, ab=0.0):
    """Schleife genau der Laenge L ohne Rand"""
    y, n, r = schleife_suche(x, L, xf, such, ab, 0.0) if such else (schleife(x, L, xf, 0.0, ab), L, 0)
    m = int(L * SR)
    y = y[:int(n * SR)]
    return y if abs(len(y) - m) < 2 or such else y[:m]
def dehne(y, n):
    """Schleife auf n Abtastwerte bringen (winzige Tonaenderung)"""
    return np.interp(np.arange(n) * len(y) / n, np.arange(len(y) + 1), np.append(y, y[0]))

def modal(fs, amps, taus, d, seed=0, schlag=0.0):
    """angeschlagener Koerper: Teiltoene mit eigener Klangdauer"""
    t = np.arange(int(d * SR)) / SR; r = np.random.default_rng(seed); y = np.zeros(len(t))
    for f, a, ta in zip(fs, amps, taus): y += a * np.sin(2 * np.pi * f * t + r.uniform(0, 0.4)) * np.exp(-t / ta)
    y *= 1 - np.exp(-t / 0.0004)
    if schlag: y += schlag * bp(r.standard_normal(len(t)), 2500, 12000) * np.exp(-t / 0.004) * 0.6
    return y
