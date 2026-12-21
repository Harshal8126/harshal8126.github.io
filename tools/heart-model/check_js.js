// the app's forward pass (heart_ml.js) gives the same answers as train.py on the first 50 test windows. node check_js.js te.jsonl heart-model.json
const fs = require('fs'), path = require('path'), ML = require(path.join(__dirname, '..', '..', 'heart_ml.js'));
const M = ML.mlLoad(JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))), X = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').slice(0, 50).map(l => JSON.parse(l).x);
const ref = require('child_process').execSync(`python3 -c "import numpy as np,json;print(json.dumps(np.load('${process.argv[3]}.ref.npy').tolist()))"`).toString(), Rf = JSON.parse(ref);
let bad = 0; X.forEach((x, i) => { const p = ML.mlPredict(M, x); if (Math.abs(p.rate - Rf[0][i]) > 0.05 || Math.abs(p.conf - Rf[1][i]) > 1e-3 || Math.abs(p.none - Rf[2][i]) > 1e-3) bad++; });
console.log(bad ? `${bad} of 50 differ` : 'all 50 the same');
