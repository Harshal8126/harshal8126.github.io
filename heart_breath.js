// Heart and breath together (22 Dec): one reading of 3–10 min with a fingertip on the back camera and the phone resting on the belly.
// DOM-free: used by breathe.html (the 'Heart and breath' tab and the pulse check) and by the offline tests in tools/heart-breath.
//   hands(frames)          the size of the fingertip pulse, piece by piece (blood flow to the finger) – how much it grew since the start, or why it can't be told
//   read(pulse, motion)    after a reading: breath rate and where it was read, the heart's swing with the breath, how long the heart was locked to
//                          the breath, breath age – each one null, with the reason, when the signal doesn't carry it
//   ladder(store)          the lock share added up over readings, on the scale of sleep
// Everything here was tried on public recordings first (tools/heart-breath/README.md): what a short reading can and can't tell is written there.
(function (root) {
  const PC = typeof module !== 'undefined' && module.exports ? require('./pulse_core.js') : root.PulseCore;
  const TAU = 2 * Math.PI, FS = 4;   // breath signals on an even 4 Hz grid
  const pct = (a, q) => { const b = Array.from(a).filter(Number.isFinite).sort((x, y) => x - y); if (!b.length) return NaN; const i = (b.length - 1) * q, l = Math.floor(i), h = Math.ceil(i); return b[l] + (b[h] - b[l]) * (i - l); };
  const med = a => pct(a, 0.5), mean = a => { let s = 0; for (const v of a) s += v; return a.length ? s / a.length : NaN; }, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function biquad(type, f, fs) { const w = TAU * f / fs, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al, b = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2]; return [b[0] / a0, b[1] / a0, b[2] / a0, -2 * c / a0, (1 - al) / a0]; }
  function run(x, q) { const y = new Float64Array(x.length); let x1 = x[0], x2 = x[0], y1 = x[0] * (q[0] + q[1] + q[2]) / (1 + q[3] + q[4]), y2 = y1; for (let i = 0; i < x.length; i++) { const v = q[0] * x[i] + q[1] * x1 + q[2] * x2 - q[3] * y1 - q[4] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
  function filtfilt(x, qs) { let y = Float64Array.from(x); for (const q of qs) { y = run(y, q); y.reverse(); y = run(y, q); y.reverse(); } return y; }
  function grid(T, V, t0, n, fs = FS) { const x = new Float64Array(n); let j = 0; for (let i = 0; i < n; i++) { const t = t0 + i / fs; while (j < T.length - 2 && T[j + 1] < t) j++; const u = clamp((t - T[j]) / Math.max(1e-9, T[j + 1] - T[j]), 0, 1); x[i] = V[j] + u * (V[j + 1] - V[j]); } return x; }
  function fft(re, im, inv) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let L = 2; L <= n; L <<= 1) { const a = (inv ? TAU : -TAU) / L, wr = Math.cos(a), wi = Math.sin(a), h = L >> 1; for (let i = 0; i < n; i += L) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const p = i + k, q = p + h, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; } }
  const clip = x => { const m = med(x), d = 5 * (med(Array.from(x, v => Math.abs(v - m))) || 1e-12); return x.map(v => clamp(v, m - d, m + d)); };

  // breath signal (4 Hz) → its phase in breaths (whole number = the top of the signal), its size, and its rate
  function phase(x) {
    const m = mean(x), y = filtfilt(x.map(v => v - m), [biquad('hp', 0.08, FS), biquad('lp', 0.6, FS)]); let n = 1; while (n < y.length) n <<= 1; const re = new Float64Array(n), im = new Float64Array(n); re.set(y);
    fft(re, im, false); for (let i = 1; i < n / 2; i++) { re[i] *= 2; im[i] *= 2; } for (let i = n / 2 + 1; i < n; i++) re[i] = im[i] = 0; fft(re, im, true);
    const p = new Float64Array(y.length); let prev = 0, off = 0; for (let i = 0; i < y.length; i++) { const v = Math.atan2(im[i], re[i]) / TAU; if (i) { if (v - prev < -0.5) off++; else if (v - prev > 0.5) off--; } prev = v; p[i] = v + off; }
    return { p, y, rate: 60 * FS * (p[p.length - 1] - p[0]) / (p.length - 1) };
  }
  // how much of the signal sits at one breathing rate (0–1), and that rate
  function clear(x) { const y = filtfilt(x.map(v => v - mean(x)), [biquad('hp', 0.1, FS), biquad('lp', 0.5, FS)]); let n = 1; while (n < 2 * y.length) n <<= 1; const re = new Float64Array(n), im = new Float64Array(n); y.forEach((v, i) => { re[i] = v * (0.5 - 0.5 * Math.cos(TAU * i / y.length)); }); fft(re, im, false);
    let k = 0, tot = 0, near = 0, pk = 0; const f = i => i * FS / n, P = i => re[i] ** 2 + im[i] ** 2; for (let i = 0; i < n / 2; i++) if (f(i) >= 0.08 && f(i) <= 0.5) { const v = P(i); tot += v; if (v > pk) { pk = v; k = i; } } for (let i = 0; i < n / 2; i++) if (f(i) >= 0.08 && f(i) <= 0.5 && Math.abs(f(i) - f(k)) < 0.03) near += P(i); return { c: tot ? near / tot : 0, rate: 60 * f(k) }; }
  // do two breath signals breathe together? 1 = the same breath at a fixed delay, 0 = unrelated
  function together(a, b) { let c = 0, s = 0, n = 0; for (let i = 8; i < Math.min(a.length, b.length) - 8; i++) { const d = TAU * (a[i] - b[i]); c += Math.cos(d); s += Math.sin(d); n++; } return n ? Math.hypot(c, s) / n : 0; }

  // the breath, looked at in up to four ways over [t0, t1] (s): the belly tilting the phone, the brightness through the finger, the size of each beat, and the heart's own swing (a witness only: the lock and
  // the swing are measured against the breath, so they can't use a breath taken from the heart's timing). A breath is read only when two ways breathe together.
  function breath(beats, frames, motion, t0, t1) {
    const n = Math.floor((t1 - t0) * FS), S = []; if (n < 60 * FS) return { ok: false, why: 'needs a minute of steady pulse' };
    const add = (name, x, timing) => { if (!x) return; const g = clip(x), P = phase(g), c = clear(g); S.push({ name, x: g, p: P.p, c: c.c, rate: c.rate, timing: !!timing }); };
    if (motion && motion.length) { const M = motion.filter(q => q[0] >= t0 - 1 && q[0] <= t1 + 1); if (M.length > 0.9 * n * 0.9) { const T = M.map(q => q[0]), Y = [1, 2, 3].map(k => clip(filtfilt(grid(T, M.map(q => q[k]), t0, n), [biquad('hp', 0.08, FS), biquad('lp', 0.6, FS)])));   // the direction gravity swings in as the belly rises and falls
      let v = [1, 1.1, 1.2]; const C = Y.map(a => Y.map(b => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; })); for (let k = 0; k < 40; k++) { const w = C.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]), d = Math.hypot(...w) || 1; v = w.map(q => q / d); } add('belly', Y[0].map((q, i) => v[0] * q + v[1] * Y[1][i] + v[2] * Y[2][i])); } }
    const F = frames.filter(q => q[0] >= t0 - 1 && q[0] <= t1 + 1), T = F.map(q => q[0]);
    if (F.length > 10 * (t1 - t0)) for (const [nm, k] of [['brightness', 1], ['brightness (green)', 2]]) { const g = grid(T, F.map(q => q[k]), t0, Math.floor((t1 - t0) * 30), 30), lp = filtfilt(g, [biquad('lp', 0.7, 30)]); add(nm, Float64Array.from({ length: n }, (_, i) => lp[Math.min(lp.length - 1, Math.round(i * 30 / FS))])); }
    const B = beats.filter(b => b.t >= t0 && b.t <= t1 && b.amp > 0); if (B.length > 0.5 * (t1 - t0)) add('beat size', grid(B.map(b => b.t), B.map(b => b.amp), t0, n));
    const R = beats.filter(b => b.t >= t0 && b.t <= t1 && b.ok); if (R.length > 0.5 * (t1 - t0)) add('heart', grid(R.map(b => b.t - b.ms / 2000), R.map(b => b.ms), t0, n), true);
    let best = null; for (const a of S) { if (a.timing) continue; let w = null; for (const b of S) { if (a === b || (a.name.startsWith('bright') && b.name.startsWith('bright'))) continue; const g = together(a.p, b.p); if (!w || g > w.g) w = { g, name: b.name }; } a.wit = w; const g = w ? w.g : 0, good = a.name === 'belly' ? a.c >= BELLY_C || g >= (n < 120 * FS ? G_SHORT : G_BELLY) : g >= G_PULSE, sc = (good ? 10 : 0) + (a.name === 'belly' ? 5 : 0) + g * (0.5 + a.c); if (!best || sc > best.sc) best = { ...a, sc, good }; }
    const all = S.map(s => ({ name: s.name, c: s.c, rate: s.rate, g: s.wit ? s.wit.g : null, by: s.wit ? s.wit.name : null }));
    if (!best || !best.good) return { ok: false, why: motion && motion.length ? 'the breath wasn’t clear enough to be sure of – rest the phone on your belly' : 'the breath can’t be read from the pulse alone here, and this phone gives no motion data', all, best: best && best.wit ? best.wit.g : null };
    const P = best.p; return { ok: true, name: best.name, by: best.wit ? best.wit.name : null, agree: best.wit ? best.wit.g : null, c: best.c, rate: 60 * FS * (P[n - 1] - P[0]) / (n - 1), t0, p: P, all };
  }
  // The belly's tilt counts as the breath when a second way breathes along with it (≥ 0.35: the same person's heart does in 77% of readings at a median of 0.52; another person's belly or a hand-held
  // phone's sway never passed 0.35 in 320 tries), or when it keeps one very clear rhythm. From the pulse alone two ways have to agree closely (≥ 0.7): on 53 intensive-care patients with a breathing
  // belt that was possible in 1 reading of 15 and right in 5 of 7 – so the phone belongs on the belly.
  const BELLY_C = 0.7, G_BELLY = 0.35, G_SHORT = 0.55, G_PULSE = 0.7;   // G_SHORT: for pieces under 2 min (the live view), where chance agreement runs higher

  // the heart's swing with the breath (respiratory sinus arrhythmia): the part of the beat-to-beat interval that follows the breath's phase, longest minus shortest, in ms
  function swing(R, B) {
    const at = t => { const u = clamp((t - B.t0) * FS, 0, B.p.length - 1.001), i = Math.floor(u); return B.p[i] + (u - i) * (B.p[i + 1] - B.p[i]); }, tE = B.t0 + B.p.length / FS, ok = R.filter(q => q.ok && q.t >= B.t0 && q.t <= tE); if (ok.length < 60) return null;
    const Z = ok.map(q => { let s = 0, k = 0; for (const z of ok) if (Math.abs(z.t - q.t) < 7.5) { s += z.ms; k++; } return [at(q.t - q.ms / 2000), q.ms - s / k]; }); let c = 0, s = 0;
    for (const z of Z) { c += z[1] * Math.cos(TAU * z[0]); s += z[1] * Math.sin(TAU * z[0]); } c *= 2 / Z.length; s *= 2 / Z.length; const res = mean(Z.map(z => (z[1] - c * Math.cos(TAU * z[0]) - s * Math.sin(TAU * z[0])) ** 2)), pp = 2 * Math.hypot(c, s), noise = 2 * Math.sqrt(2 * res / Z.length);
    return { pp, noise, ms: Math.sqrt(Math.max(1, pp * pp - noise * noise)), rr: med(ok.map(q => q.ms)), n: ok.length };
  }

  // Breath age (playful): with age the breath moves the heart less. It is the age at which a typical person's breath moves the heart as much as yours – the median curve of 372 healthy
  // people of 18–92 lying at rest (Autonomic Aging, PhysioNet, ODbL), the breath's pace and the pulse allowed for (a slow breath and a slow pulse swing it more). Checked on 40 others
  // (Fantasia): people of 21–34 read 32 in the middle, people of 68–85 read 62 (the curve is flat from there). A typical miss is 9 years, three in four within 15; the same person
  // reads within about 4 years from one time to the next. Only for a breath of its own at 9–22 a minute.
  const AGE0 = 18, AGE1 = 62, ageCurve = a => 4.4965 - 0.0332 * (a - 20) - 0.0027 * Math.max(0, a - 32);   // ln ms at 15 breaths and 67 beats a minute
  function age(sw, rate) {
    if (!sw) return { years: null, why: 'too few clean heartbeats' }; if (rate < 9 || rate > 22) return { years: null, why: `your breath ran at ${rate.toFixed(0)} a minute – the age scale only covers an unguided breath of 9–22` };
    const adj = 0.4864 * Math.log(rate / 15) - 2.2979 * Math.log(clamp(sw.rr, 550, 1300) / 900), inv = ms => { const y = Math.log(Math.max(1, ms)) + adj; if (y >= ageCurve(AGE0)) return AGE0; if (y <= ageCurve(AGE1)) return AGE1; let lo = AGE0, hi = AGE1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (ageCurve(m) > y) lo = m; else hi = m; } return Math.round(lo); };
    let years; if (sw.pp >= 1.5 * sw.noise) years = inv(sw.ms); else if (inv(sw.pp + sw.noise) >= AGE1) years = AGE1; else return { years: null, why: 'the heart’s swing with the breath was lost in the noise' };
    return { years, text: years <= 19 ? 'under 20' : years >= AGE1 ? 'over 60' : `about ${years}` };
  }

  // Heart–breath lock, as Bartsch et al. 2012 count it (PNAS; n beats in m breaths, m ≤ 3): the beats keep the same places inside the breath – each place's spread under 1/4.8 of the space
  // between two beats, over 30 s – for at least 30 s on end. 4.8 (theirs is 5) makes 40 healthy people awake average 4.7%, their 'awake' figure.
  const DEL = 4.8, WIN = 30, HOLD = 30, RATIOS = []; for (let m = 1; m <= 3; m++) for (let n = 2; n <= 12 * m; n++) { const g = (a, b) => b ? g(b, a % b) : a; if (g(n, m) === 1) RATIOS.push([n, m]); }
  function lock(T, B) {
    const t = [], P = []; for (const q of T) { const u = (q - B.t0) * FS, i = Math.floor(u); if (i < 0 || i >= B.p.length - 1) continue; t.push(q); P.push(B.p[i] + (u - i) * (B.p[i + 1] - B.p[i])); }
    const N = t.length, best = new Array(N).fill(null); if (N < 30) return { onS: 0, allS: 0, spans: [], now: null };
    for (const [n, m] of RATIOS) {
      const r0 = (N - 1) / Math.max(1e-6, P[N - 1] - P[0]) / (n / m); if (r0 < 0.6 || r0 > 1.6) continue;   // nowhere near this many beats a breath
      const c = P.map(p => Math.cos(TAU * n * p / m)), s = P.map(p => Math.sin(TAU * n * p / m)), sd = new Float64Array(N).fill(9), C = new Float64Array(n), S = new Float64Array(n), Q = new Int32Array(n); let a = 0, b = 0;
      for (let k = 0; k < N; k++) { while (b < N && t[b] <= t[k] + WIN / 2) { const j = b % n; C[j] += c[b]; S[j] += s[b]; Q[j]++; b++; } while (t[a] < t[k] - WIN / 2) { const j = a % n; C[j] -= c[a]; S[j] -= s[a]; Q[j]--; a++; }
        if (t[b - 1] - t[a] < 0.8 * WIN || Math.abs((b - 1 - a) / Math.max(1e-6, P[b - 1] - P[a]) / (n / m) - 1) > 0.15) continue;
        let v = 0, q = 0; for (let j = 0; j < n; j++) if (Q[j] >= 2) { const R = Math.min(1, Math.hypot(C[j], S[j]) / Q[j]); v += Q[j] * (Q[j] / (Q[j] - 1)) * -2 * Math.log(Math.max(1e-9, R)); q += Q[j]; } if (q >= 6) sd[k] = Math.sqrt(v / q) / TAU; }
      for (let k = 0; k < N;) { if (sd[k] >= 1 / DEL) { k++; continue; } let e = k; while (e + 1 < N && sd[e + 1] < 1 / DEL && t[e + 1] - t[e] < 3) e++; if (t[e] - t[k] >= HOLD) for (let i = k; i <= e; i++) if (!best[i] || sd[i] < best[i].sd) best[i] = { n, m, sd: sd[i] }; k = e + 1; }
    }
    let onS = 0, allS = 0; const spans = []; for (let k = 1; k < N; k++) { const d = t[k] - t[k - 1]; if (d > 3) continue; allS += d; if (!best[k]) continue; onS += d; const L = spans[spans.length - 1], w = `${best[k].n}:${best[k].m}`; if (L && t[k] - L.t1 < 3) { L.t1 = t[k]; L.w[w] = (L.w[w] || 0) + d; } else spans.push({ t0: t[k - 1], t1: t[k], w: { [w]: d } }); }
    for (const L of spans) L.ratio = Object.entries(L.w).sort((x, y) => y[1] - x[1])[0][0];
    return { onS, allS, spans };
  }
  // what the same two rhythms give when they can't know of each other: the breath moved along by 40 s and more inside the reading
  function chance(T, B) { const N = B.p.length, w = B.p[N - 1] - B.p[0], L = N / FS, o = []; for (let q = 40; q <= L - 40; q += 20) { const p = new Float64Array(N); for (let j = 0; j < N; j++) { const i = j + q * FS; p[j] = i < N ? B.p[i] : B.p[i - N] + w; } const k = lock(T, { t0: B.t0, p }); if (k.allS) o.push(k.onS / k.allS); } return o.length ? mean(o) : null; }

  // ---- fingertip pulse size ----
  // Letting go opens the small vessels of the fingers: more blood per beat, a bigger pulse. Size = the average beat, top to bottom, as a share of the brightness, over 15 s.
  // Light, exposure and pressure change it too, so a change only counts when (a) the brightness of both colours stayed within 6% of the start (pressing, sliding or a light change moves it),
  // (b) red and green grew alike (within 1.5×), (c) the beats look like beats. 22 people sitting still wandered by about 13% in 3 min, so under 25% is 'steady'.
  function piece(F, a, b) {
    const S = F.filter(q => q[0] >= a && q[0] < b); if (S.length < 10 * (b - a)) return null; const T = S.map(q => 1000 * q[0]), o = { t: (a + b) / 2 };
    for (const [k, nm] of [[1, 'red'], [2, 'green']]) { const w = PC.wave(T, S.map(q => q[k])); if (!w) return null; const bs = PC.beatsIn(w).filter(q => q.r > 0.6); if (bs.length < Math.max(5, 0.45 * (b - a))) { o[nm] = null; continue; }
      const A = Math.round(0.25 * PC.FS), L = Math.round(0.7 * PC.FS), avg = new Float64Array(L); let c = 0; for (const q of bs) { if (q.i - A < 0 || q.i - A + L > w.y.length) continue; for (let i = 0; i < L; i++) avg[i] += w.y[q.i - A + i]; c++; } if (c < 4) { o[nm] = null; continue; }
      o[nm] = { size: (Math.max(...avg) - Math.min(...avg)) / c, dc: med(S.map(q => q[k])), r: med(bs.map(q => q.r)), n: c }; }
    return o;
  }
  const HANDS = { dc: 0.06, both: 1.5, up: 1.25, down: 0.8 };
  function compare(A, B, light) {   // A, B: lists of pieces → how much the pulse grew, or why it can't be told
    const g = (L, k, f) => med(L.map(o => o && o[k] ? o[k][f] : NaN)), r = {}; if (light) return { x: null, why: 'the camera light differed' };
    for (const k of ['red', 'green']) { r[k] = g(B, k, 'size') / g(A, k, 'size'); r[k + 'Dc'] = g(B, k, 'dc') / g(A, k, 'dc') - 1; }
    if (!isFinite(r.red) || !isFinite(r.green)) return { ...r, x: null, why: 'the pulse was too faint' };
    if (Math.max(Math.abs(r.redDc), Math.abs(r.greenDc)) > HANDS.dc) return { ...r, x: null, why: 'your finger pressed or sat differently, or the light changed' };
    if (Math.abs(Math.log(r.red / r.green)) > Math.log(HANDS.both)) return { ...r, x: null, why: 'red and green light disagreed' };
    const x = Math.sqrt(r.red * r.green); return { ...r, x, word: x >= HANDS.up ? 'opening' : x <= HANDS.down ? 'closing' : 'steady' };
  }
  // frames [[s, red, green], …] of one unbroken touch → the pieces every 5 s and the change since the first 45 s
  function hands(F, o = {}) {
    if (!F.length) return { pieces: [], x: null, why: 'no finger' }; const t0 = F[0][0], t1 = F[F.length - 1][0], pieces = o.pieces || [];
    for (let a = pieces.length ? pieces[pieces.length - 1].t - 7.5 + 5 : t0; a + 15 <= t1 + 0.05; a += 5) pieces.push(piece(F.filter(q => q[0] >= a - 0.1 && q[0] < a + 15.1), a, a + 15) || { t: a + 7.5, red: null, green: null });
    const A = pieces.filter(p => p.t < t0 + 45 - 7), B = pieces.filter(p => p.t > t1 - (o.live ? 25 : 45) + 7); if (t1 - t0 < (o.live ? 60 : 90)) return { pieces, x: null, why: 'needs a minute and a half' };
    const c = compare(A, B); c.pieces = pieces; c.series = pieces.map(p => { const q = compare(A, [p]); return { t: p.t, x: q.x }; }); return c;
  }

  // the longest unbroken touch in a PulseCore.Pulse: frames in s, beats with their interval, whether it is clean, and their size
  function prepare(P, res) {
    const S = P.stretches().sort((a, b) => (b.T[b.T.length - 1] - b.T[0]) - (a.T[a.T.length - 1] - a.T[0]))[0]; if (!S) return null; const F = S.T.map((t, i) => [t / 1000, S.R[i], S.G[i]]), t0 = F[0][0], t1 = F[F.length - 1][0];
    const w = [PC.wave(S.T, S.R), PC.wave(S.T, S.G)].filter(Boolean).sort((a, b) => b.rep - a.rep)[0], beats = []; if (!w) return null;
    const bs = PC.beatsIn(w); bs.forEach((q, i) => { let hi = -Infinity, lo = Infinity; for (let k = Math.max(0, q.i - 15); k < Math.min(w.y.length, q.i + 27); k++) { hi = Math.max(hi, w.y[k]); lo = Math.min(lo, w.y[k]); } beats.push({ t: q.t / 1000, ms: i ? q.t - bs[i - 1].t : NaN, r: q.r, r0: i ? bs[i - 1].r : 0, amp: q.r > 0.5 ? hi - lo : 0 }); });
    for (let i = 0; i < beats.length; i++) { const m = med(beats.slice(Math.max(1, i - 4), i + 5).map(q => q.ms)), q = beats[i]; q.ok = q.ms > 333 && q.ms < 1800 && Math.abs(q.ms - m) < 0.2 * m && Math.min(q.r, q.r0) > 0.6; }
    return { F, t0, t1, beats };
  }
  function read(P, motion) {
    const Q = prepare(P); if (!Q || Q.t1 - Q.t0 < 60) return { ok: false, why: 'needs a minute of steady touch' };
    const rr = Q.beats.slice(1), clean = rr.filter(q => q.ok).length / Math.max(1, rr.length), o = { ok: true, seconds: Q.t1 - Q.t0, clean, hr: 60000 / med(rr.filter(q => q.ok).map(q => q.ms)), hands: hands(Q.F), beats: Q.beats, t0: Q.t0 };
    if (clean < 0.8 || rr.length < 60) { o.heartWhy = 'too many beats weren’t clean'; return o; }
    // the breath and the heart's swing are read in pieces of 3 min (the scale was made on 3 min); shorter readings use what there is
    const L = Q.t1 - Q.t0, k = Math.max(1, Math.floor(L / 175)), W = []; for (let i = 0; i < k; i++) { const a = Q.t0 + i * L / k, b = a + L / k, B = breath(Q.beats, Q.F, motion, a, b); W.push({ a, b, B, sw: B.ok ? swing(Q.beats, B) : null }); }
    const G = W.filter(q => q.B.ok); o.breaths = W.map(q => q.B); if (!G.length) { o.breathWhy = W[0].B.why; return o; }
    o.rate = med(G.map(q => q.B.rate)); o.rates = W.map(q => q.B.ok ? q.B.rate : null); o.from = G[0].B.name; o.by = G[0].B.by; o.agree = med(G.map(q => q.B.agree)); o.perBreath = o.hr / o.rate;
    const A = G.filter(q => q.b - q.a >= 150).map(q => ({ ...age(q.sw, q.B.rate), sw: q.sw })), ys = A.filter(q => q.years !== null); o.swing = G[0].sw; o.age = !A.length ? { years: null, why: 'needs 3 minutes' } : ys.length ? (y => ({ years: y, text: y <= 19 ? 'under 20' : y >= AGE1 ? 'over 60' : `about ${y}`, n: ys.length }))(Math.round(med(ys.map(q => q.years)))) : A[0];
    let on = 0, all = 0, ch = 0; const spans = []; for (const q of G) { const T = Q.beats.filter(z => z.t >= q.a && z.t <= q.b && z.r > 0.5).map(z => z.t), l = lock(T, q.B), c = chance(T, q.B); on += l.onS; all += l.allS; ch += (c || 0) * l.allS; spans.push(...l.spans); }
    o.lock = { onS: on, allS: all, chance: all ? ch / all : null, spans }; return o;
  }

  // ---- the sleep ladder: share of the time the heart is locked to the breath (Bartsch 2012, 189 healthy sleepers) ----
  const RUNGS = [{ k: 'dream sleep', p: 0.031 }, { k: 'awake', p: 0.048 }, { k: 'light sleep', p: 0.085 }, { k: 'deep sleep', p: 0.128 }], LADDER_S = 1800;
  // One 3 min reading says almost nothing: 85% of them hold no lock at all awake, and 67% even in deep sleep. So the readings of the last 60 days are added up; a rung shows from 30 min on, with how far off it could be
  // (locks come in spells of about 45 s, so 30 min are only some 40 independent looks).
  function ladder(R) {
    const all = R.reduce((a, r) => a + (r.allS || 0), 0), on = R.reduce((a, r) => a + (r.onS || 0), 0), ch = R.reduce((a, r) => a + (r.chance || 0) * (r.allS || 0), 0) / Math.max(1, all), o = { allS: all, onS: on, needS: LADDER_S, ready: all >= LADDER_S, chance: ch, n: R.length }; if (!all) return o;
    const p = on / all, n = Math.max(1, all / 45), z = 1.28, d = 1 + z * z / n, m = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; o.share = p; o.lo = Math.max(0, m - h); o.hi = m + h;
    const near = q => RUNGS.slice().sort((a, b) => Math.abs(Math.log((q + 0.005) / (a.p + 0.005))) - Math.abs(Math.log((q + 0.005) / (b.p + 0.005))))[0].k; o.rung = near(p); o.from = near(o.lo); o.to = near(o.hi); o.byChance = p <= 1.3 * ch; o.conscious = o.lo > 0.048 && p >= 0.106; return o;
  }
  const api = { FS, med, mean, grid, phase, clear, together, breath, swing, age, lock, chance, piece, compare, hands, prepare, read, ladder, RUNGS, LADDER_S, HANDS, filtfilt, biquad };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HeartBreath = api;
})(typeof window !== 'undefined' ? window : globalThis);
