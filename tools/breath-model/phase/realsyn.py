# Made-up breaths with known edges laid onto Harshal's real recorded echo noise.
import numpy as np, proto, glob
FS = 10
REAL = {'leg0644': '231fae70', 's0608': '579bbf84', 's1657': '620a4783', 's1434': '462c8b61'}
def load(tag, col=1):   # col 1 = raw_mm (one echo), 11 = group_mm (the breathing group)
    f = glob.glob(f'/mnt/project-files/breath-weak-labels/real/{REAL[tag]}*.csv')[0]; sec = None; pb = []
    for l in open(f):
        l = l.rstrip('\n')
        if l.startswith('#'): sec = l[2:20]; continue
        if sec == 'breathing echo, ea' and l and l[0].isdigit(): pb.append(l.split(','))
    t = np.array([float(r[0]) for r in pb]); x = np.array([float(r[col]) if r[col] else np.nan for r in pb]); ok = ~np.isnan(x); pb = [r for r, o in zip(pb, ok) if o]; t = t[ok]; x = x[ok]
    # keep runs of the same echo only (bin unchanged), so a re-found echo doesn't add a fake step
    b = np.array([r[10] for r in pb]); g = np.arange(t[0], t[-1], 1 / FS); xi = np.interp(g, t, x); bi = b[np.minimum(np.searchsorted(t, g), len(b) - 1)]
    runs = []; s = 0
    for i in range(1, len(g) + 1):
        if i == len(g) or bi[i] != bi[s] or abs(t[min(np.searchsorted(t, g[i - 1]), len(t) - 1)] - g[i - 1]) > 1:
            if i - s > 60 * FS: runs.append(xi[s:i] - xi[s])
            s = i
    return runs
def surrogate(x, rng):
    """same fast noise and slow drift as the recording, but the breathing band (0.15-0.6 Hz, 9-36/min) replaced by noise at the level
    the recording has on both sides of it, with random phases: the person's own breathing is removed"""
    n = len(x); F = np.fft.rfft(x - np.linspace(x[0], x[-1], n)); f = np.fft.rfftfreq(n, 1 / FS)
    band = (f >= 0.15) & (f <= 0.6); ref = ((f > 0.05) & (f < 0.15)) | ((f > 0.6) & (f < 2))
    a, b = np.polyfit(np.log(f[ref]), np.log(np.abs(F[ref]) + 1e-12), 1)      # noise slope outside the band
    mag = np.exp(b + a * np.log(f[band])) * np.exp(rng.uniform(np.log(0.7), np.log(3)))
    F[band] = mag * np.exp(1j * rng.uniform(0, 2 * np.pi, band.sum())) * np.abs(rng.normal(1, 0.35, band.sum()))
    return np.fft.irfft(F, n) + np.linspace(x[0], x[-1], n)
def envelope(rng, dur, g):
    """deep, slow breaths that slowly turn shallow as the body stills (Harshal, 12 Dec): full depth until ta, then down to f of it by tb"""
    ta = rng.uniform(0.15, 0.45) * dur; tb = ta + rng.uniform(0.15, 0.35) * dur; f = rng.uniform(0.1, 0.4)
    u = np.clip((g - ta) / (tb - ta), 0, 1); return f ** u, tb
def breaths(rng, dur, my=True, prog=None):
    """known breaths: Harshal-like (rate 10-20, depth 0.12-1 mm) or wider (rate 4-32, depth 0.1-3 mm); pauses 0-4 s, holds, sighs, uneven"""
    if prog is None: prog = rng.random() < 0.5
    if prog: r = rng.uniform(8, 16) if my else np.exp(rng.uniform(np.log(4), np.log(20))); depth = np.exp(rng.uniform(np.log(0.5), np.log(2.0)))
    elif my: r = rng.uniform(10, 20); depth = np.exp(rng.uniform(np.log(0.12), np.log(1.0)))
    else: r = np.exp(rng.uniform(np.log(4), np.log(32))); depth = np.exp(rng.uniform(np.log(0.1), np.log(3)))
    r1 = r * (rng.uniform(0.7, 1.0) if prog else rng.uniform(0.6, 1.0) if rng.random() < 0.4 else 1)
    pause = rng.uniform(0, 0.45) if rng.random() < 0.7 else 0
    d, br, holds = proto.bw(rng, dur, r, r1, rng.uniform(0.03, 0.3), rng.uniform(0.3, 0.5), pause, depth, rng.uniform(0, 0.05), rng.uniform(0, 0.03), [])
    lab = proto.LAB['lab'].copy(); n = len(lab); ph = np.full(n, 0.999)
    for s0, T in br:   # where in its breath each moment is, 0 at the start of breathing in → 1 at the next start
        i0 = int(s0 * 50); i1 = min(n, int((s0 + T) * 50)); ph[i0:i1] = (np.arange(i0, i1) / 50 - s0) / T
    if rng.random() < 0.35:   # chest a little behind the belly, mixed into the same echo
        lag = int(rng.uniform(0.2, 1.0) * 50); d = d + rng.uniform(0.2, 0.8) * np.concatenate([np.zeros(lag), d[:-lag]])
    g = np.arange(0, dur, 1 / FS); i = np.minimum((g * 50).astype(int), len(d) - 1); di = d[i]; info = dict(depth=depth, shallow_from=None, end_depth=depth)
    if prog: e, tb = envelope(rng, dur, g); di = di * e; info.update(shallow_from=tb, end_depth=depth * e[-1])
    return di * (1 if rng.random() < 0.5 else -1), np.stack([lab[i], ph[i]], 1), info
def surrogate_chunks(x, rng, L=600):
    # 60 s at a time, so a movement in one minute stays in that minute
    out = x.copy()
    for i in range(0, len(x) - L // 2, L):
        j = min(len(x), i + L) if len(x) - (i + L) >= L // 2 else len(x); out[i:j] = surrogate(x[i:j], rng)
        if j == len(x): break
    return out
def sample(noise, rng, my=True, prog=None):
    x = surrogate_chunks(noise, rng); dur = len(x) / FS; d, y, info = breaths(rng, dur, my, prog)
    return x + d, y, info
