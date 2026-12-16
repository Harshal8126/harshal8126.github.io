# Next breath model

Predicts the next breath (length, breath in and out times, depth in and out, and how far the resting point moves) from the last 3 breaths and the guide's pace, if any.

    node extract.js path/to/*.csv     # writes breaths.json, breaths read as Breath detail reads them
    python3 train.py 30               # leave one session out test, writes model.json

Every measure is taken against your usual (median of the last 8 breaths in the same still stretch), so the model only has to learn the change.
Use: the prediction is the baseline for sound tests. A sound's effect on a breath = actual minus predicted.

First run, 16 Dec 2026, 9 sessions, 729 breaths (427 guided): depth in 21% better than "same as usual", depth out 8%, timing about the same as usual, resting drift not predictable.
