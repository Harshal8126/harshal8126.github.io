# The second breath reader (22 Dec 2026, test)

`breath-reader.js` + `breath-reader.json` (160 KB). It reads the breathing pace next to the first model (`breath-model.json`). It is shown on the live line and in the end summary ("Second reader (test)") and logged each second (`reader_rate, reader_sure, reader_none, reader_shown`, plus `reader_…` lines in the CSV summary). **Nothing in the sound reads it**, and it is off when the phone lies on the body. Without the json file the page works as before.

**How it differs.** The first model looks at the last 32 s afresh every second. This one listens all the time and remembers: every half second it takes the breath curve and the echo strength (from `coach.sig` and `coach.ampSig`) and updates its own memory (one GRU layer, 128 cells, 101,000 numbers, whole-number weights). It says the pace (44 steps from 3 to 42 a minute, or "nothing to read") and how sure it is. It shows a pace from 60% sure.

**What it learned from.** 2,481 four-minute sessions made of real breathing: open nights (PhysioNet Challenge 2018, ODC-By 1.0) and people awake, among them meditators (Fantasia and CEBS, ODC-By; OpenNeuro ds008836 and ds001787, CC0; iSLEEPS, CC BY 4.0). The breathing was stretched to 4.5–32 a minute, joined with noise from 9 saved sonar sessions whose own breathing had been taken out, and played through this page's coach. In practice the echo strength is made to swing once or twice a breath, or to say nothing, because a saved session of 12 Dec does that.

## Tests

"Right" = within 20% of the true pace. "Wrong but shown" is a share of all seconds. Both readers show a pace equally often.

| | first model: right / wrong but shown | second reader |
|---|---|---|
| Strangers breathing at their own pace, with sonar noise it never heard | 77% / 17% | 85% / 11% |
| – slower than 8 a minute | 21% / 37% | 62% / 27% |
| – 8 to 12 a minute | 65% / 23% | 71% / 18% |
| Strangers, quiet room | 89% / 9% | 94% / 5% |
| 110 people, chest distance by radar, 1 minute each | 87% / 8% | 91% / 6% |
| 15 saved sessions, the seconds where a careful look back is clear (pace 12–24) | 99% / 1% | 99% / 1% |
| Made-up sessions with nobody there: shows a pace anyway | 53% | 16% |

For the strangers, two readers were trained and each person was read by the one that never met them; the reader in the page was trained on all of them, the same way. Radar people were never used in training.

- **Not better everywhere.** In a quiet room at 8 to 12 a minute it is right 87% against 86% but quiet more often (69% against 83%).
- **Slow breath on the real phone is untested.** No saved session has a slow, paced stretch. One paced session (Calibration) would settle it.
- On the saved sessions there is no gain to see: both are right wherever the truth is clear.
- About 0.3–0.5 ms of work per second of session (measured in node, not on a phone).

## What else changed
Nothing: the coach block is the same, byte for byte. `node page_test.js session.csv …` plays saved sessions through the page with and without the reader; over all 15 the rest of the log, the events and the breaths were the same.

Training scripts, data and the breath language model it grew out of are kept outside this repo (project files, `breath-language/`).
