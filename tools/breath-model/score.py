# Score a breath model on labelled windows from dump.js: made-up sessions (true rate), calibration sessions (guide pace)
# or sessions labelled with a rough rate (dump.js --rate). numpy only.
#
#   python3 score.py trav.jsonl [more.jsonl ...] [--model ../../breath-model.json] [--model breath-model-ft.json]
#
# Prints, per model: share of seconds it shows a rate, how many of those are within 10% / 20% of the label,
# "wrong but shown" (shown and more than 20% off, as a share of all labelled windows) and, where the data has
# windows with nothing to read, how often it still shows a rate. The app's current script is scored too.
# With rough-rate labels, read "within 20%" as "agrees with the rate you typed"; within 10% means little there.
import json, sys, base64, argparse, numpy as np
ap = argparse.ArgumentParser(); ap.add_argument('data', nargs='+'); ap.add_argument('--model', action='append')
A = ap.parse_args(); models = A.model or ['../../breath-model.json']

def load_model(f):
    M = json.load(open(f)); L = []
    for l in M['layers']:
        q = np.frombuffer(base64.b64decode(l['w']), np.int8).reshape(l['n_out'], l['n_in']).astype(np.float64)
        L.append(((q * np.array(l['s'])[:, None]).T, np.array(l['b'])))
    return M, L

def predict(M, L, X):
    h = (X - np.array(M['mean'])) / np.where(np.array(M['scale']) == 0, 1, np.array(M['scale']))
    for i, (W, b) in enumerate(L):
        h = h @ W + b; h = np.maximum(h, 0) if i < len(L) - 1 else h
    e = np.exp(h - h.max(1, keepdims=True)); P = e / e.sum(1, keepdims=True); none = M['none']; bins = np.array(M['bins'])
    full = np.zeros((len(X), none + 1)); full[:, M['classes']] = P; k = full[:, :none].argmax(1); rate = np.zeros(len(X)); conf = np.zeros(len(X))
    for i in range(len(X)):
        a, b = max(0, k[i] - 2), min(none, k[i] + 3); w = full[i, a:b]; conf[i] = w.sum(); rate[i] = np.exp((w * np.log(bins[a:b])).sum() / max(conf[i], 1e-9))
    return rate, (conf >= 0.6) & (full[:, none] < 0.5)          # shown, as the app decides it

def line(tag, rate, shown, y):
    has = ~np.isnan(y); e = np.abs(rate / np.where(has, y, 1) - 1); s = shown & has
    msg = (f"{tag:28s} shown {np.mean(shown[has]):5.1%} · within 10% {np.mean(e[s] <= .1) if s.any() else 0:5.1%} · within 20% {np.mean(e[s] <= .2) if s.any() else 0:5.1%}"
           f" · wrong but shown {np.mean(s[has] & (e[has] > .2)):5.1%}")
    if (~has).any(): msg += f" · shown when nothing to read {np.mean(shown[~has]):5.1%}"
    print(msg)

R = [json.loads(l) for f in A.data for l in open(f)]
R = [r for r in R if 'y' in r]          # labelled sessions only (y None = nothing to read there)
X = np.array([r['x'] for r in R]); y = np.array([np.nan if r.get('y') is None else r['y'] for r in R])
if np.isnan(y).all(): sys.exit('no labels in these files: dump made-up sessions, calibration sessions, or use dump.js --rate')
print(f"{len(R)} windows from {len(set(r['f'] for r in R))} sessions ({int((~np.isnan(y)).sum())} with a rate)")
rn = np.array([np.nan if r.get('rn') is None else r['rn'] for r in R]); line('current script', np.nan_to_num(rn, nan=1), ~np.isnan(rn), y)
for f in models:
    M, L = load_model(f); line(f.split('/')[-1], *predict(M, L, X), y)
