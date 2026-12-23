# Ease a sore place (23 Dec 2026)

`ease.html` + `ease_core.js`. Harshal asked for Breathe to help with pain in any body part, by sound or vibration. Comfort, not treatment. **Not tried on a phone or on a person in pain yet.**

## What it does
Tap where it hurts (15 places, or "All over"), put the phone there or where it says, press Start.
- 40 s to settle, nothing guides. If the phone rests on the belly its tilt gives the person's own pace; else their usual calm from Breathe (`breathe.calm`), else 13 a minute.
- The guide starts at that pace and eases to 72% of it, never below 6 a minute. The breath-out is the longer part (57% growing to 63%).
- In-breath: soft air. Breath-out: one tone that falls at a constant speed, passes the sore place and leaves the body. Rest: nothing new starts.
- Buzz: a swell on each breath-out, or steady. Never on the head, neck, chest or back: there the phone goes on the belly, hand or top of the shoulder. "Too sore to touch" moves it to the same place on the other side.
- Last minute quiet. Optional 0-10 before and after, kept on the phone (`ease.v1`), averaged by sound / buzz / both. CSV to save.

## Why it is built like this
| Choice | Reason | Strength |
|---|---|---|
| Buzz at all | 100 Hz on the forearm: heat pain 3.4 to 1.8 of 10 in 28 healthy people, also in 29 with fibromyalgia (PMC3136545). 80 Hz: 10% less, in 16 of 18 people (Hollins 2014). 135 people with acute and 596 with long-lasting pain: about 70% had less pain while it ran, best at 50-150 Hz, 25-45 min (Lundeberg 1984) | Good for "while it runs". No blinding in most |
| Other side when too sore | Buzz on the opposite arm still cut pain by about a third (same study); near and far worked alike (Hollins) | Fair |
| Sore muscles after exercise | 16 trials, 431 people: less pain at 24-72 h (PMC9592333), mostly whole-body plates at 30-50 Hz | Low, says the review |
| A phone is strong enough to feel | That study used 0.23 m/s². Phone motors run at 150-235 Hz and Android asks for at least 0.1 g (1 m/s²). The movement is a few thousandths of a millimetre at most, far less than a massage gun's millimetres | Worked out, not measured |
| Longer breath-out | 48 people: slow breath with a long breath-out eased heat pain more than paced breath or the reverse (PubMed 31978501) | Fair |
| Pass through, don't stop | Ajahn Lee / Thanissaro; dwelling on pain goes with more of it (breath-mind/focus-breath-pain.md) | Text, and a link in 90 patients |
| In strengthens, out carries away | Rig Veda 10.137.2 (two winds), 10.137.7 (hands and voice); head to toe 10.163 | Text. It does not say that the winds are the breath; that is our reading |
| No low "felt" sound | A phone speaker gives almost nothing below 200 Hz, so sound can't shake the body | Known limit |

Safety line on the page: Therabody's list of who should not use vibration, FDA (implants: 15 cm), Harvard Health (pains that need care).

## Tests
- `node tools/ease/test.js` (7 s): every place, pace, length, buzz pattern and the sound itself, rendered and measured: no clicks, silence in the rest, the tone at the right pitch at the sore place, no slowing, buzz only on the breath-out and within what Chrome accepts (99 entries). Own pace: made-up belly tilt right in 123 of 150 and never wrong, the rest left unread; a phone on a table 0 of 400, a wandering hand 3 of 400 read by mistake.
- `NODE_PATH=<jsdom>/node_modules node tools/ease/page_test.js` (20 s): the page with a made-up clock, whole sessions for each place.

## Open
How strong each phone's buzz feels through clothes; whether it can be heard over the sound; heat after 20 min of steady buzz; whether tilt reads real breath on a real belly; whether it eases anything. The buzz stops when the screen goes dark. iPhones can't buzz from a web page. Sonar and buzz together were not tried: in this mode the sonar is off.
