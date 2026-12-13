package io.github.harshal8126.silent;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Silent calm: the screen is a page bundled in the app (assets/app.html, works offline); the watching and the calm run in SilentService,
 * which keeps going with the screen off or another app in front.
 */
public class MainActivity extends Activity {
    WebView web; PulseCam pulse;
    final Handler ui = new Handler(Looper.getMainLooper());

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        web.setBackgroundColor(night ? Color.rgb(17, 19, 22) : Color.rgb(250, 250, 250));
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        pulse = new PulseCam(this, json -> ui.post(() -> { if (web != null) web.evaluateJavascript("window.__ppgIn&&window.__ppgIn(" + json + ")", null); }));
        web.addJavascriptInterface(new Bridge(), "Silent");
        setContentView(web);
        web.loadUrl("file:///android_asset/app.html");
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code == 2 && res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED && web != null)
            web.evaluateJavascript("window.__ppgIn&&window.__ppgIn({\"perm\":\"ok\"})", null);
    }

    @Override protected void onResume() { super.onResume(); if (web != null) web.evaluateJavascript("window.__resume&&window.__resume()", null); }

    @Override protected void onPause() {   // leaving the screen frees the camera (the torch would stay on otherwise)
        if (pulse != null && pulse.running()) { pulse.stop(); if (web != null) web.evaluateJavascript("window.__ppgIn&&window.__ppgIn({\"err\":\"paused – the app left the screen\"})", null); }
        super.onPause();
    }

    @Override protected void onDestroy() { if (pulse != null) pulse.stop(); if (web != null) { web.destroy(); web = null; } super.onDestroy(); }

    void service(String action) {
        Intent i = new Intent(this, SilentService.class).setAction(action);
        if (SilentService.ACT_STOP.equals(action)) { if (SilentService.live != null) startService(i); return; }
        startForegroundService(i);
    }

    /** Called from the page as window.Silent.* */
    final class Bridge {
        @JavascriptInterface public String state() { return SilentService.state(MainActivity.this); }
        @JavascriptInterface public void start() { ui.post(() -> service(SilentService.ACT_START)); }
        @JavascriptInterface public void stop() { ui.post(() -> service(SilentService.ACT_STOP)); }
        @JavascriptInterface public void test() { ui.post(() -> service(SilentService.ACT_TEST)); }
        @JavascriptInterface public void saveRest(double hr, String quality) {
            SilentService.prefs(MainActivity.this).edit().putFloat("restHr", (float) hr).putString("restQuality", quality).putString("restDate", SilentService.today()).apply();
        }
        @JavascriptInterface public String version() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
        }

        /** Pulse check: back camera; frames arrive as window.__ppgIn({ppg:[[ms, red, green, luma], …]}). "" = started, else why not
         *  (a message starting "no torch" is a warning: it still runs). */
        @JavascriptInterface public String ppgStart() {
            if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                ui.post(() -> requestPermissions(new String[]{Manifest.permission.CAMERA}, 2));
                return "camera permission needed";
            }
            return pulse.start();
        }
        @JavascriptInterface public void ppgStop() { pulse.stop(); }
        @JavascriptInterface public void ppgTorch(boolean on) { pulse.setTorch(on); }

        /** the glow over other apps: Android's own setting page (the app can't switch it on by itself) */
        @JavascriptInterface public void askOverlay() {
            ui.post(() -> { try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); } catch (Exception e) { } });
        }

        /** the calms and each minute's movement as a CSV in Downloads */
        @JavascriptInterface public String saveCsv() {
            String name = "silent_" + new SimpleDateFormat("yyyy-MM-dd'T'HH-mm-ss", Locale.US).format(new Date()) + ".csv";
            byte[] data = SilentService.csv(MainActivity.this).getBytes(StandardCharsets.UTF_8);
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name); v.put(MediaStore.MediaColumns.MIME_TYPE, "text/csv");
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    ContentResolver cr = getContentResolver(); Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) return "Could not save.";
                    try (OutputStream os = cr.openOutputStream(uri)) { if (os == null) return "Could not save."; os.write(data); }
                    return "Saved to Downloads/" + name;
                }
                java.io.File f = new java.io.File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), name);
                try (OutputStream os = new java.io.FileOutputStream(f)) { os.write(data); }
                return "Saved to " + f.getAbsolutePath();
            } catch (Exception e) { return "Could not save: " + e.getMessage(); }
        }
    }
}
