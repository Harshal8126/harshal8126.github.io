import json, numpy as np, pickle
from train import full, rate_of, NONE
# my hand labels (breaths/min) for 30 s stretches, read off the waveforms – estimates, not measured truth
LAB = {'388cdea9': [(28, 58, 17.0), (58, 88, 16.5), (118, 148, 15.5), (148, 178, 15.0), (178, 208, 17.0)], 'a875d4e5': []}
def label(f, e):
    segs = LAB.get(f[:8], []); w0, w1 = e - 32, e; cov = 0; s = 0
    for a, b, r in segs:
        o = max(0, min(b, w1) - max(a, w0)); cov += o; s += o * r
    return s / cov if cov >= 0.8 * 32 else None
R = [json.loads(l) for l in open('real.jsonl')]; X = np.array([r['x'] for r in R], np.float32)
sc, m = pickle.load(open(__import__('os').environ.get('MODEL', 'model.pkl'), 'rb')); P = full(m, m.predict_proba(sc.transform(X))); pr, cf = rate_of(P); pn = P[:, NONE]
TH = float(open('threshold.txt').read()) if __import__('os').path.exists('threshold.txt') else 0.6
print(f"{'file':8s} {'end':>4s} {'my label':>8s} | {'app then':>8s} {'script now':>10s} | {'model':>6s} {'conf':>5s} {'none':>5s}")
rows = []
for i, r in enumerate(R):
    y = label(r['f'], r['e']); shown = cf[i] >= TH and pn[i] < 0.5
    rows.append((r['f'][:8], r['e'], y, r.get('app'), r['rn'], pr[i] if shown else None, cf[i], pn[i]))
    if r['e'] % 6 == 0 or (r['f'].startswith('a875') and r['e'] % 6 == 3): print(f"{r['f'][:8]} {r['e']:4d} {('%.1f' % y) if y else '–':>8s} | {('%.1f' % r['app']) if r.get('app') else '–':>8s} {('%.1f' % r['rn']) if r['rn'] else '–':>10s} | {('%.1f' % pr[i]) if shown else '–':>6s} {cf[i]:5.2f} {pn[i]:5.2f}")
def acc(name, k):
    L = [x for x in rows if x[2] is not None]; sh = [x for x in L if x[k] is not None]
    w10 = np.mean([abs(x[k] / x[2] - 1) <= .1 for x in sh]) if sh else np.nan; w20 = np.mean([abs(x[k] / x[2] - 1) <= .2 for x in sh]) if sh else np.nan
    print(f"{name:12s} labelled windows {len(L)}: shown {len(sh) / len(L):5.1%}  within10% {w10:5.1%}  within20% {w20:5.1%}")
    U = [x for x in rows if x[2] is None]; print(f"{'':12s} unlabelled (unclear) windows {len(U)}: shown {np.mean([x[k] is not None for x in U]):5.1%}")
print(); acc('app then', 3); acc('script now', 4); acc('model', 5)
