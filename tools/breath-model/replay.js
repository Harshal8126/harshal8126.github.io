// Replay a whole Breathe session exactly, from the WAV that "Save whole session (for replay)" writes.
// The WAV holds the raw mic audio; its metadata holds the telemetry: the settings, the code and model versions, every audio
// chunk, beep, coach tick, motion-sensor reading (one per beep) and page note, in the order the app got them. This feeds the
// same sonar engine (sonar.html) and coach (breathe.html) with the same inputs in the same order, then checks that the coach ends
// where the app ended (per-second log, breaths, movements).
//
//   node replay.js rec.wav                  replay and check (a session saved in parts: node replay.js stem_info.json stem_part*.wav); prints the movements with their reasons and the breath-vs-noise trace
//   node replay.js rec.wav --dump out.json  also write the replayed coach's logs (per second, per beep, movements, events)
//   node replay.js rec.wav --at <commit>    use breathe.html / sonar.html / models from that git commit (default: the one that matches;
//                                           --at work = the working copy, to try a change on a saved session)
//   node replay.js rec.wav --csv out.csv    write the CSV the app showed (saved inside the WAV)
//   node replay.js rec.wav --monitor        also run the guide-free breath monitor on it (--breaths: each breath; --monitor-csv f: its running displacement)
//   node replay.js rec.wav --inject virtual_head.js   add a made-up moving echo (a head nodding beyond the chest) – see that file
// Experiments: change Coach CFG values with env CFG='{"fadeSlip":false}' – the check then shows where the result changes; coach options with env COACH='{"effortless":true}'.
const fs_ = require('fs'), path = require('path'), { execSync } = require('child_process'), REPO = path.join(__dirname, '../../');
const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const files = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
if (!files.length) { console.log('usage: node replay.js rec.wav | stem_info.json stem_part*.wav  [--dump out.json] [--at commit] [--csv out.csv]'); process.exit(1); }
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
const fileAt = (commit, f) => commit ? execSync(`git -C "${REPO}" show ${commit}:${f}`, { encoding: 'utf8', maxBuffer: 64 << 20 }) : fs_.readFileSync(REPO + f, 'utf8');
const block = (html, id) => { const m = html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)<\\/script>`)); return m ? m[1] : null; };
// the page hashes the coach block as the element's text (between the tags) and the engine block as the regex match: the same text
const hashesAt = c => { try { return { coach: fnv(block(fileAt(c, 'breathe.html'), 'coach')), core: fnv(block(fileAt(c, 'sonar.html'), 'core')) }; } catch (e) { return null; } };

let Sonar = (() => { const mod = { exports: {} }; new Function('module', block(fileAt(null, 'sonar.html'), 'core'))(mod); return mod.exports; })();
// one WAV with everything, or an info file (telemetry + CSV) and the audio in parts (each part's startFrame says where it goes)
let infoMeta = null; const parts = [];
for (const f of files) {
  if (/\.json$/i.test(f)) { infoMeta = JSON.parse(fs_.readFileSync(f, 'utf8')); continue; }
  const buf = fs_.readFileSync(f), W = Sonar.parseWav(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), m = W.meta || {};
  parts.push({ F0: m.startFrame || 0, x: W.x, fs: W.fs, m });
}
let meta = infoMeta || (parts.find(p => p.m.telemetry) || parts[0] || {}).m;
if (!parts.length) { console.log('no audio given'); process.exit(1); }
parts.sort((a, b) => a.F0 - b.F0); meta = meta || {}; const T = meta.telemetry;
for (let i = 1; i < parts.length; i++) if (parts[i].F0 !== parts[i - 1].F0 + parts[i - 1].x.length) console.log(`WARNING: the parts don't join up at frame ${parts[i].F0} – a part may be missing`);
if (opt('--csv')) { if (!meta.csv) { console.log('no CSV in this recording'); process.exit(1); } fs_.writeFileSync(opt('--csv'), meta.csv); console.log('wrote', opt('--csv')); }
if (!T) { console.log('This recording has no telemetry (saved before 14 Dec 2026, or a calibration WAV from an older page). Use wav_rates.js for it.'); process.exit(1); }
// test: add made-up echoes to the audio before the replay (e.g. a moving head beyond the chest): node replay.js … --inject virtual_head.js
if (opt('--inject')) require(path.resolve(opt('--inject')))({ parts, T, Sonar, fs: T.live.fs, env: process.env });

