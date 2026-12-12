// Replay made-up scenes through the app's echo search: person echo (synthetic session) + fidgeting hand + still wall.
// DIR=syn/ [USUAL=16|auto] node search_test.js model|nomodel 900 901 …   (sessions from gen.py; prints where the search locked and how long it stayed on you)
// FIELD=1: every distance step from 15 to ~107 cm gets the echoes spread over ~2 cm plus noise (as the matched filter does), so the model's full scan can be tested;
// HIDE=1 also leaves the person out of the strong-echo list (a belly seen from leg level, behind clothes: never the loudest echo)
const fs = require('fs'), path = require('path'), REPO = process.env.REPO || path.join(__dirname, '../../');
const h = fs.readFileSync(REPO + 'breathe.html', 'utf8'), m = h.match(/<script id="coach">([\s\S]*?)<\/script>/); const mod = { exports: {} }; new Function('module', m[1])(mod); const C = mod.exports;
const M = C.mlLoad(JSON.parse(fs.readFileSync(REPO + 'breath-model.json', 'utf8')));
const useModel = process.argv[2] === 'model', usualEnv = process.env.USUAL, dir = process.env.DIR || 'syn/';
let rng = 1; const rnd = () => (rng = (rng * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const out = [];
for (const seed of process.argv.slice(3)) {
  const S = JSON.parse(fs.readFileSync(dir + `s${String(seed).padStart(4, '0')}.json`, 'utf8')); rng = +seed + 7;
  const lambda = 0.0185, k2mm = -lambda / (4 * Math.PI) * 1000, KP = 80, KH = 60, KW = 120;
  const coach = new C.Coach({ lengthS: 720, targetRate: 6 }); if (useModel) { coach.mlModel = M; coach.usualRate = usualEnv === 'auto' ? Math.round(S.meta.r0) : usualEnv ? +usualEnv : null; }
  const FIELD = !!process.env.FIELD, HIDE = !!process.env.HIDE;
  const live = { lambda, every: 0.32, mode: 'near', tracker: { people: [] }, result: { slots: [...(HIDE ? [] : [{ k: KP, distCm: 28.8, snrDb: 30 }]), { k: KH, distCm: 21.6, snrDb: 32 }, { k: KW, distCm: 43.2, snrDb: 35 }] }, hist: [], dist: k => k * 0.0036,
    ...(FIELD ? { lagOf: d => d / 0.0036, K: 300, lagMin: 40 } : {}) };
  let hand = 0, hv = 0, burst = 0, last = -1, firstLock = null, onP = 0, onH = 0, secs = 0, by = '';
  for (let i = 0; i < S.t.length; i++) {
    const t = S.t[i];
    if (rnd() < 0.32 / 4) burst = 1 + 3 * rnd();   // a fidget about every 4 s
    hv = 0.9 * hv + 0.4 * gauss() * burst; burst *= 0.85; hand = 0.98 * hand + hv * 0.32;
    const e = (k, mm, db) => { const a = mm / k2mm, mg = Math.pow(10, db / 20); pr[k] = mg * Math.cos(a); pi[k] = mg * Math.sin(a); };
    const pr = [], pi = []; e(KP, S.raw[i], S.db[i]); e(KH, hand + 0.05 * gauss(), -20 + 0.5 * gauss()); e(KW, 0.03 * gauss(), -15 + 0.1 * gauss());
    if (FIELD) { const src = [KP, KH, KW].map(k => [k, pr[k], pi[k]]), nz = Math.pow(10, -45 / 20);
      for (let k = 40; k < 300; k++) { let r = nz * gauss(), m = nz * gauss(); for (const [ks, sr, si] of src) { const w = Math.exp(-(((k - ks) / 6) ** 2)); r += w * sr; m += w * si; } pr[k] = r; pi[k] = m; } }
    if (last < 0) coach.tick(t);
    live.hist.push({ t });
    coach.onCycle({ t, pr, pi }, live);
    if (Math.floor(t) !== last) { last = Math.floor(t); coach.tick(t); coach.onAnalysis(live); secs++; if (process.env.DIAG && coach.cands) for (const c of coach.cands.values()) if (c.ml || c.r) console.error(JSON.stringify({ seed, t: last, k: c.k, mc: c.ml && +c.ml.conf.toFixed(2), mr: c.ml && c.ml.rate && +c.ml.rate.toFixed(1), none: c.ml && +c.ml.none.toFixed(2), sd: c.ml && +c.ml.sd.toFixed(2), rc: c.r && +c.r.conf.toFixed(2), rr: c.r && c.r.rate && +c.r.rate.toFixed(1), rsd: c.r && c.r.sd && +c.r.sd.toFixed(2) }));
      if (coach.lockK !== null && firstLock === null) { firstLock = { t: Math.round(t), k: coach.lockK }; }
      if (coach.lockK !== null && Math.abs(coach.lockK - KP) <= 8) onP++; else if (coach.lockK !== null && Math.abs(coach.lockK - KH) <= 8) onH++; }
  }
  if (process.env.EV) for (const q of coach.events) console.error(seed, Math.round(q.e), q.text);
  out.push({ seed: +seed, moves: S.meta.moves, busy: S.meta.busy, first: firstLock, onPerson: +(onP / secs).toFixed(2), onHand: +(onH / secs).toFixed(2) });
}
console.log(JSON.stringify(out));
