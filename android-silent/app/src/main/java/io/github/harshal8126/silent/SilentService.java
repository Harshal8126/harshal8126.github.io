package io.github.harshal8126.silent;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import android.view.WindowManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Silent calm, running in the background while you work: reads the phone's motion each second (Core.Restless), and when you turn
 * restless plays the calm (Core.plan) as vibration, plus a glow over other apps if that is allowed. No sound, no questions.
 * The notification is only there because Android requires one for an app that keeps running; it asks nothing.
 */
public class SilentService extends Service implements SensorEventListener {
    static final String ACT_START = "start", ACT_STOP = "stop", ACT_TEST = "test";
    static final String PREFS = "silent", CHANNEL = "watch";
    static final int NOTE_ID = 1;
    static volatile SilentService live;

    final Handler main = new Handler(Looper.getMainLooper());
    HandlerThread sensTh; SensorManager sm; Vibrator vib; PowerManager.WakeLock wl; SharedPreferences prefs;
    final Core.Restless R = new Core.Restless(); Core.Check lastCheck = new Core.Check();
    JSONArray events = new JSONArray(); boolean watching = false; int lastKind = Core.NONE; double calmEndS = -1e18;

    // per-second motion (filled on the sensor thread)
    private double maxR, maxA, sumR, sumA; private int nR, nA; private long lastEv; private float[] grav; private boolean linear;

    // the calm now playing
    Core.Plan plan; long calmT0; double sent; JSONObject calmEv; GlowView glowV; double glowNow;

