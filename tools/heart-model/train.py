# Heartbeat model: MLP features -> 96 -> 48 -> 45 heart-rate bins (40-180/min) + 'no heartbeat to read'. numpy only.
# python3 train.py <train jsonl...> --test te.jsonl --out heart-model.json
import json, sys, base64, numpy as np
BINS = np.exp(np.linspace(np.log(40), np.log(180), 45)); NONE = len(BINS)
def load(fs):
    X, y, R = [], [], []
    for f in fs:
        for l in open(f):
            r = json.loads(l); X.append(r['x']); y.append(r['y']); R.append(r)
    return np.array(X, np.float32), y, R
def target(y):   # soft label over neighbouring bins (sigma 1 bin), or 'none'
    T = np.zeros((len(y), NONE + 1), np.float32); lb = np.log(BINS); w = lb[1] - lb[0]
    for i, v in enumerate(y):
        if v is None: T[i, NONE] = 1
        else: d = (lb - np.log(min(max(v, 40), 180))) / w; p = np.exp(-0.5 * d * d); T[i, :NONE] = p / p.sum()
    return T
def fwd(P, X):
    H = [X]
    for i, (W, b) in enumerate(P):
        z = H[-1] @ W + b; H.append(np.maximum(z, 0) if i < len(P) - 1 else z)
    return H
def softmax(z): z = z - z.max(1, keepdims=True); e = np.exp(z); return e / e.sum(1, keepdims=True)
def train(X, T, sizes, epochs=40, lr=1e-3, wd=1e-4, seed=0, Xv=None, Tv=None):
    rs = np.random.RandomState(seed); P = []
    for a, b in zip(sizes[:-1], sizes[1:]): P.append([rs.randn(a, b).astype(np.float32) * np.sqrt(2 / a), np.zeros(b, np.float32)])
    M = [[np.zeros_like(W), np.zeros_like(b)] for W, b in P]; V = [[np.zeros_like(W), np.zeros_like(b)] for W, b in P]; t = 0
    for ep in range(epochs):
        idx = rs.permutation(len(X))
        for s in range(0, len(X), 256):
            j = idx[s:s + 256]; H = fwd(P, X[j]); G = (softmax(H[-1]) - T[j]) / len(j); t += 1
            for i in range(len(P) - 1, -1, -1):
                gW = H[i].T @ G + wd * P[i][0]; gb = G.sum(0)
                if i: G = (G @ P[i][0].T) * (H[i] > 0)
                for k, g in enumerate((gW, gb)):
                    M[i][k] = 0.9 * M[i][k] + 0.1 * g; V[i][k] = 0.999 * V[i][k] + 0.001 * g * g
                    P[i][k] -= lr * (M[i][k] / (1 - 0.9 ** t)) / (np.sqrt(V[i][k] / (1 - 0.999 ** t)) + 1e-8)
        if Xv is not None:
            Pv = softmax(fwd(P, Xv)[-1]); print(f'  epoch {ep + 1}: held-out loss {-np.mean(np.sum(Tv * np.log(Pv + 1e-9), 1)):.3f}', flush=True)
    return P
def quant(P):
    Q = []
    for W, b in P: s = np.abs(W).max(0) / 127 + 1e-12; Q.append((np.round(W / s).clip(-127, 127).astype(np.int8), s, b))
    return Q
def predict(Q, mean, scale, X):   # exactly as mlProbs/mlPredict in the app
    h = (X - mean) / scale
    for i, (q, s, b) in enumerate(Q):
        h = (h @ q.astype(np.float64)) * s + b
        if i < len(Q) - 1: h = np.maximum(h, 0)
    P = softmax(h); k = P[:, :NONE].argmax(1); rate = np.zeros(len(P)); conf = np.zeros(len(P))
    for i in range(len(P)):
        a, b = max(0, k[i] - 2), min(NONE, k[i] + 3); w = P[i, a:b]; rate[i] = np.exp(np.sum(w * np.log(BINS[a:b])) / max(w.sum(), 1e-12)); conf[i] = w.sum()
    return rate, conf, P[:, NONE]
def report(name, pred, shown, y):
    y = np.array([np.nan if v is None else v for v in y]); has = ~np.isnan(y); sh = shown & has; r = pred[sh] / y[sh]
    dbl = np.mean((r > 1.6) & (r < 2.4) | (r > 0.4) & (r < 0.62)) if sh.any() else 0
    print(f'{name:44s} shown {np.mean(shown[has]):5.1%}  within 5% {np.mean(np.abs(r - 1) <= .05):5.1%}  within 10% {np.mean(np.abs(r - 1) <= .1):5.1%}  double/half {dbl:5.1%}  shown with no heartbeat {np.mean(shown[~has]) if (~has).any() else 0:5.1%}')
if __name__ == '__main__':
    a = sys.argv[1:]; te = a[a.index('--test') + 1]; out = a[a.index('--out') + 1]; trf = [f for f in a if f.endswith('.jsonl') and f != te]
    X, y, R = load(trf); Xt, yt, Rt = load([te])
    mean = X.mean(0); scale = X.std(0) + 1e-6; Xn = (X - mean) / scale; Xtn = (Xt - mean) / scale
    print(f'{len(X)} training windows ({len(set(r["s"] for r in R))} sessions), {len(Xt)} test windows ({len(set(r["s"] for r in Rt))} sessions), {X.shape[1]} features')
    opt = lambda k, d: type(d)(a[a.index(k) + 1]) if k in a else d
    EP, WD, H1, H2 = opt('--epochs', 8), opt('--wd', 1e-3), opt('--h1', 96), opt('--h2', 48)
    P = train(Xn, target(y), [X.shape[1], H1, H2, NONE + 1], epochs=EP, wd=WD, Xv=Xtn, Tv=target(yt))
    Q = quant(P); rate, conf, pn = predict(Q, mean, scale, Xt)
    sc = np.array([np.nan if r['hr'] is None else r['hr'] for r in Rt]); cl = np.array([r['clear'] for r in Rt])
    print('--- held-out made-up sessions')
    report('current counting (shown at clear >= 0.3)', sc, ~np.isnan(sc) & (cl >= 0.3), yt)
    report('current counting (clear >= 0.5)', sc, ~np.isnan(sc) & (cl >= 0.5), yt)
    for th in [0.4, 0.6, 0.8]: report(f'model, shown if sure >= {th}', rate, (conf >= th) & (pn < 0.5), yt)
    layers = [dict(n_in=int(q.shape[0]), n_out=int(q.shape[1]), w=base64.b64encode(q.T.copy().tobytes()).decode(), s=[float('%.6g' % v) for v in s], b=[float('%.6g' % v) for v in b]) for q, s, b in Q]
    json.dump(dict(version='heart-rate-1', made='2026-12-21', note=f'MLP {X.shape[1]}-{H1}-{H2}-46 on autocorrelation of the chest knock envelope (two bands) and movement; trained on {len(set(r["s"] for r in R))} made-up heart page sessions (tools/heart-model)',
                   mean=[float('%.6g' % v) for v in mean], scale=[float('%.6g' % v) for v in scale], layers=layers, classes=list(range(NONE + 1)), bins=[float('%.5g' % v) for v in BINS], none=NONE),
              open(out, 'w'), separators=(',', ':'))
    np.save(out + '.ref.npy', np.stack([rate[:50], conf[:50], pn[:50]]))
    print('wrote', out)
