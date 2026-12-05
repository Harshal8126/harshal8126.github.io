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
if (typeof module !== 'undefined') module.exports = { mlLoad, mlProbs, mlPredict };
