// Replay a saved session recording (WAV from "Save recording") through the sonar engine and the coach, at the recorded beep rate and at
// every 2nd / 3rd … beep – the same movements and breathing, read at fewer beeps a second. Usage: node wav_rates.js rec.wav [1,2,3]
const fs_ = require('fs'), path = require('path'), REPO = path.join(__dirname, '../../');
const grab = (file, id) => { const h = fs_.readFileSync(REPO + file, 'utf8'), m = h.match(new RegExp(`<script id="${id}">([\\s\\S]*?)<\\/script>`)); const mod = { exports: {} }; new Function('module', m[1])(mod); return mod.exports; };
const Sonar = grab('sonar.html', 'core'), CoachM = grab('breathe.html', 'coach');
if (process.env.VELSPAN) CoachM.CFG.velSpan = +process.env.VELSPAN;   // testing: the movement-slope span
if (process.env.BODY === '0') CoachM.CFG.bodyMove = false;   // testing: without the body-movement check
if (process.env.MOVERS === '0') CoachM.CFG.searchMovers = false;   // testing: search only the loudest echoes
const model = (() => { try { return CoachM.mlLoad(JSON.parse(fs_.readFileSync(REPO + 'breath-model.json', 'utf8'))); } catch (e) { return null; } })();
const buf = fs_.readFileSync(process.argv[2]), W = Sonar.parseWav(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const fs = W.fs, x = W.x || W.data || W.samples, meta = W.meta || {}, marks = meta.beepsAtSample || [], [f0, f1] = meta.band || [17000, 20000];
if (!marks.length) { console.log('no beep positions in this recording'); process.exit(1); }
const { E, list: BEEPS } = Sonar.beepList(meta, marks, fs);   // alternating beeps: each one with its pattern (rising/falling)
function median(a) { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; }
const Ns = (process.argv[3] || '1,2,3').split(',').map(Number), out = {}, LOCK = process.argv[4] ? +process.argv[4] : null;   // optional: follow the echo at this distance (cm) from 10 s on
for (const N of Ns) {
  const live = new Sonar.Live({ fs, f0, f1, every: E / fs, maxRange: 1, gapM: 0, mode: 'near', alt: meta.alt === 2 });
  const coach = new CoachM.Coach({ lengthS: 99999, targetRate: 6, every: N * E / fs, calib: [{ rate: 0, s: 99999, silent: true }], openS: +(process.env.OPEN || 0) }); if (model) coach.mlModel = model;
  live.onCycle = res => { if (LOCK !== null && res.t - marks[0] / fs >= 10 && coach.lockId === null) { let k = 0; for (let q = 0; q < live.K; q++) if (Math.abs(live.dist(q) * 100 - LOCK) < Math.abs(live.dist(k) * 100 - LOCK)) k = q; coach.lockId = 'own'; coach.lockK = k; coach.lockDist = LOCK; coach.lockT = res.t; coach.ev(res.t, `test: following ${LOCK} cm`); }
    if (LOCK !== null && coach.lockId === null) return; coach.onCycle(res, live); };
  live.onAnalysis = () => { if (LOCK === null) coach.onAnalysis(live); };
  let tick = marks[0] / fs; const tEnd = (BEEPS[BEEPS.length - 1][0] + E) / fs;
  BEEPS.forEach(([F, code], i) => { if (i % N === 0) live.addBeep(F, code); });
  for (let F = 0; F < x.length; F += 4096) { const end = Math.min(x.length, F + 4096); live.feed(x.subarray(F, end), F); while (tick <= end / fs - 0.4) { coach.tick(tick); tick += 0.1; } }
  const L = coach.log.filter(r => r.e >= 20 && r.e <= (process.env.UNTIL ? +process.env.UNTIL : 1e9)), rn = L.filter(r => r.rn).map(r => r.rn), ml = L.filter(r => r.mls && r.ml).map(r => r.ml), B = coach.allBreaths.filter(b => !b.half);
  const T = B.filter(b => b.t - coach.t0 <= (process.env.UNTIL ? +process.env.UNTIL : 1e9)).map(b => b.T), cv = T.length > 2 ? Math.sqrt(T.reduce((a, v) => a + (v - T.reduce((p, q) => p + q, 0) / T.length) ** 2, 0) / T.length) / (T.reduce((p, q) => p + q, 0) / T.length) : null;
  let q = null; try { q = coach._quality(); } catch (e) { }
  const busy = coach.beepLog.filter(b => b.busy).length / Math.max(1, coach.beepLog.length), gN = coach.beepLog.reduce((a, b) => a + (b.gN || 0), 0) / Math.max(1, coach.beepLog.length);
  out[N] = { perSec: (fs / (N * E)).toFixed(1), seconds: L.length, rateShown: rn.length / Math.max(1, L.length), rateMed: rn.length ? median(rn) : null, modelShown: ml.length / Math.max(1, L.length), modelMed: ml.length ? median(ml) : null,
    shifts: coach.shiftN, rhythm: (() => { try { const r = coach.rhythmReport(); return r && r[0] ? r[0] : null; } catch (e) { return String(e); } })(), movingS: L.filter(r => r.state === 'moving').length, breaths: B.length, breathMed: B.length ? 60 / median(T) : null, lengthCV: cv, quality: q, busy, groupEchoes: gN, events: coach.events.filter(e => /found|lost|moved|clearer/.test(e.text)).map(e => `${e.e.toFixed(0)}s ${e.text}`) };
  out[N].timeline = []; for (let e = 20; e < tEnd - marks[0] / fs; e += 10) { const w = coach.log.filter(r => r.e >= e && r.e < e + 10); const v = w.filter(r => r.rn).map(r => r.rn), m = w.filter(r => r.mls && r.ml).map(r => r.ml); out[N].timeline.push(`${e}s ${v.length ? median(v).toFixed(1) : '–'}/${m.length ? median(m).toFixed(1) : '–'}`); }
}
const p = v => v === null || v === undefined ? '–' : typeof v === 'number' ? (Math.abs(v) < 1.01 && v !== Math.round(v) ? (100 * v).toFixed(0) + '%' : v.toFixed(1)) : v;
console.log(`recording: ${(x.length / fs).toFixed(0)} s, ${marks.length} beeps, one every ${(E / fs).toFixed(3)} s`);
for (const N of Ns) { const o = out[N]; console.log(`\n== every ${N === 1 ? '' : N + (N === 2 ? 'nd ' : N === 3 ? 'rd ' : 'th ')}beep – ${o.perSec} a second`);
  console.log(`rate shown ${p(o.rateShown)} (median ${p(o.rateMed)}) · model shown ${p(o.modelShown)} (${p(o.modelMed)}) · whole breaths ${o.breaths} (${p(o.breathMed)}/min, length varies ${p(o.lengthCV)}) · breath vs noise ${p(o.quality)} · busy ${p(o.busy)} · group echoes ${p(o.groupEchoes)} · position shifts ${o.shifts} (moving ${o.movingS} s)`);
  if (o.rhythm && typeof o.rhythm === 'object') { const r = o.rhythm; console.log(`  rhythm test: ${r.n} breaths${r.merged ? ' (' + r.merged + ' merged)' : ''} · rate ${r.rate ? r.rate.toFixed(2) : '–'} · length var ${r.cvT ? r.cvT.toFixed(3) : '–'} · depth var ${r.cvD ? r.cvD.toFixed(3) : '–'} · shape ${r.shape ? r.shape.toFixed(3) : '–'} · clarity ${r.clarity ? r.clarity.toFixed(2) : '–'} · regularity ${r.lock ?? "–"}`); }
  console.log('per 10 s (wave rhythm / model):', o.timeline.join('  ')); console.log('events:', o.events.join(' | ')); }