// which code to run: the commit given, else the working copy if it matches, else the newest commit that matches
let at = opt('--at'); if (at === 'work') { at = null; console.log('replaying with the working copy (--at work)'); }
else if (!at) {
  const now = hashesAt(null);
  if (!now || now.coach !== T.code.coach || now.core !== T.code.core) {
    try {
      const revs = execSync(`git -C "${REPO}" log --format=%H -n 400 -- breathe.html sonar.html`, { encoding: 'utf8' }).trim().split('\n');
      at = revs.find(r => { const h = hashesAt(r); return h && h.coach === T.code.coach && h.core === T.code.core; }) || null;
    } catch (e) { }
    if (!at) console.log(`WARNING: no commit has the code this session ran (coach ${T.code.coach}, engine ${T.code.core}); replaying with the working copy – results may differ.`);
    else console.log(`code this session ran: commit ${at.slice(0, 10)}`);
  }
}
const load = (f, id, ret) => { const mod = { exports: {} }; new Function('module', block(fileAt(at, f), id))(mod); return mod.exports; };
Sonar = load('sonar.html', 'core'); const CoachM = load('breathe.html', 'coach');
if (process.env.CFG) { Object.assign(CoachM.CFG, JSON.parse(process.env.CFG)); console.log('CFG changed:', process.env.CFG); }
const model = (f, want) => { if (!want) return null; try { const t = fileAt(at, f); if (fnv(t) !== want) console.log(`WARNING: ${f} differs from the one the app used`); return CoachM.mlLoad(JSON.parse(t)); } catch (e) { return null; } };

// the audio: WAV sample i is mic frame startFrame + i (the app's int16 samples, read as the page reads them)
const scale = T.native ? 1 : 32768 / 32767, nFrames = parts.reduce((a, p) => a + p.x.length, 0);   // parseWav reads v/32768, as the app page does; the browser stored round(x·32767)
const audio = (f, n) => { const out = new Float32Array(n); for (const p of parts) { const a = Math.max(f, p.F0), b = Math.min(f + n, p.F0 + p.x.length); for (let g = a; g < b; g++) out[g - f] = p.x[g - p.F0] * scale; } return out; };

const L = T.live, live = new Sonar.Live({ fs: L.fs, f0: L.f0, f1: L.f1, every: L.every, maxRange: L.maxRange, gapM: L.gapM, mode: L.mode, alt: L.alt });
if (process.env.COACH) { Object.assign(T.coach, JSON.parse(process.env.COACH)); console.log('coach options changed:', process.env.COACH); }   // e.g. COACH='{"gate":"count","effortless":true,"remedies":true}'
const coach = new CoachM.Coach(T.coach); coach.mlModel = model('breath-model.json', T.models.ml); coach.phModel = model('breath-phase.json', T.models.ph); coach.usualRate = T.usualRate;
let mi = 0; live.motionQuery = () => { const m = T.motion[mi++]; return m ? { avail: !!m[0], moving: !!m[1], rotMax: m[2], accMax: m[3], rotMean: m[4], accMean: m[5], jolt: !!m[6] } : { avail: false, moving: false, rotMax: 0, accMax: 0, rotMean: 0, accMean: 0, jolt: false }; };
// --monitor: the guide-free breath monitor (always the working copy's – it only reads the coach), or a session that ran as one
const MonM = args.includes('--monitor') || T.monitor ? (() => { const b = block(fileAt(null, 'breathe.html'), 'monitor'); if (!b) return null; const mod = { exports: {} }; new Function('module', b)(mod); return mod.exports; })() : null;
const mon = MonM ? new MonM.Monitor(coach) : null;
const iqOut = opt('--iq'), iq = [];   // --iq out.json: the echo (re, im) at the followed distance step and 8 steps either side, every beep
live.onCycle = res => { coach.onCycle(res, live); if (mon) mon.step(res.t);
  if (iqOut && coach.lockK !== null && res.pr) { const k = coach.lockK, row = { t: res.t, k, d: coach.d, z: [] }; for (let j = k - 8; j <= k + 8; j++) row.z.push(res.pr[j] === undefined ? null : [res.pr[j], res.pi[j]]); iq.push(row); } }; live.onAnalysis = () => coach.onAnalysis(live);

