# Breathing-rate model (test)

A small neural network that reads the breathing rate from the sonar echo the app is already following.
It runs in `breathe.html` once a second **in test mode**: shown on the live panel ("model (test)") and saved in the CSV
(`model_rate, model_sure, model_none, model_shown`), but it does **not** steer the guide yet.

**Input:** the coach's own buffers for the last 32 s – the breath signal (phase, mm) and the echo strength (dB), with
moving parts left out. Features: autocorrelation of each over 1–16 s (the shape of the rhythm, scale-free) plus 8 numbers
(how much is usable, breath vs jitter, spreads, crossings). The feature code lives in `breathe.html` (`mlFeatures`) and
training uses that same code through `dump.js`.

**Model:** MLP 130 → 64 → 32 → 45 classes (44 rate bins 3–42/min + "nothing to read"), int8 weights, `breath-model.json` (22 KB).

**Training (v1, 5 Dec 2026):** 900 synthetic sessions from `gen.py` (breathing with varied rate, depth, rhythm, sighs, holds,
talking; sway, movement, busy hands, leaving; a still echo in the same distance step, which doubles the phase or the strength),
calibrated to the two real sessions of 5 Dec. Real recordings so far are too few to train on; they are used to test.

| test | current script | model |
|---|---|---|
| 100 held-out synthetic sessions, at the same share of time shown (54%) | 74% within 20% · 8.5% double/half | 98% within 20% · 0.2% double/half |
| real session 5 Dec 08:25, 57 windows hand-labelled from the waveforms (my estimates, not measured truth) | 77% shown · 73% within 10% | 100% shown · 89% within 10% · 100% within 20% |

Caveat: in stretches where I could not read the rate by eye, the model still answered 85% of the time – it is more confident
on real data than it should be. That is why it stays in test mode until real recordings with a reference confirm it.

**Calibration sessions** (Calibration button in the app): the CSV says `# calibration plan`; `dump.js` then labels each window with the guide pace (whole window inside one pace, ≥10 s after it began) – real labels for testing and fine-tuning.

**Clean-moment labels** (`clean_labels.js`, for real sessions with no reference sensor, e.g. busy rooms with people moving): breath rate
changes slowly, so calm windows where the script and the model agree within 10% label themselves, and a noisy window between two calm
windows (each at most 90 s away, agreeing within 15%) gets a rate between them. Everything else is left out – never labelled "nothing to read".
`node clean_labels.js out.jsonl session*.csv` → rows with `y` and `ys` (`clean` / `bridge`) to add to the fine-tuning set.
Check on the 100 held-out synthetic sessions (`node clean_labels.js --check out.jsonl syn/s09*.json`, 11 Dec 2026): 52% of windows labelled;
calm labels 99% within 20% of the true rate, bridge labels 96% within 20% (84% within 10%); a third of the noisy windows get a bridge label;
116 of 7,078 labels fall where the true rate is unknown. Caveat: on real data both readers can be wrong together (e.g. both doubled), so
compare a few sessions against a calibration or contact-mode reference before trusting it fully.

