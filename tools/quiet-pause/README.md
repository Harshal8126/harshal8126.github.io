# Quiet pauses: no new sound starts while the breath rests

23 Dec 2026, Harshal: "We can implement top 3". Code: `quiet-pause.js` in the repo root, called from `step()` in `breathe.html` before `SafePhase.cues`.

**Why.** In 39 Vipassana meditators (about 2,700 natural pauses of 4 s or more) fast brain waves drop as soon as the breath pauses, about 15%, or 8% with the muscles matched, and stay down until the breath returns. 98 people in Rishikesh lean the same way with far fewer pauses. More or longer pauses did not mean a deeper sitting, so nothing here rewards a long pause or asks for one.

**What it does**
- Reads the rest from the chest itself (`coach.lf.S`, the unfiltered distance): slower than a quarter of the usual breathing speed near the bottom of the breath, or still for 2.4 s anywhere, body not moving. Stiller than 30 s counts as "can't see the breath", not as a rest.
- Birds, phrases, the sigh's bloom and the falling wind are dropped if they fall into a rest. Body-tour tones, the chant (6 s at most), the bell and the Om (3 s at most) wait for its end. Peeling tones wait for the next breath out. The ringing test tones don't start in a rest.
- A phrase's last note starts before your usual rest does (when the rest after breathing out is a second or more).
- In a rest of 4 s or more the steady beat stops and pad, drone, rain and brook may sink but not rise. While the guide leads, its beat and swell carry on. Counted ticks are never touched.
- Off in Calibration, the rhythm test and Monitor.

**What other code can call:** `QuietPause.resting()`, `.restFor(t)` (seconds, 0 while moving), `.long(t)` (4 s or more), `.rests` (`{t, d}`), `.report(t0)`.

**Tests**
- `node tools/quiet-pause/test.js`: made-up chest and sounds.
- `node tools/quiet-pause/replay.js --old older_breathe.html session.csv …`: saved sessions through the real coach and conductor, before and after.

**Results (23 Dec)**
- Real belts played through the real coach with the phone's own jitter (breath about 7 times the jitter). Tuned on 30 recordings, then run once on 18 people-sessions it had not seen: 92% of 119 long rests spotted, typically 0.9 s after they began (95% and 0.9 s at 10 beeps a second). About 9% of the fast part of the breath out was taken for a rest, and it notices the breath coming back roughly half a second late, so a sound can come a little later than it had to.
- 15 saved sessions, 94 minutes: 597 sounds, 116 used to begin inside a rest, now 48 (they start in the first moments, before the rest can be known). 70 dropped, 13 waited. Breaths, readings and phases are identical to before.
- Not tried on a phone. A breath too faint for the echo can look like a rest.
