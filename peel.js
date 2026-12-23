// peel.js — Breathe: "Peeling the layers", a full session built on Harshal's idea (21 Dec 2026, his words, paraphrased):
// once the breath has aligned with the therapy, the mind still wanders now and then and the irregular rhythm comes back; that return
// has subtler causes and is a sign of entering a subtler domain. So the wander is a stage, not a failure. Harshal said "We can implement
// top 3" (23 Dec). Design: breath-mind/therapy-design.md (project files).
//
// What it does, per breath, asking nothing:
//   held    — the breath keeps one rhythm (6 breaths in a row "on"). While guiding, "on" means following the guide's pace.
//   wander  — after a hold, 3 breaths in a row "off", or 2 when one is clearly off, or one far off. Logged with how long the hold lasted.
//             "Off" is judged against your own wobble (the band widens for an uneven breather), and a stretch with no readable breath counts.
//   return  — 3 breaths "on" again, or 4 breaths that agree with each other at a new pace. If it came back by itself, one faint
//             high tone on the next breath-out marks the return (the noticing is the rep: Hasenkamp & Barsalou 2012).
//   presence — if after 3 breaths it has not come back, one very faint low tone, once, never the guide again (Visuddhimagga IV.33:
//             at this stage the mind "repeatedly falls down" like a child learning to stand; you don't carry it, you wait).
//   lens    — what counts as "off" gets finer as the wanders get short (Yoga Sutra 2.10-11: coarse movements go by meditation,
//             the subtle ones only by going back to the source):
//               0 rhythm  — breath length against your own last breaths (or the guide's pace while guiding)
//               1 finer   — also the in/out split, the breath's size, and a sigh
//               2 finest  — also a body movement in the breath, and a pause after breathing out that is not like your others
//             Zoom in after 3 straight minutes with no wander, or after 3 wanders that all came back by themselves within 4 breaths
//             (at least 2 min at the lens). Zoom out if the last 3 wanders all needed the presence tone. Only after the guide lets go.
//             The return tone rises one step with each lens (Sa, Pa, high Sa), so the ear knows the lens without a word.
// Sound only through the 'peel' cue; the guide itself is the page's effortless guide, made gentler for this session in the Coach.
//
// Inert unless coach.gate === 'peel'. Pure: no DOM, no audio; testable in node (tools/peel/).

