// node gen.js out.jsonl from to   – made-up sessions (seeds from..to-1) → one line per analysis window: heart features, script readings, truth
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..', '..');
const core = require(path.join(R, 'heart_core.js')), ML = require(path.join(R, 'heart_ml.js')), S = require('./session.js');
const BM = ML.mlLoad(JSON.parse(fs.readFileSync(path.join(R, 'breath-model.json'), 'utf8')));
const [out, a, b] = [process.argv[2], +process.argv[3], +process.argv[4]], f = fs.openSync(out, 'w');
for (let seed = a; seed < b; seed++) { const O = S.randomOpts(seed);
  S.run(O, core, (o, tr, t) => { const x = ML.heartFeatures(o); if (!x) return; const bp = ML.breathPredict(BM, o);
    fs.writeSync(f, JSON.stringify({ s: seed, t: Math.round(t), x: x.map(v => +v.toFixed(4)), y: tr.hr, br: tr.br, p: tr.inPause ? 1 : 0, hr: o.hr, clear: o.clear, sb: o.breath, mb: bp ? [bp.rate, bp.conf, bp.none] : null }) + '\n'); }); }
fs.closeSync(f);
