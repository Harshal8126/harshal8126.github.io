# Peeling the layers (test)

A full Breathe session built on Harshal's idea (21 Dec 2026): once the breath has aligned with the therapy, the mind still wanders now and then and the irregular rhythm comes back. That return has subtler causes and is a sign of entering a subtler domain, so the wander is a stage, not a failure. He said "We can implement top 3" on 23 Dec. Design notes: `breath-mind/therapy-design.md` in the project files.

Practice → **Peeling the layers**. Best at 10–20 min. Asks nothing.

## What happens
1. **Opening** as usual (the safe-sounding opening from `safe-phase.js`).
2. **Meet:** the sound follows your breath. It leads only once your own rhythm has held for 6 breaths (or after 150 s).
3. **Lead, gently:** the effortless guide, never more than 20% slower than your own pace, and at most one slow-down every 30 s (14 Dec: two in 8 s, then tense breathing). It steps back on strain or once you are comfortable, as before.
4. **Silence**, 45% of the session (40% under 10 min). No counting ticks here: the guide never comes back.
5. **Wander and return** (`peel.js`), per breath:
   - held = 6 breaths in a row "on"; wander = 3 "off" in a row, or 2 with one clearly off, or one far off, or a stretch with no readable breath;
   - "off" is judged against your own wobble (the band widens for an uneven breather);
   - back = 3 "on" again, or 4 breaths agreeing at a new pace. Back by itself → one faint tone on the next breath-out (at least 20 s apart);
   - still off after 3 breaths → one very faint low tone, once per wander, at most 4 a session, 90 s apart.
6. **Lens:** what counts as "off" gets finer (rhythm → also in/out split, size, sighs → also body movement and the pause after breathing out). Zoom in after 3 min with no wander, or 3 wanders that came back by themselves within 4 breaths; zoom out when the last 3 all needed the low tone. The return tone rises with the lens (Sa, Pa, high Sa).
7. **End screen:** deepest lens, wanders and how they came back, how long the breath held before a wander (first half → second half), last time's result (phone's `breathe.peel`). CSV: `peel_*` lines. Events: every hold, wander, return and zoom.

## Tests
- `node tools/peel/sim.js` — the real Coach fed beep by beep with simulated breathers (steady, rhythm wanders, subtle wanders, uneven, 10 min). Checks: no ticks in the silence, slow-downs spaced, guide never >20% below own pace, no tone before the guide lets go, few tones in the in-breath, ≤4 low tones, few false wanders, ≥60% of rhythm wanders caught.
- `node tools/peel/real.js file.csv …` — the reader on real saved sessions (per-beep echo through the real Coach). Their breathing was under that session's sound, so this shows how often it would call a wander, not whether it helps.
- `node tools/peel/row_test.js` — the page's own end-screen row.

## Results (23 Dec)
- Simulated: all checks pass. Caught 18 of 27 rhythm wanders (67%) and 11 of 28 subtle ones (39%; these only show at the finer lenses). Steady breathers: no false wander; uneven breathers (cv 0.15): 0–1 per 20 min.
- Harshal's 16 saved sessions: 0–10 wanders each (10 in the 20-min one, 7 back by themselves); most never got past the rhythm lens; the 20-min one reached the finer lens.
- Not tried on a phone. The tones' loudness is a guess.
