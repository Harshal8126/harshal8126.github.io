// heart_ml.js carries a copy of breathe.html's breathing-rate model code; this checks the copy is still the same. node check_copy.js
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..', '..');
const ml = fs.readFileSync(path.join(R, 'heart_ml.js'), 'utf8'), br = fs.readFileSync(path.join(R, 'breathe.html'), 'utf8');
const a = ml.indexOf('\n', ml.indexOf('==== copied from breathe.html')) + 1, b = ml.indexOf('// ==== end of the copy'), copy = ml.slice(a, b);
const s = br.indexOf('const ML_WIN = 32'), e = br.indexOf('\n}\n', br.indexOf('function mlPredict(')) + 3, orig = br.slice(s, e);
console.log(copy === orig ? 'SAME' : 'DIFFERENT – copy breathe.html lines from "const ML_WIN" to the end of mlPredict into heart_ml.js'); process.exit(copy === orig ? 0 : 1);
