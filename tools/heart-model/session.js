// Made-up heart page sessions: the chest echo the page follows, with breathing (uneven, sometimes paused as the page asks), two heart knocks
// per beat (S1, S2 – sometimes a small third), body sway and noise, fed beep by beep (94 a second) into heart_core.js's Heart.
// run(opts, core, onWindow): calls onWindow(o, truth) at every analysis from `from` s on, every `every` s.
function rng(seed) { let s = (seed * 2654435761 >>> 0) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function randomOpts(seed) {
  const r = rng(seed), U = (a, b) => a + (b - a) * r(), LU = (a, b) => Math.exp(U(Math.log(a), Math.log(b)));
  const hr = r() < 0.7 ? Math.min(150, Math.max(45, 75 * Math.exp(0.2 * ((r() + r() + r() - 1.5) * 2)))) : U(42, 175);
  const none = r() < 0.15;
  return { seed, hr, br: LU(5, 24), brVar: U(0, 0.5), breathMm: LU(0.4, 5), pauses: r() < 0.6, sway: LU(0.05, 4), noise: LU(0.002, 0.03),
    s1: none ? 0 : LU(0.01, 0.3), s2r: U(0.3, 1.2), gap: Math.max(0.22, U(0.30, 0.42) - 0.0015 * (hr - 70)), third: r() < 0.3 ? U(0.1, 0.4) : 0,
    shape: r() < 0.6 ? 'bump' : 'ring', width: U(0.012, 0.04), ring: U(8, 30), rsa: U(0, 0.1), hrv: U(0.005, 0.03), dur: 70 };
}
function run(O, core, onWindow, from = 22, every = 2) {
  const r = rng(O.seed * 7 + 1), gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += r(); return (s - 3) / 0.707; };
  const ev = 512 / 48000, k2mm = -(343 / 18500) / (4 * Math.PI) * 1000, kMin = 5, kMax = 60, kE = 30;
  const heart = new core.Heart({ every: ev, k2mm, kMin, kMax });
  const beats = []; { let t = 0.3; while (t < O.dur + 2) { beats.push(t); t += 60 / O.hr * (1 - O.rsa * Math.sin(2 * Math.PI * O.br / 60 * t) + O.hrv * gauss()); } }
  const shape = d => O.shape === 'bump' ? Math.exp(-(d * d) / (2 * O.width * O.width)) : Math.sin(2 * Math.PI * O.ring * d) * Math.exp(-(d * d) / (2 * O.width * O.width));
  const knock = (t, t0, a) => { const d = t - t0 - 0.03; return Math.abs(d) > 4 * O.width + 0.02 ? 0 : a * shape(d); };
  const pauses = []; if (O.pauses) { let p = 45; while (p <= O.dur - 20) { pauses.push([p, p + 15]); p += 60; } }
  let ph = 0, cyc = 0, depth = 1, dCur = 1, rateF = 1, bi = 0, last = -1;
  for (let n = 0; n * ev < O.dur; n++) {
    const t = n * ev, inP = pauses.some(([a, b]) => t >= a && t < b);
    if (!inP) { ph += 2 * Math.PI * O.br / 60 * ev * rateF; const c = Math.floor(ph / (2 * Math.PI)); if (c !== cyc) { cyc = c; depth = 1 + O.brVar * (2 * r() - 1); rateF = 1 + 0.5 * O.brVar * (2 * r() - 1); } }
    dCur += (depth - dCur) * 0.01;
    const brMm = inP ? -O.breathMm : -O.breathMm * dCur * Math.cos(ph);
    while (bi < beats.length - 1 && beats[bi + 1] < t - 0.3) bi++;
    let hk = 0; for (let j = Math.max(0, bi - 1); j < Math.min(beats.length, bi + 3); j++) { const b = beats[j]; hk += knock(t, b, O.s1) + knock(t, b + O.gap, O.s1 * O.s2r) + (O.third ? knock(t, b - 0.1, O.s1 * O.third) : 0); }
    const x = brMm + O.sway * Math.sin(2 * Math.PI * 0.03 * t + O.seed) + hk, p = x / k2mm;
    const pr = new Float64Array(kMax + 2), pi = new Float64Array(kMax + 2);
    for (let k = kMin; k <= kMax; k++) { pr[k] = 0.01 * gauss(); pi[k] = 0.01 * gauss(); }
    pr[kE] = 0.4 + Math.cos(p) + O.noise * gauss(); pi[kE] = 0.2 + Math.sin(p) + O.noise * gauss();
    for (const d of [-1, 1]) { pr[kE + d] = 0.5 * pr[kE]; pi[kE + d] = 0.5 * pi[kE]; }
    heart.paused = inP; heart.push({ t, pr, pi, bad: false, jolt: false });
    if (t >= from && t - last >= every) { last = t; const o = heart.analyze(t);
      const W = beats.filter(b => b > t - 20 && b <= t), hrTrue = W.length > 2 ? 60 * (W.length - 1) / (W[W.length - 1] - W[0]) : O.hr;
      const B = []; let tb = t - 32, pp = 0; // true breath rate over the breath model's 32 s: from the phase advance (pauses left out)
      onWindow(o, { hr: O.s1 > 0 ? hrTrue : null, br: O.br, inPause: inP }, t); }
  }
}
module.exports = { randomOpts, run };