const t0 = Date.now(); let checked = null;
const rnd = (k, v) => typeof v === 'number' && Number.isFinite(v) ? +v.toPrecision(T.check.round) : v;
const check = () => { const C = T.check, log = coach.log.map(r => fnv(T.check.round ? JSON.stringify(r, rnd) : JSON.stringify(r)));
  let same = 0, first = null; for (let i = 0; i < Math.max(log.length, C.log.length); i++) { if (log[i] === C.log[i]) same++; else if (first === null) first = i; }
  return { rows: C.log.length, replayRows: log.length, same, first, breaths: [C.breaths, coach.allBreaths.length], moves: [C.moves.length, coach.moveEvents.length], events: [C.events, coach.events.length] }; };
T.ev.forEach((e, i) => {
  if (T.check && i === T.check.atEv) checked = check();
  switch (e[0]) {
    case 'b': live.addBeep(e[1], e[2] ?? undefined); break;
    case 'f': { const step = 4096; for (let f = e[1]; f < e[1] + e[2]; f += step) { const n = Math.min(step, e[1] + e[2] - f); live.feed(audio(f, n), f); } break; }   // order is what matters, not the chunk size
    case 't': coach.tick(e[1]); break;
    case 'e': coach.ev(e[1], e[2]); break;
    case 'x': coach.finish(e[1]); break;
  }
});
if (T.check && !checked) checked = check();

