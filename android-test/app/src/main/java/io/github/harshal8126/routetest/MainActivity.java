package io.github.harshal8126.routetest;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.media.AudioAttributes;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * Sonar route test.
 * Question: can the inaudible sonar beeps play on the PHONE SPEAKER while music plays on the
 * user's chosen output (earphones / Bluetooth), with the phone mic still hearing the beeps?
 *
 * Music: default media route (goes to earphones when connected).
 * Beeps: 17–20 kHz chirps every 0.32 s, tried with several routing methods.
 * Mic: built-in mic; a matched filter measures how loudly it hears the beeps (dB above noise).
 * If a method keeps the beeps on the speaker, the mic hears them loudly (typically 30–60 dB);
 * if they went to the earphones, it barely hears them.
 */
public class MainActivity extends Activity {
    static final int FS = 48000, PERIOD = 15360, CH = 480;   // 0.32 s between beeps, 10 ms chirp

    static final class Method {
        final String name; final int usage; final boolean preferSpeaker;
        Method(String name, int usage, boolean preferSpeaker) { this.name = name; this.usage = usage; this.preferSpeaker = preferSpeaker; }
    }
    static final Method[] METHODS = {
            new Method("media, no preference (baseline)", AudioAttributes.USAGE_MEDIA, false),
            new Method("media + prefer phone speaker", AudioAttributes.USAGE_MEDIA, true),
            new Method("alarm", AudioAttributes.USAGE_ALARM, false),
            new Method("alarm + prefer phone speaker", AudioAttributes.USAGE_ALARM, true),
            new Method("sonification + prefer phone speaker", AudioAttributes.USAGE_ASSISTANCE_SONIFICATION, true),
    };

    AudioManager am;
    final Handler ui = new Handler(Looper.getMainLooper());
    TextView devicesView, statusView, reportView;
    CheckBox audibleBox;
    Button testBtn, playBtn, stopBtn, copyBtn;

    volatile boolean running = false, beepOn = false;
    volatile AudioTrack music, beep;
    volatile AudioRecord rec;
    Thread musicThread, beepThread, recThread, workThread;
    volatile Method current = null;
    volatile String recSourceName = "";

    final float[] refC = new float[CH], refS = new float[CH];
    final short[] ring = new short[FS];
    int ringPos = 0;
    final Object ringLock = new Object();
    String lastReport = "";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        makeChirpReference();

        int pad = dp(14);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("Sonar route test");
        title.setTextSize(22);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        col.addView(title);

        TextView how = new TextView(this);
        how.setText("1. Connect your earphones (wired or Bluetooth) and put them on.\n"
                + "2. Turn media volume up. Put the phone on a table.\n"
                + "3. Tap 'Run test' (about 40 s). Music should stay in your earphones.\n"
                + "Tick the box to make the beeps audible, so you can hear where they come from.\n"
                + "4. Tap 'Copy report' and send it.");
        how.setPadding(0, dp(6), 0, dp(6));
        col.addView(how);

        audibleBox = new CheckBox(this);
        audibleBox.setText("Make beeps audible (adds a soft click to each beep)");
        col.addView(audibleBox);

        testBtn = button("Run test (≈40 s)", v -> runTest());
        playBtn = button("Play: beeps on speaker + music (keep running)", v -> playContinuous());
        stopBtn = button("Stop", v -> stopAll("Stopped."));
        copyBtn = button("Copy report", v -> copyReport());
        col.addView(testBtn); col.addView(playBtn); col.addView(stopBtn); col.addView(copyBtn);

        statusView = mono(15);
        statusView.setPadding(0, dp(10), 0, dp(6));
        col.addView(statusView);
        devicesView = mono(12);
        col.addView(devicesView);
        reportView = mono(12);
        reportView.setTextIsSelectable(true);
        reportView.setPadding(0, dp(10), 0, 0);
        col.addView(reportView);

        ScrollView sv = new ScrollView(this);
        sv.addView(col);
        setContentView(sv);

