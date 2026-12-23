// quiet-pause.js: Breathe, no new sound starts while your breath rests.
// Written 2026-12-23 (Harshal, 23 Dec: "We can implement top 3"; this is "Quiet pauses").
//
// Why: in 39 Vipassana meditators the fast brain waves drop in the natural pauses of the breath (4 s or longer) as soon as the pause
// begins, about 8% with the muscles matched, and 98 people in Rishikesh lean the same way (tools/quiet-pause/README.md). A sound that
// starts there calls the mind back out. Nothing is asked, nothing asks you to hold the breath, and a longer pause earns nothing.
//
// What it does, before SafePhase.cues (which keeps bird and phrase cues out of the early breath in):
//   - reads the rest from the chest itself (coach.lf.S, the plain distance curve): hardly moving, near the bottom of the breath, body still
//   - birds, phrases, the sigh's bloom and the falling wind are dropped if they fall into a rest; body-tour tones, the Peeling tones, the chant, the bell and the Om wait for it to end
//   - a phrase ends before your usual rest begins
//   - in a long rest (4 s or more) the steady beat stops too, and the layers may sink but not rise; a guide that leads keeps its beat and swell
//   - counted ticks are never touched
// Other parts of the page can ask: QuietPause.resting(t), .restFor(t) (s, 0 when moving), .long(t), .report().

