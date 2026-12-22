// safe-phase.js — Breathe: a safe-sounding opening, and cues held until the right breath phase.
// Written 2026-12-22 for the breath-heart-mind map task. Harshal said "Build both" (changes 1 and 2
// of breath-mind/breathe-changes-from-map.md). Drop-in; see safe-phase-edits.md for the two edit points.
//
// Why these two, in one line each:
//   Safe opening  — Hsueh/Deisseroth 2023 (Nature 615:292): a raised heart rate was "not intrinsically
//                   aversive" and became anxiety "only in risky contexts". So take the risk out of the
//                   room before setting any pace. The audio cues that read as risk are sudden onsets,
//                   rising loudness, rising brightness, and a source that approaches or circles.
//   Phase gating  — Garfinkel 2014 (J Neurosci 34:6573): fear stimuli are detected more easily and rated
//                   more intense at systole. Zelano 2016 (J Neurosci): fearful faces are identified
//                   faster during inhalation, and the effect is lost through the mouth. So keep anything
//                   with a sharp onset out of the early inhale, and off systole once beats are available.
//
// Asks the user nothing and shows nothing. Sound only.
// Inert in CALIB / RHYTHM / MONITOR so measurements stay comparable across sessions.

const SafePhase = (() => {
  const SAFE_S = 45;        // the safe-sounding opening, seconds from session start
  const EARLY_IN = 0.34;    // "early inhale" = first third of the breath in
  const BUDGET = 1.2;       // never shift a cue more than this; a late cue is worse than a mistimed one
  const SYSTOLE = 0.30;     // seconds after a beat to treat as systole

  // What each cue type is. sharp: has an onset you orient to. move: free to be retimed (pure ambience).
  const KIND = {
    bird:   { sharp: true,  move: true  },
    phrase: { sharp: true,  move: true  },
    beat:   { sharp: true,  move: false },   // rhythmic: softened in the opening, never retimed
    tick:   { sharp: true,  move: false },   // counted by the user: never touched
    wood:   { sharp: true,  move: false },
    bell:   { sharp: false, move: true  },
    om:     { sharp: false, move: false },
    chant:  { sharp: false, move: false },
    bloom:  { sharp: false, move: true  },
    soften: { sharp: false, move: true  },
    tone:   { sharp: false, move: true  },
    tour:   { sharp: false, move: false },
    tourChord: { sharp: false, move: false }
  };

  let beatSrc = null;       // () => array of recent beat times on the coach clock. None exists during a
                            // guided session today (the fingertip pulse runs only before and after one),
                            // so the cardiac half stays switched off until something calls setBeatSource.
  // In the opening, loudness, brightness and position may fall or drift freely but may only creep up.
  // A slow rise is not an approach cue; a sudden one is. These are the most a second may change by.
  const BED_RISE = 0.03;    // bed level per second
  const CUT_RISE = 1.12;    // filter cutoff, times per second
  const PAN_MOVE = 0.05;    // stereo position per second
  const LET_GO = 8;         // seconds over which the hold is let go afterwards

  let panNow = null, lastBed = null, lastCut = null, prevE = null, ceilGain = 0, freeLvl = 0, freePan = 0;
  const stats = { softened: 0, held: 0, shifted: 0, tooLate: 0, offSystole: 0, noPhase: 0 };

  function setBeatSource(fn) { beatSrc = typeof fn === 'function' ? fn : null; }

  function reset() {
    panNow = null; lastBed = null; lastCut = null; prevE = null; ceilGain = 0; freeLvl = 0; freePan = 0;
    for (const k in stats) stats[k] = 0;
  }

  function bypass(st) {
    // globals from breathe.html; guard in case the module is loaded standalone
    try { if (CALIB || RHYTHM || MONITOR) return true; } catch (e) { }
    return !st;
  }

  function inSafeWindow(st) { return st.e < SAFE_S || st.phase === 'opening'; }

  // --- the breath phase at a given time, from the coach's own turning points ---
  // Returns { inhale, frac, T, half } or null when the breath is not readable.
  // frac is how far through the current half-breath, 0..1. Beyond the newest turning point this is a
  // prediction from the last breath's length, so it degrades gracefully rather than guessing wildly.
  function breathPhase(coach, t) {
    if (!coach || !coach.ext || coach.ext.length < 2) return null;
    let last = null;
    for (let i = coach.ext.length - 1; i >= 0; i--) if (coach.ext[i].t <= t) { last = coach.ext[i]; break; }
    if (!last || last.dist) return null;                 // across a movement gap: unknown
    const B = coach.breaths;
    if (!B || !B.length) return null;
    const T = B[B.length - 1].T;
    if (!(T > 1.5 && T < 30)) return null;   // 2–40 breaths a minute; the dt test below is the real guard
    const dt = t - last.t;
    if (dt > 1.5 * T) return null;                       // too long since a turning point to trust
    const half = T / 2;
    let inhale;
    try { inhale = coach._isStart(last); } catch (e) { return null; }
    return { inhale, frac: Math.min(1, dt / half), T, half, lastT: last.t };
  }

  function isEarlyInhale(p) { return !!p && p.inhale && p.frac < EARLY_IN; }

  // --- systole, only if beat times pass a quality gate ---
  function beatGate(t) {
    if (!beatSrc) return null;
    let B; try { B = beatSrc(); } catch (e) { return null; }
    if (!Array.isArray(B) || B.length < 8) return null;
    const R = B.slice(-12), iv = [];
    for (let i = 1; i < R.length; i++) iv.push(R[i] - R[i - 1]);
    if (!iv.length) return null;
    const m = iv.reduce((a, b) => a + b, 0) / iv.length;
    if (!(m > 0.3 && m < 1.6)) return null;
    const sd = Math.sqrt(iv.reduce((a, b) => a + (b - m) * (b - m), 0) / iv.length);
    if (sd / m > 0.25) return null;                       // jittery: likely the double-count in heart_core
    const newest = R[R.length - 1];
    if (t - newest > 3 || t < newest - 0.1) return null;  // stale, or we would be extrapolating too far
    return { m, newest };
  }

  function inSystole(t, g) {
    if (!g) return false;
    const since = (t - g.newest) % g.m;
    return since >= 0 && since < SYSTOLE;
  }

  // --- what step() calls ---

  // Hold the soundscape still during the opening: nothing may get louder, brighter, or move across the
  // stereo field, because those are the three things that read as something approaching.
  // Loudness and brightness are held only while the phase is 'opening' (after it they follow the breath,
  // and a cap that may only creep up would pin that swell to its quietest point). The position is held
  // for the whole window. Both are let go gradually, so the end of the opening is not itself a jump.
  function levels(lv, st) {
    if (bypass(st) || !lv) return lv;
    const dt = prevE === null ? 0.1 : Math.max(0.01, Math.min(1, st.e - prevE)); prevE = st.e;
    const safe = inSafeWindow(st), opening = st.phase === 'opening';
    if (panNow === null) { if (!safe) return lv; panNow = lv.pan || 0; lastBed = lv.bed || 0; lastCut = lv.cut || 0; }
    if (!safe) ceilGain = 0;
    freeLvl = opening ? 0 : Math.min(1, freeLvl + dt / LET_GO); freePan = safe ? 0 : Math.min(1, freePan + dt / LET_GO);

    if (lv.bed !== undefined) {                      // may fall freely, may only creep up
      if (opening) lastBed = lv.bed = Math.min(lv.bed, lastBed + BED_RISE * dt);
      else lv.bed = lastBed + freeLvl * (lv.bed - lastBed);
    }
    if (lv.cut !== undefined) {                      // brightness: same, as a ratio
      if (opening) lastCut = lv.cut = Math.min(lv.cut, Math.max(lastCut, 200) * Math.pow(CUT_RISE, dt));
      else lv.cut = lastCut + freeLvl * (lv.cut - lastCut);
    }
    if (lv.pan !== undefined) {                      // the source may drift, never dart
      if (safe) { const step = PAN_MOVE * dt; panNow += Math.max(-step, Math.min(step, lv.pan - panNow)); lv.pan = panNow; }
      else lv.pan = panNow + freePan * (lv.pan - panNow);
    }
    return lv;
  }

  // Filter and retime the cues. Returns a new array; the originals are not mutated.
  function cues(list, coach, st) {
    if (bypass(st) || !Array.isArray(list) || !list.length) return list;
    const safe = inSafeWindow(st), out = [];
    let gate; try { gate = coach && coach.gate; } catch (e) { gate = null; }

    for (const src of list) {
      const K = KIND[src.type] || { sharp: false, move: false };
      let c = src;

      if (safe) {
        // Pure ambience with a sharp onset has no job in the first 45 s. Drop it.
        if (K.sharp && K.move) { stats.held++; continue; }
        // The pulse is functional. Soften it rather than remove it, and never touch a counted tick.
        if (src.type === 'beat' && gate !== 'count') {
          c = Object.assign({}, src); c.gain = (c.gain || 1) * 0.5; stats.softened++;
        }
        // Nothing may be louder than the loudest thing so far in the window.
        if (c.gain !== undefined) {
          if (c.gain > ceilGain && ceilGain > 0) { c = c === src ? Object.assign({}, src) : c; c.gain = ceilGain; stats.softened++; }
          else ceilGain = Math.max(ceilGain, c.gain);
        }
        out.push(c);
        continue;
      }

      // After the opening: keep sharp onsets out of the early inhale, and off systole.
      if (K.sharp && K.move) {
        const p = breathPhase(coach, src.at);
        if (!p) { stats.noPhase++; out.push(src); continue; }
        let at = src.at;
        if (isEarlyInhale(p)) at = p.lastT + EARLY_IN * p.half;       // wait out the early inhale
        const bg = beatGate(at);
        if (bg && inSystole(at, bg)) { at += SYSTOLE - ((at - bg.newest) % bg.m); stats.offSystole++; }
        const shift = at - src.at;
        if (shift <= 0) { out.push(src); continue; }
        if (shift > BUDGET) { stats.tooLate++; out.push(src); continue; }  // a late cue is worse than a mistimed one
        c = Object.assign({}, src); c.at = at; stats.shifted++;
        out.push(c);
        continue;
      }
      out.push(src);
    }
    return out;
  }

  function report() { return Object.assign({}, stats); }

  return { levels, cues, reset, setBeatSource, report, breathPhase, beatGate, inSystole, isEarlyInhale,
           get SAFE_S() { return SAFE_S; } };
})();
if (typeof window !== 'undefined') window.SafePhase = SafePhase;   // a top-level const is not a property of window, and the page asks for window.SafePhase
if (typeof module !== 'undefined' && module.exports) module.exports = { SafePhase };
