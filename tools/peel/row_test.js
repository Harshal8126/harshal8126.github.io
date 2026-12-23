// tools/peel/row_test.js — runs the page's own peelRow() (copied out of breathe.html) on a simulated session, to check the end-screen row
// and the history kept in localStorage read sensibly. node tools/peel/row_test.js
'use strict';
const fs = require('fs'), path = require('path'), repo = path.join(__dirname, '../..');
const html = fs.readFileSync(repo + '/breathe.html', 'utf8');
const a = html.indexOf('function peelRow(c) {'), b = html.indexOf('\nfunction lastProgress()', a), src = html.slice(a, b);
const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const store = {}, localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
const { Peel } = require(repo + '/peel.js');
const peelRow = new Function('Peel', 'fmt', 'localStorage', src + '\nreturn peelRow;')(Peel, fmt, localStorage);
// a fake coach that went through a few breaths
const evs = [], c = { gate: 'peel', phase: 'mirroring', lastMoveT: null, sighs: [], pacer: null, ev: (t, x) => evs.push(x), lastTickT: 0 };
let t = 0; const br = T => { const b = { t, T, Ti: 0.4 * T, Te: 0.45 * T, pz: 0.15 * T, depth: 4 }; t += T; c.lastTickT = t; Peel.onBreath(c, b); };
for (let i = 0; i < 20; i++) br(4.5);
c.phase = 'silence'; for (let k = 0; k < 4; k++) { for (let i = 0; i < 15; i++) br(4.5); br(2.5); br(7); br(2.4); for (let i = 0; i < 3; i++) br(4.5); }
for (let i = 0; i < 50; i++) br(4.6);
console.log(peelRow(c)); console.log(peelRow(c)); console.log(store['breathe.peel']); console.log(evs.slice(0, 6).join('\n'));
