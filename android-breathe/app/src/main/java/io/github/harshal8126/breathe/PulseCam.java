package io.github.harshal8126.breathe;

import android.content.Context;
import android.graphics.ImageFormat;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Range;
import android.util.Size;

import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.Locale;

/**
 * Pulse check: the back camera, a fingertip over it, with the torch on or off (setTorch: the page starts with it off in a bright room and
 * turns it on only when the room light through the finger is too weak). Each frame's mean colour (centre of the image) goes to the page
 * with the camera's own capture time, a few times a second as {"ppg":[[ms, red, green, luma], ...], "lock":bool}. The page finds the beats.
 * Exposure starts automatic; once a red fingertip has filled the frame for 1.5 s it is locked, so the camera stops chasing the pulse
 * (auto-exposure would otherwise flatten each beat). It unlocks if the finger leaves.
 */
final class PulseCam {
    interface Sink { void send(String json); }

    private final Context ctx; private final Sink sink;
    private HandlerThread th; private Handler h; private CameraDevice cam; private CameraCaptureSession sess; private ImageReader reader;
    private Range<Integer> fps; private volatile boolean on = false; private boolean locked = false; private volatile boolean torch = true;
    private long t0 = -1, fingerSince = -1, lastSend = 0, offSince = -1; private final StringBuilder buf = new StringBuilder();

    PulseCam(Context ctx, Sink sink) { this.ctx = ctx; this.sink = sink; }

    /** The torch on or off – before start() (kept for the next start) or while running. A change unlocks the exposure: the brightness jumps,
     *  so it settles again and locks again once the fingertip has been steady for 1.5 s. */
    void setTorch(boolean t) {
        torch = t; Handler hh = h;
        if (on && hh != null) hh.post(() -> { fingerSince = -1; repeat(false); });
    }

    /** "" when starting (frames follow), otherwise why not. */
    synchronized String start() {
        stop();
        try {
            CameraManager cm = (CameraManager) ctx.getSystemService(Context.CAMERA_SERVICE);
            String id = null; CameraCharacteristics ch = null;
            for (String c : cm.getCameraIdList()) {
                CameraCharacteristics k = cm.getCameraCharacteristics(c);
                Integer face = k.get(CameraCharacteristics.LENS_FACING); Boolean fl = k.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                if (face == null || face != CameraCharacteristics.LENS_FACING_BACK) continue;
                boolean torch = fl != null && fl;
                if (id == null || torch) { id = c; ch = k; }
                if (torch) break;
            }
            if (id == null) return "no back camera on this phone";
            Boolean fl = ch.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            StreamConfigurationMap map = ch.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Size best = null;   // the smallest frame of at least 160×120 – only the mean colour is needed
            for (Size s : map.getOutputSizes(ImageFormat.YUV_420_888)) {
                if (s.getWidth() < 160 || s.getHeight() < 120) continue;
                if (best == null || s.getWidth() * s.getHeight() < best.getWidth() * best.getHeight()) best = s;
            }
            if (best == null) return "no small camera frame size";
            fps = null;   // a steady 30 a second if offered, else the steadiest range topping at 30
            Range<Integer>[] rs = ch.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
            if (rs != null) for (Range<Integer> r : rs) {
                if (r.getUpper() > 30) continue;
                if (fps == null || r.getUpper() > fps.getUpper() || (r.getUpper().equals(fps.getUpper()) && r.getLower() > fps.getLower())) fps = r;
            }
            th = new HandlerThread("pulse"); th.start(); h = new Handler(th.getLooper());
            reader = ImageReader.newInstance(best.getWidth(), best.getHeight(), ImageFormat.YUV_420_888, 3);
            reader.setOnImageAvailableListener(this::onImage, h);
            on = true; t0 = -1; fingerSince = -1; offSince = -1; locked = false; buf.setLength(0);
            final String camId = id;
            cm.openCamera(camId, new CameraDevice.StateCallback() {
                @Override public void onOpened(CameraDevice d) { if (!on) { d.close(); return; } cam = d; session(); }
                @Override public void onDisconnected(CameraDevice d) { d.close(); if (cam == d) cam = null; }
                @Override public void onError(CameraDevice d, int e) { d.close(); if (cam == d) cam = null; sink.send("{\"err\":\"the camera stopped (error " + e + ") – is another app using it?\"}"); }
            }, h);
            return (fl != null && fl) ? "" : "no torch: hold your finger over the camera facing a bright lamp or window";
        } catch (SecurityException e) {
            return "camera permission needed";
        } catch (Exception e) {
            stop(); return "could not open the camera: " + e.getMessage();
        }
    }

