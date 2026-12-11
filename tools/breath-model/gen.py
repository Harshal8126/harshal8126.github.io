# Synthetic sessions at the level the coach sees: one complex echo value per beep for the followed distance step.
# Calibrated to the Dec 5 real sessions: beep every 0.32 s, echo −20…−40 dB, calm beep-to-beep jitter 0.05–0.25 mm,
# breath depth 0.15–3 mm, a still echo in the same step (→ doubled phase or doubled strength), movement and busy hands.
import numpy as np, json, sys, os
LAM = 18.5            # mm
K2MM = -LAM / (4 * np.pi)
DT = 0.32

def breath_wave(rng, dur, r0, r1, cv, fin, pause, depth, sigh_p, hold_p, talk_spans):
    """displacement (mm, + = breathing in) on a fine 50 Hz grid + list of breath (start, period)"""
    fs = 50; n = int(dur * fs); d = np.zeros(n); breaths = []; t = rng.uniform(0, 3); holds = []
    while t < dur:
        frac = t / dur; r = r0 + (r1 - r0) * frac; T = 60 / r * np.exp(rng.normal(0, cv))
        talking = any(a <= t < b for a, b in talk_spans)
        if talking: T = 60 / r * np.exp(rng.normal(0, 0.45));
        D = depth * np.exp(rng.normal(0, 0.2)) * (0.6 if talking else 1)
        if rng.random() < sigh_p: D *= rng.uniform(1.8, 2.6); T *= 1.4
        fi = np.clip(rng.normal(fin, 0.05), 0.2, 0.6) if not talking else rng.uniform(0.1, 0.3)
        ti = T * fi; te = T * (1 - fi) * (1 - pause); tp = T * (1 - fi) * pause
        i0 = int(t * fs); k = np.arange(int(T * fs) + 1); tk = k / fs
        w = np.where(tk < ti, 0.5 - 0.5 * np.cos(np.pi * tk / max(ti, 1e-3)), np.where(tk < ti + te, np.exp(-(tk - ti) / max(te, 1e-3) * 3.5), np.exp(-3.5)))
        w = (w - np.exp(-3.5) * (tk >= ti)) ; w = np.clip(w, 0, 1)
        seg = slice(i0, min(n, i0 + len(k))); d[seg] = D * w[:seg.stop - seg.start]
        breaths.append((t, T)); t += T
        if rng.random() < hold_p:   # breath hold / long pause after breathing out
            h = rng.uniform(5, 15); holds.append((t, t + h)); t += h
    return d, breaths, holds

def travel_motion(seed, n, fs, dur):
    """the phone moving near the person while travelling (mm, on the 50 Hz grid): hand drift, vehicle rocking,
    engine/rail vibration and bumps. Its own random stream, so normal sessions stay exactly as before."""
    rng = np.random.default_rng(seed + 1_000_000); tf = np.arange(n) / fs
    sm = lambda x, s: np.convolve(x, np.ones(max(1, int(s * fs))) / max(1, int(s * fs)), 'same')
    drift = sm(np.cumsum(rng.normal(0, 1, n)), 2.0); drift = (drift - sm(drift, 30)); drift *= np.exp(rng.uniform(np.log(0.1), np.log(8))) / (np.std(drift) + 1e-9)   # phone resting on a seat … held in a hand
    rock = np.zeros(n)
    for _ in range(rng.integers(1, 3)):          # train / car sway, can sit right inside the breathing band (0.2-0.7 Hz = 12-42/min)
        f = rng.uniform(0.15, 1.2); env = 0.5 + np.abs(sm(rng.normal(0, 1, n), 10)) / 0.1
        rock += np.exp(rng.uniform(np.log(0.05), np.log(4))) * np.clip(env / env.mean(), 0, 3) * np.sin(2 * np.pi * f * tf + rng.uniform(0, 6.3))
    vib = rng.uniform(0.01, 0.3) * np.sin(2 * np.pi * rng.uniform(8, 24) * tf + rng.uniform(0, 6.3)) * (1 + 0.3 * rng.normal(0, 1, n))
    bump = np.zeros(n); nb = rng.poisson(dur / 60 * rng.uniform(0.5, 6))
    for _ in range(nb):
        i0 = int(rng.uniform(0, dur - 3) * fs); k = np.arange(int(2.5 * fs)); i1 = min(n, i0 + len(k))
        bump[i0:i1] += (np.exp(rng.uniform(np.log(0.3), np.log(12))) * np.exp(-k / (0.4 * fs)) * np.sin(2 * np.pi * rng.uniform(1.5, 5) * k / fs))[:i1 - i0]
    tilt = sm(rng.normal(0, 1, n), 1.5); tilt *= rng.uniform(0.05, 0.3) / (np.std(tilt) + 1e-9)    # hand tilt changes how strong the echo is
    return drift + rock + vib + bump, tilt, dict(drift_mm=float(np.std(drift)), rock_mm=float(np.std(rock)), bumps=int(nb))

