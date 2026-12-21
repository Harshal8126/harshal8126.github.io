# Heartbeat model and breathing model on the heart page (test, 21 Dec 2026)

Harshal (21 Dec): "For the heartbeat page also I would like to have a model like we have for breath. And for breath in that page we can use that same model."

**Beep rates.** Breathe beeps every 0.32 s (about 3 a second) or, as an option, every 0.04 s (25 a second); the heart page sweeps continuously,
one period every 512 samples at 48 kHz (about 94 a second). Breathe's breathing-rate model does not see beeps: `mlGrid` puts the breath
signal on a 0.25 s grid over 32 s first, so the same model runs on the heart page. `heart_core.js` gives it the chest distance (0.4 s
smoothed) and the echo strength, about 10 a second (`o.mlSig`, `o.mlAmp`). `heart_ml.js` carries a copy of breathe.html's model code;
`node check_copy.js` says SAME while the copy matches.

**Heartbeat model** (`heart-model.json`, MLP 294-64-32-46, int8, ~39 KB): input = autocorrelation of both heart bands' knock envelopes
at 0.24–2.4 s and of the 0.9–6 Hz movement at 0.24–1.5 s (50 a second grid, last 20 s), plus 13 numbers (band sizes, peakiness, the
counting's own reading, breathing rate). Output: 45 rate bins 40–180/min + "no heartbeat to read". Shown when sure ≥ 0.6 and none < 0.5.

**Training data** (`session.js`, `gen.js`): made-up sessions fed beep by beep through the page's own code: two knocks per beat (S1, S2 at
0.3–1.2 of S1, 0.22–0.42 s apart, sometimes a third), bump or ringing knocks, 0.01–0.3 mm, heart 42–175, breathing 5–24/min with uneven
breaths and the page's breath pauses, sway, noise; 15% with no heartbeat. 4,000 sessions (66,531 windows) to train, 500 held out.

| held-out made-up sessions (8,218 windows) | shown | within 10% | double or half | shown with no heartbeat |
|---|---|---|---|---|
| counting (clear ≥ 0.3, what the page shows) | 37% | 93% | 4.4% | 3.3% |
| model (sure ≥ 0.6) | 44% | 96% | 2.6% | 0.5% |
| model (sure ≥ 0.8, about the counting's share) | 37% | 99% | 0.8% | 0% |

| breathing, same windows | shown | within 15% | half or less |
|---|---|---|---|
| breath-to-breath counting | 79% | 96% | 1.5% |
| Breathe's model (sure ≥ 0.6) | 87% | 94% | 0% |

Caveat: all made up. No real heart page recording exists yet; the knock shapes are guesses. Like Breathe's first model, it stays in test
mode (shown under the numbers, saved in the CSV) until real sessions with a watch or oximeter reading say it reads right.

**Steps:** `node gen.js tr0.jsonl 0 1000` (… to 4000), `node gen.js te.jsonl 10000 10500`, then
`python3 train.py tr*.jsonl --test te.jsonl --out heart-model.json --epochs 8 --wd 3e-3 --h1 64 --h2 32` (numpy only), then
`node check_js.js te.jsonl heart-model.json` (the page's forward pass matches Python on 50 windows), and copy `heart-model.json` next to `heart.html`.
