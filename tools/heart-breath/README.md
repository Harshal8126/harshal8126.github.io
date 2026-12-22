# Heart and breath (22 Dec 2026)

Five ideas from the body-rhythm research, in Breathe (`breathe.html`):

| Idea | Where | What it shows |
|---|---|---|
| Warm hands | "Heart and breath" tab | how much the fingertip pulse grew during one unbroken touch (blood flow, not temperature) |
| Sleep ladder | same tab | how much of the time the heart beats in step with the breath, added up over readings, on the scale of sleep |
| Breath age | same tab | a game: the age at which a typical person's breath moves the heart as much as yours |
| Afterglow | Practice list in a guided session | a bell, then no guide: when the calm came, how long it held, how often it broke and came back |
| Fair baselines | every guided session | "Your own calm": your usual resting breath, learned from the last weeks and moving with you; it loosens the read limits, never tightens them |

`heart_breath.js` holds the maths (no page code in it). The tests here run it on public recordings of real people.

## What the tests say

**Heart in step with breath** (Bartsch and others, PNAS 2012: dream sleep 3.1%, awake 4.8%, light sleep 8.5%, deep sleep 12.8%). The width of the lock is set to 4.8 rather than 5, so that 40 healthy people awake average about 4.7%.

- Fantasia, awake: young 5.4%, old 4.0%; chance alone would give 1.8% and 2.5%.
- Nights of people with sleep apnea: deep sleep 10.9% (chance 1.2%), light 1.9%, awake 1.1%, dream 0.5%. Broken sleep keeps the lock low.
- One 3 min reading holds no lock at all in 85% of awake and 67% of deep-sleep pieces. Telling deep sleep from awake: 0.68 at 3 min, 0.77 at 30 min, 0.8 at 2 h (0.5 = a coin, 1 = always right). So the ladder adds readings up, shows a rung only from 30 min, and gives the range it could be.

**Breath age** uses the heart's swing with the breath (longest minus shortest beat, in ms), corrected for breathing and heart rate. The lag between breath and heart was a much weaker marker (0.74 against 0.94 for telling young from old), so it isn't used.

- Curve fitted on 372 people (553 readings): typical miss 9 years, 75% within 15 years.
- Checked on people it never saw (Fantasia): 21–34 years read 32 in the middle, 68–85 years read "over 60".
- The same person varies by about 4 years from piece to piece. Shown only at 9–22 breaths a minute, because slow breathing makes the swing larger at any age.

**The phone itself** (`virtual_phone.js`: real heartbeats and breathing turned into camera frames and a tilting phone, then read back). 280 readings of 3 min:

- Breath read in 222, within 1 a minute of the belt in 202. The rest show nothing.
- Breath age shown in 219; phone and ECG typically 1 year apart. Lock 4.3% against 4.2%.
- Another person's belly, or a hand's slow sway, never passed as "breathing along with the heart" (320 tries at 3 min, 560 at 90 s). A very steady sway can still pass on its steadiness alone (1 in 160).
- Pulse alone, no belly: readable in 7 of 106 intensive-care readings, right in 5. So the phone belongs on the belly.

**Warm hands.** The pulse at rest wanders by about 17% over 3 min, so a change counts only from +25% or −20%, seen in both colours, with the brightness steady. In 22 people sitting still the pulse size hardly followed finger skin temperature over 3 min, so the row speaks of blood flow, never of warmth in degrees. Two separate touches can't be compared (the camera sets its exposure again), so the pulse check before and after a session doesn't show it.

## Not done, and why

- **No heart in step with breath from the sonar.** A breath echo mistaken for a heartbeat would look like a perfect lock, and the sonar heartbeat has not been checked against a real one yet.
- **None of this has been on a real phone yet.** The virtual phone has real people's rhythms but made-up camera noise and tilt.

## Run it

```
node virtual_phone.js <folder with the Fantasia files> 0 > part0.jsonl     # parts 0–3
cat part*.jsonl | node sum_virtual.js
```

## Data (PhysioNet, not copied here)

- Fantasia Database 1.0.0: Iyengar and others 1996; ODC-By
- Autonomic Aging 1.0.0: Schumann and Bär 2021; ODbL. The age curve in `heart_breath.js` was fitted on it.
- MIT-BIH Polysomnographic Database 1.0.0: Ichimaru and Moody 1999
- Pulse Transit Time PPG Dataset 1.1.0: Mehrgardt and others 2022
- BIDMC PPG and Respiration Dataset 1.0.0: Pimentel and others 2016
- PhysioNet itself: Goldberger and others 2000
