# Blatt mit Wellenform und Spektrogramm (log. 30 Hz bis 16 kHz) je Klang: python blatt.py ziel.png datei|earshot-id#seed ...
import sys, os, subprocess
from dsp import *
def lade(n):
    if '#' in n: a, b = n.split('#'); return E(a, int(b)), n
    if n.endswith('.npy'): return np.load(n), os.path.basename(n)
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', n, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(r, np.float32).astype(float), os.path.basename(n)
B, H, U = 300, 150, 16
def bild(x, name):
    im = np.full((H + U + 42, B, 3), 20, np.uint8)
    N = 2048; hop = max(16, len(x) // B); xx = np.concatenate([np.zeros(N // 2), x, np.zeros(N)])
    fr = np.stack([xx[i * hop:i * hop + N] * np.hanning(N) for i in range(min(B, max(1, len(x) // hop)))])
    P = 20 * np.log10(np.abs(np.fft.rfft(fr, axis=1)) / (N / 4) + 1e-6); f = np.fft.rfftfreq(N, 1 / SR)
    ff = np.geomspace(30, 16000, H)[::-1]; idx = np.searchsorted(f, ff).clip(1, len(f) - 1); g = P[:, idx].T
    v = ((g + 85) / 75).clip(0, 1); c = np.stack([v ** 0.8 * 255, (v ** 1.8) * 230, (np.sin(v * np.pi) * 0.6 * (1 - v)) * 255 + v ** 5 * 200], -1).clip(0, 255).astype(np.uint8)
    im[U:U + H, :c.shape[1]] = c
    for hz in (100, 1000, 10000): im[U + int(np.argmin(abs(ff - hz))), ::6] = (120, 220, 120)
    m = H + U + 21
    for i in range(B):
        a = np.abs(x[int(i * len(x) / B):int((i + 1) * len(x) / B) + 1]).max(); k = int(min(1, a) * 20); im[m - k:m + k + 1, i] = (120, 200, 255)
    rms = 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
    return im, f'{name.replace(".mp3", "")[:26]} {len(x) / SR:.2f}s {rms:.0f}dB'
if __name__ == '__main__':
    bs = [bild(*lade(n)) for n in sys.argv[2:]]; k = min(6, len(bs)); z = -(-len(bs) // k); h, w = bs[0][0].shape[:2]
    o = np.zeros((z * (h + 4), k * (w + 4), 3), np.uint8); t = []
    for i, (b, n) in enumerate(bs):
        x, y = i % k * (w + 4), i // k * (h + 4); o[y:y + h, x:x + w] = b
        t.append(f"drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='{n}':x={x + 3}:y={y + 1}:fontsize=13:fontcolor=white")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{o.shape[1]}x{o.shape[0]}', '-i', '-', '-vf', ','.join(t), '-frames:v', '1', sys.argv[1]], input=o.tobytes())
