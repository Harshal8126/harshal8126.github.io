// Saved sonar sessions through the real coach, the real conductor, quiet-pause.js and safe-phase.js: what the mind reading says with an older page and with this one,
// how often the breath rested, and which sounds were held back. node tools/quiet-pause/replay.js [--old older_breathe.html] [--usual '{"rate":15}'] [--json out.json] session.csv ...
const fs = require('fs'), path = require('path'), R0 = path.join(__dirname, '../../'), A = process.argv.slice(2), opt = k => { const i = A.indexOf(k); return i < 0 ? null : A.splice(i, 2)[1]; };
const OLD = opt('--old'), US = opt('--usual'), OUT = opt('--json');
const mm = { exports: {} }; new Function('module', 'require', '__dirname', 'process', fs.readFileSync(R0 + 'tools/breath-model/dump.js', 'utf8').replace('if (require.main === module)', 'if (false)'))(mm, require, R0 + 'tools/breath-model', process); const { load } = mm.exports;
const { SafePhase } = require(R0 + 'safe-phase.js');
const block = (h, id) => h.match(new RegExp(`<script id="${id}">([\\s\\S]*?)<\\/script>`))[1], page = f => { const h = fs.readFileSync(f, 'utf8'), a = { exports: {} }, b = { exports: {} }; new Function('module', block(h, 'coach'))(a); new Function('module', 'window', block(h, 'conductor'))(b, {}); return { C: a.exports, D: b.exports }; };
function run(P, S, quiet, usual) {
  const { C, D } = P, dts = S.beeps.slice(1, 400).map((b, i) => b.t - S.beeps[i].t).sort((p, q) => p - q), every = Math.max(.02, Math.round(dts[dts.length >> 1] * 1000) / 1000), la = .0185, k2 = -la / (4 * Math.PI) * 1000, L = Math.max(180, Math.ceil(S.beeps[S.beeps.length - 1].t - S.beeps[0].t));
  const { QuietPause } = quiet ? require(R0 + 'quiet-pause.js') : { QuietPause: null }; if (QuietPause) QuietPause.reset(); SafePhase.reset();
  const co = { lengthS: L, targetRate: 6, every, gate: 'guide', effortless: true, remedies: true }; if (usual) co.usual = usual; const c = new C.Coach(co), cd = new D.Conductor({ bed: 'auto', seed: 7 });
  const live = { lambda: la, every, mode: 'near', tracker: { people: [] }, result: { slots: [] }, dist: k => k * .0036 }, played = []; let first = true, tk = -1, e0 = null;
  for (const b of S.beeps) { const a = b.raw / k2, m = Math.pow(10, b.db / 20), pr = [], pi = []; pr[b.k] = m * Math.cos(a); pi[b.k] = m * Math.sin(a); if (first) { c.tick(S.beeps[0].t); first = false; }
    c.lockId = 'own'; c.lockK = b.k; c.lockDist = b.k * .36; c.onCycle({ t: b.t, pr, pi }, live);
    if (b.t - tk >= .1) { tk = b.t; const st = c.tick(b.t), { cues } = cd.update(c, st, b.t); if (e0 === null) e0 = b.t; const q = QuietPause ? QuietPause.cues(cues, c, st, b.t, SafePhase.breathPhase) : cues; for (const x of SafePhase.cues(q, c, st)) played.push({ type: x.type, at: x.at - c.t0 }); } }
  return { c, C, played, rep: QuietPause ? QuietPause.report(c.t0) : null, rests: QuietPause ? QuietPause.rests.map(q => [q.t - c.t0, q.t - c.t0 + q.d]) : null };
}
const share = (L, w) => L.length ? Math.round(100 * L.filter(r => r.mw === w).length / L.length) : 0, words = c => { const L = c.log.filter(r => r.mw); return { read: L.length, calm: L.length ? +(L.reduce((s, r) => s + r.mc, 0) / L.length).toFixed(2) : null, ...Object.fromEntries(['Settled', 'Neutral', 'Stirred', 'Strained', 'Shaken'].map(w => [w, share(L, w)])) }; };
const core = c => JSON.stringify([c.allBreaths.map(b => [b.t, b.T, b.Te, b.depth]), c.log.map(r => [r.e, r.phase, r.vs, r.lf, r.rn, r.moves])]), out = [], N = page(R0 + 'breathe.html'), Q = OLD ? page(OLD) : null;
for (const f of A) {
  const S = load(f), n = run(N, S, true, US ? JSON.parse(US) : null), o = Q ? run(Q, S, false, null) : null, r = n.rep, inRest = P => P.filter(x => !['beat', 'tick', 'wood'].includes(x.type) && n.rests.some(q => x.at > q[0] + 0.6 && x.at < q[1])).length;
  const row = { f: path.basename(f).slice(0, 8), min: +(n.c.log.length / 60).toFixed(1), now: words(n.c), was: o ? words(o.c) : null, big: n.c.mind.big.length, held30: n.c.log.filter(q => q.hold).length, same: o ? core(o.c) === core(n.c) : null, phases: o ? JSON.stringify(o.c.phaseTimes) === JSON.stringify(n.c.phaseTimes) : null, rests: r.rests, restS: Math.round(r.restS), longs: r.longs, longest: +r.longest.toFixed(1), dropped: r.dropped, waited: r.waited, beats: r.beats, cut: r.cut, sounds: n.played.length, startedInRest: inRest(n.played), startedInRestBefore: o ? inRest(o.played) : null };
  out.push(row); console.log(JSON.stringify(row));
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(out));
