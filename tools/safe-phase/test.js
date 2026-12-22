// Tests for safe-phase.js. Run: node safe_phase_test.js
const { SafePhase } = require('../../safe-phase.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('  FAIL ' + m); } };

// A fake coach with pol = -1, so _isStart(e) is e.max: breathing in begins at a max turning point.
function mkCoach(T, n = 10, gate = null) {
  const ext = [];
  for (let i = 0; i < n; i++) {
    ext.push({ t: i * T / 2, v: 0, max: i % 2 === 0, dist: false });   // even index = start of breath in
  }
  return { pol: -1, gate, ext, breaths: [{ t: 0, T }], _isStart(e) { return this.pol > 0 ? !e.max : e.max; } };
}
const stAt = (e, phase = 'guiding') => ({ e, phase, swell: 0, pos: 0 });

console.log('1. breath phase read from the turning points');
{
  const T = 5, c = mkCoach(T);
  const a = SafePhase.breathPhase(c, 0.2);       // just after a start: inhaling
  ok(a && a.inhale === true, 'just after a start reads as breathing in');
  ok(a && a.frac < 0.34, 'and as the early part of it');
  ok(SafePhase.isEarlyInhale(a), 'isEarlyInhale true there');
  const b = SafePhase.breathPhase(c, T / 2 + 0.2);  // just after a peak: exhaling
  ok(b && b.inhale === false, 'just after a peak reads as breathing out');
  ok(!SafePhase.isEarlyInhale(b), 'isEarlyInhale false there');
  const d = SafePhase.breathPhase(c, 1.1);          // late in the breath in
  ok(d && d.inhale === true && d.frac > 0.34, 'late in the breath in is still breathing in, not early');
  ok(!SafePhase.isEarlyInhale(d), 'and is not gated');
}

console.log('2. unreadable breath gives null, never a guess');
{
  ok(SafePhase.breathPhase(null, 1) === null, 'no coach');
  ok(SafePhase.breathPhase({ ext: [], breaths: [] }, 1) === null, 'no turning points');
  const c = mkCoach(5); c.breaths = [];
  ok(SafePhase.breathPhase(c, 1) === null, 'no breaths yet');
  const g = mkCoach(5); g.ext[g.ext.length - 1].dist = true;
  ok(SafePhase.breathPhase(g, g.ext[g.ext.length - 1].t + 0.1) === null, 'across a movement gap');
  const s = mkCoach(5);
  ok(SafePhase.breathPhase(s, 500) === null, 'long after the last turning point');
}

console.log('3. the safe opening drops sharp ambience and holds levels down');
{
  SafePhase.reset();
  const c = mkCoach(5), st = stAt(10, 'guiding');
  const out = SafePhase.cues([
    { type: 'bird', at: 10, gain: 1 }, { type: 'phrase', at: 10, gain: 1 },
    { type: 'bell', at: 10 }, { type: 'om', at: 10 }, { type: 'beat', at: 10, gain: 1 }
  ], c, st);
  const types = out.map(o => o.type);
  ok(!types.includes('bird') && !types.includes('phrase'), 'bird and phrase are dropped in the opening');
  ok(types.includes('bell') && types.includes('om'), 'slow-onset cues are kept');
  const beat = out.find(o => o.type === 'beat');
  ok(beat && beat.gain === 0.5, 'the pulse is softened, not removed (' + (beat && beat.gain) + ')');
  ok(SafePhase.report().held === 2, 'two cues held');
}

console.log('4. a counted tick is never touched');
{
  SafePhase.reset();
  const c = mkCoach(5, 10, 'count'), st = stAt(10);
  const out = SafePhase.cues([{ type: 'tick', at: 10, n: 3 }, { type: 'beat', at: 10, gain: 1 }], c, st);
  ok(out.find(o => o.type === 'tick'), 'the tick survives');
  const beat = out.find(o => o.type === 'beat');
  ok(beat && beat.gain === 1, 'and with the count practice on, the pulse is left alone too');
}

console.log('5. in the opening, levels may fall or drift but only creep up');
{
  SafePhase.reset();
  const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
  let lv = { bed: 0.5, cut: 2000, pan: 0.3 };
  SafePhase.levels(lv, stAt(5, 'opening'));
  ok(near(lv.bed, 0.5) && near(lv.cut, 2000) && near(lv.pan, 0.3), 'the opening values pass through unchanged');

  lv = { bed: 0.9, cut: 5000, pan: -0.8 };
  SafePhase.levels(lv, stAt(5.1, 'opening'));           // dt = 0.1 s
  ok(near(lv.bed, 0.503), 'a sudden jump in loudness is held to a creep (' + lv.bed.toFixed(4) + ')');
  ok(lv.cut > 2000 && lv.cut < 2030, 'a sudden brightening is held to a creep (' + lv.cut.toFixed(1) + ')');
  ok(near(lv.pan, 0.295), 'the source may not dart across the field (' + lv.pan.toFixed(4) + ')');

  lv = { bed: 0.2, cut: 900, pan: 0.9 };
  SafePhase.levels(lv, stAt(5.2, 'opening'));
  ok(near(lv.bed, 0.2) && near(lv.cut, 900), 'quieter and duller passes straight through');

  lv = { bed: 0.9, cut: 5000, pan: 0.9 };
  SafePhase.levels(lv, stAt(5.3, 'opening'));
  ok(near(lv.bed, 0.203), 'and cannot leap back up afterwards (' + lv.bed.toFixed(4) + ')');

  // the point of a rate limit rather than a freeze: the opening still arrives where the design wants it
  SafePhase.reset();
  let e = 0, bed = 0;
  for (let i = 0; i < 450; i++) { e += 0.1; const l = { bed: 0.9, cut: 7000, pan: 0 }; SafePhase.levels(l, stAt(e, 'opening')); bed = l.bed; }
  ok(bed > 0.89, 'over the 45 s opening the bed still reaches its target (' + bed.toFixed(3) + ')');

  SafePhase.reset();
  lv = { bed: 0.9, cut: 5000, pan: -0.9 };
  SafePhase.levels(lv, stAt(120, 'guiding'));
  ok(near(lv.bed, 0.9) && near(lv.cut, 5000) && near(lv.pan, -0.9), 'after the opening nothing is held back at all');
}

console.log('6. after the opening, a sharp cue is moved out of the early breath in');
{
  SafePhase.reset();
  const T = 5, c = mkCoach(T, 40), st = stAt(120);
  const startT = 10;                                   // index 4 = a start at t=10
  const out = SafePhase.cues([{ type: 'bird', at: startT + 0.1, gain: 1 }], c, st);
  ok(out.length === 1, 'the cue is kept, not dropped');
  const want = startT + 0.34 * (T / 2);
  ok(Math.abs(out[0].at - want) < 1e-9, 'moved to the end of the early breath in (' + out[0].at.toFixed(3) + ' vs ' + want.toFixed(3) + ')');
  ok(SafePhase.report().shifted === 1, 'counted as shifted');
}

console.log('7. a cue already on the breath out is left exactly as it was');
{
  SafePhase.reset();
  const T = 5, c = mkCoach(T, 40), st = stAt(120);
  const at = 12.6;                                     // just after the peak at t=12.5
  const out = SafePhase.cues([{ type: 'bird', at, gain: 1 }], c, st);
  ok(out[0].at === at, 'untouched');
  ok(out[0] === undefined || SafePhase.report().shifted === 0, 'nothing shifted');
}

console.log('8. a shift bigger than the budget is abandoned, the cue still plays');
{
  SafePhase.reset();
  const T = 20, c = mkCoach(T, 40), st = stAt(200);    // half-breath 10 s, early third = 3.4 s
  const out = SafePhase.cues([{ type: 'bird', at: 40.05, gain: 1 }], c, st);
  ok(out.length === 1 && out[0].at === 40.05, 'played on time rather than pushed over a second late');
  ok(SafePhase.report().tooLate === 1, 'counted as too late to move');
}

console.log('9. rhythmic and slow cues are never retimed after the opening');
{
  SafePhase.reset();
  const c = mkCoach(5, 40), st = stAt(120);
  const list = [{ type: 'beat', at: 10.1, gain: 1 }, { type: 'tick', at: 10.1 }, { type: 'om', at: 10.1 }, { type: 'chant', at: 10.1 }];
  const out = SafePhase.cues(list, c, st);
  ok(out.length === 4 && out.every((o, i) => o.at === list[i].at), 'all four land unchanged');
  ok(SafePhase.report().shifted === 0, 'nothing shifted');
}

console.log('10. the cardiac half is inert until a beat source is set');
{
  SafePhase.reset();
  ok(SafePhase.beatGate(10) === null, 'no beat source, no gate');
  SafePhase.setBeatSource(() => { const B = []; for (let i = 0; i < 12; i++) B.push(i * 0.8); return B; });
  const g = SafePhase.beatGate(9.4);
  ok(g && Math.abs(g.m - 0.8) < 1e-9, 'a clean 75/min beat passes the gate');
  ok(SafePhase.inSystole(8.8 + 0.1, g) === true, 'just after a beat is systole');
  ok(SafePhase.inSystole(8.8 + 0.5, g) === false, 'mid-cycle is not');
  SafePhase.setBeatSource(() => { const B = []; for (let i = 0; i < 12; i++) B.push(i * 0.8 + (i % 2 ? 0.3 : 0)); return B; });
  ok(SafePhase.beatGate(9.4) === null, 'an alternating short-long beat (the heart_core double count) is refused');
  SafePhase.setBeatSource(() => [1, 2, 3]);
  ok(SafePhase.beatGate(3.2) === null, 'too few beats is refused');
  SafePhase.setBeatSource(() => { const B = []; for (let i = 0; i < 12; i++) B.push(i * 0.8); return B; });
  ok(SafePhase.beatGate(100) === null, 'a stale beat stream is refused');
  SafePhase.setBeatSource(null);
}

console.log('11. a sharp cue is pushed off systole as well as off the early breath in');
{
  SafePhase.reset();
  const T = 5, c = mkCoach(T, 40), st = stAt(120);
  // beats ending at 12.5, none in the future: the gate refuses a stream it would have to run backwards through
  SafePhase.setBeatSource(() => { const B = []; for (let i = 11; i >= 0; i--) B.push(12.5 - i * 0.8); return B; });
  // 12.6 is on the breath out already, but 0.1 s after the beat at 12.5, so inside systole
  const out = SafePhase.cues([{ type: 'bird', at: 12.6, gain: 1 }], c, st);
  ok(out[0].at > 12.6, 'moved later (' + out[0].at.toFixed(3) + ')');
  const g = SafePhase.beatGate(out[0].at);
  ok(!SafePhase.inSystole(out[0].at, g), 'and now lands off systole');
  ok(SafePhase.report().offSystole === 1, 'counted');
  SafePhase.setBeatSource(null);
}

console.log('12. an unreadable breath means the cue plays untouched, never guessed at');
{
  SafePhase.reset();
  const c = mkCoach(5, 40); c.breaths = [];
  const out = SafePhase.cues([{ type: 'bird', at: 10.1, gain: 1 }], c, stAt(120));
  ok(out.length === 1 && out[0].at === 10.1, 'played as scheduled');
  ok(SafePhase.report().noPhase === 1, 'counted as unreadable');
}

console.log('13. the originals are never mutated');
{
  SafePhase.reset();
  const c = mkCoach(5, 40), src = { type: 'bird', at: 10.1, gain: 1 };
  SafePhase.cues([src], c, stAt(120));
  ok(src.at === 10.1 && src.gain === 1, 'the conductor keeps its own object intact');
}

console.log('14. an empty or odd cue list is handled');
{
  SafePhase.reset();
  const c = mkCoach(5, 40);
  ok(SafePhase.cues([], c, stAt(120)).length === 0, 'empty list');
  const unknown = SafePhase.cues([{ type: 'somethingNew', at: 10.1 }], c, stAt(120));
  ok(unknown.length === 1 && unknown[0].at === 10.1, 'an unknown cue type passes through untouched');
  ok(SafePhase.levels(null, stAt(10)) === null, 'a missing lv is tolerated');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
