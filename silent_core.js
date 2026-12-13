// Silent calm: the logic behind silent.html, DOM-free (also run by the offline test).
//   Restless   – from the phone's motion, each second is still, a fidget (a small move) or big (walking, the phone carried).
//                Each minute counts its fidget seconds. When the last 2 minutes are both well above your own usual
//                (the median of up to 30 earlier minutes), calm starts by itself – no question, no tap. (Yoga Sutra 1.31:
//                restless limbs and uneven breath go with a scattered mind.)
//   plan(hr)   – the calm itself, about 4.6 min, no sound:
//                1. slow heartbeat: a lub-dub buzz at 80% of your resting pulse (40–65 a minute) for 3 min, with the screen
//                   edges glowing at a breathing pace that slows from 10 to 6 a minute (doppel trial, Azevedo et al. 2017).
//                2. long breath-out: 4 s glow up, then a buzz that fades through the breath-out, which grows from 4 to 6 s,
//                   then 1.5 s still (Yoga Sutra 1.34: breathing out and holding).
//                3. the glow fades away.
(function (root) {
  const med = a => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : 0.5 * (b[n / 2 - 1] + b[n / 2])) : NaN; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const CFG = {
    rotMove: 2.5, accMove: 0.25,   // any movement of the phone (same as Breathe): rotation °/s, acceleration m/s²
    accBig: 1.2, rotBig: 60,       // a second this busy on average is walking or the phone being carried – not fidgeting
    bigMin: 20,                    // a minute with this many big seconds is left out (walking about)
    hist: 30, needHist: 8,         // usual = median of up to 30 earlier minutes; at least 8 before anything starts
    floor: 15, ratio: 1.8,         // both of the last 2 minutes need this many fidget seconds and 1.8 × the usual
    coolMin: 20,                   // at least 20 minutes between two calms
    minSec: 45,                    // a minute needs this many seconds of sensor data to count
  };

  // one second of motion: means and peaks of rotation (°/s) and acceleration without gravity (m/s²)
  function kind(s) {
    if (!s || !s.avail) return 'none';
    if (s.accMean > CFG.accBig || s.rotMean > CFG.rotBig) return 'big';
    if (s.rotMax > CFG.rotMove || s.accMax > CFG.accMove) return 'fidget';
    return 'still';
  }

  class Restless {
    constructor(o = {}) { this.mins = o.mins || []; this.cur = null; this.lastCalm = o.lastCalm ?? -Infinity; this.sec = []; }
    // tS: seconds (any clock), k: kind()
    push(tS, k) {
      const m = Math.floor(tS / 60);
      if (this.cur && this.cur.m !== m) { this.close(); }
      if (!this.cur) this.cur = { m, fid: 0, big: 0, n: 0 };
      if (k !== 'none') { this.cur.n++; if (k === 'fidget') this.cur.fid++; else if (k === 'big') this.cur.big++; }
      this.sec.push([tS, k]); while (this.sec.length && this.sec[0][0] < tS - 60) this.sec.shift();
    }
    close() {
      const c = this.cur; this.cur = null; if (!c) return null;
      const rec = { m: c.m, fid: c.fid, big: c.big, n: c.n, use: c.n >= CFG.minSec && c.big < CFG.bigMin };
      this.mins.push(rec); if (this.mins.length > 600) this.mins.shift(); return rec;
    }
    level() { return this.sec.filter(q => q[1] === 'fidget').length; }   // fidget seconds in the last minute (live)
    usual(beforeM) { const U = this.mins.filter(q => q.use && q.m < beforeM).slice(-CFG.hist).map(q => q.fid); return U.length >= CFG.needHist ? med(U) : null; }
    // after each closed minute: should calm start now? nowS in the same clock as push()
    check(nowS) {
      const n = this.mins.length; if (n < 2) return { go: false, why: 'learning' };
      const a = this.mins[n - 2], b = this.mins[n - 1];
      if (b.m !== a.m + 1 || !a.use || !b.use) return { go: false, why: 'moving or no data' };
      const base = this.usual(a.m); if (base === null) return { go: false, why: 'learning your usual' };
      const need = Math.max(CFG.floor, CFG.ratio * base);
      if (nowS - this.lastCalm < CFG.coolMin * 60) return { go: false, why: 'resting after a calm', base, need };
      const go = a.fid >= need && b.fid >= need;
      return { go, why: go ? 'restless' : 'steady', base, need, last: [a.fid, b.fid] };
    }
  }

  // ---------- the calm ----------
  const HEART_S = 180, IN_S = 4, HOLD_S = 1.5, OUT0 = 4, OUT1 = 6, EXH_BREATHS = 9, FADE_S = 10, R0 = 10, R1 = 6;
  function beatRate(hr) { return clamp(Math.round(0.8 * (hr || 70)), 40, 65); }   // per minute
  function plan(hr) {
    const rate = beatRate(hr), beats = [];
    for (let t = 1; t < HEART_S; t += 60 / rate) beats.push(+t.toFixed(3));
    const breaths = []; let t = HEART_S;
    for (let k = 0; k < EXH_BREATHS; k++) { const out = Math.min(OUT1, OUT0 + 0.5 * Math.floor(k / 2)); breaths.push({ t, in: IN_S, out, hold: HOLD_S }); t += IN_S + out + HOLD_S; }
    return { rate, beats, breaths, exhaleEnd: t, len: t + FADE_S };
  }
  // the glow 0–1 at time t (s from the start)
  function glow(P, t) {
    if (t < 0 || t >= P.len) return 0;
    if (t < HEART_S) {   // breathing pace slowing from R0 to R1 a minute; phase = ∫ rate
      const ph = (R0 * t + (R1 - R0) * t * t / (2 * HEART_S)) / 60, g = 0.5 - 0.5 * Math.cos(2 * Math.PI * ph);
      const lead = Math.min(1, t / 8); return 0.15 + 0.85 * g * lead;
    }
    if (t < P.exhaleEnd) {
      const b = P.breaths.find(q => t >= q.t && t < q.t + q.in + q.out + q.hold); if (!b) return 0.15; const u = t - b.t;
      if (u < b.in) return 0.15 + 0.85 * (0.5 - 0.5 * Math.cos(Math.PI * u / b.in));
      if (u < b.in + b.out) return 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(Math.PI * (u - b.in) / b.out));
      return 0.15;
    }
    return 0.15 * (1 - (t - P.exhaleEnd) / FADE_S);
  }
  // vibration patterns (ms, on/off/on…) for navigator.vibrate
  const LUBDUB = [45, 110, 30];
  function fadeBuzz(sec) {   // 10 pulses a second, each shorter than the last: a buzz that fades away
    const n = Math.round(sec * 10), p = []; for (let i = 0; i < n; i++) { const on = Math.round(40 - 34 * i / Math.max(1, n - 1)); p.push(on, 100 - on); } p.pop(); return p;
  }
  // what to buzz between t0 and t1 (s): [{t, pattern}]
  function buzzes(P, t0, t1) {
    const out = [];
    for (const b of P.beats) if (b >= t0 && b < t1) out.push({ t: b, pattern: LUBDUB, kind: 'beat' });
    for (const b of P.breaths) { const s = b.t + b.in; if (s >= t0 && s < t1) out.push({ t: s, pattern: fadeBuzz(b.out), kind: 'out' }); }
    return out;
  }
  function phase(P, t) { return t < HEART_S ? 'heartbeat' : t < P.exhaleEnd ? 'breath-out' : t < P.len ? 'fade' : 'done'; }

  const api = { CFG, kind, Restless, plan, glow, buzzes, fadeBuzz, beatRate, phase, LUBDUB, med };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SilentCore = api;
})(this);
