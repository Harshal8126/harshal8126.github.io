# in/out/pause model that is also told the breath period the rate model reads (±10%), plus a period-based gap rule
import numpy as np, realsyn, proto, time, pickle, train2
from sklearn.neural_network import MLPClassifier
FS, WIN, LAG = 10, 100, 10
def windows(x, y, per, stride):
    I = range(WIN, len(x), stride); lp = np.log(per / 40.0)
    F = []
    for i in I:
        w = x[i - WIN:i]; w = w - np.median(w); sd = np.std(np.diff(w)) * 5 + np.std(w) + 1e-4
        sm = np.convolve(w, np.ones(5) / 5, 'same'); L = int(round(per))
        back = sm[-L - 30:-L] if L + 30 < WIN else np.zeros(30)     # the same stretch one breath earlier
        F.append(np.concatenate([w / sd, np.diff(sm)[-40:] / sd * 5, (back - np.median(sm)) / sd, [lp, lp * lp]]))
    return np.array(F, np.float32), np.array([y[i - LAG] for i in I])
def period(y0): ts = train2.starts(y0); return float(np.median(np.diff(ts))) if len(ts) > 2 else 40.0
if __name__ == '__main__':
    rng = np.random.default_rng(1); N = {k: realsyn.load(k) for k in ['leg0644', 's0608', 's1657']}
    train_noise = [r for k, R in N.items() if k != 'leg0644' for r in R]; X, Y = [], []; t0 = time.time()
    for rep in range(90):
        for r in train_noise:
            x, y, _ = realsyn.sample(r, rng, my=rep % 3 != 0, prog=False); y0 = y[:, 0].astype(int)
            a, b = windows(x, y0, period(y0) * np.exp(rng.normal(0, 0.1)), 4); X.append(a); Y.append(b)
    for sd in range(0, 150):
        s = proto.gen.session(sd)
        if s['meta']['away']: continue
        t = np.array(s['t']); g = np.arange(0, t[-1], 0.1); x = np.interp(g, t, np.array(s['raw'])); lab = proto.LAB['lab']
        y0 = lab[np.minimum((g * 50).astype(int), len(lab) - 1)].astype(int); a, b = windows(x, y0, period(y0) * np.exp(rng.normal(0, 0.1)), 6); X.append(a); Y.append(b)
    X = np.vstack(X); Y = np.concatenate(Y); print('windows', len(Y))
    m = MLPClassifier(hidden_layer_sizes=(128, 64), max_iter=200, early_stopping=True, n_iter_no_change=8, random_state=0).fit(X, Y)
    print('trained %.0f s, %d passes' % (time.time() - t0, m.n_iter_)); pickle.dump(m, open('m4.pkl', 'wb'))
    runs = [r for r in N['leg0644'] if len(r) > 3000]; rng = np.random.default_rng(5); res = {}
    for rep in range(36):
        x, y, info = realsyn.sample(runs[0], rng, my=True, prog=False); dep = info['depth']; y0 = y[:, 0].astype(int); ts = train2.starts(y0); per = period(y0) * np.exp(rng.normal(0, 0.1))
        a, b = windows(x, y0, per, 1); P = m.predict_proba(a); pin = np.convolve(P[:, 0], np.ones(5) / 5, 'same')
        p = P.argmax(1); p = np.array([np.bincount(p[max(0, i - 2):i + 3], minlength=3).argmax() for i in range(len(p))])
        cand = train2.starts(p, run=3); keep = []
        for c in cand:
            if keep and c - keep[-1] < 0.6 * per:
                if pin[c:c + 10].mean() > pin[keep[-1]:keep[-1] + 10].mean(): keep[-1] = c
                continue
            keep.append(c)
        keep = np.array(keep); hit = [np.min(np.abs(keep - t)) for t in train2.starts(b)] if len(keep) else []; tsb = train2.starts(b); errs = [h / 10 for h in hit if h <= 10]
        f = train2.score(b, p); k = 'shallow 0.12-0.3' if dep < 0.3 else 'medium 0.3-0.6' if dep < 0.6 else 'deeper 0.6-1'
        res.setdefault(k, []).append((len(errs) / max(1, len(tsb)), max(0, len(keep) - len(errs)) / max(1, len(tsb)), np.median(errs) if errs else np.nan, np.median(f[3]) if f[3] else np.nan, np.median(f[4]) if f[4] else np.nan, np.mean(p == b)))
    for k in sorted(res):
        v = np.array(res[k]); print(f'{k}: runs {len(v)}, starts found {100*v[:,0].mean():.0f}%, extra {100*v[:,1].mean():.0f}%, timing off {np.nanmedian(v[:,2]):.2f} s, pause off {np.nanmedian(v[:,3]):.2f} s each / {np.nanmedian(v[:,4]):.2f} s over 4 breaths, frames right {100*v[:,5].mean():.0f}%')
