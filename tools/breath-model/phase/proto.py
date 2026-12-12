# Quick check: can a small model mark breathing in / out / pause from the per-beep echo signal?
import sys, numpy as np, time
sys.path.insert(0, __import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '..')); import gen
LAB = {}
def bw(rng, dur, r0, r1, cv, fin, pause, depth, sigh_p, hold_p, talk_spans):
    fs = 50; n = int(dur * fs); d = np.zeros(n); lab = np.full(n, 2, np.int8); breaths = []; t = rng.uniform(0, 3); holds = []
    while t < dur:
        frac = t / dur; r = r0 + (r1 - r0) * frac; T = 60 / r * np.exp(rng.normal(0, cv))
        talking = any(a <= t < b for a, b in talk_spans)
        if talking: T = 60 / r * np.exp(rng.normal(0, 0.45))
        D = depth * np.exp(rng.normal(0, 0.2)) * (0.6 if talking else 1)
        if rng.random() < sigh_p: D *= rng.uniform(1.8, 2.6); T *= 1.4
        fi = np.clip(rng.normal(fin, 0.05), 0.2, 0.6) if not talking else rng.uniform(0.1, 0.3)
        ti = T * fi; te = T * (1 - fi) * (1 - pause)
        i0 = int(t * fs); k = np.arange(int(T * fs) + 1); tk = k / fs
        w = np.where(tk < ti, 0.5 - 0.5 * np.cos(np.pi * tk / max(ti, 1e-3)), np.where(tk < ti + te, np.exp(-(tk - ti) / max(te, 1e-3) * 3.5), np.exp(-3.5)))
        w = np.clip(w - np.exp(-3.5) * (tk >= ti), 0, 1)
        seg = slice(i0, min(n, i0 + len(k))); m = seg.stop - seg.start; d[seg] = D * w[:m]
        lab[seg] = np.where(tk < ti, 0, np.where(tk < ti + te * 0.8, 1, 2))[:m]   # 0 in, 1 out, 2 pause (tail of the out-breath counts as pause)
        breaths.append((t, T)); t += T
        if rng.random() < hold_p: h = rng.uniform(5, 15); holds.append((t, t + h)); t += h
    LAB['lab'] = lab; LAB['depth'] = depth; return d, breaths, holds
gen.breath_wave = bw; gen.DT = 0.04
FS = 10; WIN = 8.0; LAGS = 1.0   # 10 values a second, an 8 s look back, judge the moment 1 s ago
def windows(s):
    t = np.array(s['t']); raw = np.array(s['raw']); lab = LAB['lab']
    g = np.arange(0, t[-1], 1 / FS); x = np.interp(g, t, raw); y = lab[np.minimum((g * 50).astype(int), len(lab) - 1)]
    n = int(WIN * FS); L = int(LAGS * FS); X, Y = [], []
    for i in range(n, len(g), 3):
        w = x[i - n:i]; w = w - np.median(w); sd = np.std(np.diff(w)) * 5 + np.std(w) + 1e-4
        X.append(np.concatenate([w / sd, np.diff(w)[-30:] / sd])); Y.append(y[i - L])
    return X, Y
def build(a, b):
    X, Y, D = [], [], []
    for sd in range(a, b):
        s = gen.session(sd); x, y = windows(s); X += x; Y += y; D += [LAB['depth']] * len(y)
    return np.array(X, np.float32), np.array(Y), np.array(D)
if __name__ == '__main__':
    from sklearn.neural_network import MLPClassifier
    t0 = time.time(); Xtr, Ytr, _ = build(0, 120); Xva, Yva, Dva = build(900, 930); print('data', len(Ytr), len(Yva), '%.0fs' % (time.time() - t0))
    m = MLPClassifier((64, 32), max_iter=60, early_stopping=True, random_state=0).fit(Xtr, Ytr); P = m.predict(Xva)
    print('overall: right %.0f%% (in/out/pause by chance %.0f%%)' % (100 * np.mean(P == Yva), 100 * max(np.mean(Yva == c) for c in range(3))))
    for lo, hi in [(0.1, 0.3), (0.3, 0.8), (0.8, 3.5)]:
        k = (Dva >= lo) & (Dva < hi); print(f'depth {lo}-{hi} mm: right {100*np.mean(P[k]==Yva[k]):.0f}%  (n={k.sum()})')
