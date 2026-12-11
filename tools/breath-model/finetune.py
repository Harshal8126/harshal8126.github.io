# Fine-tune the app's breath model on real labelled windows (numpy only, no sklearn).
# Starts from the weights in breath-model.json, keeps its input scaling, trains a few gentle epochs on real rows
# (clean_labels.js or calibration dumps) mixed with synthetic rows so it doesn't forget, then writes the same JSON format.
#
#   python3 finetune.py real.jsonl [more.jsonl ...] [--syn syn.jsonl] [--out breath-model-ft.json] [--epochs 30] [--lr 3e-4]
#
# Real rows need x and y (breaths/min); rows with ys='bridge' count a little less and get a softer target;
# rows with ys='rough' (dump.js --rate) are a rough rate for the whole session and get a target as wide as --rough says.
# Whole sessions (by file name) are held out for checking: before/after scores print at the end.
# The app keeps using ../../breath-model.json until you copy the new file over it.
import json, sys, base64, argparse, numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('real', nargs='+'); ap.add_argument('--syn', default=None); ap.add_argument('--base', default='../../breath-model.json')
ap.add_argument('--out', default='breath-model-ft.json'); ap.add_argument('--epochs', type=int, default=10); ap.add_argument('--lr', type=float, default=1e-4)
ap.add_argument('--synw', type=float, default=1.0); ap.add_argument('--synratio', type=float, default=4); ap.add_argument('--bridgew', type=float, default=0.7)
ap.add_argument('--rough', type=float, default=10, help="how far off (in %%) a typed rough rate (ys='rough') may be")
ap.add_argument('--hold', type=float, default=0.2, help='share of real sessions held out for checking'); ap.add_argument('--seed', type=int, default=0)
A = ap.parse_args(); rng = np.random.default_rng(A.seed)

M = json.load(open(A.base)); BINS = np.array(M['bins']); NONE = M['none']; CL = np.array(M['classes']); mean, scale = np.array(M['mean']), np.array(M['scale'])
def deq(l):
    q = np.frombuffer(base64.b64decode(l['w']), np.int8).reshape(l['n_out'], l['n_in']).astype(np.float64)
    return (q * np.array(l['s'])[:, None]).T.copy(), np.array(l['b'], np.float64)        # W: n_in × n_out
Ws, bs = zip(*[deq(l) for l in M['layers']]); Ws, bs = list(Ws), list(bs)
rate_cls = [i for i, c in enumerate(CL) if c != NONE]; none_idx = int(np.where(CL == NONE)[0][0])

def target(y, soft):
    """probabilities over the model's output classes: a bump around the label's bin (width in bins), or 'nothing to read'"""
    t = np.zeros(len(CL))
    if y is None: t[none_idx] = 1; return t
    d = (np.log(BINS[CL[rate_cls]]) - np.log(y)) / np.mean(np.diff(np.log(BINS)))
    w = np.exp(-0.5 * (d / soft) ** 2); t[rate_cls] = w / w.sum(); return t

def load(files, real):
    X, T, W, F, Y = [], [], [], [], []
    for f in files:
        for l in open(f):
            r = json.loads(l)
            if real and not r.get('y'): continue                      # unlabelled real windows are left out, never 'nothing to read'
            y = r.get('y'); bridge = r.get('ys') == 'bridge'; rough = r.get('ys') == 'rough'
            width = (A.rough / 100 + 0.05) / np.mean(np.diff(np.log(BINS))) if rough else 1.0 if bridge else 0.6   # in rate bins (one bin ≈ 6%)
            X.append(r['x']); T.append(target(y, width)); W.append(A.bridgew if bridge else 1.0); F.append(r['f']); Y.append(y)
    return (np.array(X) - mean) / np.where(scale == 0, 1, scale), np.array(T), np.array(W), np.array(F), Y

def forward(X, Ws, bs):
    H = [X]
    for i, (W, b) in enumerate(zip(Ws, bs)):
        z = H[-1] @ W + b; H.append(np.maximum(z, 0) if i < len(Ws) - 1 else z)
    z = H[-1]; e = np.exp(z - z.max(1, keepdims=True)); return H, e / e.sum(1, keepdims=True)

def read(P):
    """same as the app: rate around the most likely bin, confidence = mass there, shown if conf ≥ 0.6 and 'nothing' < 0.5"""
    full = np.zeros((len(P), NONE + 1)); full[:, CL] = P; k = full[:, :NONE].argmax(1); rate = np.full(len(P), np.nan); conf = np.zeros(len(P))
    for i in range(len(P)):
        a, b = max(0, k[i] - 2), min(NONE, k[i] + 3); w = full[i, a:b]; conf[i] = w.sum(); rate[i] = np.exp((w * np.log(BINS[a:b])).sum() / max(conf[i], 1e-9))
    return rate, conf, full[:, NONE]