const QuietPause = (() => {
  const SLOW = 0.25;       // resting = the chest moves at under this share of its usual breathing speed (or too slowly to tell from the echo's own jitter) ...
  const LOW = 0.3;         // ... in the lowest part of the breath (share of its size)
  const RISE = 0.15;       // the rest is over once the chest has risen this share of a breath (and more than the jitter can)
  const LONG = 4;          // s: a long rest
  const MAX = 30;          // s: stiller for longer than this is more likely a breath too faint to see than a rest: no longer held, and not counted
  const LEAD = 0.25;       // s: a sound set for later is judged this long before it is due
  const DROP = { bird: 1, phrase: 1, bloom: 1, soften: 1 }, WAIT = { tour: 30, tourChord: 30, chant: 6, bell: 3, om: 3, peel: 12 };   // WAIT: the longest it may be held, s
  const LAYERS = ['pad', 'drone', 'rain', 'bub'], GIVE = 0.12;   // after a long rest the layers may come back by this much a second
  const med = a => { const b = a.slice().sort((x, y) => x - y), n = b.length; return !n ? NaN : n % 2 ? b[n >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2; };

  let on, low, high, faint, jit, lastN, endT, pend, cap, prevT, rests, stats, lastTour;
  function reset() { on = null; low = null; faint = false; jit = 0; lastN = -1; endT = -1e9; pend = []; cap = null; prevT = null; rests = []; lastTour = -1e9; stats = { dropped: 0, waited: 0, beats: 0, cut: 0, faint: 0 }; }
  reset();
  function bypass(st) { try { if (CALIB || RHYTHM || MONITOR) return true; } catch (e) { } return !st; }

  // --- is the breath resting now? Once per new point of the curve ---
  function read(coach, st, t) {
    const S = coach && coach.lf && coach.lf.S, n = S ? S.length : 0; if (n < 12) return stop(t);
    const z = S[n - 1]; if (z.t === lastN) { if (on !== null && t - z.t > 1.5) stop(t); return; }
    if (on !== null && z.t - lastN > 1.5) stop(lastN); lastN = z.t;   // the echo was away for a while: the rest is only known up to there
    if (st.moving || st.known === false || t - z.t > 1.5) return stop(t);
    const B = (coach.breaths || []).filter(b => !b.half).slice(-8); if (B.length < 3) return stop(t);
    const A = med(B.map(b => b.depth)), T = med(B.map(b => b.T)), p = coach.pol; if (!(A > 0) || !(T > 1.5)) return stop(t);
    // the echo's own jitter, from how far each point lies off the line between its neighbours (last ~20 s)
    { const q = []; for (let k = Math.max(1, n - 90); k < n - 1; k++) q.push(Math.abs(S[k - 1].v - 2 * S[k].v + S[k + 1].v)); jit = med(q) / 1.652; }
    const W = Math.max(0.9, Math.min(1.6, 0.2 * T)); let i = n - 1, sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0;
    for (; i >= 0 && S[i].t >= z.t - W - 0.02; i--) { if (S[i].m) return stop(t); const x = S[i].t - z.t, y = p * S[i].v; sx += x; sy += y; sxx += x * x; sxy += x * y; m++; }
    if (m < 3) return stop(t);
    const vx = Math.max(1e-9, sxx - sx * sx / m), slope = (sxy - sx * sy / m) / vx, now = sy / m, tail = p * (S[n - 1].v + S[n - 2].v + S[n - 3].v) / 3;
    const lim = Math.max(SLOW * 2 * A / T, 1.3 * jit / Math.sqrt(vx));
    if (faint) { const [lo, hi] = span(S, p, z.t - 1.6 * T - 2); if (hi - lo > 0.5 * A) faint = false; else return; }   // until the chest is seen to breathe again
    if (on !== null) {   // resting: until the chest rises, or breathes out further
      if (t - on > MAX) { on = null; low = null; endT = t; faint = true; stats.faint++; return; }
      const last = p * z.v; if (tail - low > RISE * A + 1.2 * jit || last - low > RISE * A + 2.5 * jit || (slope > 1.6 * lim && tail - low > 0.5 * RISE * A) || low - tail > (high ? RISE : 0.35) * A + 1.2 * jit || (high && low - last > RISE * A + 2.5 * jit)) stop(z.t); else low += 0.1 * (now - low); return; }
    if (slope > lim || slope < -1.5 * lim) return;
    const [lo, hi] = span(S, p, z.t - 1.6 * T - 2); if (now - lo <= LOW * A && hi - now >= 0.4 * A) { on = z.t - W / 2; low = now; high = false; return; }   // at the bottom, after a breath out
    // anywhere else (the chest often rests a little higher after a big breath, or stays full) only once it has kept still for 2.4 s
    const Q = [[0, 0], [0, 0], [0, 0]]; for (let k = n - 1; k >= 0 && S[k].t > z.t - 2.4; k--) { if (S[k].m) return; const q = Q[Math.min(2, Math.floor((z.t - S[k].t) / 0.8))]; q[0] += p * S[k].v; q[1]++; }
    const M = Q.map(q => q[0] / q[1]); if (Q.every(q => q[1] >= 2) && Math.max(...M) - Math.min(...M) < 0.06 * A + 0.9 * jit) { on = z.t - 2.4; low = now; high = true; }
  }
  function span(S, p, from) { const a = []; for (let k = S.length - 1; k >= 0 && S[k].t >= from; k--) a.push(p * S[k].v); a.sort((x, y) => x - y); return [a[Math.floor(0.05 * a.length)], a[Math.floor(0.95 * a.length)]]; }
  function stop(t) { if (on === null) return; const d = t - on; rests.push({ t: on, d }); if (rests.length > 3000) rests.shift(); endT = t; on = null; low = null; }
  const resting = () => on !== null, restFor = t => on === null ? 0 : Math.max(0, t - on), long = t => restFor(t) >= LONG;
  const guided = st => st.phase === 'guiding' && !st.ownGuide;   // the Guide practice goes with your own breath (own-breath.js), so it has no beat to keep through a rest

  // --- the timed sounds ---
  function cues(list, coach, st, t, phaseAt) {   // phaseAt: SafePhase.breathPhase, so a held Peeling tone still comes on a breath out
    if (bypass(st) || !Array.isArray(list)) return list;
    try { read(coach, st, t); } catch (e) { on = null; }
    const out = [];
    for (const c of list) {
      if (c.type === 'tick' || c.type === 'wood') out.push(c);
      else if (c.type === 'beat') { if (long(t) && !guided(st)) stats.beats++; else out.push(c); }
      else pend.push(c.type === 'phrase' ? before(c, coach) : c);
    }
    if (!pend.length) return out;
    const rest = resting(), T = coach.breaths && coach.breaths.length ? coach.breaths[coach.breaths.length - 1].T : 4, after = endT + Math.min(1.2, 0.17 * T), keep = [];
    pend.sort((a, b) => a.at - b.at);
    for (const c of pend) {
      if (c.at > t + LEAD) { keep.push(c); continue; }
      if (DROP[c.type]) { if (rest) stats.dropped++; else out.push(c); continue; }
      if (c.type === 'peel' && (rest || c.due !== undefined)) {   // faint tones of the long silence: after a rest they wait for the next breath out; better none than a late one
        const ph = !rest && phaseAt ? phaseAt(coach, t) : null; if (c.due === undefined) { c.due = c.at; stats.waited++; }
        if (rest || t < endT + 0.8 || (phaseAt && (!ph || ph.inhale))) { if (t - c.due < WAIT.peel) keep.push(c); else stats.dropped++; continue; }
      }
      const late = t - (c.due ?? c.at), max = WAIT[c.type] ?? 0, tour = c.type === 'tour' || c.type === 'tourChord';
      if (late < max && (rest || (c.due !== undefined && t < after) || (tour && t - lastTour < 4.4))) { if (c.due === undefined) { c.due = c.at; if (rest) stats.waited++; } keep.push(c); continue; }
      if (c.due !== undefined) { const by = t + 0.05 - c.at; if (by > 0) { c.at += by; if (c.type === 'bell') for (const q of pend) if (q.type === 'om' && q.due === undefined) q.at += by; } }
      if (tour) lastTour = c.at; out.push(c);
    }
    pend = keep; return out;
  }
  // a phrase lands with the end of the breath out: with a rest of a second or more after your breath out, its last note starts before the rest does
  function before(c, coach) {
    if (!c.notes || c.notes.length < 2) return c;
    const P = (coach.breaths || []).slice(-6).map(b => b.pz).filter(v => v !== undefined && v !== null), pz = P.length >= 3 ? med(P) : 0; if (pz < 1) return c;
    const n = c.notes.length, head = c.notes.slice(0, -1).reduce((s, q) => s + q.d, 0), span = head + c.notes[n - 1].d, room = span - pz - 0.4; if (head <= room) return c;
    stats.cut++; const f = room / head; if (f < 0.6 || room / (n - 1) < 0.5) return Object.assign({}, c, { notes: [Object.assign({}, c.notes[n - 1], { d: Math.max(0.8, span - pz) })] });
    return Object.assign({}, c, { notes: c.notes.map((q, i) => Object.assign({}, q, { d: i < n - 1 ? q.d * f : Math.max(0.8, q.d - (pz - (head - head * f)) ) })) });
  }

  // --- the layers: in a long rest they may sink but not rise ---
  function levels(lv, st, t) {
    if (bypass(st) || !lv) return lv; const dt = prevT === null ? 0.1 : Math.max(0, Math.min(1, t - prevT)); prevT = t;
    if (long(t) && !guided(st)) { if (!cap) cap = {}; for (const k of LAYERS) if (lv[k] !== undefined) cap[k] = lv[k] = Math.min(lv[k], cap[k] ?? lv[k]); }
    else if (cap) { let left = false; for (const k of LAYERS) if (cap[k] !== undefined) { cap[k] += GIVE * dt; if (lv[k] > cap[k]) { lv[k] = cap[k]; left = true; } else delete cap[k]; } if (!left) cap = null; }
    return lv;
  }

  function report(t0 = 0) {
    const L = rests.filter(r => r.d >= LONG);
    return Object.assign({ rests: rests.length, restS: rests.reduce((s, r) => s + r.d, 0), longs: L.length, longS: L.reduce((s, r) => s + r.d, 0), longest: L.length ? Math.max(...L.map(r => r.d)) : 0, list: L.map(r => ({ e: r.t - t0, d: r.d })) }, stats);
  }
  return { cues, levels, reset, resting, restFor, long, report, read, get rests() { return rests; }, LONG };
})();
if (typeof window !== 'undefined') window.QuietPause = QuietPause;
if (typeof module !== 'undefined' && module.exports) module.exports = { QuietPause };
