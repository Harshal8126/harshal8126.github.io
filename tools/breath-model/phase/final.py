# final breath-phase model: trained on made-up breaths over the noise of all 3 recordings + the earlier made-up sessions; exported for the app
import numpy as np, realsyn, proto, time, pickle, json, base64, train4
from sklearn.neural_network import MLPClassifier
rng = np.random.default_rng(11); N = {k: realsyn.load(k) for k in ['leg0644', 's0608', 's1657']}
noise = [r for R in N.values() for r in R]; X, Y = [], []; t0 = time.time()
for rep in range(70):
    for r in noise:
        x, y, _ = realsyn.sample(r, rng, my=rep % 3 != 0); y0 = y[:, 0].astype(int)
        a, b = train4.windows(x, y0, train4.period(y0) * np.exp(rng.normal(0, 0.1)), 4); X.append(a); Y.append(b)
for sd in range(0, 200):
    s = proto.gen.session(sd)
    if s['meta']['away']: continue
    t = np.array(s['t']); g = np.arange(0, t[-1], 0.1); x = np.interp(g, t, np.array(s['raw'])); lab = proto.LAB['lab']
    y0 = lab[np.minimum((g * 50).astype(int), len(lab) - 1)].astype(int); a, b = train4.windows(x, y0, train4.period(y0) * np.exp(rng.normal(0, 0.1)), 6); X.append(a); Y.append(b)
X = np.vstack(X); Y = np.concatenate(Y); print('windows', len(Y))
m = MLPClassifier(hidden_layer_sizes=(128, 64), max_iter=200, early_stopping=True, n_iter_no_change=8, random_state=0).fit(X, Y)
print('trained %.0f s, %d passes' % (time.time() - t0, m.n_iter_)); pickle.dump(m, open('m_final.pkl', 'wb'))
layers = []
for W, b in zip(m.coefs_, m.intercepts_):
    s = np.abs(W).max(0) / 127 + 1e-12; q = np.round(W / s).clip(-127, 127).astype(np.int8)
    layers.append(dict(n_in=W.shape[0], n_out=W.shape[1], w=base64.b64encode(q.T.copy().tobytes()).decode(), s=[float('%.6g' % v) for v in s], b=[float('%.6g' % v) for v in b]))
nin = X.shape[1]
out = dict(version='breath-phase-1', made='2026-12-12', note='MLP 172-128-64-3: breathing in / out / pause for the moment 0.9 s before the newest sample, from 10 s of the followed echo (10 a second) and the breath period the rate model reads; trained on made-up breaths over the real noise of 3 recordings (Dec 11-12) plus 200 made-up sessions',
           mean=[0.0] * nin, scale=[1.0] * nin, layers=layers, classes=[int(c) for c in m.classes_], none=2, fs=10, win=100, lag=10)
json.dump(out, open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '../../../breath-phase.json'), 'w'), separators=(',', ':'))
print('bytes', len(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '../../../breath-phase.json')).read()))
