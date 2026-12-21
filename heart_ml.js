// Models on the heart page (test): Breathe's breathing-rate model, and a heartbeat model built the same way. DOM-free: used by heart.html and by
// the training and test scripts (tools/heart-model/). Both are small MLPs with int8 weights, read by the same mlLoad / mlProbs / mlPredict.
(function (root) {
// ==== copied from breathe.html (breathing-rate model: features and forward pass) – keep it the same; tools/heart-model/check_copy.js compares ====
const ML_WIN = 32, ML_DT = 0.25, ML_LAGS = Array.from({ length: 61 }, (_, i) => 4 + i);   // 1.0 … 16.0 s
function mlGrid(S, tEnd) {
  const n = Math.round(ML_WIN / ML_DT), t0 = tEnd - ML_WIN, g = new Float64Array(n), ok = new Uint8Array(n); let j = 0;
  if (!S || S.length < 2) return { g, ok, n };
  for (let i = 0; i < n; i++) { const tt = t0 + i * ML_DT; while (j < S.length - 2 && S[j + 1].t < tt) j++; const a = S[j], b = S[j + 1];
    if (!a || !b || tt < a.t || tt > b.t || a.m || b.m || b.t - a.t > 1.5) continue; g[i] = a.v + (tt - a.t) / Math.max(1e-6, b.t - a.t) * (b.v - a.v); ok[i] = 1; }
  // remove the slow trend (±4 s moving average of valid points), then scale to unit spread
  const W = 16, hp = new Float64Array(n); let ss = 0, c = 0;
  for (let i = 0; i < n; i++) { if (!ok[i]) continue; let s = 0, k = 0; for (let q = Math.max(0, i - W); q <= Math.min(n - 1, i + W); q++) if (ok[q]) { s += g[q]; k++; } hp[i] = g[i] - s / k; ss += hp[i] * hp[i]; c++; }
  const sd = c > 1 ? Math.sqrt(ss / c) : 0; return { g: hp, ok, n, sd, valid: c / n };
}
function mlAcf(G) {
  const out = new Array(ML_LAGS.length).fill(0); if (!G.sd) return out;
  ML_LAGS.forEach((L, li) => { let sxy = 0, sxx = 0, syy = 0, k = 0; for (let i = 0; i + L < G.n; i++) if (G.ok[i] && G.ok[i + L]) { sxy += G.g[i] * G.g[i + L]; sxx += G.g[i] * G.g[i]; syy += G.g[i + L] * G.g[i + L]; k++; }
    out[li] = k >= 12 && sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0; });
  return out;
}
function mlCross(G) { let s = 0, k = 0, prev = null; for (let i = 0; i < G.n; i++) { if (!G.ok[i]) { prev = null; continue; } const v = G.g[i] >= 0 ? 1 : -1; if (prev !== null && v !== prev) s++; prev = v; k++; } return k > 8 ? s / (k * ML_DT / 60) / 2 : 0; }   // half the sign changes per minute ≈ cycles/min
function mlFeatures(sig, ampSig, tEnd) {
  const P = mlGrid(sig, tEnd), A = mlGrid(ampSig, tEnd);
  // beep-to-beep jitter of the breath signal over the window (noise floor) vs its spread
  const W = (sig || []).filter(q => q.t > tEnd - ML_WIN && q.t <= tEnd), kk = W.length > 2 ? Math.max(1, Math.round(0.32 * (W.length - 1) / Math.max(1e-3, W[W.length - 1].t - W[0].t))) : 1;   // compare samples ~0.32 s apart: the model learned from beeps 0.32 s apart
  const st = []; for (let i = kk; i < W.length; i++) if (!W[i].m && !W[i - kk].m) st.push(Math.abs(W[i].v - W[i - kk].v)); st.sort((a, b) => a - b);
  const jit = st.length ? st[Math.floor(st.length / 2)] : 0, busy = W.length ? W.filter(q => q.b).length / W.length : 0;
  const sc = [P.valid || 0, A.valid || 0, busy, Math.log10((P.sd || 1e-3) / Math.max(jit, 1e-3)), Math.log10(Math.max(P.sd || 0, 1e-3)), Math.log10(Math.max(A.sd || 0, 1e-2)), mlCross(P) / 30, mlCross(A) / 30];
  return [...mlAcf(P), ...mlAcf(A), ...sc];
}
// ---- breathing-rate model: forward pass (tiny MLP, int8 weights) and reading the answer ----
function mlLoad(J) {
  const dec = s => { const b = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary'); const a = new Int8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = (b.charCodeAt(i) << 24) >> 24; return a; };
  return { ...J, L: J.layers.map(l => ({ ...l, q: dec(l.w) })) };
}
function mlProbs(M, x) {
  let h = x.map((v, i) => (v - M.mean[i]) / (M.scale[i] || 1));
  M.L.forEach((l, li) => { const o = new Float64Array(l.n_out); for (let j = 0; j < l.n_out; j++) { let s = 0; const off = j * l.n_in; for (let i = 0; i < l.n_in; i++) s += l.q[off + i] * h[i]; o[j] = s * l.s[j] + l.b[j]; }
    if (li < M.L.length - 1) for (let j = 0; j < o.length; j++) o[j] = Math.max(0, o[j]); h = Array.from(o); });
  const mx = Math.max(...h), e = h.map(v => Math.exp(v - mx)), z = e.reduce((a, b) => a + b, 0), P = new Array(M.none + 1).fill(0); M.classes.forEach((c, k) => { P[c] = e[k] / z; }); return P;
}
// rate = probability-weighted (log) rate around the most likely bin; conf = probability there; none = probability of 'no breathing to read'
function mlPredict(M, x) {
  const P = mlProbs(M, x); let k = 0; for (let i = 1; i < M.none; i++) if (P[i] > P[k]) k = i;
  let w = 0, s = 0; for (let i = Math.max(0, k - 2); i <= Math.min(M.none - 1, k + 2); i++) { w += P[i]; s += P[i] * Math.log(M.bins[i]); }
  return { rate: w > 0 ? Math.exp(s / w) : null, conf: w, none: P[M.none] };
}
// ==== end of the copy ====

// ---- heartbeat model: features ----
// Input: the heart page's analysis of the last 20 s (heart_core.js analyze(): o.bands = both heart bands, each with its filtered chest
// movement h and its energy envelope e, at o.fs; o.breath). Each beat knocks the chest twice (S1, S2), so the envelope repeats at a beat and
// at about half a beat; the model sees the whole repeat pattern and learns which is the beat.
// Output: autocorrelation of each band's envelope at lags 0.24–2.4 s (50 a second grid), of the 0.9–6 Hz movement itself at 0.24–1.5 s, plus scalars.
const HM_DT = 0.02, HM_WIN = 20, HM_ELAGS = Array.from({ length: 109 }, (_, i) => 12 + i), HM_HLAGS = Array.from({ length: 64 }, (_, i) => 12 + i);
function hmGrid(x, fs) {   // average onto a 50 a second grid (the last 20 s), centred and scaled to unit spread
  const n = Math.round(HM_WIN / HM_DT), g = new Float64Array(n), c = new Float64Array(n), off = x.length - Math.round(HM_WIN * fs);
  for (let i = Math.max(0, off); i < x.length; i++) { const j = Math.floor((i - off) / fs / HM_DT); if (j >= 0 && j < n) { g[j] += x[i]; c[j]++; } }
  let s = 0, k = 0; for (let j = 0; j < n; j++) if (c[j]) { g[j] /= c[j]; s += g[j]; k++; } const m = k ? s / k : 0; let q = 0;
  for (let j = 0; j < n; j++) { g[j] = c[j] ? g[j] - m : 0; q += g[j] * g[j]; } const sd = k > 1 ? Math.sqrt(q / k) : 0;
  if (sd > 0) for (let j = 0; j < n; j++) g[j] /= sd; return { g, n, sd, valid: k / n };
}
function hmAcf(G, lags) { return lags.map(L => { let s = 0, k = 0; for (let i = 0; i + L < G.n; i++) { s += G.g[i] * G.g[i + L]; k++; } return k ? s / k : 0; }); }
function hmKurt(G) { let a = 0; for (const v of G.g) a += v ** 4; return Math.log(a / G.n + 1e-6); }
function heartFeatures(o) {
  if (!o || !o.bands || o.bands.length < 2) return null;
  const B = o.bands.map(b => ({ b, E: hmGrid(b.e, o.fs) })), H = hmGrid(o.bands[0].h, o.fs);
  const f = []; for (const q of B) f.push(...hmAcf(q.E, HM_ELAGS)); f.push(...hmAcf(H, HM_HLAGS));
  const pr = q => q.b.pk ? [Math.log(60 * o.fs / q.b.pk.lag / 75), q.b.pk.r] : [0, 0];
  f.push(Math.log10(B[0].E.sd + 1e-9), Math.log10(B[1].E.sd + 1e-9), Math.log10((B[1].E.sd + 1e-9) / (B[0].E.sd + 1e-9)), hmKurt(B[0].E), hmKurt(B[1].E),
    ...pr(B[0]), ...pr(B[1]), o.breath ? Math.log(o.breath / 12) : 0, o.breath ? 1 : 0, B[0].E.valid);
  return f;
}
// a heart reading is shown when the model is sure (as for breathing in Breathe)
function heartPredict(M, o) { const x = heartFeatures(o); if (!x || x.length !== M.mean.length) return null; const p = mlPredict(M, x); return { ...p, shown: p.conf >= 0.6 && p.none < 0.5 }; }
function breathPredict(M, o) { if (!o || !o.mlSig || o.mlSig.length < 20) return null; const p = mlPredict(M, mlFeatures(o.mlSig, o.mlAmp, o.mlSig[o.mlSig.length - 1].t)); return { ...p, shown: p.conf >= 0.6 && p.none < 0.5 }; }

const api = { mlGrid, mlAcf, mlCross, mlFeatures, mlLoad, mlProbs, mlPredict, heartFeatures, heartPredict, breathPredict, HM_ELAGS, HM_HLAGS };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HeartML = api;
})(typeof window !== 'undefined' ? window : globalThis);
