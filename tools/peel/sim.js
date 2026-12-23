// tools/peel/sim.js — "Peeling the layers" through Breathe's REAL Coach (breathe.html <script id="coach">), fed beep by beep with a simulated
// chest (same feed as the virtual tinnitus users: the chest's distance change goes in as the followed echo's phase; sonar echo-finding skipped).
// Usage: node tools/peel/sim.js [repoDir]   → prints one line per scenario and the checks; exits 1 if a check fails.
//
// The person: resting rate r0, breath-to-breath wobble cv, in-breath share 0.4, pause after breathing out. Follows the guide by `follow`.
// Wanders (only after the guide lets go): start at random with a mean gap that grows through the silence (gap0 → gap1 s), each lasting
// 2–6 breaths. kind 'gross': breath length ×0.55–1.6 and size ×0.6–1.7 (sometimes a sigh); kind 'subtle': length unchanged, size ×0.5/1.8 and
// the pause after breathing out +1.5 s. Ground truth is kept, so we can count hits and false alarms.
'use strict';
const fs = require('fs'), path = require('path');
const repo = path.resolve(process.argv[2] || path.join(__dirname, '../..'));
const html = fs.readFileSync(repo + '/breathe.html', 'utf8');
const block = id => html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)<\\/script>`))[1];
global.Peel = require(repo + '/peel.js').Peel;
const { SafePhase } = require(repo + '/safe-phase.js');
const mod = src => { const m = { exports: {} }; new Function('module', src)(m); return m.exports; };
const CoachM = mod(block('coach'));
const ml = f => { try { return CoachM.mlLoad(JSON.parse(fs.readFileSync(repo + '/' + f, 'utf8'))); } catch (e) { return null; } };
const MLM = ml('breath-model.json'), PHM = ml('breath-phase.json');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = R => { let u = 0; for (let i = 0; i < 6; i++) u += R(); return (u - 3) / Math.sqrt(0.5); };

function run(p, seed) {
  const R = rng(seed); Math.random = R;
  const L = p.L || 1200, every = 0.32, k = 125, lambda = 0.0185, k2mm = -lambda / (4 * Math.PI) * 1000;
  const sil = Math.round((L >= 600 ? 0.45 : 0.4) * L);
  const coach = new CoachM.Coach({ lengthS: L, targetRate: 6, every, gate: 'peel', effortless: true, remedies: true, silenceS: sil, prev: null });
  coach.mlModel = MLM; coach.phModel = PHM; coach.usualRate = null;
  const live = { lambda, every, mode: 'near', tracker: { people: [] }, result: { slots: [] }, dist: q => q * 0.0036 };
  let seg = null, x = 0, nextBeep = 0.05, wanderLeft = 0, nextWander = null, uEnd = null;
  const truth = [], cues = [], dt = 0.1;
  const newBreath = (rT, t, ph) => {
    let T = (60 / rT) * clamp(1 + p.cv * gauss(R), 0.6, 1.5), depth = p.depth * clamp(1 + 0.08 * gauss(R), 0.7, 1.3), pzS = p.pz, w = false;
    const after = ph === 'releasing' || ph === 'silence';
    if (after && p.wander) {
      if (nextWander === null) nextWander = t + p.gap0 * (0.5 + R());
      if (wanderLeft === 0 && t >= nextWander) { wanderLeft = 2 + Math.floor(R() * 5); truth.push({ t, n: wanderLeft }); }
      if (wanderLeft > 0) { w = true; wanderLeft--;
        if (p.kind === 'gross') { T *= R() < 0.5 ? 0.55 + 0.2 * R() : 1.35 + 0.25 * R(); depth *= R() < 0.25 ? 2 : 0.6 + 1.1 * R(); }
        else { depth *= R() < 0.5 ? 0.5 : 1.8; pzS += 1.5; }
        if (wanderLeft === 0) { const u = clamp((t - (coach.phaseTimes.silence ?? t)) / sil, 0, 1), gap = p.gap0 + (p.gap1 - p.gap0) * u; nextWander = t + gap * (0.5 + R()); } }
    }
    const act = T, Tp = Math.min(pzS, 0.45 * act), Ti = (act - Tp) * 0.4, Te = act - Tp - Ti;
    return { T: Ti + Te + Tp, Ti, Te, Tp, depth, w };
  };
  const shape = (s, x) => { if (x < s.Ti) return Math.sin(Math.PI / 2 * x / s.Ti); x -= s.Ti; if (x < s.Te) return Math.cos(Math.PI / 2 * x / s.Te); return 0; };
  const slows = [];
  let lastPacer = null;
  for (let kk = 0; kk <= L * 10; kk++) {
    const t = kk * dt, ph = coach.phase;
    let rT = p.r0;
    if (ph === 'guiding' && coach.pacer) rT = p.r0 + p.follow * (60 / coach.pacer.T - p.r0);
    else if (ph === 'releasing' || ph === 'silence' || ph === 'closing') { if (uEnd === null) uEnd = coach.breaths.length ? 60 / CoachM.med(coach.breaths.slice(-4).map(b => b.T)) : p.r0; rT = uEnd; }
    if (!seg) seg = newBreath(rT, t, ph);
    x += dt; if (x >= seg.T) { x -= seg.T; seg = newBreath(rT, t, ph); }
    while (nextBeep <= t + 1e-9) {
      const v = -seg.depth * shape(seg, x) + p.noise * (R() + R() - 1);
      const a = v / k2mm, m = Math.pow(10, (-20 + (R() - 0.5)) / 20), pr = [], pi = []; pr[k] = m * Math.cos(a); pi[k] = m * Math.sin(a);
      coach.lockId = 'own'; coach.lockK = k; coach.lockDist = k * 0.36; if (coach.lockT === undefined || coach.lockT === null) coach.lockT = 0;
      coach.onCycle({ t: nextBeep, pr, pi }, live); nextBeep += every;
    }
    const st = coach.tick(t);
    if (coach.pacer) { const T = coach.pacer.T; if (lastPacer !== null && T > lastPacer + 0.05) slows.push({ t, from: 60 / lastPacer, to: 60 / T }); lastPacer = T; }
    for (const c of Peel.cues(coach, t, SafePhase.breathPhase)) cues.push({ ...c, ph: st.phase, inh: (() => { const q = SafePhase.breathPhase(coach, t); return q ? q.inhale : null; })() });
  }
  coach.finish(L);
  const Q = Peel.summary(coach), W = coach.pl ? coach.pl.wanders : [];
  // hits: a truth wander matched by a detected wander starting within 20 s
  const hit = truth.filter(tr => W.some(w => Math.abs(w.t0 - tr.t) <= 20)).length;
  const falseW = W.filter(w => !truth.some(tr => Math.abs(w.t0 - tr.t) <= 20) && (w.ph === 'releasing' || w.ph === 'silence')).length;
  const ticksInSilence = coach.log.filter(r => r.phase === 'silence' && r.rem === 'count').length;
  const minRate = coach.minPacerRate, leadStart = coach.phaseTimes.guiding, baseRate = coach.base ? coach.base.rate : null;
  const gaps = slows.slice(1).map((s, i) => s.t - slows[i].t);
  return { truthArr: truth, coach, Q, truth: truth.length, hit, falseW, cues, ticksInSilence, minRate, baseRate, leadStart: leadStart ?? null, slows, gaps, events: coach.events, phases: coach.phaseTimes };
}

const S = [
  { name: 'steady breather, no wander', r0: 13, cv: 0.06, pz: 0.6, depth: 4, noise: 0.03, follow: 0.8, wander: false },
  { name: 'wanders (rhythm), getting rarer', r0: 14, cv: 0.06, pz: 0.6, depth: 4, noise: 0.03, follow: 0.8, wander: true, kind: 'gross', gap0: 45, gap1: 150 },
  { name: 'wanders (subtle: size and pause)', r0: 12, cv: 0.05, pz: 0.6, depth: 4, noise: 0.03, follow: 0.8, wander: true, kind: 'subtle', gap0: 60, gap1: 120 },
  { name: 'uneven breather (cv 0.15), no wander', r0: 16, cv: 0.15, pz: 0.4, depth: 3, noise: 0.05, follow: 0.6, wander: false },
  { name: 'short session 10 min, wanders', L: 600, r0: 15, cv: 0.07, pz: 0.5, depth: 4, noise: 0.03, follow: 0.8, wander: true, kind: 'gross', gap0: 40, gap1: 90 },
];
let fail = 0; const check = (ok, msg) => { if (!ok) { fail++; console.log('  FAIL ' + msg); } };
for (const sc of S) { let hits = 0, tot = 0; for (const seed of [1, 2, 3]) {
  const r = run(sc, seed * 97 + sc.r0), Q = r.Q;
  const lensS = Q ? Q.lensS.map(x => Math.round(x)).join('/') : '-';
  console.log(`${sc.name} #${seed}: lead at ${r.leadStart !== null ? Math.round(r.leadStart) : '-'} s, own ${r.baseRate ? r.baseRate.toFixed(1) : '-'}/min, slowest guide ${r.minRate ? r.minRate.toFixed(1) : '-'}, slow-downs ${r.slows.length} (min gap ${r.gaps.length ? Math.round(Math.min(...r.gaps)) : '-'} s) | aligned ${Q && Q.aligned} · deepest ${Q ? Peel.LENS[Q.deepest] : '-'} (s at lens ${lensS}) · wanders ${Q ? Q.wanders : '-'} (true ${r.truth}, matched ${r.hit}, extra after guide ${r.falseW}) · self ${Q ? Q.self : '-'} · tones back ${Q ? Q.backs : '-'} / presence ${Q ? Q.pres : '-'} · hold med ${Q && Q.holdMed !== null ? Math.round(Q.holdMed) : '-'} s (${Q && Q.holdFirst !== null ? Math.round(Q.holdFirst) + '→' + Math.round(Q.holdLast) : '-'}) · judged ${Q ? Q.judged : 0}, skipped ${Q ? Q.skipped : 0}`);
  check(Q && Q.judged >= 20, 'too few breaths judged');
  check(r.ticksInSilence === 0, 'counting ticks played in the silence');
  check(r.gaps.every(g => g >= 24), "two heard slow-downs closer than 24 s (decided 30 s apart, heard at the guide's next breath)");
  check(!r.minRate || !r.baseRate || r.minRate >= 0.8 * r.baseRate - 0.3, `guide went more than 20% below own pace (${r.minRate} vs ${r.baseRate})`);
  check(r.cues.every(c => c.ph === 'releasing' || c.ph === 'silence' || c.ph === 'closing'), 'a peel tone before the guide let go');
  check(r.cues.filter(c => c.inh === true).length <= Math.ceil(0.34 * r.cues.length), 'too many tones in the in-breath');
  if (Q) check(Q.pres <= 4, "more than 4 presence tones");
  if (!sc.wander) check(!Q || r.falseW <= 3, `too many wanders in a steady breather (${r.falseW})`);
  hits += r.hit; tot += r.truth;
}
  if (sc.wander) console.log(`  → ${sc.name}: caught ${hits} of ${tot} made-up wanders (${Math.round(100 * hits / Math.max(1, tot))}%)`);
  if (sc.wander && sc.kind === 'gross') check(hits / Math.max(1, tot) >= 0.6, `missed rhythm wanders (${hits}/${tot} over 3 runs)`);
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