def session(seed, dur=300.0, travel=False):
    rng = np.random.default_rng(seed)
    # who and how
    r0 = float(np.clip(np.exp(rng.normal(np.log(14), 0.35)), 4, 32))
    r1 = r0 * (rng.uniform(0.45, 0.9) if rng.random() < 0.45 else rng.uniform(0.9, 1.1))   # guided slowdown in some sessions
    cv = rng.uniform(0.03, 0.25); fin = rng.uniform(0.32, 0.5); pause = rng.uniform(0, 0.35)
    depth = float(np.exp(rng.uniform(np.log(0.15), np.log(3.0))))
    sigh_p = rng.uniform(0, 0.05); hold_p = rng.uniform(0, 0.02) if rng.random() < 0.3 else 0
    talk = []
    if rng.random() < 0.25:
        for _ in range(rng.integers(1, 3)): a = rng.uniform(20, dur - 30); talk.append((a, a + rng.uniform(8, 30)))
    d, breaths, holds = breath_wave(rng, dur, r0, r1, cv, fin, pause, depth, sigh_p, hold_p, talk)
    fs = 50; tf = np.arange(len(d)) / fs
    # slow sway (random walk, low-passed) and movement bursts
    sway = np.cumsum(rng.normal(0, rng.uniform(0.002, 0.02), len(d))); sway -= np.convolve(sway, np.ones(fs * 20) / (fs * 20), 'same')
    move = np.zeros(len(d)); mspans = []
    for _ in range(rng.poisson(dur / 60 * rng.uniform(0, 2.5))):
        a = rng.uniform(5, dur - 8); L = rng.uniform(0.8, 6); i0, i1 = int(a * fs), int((a + L) * fs)
        amp = np.exp(rng.uniform(np.log(1.5), np.log(40))); k = np.arange(i1 - i0)
        move[i0:i1] += amp * np.sin(np.pi * k / len(k)) * (1 + 0.5 * np.sin(2 * np.pi * rng.uniform(0.5, 3) * k / fs)); move[i1:] += rng.normal(0, amp * 0.15)
        mspans.append((a, a + L))
    fid = np.repeat(rng.normal(0, rng.uniform(0.01, 0.12), len(d) // 16 + 1), 16)[:len(d)]   # small fidget jitter, beep-scale
    disp = d * (1 if rng.random() < 0.5 else -1) + sway + move + fid
    # busy hands: a second small reflector moving fast in the same step
    busy = np.zeros(len(d), complex); bspans = []
    if rng.random() < 0.35:
        for _ in range(rng.integers(1, 4)):
            a = rng.uniform(10, dur - 20); L = rng.uniform(5, 40); i0, i1 = int(a * fs), min(len(d), int((a + L) * fs)); k = np.arange(i1 - i0)
            hm = np.cumsum(rng.normal(0, 0.15, len(k))) + 0.6 * np.sin(2 * np.pi * rng.uniform(1, 4) * k / fs)
            busy[i0:i1] = rng.uniform(0.1, 0.5) * np.exp(1j * 4 * np.pi * hm / LAM); bspans.append((a, a + L))
    # away: the person leaves for a while (only noise and still echoes)
    present = np.ones(len(d)); aspans = []
    if rng.random() < 0.12:
        a = rng.uniform(60, dur - 60); L = rng.uniform(15, 50); present[int(a * fs):int((a + L) * fs)] = 0.02; aspans.append((a, a + L))
    # the echo
    M = 1.0; S = float(np.exp(rng.uniform(np.log(0.05), np.log(4.0)))) if rng.random() < 0.7 else 0.0
    th = rng.uniform(0, 2 * np.pi); phi0 = rng.uniform(0, 2 * np.pi)
    snr_db = rng.uniform(18, 45)
    # the chest echo's own strength drifts (body angle, clothes) and swells a little with each breath
    lp = np.cumsum(rng.normal(0, 1, len(d))); lp = np.convolve(lp - np.convolve(lp, np.ones(fs * 30) / (fs * 30), 'same'), np.ones(fs * 2) / (fs * 2), 'same')
    lp = lp / (np.std(lp) + 1e-9) * rng.uniform(0.05, 0.25) + rng.uniform(-0.15, 0.15) * d / max(depth, 1e-3)
    Mt = M * np.exp(lp)
    tb = np.arange(rng.uniform(0, DT), dur, DT); tb = tb + rng.normal(0, 0.004, len(tb))
    tb = np.sort(np.clip(tb, 0, dur - 1e-3)); ib = np.minimum((tb * fs).astype(int), len(d) - 1)
    if travel:   # the phone itself moves, so every echo it hears shifts together (the person's, the still one and busy hands)
        pm, tilt, tmeta = travel_motion(seed, len(d), fs, dur); Mt = Mt * np.exp(tilt); turn = np.exp(1j * 4 * np.pi * pm[ib] / LAM)
    else: turn, tmeta = 1, None
    z = (present[ib] * Mt[ib] * np.exp(1j * (phi0 + 4 * np.pi * disp[ib] / LAM)) + S * np.exp(1j * th) + busy[ib]) * turn
    noise = (10 ** (-snr_db / 20)) * (rng.normal(size=len(tb)) + 1j * rng.normal(size=len(tb))) / np.sqrt(2)
    z = z + noise
    raw = np.unwrap(np.angle(z)) * K2MM; db = 20 * np.log10(np.abs(z) + 1e-9) - rng.uniform(22, 36)
    # truth each second: median breath period of breaths ending in the last 30 s (None when away / holding all the time)
    truth = []
    ends = np.array([s + T for s, T in breaths]); per = np.array([T for s, T in breaths])
    for e in range(int(dur)):
        m = (ends > e - 30) & (ends <= e)
        away = any(a <= e and e - 30 < b for a, b in aspans)
        truth.append(None if away or m.sum() < 3 else float(60 / np.median(per[m])))
    meta = dict(every=DT, seed=seed, r0=r0, r1=r1, cv=cv, depth=depth, S=S, snr=snr_db, talk=talk, moves=len(mspans), busy=len(bspans), away=aspans, holds=len(holds), travel=tmeta)
    return dict(t=tb.round(3).tolist(), raw=raw.round(4).tolist(), db=db.round(2).tolist(), truth=truth, meta=meta)

if __name__ == '__main__':
    # python3 gen.py syn 0 1000            normal sessions
    # python3 gen.py trav 7000 7200 --travel   the same kinds of people, but the phone moves near them (hand, train, car)
    # python3 gen.py fast 0 300 --every 0.04  beeps 25 a second (the app's fastest test option); default 0.32
    trav = '--travel' in sys.argv; args = [a for a in sys.argv if a != '--travel']
    if '--every' in args: i = args.index('--every'); DT = float(args[i + 1]); del args[i:i + 2]
    out = args[1]; a, b = int(args[2]), int(args[3]); os.makedirs(out, exist_ok=True)
    for s in range(a, b):
        json.dump(session(s, travel=trav), open(f'{out}/s{s:04d}.json', 'w'))
    print('wrote', b - a)
