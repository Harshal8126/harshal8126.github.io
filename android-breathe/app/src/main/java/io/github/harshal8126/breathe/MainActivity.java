package io.github.harshal8126.breathe;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Breathe: the "Breathe with sound" page in a WebView, plus native sonar sound (see SonarAudio).
 * The page is loaded live from GitHub Pages, so changes to it need no new app build.
 */
public class MainActivity extends Activity {
    static final String PAGE = "https://harshal8126.github.io/breathe.html?app=1";
    WebView web;
    SonarAudio sonar;
    TherapyVolume vol;   // beeps at full volume, therapy sound and voice at the person's own level (see TherapyVolume)
    AudioDeviceCallback devCb;
    PulseCam pulse;   // pulse check: fingertip on the back camera, torch on
    TextToSpeech tts; volatile boolean ttsReady = false;   // spoken prompts (e.g. "I can't find your breathing – bring the phone closer")
    final Handler ui = new Handler(Looper.getMainLooper());
    ValueCallback<Uri[]> filePick;   // the page's <input type="file"> (e.g. "My song"): Android's own file picker, its choice handed back to the page
    static final int PICK_FILE = 7;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);

        web = new WebView(this);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        web.setBackgroundColor(night ? Color.rgb(17, 19, 22) : Color.rgb(250, 250, 250));   // the page follows the phone's dark mode too (or its own setting)
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);   // always the latest page
        web.setWebChromeClient(new WebChromeClient() {
            // the page's own camera/mic requests (browser-style pulse check): granted when the app holds that permission
            @Override public void onPermissionRequest(PermissionRequest r) {
                ui.post(() -> {
                    java.util.List<String> ok = new java.util.ArrayList<>();
                    for (String res : r.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) ok.add(res);
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) ok.add(res);
                    }
                    if (ok.isEmpty()) r.deny(); else r.grant(ok.toArray(new String[0]));
                });
            }
            // without this a WebView ignores taps on <input type="file">: open the system picker (no storage permission needed)
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (filePick != null) filePick.onReceiveValue(null);
                filePick = cb;
                String[] types = p.getAcceptTypes();
                String mime = types != null && types.length > 0 && types[0] != null && !types[0].isEmpty() && !types[0].startsWith(".") ? types[0] : "*/*";
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(mime);
                if (!"*/*".equals(mime) && mime.startsWith("audio/")) i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"audio/*", "application/ogg"});
                try { startActivityForResult(Intent.createChooser(i, "Choose a song"), PICK_FILE); }
                catch (Exception e) { filePick = null; cb.onReceiveValue(null); return false; }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame())
                    v.loadDataWithBaseURL(null, "<html><body style='font-family:sans-serif;padding:24px'><h3>No connection</h3><p>Breathe loads its page from the internet. Connect and reopen the app.</p><p style='color:#888'>" + err.getDescription() + "</p></body></html>", "text/html", "utf-8", null);
            }
        });
        WebView.setWebContentsDebuggingEnabled(true);

        sonar = new SonarAudio((AudioManager) getSystemService(Context.AUDIO_SERVICE),
                json -> ui.post(() -> { if (web != null) web.evaluateJavascript("window.__nativeIn&&window.__nativeIn(" + json + ")", null); }));
        sonar.recDir = getCacheDir();
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        vol = new TherapyVolume(am, getSharedPreferences("volume", MODE_PRIVATE), ui,
                json -> ui.post(() -> { if (web != null) web.evaluateJavascript("window.__volIn&&window.__volIn(" + json + ")", null); }));
        sonar.onOverload = () -> ui.post(() -> vol.micOverload());
        devCb = new AudioDeviceCallback() {   // earphones in or out: the beeps and the therapy sound part or meet again
            @Override public void onAudioDevicesAdded(AudioDeviceInfo[] d) { vol.update(); }
            @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] d) { vol.update(); }
        };
        am.registerAudioDeviceCallback(devCb, ui);
        vol.update();   // a full speaker left over from a session the app didn't finish goes back to the person's step
        pulse = new PulseCam(this, json -> ui.post(() -> { if (web != null) web.evaluateJavascript("window.__ppgIn&&window.__ppgIn(" + json + ")", null); }));
        web.addJavascriptInterface(new Bridge(), "NativeSonar");
        setContentView(web);
        web.loadUrl(PAGE);

        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
        tts = new TextToSpeech(this, st -> ttsReady = st == TextToSpeech.SUCCESS);
    }

    @Override
    protected void onActivityResult(int code, int res, Intent data) {
        if (code == PICK_FILE) {
            if (filePick != null) filePick.onReceiveValue(res == RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null);
            filePick = null;
            return;
        }
        super.onActivityResult(code, res, data);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code == 2 && res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED && web != null)
            web.evaluateJavascript("window.__ppgIn&&window.__ppgIn({\"perm\":\"ok\"})", null);   // the page starts the pulse check again
    }

    /** While a session holds the speaker at full for the beeps, the volume buttons set the therapy sound and voice instead. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if ((k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN) && vol != null && vol.held()) {
            if (e.getAction() == KeyEvent.ACTION_DOWN) vol.key(k == KeyEvent.KEYCODE_VOLUME_UP);
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    @Override
    protected void onResume() { super.onResume(); if (vol != null) vol.setFront(true); }

    @Override
    protected void onPause() {   // leaving the app frees the camera (the torch would stay on otherwise)
        // another app on screen: the media volume goes back to the person's step (screen off only: the session keeps its full beeps)
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (vol != null && pm != null && pm.isInteractive()) vol.setFront(false);
        if (pulse != null && pulse.running()) { pulse.stop(); if (web != null) web.evaluateJavascript("window.__ppgIn&&window.__ppgIn({\"err\":\"paused – the app left the screen\"})", null); }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (pulse != null) pulse.stop();
        if (sonar != null) sonar.stop();
        if (vol != null) { vol.sessionStop(); ((AudioManager) getSystemService(Context.AUDIO_SERVICE)).unregisterAudioDeviceCallback(devCb); }
        if (tts != null) { tts.shutdown(); tts = null; }
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    interface StreamWriter { void write(OutputStream os) throws Exception; }

    String saveBytes(String name, String mime, byte[] data) throws Exception { return saveStream(name, mime, os -> os.write(data)); }

    String saveStream(String name, String mime, StreamWriter w) throws Exception {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            ContentResolver cr = getContentResolver();
            Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) return "Could not save.";
            try (OutputStream os = cr.openOutputStream(uri)) { if (os == null) return "Could not save."; w.write(os); }
            return "Saved to Downloads/" + name;
        }
        java.io.File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), f = new java.io.File(dir, name);
        try (OutputStream os = new java.io.BufferedOutputStream(new java.io.FileOutputStream(f), 1 << 16)) { w.write(os); }
        return "Saved to " + f.getAbsolutePath();
    }

    /** Called from the page's JavaScript as window.NativeSonar.*  */
    final class Bridge {
        @JavascriptInterface public int sampleRate() { return SonarAudio.FS; }

        @JavascriptInterface public String version() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
        }

        /** json: {"E": beep interval in samples, "chirp": [samples −1…1, already scaled to the beep volume]} */
        @JavascriptInterface public String start(String json) {
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                ui.post(() -> requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1));
                return "Please allow the microphone, then start again.";
            }
            try {
                JSONObject o = new JSONObject(json);
                JSONArray a = o.getJSONArray("chirp");
                float[] c = new float[a.length()];
                for (int i = 0; i < c.length; i++) c[i] = (float) a.getDouble(i);
                String r = sonar.start(o.getInt("E"), c);
                if ("ok".equals(r)) ui.post(() -> vol.sessionStart());
                return r;
            } catch (Exception e) { return "could not start the sonar: " + e.getMessage(); }
        }

        @JavascriptInterface public void stop() { sonar.stop(); ui.post(() -> vol.sessionStop()); }

        /** {g: gain for the page's sound and voice, held, level, max, beepStep, earphones} – also pushed as window.__volIn(…) on every change. */
        @JavascriptInterface public String therapyVolume() { return vol.json(); }

        /** Pulse check: back camera (torch as ppgTorch last set, on by default); frames arrive as window.__ppgIn({ppg:[[ms, red, green, luma], …]}). "" = started, else why not
         *  (a message starting "no torch" is a warning: it still runs). */
        @JavascriptInterface public String ppgStart() {
            if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                ui.post(() -> requestPermissions(new String[]{Manifest.permission.CAMERA}, 2));
                return "Please allow the camera – the pulse check starts when you do.";
            }
            return pulse.start();
        }

        @JavascriptInterface public void ppgStop() { pulse.stop(); }

        /** Pulse check light: the torch on or off (call before ppgStart for the starting state, or while it runs). */
        @JavascriptInterface public void ppgTorch(boolean on) { pulse.setTorch(on); }

        @JavascriptInterface public String routes() { return sonar.routes(); }

        /** Speaks a prompt. lang: "en", "hi", "gu". Always on the media stream at the person's own level, like the therapy sound
         *  (loud is ignored: prompts no longer use the alarm stream). Returns "ok" or why not. */
        @JavascriptInterface public String speak(String text, String lang, boolean loud) {
            if (tts == null || !ttsReady) return "no voice yet";
            Locale loc = "hi".equals(lang) ? new Locale("hi", "IN") : "gu".equals(lang) ? new Locale("gu", "IN") : new Locale("en", "IN");
            int r = tts.isLanguageAvailable(loc);
            if (r < TextToSpeech.LANG_AVAILABLE) { loc = Locale.US; if (!"en".equals(lang)) return "no " + lang + " voice on this phone"; }
            tts.setLanguage(loc); tts.setSpeechRate(0.85f);
            tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            double g = vol.gain();
            if (g <= 0) return "volume at 0";
            Bundle p = new Bundle(); p.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, (float) Math.min(1, g));
            return tts.speak(text, TextToSpeech.QUEUE_FLUSH, p, "p" + System.nanoTime()) == TextToSpeech.SUCCESS ? "ok" : "could not speak";
        }

        /** Media volume, mic mute and what is connected – to explain why the sonar can't hear itself. */
        @JavascriptInterface public String audioInfo() {
            try {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                JSONObject o = new JSONObject();
                o.put("mediaVol", am.getStreamVolume(AudioManager.STREAM_MUSIC)); o.put("mediaMax", am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
                o.put("micMuted", am.isMicrophoneMute()); o.put("routes", sonar.routes());
                JSONArray outs = new JSONArray();
                for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) { String n = SonarAudio.name(d); if (!n.equals("phone speaker") && !n.equals("earpiece") && !n.startsWith("type ")) outs.put(n); }
                o.put("connected", outs);
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }

        /** Saves the last `seconds` of the sonar's raw mic audio (with beep positions) as a WAV in Downloads, for the Sonar inspector. */
        @JavascriptInterface public String saveWav(int seconds, String metaJson, String name) {
            try {
                byte[] w = sonar.wav(Math.max(5, Math.min(180, seconds)), metaJson);
                if (w == null) return "Nothing recorded yet.";
                String r = saveBytes(name, "audio/wav", w);
                return r + String.format(java.util.Locale.US, " (%.0f s) – open it in the Sonar inspector.", (w.length - 44) / 2.0 / SonarAudio.FS);
            } catch (Exception e) { return "Could not save the recording: " + e.getMessage(); }
        }

        /** Saves the whole session's raw mic audio (calibration and rhythm tests – training data for the breathing model) as a WAV in Downloads. */
        @JavascriptInterface public String saveWavAll(String metaJson, String name) {
            try {
                if (sonar.sessionFrames() == 0) return "Nothing recorded yet.";
                final long[] n = {0};
                String r = saveStream(name, "audio/wav", os -> n[0] = sonar.wavAll(metaJson, os));
                return r + String.format(java.util.Locale.US, " (whole session, %.0f s) – open it in the Sonar inspector.", n[0] / (double) SonarAudio.FS);
            } catch (Exception e) { return "Could not save the recording: " + e.getMessage(); }
        }

        /** How many seconds of this session the app has kept (0 = none), so the page can save it in parts. */
        @JavascriptInterface public double sessionSeconds() { return sonar.sessionFrames() / (double) SonarAudio.FS; }

        /** Saves seconds [fromSec, fromSec + secs) of the session's raw mic audio as a WAV in Downloads – a part of a long session, small enough to upload. */
        @JavascriptInterface public String saveWavPart(String metaJson, String name, double fromSec, double secs) {
            try {
                if (sonar.sessionFrames() == 0) return "Nothing recorded yet.";
                final long[] n = {0};
                String r = saveStream(name, "audio/wav", os -> n[0] = sonar.wavRange(metaJson, os, Math.round(fromSec * SonarAudio.FS), Math.round(secs * SonarAudio.FS)));
                return r + String.format(java.util.Locale.US, " (%.0f s)", n[0] / (double) SonarAudio.FS);
            } catch (Exception e) { return "Could not save the recording: " + e.getMessage(); }
        }

        /** Saves a text file to Downloads (Android 10+), or offers to share it on older phones. */
        @JavascriptInterface public String saveText(String name, String text) {
            try {
                if (Build.VERSION.SDK_INT >= 29) return saveBytes(name, "text/csv", text.getBytes(StandardCharsets.UTF_8));
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/plain");
                i.putExtra(Intent.EXTRA_SUBJECT, name);
                i.putExtra(Intent.EXTRA_TEXT, text);
                ui.post(() -> startActivity(Intent.createChooser(i, "Share " + name)));
                return "Choose where to send it.";
            } catch (Exception e) { return "Could not save: " + e.getMessage(); }
        }
    }
}
