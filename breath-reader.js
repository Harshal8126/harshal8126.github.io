// breath-reader.js – Breathe: a second reader of the breathing pace (test: shown and logged, nothing in the sound reads it), 22 Dec 2026.
// It learned from 2,500 pieces of real breathing, out of open nights (PhysioNet Challenge 2018, ODC-By 1.0) and open recordings of people awake, played through this
// page's own coach with noise recorded by the sonar. Twice a second it takes what the coach holds (the breath curve and the echo strength, 4 values
// a second) and keeps its own memory of the breathing so far, instead of looking at the last 32 s afresh each time as the first model does.
// Made and tested: tools/breath-reader/README.md
const BreathReader = (() => {
  const dec = s => { const b = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary'), a = new Int8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = (b.charCodeAt(i) << 24) >> 24; return a; };
  const mat = l => { const q = dec(l.w), W = new Float32Array(q.length); for (let j = 0; j < l.o; j++) for (let i = 0; i < l.i; i++) W[j * l.i + i] = q[j * l.i + i] * l.s[j]; return { W, b: Float32Array.from(l.b), i: l.i, o: l.o }; };
  const mul = (M, x, y) => { for (let j = 0; j < M.o; j++) { let s = M.b[j]; const k = j * M.i; for (let i = 0; i < M.i; i++) s += M.W[k + i] * x[i]; y[j] = s; } return y; };
  const sig = v => 1 / (1 + Math.exp(-v)), clip = (v, a, b) => v < a ? a : v > b ? b : v;
  const A1 = 1 - Math.exp(-0.25 / 20), A2 = 1 - Math.exp(-0.25 / 8);
  class Net {   // one GRU layer: input → tanh → memory → answers
    constructor(J) { this.J = J; this.h = J.h; this.inp = mat(J.inp); this.ih = mat(J.ih); this.hh = mat(J.hh); this.out = {}; for (const k in J.out) this.out[k] = mat(J.out[k]); this.reset(); }
    reset() { const h = this.h; this.H = new Float32Array(h); this.a = new Float32Array(h); this.x = new Float32Array(3 * h); this.y = new Float32Array(3 * h); }
    step(v) { const h = this.h, H = this.H; mul(this.inp, v, this.a); for (let i = 0; i < h; i++) this.a[i] = Math.tanh(this.a[i]); mul(this.ih, this.a, this.x); mul(this.hh, H, this.y);
      for (let i = 0; i < h; i++) { const r = sig(this.x[i] + this.y[i]), z = sig(this.x[h + i] + this.y[h + i]), n = Math.tanh(this.x[2 * h + i] + r * this.y[2 * h + i]); H[i] = (1 - z) * n + z * H[i]; } }
    ask(k) { const M = this.out[k]; return mul(M, this.H, new Float32Array(M.o)); }
  }
  const soft = z => { let m = -Infinity, s = 0; for (const v of z) if (v > m) m = v; const e = Array.from(z, v => { const q = Math.exp(v - m); s += q; return q; }); return e.map(v => v / s); };
  class Reader {
    constructor(J) { this.J = J; this.net = new Net(J); this.LB = J.bins.map(Math.log); this.reset(); }
    reset() { this.net.reset(); this.vs = 0; this.k = 0; this.am = null; this.avs = 0; this.ak = 0; this.pv = 0; this.js = 0; this.jk = 0; this.half = null; this.g = null; this.n = 0; }
    // one quarter second: v = breath curve (mm), o = usable, a = echo strength (dB), p = usable, b = busy
    push(v, o, a, p, b) {
      if (o) { this.vs += A1 * (v * v - this.vs); this.k += A1 * (1 - this.k); const d = v - this.pv; this.js += A1 * (Math.abs(d) - this.js); this.jk += A1 * (1 - this.jk); this.pv = v; }
      const s = Math.sqrt(this.vs / Math.max(this.k, 1e-6)) + 1e-3; let y = 0;
      if (p) { this.am = this.am === null ? a : this.am + A2 * (a - this.am); y = a - this.am; this.avs += A1 * (y * y - this.avs); this.ak += A1 * (1 - this.ak); }
      const sa = Math.sqrt(this.avs / Math.max(this.ak, 1e-6)) + 1e-2;
      const x = [o ? clip(v / s, -4, 4) : 0, o ? 1 : 0, p ? clip(y / sa, -4, 4) : 0, p ? 1 : 0, b ? 1 : 0, Math.log10(s), Math.log10(sa), Math.log10(this.js / Math.max(this.jk, 1e-6) / s + 1e-3) + 1];
      if (this.half) { this.net.step(this.half.concat(x)); this.half = null; this.n++; } else this.half = x;
    }
    // the coach's own buffers, read on a steady quarter-second grid
    feed(coach) {
      const S = coach.sig, A = coach.ampSig; if (!S || !S.length) return; const end = S[S.length - 1].t; if (this.g === null || end - this.g > 45) this.g = end - 0.25;
      const at = (B, t) => { for (let i = B.length - 1; i > 0; i--) if (B[i - 1].t <= t) { const a = B[i - 1], b = B[i]; if (b.t < t || a.m || b.m || b.t - a.t > 1.5) return [a.v, 0, b.b ? 1 : 0]; return [a.v + (t - a.t) / Math.max(1e-6, b.t - a.t) * (b.v - a.v), 1, b.b ? 1 : 0]; } return [0, 0, 0]; };
      while (this.g + 0.25 <= end) { this.g += 0.25; const p = at(S, this.g), q = at(A || [], this.g); this.push(p[0], p[1], q[0], q[1], p[2]); }
    }
    read() {   // pace now, how sure (0–1), and the chance that there is no breathing to read
      if (this.n < 40) return null; const P = soft(this.net.ask('rate')), N = this.LB.length; let k = 0; for (let i = 1; i < N; i++) if (P[i] > P[k]) k = i;
      let w = 0, s = 0; for (let i = Math.max(0, k - 2); i <= Math.min(N - 1, k + 2); i++) { w += P[i]; s += P[i] * this.LB[i]; }
      return { rate: Math.exp(s / w), conf: w, none: P[N], shown: w >= (this.J.min || 0.6) && P[N] < 0.5 };
    }
  }
  return { Net, Reader, soft };
})();
if (typeof window !== 'undefined') window.BreathReader = BreathReader;
if (typeof module !== 'undefined' && module.exports) module.exports = BreathReader;
