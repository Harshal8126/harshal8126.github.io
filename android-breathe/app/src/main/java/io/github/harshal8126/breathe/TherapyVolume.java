package io.github.harshal8126.breathe;

import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;

import java.util.Locale;

/**
 * Sonar beeps at full volume, therapy sound and spoken prompts at the person's own level (down to silent).
 *
 * The beeps (SonarAudio) and the page's sound both play on the media stream. When both go to the phone speaker
 * (no earphones), the app holds the media volume at full for the beeps while a session runs, and the page plays the
 * therapy sound and voice scaled down in software to exactly the loudness the person's own volume step would give.
 * The phone's volume buttons then move that step (0 = silent) instead of the media volume.
 * With earphones the two are apart already: the therapy plays at the earphones' own volume, the beeps at the speaker's.
 * When the session ends (or the person leaves the app) the media volume goes back to their step.
 */
final class TherapyVolume {
    interface Out { void send(String json); }

    private static final int MUSIC = AudioManager.STREAM_MUSIC;
    private final AudioManager am;
    private final SharedPreferences sp;
    private final Handler ui;
    private final Out out;

    private boolean session = false, front = true, held = false;
    private int user = -1;      // the person's level, in media volume steps (0 = silent)
    private int hold = -1;      // the step the speaker is held at for the beeps (full, or one or two lower if the mic overloads)
    private int drops = 0;      // mic overloads this session
    private final Runnable poll = this::poll;

    TherapyVolume(AudioManager am, SharedPreferences sp, Handler ui, Out out) {
        this.am = am; this.sp = sp; this.ui = ui; this.out = out;
        user = sp.getInt("user", -1);
    }

    boolean held() { return held; }

    int max() { return am.getStreamMaxVolume(MUSIC); }

