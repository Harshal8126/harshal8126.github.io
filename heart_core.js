// Heartbeat from the continuous sonar sweep (experiment). DOM-free: used by heart.html and by the offline tests.
// Per beep (~94 a second) it keeps the chest echo's distance (from the echo's phase, in mm). Every half second it looks at the last 20 s:
//   breathing  = the slow part (0.1–0.7 Hz) – centimetres of chest travel would swamp the heart, so it is filtered away;
//   heart band = 0.9–6 Hz of the same distance: the small knock of each heartbeat on the chest wall (tenths of a mm);
//   heart rate = the beat-to-beat repeat of that band's energy (autocorrelation, 40–180 /min), with how clear it is (0–1);
//   beats      = the energy peaks, one per heartbeat; their spacing gives RR intervals and RMSSD (beat-to-beat variability).
// A rate that is a whole multiple of the breathing rate is flagged: it may be breathing that leaked through, not the heart.
// The continuous sweep's sidelobes put a fixed offset into every distance step (still things are still): the echo's value then wobbles
// on a small arc instead of turning around zero. Its distance is read around the centre of that arc (a circle fitted to the last 20 s).
(function (root) {
  const TAU = 2 * Math.PI;
  const med = a => { const b = Array.from(a).sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : 0.5 * (b[n / 2 - 1] + b[n / 2])) : NaN; };
  const mean = a => { let s = 0; for (const v of a) s += v; return a.length ? s / a.length : 0; };
  const std = a => { const m = mean(a); let s = 0; for (const v of a) s += (v - m) * (v - m); return Math.sqrt(s / Math.max(1, a.length)); };
  function movAvg(x, half) { const n = x.length, o = new Float64Array(n); let s = 0, a = 0, b = -1;
    for (let i = 0; i < n; i++) { const lo = Math.max(0, i - half), hi = Math.min(n - 1, i + half); while (b < hi) s += x[++b]; while (a < lo) s -= x[a++]; o[i] = s / (hi - lo + 1); } return o; }
  function detrend(x) { const n = x.length; if (n < 2) return Float64Array.from(x); let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += i; sy += x[i]; sxx += i * i; sxy += i * x[i]; } const b = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1), a = (sy - b * sx) / n;
    return Float64Array.from(x, (v, i) => v - a - b * i); }
  // second-order Butterworth sections (RBJ cookbook, Q = 1/√2), run forward and backward: no delay, so beat times line up with the audio
  function biquad(type, f, fs) { const w = TAU * f / fs, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al;
    const b = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
    return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: -2 * c / a0, a2: (1 - al) / a0 }; }
  function runBq(x, q) { const y = new Float64Array(x.length); let x1 = x[0], x2 = x[0], y1 = x[0] * (q.b0 + q.b1 + q.b2) / (1 + q.a1 + q.a2), y2 = y1;
    for (let i = 0; i < x.length; i++) { const v = q.b0 * x[i] + q.b1 * x1 + q.b2 * x2 - q.a1 * y1 - q.a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
  function filtfilt(x, qs) { let y = Float64Array.from(x); for (const q of qs) { y = runBq(y, q); y.reverse(); y = runBq(y, q); y.reverse(); } return y; }
  // normalised autocorrelation at lags lo…hi (samples); returns the peak lag (parabolic) and its value
  function acPeak(x, lo, hi, preferShort = 0.85) {
    const n = x.length, m = mean(x), v = Float64Array.from(x, q => q - m); let e0 = 0; for (const q of v) e0 += q * q; if (e0 <= 0 || hi >= n - 2) return null;
    const r = new Float64Array(hi + 2); for (let L = Math.max(1, lo - 1); L <= hi + 1; L++) { let s = 0; for (let i = 0; i + L < n; i++) s += v[i] * v[i + L]; r[L] = s / e0 * n / (n - L); }
    let best = -1, bL = -1; const pk = []; for (let L = lo; L <= hi; L++) if (r[L] > r[L - 1] && r[L] >= r[L + 1]) { pk.push(L); if (r[L] > best) { best = r[L]; bL = L; } }
    if (bL < 0) return null; const L0 = pk.find(L => r[L] >= preferShort * best) ?? bL;   // the shortest lag that is nearly as good: the beat, not two beats
    const den = r[L0 - 1] - 2 * r[L0] + r[L0 + 1], o = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (r[L0 - 1] - r[L0 + 1]) / den)) : 0;
    return { lag: L0 + o, r: r[L0] };
  }

  // least-squares circle through complex points (Kåsa): centre and radius; null when the arc is too short to place the centre
  function circleFit(re, im) {
    const n = re.length; if (n < 20) return null; let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += re[i]; my += im[i]; } mx /= n; my /= n;
    let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
    for (let i = 0; i < n; i++) { const u = re[i] - mx, v = im[i] - my; suu += u * u; svv += v * v; suv += u * v; suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u; }
    const det = suu * svv - suv * suv; if (Math.abs(det) < 1e-30) return null;
    const bu = 0.5 * (suuu + suvv), bv = 0.5 * (svvv + svuu), uc = (bu * svv - bv * suv) / det, vc = (bv * suu - bu * suv) / det, R = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
    const spread = Math.sqrt((suu + svv) / n); if (!(R < 30 * spread)) return null;   // a nearly straight trace: no reliable centre
    return { cr: mx + uc, ci: my + vc, R }; }

  class Heart {
    constructor(o) {
      this.every = o.every; this.fsB = 1 / o.every; this.k2mm = o.k2mm; this.kMin = o.kMin; this.kMax = o.kMax; this.winS = o.winS || 20;
      this.D = Math.max(1, Math.round(0.05 / o.every)); this.decHz = 1 / (this.D * o.every); this.nb = this.kMax - this.kMin + 1;   // decimated to ~20 a second: enough for the heart's main rhythm too
      this.acc = new Float64Array(2 * this.nb); this.accN = 0; this.dec = []; this.decT = [];   // 10 a second, every distance step: for choosing the chest echo
      this.k = null; this.score = 0; this.better = 0; this.pickT = -1e9; this.switchT = -1e9; this.events = []; this.cen = null;
      this.zr = []; this.zi = []; this.dt = [];   // the chosen echo's complex value, every beep
      this.beats = []; this.out = null; this.log = []; this.hint = null;
    }
    ev(t, text) { this.events.push({ t, text }); if (this.events.length > 300) this.events.shift(); }
    push(res) {
      const t = res.t, ok = !res.bad && !res.jolt && !res.phoneMoving;
      if (ok) { for (let j = 0; j < this.nb; j++) { this.acc[2 * j] += res.pr[this.kMin + j]; this.acc[2 * j + 1] += res.pi[this.kMin + j]; } this.accN++; }
      if (this.accN >= this.D) { this.dec.push(Float32Array.from(this.acc, v => v / this.accN)); this.decT.push(t); this.acc.fill(0); this.accN = 0;
        while (this.decT.length && this.decT[0] < t - 30) { this.dec.shift(); this.decT.shift(); } }
      if (this.k === null) return;
      if (!ok) { this.zr.push(NaN); this.zi.push(NaN); this.dt.push(t); }
      else { this.zr.push(res.pr[this.k]); this.zi.push(res.pi[this.k]); this.dt.push(t); }
      while (this.dt.length && this.dt[0] < t - 40) { this.zr.shift(); this.zi.shift(); this.dt.shift(); }
    }
    // the chest echo: the distance step whose distance swings most with a slow, smooth (breath-like) rhythm, well above its own jitter
    _pick(t) {
      const n = this.dec.length, W = Math.round(20 * this.decHz), hw = Math.round(0.5 * this.decHz); if (n < 0.6 * W) return;
      const from = Math.max(0, n - W), F = this.dec.slice(from), mags = new Float64Array(this.nb); let mx = 0;
      for (let j = 0; j < this.nb; j++) { let s = 0; for (const f of F) s += Math.hypot(f[2 * j], f[2 * j + 1]); mags[j] = s / F.length; mx = Math.max(mx, mags[j]); }
      const sc = new Float64Array(this.nb);
      for (let j = 0; j < this.nb; j++) {
        if (mags[j] < 0.03 * mx) continue;
        // how far the echo's complex value travels with a slow rhythm (any fixed offset cancels), against its beep-to-beep jitter
        const ur = Float64Array.from(F, f => f[2 * j]), ui = Float64Array.from(F, f => f[2 * j + 1]), sr = movAvg(ur, hw), si = movAvg(ui, hw);
        const mr = mean(sr), mi = mean(si); let ac = 0, nz = 0; for (let i = 0; i < F.length; i++) { ac += (sr[i] - mr) ** 2 + (si[i] - mi) ** 2; nz += (ur[i] - sr[i]) ** 2 + (ui[i] - si[i]) ** 2; }
        const sw = Math.sqrt(ac / F.length), nse = Math.sqrt(nz / F.length);
        sc[j] = sw > 3 * nse ? sw : 0;
        if (this.hint !== null && Math.abs(this.kMin + j - this.hint) <= 3) sc[j] *= 1.5;   // the sonar page also sees a breathing person here
      }
      for (let j = 0; j < Math.min(this.nb, 8); j++) sc[j] = 0;   // not the first ~3 cm above 15 cm: hands and the phone's own near field (8 Dec: a jump to 15 cm)
      let bj = -1; for (let j = 0; j < this.nb; j++) if (sc[j] > 0 && (bj < 0 || sc[j] > sc[bj])) bj = j;
      if (bj < 0) return;
      const cur = this.k === null ? 0 : sc[this.k - this.kMin], kNew = this.kMin + bj;
      if (this.k === null || (cur === 0 && t - this.switchT >= 10) || (Math.abs(kNew - this.k) > 1 && sc[bj] > 1.5 * cur && t - this.switchT >= 20 && ++this.better >= 3)) {   // 8 Dec: 4 switches in 2 min
        if (this.k !== kNew) { this.ev(t, `${this.k === null ? 'following' : 'now following'} the echo at ${this.distCm(kNew).toFixed(0)} cm`); this.k = kNew; this.zr = []; this.zi = []; this.dt = []; this.switchT = t; }   // beats found so far are kept
        this.better = 0;
      } else if (!(sc[bj] > 1.3 * cur)) this.better = 0;
      this.score = sc[this.k - this.kMin];
    }
    distCm(k) { return this.distOf ? this.distOf(k) : k; }
    // during a breath pause: every distance step's own heart rhythm (its complex value moves along a short line for such small movements:
    // the main direction of that scatter is the movement). The best one counts only if its neighbours agree – a single lucky step is noise.
    scanSpan(ta, tb) {
      const ii = []; for (let i = 0; i < this.decT.length; i++) if (this.decT[i] >= ta && this.decT[i] <= tb) ii.push(i);
      const fs = this.decHz; if (ii.length < 8 * fs) return null;
      const mags = new Float64Array(this.nb); let mx = 0; for (let j = 0; j < this.nb; j++) { let s = 0; for (const i of ii) s += Math.hypot(this.dec[i][2 * j], this.dec[i][2 * j + 1]); mags[j] = s / ii.length; mx = Math.max(mx, mags[j]); }
      const res = new Array(this.nb).fill(null);
      for (let j = 8; j < this.nb; j++) { if (mags[j] < 0.03 * mx) continue;
        const ur = ii.map(i => this.dec[i][2 * j]), ui = ii.map(i => this.dec[i][2 * j + 1]), mr = mean(ur), mi = mean(ui);
        let sxx = 0, syy = 0, sxy = 0; for (let n = 0; n < ur.length; n++) { const a = ur[n] - mr, b = ui[n] - mi; sxx += a * a; syy += b * b; sxy += a * b; }
        const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), c = Math.cos(th), sn = Math.sin(th), x = ur.map((v, n) => (v - mr) * c + (ui[n] - mi) * sn);
        const h = filtfilt(detrend(x), [biquad('hp', 0.7, fs), biquad('hp', 0.7, fs), biquad('lp', Math.min(4, 0.4 * fs), fs), biquad('lp', Math.min(4, 0.4 * fs), fs)]);
        const pk = acPeak(h, Math.round(0.4 * fs), Math.min(Math.round(1.5 * fs), h.length - 3)); if (pk) res[j] = { hr: 60 / (pk.lag / fs), r: pk.r }; }
      let best = null;
      for (let j = 8; j < this.nb; j++) { const q = res[j]; if (!q || q.r < 0.5) continue;
        const agree = [-3, -2, -1, 1, 2, 3].filter(d => res[j + d] && res[j + d].r >= 0.35 && Math.abs(res[j + d].hr / q.hr - 1) < 0.06).length;
        if (agree >= 3 && (!best || q.r > best.clear)) best = { k: this.kMin + j, distCm: this.distCm(this.kMin + j), hr: q.hr, clear: q.r, agree }; }
      return best;
    }
    // the heart rate over [ta, tb] alone (a breath pause: nothing to filter away), around the last fitted circle centre
    spanHr(ta, tb) {
      const ii = []; for (let i = 0; i < this.dt.length; i++) if (this.dt[i] >= ta && this.dt[i] <= tb && !isNaN(this.zr[i])) ii.push(i);
      const fs = this.fsB; if (ii.length < 6 * fs || !this.cen || this.cen.k !== this.k) return null;
      const x = new Float64Array(ii.length); let off = 0, pa = null;
      ii.forEach((i, n) => { const a = Math.atan2(this.zi[i] - this.cen.ci, this.zr[i] - this.cen.cr); if (pa !== null) { const da = a - pa; if (da > Math.PI) off -= TAU; else if (da < -Math.PI) off += TAU; } pa = a; x[n] = (a + off) * this.k2mm; });
      let best = null;
      for (const [lo, hi] of [[0.7, 6], [4, Math.min(15, 0.4 * fs)]]) { const h = filtfilt(detrend(x), [biquad('hp', lo, fs), biquad('hp', lo, fs), biquad('lp', hi, fs), biquad('lp', hi, fs)]);
        const e = movAvg(Float64Array.from(h, v => v * v), Math.round(0.06 * fs)), pk = acPeak(e, Math.round(0.333 * fs), Math.min(Math.round(1.5 * fs), e.length - 3));
        if (pk && (!best || pk.r > best.clear)) best = { hr: 60 / (pk.lag / fs), clear: Math.max(0, pk.r), band: `${lo}–${hi} Hz`, mm: std(x) }; }
      return best;
    }
    analyze(t) {
      if (t - this.pickT >= 2) { this.pickT = t; this._pick(t); }
      const o = { t, k: this.k, distCm: this.k === null ? null : this.distCm(this.k), breath: null, hr: null, clear: 0, harmonic: false, rmssd: null, beatHr: null, n: 0 };
      this.out = o; if (this.k === null) return o;
      // the last continuous stretch (short gaps under 0.3 s bridged), up to 20 s
      const N = this.zr.length, maxN = Math.round(this.winS * this.fsB); let i0 = N, gapRun = 0;
      for (let i = N - 1; i >= 0 && N - i <= maxN; i--) { if (isNaN(this.zr[i])) { if (++gapRun > 0.3 * this.fsB) break; } else { gapRun = 0; i0 = i; } }
      if (N - i0 < 10 * this.fsB) return o;
      const tt = this.dt.slice(i0), Zr = this.zr.slice(i0), Zi = this.zi.slice(i0), okR = [], okI = []; for (let i = 0; i < Zr.length; i++) if (!isNaN(Zr[i])) { okR.push(Zr[i]); okI.push(Zi[i]); }
      const cf = circleFit(okR, okI), cr = cf ? cf.cr : 0, ci = cf ? cf.ci : 0; o.arcR = cf ? cf.R : null; if (cf) this.cen = { cr, ci, k: this.k };
      const x = new Float64Array(Zr.length); let off = 0, pa = null, last = 0;
      for (let i = 0; i < Zr.length; i++) { if (isNaN(Zr[i])) { x[i] = last; continue; }
        const a = Math.atan2(Zi[i] - ci, Zr[i] - cr); if (pa !== null) { const da = a - pa; if (da > Math.PI) off -= TAU; else if (da < -Math.PI) off += TAU; } pa = a; x[i] = last = (a + off) * this.k2mm; }
      const fs = this.fsB;
      // breathing: smoothed, detrended; rate from the repeat 2–15 s
      const b = movAvg(detrend(x), Math.round(0.4 * fs)), D = Math.max(1, Math.round(fs / 10)), b10 = []; for (let i = 0; i < b.length; i += D) b10.push(b[i]);
      const bp = acPeak(b10, 20, Math.min(150, b10.length - 3), 0.9); if (bp && bp.r > 0.3) o.breath = 60 / (bp.lag * D / fs);
      // heart band, then its energy envelope (one smooth hump per beat, whatever the knock's shape or sign)
      // two heart bands: 0.9–6 Hz (the whole knock) and 4–15 Hz (its sharp part – breathing can't reach up there); the clearer one counts
      let h = null, e = null, hp = null;
      for (const [lo, hi] of [[0.9, 6], [4, Math.min(15, 0.4 * fs)]]) { const hh = filtfilt(x, [biquad('hp', lo, fs), biquad('hp', lo, fs), biquad('lp', hi, fs), biquad('lp', hi, fs)]);
        const ee = movAvg(Float64Array.from(hh, v => v * v), Math.round(0.06 * fs)), pk = acPeak(ee, Math.round(0.333 * fs), Math.round(1.5 * fs));
        if (!h || (pk && (!hp || pk.r > hp.r))) { h = hh; e = ee; hp = pk; o.band = `${lo}–${hi} Hz`; } }
      o.hBand = h; o.hT = tt; o.env = e; o.x = x;
      if (hp) { o.hr = 60 / (hp.lag / fs); o.clear = Math.max(0, hp.r); }
      // breathing that leaked through repeats once per breath as well as at its 'beat'; a heart that merely happens to beat ~5× per breath does not
      if (o.hr && o.breath) { const m = o.hr / o.breath, mi = Math.round(m), Lb = Math.round(60 / o.breath * fs);
        if (mi >= 2 && Math.abs(m - mi) / mi < 0.015 && Lb < e.length - 2) { const rb = acPeak(e, Math.round(0.9 * Lb), Math.round(1.1 * Lb), 1); if (rb && rb.r >= 0.95 * o.clear) o.harmonic = true; } }   // a note only – the number is still shown
      // beats: envelope peaks at least 0.6 of a beat apart and above 30% of the typical peak
      if (o.hr && o.clear >= 0.5) {   // weaker rhythms gave false beats in tests
        const T = 60 / o.hr * fs, pk = []; for (let i = 1; i < e.length - 1; i++) if (e[i] > e[i - 1] && e[i] >= e[i + 1]) pk.push(i);
        const top = med(pk.map(i => e[i]).sort((p, q) => q - p).slice(0, Math.max(3, Math.round(e.length / T)))), cand = pk.filter(i => e[i] > 0.3 * top);
        const sel = []; for (const i of cand.sort((p, q) => e[q] - e[p])) if (sel.every(j => Math.abs(j - i) > 0.6 * T)) sel.push(i);
        sel.sort((p, q) => p - q);
        // timing: line every beat up with the average beat shape of this window (the heart band itself, ±60 ms), not the rounded energy peak
        const pre = Math.round(0.15 * fs), post = Math.round(0.35 * fs), sh = Math.round(0.06 * fs), use = sel.filter(i => i - pre - sh >= 0 && i + post + sh < h.length);
        const tpl = new Float64Array(pre + post); for (const i of use) for (let j = -pre; j < post; j++) tpl[j + pre] += h[i + j] / use.length;
        const refine = i => { if (!(i - pre - sh >= 0 && i + post + sh < h.length) || use.length < 4) return i; let bl = 0, bv = -Infinity; const cs = [];
          for (let L = -sh; L <= sh; L++) { let c = 0; for (let j = -pre; j < post; j++) c += tpl[j + pre] * h[i + L + j]; cs.push(c); if (c > bv) { bv = c; bl = L; } }
          const q = bl + sh, den = q > 0 && q < cs.length - 1 ? cs[q - 1] - 2 * cs[q] + cs[q + 1] : 0; return i + bl + (den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (cs[q - 1] - cs[q + 1]) / den)) : 0); };
        for (const i0 of sel) { const fi = refine(i0), bt = tt[0] + fi / fs;
          if (bt > t - 1.0 || !isFinite(bt)) continue;   // too fresh: its hump may not be complete yet
          const prev = this.beats.length ? this.beats[this.beats.length - 1].t : -1e9;
          if (bt > prev + 0.6 * T / fs) this.beats.push({ t: bt, hr: o.hr }); }
        while (this.beats.length && this.beats[0].t < t - 120) this.beats.shift();
      }
      const B = this.beats.filter(q => q.t >= t - 60), rr = []; for (let i = 1; i < B.length; i++) rr.push(B[i].t - B[i - 1].t);
      const rrM = med(rr), ok = rr.map(v => v > 0.7 * rrM && v < 1.3 * rrM), dd = [];
      for (let i = 1; i < rr.length; i++) if (ok[i] && ok[i - 1]) dd.push(rr[i] - rr[i - 1]);
      const lim = Math.max(0.03, 4 * med(dd.map(Math.abs))); let s2 = 0, n2 = 0; for (const v of dd) if (Math.abs(v) <= lim) { s2 += v * v; n2++; }   // a missed or doubled beat is not variability
      o.n = B.length; if (rr.length >= 5) o.beatHr = 60 / rrM; if (n2 >= 5) o.rmssd = 1000 * Math.sqrt(s2 / n2);
      this.log.push({ t, k: this.k, distCm: o.distCm, breath: o.breath, hr: o.hr, clear: o.clear, harmonic: o.harmonic, rmssd: o.rmssd, beatHr: o.beatHr, n: o.n });
      if (this.log.length > 20000) this.log.shift();
      return o;
    }
  }
  const api = { Heart, filtfilt, biquad, acPeak, movAvg, detrend, circleFit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HeartCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
