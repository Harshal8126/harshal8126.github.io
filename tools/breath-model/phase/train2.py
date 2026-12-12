import numpy as np, realsyn, proto, time, pickle, sys
from sklearn.neural_network import MLPClassifier
FS = 10; WIN = int(10 * FS); LAG = int(1.0 * FS)
def feats(x, i):
    w = x[i - WIN:i]; w = w - np.median(w); sd = np.std(np.diff(w)) * 5 + np.std(w) + 1e-4
    sm = np.convolve(w, np.ones(5) / 5, 'same')
    return np.concatenate([w[::1] / sd, np.diff(sm)[-40:] / sd * 5])
def windows(x, y, stride):
    I = range(WIN, len(x), stride); return np.array([feats(x, i) for i in I], np.float32), np.array([y[i - LAG] for i in I])
def starts(seq, run=5):
    return np.array([i for i in range(1, len(seq)) if seq[i] == 0 and seq[i - 1] != 0 and np.all(seq[i:i + run] == 0)])
def pauses(seq):
    r = []; i = 0
    while i < len(seq):
        if seq[i] == 2:
            j = i
            while j < len(seq) and seq[j] == 2: j += 1
            r.append(((i + j) / 2, (j - i) / FS)); i = j
        else: i += 1
    return r
def score(y, p):
    ts, ps = starts(y), starts(p); hit = [np.min(np.abs(ps - a)) for a in ts] if len(ps) else []
    errs = [h / FS for h in hit if h <= 10]
    tp, pp = pauses(y), pauses(p); pe, pt, pm = [], [], []
    for c, L in tp:
        if not pp: break
        j = np.argmin([abs(c2 - c) for c2, _ in pp])
        if abs(pp[j][0] - c) < 1.5 * FS: pe.append(abs(pp[j][1] - L)); pt.append(L); pm.append(pp[j][1])
        else: pt.append(L); pm.append(0.0)
    avg = [abs(np.mean(pm[k:k + 4]) - np.mean(pt[k:k + 4])) for k in range(0, len(pt) - 3, 4)]
    return len(errs) / max(1, len(ts)), max(0, len(ps) - len(errs)) / max(1, len(ts)), errs, pe, avg
if __name__ == '__main__':
    test_tag = sys.argv[1] if len(sys.argv) > 1 else 'leg0644'
    rng = np.random.default_rng(1); N = {k: realsyn.load(k) for k in ['leg0644', 's0608', 's1657']}
    train_noise = [r for k, R in N.items() if k != test_tag for r in R]; test_noise = N[test_tag]
    X, Y = [], []; t0 = time.time()
    for rep in range(60):
        for r in train_noise:
            x, y, _ = realsyn.sample(r, rng, my=rep % 3 != 0, prog=False); a, b = windows(x, y, 4); X.append(a); Y.append(b)
    for sd in range(0, 150):   # the earlier made-up sessions too (movement, busy hands, other people)
        s = proto.gen.session(sd)
        if s['meta']['away']: continue
        t = np.array(s['t']); g = np.arange(0, t[-1], 0.1); x = np.interp(g, t, np.array(s['raw'])); lab = proto.LAB['lab']
        y = lab[np.minimum((g * 50).astype(int), len(lab) - 1)]; a, b = windows(x, y, 6); X.append(a); Y.append(b)
    X = np.vstack(X); Y = np.concatenate(Y); print('train windows', len(Y), '%.0f s' % (time.time() - t0))
    m = MLPClassifier((128, 64), max_iter=60, early_stopping=True, random_state=0).fit(X, Y); print('trained %.0f s' % (time.time() - t0))
    pickle.dump(m, open(f'm_{test_tag}.pkl', 'wb'))
    res = {}
    for rep in range(25):
        for r in test_noise:
            x, y, info = realsyn.sample(r, rng, my=True, prog=False); dep = info['depth']; a, b = windows(x, y, 1); p = m.predict(a)
            p = np.array([np.bincount(p[max(0, i - 2):i + 3], minlength=3).argmax() for i in range(len(p))])
            k = 'shallow 0.12-0.3' if dep < 0.3 else 'medium 0.3-0.6' if dep < 0.6 else 'deeper 0.6-1'
            res.setdefault(k, []).append(score(b, p))
    print(f'--- your {test_tag} recording noise (held out) + made-up breaths with known edges')
    for k in sorted(res):
        v = res[k]; f = np.mean([a[0] for a in v]); e = np.mean([a[1] for a in v]); te = np.median(sum([a[2] for a in v], []) or [np.nan])
        pe = np.median(sum([a[3] for a in v], []) or [np.nan]); av = np.median(sum([a[4] for a in v], []) or [np.nan])
        print(f'{k}: runs {len(v)}, starts found {100*f:.0f}%, extra {100*e:.0f}%, start timing off {te:.2f} s, pause off {pe:.2f} s each, {av:.2f} s averaged over 4 breaths')
