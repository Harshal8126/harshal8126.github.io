package io.github.harshal8126.silent;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * The logic of Silent calm – the same as silent_core.js on the web page (keep the two in step).
 *   Restless: each second of the phone's motion is still, a fidget (a small move) or big (walking, the phone carried). Each minute counts
 *             its fidget seconds. When the last 2 minutes are both well above your own usual (median of up to 30 earlier minutes), calm
 *             starts by itself (Yoga Sutra 1.31: restless limbs and uneven breath go with a scattered mind).
 *   plan(hr): ~4.7 min, no sound. 1) a lub-dub buzz at 80% of the resting pulse (40–65 a minute) for 3 min while the glow follows a breath
 *             pace slowing from 10 to 6 a minute (doppel trial, Azevedo et al. 2017); 2) 9 breaths: 4 s glow up, a buzz fading through the
 *             breath-out (4 → 6 s), 1.5 s still (Yoga Sutra 1.34); 3) the glow fades.
 */
final class Core {
    static final double ROT_MOVE = 2.5, ACC_MOVE = 0.25, ACC_BIG = 1.2, ROT_BIG = 60, RATIO = 1.8;
    static final int BIG_MIN = 20, HIST = 30, NEED_HIST = 8, FLOOR = 15, COOL_MIN = 20, MIN_SEC = 45;
    static final int NONE = 0, STILL = 1, FIDGET = 2, BIG = 3;

    static int kind(boolean avail, double rotMean, double accMean, double rotMax, double accMax) {
        if (!avail) return NONE;
        if (accMean > ACC_BIG || rotMean > ROT_BIG) return BIG;
        if (rotMax > ROT_MOVE || accMax > ACC_MOVE) return FIDGET;
        return STILL;
    }

    static double median(List<Integer> a) {
        if (a.isEmpty()) return Double.NaN; int[] b = new int[a.size()]; for (int i = 0; i < b.length; i++) b[i] = a.get(i); Arrays.sort(b);
        int n = b.length; return n % 2 == 1 ? b[(n - 1) / 2] : 0.5 * (b[n / 2 - 1] + b[n / 2]);
    }

    static final class Minute {
        final long m; final int fid, big, n; final boolean use;
        Minute(long m, int fid, int big, int n, boolean use) { this.m = m; this.fid = fid; this.big = big; this.n = n; this.use = use; }
    }

    static final class Check {
        boolean go; String why = ""; double base = -1, need = -1; int a = -1, b = -1;
    }

    static final class Restless {
        final ArrayList<Minute> mins = new ArrayList<>();
        double lastCalm = -1e18;
        private long curM = Long.MIN_VALUE; private int cFid, cBig, cN;
        private final ArrayDeque<double[]> sec = new ArrayDeque<>();   // [t, kind] over the last minute

        /** tS: seconds (wall clock); returns the minute it closed, or null */
        Minute push(double tS, int k) {
            long m = (long) Math.floor(tS / 60); Minute closed = null;
            if (curM != Long.MIN_VALUE && curM != m) closed = close();
            if (curM == Long.MIN_VALUE) { curM = m; cFid = cBig = cN = 0; }
            if (k != NONE) { cN++; if (k == FIDGET) cFid++; else if (k == BIG) cBig++; }
            sec.addLast(new double[]{tS, k}); while (!sec.isEmpty() && sec.peekFirst()[0] < tS - 60) sec.pollFirst();
            return closed;
        }

        Minute close() {
            if (curM == Long.MIN_VALUE) return null;
            Minute r = new Minute(curM, cFid, cBig, cN, cN >= MIN_SEC && cBig < BIG_MIN);
            mins.add(r); while (mins.size() > 600) mins.remove(0); curM = Long.MIN_VALUE; return r;
        }

        int level() { int n = 0; for (double[] q : sec) if (q[1] == FIDGET) n++; return n; }

        double usual(long beforeM) {
            ArrayList<Integer> u = new ArrayList<>();
            for (Minute q : mins) if (q.use && q.m < beforeM) u.add(q.fid);
            if (u.size() > HIST) u = new ArrayList<>(u.subList(u.size() - HIST, u.size()));
            return u.size() >= NEED_HIST ? median(u) : -1;
        }

        int learned() { int n = 0; for (Minute q : mins) if (q.use) n++; return n; }

        Check check(double nowS) {
            Check c = new Check(); int n = mins.size();
            if (n < 2) { c.why = "learning"; return c; }
            Minute a = mins.get(n - 2), b = mins.get(n - 1);
            if (b.m != a.m + 1 || !a.use || !b.use) { c.why = "moving or no data"; return c; }
            double base = usual(a.m); if (base < 0) { c.why = "learning your usual"; return c; }
            c.base = base; c.need = Math.max(FLOOR, RATIO * base); c.a = a.fid; c.b = b.fid;
            if (nowS - lastCalm < COOL_MIN * 60) { c.why = "resting after a calm"; return c; }
            c.go = a.fid >= c.need && b.fid >= c.need; c.why = c.go ? "restless" : "steady"; return c;
        }
    }

    // ---------- the calm ----------
    static final double HEART_S = 180, IN_S = 4, HOLD_S = 1.5, OUT0 = 4, OUT1 = 6, FADE_S = 10, R0 = 10, R1 = 6;
    static final int EXH_BREATHS = 9;

    static int beatRate(double hr) { if (!(hr > 0)) hr = 70; return (int) Math.max(40, Math.min(65, Math.round(0.8 * hr))); }

    static final class Plan {
        int rate; double[] beats; double[][] breaths;   // breaths: {t, in, out, hold}
        double exhaleEnd, len;
    }

    static Plan plan(double hr) {
        Plan p = new Plan(); p.rate = beatRate(hr);
        ArrayList<Double> b = new ArrayList<>(); for (double t = 1; t < HEART_S; t += 60.0 / p.rate) b.add(t);
        p.beats = new double[b.size()]; for (int i = 0; i < p.beats.length; i++) p.beats[i] = b.get(i);
        p.breaths = new double[EXH_BREATHS][]; double t = HEART_S;
        for (int k = 0; k < EXH_BREATHS; k++) { double out = Math.min(OUT1, OUT0 + 0.5 * (k / 2)); p.breaths[k] = new double[]{t, IN_S, out, HOLD_S}; t += IN_S + out + HOLD_S; }
        p.exhaleEnd = t; p.len = t + FADE_S; return p;
    }

    /** the glow 0–1 at t seconds from the start */
    static double glow(Plan p, double t) {
        if (t < 0 || t >= p.len) return 0;
        if (t < HEART_S) {
            double ph = (R0 * t + (R1 - R0) * t * t / (2 * HEART_S)) / 60, g = 0.5 - 0.5 * Math.cos(2 * Math.PI * ph);
            return 0.15 + 0.85 * g * Math.min(1, t / 8);
        }
        if (t < p.exhaleEnd) {
            for (double[] q : p.breaths) {
                double u = t - q[0]; if (u < 0 || u >= q[1] + q[2] + q[3]) continue;
                if (u < q[1]) return 0.15 + 0.85 * (0.5 - 0.5 * Math.cos(Math.PI * u / q[1]));
                if (u < q[1] + q[2]) return 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(Math.PI * (u - q[1]) / q[2]));
                return 0.15;
            }
            return 0.15;
        }
        return 0.15 * (1 - (t - p.exhaleEnd) / FADE_S);
    }

    static String phase(Plan p, double t) { return t < HEART_S ? "heartbeat" : t < p.exhaleEnd ? "breath-out" : t < p.len ? "fade" : "done"; }
}