const Peel = (() => {
  const CFG = {
    holdN: 6,          // breaths "on" in a row to count as held (aligned)
    offT: 0.25,        // breath length off its reference by more than this = off
    farT: 0.45,        // one breath this far off is a wander at once
    backN: 3,          // breaths "on" again = returned
    newN: 4,           // or this many breaths that agree within newTol = returned at a new pace
    newTol: 0.15,
    waitN: 3,          // breaths to wait before the presence tone
    fiTol: 0.10,       // lens 1: in-breath share of the breath, absolute
    depLo: 0.6, depHi: 1.6,   // lens 1: breath size against your own
    pzTol: 0.6, pzRel: 0.4,   // lens 2: pause after breathing out, seconds and share
    zoomHoldS: 180, zoomLensS: 120, zoomBackN: 4,
    backGapS: 20,      // at least this between return tones
    presGapS: 90, presMax: 4,
    maxLens: 2,
    SA: 138.59
  };
  const LENS = ['rhythm', 'finer', 'finest'];
  const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const afterGuide = ph => ph === 'releasing' || ph === 'silence' || ph === 'closing';

  function state(c) {
    if (!c.pl) c.pl = { lens: 0, mode: 'seek', run: 0, holdT0: null, w: null, wanders: [], ons: [], all: [], cues: [], pend: [], lensT0: null, lensLog: [],
      lastBack: -1e9, lastPres: -1e9, pres: 0, backs: 0, flick: 0, held: false, nOn: 0, nOff: 0, nSkip: 0, zooms: 0 };
    return c.pl;
  }

  // Is this breath "on" at the current lens? null = can't tell (split breath, body moving at a coarse lens, no reference yet).
  function judge(c, S, b) {
    const t = b.t + b.T, moved = c.lastMoveT !== null && c.lastMoveT !== undefined && c.lastMoveT >= b.t - 0.5 && c.lastMoveT <= t + (b.pz || 0);
    if (b.half) return { on: null, why: 'split' };
    if (moved && S.lens < 2) return { on: null, why: 'moving' };
    const guiding = c.phase === 'guiding' && c.pacer && !c.openLoop;
    const R = S.ons.slice(-6), refT = guiding ? c.pacer.T : R.length >= 4 ? med(R.map(x => x.T)) : null;
    if (refT === null) return { on: null, why: 'no reference yet' };
    // a stretch with no readable breath before this one (the reader drops irregular breaths) = the rhythm was lost there
    const P = S.lastB, gap = P ? b.t - (P.t + P.T) : 0;
    if (P && !moved && gap > Math.max(0.8 * refT, 3.5)) return { on: false, why: `${Math.round(gap)} s without a readable breath`, strong: gap > Math.max(1.6 * refT, 6) };   // a whole breath missing; on real sonar a lost breath can also be noise, so it needs company
    // your own wobble widens the band: an uneven breather is not wandering every few breaths (2.2 × the robust spread of your last 16 breaths)
    const A = S.all.slice(-16), mA = med(A.map(x => x.T)), cv = A.length >= 8 ? 1.4826 * med(A.map(x => Math.abs(x.T / mA - 1))) : 0, offT = Math.min(0.45, Math.max(CFG.offT, 2.2 * cv)), farT = Math.max(CFG.farT, offT + 0.2);
    const dT = Math.abs(b.T / refT - 1);
    if (dT > offT) return { on: false, why: `length ${Math.round(100 * dT)}% off`, far: dT > farT, strong: dT > 1.3 * offT };
    if (S.lens >= 1 && R.length >= 4) {
      const fi = med(R.map(x => x.Ti / x.T)), dep = med(R.map(x => x.depth).filter(d => d > 0)), fA = A.filter(x => x.Ti).map(x => x.Ti / x.T), fM = med(fA), fiTol = Math.max(CFG.fiTol, fA.length >= 8 ? 2.5 * 1.4826 * med(fA.map(v => Math.abs(v - fM))) : 0);
      if (b.Ti && Math.abs(b.Ti / b.T - fi) > fiTol) return { on: false, why: 'in/out split changed', strong: Math.abs(b.Ti / b.T - fi) > 1.3 * fiTol };
      if (dep && b.depth > 0 && (b.depth < CFG.depLo * dep || b.depth > CFG.depHi * dep)) return { on: false, why: b.depth > dep ? 'bigger breath' : 'smaller breath', strong: b.depth < 0.5 * dep || b.depth > 1.9 * dep };
      if ((c.sighs || []).some(s => s.t >= b.t - 0.5 && s.t <= t + 0.5)) return { on: false, why: 'a sigh', strong: true };
    }
    if (S.lens >= 2) {
      if (moved) return { on: false, why: 'the body moved', strong: true };
      const Z = R.map(x => x.pz).filter(z => z !== undefined && z !== null), zA = A.map(x => x.pz).filter(z => z !== undefined && z !== null), zM = med(zA), zSp = zA.length >= 8 ? 2.5 * 1.4826 * med(zA.map(v => Math.abs(v - zM))) : 0;
      if (b.pz !== undefined && b.pz !== null && Z.length >= 4) { const mz = med(Z), d = Math.abs(b.pz - mz), tol = Math.max(CFG.pzTol, zSp); if (d > tol && d > CFG.pzRel * Math.max(mz, 0.5)) return { on: false, why: 'pause after breathing out changed', strong: d > 1.3 * tol }; }
    }
    return { on: true };
  }

  function cue(S, t, kind) {
    const f = kind === 'back' ? CFG.SA * [2, 3, 4][S.lens] : CFG.SA;   // return: Sa, Pa, high Sa by lens; presence: low Sa
    S.pend.push({ type: 'peel', kind, f, g: kind === 'back' ? 0.05 : 0.035, dur: kind === 'back' ? 3 : 4.5, made: t });
  }

  function setLens(c, S, t, L, why) {
    if (L === S.lens) return; const up = L > S.lens;
    S.lensLog.push({ t, from: S.lens, to: L, why }); S.lens = L; S.lensT0 = t; if (up) S.zooms++;
    c.ev(t, `peeling: ${up ? 'zoom in' : 'zoom out'} to the ${LENS[L]} lens – ${why}${up ? ' (Yoga Sutra 2.10-11: the subtle layer shows once the coarse one is quiet)' : ''}`);
  }

  function onBreath(c, b) {
    if (c.gate !== 'peel' || c.calib) return; const S = state(c), t = b.t + b.T, ph = c.phase;
    if (ph === 'opening' || ph === 'listening' || ph === 'done') return;   // the read starts once the sound follows you
    if (S.lensT0 === null) S.lensT0 = t;
    const j = judge(c, S, b); S.lastB = b; if (!b.half) { S.all.push(b); if (S.all.length > 16) S.all.shift(); }
    if (j.on === null) { S.nSkip++; if (j.why === 'no reference yet') S.ons.push(b); return; }
    if (j.on) { S.nOn++; S.ons.push(b); if (S.ons.length > 12) S.ons.shift(); } else S.nOff++;
    if (S.mode === 'seek') {
      S.run = j.on ? S.run + 1 : 0;
      if (S.run >= CFG.holdN) { S.mode = 'held'; S.held = true; S.holdT0 = t; S.run = 0; c.ev(t, `peeling: the breath holds one rhythm (${CFG.holdN} breaths) – aligned`); }
      return;
    }
    if (S.mode === 'held') {
      if (j.on) { S.run = 0; zoomCheck(c, S, t); return; }
      S.run++; S.strong = (S.run === 1 ? false : S.strong) || !!j.strong;
      if ((S.run >= 2 && S.strong) || S.run >= 3 || j.far) {
        S.mode = 'wander'; S.w = { t0: b.t, held: b.t - S.holdT0, lens: S.lens, why: j.why, n: 0, on: 0, recent: [b], pres: false, ph, back: null, self: null };
        S.run = 0; c.ev(t, `peeling: the rhythm broke after holding ${Math.round(S.w.held)} s (${j.why}, ${LENS[S.lens]} lens) – a wander, not a failure; waiting`);
      } else S.flick++;
      return;
    }
    if (S.mode === 'wander') {
      const W = S.w; W.n++; W.recent.push(b); if (W.recent.length > CFG.newN) W.recent.shift();
      W.on = j.on ? W.on + 1 : 0;
      const R = W.recent, mT = med(R.map(x => x.T)), agree = R.length >= CFG.newN && R.every(x => Math.abs(x.T / mT - 1) <= CFG.newTol);
      if (W.on >= CFG.backN || agree) {
        W.back = t; W.self = !W.pres; W.breaths = W.n; W.newPace = !(W.on >= CFG.backN);
        if (W.newPace) { S.ons = R.slice(); }   // settled at a new pace: that is the new reference
        S.wanders.push(W); S.mode = 'held'; S.holdT0 = t; S.run = 0; S.w = null;
        const loud = afterGuide(ph) && W.self && t - S.lastBack >= CFG.backGapS;
        if (loud) { cue(S, t, 'back'); S.lastBack = t; S.backs++; }
        c.ev(t, `peeling: back after ${W.n} breaths${W.self ? ' by itself' : ' (after the presence tone)'}${W.newPace ? ' at a new pace' : ''}${loud ? ' – a faint tone marks the return' : ''}`);
        zoomCheck(c, S, t); return;
      }
      if (!W.pres && W.n >= CFG.waitN && W.on === 0 && afterGuide(ph) && S.pres < CFG.presMax && t - S.lastPres >= CFG.presGapS) {
        W.pres = true; S.pres++; S.lastPres = t; cue(S, t, 'here');
        c.ev(t, `peeling: not back after ${W.n} breaths – one very faint low tone, no guide (Visuddhimagga IV.33: the child falls and stands again)`);
      }
    }
  }

  function zoomCheck(c, S, t) {
    if (!afterGuide(c.phase)) return;
    const at = S.wanders.filter(w => w.lens === S.lens && w.back !== null && w.back >= S.lensT0), last3 = at.slice(-3);
    if (last3.length === 3 && last3.every(w => w.pres) && S.lens > 0) { setLens(c, S, t, S.lens - 1, 'the last 3 wanders needed the presence tone'); return; }
    if (S.lens >= CFG.maxLens) return;
    if (S.mode === 'held' && S.holdT0 !== null && t - S.holdT0 >= CFG.zoomHoldS && t - S.lensT0 >= CFG.zoomHoldS) { setLens(c, S, t, S.lens + 1, `${Math.round(t - S.holdT0)} s with no wander at the ${LENS[S.lens]} lens`); S.holdT0 = t; return; }
    if (last3.length === 3 && last3.every(w => w.self && w.breaths <= CFG.zoomBackN) && t - S.lensT0 >= CFG.zoomLensS) setLens(c, S, t, S.lens + 1, 'the last 3 wanders came back by themselves within 4 breaths');
  }

  // Cues waiting for the breath-out: release one when the breath has turned (not in the in-breath), or after 6 s whatever the phase.
  function cues(c, t, phaseAt) {
    const S = c.pl; if (!S || !S.pend.length) return [];
    const p = phaseAt ? phaseAt(c, t) : null, out = [];
    S.pend = S.pend.filter(q => { const ok = (p && !p.inhale) || t - q.made >= 6; if (ok) out.push({ type: q.type, kind: q.kind, f: q.f, g: q.g, dur: q.dur, at: t }); return !ok; });
    return out;
  }

  const held = c => !!(c.pl && c.pl.held);

  function phaseLine(c, st) {
    const S = c.pl; if (!S || c.gate !== 'peel') return null;
    if (st.phase === 'silence') return S.mode === 'wander' ? 'Let it wander – it comes back by itself' : `Rest with the breath · ${LENS[S.lens]} lens`;
    return null;
  }

  function summary(c) {
    const S = c.pl; if (!S || c.gate !== 'peel') return null;
    const W = S.wanders, hold = W.map(w => w.held).filter(x => x > 0), half = W.length >= 4 ? Math.floor(W.length / 2) : 0, lensS = [0, 0, 0], tEnd = c.lastTickT ?? 0;
    const marks = [{ t: S.startT ?? null, L: S.lensLog.length ? S.lensLog[0].from : S.lens }, ...S.lensLog.map(x => ({ t: x.t, L: x.to }))];   // time at each lens, first breath read to the end
    for (let i = 0; i < marks.length; i++) { const a = marks[i].t, b = i + 1 < marks.length ? marks[i + 1].t : tEnd; if (a !== null && b > a) lensS[marks[i].L] += b - a; }
    return {
      deepest: Math.max(S.lens, ...S.lensLog.map(x => x.to)), lensNow: S.lens, lensS, zooms: S.zooms, out: S.lensLog.filter(x => x.to < x.from).length,
      aligned: S.held, wanders: W.length, self: W.filter(w => w.self).length, pres: S.pres, backs: S.backs, flick: S.flick,
      holdMed: hold.length ? med(hold) : null, backMed: W.length ? med(W.map(w => w.breaths)) : null,
      holdFirst: half ? med(W.slice(0, half).map(w => w.held)) : null, holdLast: half ? med(W.slice(half).map(w => w.held)) : null,
      byLens: [0, 1, 2].map(L => W.filter(w => w.lens === L).length), why: W.map(w => w.why), judged: S.nOn + S.nOff, skipped: S.nSkip
    };
  }

  // start time for the lens clock: the first breath read
  const _on = onBreath;
  function onBreathT(c, b) { if (c.gate === 'peel') { const S = state(c); if (S.startT === undefined && c.phase !== 'opening' && c.phase !== 'listening') S.startT = b.t + b.T; } return _on(c, b); }

  return { CFG, LENS, onBreath: onBreathT, cues, held, phaseLine, summary, state };
})();
if (typeof window !== 'undefined') window.Peel = Peel;
if (typeof module !== 'undefined' && module.exports) module.exports = { Peel };
