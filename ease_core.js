// Ease a sore place (23 Dec 2026): the logic behind ease.html, DOM-free (also run by tools/ease/test.js).
//
//   PLACES       where it can hurt: where the phone goes, whether it may buzz there, and the way the breath-out takes through the body
//   plan(o)      the breaths of a session: 40 s to settle, a guide that starts at your own pace and slows a little with a longer breath-out, a quiet end
//   breathWave() the sound of one breath, as samples: a soft airy in-breath, then one falling tone that passes the sore place without slowing and leaves the body
//   buzzes(P…)   when the phone buzzes, as navigator.vibrate patterns: a swell on each breath-out, or steady
//   pace(M…)     your own pace from the phone's tilt, when it rests on you and the rhythm is clear
//
// Why it is built like this (numbers and sources: tools/ease/README.md):
//   Buzz: vibration eases pain while it runs (100 Hz: 47% less heat pain where it hurt, 36% less from the other arm; 80 Hz: 10%). So a place that can't be touched can be helped from the other side.
//   Breath: a slow breath with a longer breath-out eased heat pain more than the other ways (48 people).
//   Way of the breath: Rig Veda 10.137.2, two winds – one brings strength, the other blows the harm away; 10.163 goes from the head to the toes, limb by limb.
//   Ajahn Lee / Thanissaro: breathe through the painful knee and out at the foot; stopping at the knee makes the pain more solid.
(function (root) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TAU = 2 * Math.PI;
  const HB = typeof module !== 'undefined' && module.exports ? require('./heart_breath.js') : root.HeartBreath;

  // Points on the figure (200 × 400). A way runs from where the breath starts to where it leaves; at = the sore place on it.
  const A = { crown: [100, 14], brow: [100, 26], eyes: [100, 34], ears: [112, 38], jaw: [100, 52], neck: [100, 70], shoulder: [134, 90], elbow: [150, 150], hand: [160, 214], tips: [163, 230], chest: [100, 112], belly: [100, 160], low: [100, 186], hip: [118, 206], thigh: [118, 250], knee: [118, 294], calf: [118, 334], ankle: [118, 368], foot: [122, 382], out: [128, 397] };
  const LEG = ['belly', 'hip', 'thigh', 'knee', 'calf', 'ankle', 'foot', 'out'], ARM = ['chest', 'shoulder', 'elbow', 'hand', 'tips'], DOWN = ['crown', 'jaw', 'neck', 'chest', 'belly', 'hip', 'thigh', 'knee', 'calf', 'foot', 'out'];
  // put: where the phone goes. on: 'here' = on the sore place, 'far' = it never buzzes on the place itself. mirror: the other side can stand in for it.
  const PLACES = {
    all:      { name: 'All over', way: null, on: 'far', put: 'Lie down and rest the phone on your belly.', say: 'Each breath out passes one part of the body, from head to toe.' },
    head:     { name: 'Head or face', way: DOWN, at: 'crown', on: 'far', put: 'Hold the phone in your hand or rest it on your belly. It doesn’t buzz on the head.', say: 'Let each breath out run down from the head and leave through the feet.', warn: 'A sudden, worst-ever headache, or one with fever, a stiff neck, weakness or trouble speaking or seeing, needs emergency care.' },
    neck:     { name: 'Neck', way: ['jaw', 'neck', 'shoulder', 'elbow', 'hand', 'tips'], at: 'neck', on: 'far', put: 'Rest the phone on top of your shoulder, never on the front or side of the neck.', say: 'Let each breath out run through the neck, down the arm and out of the fingers.' },
    shoulder: { name: 'Shoulder', way: ARM, at: 'shoulder', on: 'here', mirror: true, put: 'Rest the phone on the shoulder, over your clothes.', say: 'Let each breath out run through the shoulder and out of the fingers.', warn: 'New shoulder or arm pain with a tight chest, sweating or short breath needs emergency care.' },
    arm:      { name: 'Arm or elbow', way: ARM, at: 'elbow', on: 'here', mirror: true, put: 'Rest the phone on the sore part of the arm.', say: 'Let each breath out run through the arm and out of the fingers.' },
    hand:     { name: 'Hand or wrist', way: ARM, at: 'hand', on: 'here', mirror: true, put: 'Hold the phone loosely, or lay it on the sore part.', say: 'Let each breath out run through the hand and out of the fingers.' },
    chest:    { name: 'Chest or ribs', way: ['neck', 'chest', 'belly', 'hip', 'thigh', 'knee', 'foot', 'out'], at: 'chest', on: 'far', put: 'Hold the phone in your hand. It doesn’t buzz on the chest.', say: 'Let each breath out run down from the chest and leave through the feet.', warn: 'New chest pain, or pain that is heavy or tight or spreads to the arm, jaw or back: stop here and call emergency (112 in India).' },
    belly:    { name: 'Belly', way: LEG, at: 'belly', on: 'here', put: 'Rest the phone on your belly, over your clothes. If you are pregnant, hold it in your hand instead.', say: 'Let each breath out run through the belly, down the legs and out.', warn: 'Strong or lasting belly pain, or belly pain with fever or blood, needs a doctor.' },
    upback:   { name: 'Upper back', way: ['neck', 'chest', 'belly', 'hip', 'thigh', 'knee', 'foot', 'out'], at: 'chest', on: 'far', put: 'Lie down and rest the phone on your belly, so nothing presses on your back.', say: 'Let each breath out run down the back and leave through the feet.' },
    lowback:  { name: 'Lower back', way: ['chest', 'belly', 'low', 'hip', 'thigh', 'knee', 'foot', 'out'], at: 'low', on: 'far', put: 'Lie down with your knees bent and rest the phone on your belly, so nothing presses on your back.', say: 'Let each breath out run through the lower back, down the legs and out.', warn: 'Back pain with new numbness between the legs, weak legs or trouble passing urine needs emergency care.' },
    hip:      { name: 'Hip', way: LEG, at: 'hip', on: 'here', mirror: true, put: 'Rest the phone on the side of the hip.', say: 'Let each breath out run through the hip, down the leg and out of the foot.' },
    thigh:    { name: 'Thigh', way: LEG, at: 'thigh', on: 'here', mirror: true, put: 'Rest the phone on the thigh.', say: 'Let each breath out run through the thigh and out of the foot.' },
    knee:     { name: 'Knee', way: LEG, at: 'knee', on: 'here', mirror: true, put: 'Leg supported, rest the phone just above the kneecap.', say: 'Let each breath out run through the knee and out of the foot.', warn: 'A knee that is hot, red and swollen, or that you can’t stand on, needs a doctor.' },
    calf:     { name: 'Calf or shin', way: LEG, at: 'calf', on: 'here', mirror: true, put: 'Leg up on a cushion, rest the phone on the calf or shin.', say: 'Let each breath out run through the calf and out of the foot.', warn: 'One calf newly swollen, warm, red or sore can be a blood clot. Don’t buzz it, and see a doctor today.' },
    foot:     { name: 'Foot or ankle', way: LEG, at: 'ankle', on: 'here', mirror: true, put: 'Rest the foot on the phone or the phone on the foot, without pressing.', say: 'Let each breath out run through the foot and out of the toes.' },
  };
  // All over: eighteen parts, head to toe (the order of Rig Veda 10.163, with the eighteen places of the Shandilya Upanishad in mind)
  const PARTS = [['the forehead', 'brow'], ['the eyes', 'eyes'], ['the ears', 'ears'], ['the jaw', 'jaw'], ['the neck', 'neck'], ['the shoulders', 'shoulder'], ['the arms', 'elbow'], ['the hands', 'hand'], ['the chest', 'chest'], ['the belly', 'belly'], ['the lower back', 'low'], ['the hips', 'hip'], ['the thighs', 'thigh'], ['the knees', 'knee'], ['the calves', 'calf'], ['the ankles', 'ankle'], ['the soles', 'foot'], ['the whole body', null]];

  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // the way of breath k for a place: points, where the sore place lies on it (0–1), and its name
  function wayOf(id, k = 0) {
    const p = PLACES[id] || PLACES.all; let names, at, word;
    if (p.way) { names = p.way; at = p.at; word = p.name; }
    else { const q = PARTS[k % PARTS.length]; word = q[0]; at = q[1]; if (!at) { names = DOWN; at = 'belly'; } else if (['shoulder', 'elbow', 'hand'].includes(at)) names = ARM; else if (['hip', 'thigh', 'knee', 'calf', 'ankle', 'foot'].includes(at)) names = LEG; else names = DOWN; }
    const pts = names.map(n => A[n]); if (!names.includes(at)) { let j = 0; while (j < pts.length - 1 && pts[j + 1][1] < A[at][1]) j++; pts.splice(j + 1, 0, A[at]); }
    let L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + dist(pts[i], pts[i - 1])); const tot = L[L.length - 1], i = pts.indexOf(A[at]);
    return { pts, s: L.map(v => v / tot), at: L[i] / tot, word, y0: pts[0][1] };
  }
  function pointAt(w, s) { s = clamp(s, 0, 1); let i = 0; while (i < w.s.length - 2 && w.s[i + 1] < s) i++; const u = (s - w.s[i]) / Math.max(1e-9, w.s[i + 1] - w.s[i]); return [w.pts[i][0] + u * (w.pts[i + 1][0] - w.pts[i][0]), w.pts[i][1] + u * (w.pts[i + 1][1] - w.pts[i][1])]; }

  // a tap on the figure (its own coordinates, either side of the body) → the nearest place
  const TAP = [['head', 100, 36], ['neck', 100, 70], ['shoulder', 128, 92], ['arm', 150, 150], ['hand', 160, 210], ['chest', 100, 112], ['belly', 100, 162], ['hip', 122, 204], ['thigh', 118, 248], ['knee', 118, 294], ['calf', 118, 334], ['foot', 121, 378]];
  function nearest(x, y) { const X = 100 + Math.abs(x - 100); let b = null; for (const [id, a, c] of TAP) { const d = Math.hypot(a - X, c - y); if (!b || d < b.d) b = { id, d }; } return b.d < 45 ? b.id : null; }

  // ---------- the breaths ----------
  const SETTLE = 40, QUIET = 60, CREEP = 45, R_MIN = 4.5, R_MAX = 20, R_DEF = 13;
  function plan(o = {}) {
    const len = clamp(o.min || 10, 3, 30) * 60, r0 = clamp(o.rate || R_DEF, R_MIN, R_MAX), r1 = r0 <= 6 ? r0 : Math.max(6, 0.72 * r0), end = len - QUIET, B = []; let t = SETTLE, k = 0;
    while (true) {
      const u = clamp((t - SETTLE) / (0.45 * (end - SETTLE)), 0, 1), e = u * u * (3 - 2 * u), T = Math.min(60 / (r0 + (r1 - r0) * e), B.length ? 1.05 * B[B.length - 1].T : 99), rest = T * (0.06 + 0.05 * e), out = (T - rest) * (0.57 + 0.06 * e), inn = T - rest - out;
      if (t + T > end) break; B.push({ k: k++, t, in: inn, out, rest, T }); t += T;
    }
    return { len, settle: SETTLE, guideEnd: t, breaths: B, r0, r1 };
  }
  const phaseAt = (P, t) => {
    if (t < P.settle) return { name: 'settle' }; if (t >= P.len) return { name: 'done' }; if (t >= P.guideEnd) return { name: 'quiet' };
    let lo = 0, hi = P.breaths.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (P.breaths[m].t <= t) lo = m; else hi = m - 1; } const b = P.breaths[lo], q = t - b.t;
    return q < b.in ? { name: 'in', b, u: q / b.in } : q < b.in + b.out ? { name: 'out', b, u: (q - b.in) / b.out } : { name: 'rest', b, u: (q - b.in - b.out) / b.rest };
  };
  // the sound may only creep up at first (a sudden start reads as a threat); it thins out into the quiet end
  const level = (P, t) => t < 0 ? 0 : t < CREEP ? 0.35 + 0.65 * t / CREEP : t < P.guideEnd ? 1 : Math.max(0, 1 - (t - P.guideEnd) / (0.8 * Math.max(1, P.len - P.guideEnd)));

  // ---------- the sound ----------
  const F_HEAD = 587.33, F_FEET = 146.83;   // D5 … D3: high at the head, low at the feet
  const pitchOfY = y => F_HEAD * Math.pow(F_FEET / F_HEAD, clamp((y - 14) / 370, 0, 1));
  function glide(w) { const f0 = pitchOfY(w.y0), f1 = Math.min(pitchOfY(w.pts[w.pts.length - 1][1]), f0 / 2); return { f0, f1 }; }   // always falls at least an octave
  const S_OUT = 1.0;   // the tone is at the end of its way when the breath-out ends
  function rng(seed) { let s = (seed * 2654435761 + 1013904223) >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const hump = (u, a) => u <= 0 || u >= 1 ? 0 : u < a ? 0.5 - 0.5 * Math.cos(Math.PI * u / a) : 0.5 + 0.5 * Math.cos(Math.PI * (u - a) / (1 - a));   // up over a, then all the way down
  function breathWave(b, w, sr) {
    const n = Math.round(b.T * sr), x = new Float32Array(n), R = rng(b.k + 1), nIn = Math.round(b.in * sr), nOut = Math.round(b.out * sr), g = glide(w);
    // air: noise through two gentle low-passes whose edge follows the breath (soft, no hiss, no grain)
    let y1 = 0, y2 = 0, h1 = 0;
    for (let i = 0; i < nIn + nOut; i++) {
      const inn = i < nIn, u = inn ? i / nIn : (i - nIn) / nOut, fc = inn ? 380 + 520 * u : 760 - 460 * u, c = 1 - Math.exp(-TAU * fc / sr), e = inn ? hump(u, 0.72) : 0.75 * hump(u, 0.3);
      y1 += c * ((R() * 2 - 1) - y1); y2 += c * (y1 - y2); h1 += 0.008 * (y2 - h1); x[i] += 0.55 * e * (y2 - h1) * Math.sqrt(900 / fc);
    }
    // the falling tone: constant speed in pitch, so it can't slow down at the sore place; two voices a hair apart, five soft partials (a phone speaker carries the upper ones)
    const W = [1, 0.5, 0.3, 0.16, 0.08], ph = [0, 1.3]; const lr = Math.log(g.f1 / g.f0);
    for (let i = 0; i < nOut; i++) { const u = i / nOut, f = g.f0 * Math.exp(lr * Math.min(1, u / S_OUT)), e = 0.11 * hump(u, 0.24); let s = 0; for (let v = 0; v < 2; v++) { ph[v] += TAU * f * (v ? 1.0032 : 1) / sr; for (let k = 0; k < 5; k++) s += W[k] * Math.sin((k + 1) * ph[v]); } x[nIn + i] += e * s; }
    return x;
  }
  // the bed: a low steady D and A that never starts or stops during the guide (a loop without a seam)
  function bedWave(sr, sec = 10) {
    const n = Math.round(sec * sr), x = new Float32Array(n), T = [[146.8, 1], [147.0, 0.7], [220.2, 0.55], [293.6, 0.5], [440.4, 0.16]];
    for (const [f, a] of T) { const w = TAU * Math.round(f * sec) / n; for (let i = 0; i < n; i++) x[i] += 0.035 * a * Math.sin(w * i + a * 5); } return x;
  }

  // ---------- the buzz ----------
  const STR = { gentle: 0.35, medium: 0.6, strong: 1 }, MAX_N = 97;   // Chrome keeps at most 99 entries of a pattern
  function wavePattern(sec, str) {   // swells in, then fades away through the breath-out: longer and shorter pulses, as the browser has no strength setting
    const ms = sec * 1000, p = Math.max(100, Math.ceil(ms / Math.floor((MAX_N + 1) / 2))), n = Math.max(2, Math.floor(ms / p)), top = STR[str] || 0.6, a = [];
    for (let i = 0; i < n; i++) { const u = i / (n - 1), e = u < 0.22 ? 0.3 + 0.7 * u / 0.22 : 0.12 + 0.88 * (0.5 + 0.5 * Math.cos(Math.PI * (u - 0.22) / 0.78)), on = clamp(Math.round(p * top * e), 12, p - 8); a.push(on, p - on); } a.pop(); return a;
  }
  const STEADY = 4, OVER = 0.25;   // s, one piece of the steady buzz; each runs a little long, and the next one takes over, so there is no hole between them
  function steadyPattern(sec, str) {
    const ms = Math.floor(sec * 1000 - 1e-6); if ((STR[str] || 0.6) >= 1) return [ms]; const p = Math.max(80, Math.ceil(ms / Math.floor((MAX_N + 1) / 2))), n = Math.floor(ms / p), on = Math.round(p * STR[str]), a = []; for (let i = 0; i < n; i++) a.push(on, p - on); a.pop(); return a;
  }
  // everything that starts in [t0, t1): only while the guide runs; nothing on the in-breath or in the rest for 'wave'
  function buzzes(P, t0, t1, kind, str) {
    const out = []; if (kind === 'wave') { for (const b of P.breaths) { const s = b.t + b.in; if (s >= t0 && s < t1) out.push({ t: s, len: b.out, pattern: wavePattern(b.out, str) }); } }
    else if (kind === 'steady') for (let s = P.settle; s < P.guideEnd; s += STEADY) if (s >= t0 && s < t1) { const len = Math.min(STEADY, P.guideEnd - s); if (len > 0.3) out.push({ t: s, len, pattern: steadyPattern(s + STEADY < P.guideEnd ? len + OVER : len, str) }); }
    return out;
  }
  // where it may buzz: 'here', 'other' (same place on the other side) or 'far' (away from the sore place, as p.put says)
  function where(id, tooSore) { const p = PLACES[id] || PLACES.all; return p.on === 'far' ? 'far' : tooSore ? (p.mirror ? 'other' : 'far') : 'here'; }
  function putText(id, tooSore) {
    const p = PLACES[id] || PLACES.all, w = where(id, tooSore); if (w === 'other') return `Rest the phone on the same place on your other side. A buzz there can still help.`; if (w === 'far' && p.on === 'here') return 'Hold the phone in your hand.'; return p.put;
  }

  // ---------- your own pace ----------
  // M = [[t, x, y, z], …] acceleration with gravity (m/s²). A pace only when the tilt keeps one clear rhythm; a phone on a table or a leg gives null.
  const CLEAR = 0.76, SWING = 0.012;
  function pace(M, t0, t1) {
    const Q = M.filter(q => q[0] >= t0 && q[0] <= t1); if (t1 - t0 < 25 || Q.length < 5 * (t1 - t0)) return null; const FS = HB.FS, n = Math.floor((t1 - t0) * FS), T = Q.map(q => q[0]); if (T[0] > t0 + 2 || T[T.length - 1] < t1 - 2) return null;
    const bp = [HB.biquad('hp', 0.08, FS), HB.biquad('lp', 0.6, FS)], m3 = k => { const v = Q.map(q => q[k]), o = new Array(v.length); let s = 0; const w = 5; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= w) s -= v[i - w]; o[i] = s / Math.min(i + 1, w); } return o; };
    const Y = [1, 2, 3].map(k => { const g = HB.grid(T, m3(k), t0, n), m = HB.mean(g); return HB.filtfilt(g.map(v => v - m), bp); });
    let v = [1, 1.1, 1.2]; const C = Y.map(a => Y.map(b => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; })); for (let k = 0; k < 40; k++) { const w = C.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]), d = Math.hypot(...w) || 1; v = w.map(q => q / d); }
    const x = Float64Array.from({ length: n }, (_, i) => Y[0][i] * v[0] + Y[1][i] * v[1] + Y[2][i] * v[2]); let rms = 0; for (const q of x) rms += q * q; rms = Math.sqrt(rms / n); if (rms < SWING) return null;
    const c = HB.clear(x); return c.c >= CLEAR && c.rate >= 5 && c.rate <= 28 ? { rate: c.rate, clear: c.c } : null;
  }

  // ---------- what your sessions say ----------
  const MODES = { both: 'Sound and buzz', sound: 'Sound only', buzz: 'Buzz only' };
  function tally(H) {   // change in soreness (after − before) by mode; a mode speaks from 3 rated sessions on
    const R = H.filter(h => h.before !== null && h.after !== null && h.before !== undefined && h.after !== undefined && h.before > 0);
    return Object.keys(MODES).map(m => { const L = R.filter(h => h.mode === m); return { mode: m, name: MODES[m], n: L.length, mean: L.length ? L.reduce((s, h) => s + h.after - h.before, 0) / L.length : null }; });
  }
  function csv(H) { return ['time,place,mode,buzz_kind,buzz_strength,buzz_where,minutes_planned,minutes_done,finished,sore_before,sore_after,own_pace_start,own_pace_end,guide_start,guide_end', ...H.map(h => [new Date(h.t).toISOString(), h.place, h.mode, h.kind || '', h.str || '', h.where || '', h.min, (h.did / 60).toFixed(1), h.full ? 1 : 0, h.before ?? '', h.after ?? '', h.p0 ? h.p0.toFixed(1) : '', h.p1 ? h.p1.toFixed(1) : '', h.r0 ? h.r0.toFixed(1) : '', h.r1 ? h.r1.toFixed(1) : ''].join(','))].join('\n') + '\n'; }

  const api = { PLACES, PARTS, MODES, STR, SETTLE, QUIET, CREEP, STEADY, MAX_N, R_DEF, nearest, plan, phaseAt, level, wayOf, pointAt, glide, breathWave, bedWave, wavePattern, steadyPattern, buzzes, where, putText, pace, tally, csv };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EaseCore = api;
})(this);
