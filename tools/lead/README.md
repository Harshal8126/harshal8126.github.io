# The leading guide (Practice > Guide)

23 Dec 2026, Harshal: anxious people can only watch their breath for short whiles, and beginners who watch it start to control it, which disturbs mind and breath; "Our slow guide is for them to do that" without noticing, "just focusing on guide". The old guide hardly did: it let go after about a minute and a half, near 12 breaths a minute. Code: `lead: true` in the Coach options (`_leadStep`, `_leadRest`, the `ld…` numbers in `CFG`), all in `breathe.html`. Only the Guide practice uses it (also when chosen by "Your breath picks" or the ringing test). Peeling the layers, the other practices, Calibration and "Classic guide only" are as they were.

## What it does
1. **Meets you.** After the opening the sound follows your breath for a minute. The screen says only "Just listen to the sound": no word about the breath.
2. **Leads.** Each guide breath is 3% longer than the last at 15 a minute, up to 5% at slower paces, down to the slowest pace you chose (6 a minute unless changed). People need a change of 6 to 10% in a single gap to tell. From 15 a minute that takes about three minutes.
3. **Only with you.** It goes on while your breath is at least 85% as long as the guide's. Behind for 14 s: it eases back to just above your pace. Dropped out (under 65%): the sound follows your breath for 16 s, then leads again in step with it. Lost twice: it stays at the slowest pace you kept, and tries once more after 90 s in step. If the pace read at the start was wrong (half the breaths missed), it reads it again.
4. **Small breaths.** The sound's rise and fall is 85% of your own breath's from the first guided breath and 65% at the slowest pace, so the breath should get longer, not bigger. More air than at the start (1.3×) makes it smaller still, never under 40%.
5. **Lets go** for 80 s (the sound follows you) when your breath turns uneven or sighing for 45 s, when it takes 1.6× the air of your start for 40 s, and after every 5½ minutes of leading if 2½ more are left. Each time it made your breathing work it comes back less slow; the third time it stops for good. Uneven is read against the guide's own lengthening, or being led would itself look uneven.
6. **Stays** until the release a minute before the silence. It no longer lets go because you seem comfortable: what a guide gives is gone 25 s after it stops.

## Tests
- `node tools/lead/sim.js`: eleven made-up breathers (comes along, half, not at all, only while the guide is near, fast start, can't go below 10, turns uneven, takes too much air; 3, 5, 12, 20 min) through the real Coach.
- `node tools/lead/replay.js [--ev] file.csv …`: saved sessions through the real Coach, old guide and new.
- Virtual people (project files, `virtual-people/`, PLAN.md round 2, `scripts/round2/`): below.

## Results (23 Dec)
12-minute sessions, the real Coach on 142 virtual sessions of 72 real people it was never tuned on. "Told" = they follow as people told to do so in a lab; "near" = nobody told them and they come along only while the guide is close to their breath.

| | old guide | new guide | new, if the sound does NOT make breaths smaller |
|---|---|---|---|
| leads for | 100 s | 364 s | 364 s |
| slowest | 12.3 a minute | 6.0 | 6.0 to 6.3 |
| breath at the end, told / near | 1.16× / 1.16× as long | 2.0× / 1.7× | 2.0× / 1.6× |
| typical CO2 loss (told) | 2.6 mmHg | 1.3 | 2.8 |
| lose over 5 mmHg, told / near | 16% / 15% | 8% / 3% | 23% / 20% |

- The silence afterwards is as even as before; no guide breath grew more than 5%; slips 1%.
- Fast, anxious start: down to 6.3 a minute, breath 1.4× as long (old: 14.9, 1.05×). Older people over 5 mmHg: 18% (old 32%), 39% if breaths don't get smaller.
- Someone who comes along half of the way gets a guide near 9.5; someone who doesn't come at all, near 10.3, never far ahead for long.
- **Promise not kept:** it was meant never to run a third ahead of someone for over 30 s. It did in 14 to 25% of the sessions where people dropped out or didn't follow, mostly for 30 to 45 s, when the breath was too uneven to read.
- Every other practice, the classic guide and Calibration give exactly the same output as before.
- Harshal's 15 saved sessions: everything before the guide reads the same, the guide is never faster than his own start, and with a breath that didn't follow it waits around 12 to 15 a minute.

## Not known
- **Whether anyone follows this sound without being told.** In Harshal's sessions so far his breath kept its own pace, but the old guide never went far from it. In studies untold listeners do slow down when music breathes at 75% of their own pace (Leslie 2019, 19 people), more than with a fixed 6 a minute.
- **Whether a smaller sound makes smaller breaths. The most important one:** if it doesn't, the new guide costs more air than the old one (last column). Being told to breathe "shallowly and naturally" halved the air beginners lose at 6 a minute (Szulczewski 2019, 46 people); a sound doing it is a guess. The end screen now says how much longer and how much bigger the breaths were at the end: longer than bigger is what we want.
- Air a minute read from the chest wanders by itself: 48% of 178 people sitting still went over 1.25× their first minute within 4 minutes, 15% over 1.66×. So it's only a late warning.
- Never tried on a phone.
