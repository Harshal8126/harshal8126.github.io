# 10 s view vs 30 s view for the in/out/pause model, same made-up data and same test frames (Harshal, 12 Dec: 'Try all three')
import numpy as np, realsyn, proto, time, pickle, train2, sys
from sklearn.neural_network import MLPClassifier
LAG, START = 10, 300
def windows(x, y, per, stride, WIN):
    I = range(START, len(x), stride); lp = np.log(per / 40.0); F = []
    for i in I:
        w = x[i - WIN:i]; w = w - np.median(w); sd = np.std(np.diff(w[-100:])) * 5 + np.std(w[-100:]) + 1e-4
        sm = np.convolve(w, np.ones(5) / 5, 'same'); L = int(round(per))
        back = sm[-L - 30:-L] if L + 30 < WIN else np.zeros(30)
        F.append(np.concatenate([w / sd, np.diff(sm)[-40:] / sd * 5, (back - np.median(sm)) / sd, [lp, lp * lp]]))
    return np.array(F, np.float32), np.array([y[i - LAG] for i in I])
def period(y0): ts = train2.starts(y0); return float(np.median(np.diff(ts))) if len(ts) > 2 else 40.0
