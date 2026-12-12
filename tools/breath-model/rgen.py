# Rate-model sessions on Harshal's real recorded wobble: each recording's breathing band replaced by noise (his own breathing removed),
# then made-up breaths with a known rate laid on top. Kinds: fast small (16-32/min, 0.08-0.4 mm), his usual (10-20/min, 0.12-1 mm), none.
# Output: gen.py-style JSON (t, raw, db, truth) for dump.js.  python3 rgen.py out_dir tag a b
import numpy as np, json, sys, os, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import gen
REAL = {'leg0644': '231fae70', 's0608': '579bbf84', 's1657': '620a4783', 's1434': '462c8b61'}
DT = 0.04; FS = 1 / DT
def runs(tag):
    f = '/mnt/project-files/uploads/hearth/d254fbba-0c8d-4b06-b33c-82e45c2c597f' if tag == 'e1406' else glob.glob(f'/mnt/project-files/breath-weak-labels/real/{REAL[tag]}*.csv')[0]; sec = None; R = []
    for l in open(f):
        l = l.rstrip('\n')
        if l.startswith('#'): sec = l[2:20]; continue
        if sec == 'breathing echo, ea' and l and l[0].isdigit():
            p = l.split(',')
            if p[1] and p[9]: R.append((float(p[0]), float(p[1]), float(p[9]), p[10]))
    t = np.array([r[0] for r in R]); x = np.array([r[1] for r in R]); db = np.array([r[2] for r in R]); b = np.array([r[3] for r in R])
    out = []; s = 0
    for i in range(1, len(t) + 1):
        if i == len(t) or b[i] != b[s] or t[i] - t[i - 1] > 1:
            if t[i - 1] - t[s] > 90:
                g = np.arange(t[s], t[i - 1], DT); out.append((np.interp(g, t[s:i], x[s:i]) - x[s], np.interp(g, t[s:i], db[s:i])))
            s = i
    return out
def surrogate(x, rng):
    n = len(x); F = np.fft.rfft(x - np.linspace(x[0], x[-1], n)); f = np.fft.rfftfreq(n, DT)
    band = (f >= 0.12) & (f <= 0.7); ref = ((f > 0.04) & (f < 0.12)) | ((f > 0.7) & (f < 2))
    a, b = np.polyfit(np.log(f[ref]), np.log(np.abs(F[ref]) + 1e-12), 1)
    F[band] = np.exp(b + a * np.log(f[band])) * np.exp(rng.uniform(np.log(0.7), np.log(2))) * np.exp(1j * rng.uniform(0, 2 * np.pi, band.sum())) * np.abs(rng.normal(1, 0.35, band.sum()))
    return np.fft.irfft(F, n) + np.linspace(x[0], x[-1], n)
def chunks(x, rng, L=1500):
    out = x.copy()
    for i in range(0, len(x), L):
        j = min(len(x), i + L); 
        if j - i < 300: out[i:j] = out[i:j]; break
        out[i:j] = surrogate(x[i:j], rng)
    return out
def session(R, seed):
    rng = np.random.default_rng(seed); x, db = R[rng.integers(len(R))]
    n = min(len(x), int(rng.uniform(150, 300) * FS)); o = rng.integers(0, len(x) - n + 1); x = chunks(x[o:o + n] - x[o], rng); db = db[o:o + n]
    dur = n * DT; kind = rng.choice(['fast', 'usual', 'none'], p=[0.5, 0.35, 0.15])
    if kind == 'none': d = np.zeros(int(dur * 50) + 1); br = []
    else:
        r = rng.uniform(16, 32) if kind == 'fast' else rng.uniform(10, 20); depth = np.exp(rng.uniform(np.log(0.08), np.log(0.4))) if kind == 'fast' else np.exp(rng.uniform(np.log(0.12), np.log(1.0)))
        d, br, _ = gen.breath_wave(rng, dur, r, r * rng.uniform(0.85, 1.15), rng.uniform(0.03, 0.2), rng.uniform(0.3, 0.5), rng.uniform(0, 0.3), depth, 0.02, 0.0, [])
    i = np.minimum((np.arange(n) * DT * 50).astype(int), len(d) - 1); raw = x + d[i] * (1 if rng.random() < 0.5 else -1)
    truth = []; ends = np.array([s + T for s, T in br]); per = np.array([T for s, T in br])
    for e in range(int(dur)):
        m = (ends > e - 30) & (ends <= e) if len(br) else np.zeros(0, bool); truth.append(None if m.sum() < 3 else float(60 / np.median(per[m])))
    return dict(t=(np.arange(n) * DT).round(3).tolist(), raw=raw.round(4).tolist(), db=db.round(2).tolist(), truth=truth, meta=dict(kind=str(kind), seed=seed))
if __name__ == '__main__':
    out, tags, a, b = sys.argv[1], sys.argv[2].split(','), int(sys.argv[3]), int(sys.argv[4]); os.makedirs(out, exist_ok=True)
    R = [r for t in tags for r in runs(t)]; print('runs', len(R), [round(len(r[0]) * DT) for r in R])
    for s in range(a, b): json.dump(session(R, s), open(f'{out}/r{s:04d}.json', 'w'))