        am.registerAudioDeviceCallback(new AudioDeviceCallback() {
            @Override public void onAudioDevicesAdded(AudioDeviceInfo[] d) { showDevices(); }
            @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] d) { showDevices(); }
        }, ui);
        showDevices();
        status("Ready. App version " + versionName() + ".");
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
    }

    @Override
    protected void onDestroy() { stopAll(null); super.onDestroy(); }

    // ---------------------------------------------------------------- UI helpers
    int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    Button button(String text, android.view.View.OnClickListener l) { Button b = new Button(this); b.setText(text); b.setAllCaps(false); b.setOnClickListener(l); return b; }
    TextView mono(int size) { TextView t = new TextView(this); t.setTypeface(Typeface.MONOSPACE); t.setTextSize(size); return t; }
    void status(String s) { ui.post(() -> statusView.setText(s)); }
    String versionName() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; } }

    static String typeName(AudioDeviceInfo d) {
        if (d == null) return "(none yet)";
        switch (d.getType()) {
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER: return "PHONE SPEAKER";
            case AudioDeviceInfo.TYPE_BUILTIN_EARPIECE: return "phone earpiece";
            case AudioDeviceInfo.TYPE_BUILTIN_MIC: return "phone mic";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET: return "wired headset";
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES: return "wired headphones";
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP: return "Bluetooth (music)";
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO: return "Bluetooth (call mode)";
            case AudioDeviceInfo.TYPE_USB_HEADSET: return "USB headset";
            case AudioDeviceInfo.TYPE_USB_DEVICE: return "USB audio";
            case AudioDeviceInfo.TYPE_BLE_HEADSET: return "Bluetooth LE headset";
            case AudioDeviceInfo.TYPE_BLE_SPEAKER: return "Bluetooth LE speaker";
            case AudioDeviceInfo.TYPE_TELEPHONY: return "telephony";
            default: return "type " + d.getType();
        }
    }
    static boolean isEarphone(AudioDeviceInfo d) {
        if (d == null) return false;
        int t = d.getType();
        return t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
                || t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || t == AudioDeviceInfo.TYPE_USB_HEADSET || t == AudioDeviceInfo.TYPE_BLE_HEADSET;
    }
    AudioDeviceInfo find(int flag, int type) { for (AudioDeviceInfo d : am.getDevices(flag)) if (d.getType() == type) return d; return null; }
    boolean earphonesConnected() { for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) if (isEarphone(d) && d.getType() != AudioDeviceInfo.TYPE_BLUETOOTH_SCO) return true; return false; }

    String devicesText() {
        StringBuilder s = new StringBuilder("Outputs: ");
        List<String> seen = new ArrayList<>();
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) { String n = typeName(d); if (!seen.contains(n)) seen.add(n); }
        s.append(String.join(", ", seen));
        s.append(earphonesConnected() ? "\nEarphones: connected" : "\nEarphones: NOT connected – connect them for the real test");
        return s.toString();
    }
    void showDevices() { ui.post(() -> devicesView.setText(devicesText())); }

    // ---------------------------------------------------------------- sounds
    void makeChirpReference() {
        double k = (20000.0 - 17000.0) / (CH / (double) FS);
        for (int n = 0; n < CH; n++) {
            double t = n / (double) FS, w = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (CH - 1));
            double ph = 2 * Math.PI * (17000.0 * t + 0.5 * k * t * t);
            refC[n] = (float) (w * Math.cos(ph)); refS[n] = (float) (w * Math.sin(ph));
        }
    }
    short[] beepPeriod(boolean audible) {
        short[] p = new short[PERIOD];
        for (int n = 0; n < CH; n++) p[n] = (short) Math.round(0.7 * 32767 * refC[n]);
        if (audible) {   // soft 1.2 kHz click 15 ms after the chirp (outside the sonar band, so the measurement is unaffected)
            int a = 720, len = 1440;
            for (int n = 0; n < len; n++) { double w = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (len - 1)); p[a + n] = (short) Math.round(0.3 * 32767 * w * Math.sin(2 * Math.PI * 1200.0 * n / FS)); }
        }
        return p;
    }
    AudioTrack makeTrack(int usage, int content, int bufBytes) {
        AudioAttributes aa = new AudioAttributes.Builder().setUsage(usage).setContentType(content).build();
        AudioFormat af = new AudioFormat.Builder().setSampleRate(FS).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build();
        int min = AudioTrack.getMinBufferSize(FS, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        return new AudioTrack.Builder().setAudioAttributes(aa).setAudioFormat(af).setBufferSizeInBytes(Math.max(min, bufBytes)).setTransferMode(AudioTrack.MODE_STREAM).build();
    }

    void startMusic() {
        music = makeTrack(AudioAttributes.USAGE_MEDIA, AudioAttributes.CONTENT_TYPE_MUSIC, 8192);
        music.play();
        musicThread = new Thread(() -> {
            short[] buf = new short[2048]; double p1 = 0, p2 = 0, p3 = 0, lfo = 0; final double[] f = {220.0, 277.18, 329.63};
            while (running) {
                for (int i = 0; i < buf.length; i++) {
                    lfo += 2 * Math.PI * 0.15 / FS; double sw = 0.55 + 0.45 * Math.sin(lfo);
                    p1 += 2 * Math.PI * f[0] / FS; p2 += 2 * Math.PI * f[1] / FS; p3 += 2 * Math.PI * f[2] / FS;
                    buf[i] = (short) Math.round(32767 * 0.12 * sw * (Math.sin(p1) + 0.7 * Math.sin(p2) + 0.5 * Math.sin(p3)));
                }
                AudioTrack m = music; if (m == null) break; m.write(buf, 0, buf.length);
            }
        }, "music");
        musicThread.start();
    }

    void startBeep(Method m) {
        stopBeep();
        current = m;
        AudioTrack t = makeTrack(m.usage, AudioAttributes.CONTENT_TYPE_SONIFICATION, PERIOD * 2);
        if (m.preferSpeaker) { AudioDeviceInfo spk = find(AudioManager.GET_DEVICES_OUTPUTS, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER); if (spk != null) t.setPreferredDevice(spk); }
        beep = t;
        t.play();
        beepOn = true;
        final short[] period = beepPeriod(audibleBox.isChecked());
        beepThread = new Thread(() -> { while (running && beepOn) { AudioTrack b = beep; if (b == null) break; b.write(period, 0, PERIOD); } }, "beep");
        beepThread.start();
    }
    void stopBeep() {
        beepOn = false;
        AudioTrack t = beep; beep = null;
        if (t != null) { try { t.pause(); t.flush(); t.stop(); } catch (Exception ignored) { } t.release(); }
        if (beepThread != null) { try { beepThread.join(500); } catch (InterruptedException ignored) { } beepThread = null; }
    }

    boolean startRecording() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
            status("Allow the microphone, then tap again.");
            return false;
        }
        int src = MediaRecorder.AudioSource.VOICE_RECOGNITION; recSourceName = "voice recognition";
        if ("true".equals(am.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED))) { src = MediaRecorder.AudioSource.UNPROCESSED; recSourceName = "unprocessed"; }
        int min = AudioRecord.getMinBufferSize(FS, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        try { rec = new AudioRecord(src, FS, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, FS)); }
        catch (SecurityException e) { status("Microphone not allowed."); return false; }
        if (rec.getState() != AudioRecord.STATE_INITIALIZED) { status("Could not open the microphone."); rec.release(); rec = null; return false; }
        AudioDeviceInfo mic = find(AudioManager.GET_DEVICES_INPUTS, AudioDeviceInfo.TYPE_BUILTIN_MIC);
        if (mic != null) rec.setPreferredDevice(mic);   // keep recording on the phone mic, not a Bluetooth headset mic (call mode)
        rec.startRecording();
        recThread = new Thread(() -> {
            short[] buf = new short[2048];
            while (running) {
                AudioRecord r = rec; if (r == null) break;
                int n = r.read(buf, 0, buf.length);
                if (n > 0) synchronized (ringLock) { for (int i = 0; i < n; i++) { ring[ringPos] = buf[i]; ringPos = (ringPos + 1) % FS; } }
            }
        }, "rec");
        recThread.start();
        return true;
    }

    // ---------------------------------------------------------------- measurement: how loudly the mic hears the beeps
    static final class Meas { double snrDb, micDbfs; }
    Meas measure() {
        short[] x = new short[FS];
        synchronized (ringLock) { for (int i = 0; i < FS; i++) x[i] = ring[(ringPos + i) % FS]; }
        double ss = 0; for (short v : x) ss += (double) v * v;
        Meas m = new Meas();
        m.micDbfs = 10 * Math.log10(ss / FS / (32768.0 * 32768.0) + 1e-12);
        int N = FS - CH; float[] env = new float[N / 4 + 1]; double peak = 0; int j = 0;
        for (int n = 0; n < N; n++) {
            double re = 0, im = 0;
            for (int k = 0; k < CH; k++) { double v = x[n + k]; re += v * refC[k]; im += v * refS[k]; }
            double e = re * re + im * im; if (e > peak) peak = e;
            if ((n & 3) == 0 && j < env.length) env[j++] = (float) e;
        }
        float[] s = Arrays.copyOf(env, j); Arrays.sort(s);
        double med = s.length > 0 ? s[s.length / 2] : 0;
        m.snrDb = 10 * Math.log10((peak + 1e-9) / (med + 1e-9));
        return m;
    }

    // ---------------------------------------------------------------- the test
    void runTest() {
        if (running) stopAll(null);
        running = true;
        if (!startRecording()) { running = false; return; }
        startMusic();
        setButtons(false);
        workThread = new Thread(() -> {
            StringBuilder r = new StringBuilder();
            r.append("SONAR ROUTE TEST  app ").append(versionName()).append('\n');
            r.append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append(", Android ").append(Build.VERSION.RELEASE).append(" (API ").append(Build.VERSION.SDK_INT).append(")\n");
            r.append(devicesText()).append('\n');
            r.append("Mic source: ").append(recSourceName).append('\n');
            r.append(String.format(Locale.US, "Volumes: media %d/%d, alarm %d/%d\n",
                    am.getStreamVolume(AudioManager.STREAM_MUSIC), am.getStreamMaxVolume(AudioManager.STREAM_MUSIC),
                    am.getStreamVolume(AudioManager.STREAM_ALARM), am.getStreamMaxVolume(AudioManager.STREAM_ALARM)));
            r.append("\nmethod | beeps heard by mic | beeps went to | music went to | mic\n");
            double best = -1; Method bestM = null; boolean musicInEar = false;
            for (int i = 0; i < METHODS.length && running; i++) {
                Method m = METHODS[i];
                status("Testing " + (i + 1) + "/" + METHODS.length + ": " + m.name + " …");
                startBeep(m);
                sleep(2500);
                double[] v = new double[3]; double mic = 0;
                for (int q = 0; q < 3 && running; q++) { sleep(1000); Meas me = measure(); v[q] = me.snrDb; mic = me.micDbfs; status(String.format(Locale.US, "Testing %d/%d: %s\nbeeps heard: %.0f dB", i + 1, METHODS.length, m.name, me.snrDb)); }
                if (!running) break;
                Arrays.sort(v); double snr = v[1];
                AudioTrack b = beep, mu = music; AudioRecord rc = rec;
                AudioDeviceInfo bd = b != null ? b.getRoutedDevice() : null, md = mu != null ? mu.getRoutedDevice() : null, rd = rc != null ? rc.getRoutedDevice() : null;
                if (isEarphone(md)) musicInEar = true;
                r.append(String.format(Locale.US, "%s | %.0f dB | %s | %s | %s (level %.0f dBFS)\n", m.name, snr, typeName(bd), typeName(md), typeName(rd), mic));
                if (i > 0 && snr > best) { best = snr; bestM = m; }
                ui.post(() -> reportView.setText(r.toString()));
            }
            stopBeep();
            if (running) {
                r.append('\n');
                boolean ear = earphonesConnected();
                if (bestM != null && best >= 25 && ear && musicInEar)
                    r.append("RESULT: WORKS – with '").append(bestM.name).append("' the mic hears the beeps clearly while music plays in the earphones.\n");
                else if (bestM != null && best >= 25 && !ear)
                    r.append("RESULT: beeps heard clearly, but no earphones were connected – connect earphones and run again.\n");
                else if (bestM != null && best >= 25)
                    r.append("RESULT: beeps heard clearly, but the music did not go to the earphones – check the output.\n");
                else
                    r.append("RESULT: DOES NOT WORK on this phone – no method kept the beeps loud on the speaker (best ").append(String.format(Locale.US, "%.0f", best)).append(" dB).\n");
                r.append("Also tell me: did you hear the music only in the earphones? With 'audible' ticked, did the clicks come from the phone?\n");
                lastReport = r.toString();
                ui.post(() -> reportView.setText(lastReport));
                if (bestM != null) chosen = bestM;
            }
            stopAll(running ? "Test finished – tap 'Copy report'." : null);
        }, "test");
        workThread.start();
    }

    volatile Method chosen = null;
    void playContinuous() {
        if (running) stopAll(null);
        running = true;
        if (!startRecording()) { running = false; return; }
        startMusic();
        final Method m = chosen != null ? chosen : METHODS[1];
        startBeep(m);
        setButtons(false);
        workThread = new Thread(() -> {
            while (running) {
                sleep(1000); if (!running) break;
                Meas me = measure();
                AudioTrack b = beep, mu = music;
                status(String.format(Locale.US, "Playing – beeps: %s, music: %s\nmethod: %s\nbeeps heard by mic: %.0f dB · mic level %.0f dBFS",
                        typeName(b != null ? b.getRoutedDevice() : null), typeName(mu != null ? mu.getRoutedDevice() : null), m.name, me.snrDb, me.micDbfs));
            }
        }, "play");
        workThread.start();
    }

    void stopAll(String msg) {
        running = false;
        stopBeep();
        AudioTrack mu = music; music = null;
        if (mu != null) { try { mu.pause(); mu.flush(); mu.stop(); } catch (Exception ignored) { } mu.release(); }
        AudioRecord r = rec; rec = null;
        if (r != null) { try { r.stop(); } catch (Exception ignored) { } r.release(); }
        setButtons(true);
        if (msg != null) status(msg);
    }
    void setButtons(boolean idle) { ui.post(() -> { testBtn.setEnabled(idle); playBtn.setEnabled(idle); audibleBox.setEnabled(idle); }); }

    void copyReport() {
        String t = lastReport.isEmpty() ? reportView.getText().toString() : lastReport;
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        cm.setPrimaryClip(ClipData.newPlainText("Sonar route test", t));
        Toast.makeText(this, "Report copied", Toast.LENGTH_SHORT).show();
    }
    static void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) { } }
}
