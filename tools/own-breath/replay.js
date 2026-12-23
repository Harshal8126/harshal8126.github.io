// tools/own-breath/replay.js — the Guide on real saved sessions: each CSV's per-beep echo goes through the REAL Coach with own-breath.js. The breath is what the
// person did then, under that session's sound, so it can't show whether they would come along. It shows what the guide reads in a real breath, which step it
// takes and why, how close the sound is to the chest, and that it never starts a breath in before the chest does. node tools/own-breath/replay.js [--ev] file.csv …
'use strict';
const fs = require('fs'), path = require('path'), repo = path.join(__dirname, '../..'), EV = process.argv.includes('--ev'); process.env.REPO = repo + '/';
const { load } = require(repo + '/tools/breath-model/dump.js'); global.OwnBreath = require(repo + '/own-breath.js').OwnBreath;
const m = fs.readFileSync(repo + '/breathe.html', 'utf8').match(/<script id="coach">([\s\S]*?)<\/script>/), mod = { exports: {} }; new Function('module', m[1])(mod); const C = mod.exports, med = C.med;
const ml = f => { try { return C.mlLoad(JSON.parse(fs.readFileSync(repo + '/' + f, 'utf8'))); } catch (e) { return null; } }, MLM = ml('breath-model.json'), PHM = ml('breath-phase.json');
function run(beeps) {
  const L = Math.max(180, Math.ceil(beeps[beeps.length - 1].t)), d = beeps.slice(1, 400).map((b, i) => b.t - beeps[i].t).sort((p, q) => p - q), every = Math.max(0.02, Math.round(d[d.length >> 1] * 1000) / 1000), la = 0.0185, k2 = -la / (4 * Math.PI) * 1000;
  const c = new C.Coach({ lengthS: L, targetRate: 6, every, gate: 'guide', effortless: true, remedies: true, prev: null, ownGuide: true, ...(L > 300 ? {} : L <= 200 ? { openS: 20, mirrorS: 30, releaseS: 20, silenceS: 35, closeS: 25, listenMaxS: 60 } : { openS: 30, mirrorS: 40, releaseS: 40, silenceS: 60, closeS: 35, listenMaxS: 90 }) }); c.mlModel = MLM; c.phModel = PHM; c.usualRate = null;
  const live = { lambda: la, every, mode: 'near', tracker: { people: [] }, result: { slots: [] }, dist: k => k * 0.0036 }, S = []; let last = -1;
  for (const b of beeps) { c.lockId = 'own'; c.lockK = b.k; c.lockDist = b.k * 0.36; if (c.lockT === undefined || c.lockT === null) c.lockT = 0; const a = b.raw / k2, mm = Math.pow(10, b.db / 20), pr = [], pi = []; pr[b.k] = mm * Math.cos(a); pi[b.k] = mm * Math.sin(a); c.onCycle({ t: b.t, pr, pi }, live);
    if (b.t - last >= 0.1) { last = b.t; const s = c.tick(b.t); S.push({ t: b.t, ph: s.phase, pos: s.pos, sw: s.swell, live: s.live, chest: c.lpv, pol: c.pol, led: c.obs && c.obs.led }); } }
  return { c, S, L };
}
const f1 = v => v === null || v === undefined || !isFinite(v) ? '–' : v.toFixed(1), pc = v => v === null || v === undefined || !isFinite(v) ? '–' : Math.round(100 * v) + '%';
for (const f of process.argv.slice(2).filter(a => a !== '--ev')) {
  let B; try { B = load(f); } catch (e) { continue; } if (B.beeps.length < 500) continue; const { c, S, L } = run(B.beeps), O = c.obs, G = S.filter(s => s.ph === 'guiding'), R = O ? O.recs : [], r = O && O.ref;
  const jump = G.length ? Math.max(...G.map((s, i) => i && s.t - G[i - 1].t < 0.4 && s.sw && G[i - 1].sw ? Math.abs(s.pos - G[i - 1].pos) : 0)) : 0;
  console.log(`${path.basename(f).slice(0, 8)} ${(L / 60).toFixed(0)} min, ${R.length} whole breaths (the Coach's own list: ${c.allBreaths.filter(b => !b.half).length})${c.obErr ? ' ERROR ' + c.obErr : ''}\n   read: ${r ? `in ${f1(r.in)} s, out ${f1(r.out)} s, rest ${f1(r.rest)} s; varies in ${pc(r.spIn)}, out ${pc(r.spOut)}; caught or unfinished ${pc(r.bad)}` : 'not enough breaths'}; guide ${Math.round(G.length / 10)} s, ends at: ${O ? O.step : '–'}${O ? `, steps taken ${O.steps}, went back ${O.backs}×` : ''}; largest change of the sound in 0.1 s ${jump.toFixed(2)}`);
  if (EV) console.log(c.events.filter(e => e.e > (c.phaseTimes.guiding ?? 0) - 1).map(e => '      ' + e.e.toFixed(0) + ' ' + e.text.slice(0, 210)).join('\n'));
}
