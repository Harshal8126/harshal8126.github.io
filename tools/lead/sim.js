// tools/lead/sim.js — the leading guide (Practice > Guide) through Breathe's REAL Coach (breathe.html <script id="coach">), fed beep by beep with made-up chests.
// Each breather follows in a different way. Prints one line each and checks the promises in README.md; exits 1 if one breaks. node tools/lead/sim.js [breathe.html]
'use strict';
const fs = require('fs'), path = require('path'), repo = path.join(__dirname, '../..'), page = process.argv[2] || repo + '/breathe.html';
const mod = { exports: {} }; new Function('module', fs.readFileSync(page, 'utf8').match(/<script id="coach">([\s\S]*?)<\/script>/)[1])(mod); const C = mod.exports, med = C.med;
const ml = f => { try { return C.mlLoad(JSON.parse(fs.readFileSync(repo + '/' + f, 'utf8'))); } catch (e) { return null; } }, MLM = ml('breath-model.json'), PHM = ml('breath-phase.json');
const rng = s => () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = R => { let u = 0; for (let i = 0; i < 6; i++) u += R(); return (u - 3) / Math.sqrt(0.5); }, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function run(p, seed, lead = true) {
  const R = rng(seed), old = Math.random; Math.random = R; const L = p.L || 720, every = 0.32, k = 125, la = 0.0185, k2 = -la / (4 * Math.PI) * 1000;
  const short = L > 300 ? {} : L <= 180 ? { openS: 20, mirrorS: 30, releaseS: 20, silenceS: 35, closeS: 25, listenMaxS: 60 } : { openS: 30, mirrorS: 40, releaseS: 40, silenceS: 60, closeS: 35, listenMaxS: 90 };
  const c = new C.Coach({ lengthS: L, targetRate: 6, every, gate: 'guide', lead, effortless: true, remedies: true, prev: null, ...short }); c.mlModel = MLM; c.phModel = PHM; c.usualRate = null;
  const live = { lambda: la, every, mode: 'near', tracker: { people: [] }, result: { slots: [] }, dist: q => q * 0.0036 }, G = [], T0 = 60 / p.r0; let b = null, nb = 0.05, lastT = T0, on = true, far = 0, farS = 0;
  const next = t => { const g = c.phase === 'guiding' && c.pacer ? c.pacer.T : null; let T = T0, z = 1;
    if (g) { const near = Math.abs(Math.log(g / lastT)) < (p.tol || 9); on = near; const goal = Math.min(g, p.slowest ? 60 / p.slowest : 99); if (on) T = Math.exp((1 - p.follow) * Math.log(T0) + p.follow * Math.log(goal)); if (p.big) z = 1 + p.big * Math.min(1, (t - c.phaseTimes.guiding) / 60); }
    const cv = g && p.strainAt && g > 60 / p.strainAt ? 0.35 : p.cv ?? 0.07; lastT = T *= clamp(1 + cv * gauss(R), 0.5, 1.7); if (g) { farS = T < g / 1.333 ? farS + T : 0; far = Math.max(far, farS); } else farS = 0; return { t, T, z: z * Math.pow(T / T0, p.big ? 1 : 0.6) * (1 + 0.08 * gauss(R)) }; };
  const wave = x => { const pz = 0.12, ti = 0.38; return x < ti ? 0.5 - 0.5 * Math.cos(Math.PI * x / ti) : x < 1 - pz ? 0.5 + 0.5 * Math.cos(Math.PI * (x - ti) / (1 - pz - ti)) : 0; };
  for (let i = 0; i <= L * 10; i++) { const t = i * 0.1; if (!b || t >= b.t + b.T) b = next(t);
    while (nb <= t + 1e-9) { const v = -3 * b.z * wave((t - b.t) / b.T) + 0.04 * (R() + R() - 1), a = v / k2, m = Math.pow(10, (-20 + R() - 0.5) / 20), pr = [], pi = []; pr[k] = m * Math.cos(a); pi[k] = m * Math.sin(a); c.lockId = 'own'; c.lockK = k; c.lockDist = k * 0.36; if (c.lockT == null) c.lockT = 0; c.onCycle({ t: nb, pr, pi }, live); nb += every; }
    const s = c.tick(t); if (s.phase === 'guiding' && c.pacer) G.push({ t, T: c.pacer.T, swell: s.swell }); }
  Math.random = old; const lg = c.ld ? c.ld.log : []; let step = 1; for (let i = 1; i < lg.length; i++) if (lg[i].t - lg[i - 1].t < 1.5 * lg[i - 1].T + 0.5) step = Math.max(step, lg[i].T / lg[i - 1].T);
  const T = G.map(g => g.T); return { c, step, far, guideS: G.length / 10, slowest: T.length ? 60 / Math.max(...T) : null, end: T.length ? 60 / med(T.slice(-600)) : null, faster: c.base ? T.filter(v => v < c.base.T - 0.05).length / T.length : 0, base: c.base ? c.base.rate : null, swell: G.length ? med(G.slice(-600).map(g => g.swell)) : null, why: c.events.filter(e => /lets go|steps back|releasing|stay at/.test(e.text)).map(e => `${Math.round(e.e)} s ${e.text.slice(0, 70)}`) };
}
const S = [
  { name: 'comes along', r0: 15, follow: 0.95, ck: r => r.slowest <= 6.6 && r.guideS > 240 },
  { name: 'comes along only while the guide is near', r0: 15, follow: 0.95, tol: 0.25, ck: r => r.slowest < 9 },
  { name: 'comes half of the way', r0: 15, follow: 0.5, ck: r => r.slowest < 12.5 },
  { name: "doesn't come along at all", r0: 15, follow: 0, ck: r => r.far <= 30 && r.slowest > 10 },
  { name: 'starts fast (anxious)', r0: 24, follow: 0.95, tol: 0.25, ck: r => r.slowest < 11 },
  { name: 'can’t go below 10 a minute', r0: 15, follow: 0.95, slowest: 10, ck: r => r.end > 7.5 && r.end < 10.8 && r.far <= 30 },
  { name: 'breath turns uneven below 9', r0: 15, follow: 0.95, strainAt: 9, ck: r => r.c.ld.rests + r.c.ld.strains > 0 || r.end > 8.5 },
  { name: 'takes far more air when guided', r0: 15, follow: 0.95, big: 1.2, ck: r => r.c.ld.rests > 0 },
  { name: '20 min', r0: 15, follow: 0.95, L: 1200, ck: r => r.c.ld.rests >= 1 && r.guideS > 500 },
  { name: '5 min', r0: 15, follow: 0.95, L: 300, ck: r => r.slowest < 10 },
  { name: '3 min', r0: 15, follow: 0.95, L: 180, ck: r => r.guideS >= 40 },
];
let bad = 0;
for (const p of S) for (let s = 1; s <= 3; s++) { const r = run(p, s), all = r.step <= 1.0601 && r.faster < 0.01, ok = all && p.ck(r); if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${p.name} #${s}: own ${r.base ? r.base.toFixed(1) : '–'}, guided ${r.guideS.toFixed(0)} s down to ${r.slowest ? r.slowest.toFixed(1) : '–'} (last minute ${r.end ? r.end.toFixed(1) : '–'}), step ≤ ${(100 * (r.step - 1)).toFixed(1)}%, a third ahead ≤ ${r.far.toFixed(0)} s, swing ${r.swell ? r.swell.toFixed(2) : '–'}, lost ${r.c.ld.miss}, rests ${r.c.ld.rests}${r.why.length ? ' · ' + r.why.join(' · ') : ''}`); }
console.log(bad ? `${bad} BROKEN` : 'all promises kept'); process.exitCode = bad ? 1 : 0;