def score(tag, X, Y, Ws, bs):
    _, P = forward(X, Ws, bs); r, c, n = read(P); y = np.array([np.nan if v is None else v for v in Y]); has = ~np.isnan(y); sh = (c >= 0.6) & (n < 0.5)
    e = np.abs(r / np.where(has, y, 1) - 1); s = sh & has
    msg = f"{tag:30s} shown {np.mean(sh[has]):5.1%} · within 10% {np.mean(e[s] <= .1) if s.any() else 0:5.1%} · within 20% {np.mean(e[s] <= .2) if s.any() else 0:5.1%}"
    if (~has).any(): msg += f" · shown when nothing to read {np.mean(sh[~has]):5.1%}"
    print(msg); return np.mean(e[s] <= .2) if s.any() else 0, (np.mean(sh[~has]) if (~has).any() else 0)

Xr, Tr, Wr, Fr, Yr = load(A.real, True)
if not len(Xr): sys.exit('no labelled rows in ' + ' '.join(A.real))
sess = np.unique(Fr); rng.shuffle(sess); nh = int(round(len(sess) * A.hold)) if len(sess) > 1 else 0; hold = set(sess[:nh])
va = np.array([f in hold for f in Fr]); tr = ~va
print(f"{len(Xr)} labelled real windows from {len(sess)} sessions; {tr.sum()} to train, {va.sum()} held out ({nh} sessions)")
Xt, Tt, Wt = Xr[tr], Tr[tr], Wr[tr]
if A.syn:
    Xs, Ts, Ws_, Fs, Ys = load([A.syn], False); pick = rng.choice(len(Xs), min(len(Xs), max(int(A.synratio * len(Xt)), 500)), replace=False)
    Xt, Tt, Wt = np.vstack([Xt, Xs[pick]]), np.vstack([Tt, Ts[pick]]), np.concatenate([Wt, A.synw * Ws_[pick]])
    print(f"+ {len(pick)} synthetic windows so it keeps what it knew")

W0, b0 = [w.copy() for w in Ws], [b.copy() for b in bs]
# Adam, small steps, light pull back toward the starting weights
m1 = [np.zeros_like(p) for p in Ws + bs]; m2 = [np.zeros_like(p) for p in Ws + bs]; step = 0; B = 64; L2 = 1e-3
for ep in range(A.epochs):
    idx = rng.permutation(len(Xt))
    for s in range(0, len(idx), B):
        j = idx[s:s + B]; H, P = forward(Xt[j], Ws, bs); g = (P - Tt[j]) * Wt[j, None] / Wt[j].sum(); grads_W, grads_b = [], []
        for i in range(len(Ws) - 1, -1, -1):
            grads_W.insert(0, H[i].T @ g + L2 * (Ws[i] - W0[i])); grads_b.insert(0, g.sum(0))
            if i: g = (g @ Ws[i].T) * (H[i] > 0)
        step += 1
        for k, (p, gr) in enumerate(zip(Ws + bs, grads_W + grads_b)):
            m1[k] = 0.9 * m1[k] + 0.1 * gr; m2[k] = 0.999 * m2[k] + 0.001 * gr * gr
            p -= A.lr * (m1[k] / (1 - 0.9 ** step)) / (np.sqrt(m2[k] / (1 - 0.999 ** step)) + 1e-8)

def quant(Ws):
    out = []
    for W in Ws:
        s = np.abs(W).max(0) / 127 + 1e-12; out.append((np.round(W / s).clip(-127, 127).astype(np.int8), s))
    return out
Q = quant(Ws); Wq = [q.astype(np.float64) * s for q, s in Q]
print('--- before → after (int8, as the app runs it)')
ok = True; B0 = [q.astype(np.float64) * s for q, s in quant(W0)]
if va.any():
    Yv = [Yr[i] for i in np.where(va)[0]]
    a0, _ = score('held-out real, before', Xr[va], Yv, B0, b0); a1, _ = score('held-out real, after', Xr[va], Yv, Wq, bs)
    ok &= a1 >= a0 - 0.01
else: print('only one session: nothing held out – record more sessions to check the result'); ok = False
if A.syn:
    _, n0 = score('synthetic, before', Xs, Ys, B0, b0); _, n1 = score('synthetic, after', Xs, Ys, Wq, bs)
    ok &= n1 <= n0 + 0.03
print('VERDICT:', 'better or equal – worth trying in the app' if ok else 'not better – keep the current breath-model.json')
layers = [dict(n_in=W.shape[0], n_out=W.shape[1], w=base64.b64encode(q.T.copy().tobytes()).decode(), s=[float('%.6g' % v) for v in s], b=[float('%.6g' % v) for v in b])
          for W, (q, s), b in zip(Ws, Q, bs)]
out = {**M, 'made': __import__('datetime').date.today().isoformat(), 'note': M['note'] + f"; fine-tuned on {tr.sum()} real windows from {len(sess) - nh} sessions", 'layers': layers}
json.dump(out, open(A.out, 'w'), separators=(',', ':')); print('wrote', A.out, '– copy it over breath-model.json next to breathe.html to use it')
