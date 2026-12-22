# Evenness over 2 minutes (22 Dec 2026, test)

How well each breath repeats the one before, 0 to 1, over the last 2 minutes. `class LongFlame` in the coach block of `breathe.html`. Shown in the live line and the end summary, logged each second (`even_2min`, `even_2min_vs_own`) and in the CSV summary (`even_2min_…`). Nothing in the sound reads it.

## Why

39 experienced Vipassana meditators rated how deep they were, 1 to 5, about 45 times each (OpenNeuro ds008836, CC0; 1,553 reports with 2 clean minutes before them). Inside a person, with block, time and the gap since the last report taken out:

| Before a deeper report | link (r) |
|---|---|
| Even breath over 2 min, measured offline | +0.13 (p 0.0001) |
| The same through this code, beep by beep | +0.10 (p 0.007); with breathing rate taken out +0.08 (p 0.06) |
| Breathe's flame, through the coach | −0.03 (nothing) |
| Slower breathing | +0.03 (nothing) |

It is faint: on people it hadn't seen it picked the deeper of two moments 54% of the time (50% = guessing), and the time in the session did as well. In a second group of 24 (ds001787) it was not confirmed. So it is a slow trend inside one session, never "you are deep now".

## How it reads

- Best match of the breath curve with itself 0.7 to 1.4 breath lengths later. The breath length comes from the whole breaths; when the rhythm disagrees (breaths split in two), either will do.
- It takes the distance before the 8 s drift filter, which bends slow breaths, and removes its own 30 s mean.
- Where the body settled at a new level (2 breaths after against 2 before, more than a breath's size) the curve is cut and each piece sits on its own level.
- Nothing is read with under a minute, under 60% still and clear, or a breath too weak against the noise, so a breath that fades isn't called uneven.

## Tests (`through_coach.js`)

Agreement with the clean offline measure inside a person, meditators' breath through the coach:

| | this code | first try (after the drift filter, no cuts) |
|---|---|---|
| Sitting still | 0.79 | 0.76 |
| Made-up shifts of 1–4 mm every 45–135 s | 0.72 | 0.14 |
| With the slow wander of real saved sonar sessions added | 0.58, read 41% of the time | not tried |

A wandering or weak echo lowers the number (0.22 instead of 0.35), so a low reading can be the sonar and not the breath.

16 saved sessions (15 from their CSV, 4 from the whole recording) were replayed before and after the change: every second of the coach's log, the breaths, the events and what the sound gets were the same. Not yet tried on a phone.
