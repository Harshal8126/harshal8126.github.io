// A made-up head beyond the chest, added to a saved session's audio before the replay (node replay.js … --inject virtual_head.js).
// Each beep gets one more echo: the beep itself (rising or falling, as that beep was), D cm beyond the followed chest echo, g dB
// against the beep's direct sound, still except for nods – the head moves X mm away and back over T s, every `every` s from `start`.
// A still person's session plus these nods tells whether a head movement is counted as a movement (it shouldn't be).
//   HEAD='{"D":10,"g":-22,"X":15,"T":1.5,"every":40,"start":60,"base":"base.json"}'
//   base: a --dump of the same session without the head (the head goes D cm beyond the chest echo's usual place after the first minute); else kChest (distance steps)
const fs_ = require('fs');
module.exports = ({ parts, T, Sonar, fs, env }) => {
  const o = Object.assign({ D: 10, g: -22, X: 15, T: 1.5, every: 40, start: 60, kChest: null, base: null, still: false }, JSON.parse(env.HEAD || '{}'));
  const L = T.live, live = new Sonar.Live({ fs: L.fs, f0: L.f0, f1: L.f1, every: L.every, maxRange: L.maxRange, gapM: L.gapM, mode: L.mode, alt: L.alt });
  const chs = live.chs, M = live.M, pre = live.pre, E = live.E, c = 343, spc = 2 / c * fs;   // samples of delay per metre of distance
  // where the chest echo was: median distance step per 10 s from the dump without the head
  let kAt = () => o.kChest;
  if (o.base) { const B = JSON.parse(fs_.readFileSync(o.base, 'utf8')).beepLog, m = new Map();
    for (const b of B) { const s = Math.floor(b.t / 10); if (!m.has(s)) m.set(s, []); m.get(s).push(b.k); }
    const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], K = new Map([...m].map(([s, a]) => [s, med(a)]));
    const all = [...K].filter(([s]) => s * 10 >= 60).map(([, k]) => k), k0 = all.length ? med(all) : med([...K.values()]);
    kAt = () => k0; }   // one place for the whole session: a head doesn't follow the chest's small drifts
  // the head's movement (m) at time t
  const ev = []; const end = parts.reduce((a, p) => Math.max(a, p.F0 + p.x.length), 0) / fs;
  for (let t = o.start; t < end - 5; t += o.every) ev.push(t);
  const x = t => { if (o.still) return 0; for (const te of ev) if (t >= te && t <= te + o.T) return o.X / 1000 * 0.5 * (1 - Math.cos(2 * Math.PI * (t - te) / o.T)); return 0; };
  // the beep as sound, at any (fractional) start time: Hann-windowed linear chirp, as makeChirp builds it
  const wave = (code, tau) => { const ch = chs[code] || chs[0], f0 = ch.f0, f1 = ch.f1, k2 = (f1 - f0) / (ch.ms / 1000); if (tau < 0 || tau > M - 1) return 0;
    const t = tau / fs, w = 0.5 - 0.5 * Math.cos(2 * Math.PI * tau / (M - 1)); return w * Math.cos(2 * Math.PI * (f0 * t + 0.5 * k2 * t * t)); };
  // its matched-filter peak at amplitude 1 (to set the echo's level against the direct sound)
  const P1 = (() => { const ch = chs[0]; let r = 0, i = 0; for (let k = 0; k < M; k++) { r += ch.play[k] * ch.tr[k]; i += ch.play[k] * ch.ti[k]; } return Math.hypot(r, i); })();
  const get = (f, n) => { const out = new Float32Array(n); for (const p of parts) { const a = Math.max(f, p.F0), b = Math.min(f + n, p.F0 + p.x.length); for (let g = a; g < b; g++) out[g - f] = p.x[g - p.F0]; } return out; };
  const add = (f, v) => { for (const p of parts) if (f >= p.F0 && f < p.F0 + p.x.length) { p.x[f - p.F0] += v; return; } };
  const beeps = T.ev.filter(e => e[0] === 'b'), adds = [];
  for (const b of beeps) {
    const F = b[1], code = b[2] ?? 0, segLen = pre + E + 2 * M; if (F - pre < 0) continue;
    const seg = get(F - pre, segLen), { yr, yi } = Sonar.matchedFilter(seg, chs[code] || chs[0]), P2 = n => yr[n] * yr[n] + yi[n] * yi[n];
    let idx = 1; for (let n = 1; n < pre + E - 1; n++) if (P2(n) > P2(idx)) idx = n;
    const em = Math.sqrt(P2(idx - 1)), e0 = Math.sqrt(P2(idx)), ep = Math.sqrt(P2(idx + 1)), den = em - 2 * e0 + ep, t0 = idx + (den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (em - ep) / den)) : 0);
    const tD = F - pre + t0, tt = tD / fs, kc = kAt(tt); if (kc === null || kc === undefined) continue;
    const delay = kc + o.D / 100 * spc + x(tt) * spc, a = 10 ** (o.g / 20) * e0 / P1, s = tD + delay;
    adds.push([Math.floor(s), s, code, a]);
  }
  for (const [f0, s, code, a] of adds) for (let f = f0; f <= f0 + M + 1; f++) add(f, a * wave(code, f - s));
  console.log(`virtual head: ${o.D} cm beyond the chest, ${o.g} dB against the direct sound, ${o.still ? 'still' : `${ev.length} nods of ${o.X} mm over ${o.T} s (first at ${o.start} s, every ${o.every} s)`}; added to ${adds.length} beeps`);
  module.exports.events = ev;
};
