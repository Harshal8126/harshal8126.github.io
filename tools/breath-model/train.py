import json, numpy as np, time, pickle, sys
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler
BINS = np.exp(np.linspace(np.log(3), np.log(42), 44)); NONE = len(BINS)
def cls(y): return NONE if y is None else int(np.argmin(np.abs(np.log(BINS) - np.log(y))))
def load(f):
    R = [json.loads(l) for l in open(f)]
    X = np.array([r['x'] for r in R], np.float32); y = [r.get('y') for r in R]; return R, X, y
def full(m, P):
    F = np.zeros((len(P), NONE + 1)); F[:, m.classes_] = P; return F
def rate_of(P):
    """rate from class probabilities: weighted log-rate around the most likely bin; confidence = probability mass there"""
    k = P[:, :NONE].argmax(1); out = np.full(len(P), np.nan); conf = np.zeros(len(P))
    for i in range(len(P)):
        a, b = max(0, k[i] - 2), min(NONE, k[i] + 3); w = P[i, a:b]; out[i] = np.exp(np.sum(w * np.log(BINS[a:b])) / max(w.sum(), 1e-9)); conf[i] = w.sum()
    return out, conf
def score(name, pred, y, shown):
    y = np.array([np.nan if v is None else v for v in y]); has = ~np.isnan(y); sh = shown & has
    r = pred[sh] / y[sh]; oct_ = np.mean((r > 1.75) & (r < 2.3) | (r > 0.43) & (r < 0.57)) if sh.any() else 0
    fa = np.mean(shown[~has]) if (~has).any() else 0
    print(f"{name:34s} shown {np.mean(shown[has]):5.1%}  within10% {np.mean(np.abs(r - 1) <= .1):5.1%}  within20% {np.mean(np.abs(r - 1) <= .2):5.1%}  double/half {oct_:5.1%}  shown-when-none {fa:5.1%}")
    return np.mean(shown[has])
if __name__ == '__main__':
    R, X, y = load('syn.jsonl'); seed = np.array([int(r['f'][1:5]) for r in R]); tr, va = seed < 900, seed >= 900
    Y = np.array([cls(v) for v in y]); sc = StandardScaler().fit(X[tr])
    t0 = time.time(); m = MLPClassifier(hidden_layer_sizes=(128, 64), alpha=1e-4, batch_size=256, learning_rate_init=1e-3, max_iter=150, early_stopping=True, validation_fraction=0.1, n_iter_no_change=5, random_state=0, verbose=False)
    m.fit(sc.transform(X[tr]), Y[tr]); print('trained in %.0f s, %d iters' % (time.time() - t0, m.n_iter_))
    pickle.dump((sc, m), open('model.pkl', 'wb'))
    P = full(m, m.predict_proba(sc.transform(X[va]))); pr, cf = rate_of(P); pnone = P[:, NONE]
    yv = [y[i] for i in np.where(va)[0]]; rn = np.array([np.nan if R[i]['rn'] is None else R[i]['rn'] for i in np.where(va)[0]])
    print('--- held-out synthetic sessions (%d windows)' % va.sum())
    cov = score('current script (BREATH NOW)', rn, yv, ~np.isnan(rn))
    for th in [0.3, 0.45, 0.6]: score(f'model, shown if confidence ≥ {th}', pr, yv, (cf >= th) & (pnone < 0.5))
    # same coverage as the script
    order = np.sort(cf[pnone < 0.5])[::-1]; has = np.array([v is not None for v in yv])
    for th in np.linspace(0.95, 0.05, 91):
        if np.mean(((cf >= th) & (pnone < 0.5))[has]) >= cov: break
    score(f'model at the script\'s coverage (≥{th:.2f})', pr, yv, (cf >= th) & (pnone < 0.5))
