const fs = require('fs');
exports.sig = (dir, id) => { const h = fs.readFileSync(`${dir}/${id}.hea`, 'utf8').split('\n'), [, ns, f, n] = h[0].split(/\s+/).map((v, i) => i ? parseFloat(v) : v), age = +(h.find(l => /Age/.test(l)) || '').match(/Age: *(\d+)/)?.[1];
  const names = [], fmt = []; for (let i = 1; i <= ns; i++) { const p = h[i].split(/\s+/); fmt.push(p[1]); names.push(p.slice(8).join(' ')); }
  const b = fs.readFileSync(`${dir}/${id}.dat`); let get; if (fmt[0].startsWith('16')) { const a = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~1))); get = i => a[i]; }
  else if (fmt[0].startsWith('212')) get = i => { const o = (i >> 1) * 3; let v = i & 1 ? b[o + 2] | ((b[o + 1] & 0xf0) << 4) : b[o] | ((b[o + 1] & 0x0f) << 8); return v > 2047 ? v - 4096 : v; };
  const N = Math.floor((fmt[0].startsWith('16') ? b.length / 2 : b.length / 1.5) / ns); return { fs: f, n: N, names, age, get: (c, i) => get(i * ns + c) }; };
exports.ann = (file) => { const b = fs.readFileSync(file), out = []; let t = 0; for (let i = 0; i + 1 < b.length;) { const w = b[i] | (b[i + 1] << 8), A = w >> 10, I = w & 1023; i += 2; if (!A && !I) break;
  if (A === 59) { t += ((b[i] | (b[i + 1] << 8)) << 16) | (b[i + 2] | (b[i + 3] << 8)); i += 4; } else if (A === 63) { if (out.length) out[out.length - 1].aux = b.toString('latin1', i, i + I); i += I + (I & 1); } else if (A < 60) { t += I; out.push({ i: t, type: A }); } } return out; };
// 4 Hz mean of a channel, on true time (250 Hz is not a whole multiple of 4: a rounded step drifted 0.8%, 5 s after 10 min – the first round of tests was wrong for that reason)
exports.at4 = (r, c) => { const n = Math.floor(r.n / r.fs * 4), x = new Float64Array(n); for (let i = 0; i < n; i++) { const a = Math.max(0, Math.round((i - 0.5) * r.fs / 4)), b = Math.min(r.n, Math.round((i + 0.5) * r.fs / 4)); let s = 0; for (let k = a; k < b; k++) s += r.get(c, k); x[i] = s / (b - a); } return x; };
