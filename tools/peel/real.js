// tools/peel/real.js — "Peeling the layers" on real saved sessions: each CSV's per-beep body echo is fed to the REAL Coach with gate 'peel'
// (as tools/breath-model/dump.js does). The breathing is what the person did then, under that session's sound, not under this session's
// guide, so this checks how the wander reader behaves on real sonar breaths (how often it calls a wander, skips, tones), not whether it helps.
// Usage: node tools/peel/real.js file.csv …
'use strict';
const fs = require('fs'), path = require('path'), repo = path.join(__dirname, '../..');
process.env.REPO = repo + '/';
const { load } = require(repo + '/tools/breath-model/dump.js');
global.Peel = require(repo + '/peel.js').Peel;
const { SafePhase } = require(repo + '/safe-phase.js');
const html = fs.readFileSync(repo + '/breathe.html', 'utf8'), m = html.match(/<script id="coach">([\s\S]*?)<\/script>/), mod = { exports: {} }; new Function('module', m[1])(mod); const CoachM = mod.exports;
const ml = f => { try { return CoachM.mlLoad(JSON.parse(fs.readFileSync(repo + '/' + f, 'utf8'))); } catch (e) { return null; } };
const MLM = ml('breath-model.json'), PHM = ml('breath-phase.json');
for (const f of process.argv.slice(2)) {
  let d; try { d = load(f); } catch (e) { console.log(path.basename(f).slice(0, 8), 'not a Breathe CSV with per-beep echo'); continue; }
  const { beeps } = d; if (beeps.length < 500) { console.log(path.basename(f).slice(0, 8), `only ${beeps.length} beeps`); continue; }
  const L = Math.floor(beeps[beeps.length - 1].t), dts = beeps.slice(1, 400).map((b, i) => b.t - beeps[i].t).sort((p, q) => p - q), every = Math.max(0.02, Math.round(dts[dts.length >> 1] * 1000) / 1000);
  const lambda = 0.0185, k2mm = -lambda / (4 * Math.PI) * 1000, silenceS = Math.round((L >= 600 ? 0.45 : 0.4) * L);
  const coach = new CoachM.Coach({ lengthS: L, targetRate: 6, every, gate: 'peel', effortless: true, remedies: true, silenceS, prev: null });
  coach.mlModel = MLM; coach.phModel = PHM; coach.usualRate = null;
  const live = { lambda, every, mode: 'near', tracker: { people: [] }, result: { slots: [] }, dist: k => k * 0.0036 };
  let lastT = -1, tones = [];
  for (const b of beeps) {
    coach.lockId = 'own'; coach.lockK = b.k; coach.lockDist = b.k * 0.36; if (coach.lockT === undefined || coach.lockT === null) coach.lockT = 0;
    const a = b.raw / k2mm, mm = Math.pow(10, b.db / 20), pr = [], pi = []; pr[b.k] = mm * Math.cos(a); pi[b.k] = mm * Math.sin(a);
    coach.onCycle({ t: b.t, pr, pi }, live);
    if (b.t - lastT >= 0.1) { lastT = b.t; coach.tick(b.t); tones.push(...Peel.cues(coach, b.t, SafePhase.breathPhase)); }
  }
  coach.finish(lastT); const Q = Peel.summary(coach), W = coach.pl ? coach.pl.wanders : [];
  const silMin = coach.phaseTimes.silence !== undefined ? (Math.min(lastT, coach.phaseTimes.closing ?? lastT) - coach.phaseTimes.silence) / 60 : 0;
  console.log(`${path.basename(f).slice(0, 8)} ${Math.round(L / 60)} min, ${every}s beeps: lead ${coach.phaseTimes.guiding !== undefined ? Math.round(coach.phaseTimes.guiding) + ' s' : 'never'} · silence ${silMin.toFixed(1)} min · ${Q ? `aligned ${Q.aligned} · deepest ${Peel.LENS[Q.deepest]} · wanders ${Q.wanders} (${Q.byLens.join('/')} by lens, self ${Q.self}) · tones back ${Q.backs} / presence ${Q.pres} · hold med ${Q.holdMed !== null ? Math.round(Q.holdMed) + ' s' : '-'} · back in ${Q.backMed ?? '-'} breaths · judged ${Q.judged}, skipped ${Q.skipped} · why: ${[...new Set(W.map(w => w.why.replace(/\d+/g, 'n')))].join('; ')}` : 'no breath judged'}`);
}
