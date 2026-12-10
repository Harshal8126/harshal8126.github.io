// Pulse check from the phone camera: a fingertip over the back camera with the torch on. Each heartbeat pushes blood into the fingertip,
// which soaks up a little more of the torch's red light – the frame's mean red dips once per beat (photoplethysmography, PPG).
// DOM-free: used by breathe.html (native camera frames from the app, or the browser camera) and by the offline tests.
//   push(tMs, red, green)  one camera frame: its time in ms and the mean red and green of the frame (0–255)
//   status()               live: finger on?, seconds of good signal so far, live heart rate, the last few seconds of pulse wave
//   result()               heart rate, RMSSD and SDNN (beat-to-beat variability, ms), how clean, each beat, breathing from the pulse
// Beat = the steepest rise of the pulse (the blood arriving); its time comes from lining the whole beat up with the average beat.
(function (root) {
  const TAU = 2 * Math.PI;
  const med = a => { const b = Array.from(a).sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : 0.5 * (b[n / 2 - 1] + b[n / 2])) : NaN; };
  const mean = a => { let s = 0; for (const v of a) s += v; return a.length ? s / a.length : 0; };
  function biquad(type, f, fs) { const w = TAU * f / fs, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
    const b = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
    return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: -2 * c / a0, a2: (1 - al) / a0 }; }
  function runBq(x, q) { const y = new Float64Array(x.length); let x1 = x[0], x2 = x[0], y1 = x[0] * (q.b0 + q.b1 + q.b2) / (1 + q.a1 + q.a2), y2 = y1;
    for (let i = 0; i < x.length; i++) { const v = q.b0 * x[i] + q.b1 * x1 + q.b2 * x2 - q.a1 * y1 - q.a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
  function filtfilt(x, qs) { let y = Float64Array.from(x); for (const q of qs) { y = runBq(y, q); y.reverse(); y = runBq(y, q); y.reverse(); } return y; }
  function movAvg(x, half) { const n = x.length, o = new Float64Array(n); let s = 0, a = 0, b = -1;
    for (let i = 0; i < n; i++) { const lo = Math.max(0, i - half), hi = Math.min(n - 1, i + half); while (b < hi) s += x[++b]; while (a < lo) s -= x[a++]; o[i] = s / (hi - lo + 1); } return o; }

  const FS = 60;   // the frames (≈30 a second, uneven) are put on an even 60 Hz grid
  const isFinger = (r, g) => r > 40 && g < 0.85 * r && r < 254.5;   // a lit fingertip: red, not black, not clipped white (10 Dec: a camera's white balance had already made it only ~0.72 green/red)

  // one continuous stretch of frames → even grid, pulse wave (up = more blood), its rise rate
  function wave(T, R) {
    const t0 = T[0], n = Math.floor((T[T.length - 1] - t0) / 1000 * FS) + 1; if (n < FS * 3) return null;
    const x = new Float64Array(n); let j = 0;
    for (let i = 0; i < n; i++) { const t = t0 + i * 1000 / FS; while (j < T.length - 2 && T[j + 1] < t) j++; const u = Math.max(0, Math.min(1, (t - T[j]) / Math.max(1e-6, T[j + 1] - T[j]))); x[i] = R[j] + u * (R[j + 1] - R[j]); }
    const base = movAvg(x, Math.round(0.75 * FS)), p = Float64Array.from(x, (v, i) => -(v / Math.max(1, base[i]) - 1));   // relative dip in red; slow exposure drift removed
    // orientation from 0.5–8 Hz (the beat's fast phase, ~0.1 s, needs the higher harmonics – at 4 Hz it became a symmetric bump);
    // beats are then timed on 0.5–5 Hz (less noise)
    const y8 = filtfilt(p, [biquad('hp', 0.5, FS), biquad('lp', 8, FS)]), d = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) d[i] = (y8[i + 1] - y8[i - 1]) * FS / 2;
    // which way is the beat? Each beat has a fast phase (the blood arriving, ~0.1 s) and a slow one: the steepest slopes belong to the fast
    // phase. Textbook: the light dips fast. A camera's own exposure/colour control can turn that round (10 Dec: the red rose fast and fell
    // slowly – read the wrong way up, the beats were timed on the slow phase: 41% clean, 103/min for ~100). Turn the wave so the fast phase rises.
    const U = [], D = []; for (let a = 0; a + FS <= n; a += FS / 2) { let mx = -Infinity, mn = Infinity; for (let i = a; i < a + FS; i++) { if (d[i] > mx) mx = d[i]; if (d[i] < mn) mn = d[i]; } U.push(mx); D.push(-mn); }
    const up = med(U), down = med(D);   // the steepest rise vs the steepest fall in each second, typical over the stretch (a few jolts can't decide it)
    const flipped = down > 1.15 * up, skew = up / Math.max(1e-30, down);   // skew > 1: the fast phase rises (as analysed)
    let y = filtfilt(p, [biquad('hp', 0.5, FS), biquad('lp', 5, FS), biquad('lp', 5, FS)]); if (flipped) y = y.map(v => -v);
    for (let i = 1; i < n - 1; i++) d[i] = (y[i + 1] - y[i - 1]) * FS / 2;
    // how clearly it repeats at a heart-like interval (0.33–1.5 s): picks the colour that carries the pulse, not just the bigger wiggle
    const step = 2, v = []; for (let i = 0; i < n; i += step) v.push(y[i]); const vm = v.reduce((a, q) => a + q, 0) / v.length; for (let i = 0; i < v.length; i++) v[i] -= vm;
    const e0 = v.reduce((a, q) => a + q * q, 0) || 1e-30; let rep = 0;
    for (let L = Math.round(0.33 * FS / step); L <= Math.min(Math.round(1.5 * FS / step), v.length >> 1); L++) { let sm = 0; for (let i = 0; i + L < v.length; i++) sm += v[i] * v[i + L]; rep = Math.max(rep, sm / e0); }
    return { t0, y, d, flipped, skew, rep };
  }
  // the clearer of the two colours: through the finger the torch's red usually carries the pulse; when the camera has balanced the colours
  // (10 Dec: green/red 0.72), green can carry twice as much. 'Clearer' = repeats more clearly at a heart-like interval.
  const bestWave = (T, R, G) => { const a = wave(T, R), b = G ? wave(T, G) : null; if (a) a.ch = 'red'; if (b) b.ch = 'green'; return !b || (a && a.rep >= b.rep) ? a : b; };
  // beats in one stretch: each heartbeat's steepest rise (local max of the slope, ≥ 0.33 s apart, tall enough against the last 3 s)
  function beatsIn(w) {
    const { t0, d } = w, n = d.length, out = [], gap = Math.round(0.33 * FS), half = Math.round(1.5 * FS);
    const hiA = []; for (let i = 0; i < n; i += Math.round(FS / 4)) { const s = []; for (let k = Math.max(0, i - half); k < Math.min(n, i + half); k++) s.push(d[k]); s.sort((a, b) => a - b); hiA.push(s[Math.floor(0.95 * (s.length - 1))]); }
    const hi = i => hiA[Math.min(hiA.length - 1, Math.round(i / Math.round(FS / 4)))];
    for (let i = Math.round(0.6 * FS); i < n - Math.round(0.6 * FS); i++) {
      if (!(d[i] > d[i - 1] && d[i] >= d[i + 1] && d[i] > 0.45 * hi(i))) continue;
      let top = true; for (let k = Math.max(1, i - gap); k <= Math.min(n - 2, i + gap); k++) if (d[k] > d[i]) { top = false; break; }
      if (!top) continue;
      out.push(i);
    }
    // timing from the whole rise, not one slope point: line each beat's rise up with the average rise (cross-correlation, then a parabola
    // between grid points) – synthetic pulses: interval error 8 ms vs 10–28 ms from the slope peak alone when the signal is noisy
    const a = Math.round(0.08 * FS), b = Math.round(0.12 * FS), L = a + b, sh = Math.round(0.1 * FS), ok = out.filter(i => i - a - sh >= 0 && i + b + sh < n), y = d;   // the rise itself (slope), 80 ms before to 120 ms after
    if (ok.length < 4) return [];
    const tpl = new Float64Array(L); for (const i of ok) for (let k = 0; k < L; k++) tpl[k] += y[i - a + k] / ok.length;
    let tm = 0; for (const v of tpl) tm += v / L; let tn = 0; for (let k = 0; k < L; k++) { tpl[k] -= tm; tn += tpl[k] * tpl[k]; } tn = Math.sqrt(tn);
    const res = [];
    for (const i of ok) {
      const c = new Float64Array(2 * sh + 1);
      for (let s = -sh; s <= sh; s++) { let sm = 0; for (let k = 0; k < L; k++) sm += y[i - a + k + s]; sm /= L; let num = 0, den = 0;
        for (let k = 0; k < L; k++) { const v = y[i - a + k + s] - sm; num += v * tpl[k]; den += v * v; } c[s + sh] = den > 0 ? num / (Math.sqrt(den) * tn) : 0; }
      let j = 0; for (let k = 1; k < c.length; k++) if (c[k] > c[j]) j = k;
      const den = j > 0 && j < c.length - 1 ? c[j - 1] - 2 * c[j] + c[j + 1] : 0, o = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (c[j - 1] - c[j + 1]) / den)) : 0;
      res.push({ t: t0 + (i + j - sh + o) * 1000 / FS, i: i + j - sh });
    }
    // shape check on the whole beat (250 ms before the rise to 450 ms after): r = how much this beat looks like the average beat (0–1).
    // A noisy finger gives misshapen 'beats' whose timing is off by tens of ms – they are left out of the variability.
    const A = Math.round(0.25 * FS), B = Math.round(0.45 * FS), M = A + B, wy = w.y, okW = res.filter(q => q.i - A >= 0 && q.i + B < n);
    const avg = new Float64Array(M); for (const q of okW) for (let k = 0; k < M; k++) avg[k] += wy[q.i - A + k] / Math.max(1, okW.length);
    const am = avg.reduce((x, v) => x + v, 0) / M; let an = 0; for (let k = 0; k < M; k++) { avg[k] -= am; an += avg[k] * avg[k]; } an = Math.sqrt(an);
    for (const q of res) { if (q.i - A < 0 || q.i + B >= n) { q.r = 0; continue; } let sm = 0; for (let k = 0; k < M; k++) sm += wy[q.i - A + k]; sm /= M; let num = 0, den = 0;
      for (let k = 0; k < M; k++) { const v = wy[q.i - A + k] - sm; num += v * avg[k]; den += v * v; } q.r = den > 0 && an > 0 ? num / (Math.sqrt(den) * an) : 0; }
    return res;
  }

  class Pulse {
    constructor(o = {}) { this.need = o.seconds ?? 40; this.settle = o.settle ?? 4; this.T = []; this.R = []; this.G = []; this.F = []; this.onSince = null; }
    push(tMs, r, g) {
      const f = isFinger(r, g), n = this.T.length; if (n && tMs <= this.T[n - 1]) return;
      this.T.push(tMs); this.R.push(r); this.G.push(g); this.F.push(f);
      if (f) { if (this.onSince === null) this.onSince = tMs; } else this.onSince = null;
    }
    // continuous finger-on stretches (a frame gap over 0.5 s or the finger off breaks a stretch), after the settling seconds
    stretches() {
      const out = []; let cur = null;
      for (let i = 0; i < this.T.length; i++) {
        const t = this.T[i]; if (!this.F[i] || (cur && t - cur.T[cur.T.length - 1] > 500)) { if (cur) out.push(cur); cur = null; if (!this.F[i]) continue; }
        if (!cur) cur = { start: t, T: [], R: [], G: [] };
        if (t - cur.start >= this.settle * 1000) { cur.T.push(t); cur.R.push(this.R[i]); cur.G.push(this.G[i]); }
      }
      if (cur) out.push(cur); return out.filter(s => s.T.length > 10);
    }
    goodSeconds() { return this.stretches().reduce((a, s) => a + (s.T[s.T.length - 1] - s.T[0]) / 1000, 0); }
    status() {
      const n = this.T.length, f = n ? this.F[n - 1] : false, r = n ? this.R[n - 1] : 0, g = n ? this.G[n - 1] : 0;
      const o = { finger: f, bright: r, clipped: r >= 254.5, dark: r < 40, notRed: r >= 40 && g >= 0.75 * r, good: this.goodSeconds(), need: this.need, settling: f && this.onSince !== null && n && this.T[n - 1] - this.onSince < this.settle * 1000 };
      o.done = o.good >= this.need;
      const S = this.stretches(), s = S[S.length - 1];
      if (s && f) { const k0 = Math.max(0, s.T.findIndex(t => t >= s.T[s.T.length - 1] - 12000)), w = bestWave(s.T.slice(k0), s.R.slice(k0), s.G.slice(k0));
        if (w) { const b = beatsIn(w).filter(q => q.r > 0.6).map(q => q.t), rr = []; for (let i = 1; i < b.length; i++) rr.push(b[i] - b[i - 1]); const m = med(rr.filter(v => v > 333 && v < 1500)); if (rr.length >= 4 && m) o.hr = 60000 / m;
          const k = Math.max(0, w.y.length - 5 * FS); o.wave = Array.from(w.y.slice(k)); o.waveBeats = b.filter(t => t >= w.t0 + k * 1000 / FS).map(t => (t - w.t0) / 1000 - k / FS); } }
      return o;
    }
    result() {
      const S = this.stretches(), beats = [], rr = [];   // rr: { t, ms, ok }
      const how = [];   // per stretch: which colour, and whether the wave was turned round
      for (const s of S) { const w = bestWave(s.T, s.R, s.G); if (!w) continue; how.push(w.ch + (w.flipped ? ' (turned)' : '')); const b = beatsIn(w);
        for (let i = 0; i < b.length; i++) { beats.push(b[i].t); if (i) rr.push({ t: b[i].t, ms: b[i].t - b[i - 1].t, shape: Math.min(b[i].r, b[i - 1].r) }); } }
      const good = this.goodSeconds(), o = { seconds: good, beats, rr, n: rr.length, how: how.join(' '), frames: this.T.map((t, i) => [t, this.R[i], this.G[i]]) };
      if (rr.length < 8) { o.quality = 'unclear'; return o; }
      // clean intervals: a plausible length and within 20% of the median of their neighbours (a missed or extra beat breaks that)
      for (let i = 0; i < rr.length; i++) { const nb = rr.slice(Math.max(0, i - 4), i + 5).map(q => q.ms), m = med(nb); rr[i].ok = rr[i].ms > 333 && rr[i].ms < 1500 && Math.abs(rr[i].ms - m) < 0.2 * m && rr[i].shape > 0.6; }   // both beats shaped like a beat (real beats vary more than synthetic ones: 0.6)
      // the heart settling: picking the phone up after a session raised the heart rate for the first seconds (10 Dec: 87→67/min over 6 s),
      // which isn't the resting variability. Leave out the intervals before the rate first stays within 8% of its typical value for 3 beats.
      { const m0 = med(rr.filter(q => q.ok).map(q => q.ms)); let i0 = 0;
        while (i0 + 2 < rr.length && !rr.slice(i0, i0 + 3).every(q => q.ok && Math.abs(q.ms - m0) < 0.08 * m0)) i0++;
        if (i0 + 2 >= rr.length) i0 = 0; for (let i = 0; i < i0; i++) rr[i].settling = true; if (i0) o.settledAfterS = (rr[i0].t - rr[0].t + rr[0].ms) / 1000; }
      const use = rr.filter(q => !q.settling), ok = use.filter(q => q.ok); o.clean = ok.length / Math.max(1, use.length);
      if (ok.length < 8) { o.quality = 'unclear'; return o; }
      o.hr = 60000 / med(ok.map(q => q.ms));
      const m = mean(ok.map(q => q.ms)); o.sdnn = Math.sqrt(mean(ok.map(q => (q.ms - m) ** 2)));
      const dd = []; for (let i = 1; i < rr.length; i++) if (rr[i].ok && rr[i - 1].ok && !rr[i - 1].settling && rr[i].t - rr[i].ms === rr[i - 1].t) dd.push(rr[i].ms - rr[i - 1].ms);
      if (dd.length >= 6) o.rmssd = Math.sqrt(mean(dd.map(v => v * v)));
      o.shape = med(rr.map(q => q.shape));   // typical match to the average beat: low = noisy pulse, the variability is then overstated
      o.quality = ok.length >= 20 && o.clean >= 0.8 && o.shape >= 0.8 ? 'good' : ok.length >= 12 && o.clean >= 0.5 ? 'rough' : 'unclear';
      // breathing from the pulse (experimental): the heart speeds up on each breath in and slows on each breath out, so the beat-to-beat
      // rate swings at the breathing rate. Rough over 40 s; kept to compare with the sonar.
      const tt = ok.map(q => q.t), hrs = ok.map(q => 60000 / q.ms);
      if (tt.length >= 20 && tt[tt.length - 1] - tt[0] > 25000) {
        const g = [], step = 250; for (let t = tt[0]; t <= tt[tt.length - 1]; t += step) { let j = 0; while (j < tt.length - 2 && tt[j + 1] < t) j++; const u = Math.max(0, Math.min(1, (t - tt[j]) / Math.max(1, tt[j + 1] - tt[j]))); g.push(hrs[j] + u * (hrs[j + 1] - hrs[j])); }
        const gm = mean(g), v = g.map(q => q - gm), e0 = v.reduce((a, q) => a + q * q, 0), lo = Math.round(2500 / step), hi = Math.min(Math.round(12000 / step), Math.floor(v.length / 2));
        let bL = -1, bR = 0.3; for (let L = lo; L <= hi; L++) { let s = 0; for (let i = 0; i + L < v.length; i++) s += v[i] * v[i + L]; const r = e0 > 0 ? s / e0 * v.length / (v.length - L) : 0;
          if (r > bR) { bR = r; bL = L; } }
        if (bL > 0) { o.breath = 60000 / (bL * step); o.breathClear = bR; }
        o.swing = Math.max(...g) - Math.min(...g);   // how far the heart rate swings, beats/min (bigger when relaxed and breathing slowly)
      }
      return o;
    }
  }
  const api = { Pulse, isFinger, wave, beatsIn, FS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PulseCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