    private void session() {
        try {
            cam.createCaptureSession(Arrays.asList(reader.getSurface()), new CameraCaptureSession.StateCallback() {
                @Override public void onConfigured(CameraCaptureSession s) { sess = s; repeat(false); }
                @Override public void onConfigureFailed(CameraCaptureSession s) { sink.send("{\"err\":\"the camera could not be set up\"}"); }
            }, h);
        } catch (Exception e) { sink.send("{\"err\":\"the camera could not be set up\"}"); }
    }

    private void repeat(boolean lock) {
        if (cam == null || sess == null) return;
        try {
            CaptureRequest.Builder b = cam.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            b.addTarget(reader.getSurface());
            b.set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON);   // torch needs AE "on" (not auto-flash)
            b.set(CaptureRequest.FLASH_MODE, torch ? CaptureRequest.FLASH_MODE_TORCH : CaptureRequest.FLASH_MODE_OFF);
            if (fps != null) b.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, fps);
            b.set(CaptureRequest.CONTROL_AE_LOCK, lock);
            b.set(CaptureRequest.CONTROL_AWB_LOCK, lock);
            sess.setRepeatingRequest(b.build(), null, h);
            locked = lock;
        } catch (CameraAccessException | IllegalStateException e) { /* closing */ }
    }

    private void onImage(ImageReader r) {
        Image img = null;
        try {
            img = r.acquireLatestImage(); if (img == null || !on) return;
            long ts = img.getTimestamp(); if (t0 < 0) t0 = ts;
            int w = img.getWidth(), hh = img.getHeight();
            Image.Plane[] p = img.getPlanes();
            // centre half of the frame (the fingertip's middle; the edges are often dark or leak room light)
            double y = mean(p[0], w, hh, 1), u = mean(p[1], w / 2, hh / 2, 2), v = mean(p[2], w / 2, hh / 2, 2);
            double red = clamp(y + 1.402 * (v - 128)), green = clamp(y - 0.344 * (u - 128) - 0.714 * (v - 128));
            double ms = (ts - t0) / 1e6;
            boolean finger = red > 40 && green < 0.75 * red && red < 254.5;
            if (finger) { offSince = -1; if (fingerSince < 0) fingerSince = ts; if (!locked && ts - fingerSince > 1_500_000_000L) repeat(true); }
            else { fingerSince = -1; if (offSince < 0) offSince = ts; if (locked && ts - offSince > 1_000_000_000L) repeat(false); }
            if (buf.length() > 0) buf.append(',');
            buf.append(String.format(Locale.US, "[%.2f,%.2f,%.2f,%.1f]", ms, red, green, y));
            long now = System.nanoTime();
            if (now - lastSend > 200_000_000L) { sink.send("{\"ppg\":[" + buf + "],\"lock\":" + locked + "}"); buf.setLength(0); lastSend = now; }
        } catch (Exception e) {
            // a frame lost while closing
        } finally { if (img != null) img.close(); }
    }

    private static double clamp(double v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

    /** mean of the centre half of one plane (sub = 1 for luma, 2 for the half-size colour planes) */
    private static double mean(Image.Plane pl, int w, int h, int sub) {
        ByteBuffer b = pl.getBuffer(); int rs = pl.getRowStride(), ps = pl.getPixelStride();
        int x0 = w / 4, x1 = 3 * w / 4, y0 = h / 4, y1 = 3 * h / 4, step = Math.max(1, 2 / sub);
        long s = 0; int n = 0; int lim = b.limit();
        for (int yy = y0; yy < y1; yy += step) for (int xx = x0; xx < x1; xx += step) {
            int i = yy * rs + xx * ps; if (i >= lim) continue; s += b.get(i) & 0xff; n++;
        }
        return n > 0 ? (double) s / n : 0;
    }

    boolean running() { return on; }

    synchronized void stop() {
        on = false;
        try { if (sess != null) sess.close(); } catch (Exception e) { }
        try { if (cam != null) cam.close(); } catch (Exception e) { }
        try { if (reader != null) reader.close(); } catch (Exception e) { }
        if (th != null) th.quitSafely();
        sess = null; cam = null; reader = null; th = null; h = null;
    }
}
