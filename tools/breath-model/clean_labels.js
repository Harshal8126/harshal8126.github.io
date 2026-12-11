// Clean-moment labels: real sessions with no reference sensor still teach the model.
// Breath rate changes slowly, so the calm stretches of a session (where the script and the model clearly agree)
// label themselves, and a noisy stretch sitting between two calm ones that agree gets a rate between them.
// Everything else stays unlabelled (left out – NOT "nothing to read").
//
//   node clean_labels.js out.jsonl session1.csv session2.csv ...   (real CSVs, or synthetic .json to test)
//   node clean_labels.js --check out.jsonl syn/*.json              (synthetic: also scores the labels against the true rate)
// Output rows are dump.js rows plus y (the label) and ys ('clean' | 'bridge'); append them to the fine-tuning set.
const fs = require('fs'), path = require('path');
const { run } = require('./dump.js');
const { mlLoad, mlPredict } = require('./ml_model.js');
const REPO = process.env.REPO || path.join(__dirname, '../../');
const M = mlLoad(JSON.parse(fs.readFileSync(REPO + 'breath-model.json', 'utf8')));

const CFG = {
  scriptClear: 0.5,   // script's "clear" score needed for a calm window
  modelSure: 0.6,     // model's confidence needed (same as the app's "shown")
  agree: 0.10,        // script and model within 10% of each other
  maxGap: 90,         // a noisy window can sit at most this many seconds from each calm anchor
  bridgeAgree: 0.15,  // the two anchors around it within 15% of each other
  noneMax: 0.7,       // no bridge where the model is fairly sure nobody is breathing in view (person left)
};

function label(rows) {
  const anchors = [];
  for (const r of rows) {
    const p = mlPredict(M, r.x); r.m = p.rate; r.mc = p.conf; r.mn = p.none;
    const ok = r.rn && r.rc >= CFG.scriptClear && p.rate && p.conf >= CFG.modelSure && p.none < 0.5 && Math.abs(Math.log(r.rn / p.rate)) <= Math.log(1 + CFG.agree);
    if (ok) anchors.push({ e: r.e, rate: Math.sqrt(r.rn * p.rate) });
  }
  let j = 0;
  for (const r of rows) {
    while (j < anchors.length && anchors[j].e < r.e) j++;
    const here = anchors[j] && anchors[j].e === r.e ? anchors[j] : null;
    if (here) { r.y = here.rate; r.ys = 'clean'; continue; }
    const a = anchors[j - 1], b = anchors[j];
    if (a && b && r.mn <= CFG.noneMax && r.e - a.e <= CFG.maxGap && b.e - r.e <= CFG.maxGap && Math.abs(Math.log(a.rate / b.rate)) <= Math.log(1 + CFG.bridgeAgree)) {
      const w = (r.e - a.e) / (b.e - a.e); r.y = Math.exp((1 - w) * Math.log(a.rate) + w * Math.log(b.rate)); r.ys = 'bridge';
    } else r.y = null;
  }
  return rows;
}

if (require.main === module) {
  let args = process.argv.slice(2); const check = args[0] === '--check'; if (check) args = args.slice(1);
  const [out, ...files] = args, o = fs.createWriteStream(out);
  const S = { clean: [], bridge: [], none: 0, all: 0, noisyWithTruth: 0, bridgedNoisy: 0, onAway: 0 };
  for (const f of files) {
    const truth = check ? JSON.parse(fs.readFileSync(f, 'utf8')).truth : null;
    for (const r of label(run(f).rows)) {
      S.all++; const t = truth ? truth[r.e] : null;
      if (t && r.ys !== 'clean') { S.noisyWithTruth++; if (r.ys === 'bridge') S.bridgedNoisy++; }
      if (!r.y) { S.none++; continue; }
      o.write(JSON.stringify({ f: path.basename(f), e: r.e, x: r.x, rn: r.rn, rc: r.rc, y: +r.y.toFixed(2), ys: r.ys }) + '\n');
      if (check) { if (t) S[r.ys].push(Math.abs(r.y / t - 1)); else S.onAway++; }
    }
  }
  o.end();
  console.log(`${S.all} windows: ${S.all - S.none} labelled (${((S.all - S.none) / S.all * 100).toFixed(0)}%)`);
  if (check) {
    const q = (a, x) => a.length ? (a.filter(v => v <= x).length / a.length * 100).toFixed(1) + '%' : '–';
    for (const k of ['clean', 'bridge']) console.log(`  ${k.padEnd(6)} ${String(S[k].length).padStart(5)} windows · within 10% ${q(S[k], .1)} · within 20% ${q(S[k], .2)}`);
    console.log(`  noisy windows (with a true rate) that got a bridge label: ${(S.bridgedNoisy / Math.max(1, S.noisyWithTruth) * 100).toFixed(0)}%`);
    console.log(`  labels where the true rate is unknown (person away, a long hold, or under 3 breaths in the window): ${S.onAway} of ${S.all - S.none}`);
  }
}
module.exports = { label, CFG };
