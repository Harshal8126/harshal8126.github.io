// own-breath.js — Breathe: the Guide practice. The sound goes with your own breath and helps it, in Harshal's order (23 Dec 2026, his words):
// "first analyze and figure out breathing pattern then make it even at that rate if thats not already and then slowly increase the exhale
// time and the pause after that". It has no pace to reach. It takes the place of the guide that led people slower (b95e68a), which forced the
// breath: Hemachandra, Yogashastra 6.4: "Mind does not get stability if it is put to trouble through exercises of the breath."
// Texts, reasons, tests and limits: tools/own-breath/README.md
//
// The sound is your own breath, moment by moment. Only the part that needs help is played as you usually breathe it, and every breath in
// belongs to you: the sound never starts one before you do.
//   1 read    — goes with you and learns how long your breath in, breath out and rest usually are, and which of them wavers.
//   2 even    — the part that wavers (and only that one) is played at your own usual length. Then the sound lets go for a few breaths; it moves on
//               only when the breath stays even by itself. Nothing gets longer here. Skipped if the breath is already even.
//   3 longer  — the breath out fades a little later than yours, like a struck bell. If your breath comes along by itself, a little later still;
//               if it doesn't, the sound goes back. Never further than a quarter of a breath past what your breath does when let alone, and
//               never more than twice the breath in. The breath in is left as it is.
//   4 rest    — once the breath out has found its length, the sound sinks into quiet after it. Nobody is asked to hold: the quiet ends when
//               you breathe in. If the breath comes back with a catch, the quiet gets smaller.
//   Uneven, sighs, catches: first ten breaths of only going with you. Even again by itself: on from there, a step shorter. If not: back to 2.
//
// Pure: no DOM, no audio. Used by the Coach when coach.ownGuide is set; testable in node (tools/own-breath/).

