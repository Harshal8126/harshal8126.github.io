// Run the coach over a session (synthetic .json or a real CSV's per-beep echo) and dump, every 2 s:
// model features (from the coach's own buffers), the script's live rate, and the truth/label if known.
const fs = require('fs'), path = require('path'), REPO = process.env.REPO || path.join(__dirname, '../../');
const grab = (file, id) => { const h = fs.readFileSync(REPO + file, 'utf8'), m = h.match(new RegExp(`<script id="${id}">([\\s\\S]*?)<\\/script>`)); const mod = { exports: {} }; new Function('module', m[1])(mod); return mod.exports; };
const CoachM = grab('breathe.html', 'coach'), { mlFeatures } = CoachM;   // the app's own feature code
function load(f) {
  if (f.endsWith('.json')) { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return { beeps: j.t.map((t, i) => ({ t, raw: j.raw[i], db: j.db[i], k: 80 })), truth: j.truth, meta: j.meta }; }
  const L = fs.readFileSync(f, 'utf8').split('\n'), i = L.findIndex(l => l.startsWith('# breathing echo, each beep')); const beeps = [];
  if (i >= 0) for (const l of L.slice(i + 2)) { if (!l.trim() || l.startsWith('#')) break; const p = l.split(',');
    // the live app follows the averaged body echoes (group_mm), not the single echo (raw_mm): replay that, so training sees what the app sees
    const g = p[11] !== undefined && p[11] !== '' ? +p[11] : null; beeps.push({ t: +p[0], raw: g !== null && isFinite(g) ? g : +p[1], db: +p[9], k: +p[10] }); }
  // the app's own live rate at the time (from the per-second log), for reference
  const j = L.findIndex(l => l.startsWith('# each second')), hdr = L[j + 1].split(','), app = {};
  for (const l of L.slice(j + 2)) { if (!l.trim() || l.startsWith('#')) break; const p = l.split(','), r = Object.fromEntries(hdr.map((h, k) => [h, p[k]])); app[+r.time_s] = r.rate_now ? +r.rate_now : null; }
  // calibration sessions: the guide pace is the label – while guiding, the whole 32 s window inside one step, at least 10 s after the step began
  let truth = null; const gi = hdr.indexOf('guide_rate'), ci = hdr.indexOf('calib_step'), pi = hdr.indexOf('phase');
  if (L.some(l => l.startsWith('# calibration plan')) && gi >= 0 && ci >= 0) {
    const rows = []; for (const l of L.slice(j + 2)) { if (!l.trim() || l.startsWith('#')) break; const p = l.split(','); rows[+p[0]] = { ph: p[pi], g: +p[gi], c: p[ci] }; }
    const first = {}; rows.forEach((r, e) => { if (r && r.ph === 'guiding' && first[r.c] === undefined) first[r.c] = e; });
    truth = rows.map((r, e) => { if (!r || r.ph !== 'guiding' || e - first[r.c] < 42) return null; for (let q = e - 31; q <= e; q++) if (!rows[q] || rows[q].ph !== 'guiding' || rows[q].c !== r.c) return null; return r.g > 0 ? r.g : null; });
  }
  // a usual rate typed in the app before the session ('# rough rate: 16/min'): a rough label for every window, unless calibration gave real ones
  const rl = L.find(l => l.startsWith('# rough rate:')), rm = rl && rl.match(/([\d.]+)\/min/), rough = rm ? +rm[1] : null;
  return { beeps, truth, app, rough };
}
function run(f, every = 2) {
  const { beeps, truth, app, meta, rough } = load(f), lambda = 0.0185, k2mm = -lambda / (4 * Math.PI) * 1000;
  // beep spacing from the beeps themselves (0.32 s standard, 0.04 s = 25 a second): the coach sizes its buffers by it, as in the app
  const dts = beeps.slice(1, 400).map((b, i) => b.t - beeps[i].t).sort((p, q) => p - q), beepEvery = dts.length ? Math.max(0.02, Math.round(dts[dts.length >> 1] * 1000) / 1000) : 0.32;
  const coach = new CoachM.Coach({ lengthS: 720, targetRate: 6, every: beepEvery }), live = { lambda, every: beepEvery, mode: 'near', tracker: { people: [] }, result: { slots: [] }, dist: k => k * 0.0036 };   // dist: metres per distance step, as the sonar page (the coach's movement checks ask for it)
  let lastS = -1, nextDump = 30; const rows = [];
  for (const b of beeps) {
    if (lastS < 0) coach.tick(0);
    coach.lockId = 'own'; coach.lockK = b.k; coach.lockDist = b.k * 0.36;
    const a = b.raw / k2mm, m = Math.pow(10, b.db / 20), pr = [], pi = []; pr[b.k] = m * Math.cos(a); pi[b.k] = m * Math.sin(a);   // arrays like the live engine's (only the followed step is filled)
    coach.onCycle({ t: b.t, pr, pi }, live);
    if (Math.floor(b.t) !== lastS) { lastS = Math.floor(b.t); const st = coach.tick(b.t);
      if (lastS >= nextDump) { nextDump = lastS + every;
        rows.push({ e: lastS, x: mlFeatures(coach.sig, coach.ampSig, b.t).map(v => +v.toFixed(4)), rn: st.rateNow, rc: st.rateConf || 0, why: st.rateWhy || '', y: truth ? truth[lastS] : (rough || undefined), ...(!truth && rough ? { ys: 'rough' } : {}), app: app ? app[lastS] : undefined }); } }
  }
  return { rows, meta };
}
// node dump.js out.jsonl session*.csv                    features (+ calibration labels, if any)
// CSVs saved with "Your usual breath rate" filled in carry that rate already and are labelled with it (ys: 'rough').
// node dump.js out.jsonl --rate 16 session*.csv          rough-rate labels: you breathed at about 16/min in these sessions
//   (your usual rate while still is fine; every window gets y=16, ys='rough', and finetune.py treats it as a loose label)
if (require.main === module) { const a = process.argv.slice(2), out = a.shift(); let rough = null; const ri = a.indexOf('--rate');
  if (ri >= 0) { rough = +a[ri + 1]; a.splice(ri, 2); if (!(rough >= 3 && rough <= 42)) { console.error('--rate needs breaths per minute, 3-42'); process.exit(1); } }
  const o = fs.createWriteStream(out);
  for (const f of a) { const { rows, meta } = run(f); for (const r of rows) o.write(JSON.stringify({ f: f.split('/').pop(), ...r, ...(rough ? { y: rough, ys: 'rough' } : {}) }) + '\n'); }
  o.end(); }
module.exports = { run, load };
