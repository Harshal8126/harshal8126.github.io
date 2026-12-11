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

**Steps:** `python3 gen.py syn 0 1000` → `node dump.js syn.jsonl syn/*.json` (and real CSVs) → `python3 small.py` → `python3 export.py`
→ copy `breath-model.json` next to `breathe.html`. `real_eval.py` compares on hand-labelled real windows; `cal_eval.py <dump.jsonl> [session CSVs]` scores calibration sessions (with the CSVs: only windows where the person was following). Fine-tuning: add new labelled sessions to the dump and retrain.