const OwnBreath = (() => {
  const CFG = {
    readN: 9,        // breaths needed before it says anything about your breath
    seeN: 14,        // it looks at the last this many
    inOff: 0.17,     // a breath in that varies by more than this share of its length wavers; people sitting still: half under 0.08, three quarters under 0.15 (179 people); the sonar's own error 0.02–0.10
    outOff: 0.25,    // the same for the breath out; half under 0.14, three quarters under 0.23
    whole: 0.1, wholeX: 1.3,   // whole breaths that differ by less than this (half of people do) count as even unless a part wavers by a third more than the limits above
    badOff: 0.34,    // or this share of breaths caught, cut short or left unfinished
    ledN: 8,         // breaths with help, then…
    freeN: 6,        // …breaths let go: what stays is yours
    near: 1.15,      // while it evens, your usual lengths are taken from you again, but never more than this from the first reading
    keep: 1.1,       // even by itself: at most this × the limits above…
    triesN: 3,       // after this many rounds it may go on if the breath is even with help
    less: 0.65,      // …or clearly steadier than at the start
    step: 0.08,      // one step of a longer breath out (about 4% of the breath; people notice 6–10%, and a breath out up to a fifth longer than usual costs no extra catches)
    stepS: 0.15,     // s: and never a smaller step than the sonar can see taken up
    take: 0.5,       // it has come along when it went at least half of the way
    lookN: 5, waitN: 9,   // looks after 5 breaths, waits for 9 at most
    past: 0.25,      // never more than this share of your own breath past what it does by itself (guided people: no more catches and sighs up to here, more beyond)
    twice: 2,        // never more than twice the breath in (the old proportion of out to in)
    longN: 20,       // breaths of help before it lets go again, in steps 3 and 4
    homeS: 35,       // s: at the end the breath out eases back to its own length over this long
    restAt: 3, restS: 120,   // the rest gets its turn after three steps taken, or two minutes; the breath out may still grow by one small step after each letting go
    roomStep: 0.25, roomMax: 1,
    ahead: 0.3, smooth: 0.12, late: 0.2,   // s: how much of the chest curve's delay is taken back, over how long its slope is read, and what is left, the loudspeaker's own 0.1 s included
    beat: 0.22,      // s: smoothing of the curve the lengths are read from (takes most of the heartbeat out)
    flat: 0.065,     // a breath out flattens at its end, so its end is read about this share early; the sound must never cut it short
    finish: 0.7,     // s: the most the sound goes on with a breath in after you turned
    heard: 0.775,    // the fading tail counts as gone for the ear at this share of it (8% of its start)
    slew: 2.2,       // the sound never moves faster than this (whole breaths a second)
    duck: 0.62,      // the quiet after a breath out: the layers sink by up to this share
    backN: 10,       // after strain: only goes with you for this many breaths
    backs: 3,        // this often still uneven after that: it only goes with you…
    againN: 25       // …for this many breaths, then reads afresh
  };
  const med = a => { const b = a.slice().sort((x, y) => x - y), n = b.length; return !n ? NaN : n % 2 ? b[n >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2; };
  // how much a part wavers: half the width of its middle 70%, as a share of its usual length. (The median deviation used elsewhere overlooks a third of odd breaths, and here those are the point.)
  const at = (b, p) => { const x = p * (b.length - 1), i = Math.floor(x); return b[i] + (x - i) * ((b[i + 1] ?? b[i]) - b[i]); }, spread = a => { const m = med(a), b = a.slice().sort((x, y) => x - y); return m > 0 ? (at(b, 0.85) - at(b, 0.15)) / 2 / m : 0; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = x => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x, 0, 1));
  const f1 = x => x.toFixed(1);

  const fresh = () => ({ step: 'read', led: false, n: 0, recs: [], seg: null, lp: null, ref: null, off: { in: false, out: false }, L: { in: null, out: null }, w: { in: 0, out: 0 }, force: 1,
    out0: null, had: null, goal: null, cap: null, since: 0, refused: 0, steps: 0, tries: 0, rough: 0, backs: 0, hold: 0, room: 0, kept: null, quiet: 0,
    h: null, pos: 0.3, lastT: null, curve: [], ledS: 0, times: {}, log: [], free: [] });
  const get = c => c.obs || (c.obs = fresh());

  // what is uneven in these breaths?
  function pattern(R) {
    const g = k => R.map(r => r[k]), bad = R.filter(r => r.bad).length / R.length;
    return { n: R.length, in: med(g('in')), out: med(g('out')), rest: med(g('rest')), T: med(g('T')), d: med(g('d')), spIn: spread(g('in')), spOut: spread(g('out')), spT: spread(g('T')), bad };
  }
  const soft = p => p.spT <= CFG.whole ? CFG.wholeX : 1;   // when breath after breath lasts the same, its two parts may differ more
  const offOf = p => { const x = soft(p), o = { in: p.spIn > x * CFG.inOff, out: p.spOut > x * CFG.outOff }; if (!o.in && !o.out && p.bad >= CFG.badOff) o.in = o.out = true; return o; };
  const names = o => o.in && o.out ? 'breath in and your breath out' : o.in ? 'breath in' : 'breath out';

  function go(c, O, step, t, why) { O.step = step; O.n = 0; O.times[step] = O.times[step] ?? t; O.log.push({ t, step, led: O.led }); c.ev(t, why); }
  function help(O, on) { O.led = on; O.n = 0; }

  // --- one finished breath: from the start of a breath in to the start of the next. Cut here from the same curve the sound goes by, not from the
  // Coach's list: that one leaves out breaths with a long rest (their quick part looks like a movement next to it), and rests are welcome here ---
  function cut(c, O, t, y) {   // turning points: the breath has to turn back by 30% of its size
    const S = O.seg || (O.seg = { dir: 0, hi: y, hit: t, lo: y, lot: t, E: [] });
    if (S.dir >= 0) { if (y > S.hi) { S.hi = y; S.hit = t; } if (y < S.hi - 0.3) { S.E.push({ t: S.hit, y: S.hi, max: true }); S.dir = -1; S.lo = y; S.lot = t; } }
    if (S.dir <= 0) { if (y < S.lo) { S.lo = y; S.lot = t; } if (y > S.lo + 0.3) { S.E.push({ t: S.lot, y: S.lo, max: false }); S.dir = 1; S.hi = y; S.hit = t; whole(c, O, t); } }
    if (S.E.length > 8) S.E.shift();
  }
  function whole(c, O, now) {
    const E = O.seg.E, n = E.length; if (n < 3 || E[n - 1].max || !E[n - 2].max || E[n - 3].max) return; const s0 = E[n - 3], pk = E[n - 2], s1 = E[n - 1];
    const at = calm(O.curve, s0.t - 0.05, s1.t + 0.05), k = at.findIndex(q => q.t >= pk.t - 1e-6); if (at.length < 12 || k < 2 || k > at.length - 3) { O.lp = null; return; }
    const near3 = i => (at[Math.max(0, i - 1)].z + at[i].z + at[Math.min(at.length - 1, i + 1)].z) / 3, z0 = near3(0), z1 = near3(at.length - 1), zp = near3(k), amp = zp - (z0 + z1) / 2, size = pk.y - (s0.y + s1.y) / 2; if (!(amp > 0) || !(size > 0.25)) { O.lp = null; return; }
    const cross = (i, l) => { const a = at[i - 1], b = at[i]; return a && b.z !== a.z ? a.t + (b.t - a.t) * clamp((l - a.z) / (b.z - a.z), 0, 1) : b.t; };   // the moment it crosses a level, between two points
    let i = k, l = z0 + 0.1 * (zp - z0); while (i > 0 && at[i - 1].z > l) i--; const on = cross(i, l); l = zp - 0.12 * amp; i = k; while (i > 0 && at[i - 1].z > l) i--; const u = cross(i, l); i = k; while (i < at.length - 1 && at[i].z > l) i++; const d = cross(i, l);
    l = z1 + 0.1 * (zp - z1); while (i < at.length - 1 && at[i].z > l) i++; const top = (u + d) / 2, off = cross(i, l);   // full = the middle of the top
    let ex = null, ck = 0, dir = 1; for (const q of at) { const dd = q.t < pk.t ? 1 : -1; if (dd !== dir) { dir = dd; ex = null; } const y = q.z * dd; if (ex === null || y >= ex) ex = y; else if (ex - y >= 0.2 * amp) { ck++; ex = y; } }   // turned back on itself on the way
    if (top - on < 0.2) { O.lp = null; return; }
    const A = O.lp, p = O.lp = { on, top, off, amp, ck, fin: Math.abs(z1 - z0) / amp, d: amp, end: s1.t }; if (!A || Math.abs(A.end - s0.t) > 0.35) return;
    const T = on - A.on, inn = A.top - A.on, out = Math.min(A.off, on) - A.top, rest = Math.max(0, on - A.off); if (!(T > 1.4 && T < 25) || !(out > 0.25)) return;
    const m = O.recs.length >= 4 ? med(O.recs.slice(-6).map(r => r.T)) : T, lift = rest >= 2 ? liftOf(at, on, top, amp) : null;
    const r = { t: A.on, T, in: inn, out, rest, d: A.d, bad: !!(A.ck > 0 || A.fin > 0.5 || T < 0.65 * m), led: O.led, rs: lift };
    O.recs.push(r); if (O.recs.length > 400) O.recs.shift(); O.n++; O.since++;
    if (c.phase === 'guiding' && !c.openLoop) decide(c, O, r, now);
  }
  // the curve smoothed both ways (no delay, it's in the past): the heartbeat moves the chest too, and on a small breath it looks like catches
  function calm(C, a, b) {
    const w = CFG.beat, out = []; let i0 = 0; while (i0 < C.length && C[i0].t < a - 3 * w) i0++;
    for (let i = i0; i < C.length && C[i].t <= b; i++) { if (C[i].t < a) continue; let s = 0, n = 0; for (let j = i; j >= 0 && C[i].t - C[j].t < 2.5 * w; j--) { const g = Math.exp(-0.5 * ((C[i].t - C[j].t) / w) ** 2); s += g * C[j].z; n += g; } for (let j = i + 1; j < C.length && C[j].t - C[i].t < 2.5 * w; j++) { const g = Math.exp(-0.5 * ((C[i].t - C[j].t) / w) ** 2); s += g * C[j].z; n += g; } out.push({ t: C[i].t, z: s / n }); }
    return out;
  }
  // after a rest of 2 s or more: how quickly the breath in starts, against an even one (Kriya: after real stillness it starts again softly, after a held breath with a catch)
  function liftOf(at, on, top, amp) { const y = x => { let b = at[0]; for (const q of at) if (Math.abs(q.t - x) < Math.abs(b.t - x)) b = q; return b.z; }; return (y(on + 0.6) - y(on)) / (amp * 0.6 / Math.max(0.6, top - on)); }
  const last = (O, k) => O.recs.slice(-k), freeLast = O => O.recs.slice(-Math.min(O.n, CFG.freeN)).slice(O.n >= 5 ? 1 : 0);   // the first breath after letting go still carries the sound

  function decide(c, O, r, t) {
    if (O.step === 'with') { if (O.n < CFG.againN) return; O.step = 'read'; O.backs = CFG.backs - 1; O.force = 0.5; O.tries = 0; }   // it only went with you for a while: read afresh, and help at half strength
    if (O.hold > 0) {   // after strain: only going with you. Even again by itself: it takes up where it was, one step shorter; still uneven: back to evenness
      O.hold--; if (O.hold > 0) return; const p = pattern(last(O, CFG.backN - 2)), o = offOf(p), was = O.was; O.was = null;
      if (was && !o.in && !o.out) { O.L = { in: p.in, out: was.had }; O.had = O.goal = O.L.out = clamp(was.had - Math.max(CFG.step * was.had, CFG.stepS), Math.min(p.out, was.had), was.had); O.step = was.step; O.room = Math.max(0, was.room - CFG.roomStep); help(O, true); O.since = -1e9; c.ev(t, 'even again by itself – the sound helps again, a step shorter'); return; }
      O.backs++; if (O.backs >= CFG.backs) { go(c, O, 'with', t, 'your breath stays restless – for a while the sound only goes with you (Hemachandra: forced breath stirs the mind)'); return; }
      if (!O.ref) { O.step = 'read'; return; }
      O.off = o.in || o.out ? o : { in: false, out: true }; O.room = 0; O.L = { in: O.ref.in, out: O.ref.out }; help(O, true); go(c, O, 'even', t, `not even by itself – the sound plays your ${names(O.off)} at your own usual length`); return;
    }
    if (O.step === 'read') {
      if (O.recs.length < CFG.readN) return;
      const p = O.ref = pattern(last(O, CFG.seeN)); O.off = offOf(p); O.L = { in: p.in, out: p.out }; O.kept = { in: p.in, out: p.out };
      const say = `your breath: in ${f1(p.in)} s, out ${f1(p.out)} s, rest ${f1(p.rest)} s; the breath in varies ${Math.round(100 * p.spIn)}%, the breath out ${Math.round(100 * p.spOut)}%`;
      if (O.off.in || O.off.out) { help(O, true); go(c, O, 'even', t, `${say} – the sound plays your ${names(O.off)} at your own usual length`); }
      else toLonger(c, O, t, `${say} – already even, nothing to smooth`);
      return;
    }
    if (O.step === 'even') {
      if (O.led) { if (O.n >= CFG.ledN) { O.ledP = pattern(last(O, CFG.ledN)); help(O, false); } return; }
      if (O.n < CFG.freeN) return;
      const p = pattern(freeLast(O)), q = O.ref, ok = k => p[k === 'in' ? 'spIn' : 'spOut'] <= Math.max(CFG.keep * soft(p) * CFG[k + 'Off'], CFG.less * q[k === 'in' ? 'spIn' : 'spOut']);
      if ((!O.off.in || ok('in')) && (!O.off.out || ok('out')) && p.bad < Math.max(CFG.badOff, q.bad)) { toLonger(c, O, t, `your breath stays even by itself (in varies ${Math.round(100 * p.spIn)}%, out ${Math.round(100 * p.spOut)}%)`); return; }
      O.tries++;
      const h = O.ledP; if (h && ((O.off.in && (h.in < 0.6 * O.L.in || h.in > 1.6 * O.L.in)) || (O.off.out && (h.out < 0.6 * O.L.out || h.out > 1.6 * O.L.out)) || (O.off.in && h.spIn > 1.3 * Math.max(q.spIn, p.spIn, CFG.inOff)) || (O.off.out && h.spOut > 1.3 * Math.max(q.spOut, p.spOut, CFG.outOff)))) { O.force *= 0.5; if (O.force < 0.4) { O.led = false; go(c, O, 'with', t, 'the help makes your breath less even – for a while the sound only goes with you'); return; } c.ev(t, 'the help pulled at your breath instead of steadying it – half as much of it'); }
      if (O.tries >= CFG.triesN && h && (!O.off.in || h.spIn <= soft(h) * CFG.inOff) && (!O.off.out || h.spOut <= soft(h) * CFG.outOff)) { const keep = O.off.in; toLonger(c, O, t, 'your breath is even while the sound helps it, not yet without – it goes on helping'); O.off = { in: keep, out: false }; return; }
      const o = offOf(p); if (o.in || o.out) O.off = o; const own = k => clamp(p[k], q[k] / CFG.near, q[k] * CFG.near); O.L = { in: own('in'), out: own('out') };   // your usual lengths, read again from the breaths the sound let go of; it goes with you if they changed, a little at most
      c.ev(t, `not even by itself yet (in varies ${Math.round(100 * p.spIn)}%, out ${Math.round(100 * p.spOut)}%) – the sound helps your ${names(O.off)} again`); help(O, true); return;
    }
    // steps 3 and 4
    if (O.led) {
      const W = last(O, 8), p = pattern(W), lim = 1.5, s = O.ref;
      const rough = O.n >= 8 && (p.spIn > Math.max(lim * CFG.inOff, 1.2 * s.spIn) || p.spOut > Math.max(lim * CFG.outOff, 1.2 * s.spOut) || p.bad >= Math.max(0.5, s.bad + 0.25));
      O.rough = rough ? O.rough + 1 : 0; if (O.rough >= 2) { retreat(c, t, 'your breath turned uneven'); return; }
      if (O.goal > O.had + 0.01 && O.since >= CFG.lookN) {   // an offer is open: did the breath out come along?
        const o = med(last(O, CFG.lookN).map(q => q.out)), f = (o - O.had) / (O.goal - O.had);
        if (f >= CFG.take) {
          if (!O.again) { O.again = true; O.since = 0; }   // each step twice before the next (Desikachar's way of lengthening)
          else { O.again = false; O.had = O.goal; O.steps++; O.refused = 0; O.L.out = O.goal;
            if (O.goal >= O.cap * 0.985) { if (O.step === 'longer') toRest(c, O, t, `your breath out took it up: ${f1(o)} s, that is far enough for now`); else c.ev(t, `your breath out took it up: ${f1(o)} s`); }
            else if (O.step === 'longer' && (O.steps >= CFG.restAt || t - O.longT > CFG.restS)) toRest(c, O, t, `your breath out came along by itself (${f1(o)} s)`);
            else if (O.step === 'longer') offer(c, O, t, `your breath out came along by itself (${f1(o)} s)`); else c.ev(t, `your breath out came along by itself (${f1(o)} s)`); }
        } else if (O.since >= (f > 0.2 ? CFG.waitN + 3 : CFG.waitN)) { O.again = false; O.refused++; O.goal = O.L.out = O.had; c.ev(t, `your breath out stays at ${f1(o)} s – the sound goes back to it`); if (O.step === 'longer' && O.refused >= 2) { toRest(c, O, t, 'your breath out has found its length'); return; } }   // no new offer until it has let go once
      }
      if (O.step === 'rest' && O.n % 5 === 0) { const R = W.slice(-5), hard = R.some(q => q.rs !== null && q.rs !== undefined && q.rs > 1.6) || p.bad >= s.bad + 0.25, was = O.room; O.room = clamp(O.room + (hard ? -CFG.roomStep : CFG.roomStep), 0, CFG.roomMax); if (hard && was > 0) c.ev(t, 'the breath came back with a catch – less quiet after the breath out'); }
      if (O.n >= CFG.longN) { help(O, false); }
      return;
    }
    if (O.n < CFG.freeN) return;
    const F = freeLast(O), p = pattern(F); O.free.push({ t, in: p.in, out: p.out, rest: p.rest, T: p.T, spIn: p.spIn, spOut: p.spOut });
    if (p.spIn > 1.5 * Math.max(CFG.inOff, 0.8 * O.ref.spIn) || p.spOut > 1.5 * Math.max(CFG.outOff, 0.8 * O.ref.spOut)) { O.unev = (O.unev || 0) + 1; if (O.unev >= 2) { O.unev = 0; O.tries = 0; O.off = offOf(p); if (!O.off.in && !O.off.out) O.off.out = true; const q = pattern(last(O, CFG.seeN)); O.L = { in: q.in, out: p.out }; O.room = 0; help(O, true); go(c, O, 'even', t, `let go, your breath wavers again – back to evening it at your own length`); return; } } else O.unev = 0;
    const own = p.out, open = O.goal > O.had + 0.01; O.cap = capOf(p); O.had = clamp(O.had, own, Math.max(own, O.cap)); O.goal = O.L.out = Math.min(Math.max(O.goal, O.had), Math.max(O.cap, O.had)); help(O, true);
    if (O.had >= O.cap * 0.97) { O.goal = O.L.out = O.had; if (O.step === 'longer') toRest(c, O, t, 'your breath out is long enough'); }
    else if (O.step === 'longer' && t - O.longT > CFG.restS) { toRest(c, O, t, `let go, your breath out is ${f1(own)} s by itself`); offer(c, O, t); }
    else if (open && O.goal > O.had + 0.01) { O.since = 0; }   // the offer it was at stands
    else offer(c, O, t, `let go, your breath out is ${f1(own)} s by itself`);   // one small step after each letting go, in the rest step too: the breath may loosen as time goes on
    O.ownWas = own;
  }
  const capOf = p => Math.min(p.out + CFG.past * p.T, CFG.twice * p.in * 1.0001 > p.out ? Math.max(p.out, CFG.twice * p.in) : p.out);
  function toLonger(c, O, t, why) {
    const p = pattern(O.step === 'read' ? last(O, CFG.seeN) : freeLast(O)), q = pattern(last(O, CFG.seeN)); O.out0 = O.had = O.ownWas = p.out; O.cap = capOf({ out: p.out, in: q.in, T: q.T }); O.L = { in: q.in, out: p.out }; O.refused = 0; O.unev = 0; O.rough = 0; O.off = { in: false, out: false }; O.longT = t; help(O, true);
    if (O.cap < 1.04 * p.out) { O.step = 'longer'; O.goal = p.out; toRest(c, O, t, `${why}; your breath out is already long`); return; }
    go(c, O, 'longer', t, `${why} – now the breath out may fade a little later`); offer(c, O, t);
  }
  function offer(c, O, t, why) { O.goal = O.L.out = Math.min(O.had + Math.max(CFG.step * O.had, CFG.stepS), O.cap); O.since = 0; O.again = false; if (why) c.ev(t, `${why} – the sound's breath out fades after ${f1(O.goal)} s`); }
  function toRest(c, O, t, why) { O.goal = O.had; O.L.out = O.had; O.room = Math.max(O.room, CFG.roomStep); go(c, O, 'rest', t, `${why} – quiet after it, for as long as you like`); }
  // strain or unevenness: only go with you for a while, then even again at your own length
  function retreat(c, t, why) {
    const O = get(c); if (O.step === 'with' || O.step === 'read' || O.hold > 0) return;
    O.was = O.step === 'longer' || O.step === 'rest' ? { step: O.step, had: O.had, room: O.room } : null; O.room = 0; O.rough = 0; O.again = false; O.rests = (O.rests || 0) + 1; help(O, false); O.hold = CFG.backN; c.ev(t, `${why} – the sound only goes with you for ${CFG.backN} breaths`);
  }

  // --- the sound's place in the breath, 0 (out) … 1 (in), ~10× a second. live = where your chest is now, or null ---
  // the chest curve is smoothed over 0.45 s, so it runs almost half a second late – a quarter of a quick breath. Most of that is taken back here,
  // so the sound is in step with you instead of behind you
  function near(c, O, t) {
    const x = c.pol * c.lpv, ts = c.lastSampleT, q = O.q; if (!(c.liveHi > c.liveLo)) return null;
    if (!q || ts - q.ts > 1.5 || c.curK !== q.k) O.q = { ts, x, v: 0, k: c.curK, u: 0 }; else if (ts > q.ts) { const d = ts - q.ts, v = (x - q.x) / d; q.v += (1 - Math.exp(-d / CFG.smooth)) * (v - q.v); q.x = x; q.ts = ts; }
    O.z = x + c.pol * (c.slow || 0) + CFG.ahead * O.q.v;   // the same without the slow drift filter, for measuring lengths: that filter makes a long breath out look shorter
    return clamp((x + CFG.ahead * O.q.v - c.liveLo) / (c.liveHi - c.liveLo), -0.3, 1.3);
  }
  function place(c, t, live0) {
    const O = get(c), dt = O.lastT === null ? 0.1 : clamp(t - O.lastT, 0, 0.5); O.lastT = t; const live = live0 === null ? null : near(c, O, t);
    if (live === null) { O.h = O.seg = O.lp = null; O.quiet = Math.max(0, O.quiet - dt); return null; }
    O.curve.push({ t, y: live, z: O.z }); while (O.curve[0].t < t - 45) O.curve.shift(); cut(c, O, t, live);
    let h = O.h; if (!h) h = O.h = { dir: null, lo: live, tlo: t, hi: live, thi: t, s: null };
    // your turns, from the chest; each is dated the way whole() measures: a tenth of the way up, and the middle of the top
    const back = (l, second) => { const C = O.curve; let i = C.length - 1; const above = C[i].y > l; while (i > 0 && C[i - 1].y > l === above) i--; if (second) { const a2 = !above; while (i > 1 && C[i - 2].y > l === a2) i--; i--; } const a = C[i - 1], b = C[i]; return a && a.y !== b.y ? a.t + (b.t - a.t) * clamp((l - a.y) / (b.y - a.y), 0, 1) : C[i].t; };
    if (h.dir !== 'in') { if (live <= h.lo) h.lo = live; if (live <= h.lo + 0.06) h.tlo = t; if (live > h.lo + 0.16) { const known = h.dir === 'out'; h.dir = 'in'; h.hi = live; h.thi = t; h.s = known ? { dir: 'in', t0: back(h.lo + 0.1) - CFG.late, td: t, p0: O.pos } : null; } }
    if (h.dir !== 'out') { if (live >= h.hi - 0.02) { h.hi = Math.max(h.hi, live); h.thi = t; } if (live < h.hi - 0.14) { const known = h.dir === 'in'; h.dir = 'out'; h.lo = live; h.tlo = t; if (h.s && h.s.dir === 'in' && O.w.in > 0.5 && O.L.in && h.s.t0 + O.L.in - t < CFG.finish && h.s.t0 + O.L.in > t) { }   // cut a little short: the sound finishes it at your usual length
      else if (!h.s || h.s.dir === 'in') h.s = known ? { dir: 'out', t0: (back(h.hi - 0.12) + back(h.hi - 0.12, true)) / 2 - CFG.late, td: t, p0: O.pos } : null; } }
    // the close: the breath out comes back to its own length little by little, never all at once (after a far guide stops, people's breath is ragged for half a minute)
    if (c.phase === 'releasing' && O.led && O.had && (O.step === 'longer' || O.step === 'rest')) { const e = O.ending || (O.ending = { t, from: O.L.out, to: Math.min(O.L.out, O.ownWas ?? O.out0) }); O.L.out = e.from + (e.to - e.from) * clamp((t - e.t) / CFG.homeS, 0, 1); if (t - e.t > CFG.homeS) O.led = false; }
    const on = O.led && (c.phase === 'guiding' || c.phase === 'releasing'), k = 1 - Math.exp(-dt / 1.5), wi = on && O.off.in ? O.force : 0, wo = on && (O.off.out || O.step === 'longer' || O.step === 'rest') ? O.force : 0;
    O.w.in += k * (wi - O.w.in); O.w.out += k * (wo - O.w.out); if (on) O.ledS += dt;
    const me = clamp(live, 0, 1); let y = me, w = 0; const s = h.s;
    if (s && s.dir === 'in' && O.L.in) {
      const end = Math.max(s.t0 + O.L.in, s.td + 0.35); y = s.p0 + (1 - s.p0) * ease((t - s.td) / (end - s.td)); w = O.w.in;
      if (t >= end && w > 0.5 && (me >= 0.6 || t > end + 1.2)) { h.s = { dir: 'out', t0: end, td: t, p0: O.pos, first: true }; }   // your usual breath in is full here: the sound turns, you may follow (never while your chest is still low)
    } else if (s && s.dir === 'out' && O.L.out) {   // a struck bell: quick at first, then finer and finer, as a breath out falls by itself. It has faded for the ear when your breath out ends; the last trace runs into the rest
      const end = Math.max(s.t0 + O.L.out * (1 + CFG.flat), s.td + 0.35), x = Math.max(0, (t - s.td) / (end - s.td)) * CFG.heard, K = 2.2; y = x >= 1 ? 0 : s.p0 * (Math.exp(-K * x) - Math.exp(-K)) / (1 - Math.exp(-K)); w = O.w.out; if (s.first) { w = Math.max(w, O.w.in); if (w > O.w.out) y = Math.min(y, h.dir === 'in' ? 1 : me); }   // it turned before you did: it goes on falling, and joins you once you are lower
      if (t - end > Math.max(8, 1.5 * O.L.out)) { h.s = null; }   // no breath in seen for long: back to plain following
    }
    const goal = (1 - w) * me + w * y; O.pos += clamp(goal - O.pos, -CFG.slew * dt, CFG.slew * dt);
    const still = O.step === 'rest' && O.room > 0 && h.dir === 'out' && O.pos < 0.12 && live < 0.2; O.quiet += (1 - Math.exp(-dt / (still ? 0.9 : 0.35))) * ((still ? O.room : 0) - O.quiet);
    return O.pos;
  }
  // the quiet after a breath out: the layers sink, and come back with your breath in
  function levels(lv, c) { const O = c && c.obs; if (!O || !(O.quiet > 0.01) || !lv) return lv; const g = 1 - CFG.duck * O.quiet; for (const k of ['bed', 'pad', 'drone', 'rain', 'bub', 'song']) if (lv[k] !== undefined) lv[k] *= g; return lv; }

  function strain(c, t, why) { retreat(c, t, why || 'your breathing got harder'); }
  // earned end: resting quietly, even, for a while
  const settled = c => { const O = c.obs; return !!O && O.step === 'rest' && O.room >= CFG.roomMax && O.free.length >= 1; };
  function summary(c) {
    const O = c.obs; if (!O || !O.ref) return null; const from = c.phaseTimes.guiding ?? 1e9, till = c.phaseTimes.releasing ?? 1e9, sil = c.phaseTimes.silence ?? 1e9, close = c.phaseTimes.closing ?? 1e9;
    const G = O.recs.filter(r => r.t >= from && r.t < till), S = O.recs.filter(r => r.t >= sil + 20 && r.t < close), e = G.length >= 8 ? pattern(G.slice(-CFG.seeN)) : null, s = S.length >= 6 ? pattern(S) : null;
    return { step: O.step, start: O.ref, end: e, silence: s, wavered: offOf(O.ref), steps: O.steps, backs: O.rests || 0, ledS: O.ledS, times: Object.fromEntries(Object.entries(O.times).map(([k, v]) => [k, v - from])), free: O.free };
  }
  const pct = x => Math.round(100 * x) + '%';
  function row(c) {   // end screen
    const q = summary(c); if (!q) return null; const a = q.start, e = q.end, w = q.wavered, part = w.in && w.out ? 'breath in and breath out' : w.in ? 'breath in' : w.out ? 'breath out' : null;
    const L = [part ? `at the start your ${part} wavered (${[w.in ? 'in ' + pct(a.spIn) : '', w.out ? 'out ' + pct(a.spOut) : ''].filter(Boolean).join(', ')})` : 'your breath was even from the start'];
    if (e) { if (part) L.push(`at the end of the guide ${[w.in ? 'in ' + pct(e.spIn) : '', w.out ? 'out ' + pct(e.spOut) : ''].filter(Boolean).join(', ')}`); L.push(`breath out ${f1(a.out)} → ${f1(e.out)} s, rest after it ${f1(a.rest)} → ${f1(e.rest)} s`); }
    if (q.step === 'with') L.push('help didn’t suit your breath today, so the sound only went with you'); else if (q.backs) L.push(`it stepped back ${q.backs === 1 ? 'once' : q.backs + ' times'} when your breathing got harder`);
    return ['Guide (test)', L.join(' · ')];
  }
  function csv(c) {
    const q = summary(c); if (!q) return ['own_guide,not enough breaths']; const n = x => x === null || x === undefined || !isFinite(x) ? '' : x.toFixed(2), P = (k, p) => p ? [`own_${k}_in_s,${n(p.in)}`, `own_${k}_out_s,${n(p.out)}`, `own_${k}_rest_s,${n(p.rest)}`, `own_${k}_vary_in,${n(p.spIn)}`, `own_${k}_vary_out,${n(p.spOut)}`, `own_${k}_caught,${n(p.bad)}`] : [];
    return [`own_guide_ends_at,${q.step}`, `own_wavered,${[q.wavered.in ? 'in' : '', q.wavered.out ? 'out' : ''].filter(Boolean).join('+') || 'none'}`, `own_steps_out,${q.steps}`, `own_stepped_back,${q.backs}`, `own_helped_s,${q.ledS.toFixed(0)}`, `own_even_at_s,${q.times.longer !== undefined ? q.times.longer.toFixed(0) : ''}`, `own_rest_at_s,${q.times.rest !== undefined ? q.times.rest.toFixed(0) : ''}`,
      ...P('start', q.start), ...P('end', q.end), ...P('silence', q.silence), `own_let_go,"${q.free.map(r => `${(r.t - (c.t0 || 0)).toFixed(0)}:${n(r.in)}/${n(r.out)}/${n(r.rest)}`).join(' ')}"`];
  }
  return { CFG, place, levels, strain, settled, summary, row, csv, pattern, offOf, get, get names() { return names; } };
})();
if (typeof window !== 'undefined') window.OwnBreath = OwnBreath;
if (typeof module !== 'undefined' && module.exports) module.exports = { OwnBreath };
