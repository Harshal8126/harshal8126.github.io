# Mind (test): two dials in place of one calm score

23 Dec 2026, Harshal: "We can implement top 3" (Calm score fix: stop calling tired, sighing or unusually fast breath calm). Code: `Coach.mindDials`, `Coach.mindWord`, `Coach.bigSighs` and `_mind()` in the coach block of `breathe.html`; `usualOf` / `ownUsual` on the page.

**Why.** After hard mental work breath gets uneven and sighing (two groups, 183 people), and slower in only 59% of them. The old score (slower, longer breath out, longer rest, steadier = calmer) went **up** then.

**Now**
- **Quick** (`st.mind.stirred`): how much faster than your usual. Slower than usual earns nothing.
- **Strained** (`st.mind.strained`): less even than your usual (spread of breath lengths, breath surprise, evenness over 2 min) and more big sighs.
- `st.mind.calm` 0–1, 0.5 = like your usual. Words: Settled, Neutral, Stirred (quick), Strained (uneven, sighing), Shaken (both).
- **Big sighs** are read from the plain distance curve (2.5 × the middle of the ten breaths before and after). The breath list keeps almost none of them (1 in 25), because the movement mask takes them out. The quick rule behind the bloom sound is unchanged.
- **Your usual** comes from earlier sessions on the phone (`breathe.calm`, new fields `ucv us ulf usg`) after 3 sessions; until then the session's own start.
- **Hold** (`st.mind.holdAt`, log `hold`): breath 3 a minute or more over your usual (only once it is known), or uneven and sighing. For 30 s nothing is called settled, absorbed, comfortable, arrived or earned silence, and the release test can't say "settled". It says nothing about why (it can't know).

**For other code:** `st.mind.{word, calm, stirred, strained, quick, sg, holdAt}`; `Coach.Coach.mindDials(now, own)`; `Coach.Coach.bigSighs(curve, pol)`; page functions `ownUsual()`, `usualOf(coach)`.

**Results (23 Dec)**, real belts played through the real coach at the size and jitter of a phone reading:
- 129 people before and after hard mental work: time read Settled went 29% → 36% with the old score, 35% → 28% with the new one, and 22% → 16% once each person's usual is known (p about .02 or less for the new one; Strained 7% → 15%).
- 53 people meditating or thinking: the old score told them apart in neither direction; the new one reads Settled a little more in meditation (23% against 18%, p .04, one test of several).
- Big sighs: 87% of those it counts are at least twice a normal breath on the belt; it finds about six in ten.
- 15 saved sessions, 1,835 s read: Settled 34% → 23%, and 11% once the usual is learned in date order. Breaths, phases and every other log column are unchanged.
- The scale was set before these runs and not tuned on them.
- Not tried on a phone.

**Tests:** `node tools/mind-dials/test.js`; `NODE_PATH=… node tools/mind-dials/page_test.js session.csv …` (whole page in jsdom, sessions in date order).