console.log(`session ${T.startedAt} · ${T.native ? 'app ' + (T.app || '') : 'browser'} · ${L.mode} mode · beep every ${L.every.toFixed(3)} s · ${(nFrames / L.fs).toFixed(0)} s of audio in ${parts.length} part${parts.length > 1 ? 's' : ''} · ${T.ev.length} inputs, ${T.motion.length} motion readings${T.cut ? ' · TELEMETRY CUT SHORT' : ''} · replayed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (checked) {
  const ok = checked.same === checked.rows && checked.replayRows === checked.rows;
  console.log(ok ? `MATCH: all ${checked.rows} seconds of the coach's log are the same as in the app; breaths ${checked.breaths[1]}, movements ${checked.moves[1]}`
    : `DIFFERS: ${checked.same} of ${checked.rows} seconds the same (first difference at second ${checked.first}); breaths app ${checked.breaths[0]} / replay ${checked.breaths[1]}; movements app ${checked.moves[0]} / replay ${checked.moves[1]}${T.check.round ? '' : ' – an older save checks the exact last digits, which the phone and this computer can differ in; the CSV line below is the fair check'}`);
}
// what the app showed (the CSV inside the info file), column by column at its printed precision: works for every telemetry version
if (meta.csv) {
  const c = meta.csv.split('\n'), hi = c.findIndex(l => l.startsWith('time_s,phase')), H = hi >= 0 ? c[hi].split(',') : [];
  const parse = l => { const o = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(cur); cur = ''; } else cur += ch; } o.push(cur); return o; };
  const cols = { live_pos: 'live', state: 'state', dist_cm: 'dist', movements: 'moves', rate_now: 'rn', rate_now_note: 'rwhy', model_rate: 'ml', model_sure: 'mlc', your_rate: 'rate', depth_mm: 'depth', breath_vs_noise: 'q', phase: 'phase', guide_rate: 'pacerRate' };
  let n = 0, cells = 0, off = 0, first = null; const byE = new Map(coach.log.map(r => [r.e, r]));
  for (let i = hi + 1; hi >= 0 && i < c.length && c[i] && !c[i].startsWith('#'); i++) { const r = parse(c[i]), L = byE.get(+r[0]); if (!L) continue; n++;
    for (const [col, k] of Object.entries(cols)) { const j = H.indexOf(col); if (j < 0) continue; const a = r[j], b = L[k]; cells++;
      const same = b === null || b === undefined || b === '' || Number.isNaN(b) ? a === '' || a === 'NaN' : typeof b === 'number' ? a !== '' && Math.abs(+a - b) <= 0.6 * 10 ** -((a.split('.')[1] || '').length) + 1e-9 : String(b) === a;
      if (!same) { off++; if (!first) first = `second ${r[0]} ${col}: app ${a}, replay ${b}`; } } }
  if (n) console.log(off ? `CSV: ${off} of ${cells} values differ from what the app showed (first: ${first})` : `CSV: all ${cells} values in ${n} seconds match what the app showed`);
}
const tS = coach.t0 || 0;
if (coach.moveLog && coach.moveLog.length) { console.log('\nmovements counted:'); for (const m of coach.moveLog) console.log(`  ${(m.t - tS).toFixed(1)} s  ${m.kind}  ${m.text}${m.db !== undefined && m.db !== null ? " (" + (+m.db).toFixed(0) + " dB)" : ""}`); }
let q = null; try { q = coach._quality(); } catch (e) { }
console.log(`\nbreath vs noise at the end: ${q === null || q === undefined ? '–' : q.toFixed(1) + '×'} · whole breaths ${coach.allBreaths.filter(b => !b.half).length}`);
if (mon) {   // the breath monitor's result, as its summary shows it
  mon.finish(); const R = mon.report(), u = R.unit, fmtS = x => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`, f = (v, d = 2) => v === null || v === undefined || !isFinite(v) ? '–' : (v > 0 ? '+' : '') + v.toFixed(d);
  console.log(`\nmonitor: ${(R.measuredS / 60).toFixed(1)} min followed from ${(R.startT - tS).toFixed(1)} s · ${R.breaths.length} breaths (${R.clean.length} without small movement) · direction ${R.polSure ? 'from the breath shape' : 'assumed'}`);
  console.log(`  ${R.wins.length} still stretch(es), ${fmtS(R.stillS)} of ${fmtS(R.measuredS)} · left out: ${R.bigN} big movement(s) ${R.bigS.toFixed(0)} s (big = breathing level moved over ${R.bigMm.toFixed(2)} ${u}), ${R.smallN} brief flags kept (no shift) · echo lost ${R.gaps}× · back to 0 = within ±${R.tol.toFixed(2)} ${u}`);
  for (const x of R.wins) console.log(`  stretch ${x.i + 1}: ${(x.t0 - tS).toFixed(0)}–${(x.t1 - tS).toFixed(0)} s (${x.breaths} breaths) end ${f(x.end)} ${u} ${x.short ? 'too short' : x.back ? 'back to 0' : 'NOT back'} · rest ${f(x.restFirst)} → ${f(x.restLast)}${x.endedBy === 'movement' ? ` · then big movement ${f(x.moveMm)} ${u} ${x.moveS.toFixed(1)} s` : x.endedBy === 'echo lost' ? ' · then echo lost' : ''}`);
  console.log(`  typical breath in ${f(R.inMed)} · out ${f(R.outMed)} ${u} · jitter ${R.jitter === null ? '–' : R.jitter.toFixed(3)} ${u} · jumps held through ${R.jumps} (${f(R.jumpMm)} ${u} left out)`);
  if (args.includes('--breaths')) for (const b of R.breaths) console.log(`  ${(b.t - tS).toFixed(1).padStart(6)} s  stretch ${b.w + 1}  in ${b.inMm.toFixed(2)}  out ${b.outMm.toFixed(2)}  net ${f(b.net)}  rest ${f(b.end)}  top vs last ${b.topFromLast === null ? "–" : f(b.topFromLast)}  rest vs last ${b.fromLast === null ? "–" : f(b.fromLast)}${b.moved ? '  (movement)' : ''}`);
  if (opt('--monitor-csv')) { fs_.writeFileSync(opt('--monitor-csv'), 'time_s,displacement,stretch\n' + mon.series(1e9).map(p => `${(p.t - tS).toFixed(2)},${p.v === null ? '' : p.v.toFixed(3)},${p.w + 1}`).join('\n')); console.log('wrote', opt('--monitor-csv')); }
}
if (iqOut) { fs_.writeFileSync(iqOut, JSON.stringify(iq)); console.log('wrote', iqOut); }
if (opt('--dump')) {
  fs_.writeFileSync(opt('--dump'), JSON.stringify({ check: checked, release: CoachM.Coach.releaseTest ? CoachM.Coach.releaseTest(coach) : null, phaseTimes: coach.phaseTimes, t0: coach.t0, log: coach.log, moveLog: coach.moveLog, events: coach.events, beepLog: coach.beepLog, breaths: coach.allBreaths, info: T.info, settings: T.settings }));
  console.log('wrote', opt('--dump'));
}
