# Safe-sounding opening, and cues that wait for the right moment of the breath (22 Dec 2026)

`safe-phase.js` next to `breathe.html`. Sound only: asks nothing, shows nothing, reads nothing differently.

- **First 45 s:** no birds or flute phrases, softer beat; the sound may only creep up in loudness and brightness while the phase is "opening", and its place left-right hardly moves. All of it is let go over 8 s, so the end of the opening is not itself a jump.
- **After that:** a bird or flute phrase that would start in the first third of an in-breath waits for the end of that third, at most 1.2 s.
- Off in the calibration, rhythm test and breath monitor. The heartbeat half is built but has no live beats to work with during a session.

`node test.js`: 51 checks. `node opening.js`: the real coach and sound conductor for 3, 5, 8 and 12 min sessions, what the opening does second by second.

Fixed while wiring it in: the page asks for `window.SafePhase`, which a top-level `const` does not create, so it would never have run; and in 3 and 5 min sessions the loudness cap ran on after the opening (the breath swell stayed at its quietest until 45 s) and the sound then jumped sideways at 45 s (0.4-0.5 of the stereo width in a tenth of a second, now 0.1 as before).

Not tried on a phone.