    static double nowS() { return System.currentTimeMillis() / 1000.0; }
    static String today() { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()); }
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, MODE_PRIVATE); }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate(); live = this; prefs = prefs(this);
        vib = Build.VERSION.SDK_INT >= 31 ? ((VibratorManager) getSystemService(VIBRATOR_MANAGER_SERVICE)).getDefaultVibrator() : (Vibrator) getSystemService(VIBRATOR_SERVICE);
        try { events = new JSONArray(prefs.getString("events", "[]")); } catch (Exception e) { events = new JSONArray(); }
        R.lastCalm = prefs.contains("lastCalmS") ? prefs.getLong("lastCalmS", 0) : -1e18;
        try { JSONArray a = new JSONArray(prefs.getString("mins", "[]")); long cut = (long) (nowS() / 60) - 720;
            for (int i = 0; i < a.length(); i++) { JSONArray q = a.getJSONArray(i); if (q.getLong(0) > cut) R.mins.add(new Core.Minute(q.getLong(0), q.getInt(1), q.getInt(2), q.getInt(3), q.getInt(4) == 1)); }
        } catch (Exception e) { }
    }

    @Override public int onStartCommand(Intent in, int flags, int id) {
        String a = in != null && in.getAction() != null ? in.getAction() : ACT_START;
        if (ACT_STOP.equals(a)) { finish(); return START_NOT_STICKY; }
        if (!watching) begin();
        if (ACT_TEST.equals(a) && plan == null) startCalm("test");
        return START_STICKY;
    }

    void begin() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Watching quietly", NotificationManager.IMPORTANCE_MIN));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_menu_compass)
            .setContentTitle("Silent calm is watching quietly").setContentText("A slow heartbeat buzz starts by itself when you turn restless.")
            .setContentIntent(open).setOngoing(true).build();
        boolean ok = false;
        if (Build.VERSION.SDK_INT >= 34) {
            try { startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH); ok = true; } catch (Exception e) { }
            if (!ok) try { startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); ok = true; } catch (Exception e) { }
        } else { try { startForeground(NOTE_ID, n); ok = true; } catch (Exception e) { } }
        if (!ok) { stopSelf(); return; }
        watching = true; prefs.edit().putBoolean("watching", true).apply();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "silent:watch"); wl.acquire();   // the motion sensors keep reading with the screen off
        sm = (SensorManager) getSystemService(SENSOR_SERVICE);
        sensTh = new HandlerThread("motion"); sensTh.start(); Handler sh = new Handler(sensTh.getLooper());
        Sensor lin = sm.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION), acc = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER), gyr = sm.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
        linear = lin != null;
        if (lin != null) sm.registerListener(this, lin, SensorManager.SENSOR_DELAY_GAME, sh); else if (acc != null) sm.registerListener(this, acc, SensorManager.SENSOR_DELAY_GAME, sh);
        if (gyr != null) sm.registerListener(this, gyr, SensorManager.SENSOR_DELAY_GAME, sh);
        takeSecond(); main.postDelayed(tick, 1000);
    }

    void finish() {
        endCalm(false); main.removeCallbacks(tick);
        if (sm != null) sm.unregisterListener(this);
        if (sensTh != null) sensTh.quitSafely();
        Core.Minute m = R.close(); if (m != null) saveMins();
        if (wl != null && wl.isHeld()) wl.release();
        watching = false; prefs.edit().putBoolean("watching", false).apply();
        stopForeground(STOP_FOREGROUND_REMOVE); stopSelf();
    }

    @Override public void onDestroy() { if (watching) finish(); if (live == this) live = null; super.onDestroy(); }

    // ---------- motion ----------
    @Override public synchronized void onSensorChanged(SensorEvent e) {
        float[] v = e.values; lastEv = SystemClock.elapsedRealtime();
        if (e.sensor.getType() == Sensor.TYPE_GYROSCOPE) { double r = Math.toDegrees(Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])); maxR = Math.max(maxR, r); sumR += r; nR++; return; }
        double a;
        if (linear) a = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
        else { if (grav == null) grav = v.clone(); for (int k = 0; k < 3; k++) grav[k] += 0.02f * (v[k] - grav[k]);
            double x = v[0] - grav[0], y = v[1] - grav[1], z = v[2] - grav[2]; a = Math.sqrt(x * x + y * y + z * z); }
        maxA = Math.max(maxA, a); sumA += a; nA++;
    }
    @Override public void onAccuracyChanged(Sensor s, int a) { }

    private synchronized int takeSecond() {
        boolean avail = nA > 0 && SystemClock.elapsedRealtime() - lastEv < 1500;
        int k = Core.kind(avail, nR > 0 ? sumR / nR : 0, sumA / Math.max(1, nA), maxR, maxA);
        maxR = maxA = sumR = sumA = 0; nR = nA = 0; return k;
    }

    final Runnable tick = new Runnable() { @Override public void run() {
        double t = nowS(); int k = takeSecond();
        if (plan != null || t - calmEndS < 30) k = Core.NONE;   // the phone's own buzzing moves it: not counted
        lastKind = k;
        Core.Minute closed = R.push(t, k);
        if (closed != null) {
            saveMins(); fillAfter();
            lastCheck = R.check(t);
            if (lastCheck.go && plan == null) startCalm("restless");
        }
        main.postDelayed(this, 1000 - (System.currentTimeMillis() % 1000));
    } };

    void saveMins() {
        JSONArray a = new JSONArray(); int from = Math.max(0, R.mins.size() - 600);
        for (int i = from; i < R.mins.size(); i++) { Core.Minute q = R.mins.get(i); a.put(new JSONArray().put(q.m).put(q.fid).put(q.big).put(q.n).put(q.use ? 1 : 0)); }
        prefs.edit().putString("mins", a.toString()).apply();
    }
    void saveEvents() {
        while (events.length() > 500) events.remove(0);
        prefs.edit().putString("events", events.toString()).apply();
    }

    // ---------- the calm ----------
    void startCalm(String trigger) {
        double hr = today().equals(prefs.getString("restDate", "")) ? prefs.getFloat("restHr", 70) : 70;
        plan = Core.plan(hr); calmT0 = SystemClock.elapsedRealtime(); sent = 0;
        try {
            SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US); iso.setTimeZone(TimeZone.getTimeZone("UTC"));
            JSONArray before = new JSONArray(); int n = R.mins.size(); if (n >= 2) before.put(R.mins.get(n - 2).fid).put(R.mins.get(n - 1).fid);
            calmEv = new JSONObject().put("at", iso.format(new Date())).put("m", (long) (nowS() / 60)).put("trigger", trigger).put("buzz", plan.rate)
                .put("before", before).put("done", false);
            events.put(calmEv); saveEvents();
        } catch (Exception e) { calmEv = null; }
        if (Settings.canDrawOverlays(this)) {
            try {
                glowV = new GlowView(this);
                WindowManager.LayoutParams lp = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                    PixelFormat.TRANSLUCENT);
                ((WindowManager) getSystemService(WINDOW_SERVICE)).addView(glowV, lp);
            } catch (Exception e) { glowV = null; }
        }
        main.post(play);
    }

    final Runnable play = new Runnable() { @Override public void run() {
        if (plan == null) return;
        double t = (SystemClock.elapsedRealtime() - calmT0) / 1000.0, to = t + 0.02;
        for (double b : plan.beats) if (b >= sent && b < to) buzzBeat();
        for (double[] q : plan.breaths) { double s = q[0] + q[1]; if (s >= sent && s < to) buzzOut(q[2]); }
        sent = to;
        glowNow = Core.glow(plan, t); if (glowV != null) glowV.setAlpha((float) glowNow);
        if ("done".equals(Core.phase(plan, t))) { endCalm(true); return; }
        main.postDelayed(this, 33);
    } };

    void endCalm(boolean finished) {
        if (plan == null) return;
        main.removeCallbacks(play); try { vib.cancel(); } catch (Exception e) { }
        if (glowV != null) { try { ((WindowManager) getSystemService(WINDOW_SERVICE)).removeView(glowV); } catch (Exception e) { } glowV = null; }
        calmEndS = nowS(); glowNow = 0;
        if (calmEv != null) { try { calmEv.put("done", finished).put("endM", (long) (calmEndS / 60));
            if ("restless".equals(calmEv.optString("trigger"))) { R.lastCalm = calmEndS; prefs.edit().putLong("lastCalmS", (long) calmEndS).apply(); } } catch (Exception e) { } saveEvents(); }
        plan = null; calmEv = null;
    }

    void fillAfter() {   // restless seconds in the 2 whole minutes after each calm
        boolean ch = false;
        for (int i = 0; i < events.length(); i++) {
            JSONObject ev = events.optJSONObject(i); if (ev == null || !ev.has("endM") || ev.has("after")) continue;
            long end = ev.optLong("endM"); JSONArray a = new JSONArray();
            for (Core.Minute q : R.mins) if (q.m > end && q.m <= end + 2) a.put(q.fid);
            if (a.length() == 2) { try { ev.put("after", a); ch = true; } catch (Exception e) { } }
        }
        if (ch) saveEvents();
    }

    // ---------- vibration: soft where the phone can set the strength ----------
    void buzzBeat() {
        boolean amp = vib.hasAmplitudeControl();
        buzz(amp ? VibrationEffect.createWaveform(new long[]{0, 45, 110, 30}, new int[]{0, 150, 0, 95}, -1)
                 : VibrationEffect.createWaveform(new long[]{0, 45, 110, 30}, -1));
    }
    void buzzOut(double sec) {   // a buzz that fades through the breath-out
        int n = (int) Math.round(sec * 10);
        if (vib.hasAmplitudeControl()) {
            long[] t = new long[n]; int[] a = new int[n];
            for (int i = 0; i < n; i++) { t[i] = 100; a[i] = (int) Math.round(170 - 158.0 * i / Math.max(1, n - 1)); }
            buzz(VibrationEffect.createWaveform(t, a, -1));
        } else {   // on/off only: pulses that get shorter (as on the web page)
            long[] t = new long[2 * n]; int k = 0; t[k++] = 0;
            for (int i = 0; i < n; i++) { long on = Math.round(40 - 34.0 * i / Math.max(1, n - 1)); t[k++] = on; if (i < n - 1) t[k++] = 100 - on; }
            buzz(VibrationEffect.createWaveform(t, -1));
        }
    }
    void buzz(VibrationEffect e) {
        try {   // "alarm" use: Android lets it through while the screen is off or another app is in front
            if (Build.VERSION.SDK_INT >= 33) vib.vibrate(e, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM));
            else vib.vibrate(e, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        } catch (Exception x) { }
    }

    // ---------- what the screen shows ----------
    static String state(Context c) {
        SilentService s = live; SharedPreferences p = prefs(c);
        try {
            JSONObject o = new JSONObject();
            o.put("watching", s != null && s.watching);
            o.put("restHr", today().equals(p.getString("restDate", "")) ? p.getFloat("restHr", 0) : 0);
            o.put("overlay", Settings.canDrawOverlays(c));
            o.put("events", new JSONArray(s != null ? s.events.toString() : p.getString("events", "[]")));
            if (s != null && s.watching) {
                o.put("kind", s.lastKind).put("level", s.R.level()).put("learned", s.R.learned()).put("needHist", Core.NEED_HIST)
                 .put("usual", s.R.usual((long) (nowS() / 60))).put("why", s.lastCheck.why).put("need", s.lastCheck.need).put("base", s.lastCheck.base)
                 .put("amp", s.vib.hasAmplitudeControl()).put("buzzRate", Core.beatRate(o.getDouble("restHr") > 0 ? o.getDouble("restHr") : 70));
                if (s.plan != null) { double t = (SystemClock.elapsedRealtime() - s.calmT0) / 1000.0;
                    o.put("calm", new JSONObject().put("phase", Core.phase(s.plan, t)).put("t", t).put("len", s.plan.len).put("rate", s.plan.rate).put("glow", s.glowNow)); }
            }
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    static String csv(Context c) {
        SharedPreferences p = prefs(c); StringBuilder b = new StringBuilder();
        b.append("# silent calm app export\n# resting pulse ").append(p.getFloat("restHr", 0)).append("/min on ").append(p.getString("restDate", "never")).append("\n\n# calms\n");
        b.append("time,started_by,buzz_per_min,finished,restless_before_1,restless_before_2,restless_after_1,restless_after_2\n");
        try { JSONArray ev = new JSONArray(p.getString("events", "[]"));
            for (int i = 0; i < ev.length(); i++) { JSONObject e = ev.getJSONObject(i); JSONArray be = e.optJSONArray("before"), af = e.optJSONArray("after");
                b.append(e.optString("at")).append(',').append(e.optString("trigger")).append(',').append(e.optInt("buzz")).append(',').append(e.optBoolean("done") ? 1 : 0)
                 .append(',').append(be != null && be.length() > 0 ? be.optInt(0) : "").append(',').append(be != null && be.length() > 1 ? be.optInt(1) : "")
                 .append(',').append(af != null ? af.optInt(0) : "").append(',').append(af != null ? af.optInt(1) : "").append('\n'); }
            b.append("\n# each minute (fidget = seconds with a small movement; big = walking or carrying; counted = used for your usual)\nminute_utc_epoch_min,fidget_s,big_s,sensor_s,counted\n");
            JSONArray m = new JSONArray(p.getString("mins", "[]"));
            for (int i = 0; i < m.length(); i++) { JSONArray q = m.getJSONArray(i); b.append(q.getLong(0)).append(',').append(q.getInt(1)).append(',').append(q.getInt(2)).append(',').append(q.getInt(3)).append(',').append(q.getInt(4)).append('\n'); }
        } catch (Exception e) { }
        return b.toString();
    }
}
