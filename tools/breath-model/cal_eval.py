# Score the current script and the model on calibration sessions (label = guide pace the person followed)
import json, sys, numpy as np
R = [json.loads(l) for l in open(sys.argv[1])]; R = [r for r in R if r.get('y')]
M = json.load(open('../../breath-model.json'))
# optional: the session CSV(s) – keep only windows where the person was actually following (most whole breaths within ±25% of the guide)
if len(sys.argv) > 2:
    BR = {}
    for f in sys.argv[2:]:
        L = open(f).read().split('\n'); b = next(k for k, l in enumerate(L) if l.startswith('# breaths'))
        for l in L[b + 2:]:
            if not l.strip() or l.startswith('#'): break
            q = l.split(','); BR.setdefault(f.split('/')[-1], []).append((float(q[0]) + float(q[1]), float(q[4])))
    def follows(r):
        br = [rt for te, rt in BR.get(r['f'], []) if r['e'] - 32 <= te <= r['e']]
        return len(br) >= 2 and np.mean([abs(rt / r['y'] - 1) <= .25 for rt in br]) >= 0.6
    n0 = len(R); R = [r for r in R if follows(r)]; print(f"kept {len(R)} of {n0} windows where you were following the guide")
print(f"{len(R)} labelled windows")
def show(name, get):
    by = {}
    for r in R: by.setdefault(r['y'], []).append(r)
    tot = [0, 0, 0, 0]
    for y in sorted(by, reverse=True):
        rs = by[y]; v = [get(r) for r in rs]; sh = [x for x in v if x]; e = [abs(x / y - 1) for x in sh]
        tot[0] += len(rs); tot[1] += len(sh); tot[2] += sum(q <= .1 for q in e); tot[3] += sum(q <= .2 for q in e)
        print(f"  {name:7s} pace {y:4.0f}/min: {len(rs):3d} windows · shown {len(sh) / len(rs):4.0%} · median {np.median(sh) if sh else float('nan'):5.1f} · within 10% {np.mean([q <= .1 for q in e]) if e else float('nan'):4.0%} · within 20% {np.mean([q <= .2 for q in e]) if e else float('nan'):4.0%}")
    print(f"  {name:7s} ALL: shown {tot[1] / tot[0]:4.0%} · within 10% {tot[2] / max(1, tot[1]):4.0%} · within 20% {tot[3] / max(1, tot[1]):4.0%}")
show('script', lambda r: r['rn'])
# model, computed from the same features with the app's weights
import base64
def probs(x):
    h = (np.array(x) - np.array(M['mean'])) / np.array(M['scale'])
    for li, l in enumerate(M['layers']):
        q = np.frombuffer(base64.b64decode(l['w']), np.int8).reshape(l['n_out'], l['n_in']).astype(float)
        h = (q @ h) * np.array(l['s']) + np.array(l['b']); h = np.maximum(h, 0) if li < len(M['layers']) - 1 else h
    e = np.exp(h - h.max()); e /= e.sum(); P = np.zeros(M['none'] + 1); P[M['classes']] = e; return P
def ml(r):
    P = probs(r['x']); k = int(np.argmax(P[:M['none']])); a, b = max(0, k - 2), min(M['none'], k + 3); w = P[a:b]
    conf = w.sum(); rate = float(np.exp(np.sum(w * np.log(M['bins'][a:b])) / conf)); return rate if conf >= 0.6 and P[M['none']] < 0.5 else None
show('model', ml)