**Fine-tuning** (`finetune.py`, numpy only): starts from `breath-model.json`, keeps its input scaling, trains 10 gentle epochs on the
labelled real windows (bridge labels count less and get a softer target) mixed with 4× as many synthetic windows so it keeps what it knew,
then writes `breath-model-ft.json` in the same int8 format (checked: the app's `mlPredict` gives the same answers as Python).
Whole sessions are held out; it prints before/after and a VERDICT (keep the old model if held-out accuracy drops or it answers more
often when there is nothing to read). `python3 finetune.py labels.jsonl --syn syn.jsonl` → copy `breath-model-ft.json` over
`breath-model.json` only if the verdict says so and a live test agrees.
Test (11 Dec 2026, 100 harder synthetic "busy room" sessions: weaker echo, 2–3× more movement, busy hands most of the time): trained on
clean-moment labels from 70, scored on the other 30 against the true rate, the result was about neutral – a few more seconds shown
(51% vs 47%) at slightly lower accuracy, and equal accuracy at a stricter threshold. The held-out check against clean-moment labels
looked better (96% vs 95% within 20%) because those labels favour easy stretches. Expect real gains only from real recordings,
where the model meets something new; trust the verdict less than a calibration session.

**Rough-rate labels** (11 Dec 2026): a typed rough rate is enough to train on. `node dump.js out.jsonl --rate 16 session*.csv`
labels every window of those sessions with "about 16/min" (`ys: 'rough'`); `finetune.py` gives such rows a wide target
(`--rough 10` = may be off by about 10%). Your usual rate while still is fine, as long as it holds for that session (15–17 is fine;
slowing from 16 to 10 is not). Test on made-up sessions: with one rough rate per session (off by up to ~10%) the model learned
nearly as well as from exact rates (most confident half of readings: 95% vs 99% within 20% on normal sessions; 90% vs 90% in
busy rooms with a second person breathing nearby), and it showed a wrong rate less often. Keep a few calibration sessions
as the final check, since they catch a rough rate that was wrong.

**Travelling** (phone moving near you: on a seat, in a hand, in a train or car). `python3 gen.py trav 7000 7300 --travel` makes
made-up sessions where the phone itself moves – hand drift, vehicle rocking (which can sit right in the breathing range), engine
vibration, bumps, hand tilt – so every echo shifts together. Normal sessions from the same seeds are unchanged.
`python3 score.py data.jsonl [--model a.json --model b.json]` scores models (and the current script) on any labelled dump.
Test (11 Dec 2026, 100 made-up travel sessions, other seeds than the fine-tuning ones):

| | shown | within 20% of true rate (of those shown) | wrong but shown |
|---|---|---|---|
| phone resting (<1 mm shake), current model | 65% | 65% | 23% |
| phone resting, fine-tuned on 200 travel sessions with rough rates | 41% | 78% | 9% |
| phone in hand (>1 mm), current model | 62% | 39% | 38% |
| phone in hand, fine-tuned with rough rates | 22% | 44% | 12% |
| normal still sessions, current → fine-tuned | 80% → 76% | 93% → 95% | 5% → 3.5% |

So fine-tuning makes travel safer (it stays quiet instead of guessing) and helps when the phone rests, but with the phone in a hand
the single echo cannot tell the phone's own movement from breathing. That needs the phone's motion cancelled first (motion sensor,
or still echoes at other distances, which move only when the phone moves).

**Your real travel test:**
1. In the app, type your usual rate in **Your usual breath rate** (e.g. 16) before starting, and record while travelling with the
   phone near you. The live panel shows whether the model agrees (within 20%) and how often so far; **Save CSV** keeps the rate.
2. `node dump.js trip.jsonl trip*.csv` – CSVs with a typed rate are labelled with it automatically (`--rate 16` overrides, or labels older CSVs).
3. `python3 score.py trip.jsonl` – how often the model shows a rate and agrees with yours.
4. With several trips: `python3 gen.py syn 0 1000 && node dump.js syn.jsonl syn/*.json` (and travel ones: `gen.py trav 7000 7200 --travel`,
   `cat` the dumps together), then `python3 finetune.py trip.jsonl --syn syn.jsonl` and copy `breath-model-ft.json` only if the verdict
   and another trip agree.

**The model helps find you** (11 Dec 2026): when the sonar page finds no one breathing (it needs a still scene), the coach already
follows up to 6 strong echoes at 15–80 cm. Each one is now read by the model every second as well as by the rhythm check; an echo counts
when the model reads it surely (shown, 4–30/min, moving ≥ 0.1 mm) at a steady pace (within 15% of the last second's), three checks in a
row. The surest echo wins; the usual rate typed before the session only breaks ties (×1.25 within 20%, ×0.8 beyond 50%). An echo the
model found must read as breathing in ≥ 40% of its first minute (or the rhythm check must agree), else it is dropped.
`search_test.js` replays made-up scenes (a person from `gen.py`, a fidgeting hand, a still wall), 100 sessions:

| | first echo picked is you | time on you | time on the hand | first pick (median) |
|---|---|---|---|---|
| rhythm check only | 42% | 48% | 23% | 36 s |
| with the model | 70% | 60% | 24% | 32 s |

Per second, the model reads the person 63% of the time (rhythm check 31%) and the fake hand 14% (17%). The hand is made up: the coach's
own filtering makes it look much like breathing, so real hands may fool it less or more. Your phone is the real test.

**The model scans every distance** (12 Dec 2026): from the first second the model also reads every 4 cm from 15 to 100 cm (about 3 beeps a
second, distances at least 8 dB above the quietest quarter), not only the strongest echoes after 8 s. `FIELD=1` spreads the echoes over every
distance with noise, `HIDE=1` leaves you out of the strong-echo list (a belly seen from leg level). 30 sessions:

| | time on you | time on the hand | first pick (median) | time on you, hidden |
|---|---|---|---|---|
| before | 48% | 38% | 33 s | 0% |
| with the scan | 53% | 35% | 23 s | 20% |

**25 beeps a second** (11 Dec 2026): `python3 gen.py fast 0 300 --every 0.04` makes sessions at the app's fastest beep option; `dump.js` now
takes the beep spacing from the beeps themselves (it always assumed 0.32 s before, which sized the coach's buffers wrongly for fast CSVs).
`breath-model.json` is now fine-tuned on 300 such sessions (`finetune.py fast.jsonl --syn syn.jsonl`, 10 epochs, lr 1e-4). 100 test sessions each:

| | 25 a second: shown / within 20% / wrong but shown | standard: shown / within 20% / wrong but shown |
|---|---|---|
| before | 65% / 91.2% / 5.7% | 80% / 93.3% / 5.4% |
| after | 66% / 93.5% / 4.3% | 81% / 94.5% / 4.4% |

At 25 a second more beeps are left out as movement (window 75% usable vs 84%), so the model shows a reading less often.
Live in the app from 11 Dec 2026 (the site needed a second push to rebuild). The app's 'beeps quiet' warning follows the beep speed too: 50 dB at 0.32 s, 28 dB at 0.04 s (faster beeps overlap the room's echoes of the
last beep, so 'above noise' reads ~20 dB lower at the same loudness).

**Steps:** `python3 gen.py syn 0 1000` → `node dump.js syn.jsonl syn/*.json` (and real CSVs) → `python3 small.py` → `python3 export.py`
→ copy `breath-model.json` next to `breathe.html`. `real_eval.py` compares on hand-labelled real windows; `cal_eval.py <dump.jsonl> [session CSVs]` scores calibration sessions (with the CSVs: only windows where the person was following). Fine-tuning: add new labelled sessions to the dump and retrain.

## Breath-phase model (test, logged only)

A second small model marks, moment by moment, breathing in, breathing out or pausing, so breath starts and the pause after breathing out come from a model and not the turning-point script. It is logged only (per-second `model_phase`, `model_phase_sure`, a `# breaths by the breath-phase model` section and `model_breaths`, `model_breath_rate_median`, `model_exhale_pause_median_s`, `model_breath_sure_median` in the summary); nothing steers by it yet.

- Input: 10 s of the followed echo (raw_mm, 10 values a second, fast beeps only) and the breath period the rate model reads (or the typed usual rate). Output: in / out / pause for the moment 0.9 s before the newest value. MLP 172-128-64-3, int8 weights in `breath-phase.json`.
- Training data (`phase/realsyn.py`): made-up breaths with known edges (10–20/min and 0.12–1 mm mostly, sometimes 4–32/min and up to 3 mm; pauses up to 45% of the out-breath, holds, sighs, a chest copy 0.2–1 s behind) laid over the real noise of 3 recordings (11–12 Dec), with each recording's own breathing removed (0.15–0.6 Hz replaced by random-phase noise at the level on either side), plus 200 sessions from `gen.py`.
- A breath starts where breathing in begins and holds ≥ 0.3 s; a new start within 60% of the period replaces the last one only if breathing in is clearer there (`phDecode` in breathe.html).
- Test on the leg-level recording's noise, held out of training (`phase/train4.py`):

| breath depth | starts found | false starts | start timing | pause length (each / over 4 breaths) |
|---|---|---|---|---|
| 0.6–1 mm | 88% | 16% | 0.2 s | 0.3 / 0.36 s |
| 0.3–0.6 mm | 84% | 18% | 0.3 s | 0.2 / 0.40 s |
| 0.12–0.3 mm | 64% | 40% | 0.4 s | 0.5 / 0.80 s |

- On the real leg-level session (replayed through the app's code): 134 breaths, median 15.4/min, pause median 0.4 s, sure median 0.58. The app's features match training to 1e-7 and give the same answer on 93/93 test windows.
- Shallow still breathing (about 0.27 mm against 0.17 mm noise at leg level) is the weak spot. Next: train on the recordings themselves (keeping confident breaths), feed it several echoes at once, and calibration sessions for true labels.
- To retrain: `python3 phase/final.py` (reads the recordings from /mnt/project-files/breath-weak-labels/real/).
