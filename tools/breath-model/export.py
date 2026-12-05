import numpy as np, pickle, json, base64
from train import BINS, NONE
sc, m = pickle.load(open('model_small.pkl', 'rb'))
layers = []
for W, b in zip(m.coefs_, m.intercepts_):
    s = np.abs(W).max(0) / 127 + 1e-12; q = np.round(W / s).clip(-127, 127).astype(np.int8)   # per output unit
    layers.append(dict(n_in=W.shape[0], n_out=W.shape[1], w=base64.b64encode(q.T.copy().tobytes()).decode(), s=[float('%.6g' % v) for v in s], b=[float('%.6g' % v) for v in b]))
out = dict(version='breath-rate-1', made='2026-12-05', note='MLP 130-64-32-classes on autocorrelation of breath phase and echo strength; trained on 900 synthetic sessions (calibrated to real Dec 5 sessions)',
           mean=[float('%.6g' % v) for v in sc.mean_], scale=[float('%.6g' % v) for v in sc.scale_], layers=layers, classes=[int(c) for c in m.classes_], bins=[float('%.5g' % v) for v in BINS], none=NONE)
json.dump(out, open('breath-model.json', 'w'), separators=(',', ':'))
# reference probabilities for the JS check
R = [json.loads(l) for l in open('real.jsonl')][:40]; X = np.array([r['x'] for r in R], np.float32)
import copy; q = copy.deepcopy(m)
for i, W in enumerate(m.coefs_): s = np.abs(W).max(0) / 127 + 1e-12; q.coefs_[i] = np.round(W / s).clip(-127, 127) * s
json.dump(q.predict_proba(sc.transform(X)).tolist(), open('ref_probs.json', 'w'))
print('model bytes', len(open('breath-model.json').read()))
