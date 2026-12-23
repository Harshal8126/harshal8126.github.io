// tools/own-breath/sim.js — the Guide (own-breath.js) through Breathe's REAL Coach (breathe.html <script id="coach">), fed beep by beep with made-up chests that
// answer the sound in different ways. Prints one line each and checks the promises in README.md; exits 1 if one breaks. node tools/own-breath/sim.js
'use strict';
const fs = require('fs'), path = require('path'), repo = path.join(__dirname, '../..'); global.OwnBreath = require(repo + '/own-breath.js').OwnBreath;
const mod = { exports: {} }; new Function('module', fs.readFileSync(repo + '/breathe.html', 'utf8').match(/<script id="coach">([\s\S]*?)<\/script>/)[1])(mod); const C = mod.exports, med = C.med;
const ml = f => { try { return C.mlLoad(JSON.parse(fs.readFileSync(repo + '/' + f, 'utf8'))); } catch (e) { return null; } }, MLM = ml('breath-model.json'), PHM = ml('breath-phase.json');
const rng = s => () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = R => { let u = 0; for (let i = 0; i < 6; i++) u += R(); return (u - 3) / Math.sqrt(0.5); }, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sp = v => { const m = med(v); return 1.4826 * med(v.map(x => Math.abs(x - m))) / m; };
// p: in, out, rest (s) and how much each varies; go = share of the way the breath goes with the sound; stiff: longest breath out it can do; hardAt: a breath out this many times its own makes it uneven
function run(p, seed) {
  const R = rng(seed), old = Math.random; Math.random = R; const L = p.L || 720, every = 0.08, k = 125, la = 0.0185, k2 = -la / (4 * Math.PI) * 1000;
  const short = L > 300 ? {} : L <= 180 ? { openS: 20, mirrorS: 30, releaseS: 20, silenceS: 35, closeS: 25, listenMaxS: 60 } : { openS: 30, mirrorS: 40, releaseS: 40, silenceS: 60, closeS: 35, listenMaxS: 90 };
  const c = new C.Coach({ lengthS: L, targetRate: 6, every, gate: 'guide', ownGuide: true, effortless: true, remedies: true, prev: null, ...short }); c.mlModel = MLM; c.phModel = PHM; c.usualRate = null;
  const live = { lambda: la, every, mode: 'near', tracker: { people: [] }, result: { slots: [] }, dist: q => q * 0.0036 }; let b = null, nb = 0.05, heardIn = null, heardOut = null, topT = null, prev = 0.3, low = 1; const S = [], B = [], loose = { v: 1 };
  const next = t => { const O = c.obs, on = c.phase === 'guiding' && O && O.led, g = p.go ?? 0, v = (x, s) => x * Math.exp((s || 0.06) * gauss(R)), mix = (own, h, use) => use && h ? Math.exp((1 - g) * Math.log(own) + g * Math.log(h * Math.exp(0.04 * gauss(R)))) : own;
    if (p.loosen) loose.v = Math.min(p.loosen, loose.v + 0.004); const inn = mix(v(p.in, p.vIn), heardIn, on && O.w.in > 0.3); let out = mix(v(p.out * loose.v, p.vOut), heardOut, on && O.w.out > 0.3); if (p.stiff) out = Math.min(out, p.stiff * v(1, 0.04));
    if (p.hardAt && on && heardOut > p.hardAt * p.out) out *= Math.exp(0.5 * gauss(R)); let rest = v(p.rest, p.vRest || 0.12); if (p.settle && O && O.room > 0) rest *= 1 + p.settle * O.room; topT = null; low = 1; heardOut = on ? heardOut : null; heardIn = on ? heardIn : null;
    const q = { t, in: inn, out, rest, T: inn + out + rest, led: !!on, step: O ? O.step : null, ph: c.phase, own: p.out * loose.v }; B.push(q); return q; };
  const wave = x => { if (x < b.in) return 0.1 + 0.9 * (0.5 - 0.5 * Math.cos(Math.PI * x / b.in)); if (x < b.in + b.out) return 0.1 + 0.9 * (0.5 + 0.5 * Math.cos(Math.PI * (x - b.in) / b.out)); const y = x - b.in - b.out, up = Math.min(0.3, 0.4 * b.rest); return y < b.rest - up ? 0.1 * Math.exp(-3 * y / (b.rest - up)) : 0.1 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (y - b.rest + up) / up))); };
  let early = 0, ticks = 0, jump = 0, ask = 0;
  for (let i = 0; i <= L * 10; i++) { const t = i * 0.1; if (!b || t >= b.t + b.T) b = next(t);
    while (nb <= t + 1e-9) { const a = (-(p.d || 0.8) * wave(Math.max(0, nb - b.t)) + 0.03 * (R() + R() - 1)) / k2, m = Math.pow(10, (-20 + R() - 0.5) / 20), pr = [], pi = []; pr[k] = m * Math.cos(a); pi[k] = m * Math.sin(a); c.lockId = 'own'; c.lockK = k; c.lockDist = k * 0.36; if (c.lockT == null) c.lockT = 0; c.onCycle({ t: nb, pr, pi }, live); nb += every; }
    const s = c.tick(t), x = t - b.t; if (s.phase === 'guiding' && s.swell) { ticks++; low = Math.min(low, x < 0.2 ? 1 : s.pos); jump = Math.max(jump, Math.abs(s.pos - prev)); if (x > b.in + b.out + 0.5 && s.pos > prev + 0.03 && s.pos > 0.2) early++;
      if (topT === null && x > 0.3 && s.pos < prev - 0.004 && prev > 0.55 && prev - low > 0.3) { topT = t; heardIn = clamp(x, 0.3, 8); } if (topT !== null && topT > 0 && s.pos < 0.08) { heardOut = clamp(x + 0.08 - b.in, 0.3, 12); topT = -1; } const O = c.obs; if (O.led && O.ref && O.L.out) ask = Math.max(ask, (O.L.out - O.ref.out) / O.ref.T); }
    S.push(s.pos); prev = s.pos; }
  Math.random = old; const O = c.obs, G = B.filter(q => q.ph === 'guiding'), led = G.filter(q => q.led), late = led.slice(-16), E = G.filter(q => q.step === 'even' && q.led).slice(1), m = (A, k) => A.length ? med(A.map(q => q[k])) : NaN;
  return { c, O, G, led, early: early / Math.max(1, ticks), jump, ask, grew: m(late, 'out') / p.out, inn: m(late, 'in') / p.in, rest: m(G.slice(-12), 'rest') / p.rest, restE: m(E, 'T') / (p.in + p.out + p.rest), spIn: E.length > 6 ? sp(E.map(q => q.in)) : null, spOut: E.length > 6 ? sp(E.map(q => q.out)) : null, guideS: G.reduce((a, q) => a + q.T, 0) };
}
const base = { in: 1.5, out: 1.7, rest: 0.8 };
const S = [
  { name: 'even, comes along', ...base, go: 0.95, ck: r => r.grew > 1.15 && r.O.times.even === undefined && Math.abs(r.inn - 1) < 0.08 && r.O.step === 'rest' },
  { name: 'even, comes along, and loosens by itself', ...base, go: 0.95, loosen: 1.4, ck: r => r.grew > 1.3 },
  { name: 'even, stays as it is', ...base, go: 0, ck: r => Math.abs(r.grew - 1) < 0.08 && r.O.L.out < 1.35 * r.O.ref.out },
  { name: 'even, breath out can only get a tenth longer', ...base, go: 0.95, stiff: 1.87, ck: r => r.O.had < 1.3 * r.O.ref.out },
  { name: 'breath in wavers', ...base, vIn: 0.35, go: 0.9, ck: r => r.O.times.even !== undefined && r.spIn < 0.22 && Math.abs(r.restE - 1) < 0.12 },
  { name: 'breath out wavers', ...base, vOut: 0.4, go: 0.9, ck: r => r.O.times.even !== undefined && r.spOut < 0.26 && Math.abs(r.restE - 1) < 0.12 },
  { name: 'both waver, stays as it is', ...base, vIn: 0.35, vOut: 0.4, go: 0, ck: r => r.O.steps === 0 || r.O.L.out < 1.4 * r.O.ref.out },
  { name: 'turns uneven once the breath out is a fifth longer', ...base, go: 0.95, hardAt: 1.2, ck: r => (r.O.rests || 0) > 0 && r.O.had < 1.35 * r.O.ref.out },
  { name: 'fast (24 a minute)', in: 0.9, out: 1.1, rest: 0.5, go: 0.95, ck: r => r.O.ref !== null },
  { name: 'slow with long rests', in: 1.8, out: 2.6, rest: 3.5, go: 0.95, ck: r => r.O.ref !== null && r.O.recs.length > 0.5 * r.G.length },
  { name: 'rests longer in the quiet', ...base, go: 0.95, settle: 3, ck: r => r.O.room > 0 && r.rest > 2 },
  { name: '20 min', ...base, go: 0.95, L: 1200, ck: r => r.guideS > 600 && r.grew > 1.15 },
  { name: '5 min', ...base, go: 0.95, L: 300, ck: r => r.O.ref !== null },
  { name: '3 min', ...base, go: 0.95, L: 180, ck: r => r.guideS >= 30 }
];
const only = process.argv.slice(2).map(Number); let bad = 0;   // node sim.js 8 9 = only these
for (const [k, p] of S.entries()) if (!only.length || only.includes(k)) for (let s = 1; s <= 2; s++) { const r = run(p, s), cap = r.ask <= 0.36, all = !r.c.obErr && r.early < 0.004 && cap && r.jump <= 0.25, ok = all && p.ck(r); if (!ok) bad++; const O = r.O;
  console.log(`${ok ? 'ok ' : 'BAD'} ${p.name} #${s}: ends at ${O.step}, steps ${O.steps}, back ${O.rests || 0}; breath out ×${r.grew.toFixed(2)}, in ×${r.inn.toFixed(2)}, rest ×${r.rest.toFixed(2)}; while evening: length ×${r.restE.toFixed(2)}, in varies ${r.spIn === null ? '–' : Math.round(100 * r.spIn) + '%'}, out ${r.spOut === null ? '–' : Math.round(100 * r.spOut) + '%'}; asked at most +${Math.round(100 * r.ask)}% of a breath; starts a breath in too early ${(100 * r.early).toFixed(2)}%; jump ${r.jump.toFixed(2)}${r.c.obErr ? ' ' + r.c.obErr : ''}`); }
console.log(bad ? `${bad} BROKEN` : 'all promises kept'); process.exitCode = bad ? 1 : 0;
