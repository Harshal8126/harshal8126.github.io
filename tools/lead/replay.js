// tools/lead/replay.js — the leading guide on real saved sessions: each CSV's per-beep echo goes through the REAL Coach twice, with the guide as it was
// (lead off) and as it is now (lead on). The breath is what the person did then, under that session's sound, so it can't show whether they would follow.
// It shows what the new guide would have done with such a breath: how slow it dares, how far it runs ahead of someone who doesn't come along, and that
// everything outside the guide (opening, listening, mirroring, your pace) reads the same. Usage: node tools/lead/replay.js [--ev] file.csv …
'use strict';
const fs = require('fs'), path = require('path'), repo = path.join(__dirname, '../..'), EV = process.argv.includes('--ev'); process.env.REPO = repo + '/';
const { load } = require(repo + '/tools/breath-model/dump.js');
const m = fs.readFileSync(repo + '/breathe.html', 'utf8').match(/<script id="coach">([\s\S]*?)<\/script>/), mod = { exports: {} }; new Function('module', m[1])(mod); const C = mod.exports;
const ml = f => { try { return C.mlLoad(JSON.parse(fs.readFileSync(repo + '/' + f, 'utf8'))); } catch (e) { return null; } }, MLM = ml('breath-model.json'), PHM = ml('breath-phase.json');
function run(beeps, lead) {
  const L = Math.max(180, Math.ceil(beeps[beeps.length - 1].t)), d = beeps.slice(1, 400).map((b, i) => b.t - beeps[i].t).sort((p, q) => p - q), every = Math.max(0.02, Math.round(d[d.length >> 1] * 1000) / 1000), la = 0.0185, k2 = -la / (4 * Math.PI) * 1000;
  const c = new C.Coach({ lengthS: L, targetRate: 6, every, gate: 'guide', effortless: true, remedies: true, prev: null, lead, ...(L > 300 ? {} : L <= 200 ? { openS: 20, mirrorS: 30, releaseS: 20, silenceS: 35, closeS: 25, listenMaxS: 60 } : { openS: 30, mirrorS: 40, releaseS: 40, silenceS: 60, closeS: 35, listenMaxS: 90 }) }); c.mlModel = MLM; c.phModel = PHM; c.usualRate = null;
  const live = { lambda: la, every, mode: 'near', tracker: { people: [] }, result: { slots: [] }, dist: k => k * 0.0036 }, G = []; let last = -1, lastG = 0;
  for (const b of beeps) { c.lockId = 'own'; c.lockK = b.k; c.lockDist = b.k * 0.36; if (c.lockT === undefined || c.lockT === null) c.lockT = 0; const a = b.raw / k2, mm = Math.pow(10, b.db / 20), pr = [], pi = []; pr[b.k] = mm * Math.cos(a); pi[b.k] = mm * Math.sin(a); c.onCycle({ t: b.t, pr, pi }, live);
    if (b.t - last >= 0.1) { last = b.t; const s = c.tick(b.t); if (s.phase === 'guiding' && c.pacer) G.push({ t: b.t, dt: Math.min(1, b.t - lastG), T: c.pacer.T, u: s.ml && s.ml.shown ? 60 / s.ml.rate : null, swell: s.swell }); lastG = b.t; } }
  return { c, G, L };
}
const med = C.med, f1 = v => v === null || v === undefined || !isFinite(v) ? '–' : v.toFixed(1);
for (const f of process.argv.slice(2).filter(a => a !== '--ev')) {
  let S; try { S = load(f); } catch (e) { continue; } if (S.beeps.length < 500) continue; const o = run(S.beeps, false), n = run(S.beeps, true), nm = path.basename(f).slice(0, 8), pre = x => JSON.stringify([x.c.base && x.c.base.rate && +(x.c.phaseTimes.guiding ?? -1).toFixed(1), x.c.log.filter(r => r.phase !== 'guiding' && r.e < (x.c.phaseTimes.guiding ?? 1e9)).map(r => [r.phase, r.rn, r.vs])]);
  const D = x => { const T = x.G.map(g => g.T), base = x.c.base ? x.c.base.T : null; let far = 0, run0 = 0; for (const g of x.G) { if (g.u && g.T > 1.333 * g.u) run0 += g.dt; else if (g.u) run0 = 0; far = Math.max(far, run0); } let up = 1, lg = x.c.ld && x.c.ld.log || []; for (let i = 1; i < lg.length; i++) if (lg[i].t - lg[i - 1].t < 1.5 * lg[i - 1].T + 0.5) up = Math.max(up, lg[i].T / lg[i - 1].T);
    return `guides ${Math.round(x.G.reduce((a, g) => a + g.dt, 0))} s, ${f1(T.length ? 60 / T[0] : null)} → ${f1(T.length ? 60 / Math.max(...T) : null)}/min, mostly ${f1(T.length ? 60 / med(T) : null)}; faster than own start ${base && T.length ? (100 * T.filter(v => v < base - 0.05).length / T.length).toFixed(0) : '–'}%; over a third ahead at most ${far.toFixed(0)} s${lg.length ? `; largest step ${(100 * (up - 1)).toFixed(1)}%; lost ${x.c.ld.miss}, rests ${x.c.ld.rests}, strain ${x.c.ld.strains}` : ''}`; };
  console.log(`${nm} ${(o.L / 60).toFixed(0)} min, own ${f1(o.c.base && o.c.base.rate)}/min\n   was: ${D(o)}\n   now: ${D(n)}\n   before the guide the same: ${pre(o) === pre(n)}`);
  if (EV) console.log(n.c.events.filter(e => e.e > (n.c.phaseTimes.guiding ?? 0) - 1).map(e => '      ' + e.e.toFixed(0) + ' ' + e.text.slice(0, 170)).join('\n'));
}
