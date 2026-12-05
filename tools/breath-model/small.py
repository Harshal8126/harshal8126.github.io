import json, numpy as np, pickle, time
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler
from train import load, cls, full, rate_of, score, NONE, BINS
R, X, y = load('syn.jsonl'); seed = np.array([int(r['f'][1:5]) for r in R]); tr, va = seed < 900, seed >= 900; Y = np.array([cls(v) for v in y]); sc = StandardScaler().fit(X[tr])
m = MLPClassifier(hidden_layer_sizes=(64, 32), alpha=1e-4, batch_size=256, max_iter=150, early_stopping=True, n_iter_no_change=6, random_state=0).fit(sc.transform(X[tr]), Y[tr])
pickle.dump((sc, m), open('model_small.pkl', 'wb'))
yv = [y[i] for i in np.where(va)[0]]
def evalm(mm, tag):
    P = full(mm, mm.predict_proba(sc.transform(X[va]))); pr, cf = rate_of(P); pn = P[:, NONE]
    for th in [0.6, 0.9]: score(f'{tag} conf≥{th}', pr, yv, (cf >= th) & (pn < 0.5))
evalm(m, 'small 64-32')
# int8 quantisation per output unit
def quant(mm):
    import copy; q = copy.deepcopy(mm)
    for i, W in enumerate(mm.coefs_):
        s = np.abs(W).max(0) / 127 + 1e-12; q.coefs_[i] = np.round(W / s).clip(-127, 127) * s
    return q
evalm(quant(m), 'small 64-32 int8')
