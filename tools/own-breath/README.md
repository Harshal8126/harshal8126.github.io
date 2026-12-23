# The Guide goes with your own breath (test, 23 Dec 2026)

`own-breath.js` in the repo root, switched on for Practice > Guide. It replaces the guide that led people slower (b95e68a, `tools/lead/`, removed).

Harshal, 23 Dec: "What Hemachandra says about forcing breath brings disturbed mind. This should be like we first analyze and figure out breathing pattern then make it even at that rate if thats not already and then slowly increase the exhale time and the pause after that. And not just slow down breath."

## What it does
The sound is your own breath. It never starts a breath in before you do, so there is nothing to keep up with and no beat. Only the part that needs help is played as you usually breathe it.

| Step | What you hear | Moves on when | Steps back when |
|---|---|---|---|
| 1 Read | the sound goes with you | 9 breaths read (it looks at the last 14) | |
| 2 Even | the part that wavers, in or out, lasts as long as it usually does; the rest is you. 8 breaths with help, 6 without | the breath stays even in the 6 without help (or, after 3 rounds, is even with it) | its own lengths are read again; if help makes it less even, half as much help |
| 3 Longer breath out | the breath out fades later than yours, like a struck bell: 8% of it, at least 0.15 s | yours comes along twice, 5 breaths each | after 9 to 12 breaths without coming along the sound goes back to yours |
| 4 Rest | after the breath out the layers sink into quiet, a little deeper every 5 breaths. It ends when you breathe in | | the breath in comes back with a catch: less quiet |

- **Limits:** never more than a quarter of your own breath past what your breath does when let alone (measured again after every 20 breaths of help), never past twice the breath in. The breath in is never made longer than you usually take it.
- **Strain** (uneven for 12 s, sighs, catches): it only goes with you for 10 breaths. Even again: on from there, one step shorter. Not even: back to step 2. Three times: 25 breaths of only going with you, then it reads afresh.
- **The close:** the breath out comes back to its own length over 35 s, then the sound only goes with you, then silence.
- **In step:** the Coach's breath curve runs 0.45 s late. Here 0.3 s of that is taken back (`near`).

## Why so
| Source | Says | Used for |
|---|---|---|
| Hemachandra, Yogashastra 6.4 | "Mind does not get stability if it is put to trouble through exercises of the breath" | nothing is asked; every offer is withdrawn when the breath doesn't take it |
| Krishnamacharya, Yogasanagalu | equal breaths first; unequal ones "only after we are adept in it", or "you may get chest pain" | step 2 before step 3 |
| Desikachar, The Heart of Yoga ch. 6 (a summary) | find a ratio you can manage, lengthen gradually, don't be too ambitious; pauses come later and must "never disturb the in- and out-breaths" | step 3 before 4; the rest is never cued, and shrinks if the breath catches |
| Hatha Yoga Pradipika 2.9, 2.15 | breathe out "slowly and not forcibly"; the breath is tamed "by slow degrees", like lions and elephants | small steps, each taken twice |
| Yoga Sutra 1.34, 2.50; Vijnana Bhairava 25 | breath out and rest outside; long and subtle; don't hurry out of the pause | steps 3 and 4, in that order |
| Visuddhimagga, the gong | a struck gong goes on ever finer, and the mind goes with it | the shape of the breath out |

**Where they differ.** Krishnamacharya's equal breath means in = out. The Gita 5.27 can be read the same way. Here "even" means each breath like the last one, in your own proportion: making the halves equal would already be a change put on the breath, and Harshal said "at that rate". Vimuttimagga warns against breathing long on purpose at all, so the breath out is only offered, never asked for.

**The quarter.** 35 real people followed a guide (10,251 breaths, Zenodo 23820925). Share of breaths with a sigh, a catch or a breath cut short or left unfinished: 2.6% while the guide's breath was up to a quarter longer than their own, 4.4% at a quarter to a half, 6.0% up to three quarters, 10.3% beyond. After the guide stopped, the first 25 s had 16% after a near guide and 38% after a far one.

## Tests
- `node tools/own-breath/sim.js` made-up breathers through the real Coach: comes along, doesn't, can't go further, turns uneven, wavers in one part, fast, slow, 3 to 20 min.
- `node tools/own-breath/page_test.js` the words, the end-screen row, the CSV lines, and that every other practice is untouched.
- `node tools/own-breath/replay.js [--ev] session.csv …` a saved session's echo through the guide.

### Results
**On 71 virtual people it had never met** (12 minutes each, once, after everything was set; the strain figures are the real table above, applied to how far each guide asks people to go):

| | This guide | The slow-down guide (b95e68a) | The older one |
|---|---|---|---|
| Breaths with a sign of strain, if they come along | 2.7 in 100 | 5.6 | 3.1 |
| Breaths more than a quarter past their own | 4 in 100 | 65 | 25 |
| Helped for | 6 min 20 s | 6 min 20 s | 1 min 33 s |
| Pace at the end, against their own (not a goal) | 6% longer breaths | 119% longer | 18% longer |

2.6 in 100 is the floor: the share when a guide keeps to people's own pace. For someone who comes only a quarter of the way all three are at that floor.

- **Evenness, breath out:** wavers half as much while helped (13% against 25% without). Coming a quarter of the way: 19% against 24%.
- **Evenness, breath in:** only a little better (18% against 22%; better in 64% of people).
- **Step 2 slows nothing:** breath length 1.00 of their own.
- **Breath out at the end of the guide:** 1.21 of their own (middle half 1.09 to 1.37); 1.04 if they come a quarter of the way. Breath in 0.98.
- **How far they got:** 47 of 71 reached the rest, 10 were at the longer breath out, 8 were still being evened, 6 were only being followed.
- **After it lets go:** no rougher and no steadier than without a guide. Virtual people keep nothing, so this can't tell whether real ones do.
- The sound rose for a moment while the chest still rested in about 3 of 1,000 readings.

**Harshal's 12 readable saved sessions:** breath in wavers 24%, breath out 24% (median). Already even at the first look in 4; of the other 8, 3 got to the longer breath out in time. That breath was made under other sounds.

## CSV
`own_guide_ends_at`, `own_wavered`, `own_steps_out`, `own_stepped_back`, `own_helped_s`, `own_even_at_s`, `own_rest_at_s`, then lengths and wavering at the `start`, `end` and in the `silence`, and `own_let_go` = time:in/out/rest each time the sound let go. That last line is the one to read: does the breath out grow when the sound is NOT helping?

## Not known
- Never tried on a phone. Whether a sound can steady or lengthen a breath nobody is told to follow is the open question. Virtual people do what they are set to do.
- Real chests are messier than made-up ones, and part of the wavering the sonar reads may be the sonar.