    /** Earphones, a headset or a Bluetooth/USB output connected: the page's sound goes there, not to the speaker. */
    boolean earphones() {
        if (Build.VERSION.SDK_INT >= 33) {   // where media actually goes now
            try {
                java.util.List<AudioDeviceInfo> r = am.getAudioDevicesForAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build());
                if (!r.isEmpty()) { for (AudioDeviceInfo d : r) if (d.getType() != AudioDeviceInfo.TYPE_BUILTIN_SPEAKER && d.getType() != AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) return true; return false; }
            } catch (Exception ignored) { }
        }
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            switch (d.getType()) {
                case AudioDeviceInfo.TYPE_WIRED_HEADSET: case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
                case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP: case AudioDeviceInfo.TYPE_USB_HEADSET: case AudioDeviceInfo.TYPE_USB_DEVICE:
                case AudioDeviceInfo.TYPE_HEARING_AID: case 26: case 27: case 30:   // Bluetooth LE headset / speaker / broadcast
                    return true;
                default:
            }
        }
        return false;
    }

    void sessionStart() { session = true; drops = 0; devOk = null; update(); }
    void sessionStop() { session = false; update(); }
    void setFront(boolean f) { front = f; update(); }

    /** Recomputes everything: call on any change (session, earphones, leaving or coming back to the app). */
    void update() {
        boolean spk = !earphones();
        boolean want = session && front && spk && !am.isVolumeFixed();
        int max = max();
        if (want && !held) {
            int cur = am.getStreamVolume(MUSIC);
            if (!sp.getBoolean("owed", false) || user < 0) user = cur;   // owed: the speaker is still at our full level from before – keep the person's saved step
            hold = Math.max(1, max - drops);
            held = true;
            sp.edit().putBoolean("owed", true).putInt("user", user).apply();
            send();                                                       // the page turns its sound down first…
            ui.postDelayed(() -> { if (held) { set(hold); ui.removeCallbacks(poll); ui.postDelayed(poll, 600); } }, 350);   // …then the speaker goes to full
        } else if (!want && held) {
            held = false; ui.removeCallbacks(poll);
            if (spk) { restore(); ui.postDelayed(this::send, 350); }      // speaker back to the person's step first, then the page back to full scale
            else send();                                                  // earphones came in: the page plays at the earphones' own volume
        } else if (!want && spk && sp.getBoolean("owed", false)) {
            restore();                                                    // earphones left after a session (or the app was closed mid-session): undo the full speaker
        } else if (held) send();
    }

    private void restore() {
        if (user >= 0) set(Math.min(user, max()));
        sp.edit().putBoolean("owed", false).apply();
    }

    private void set(int idx) { try { am.setStreamVolume(MUSIC, idx, 0); } catch (Exception ignored) { } }

    /** The volume buttons while a session holds the speaker: they move the person's step, not the beeps. */
    boolean key(boolean up) {
        if (!held) return false;
        user = Math.max(0, Math.min(max(), user + (up ? 1 : -1)));
        sp.edit().putInt("user", user).apply();
        send();
        return true;
    }

    /** Volume changed outside the app (buttons with the screen off, the volume panel): take the change as the person's, hold the beeps at full again. */
    private void poll() {
        if (!held) return;
        int cur = am.getStreamVolume(MUSIC);
        if (cur != hold) {
            user = Math.max(0, Math.min(max(), user + cur - hold));
            sp.edit().putInt("user", user).apply();
            set(hold); send();
        }
        ui.postDelayed(poll, 500);
    }

    /** The microphone is clipping on the beeps: one step down for them (at most three), the therapy level unchanged. */
    void micOverload() {
        if (!held || drops >= 3 || hold <= 1) return;
        drops++; hold = Math.max(1, max() - drops);
        set(hold); send();
    }

    /** Linear gain for the page and the voice: the loudness of the person's step, relative to the step the speaker is at. */
    double gain() {
        if (!held) return 1;
        if (user <= 0) return 0;
        if (user >= hold) return 1;
        return Math.pow(10, (db(user) - db(hold)) / 20.0);
    }

    /** The phone's own dB for a step on the speaker, or NaN. */
    private double devDb(int idx) {
        if (Build.VERSION.SDK_INT < 28) return Double.NaN;
        try {
            float v = am.getStreamVolumeDb(MUSIC, idx, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER);
            if (!Float.isNaN(v) && !Float.isInfinite(v)) return v;
        } catch (Exception ignored) { }
        return Double.NaN;
    }

    private Boolean devOk = null;
    /** Some phones report a flat curve (0 dB at every step, volume done in the hardware): step 1 would then play at full.
     *  Use the phone's curve only when it rises step by step and spans at least 25 dB from step 1 to full. */
    private boolean devCurveOk() {
        if (devOk != null) return devOk;
        int m = max(); boolean ok = m >= 2; double prev = -1e9;
        for (int i = 1; ok && i <= m; i++) { double v = devDb(i); if (Double.isNaN(v) || v > 6 || v < prev - 0.01) ok = false; prev = v; }
        if (ok) ok = devDb(m) - devDb(1) >= 25;
        devOk = ok;
        return ok;
    }

    private double db(int idx) {
        if (devCurveOk()) { double v = devDb(idx); if (!Double.isNaN(v)) return v; }
        // Android's default media curve: 1% −58 dB, 20% −40, 60% −17, 100% 0
        double p = 100.0 * idx / Math.max(1, max());
        double[][] c = {{1, -58}, {20, -40}, {60, -17}, {100, 0}};
        if (p <= c[0][0]) return c[0][1];
        for (int i = 1; i < c.length; i++) if (p <= c[i][0]) return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * (p - c[i - 1][0]) / (c[i][0] - c[i - 1][0]);
        return 0;
    }

    String json() {
        return String.format(Locale.US, "{\"g\":%.6f,\"held\":%b,\"level\":%d,\"max\":%d,\"beepStep\":%d,\"earphones\":%b,\"curve\":\"%s\"}",
                gain(), held, Math.max(0, user), max(), held ? hold : -1, earphones(), devCurveOk() ? "phone" : "default");
    }

    private void send() { out.send(json()); }
}
