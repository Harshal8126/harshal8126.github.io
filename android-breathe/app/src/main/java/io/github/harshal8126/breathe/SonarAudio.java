package io.github.harshal8126.breathe;

import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTimestamp;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/**
 * The sonar's sound, done natively so it can stay on the phone speaker while the page's therapy sound goes to earphones.
 * - Beeps: one chirp at the start of every E samples, on a media track that prefers the built-in speaker
 *   (tested: beeps stay on the speaker while Bluetooth music continues).
 * - Mic: the built-in mic, recorded continuously.
 * - The page gets mic chunks (base64 16-bit) plus, for each beep, the mic sample where it should land. Android's audio
 *   timestamps map "played frame" → time → "recorded frame". The sonar engine only needs that within about ±0.1 s,
 *   because it finds the exact direct sound in every beep itself.
 */
final class SonarAudio {
    interface Sink { void send(String json); }

    static final int FS = 48000, CHUNK = 8192;   // ≈0.17 s of mic per message
    private final AudioManager am;
    private final Sink sink;
    private volatile boolean running = false;
    private AudioTrack track;
    private AudioRecord rec;
    private Thread writer, reader;
    private int E;
    private short[] period;
    private long playStartNano, recStartNano;
    private double offset = Double.NaN;     // recorded frame − played frame
    private long nextBeep = 0;
    String recSourceName = "";
    // the last 3 minutes of raw mic audio and where the beeps landed in it – saved as a WAV for the Sonar inspector
    private final Object ringLock = new Object();
    private short[] ring = null;
    private long ringEnd = 0;
    private final ArrayDeque<Long> marks = new ArrayDeque<>();
    // …and the whole session, written to a file as it is recorded (calibration and rhythm tests are saved whole, to train the breathing model)
    File recDir = null;
    static final long SESS_MAX = (long) FS * 60 * 40;   // 40 min
    private File sessFile = null;
    private OutputStream sessOut = null;
    private long sessFrames = 0;
    private final ArrayList<Long> allMarks = new ArrayList<>();

    /** Called (on the mic thread) when the mic keeps clipping – the beeps are too loud for it at this volume step. */
    volatile Runnable onOverload = null;
    private int hotChunks = 0;

    SonarAudio(AudioManager am, Sink sink) { this.am = am; this.sink = sink; }

    synchronized String start(int E, float[] chirp) {
        stop();
        if (E < 256 || E > FS * 2) return "bad beep interval";   // 256: the continuous sweep (heartbeat test) uses 512 – the sweep fills the whole period
        this.E = E;
        int reps = Math.max(1, (4096 + E - 1) / E);   // short spacings: write several beeps per call (fewer, larger writes)
        period = new short[E * reps];
        for (int r0 = 0; r0 < reps; r0++) for (int i = 0; i < chirp.length && i < E; i++) period[r0 * E + i] = (short) Math.max(-32767, Math.min(32767, Math.round(chirp[i] * 32767)));

        // microphone: unprocessed if the phone offers it, else voice recognition (no echo cancelling either way)
        int src = MediaRecorder.AudioSource.VOICE_RECOGNITION; recSourceName = "voice recognition";
        if ("true".equals(am.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED))) { src = MediaRecorder.AudioSource.UNPROCESSED; recSourceName = "unprocessed"; }
        int minR = AudioRecord.getMinBufferSize(FS, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        try { rec = new AudioRecord(src, FS, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(minR, FS)); }
        catch (SecurityException e) { rec = null; return "microphone not allowed"; }
        if (rec.getState() != AudioRecord.STATE_INITIALIZED) { rec.release(); rec = null; return "could not open the microphone"; }
        AudioDeviceInfo mic = find(AudioManager.GET_DEVICES_INPUTS, AudioDeviceInfo.TYPE_BUILTIN_MIC);
        if (mic != null) rec.setPreferredDevice(mic);   // the phone mic – not a Bluetooth headset mic (that would switch it to call mode)

        // beeps: media type, preferring the phone speaker
        AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        AudioFormat af = new AudioFormat.Builder().setSampleRate(FS).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build();
        int minT = AudioTrack.getMinBufferSize(FS, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        track = new AudioTrack.Builder().setAudioAttributes(aa).setAudioFormat(af).setBufferSizeInBytes(Math.max(minT, period.length * 2 * 2)).setTransferMode(AudioTrack.MODE_STREAM).build();
        AudioDeviceInfo spk = find(AudioManager.GET_DEVICES_OUTPUTS, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER);
        if (spk != null) track.setPreferredDevice(spk);

        synchronized (ringLock) {
            if (ring == null) ring = new short[FS * 180]; ringEnd = 0; marks.clear();
            closeSession(); sessFrames = 0; allMarks.clear();
            if (recDir != null) { try { sessFile = new File(recDir, "session.pcm"); sessOut = new BufferedOutputStream(new FileOutputStream(sessFile, false), 1 << 16); } catch (Exception e) { sessOut = null; sessFile = null; } }
        }
        running = true; hotChunks = 0; offset = Double.NaN; nextBeep = 0; routeTick = 0; reroutes = 0; routeNote = "";
        rec.startRecording(); recStartNano = System.nanoTime();
        track.play(); playStartNano = System.nanoTime();

        final AudioTrack t = track;
        final short[] per = period;
        writer = new Thread(() -> { while (running) { if (t.write(per, 0, per.length) < 0) break; } }, "sonar-beeps");
        writer.setPriority(Thread.MAX_PRIORITY);
        writer.start();

        final AudioRecord r = rec;
        reader = new Thread(() -> readLoop(r, t), "sonar-mic");
        reader.setPriority(Thread.MAX_PRIORITY);
        reader.start();
        return "ok";
    }

    int routeTick = 0, reroutes = 0; String routeNote = "";
    /** Earphones (especially newer Bluetooth 'LE Audio' ones, or a wired headset with a mic) can take over the microphone or the beeps.
     *  The sonar needs the phone's own speaker and mic: if either has moved, ask for it again and note it. */
    private void keepRoutes(AudioRecord r, AudioTrack t) {
        try {
            AudioDeviceInfo rin = r.getRoutedDevice(), tout = t.getRoutedDevice();
            if (rin != null && rin.getType() != AudioDeviceInfo.TYPE_BUILTIN_MIC) { AudioDeviceInfo mic = find(AudioManager.GET_DEVICES_INPUTS, AudioDeviceInfo.TYPE_BUILTIN_MIC); if (mic != null) r.setPreferredDevice(mic); reroutes++; routeNote = "mic had moved to " + name(rin); }
            if (tout != null && tout.getType() != AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { AudioDeviceInfo spk = find(AudioManager.GET_DEVICES_OUTPUTS, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER); if (spk != null) t.setPreferredDevice(spk); reroutes++; routeNote = "beeps had moved to " + name(tout); }
        } catch (Exception e) { routeNote = "route check failed: " + e.getMessage(); }
    }

    private void readLoop(AudioRecord r, AudioTrack t) {
        short[] buf = new short[CHUNK];
        long micFrame = 0;
        ByteBuffer bb = ByteBuffer.allocate(CHUNK * 2).order(ByteOrder.LITTLE_ENDIAN);
        AudioTimestamp pt = new AudioTimestamp(), rt = new AudioTimestamp();
        while (running) {
            int got = 0;
            while (got < CHUNK && running) { int n = r.read(buf, got, CHUNK - got); if (n < 0) { running = false; sink.send("{\"err\":\"microphone stopped (" + n + ")\"}"); return; } got += n; }
            if (!running) break;
            long chunkStart = micFrame; micFrame += got;
            if (++routeTick % 12 == 0) keepRoutes(r, t);   // every ~2 s: earphones can pull the mic or the beeps away from the phone
            bb.clear(); int clip = 0; for (int i = 0; i < got; i++) { bb.putShort(buf[i]); if (buf[i] >= 32600 || buf[i] <= -32600) clip++; }
            if (clip > 16) { if (++hotChunks >= 12) { hotChunks = 0; Runnable o = onOverload; if (o != null) o.run(); } } else hotChunks = 0;   // ~2 s of clipping
            synchronized (ringLock) {
                int N = ring.length; for (int i = 0; i < got; i++) ring[(int) ((chunkStart + i) % N)] = buf[i]; ringEnd = micFrame;
                if (sessOut != null && sessFrames + got <= SESS_MAX) { try { sessOut.write(bb.array(), 0, got * 2); sessFrames += got; } catch (Exception e) { closeSession(); } }
            }

            // where do the played beeps land in the recording?
            double est = Double.NaN;
            try {
                boolean okP = t.getTimestamp(pt);
                int okR = r.getTimestamp(rt, AudioTimestamp.TIMEBASE_MONOTONIC);
                if (okP && okR == AudioRecord.SUCCESS && pt.framePosition > 0) {
                    // frame P is played at pt.nanoTime + (P − pt.framePosition)/fs; the mic records time T as frame rt.framePosition + (T − rt.nanoTime)·fs
                    est = rt.framePosition + (pt.nanoTime - rt.nanoTime) * (FS / 1e9) - pt.framePosition;
                }
            } catch (Exception ignored) { }
            if (Double.isNaN(est) && Double.isNaN(offset)) est = (playStartNano - recStartNano) * (FS / 1e9) + 0.08 * FS;   // no timestamps yet: assume ~80 ms output delay
            if (!Double.isNaN(est)) {
                if (Double.isNaN(offset) || Math.abs(est - offset) > 0.005 * FS) offset = est;   // first value, or a jump (an audio glitch)
                else offset += 0.1 * (est - offset);
            }

            StringBuilder s = new StringBuilder(CHUNK * 3);
            s.append("{\"f\":").append(chunkStart).append(",\"b\":[");
            boolean first = true;
            while (nextBeep * (long) E + offset < micFrame + FS) {   // announce beeps up to 1 s ahead of the audio
                long F = Math.round(nextBeep * (double) E + offset);
                nextBeep++;
                if (F < chunkStart - FS) continue;
                if (!first) s.append(','); s.append(F); first = false;
                synchronized (ringLock) { marks.addLast(F); while (!marks.isEmpty() && marks.peekFirst() < ringEnd - ring.length) marks.pollFirst(); if (F >= 0 && F < SESS_MAX) allMarks.add(F); }
            }
            s.append("],\"d\":\"").append(Base64.encodeToString(bb.array(), 0, got * 2, Base64.NO_WRAP)).append("\"}");
            sink.send(s.toString());
        }
    }

    /** The last `seconds` of mic audio as a 16-bit WAV, with the beep positions (and metaJson) in a LIST/INFO/ICMT chunk, as the Sonar inspector reads it. */
    byte[] wav(int seconds, String metaJson) throws Exception {
        short[] x; long start; List<Long> ms = new ArrayList<>();
        synchronized (ringLock) {
            if (ring == null || ringEnd == 0) return null;
            int n = (int) Math.min((long) seconds * FS, Math.min(ringEnd, (long) ring.length));
            start = ringEnd - n; x = new short[n];
            for (int i = 0; i < n; i++) x[i] = ring[(int) ((start + i) % ring.length)];
            for (long F : marks) if (F >= start && F < ringEnd - 1000) ms.add(F - start);
        }
        JSONObject m = new JSONObject(metaJson == null || metaJson.isEmpty() ? "{}" : metaJson);
        JSONArray arr = new JSONArray(); for (long v : ms) arr.put(v);
        m.put("beepsAtSample", arr); m.put("app", "Breathe"); m.put("micSource", recSourceName); m.put("beepInterval", E); m.put("routes", routes());
        byte[] mb0 = m.toString().getBytes(StandardCharsets.UTF_8), mb = mb0;
        if (mb0.length % 2 == 1) { mb = new byte[mb0.length + 1]; System.arraycopy(mb0, 0, mb, 0, mb0.length); mb[mb0.length] = ' '; }
        int n = x.length, listLen = 4 + 8 + mb.length;
        ByteBuffer b = ByteBuffer.allocate(44 + 2 * n + 8 + listLen).order(ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(b.capacity() - 8).put("WAVE".getBytes(StandardCharsets.US_ASCII));
        b.put("fmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16).putShort((short) 1).putShort((short) 1).putInt(FS).putInt(FS * 2).putShort((short) 2).putShort((short) 16);
        b.put("data".getBytes(StandardCharsets.US_ASCII)).putInt(2 * n);
        for (short v : x) b.putShort(v);
        b.put("LIST".getBytes(StandardCharsets.US_ASCII)).putInt(listLen).put("INFO".getBytes(StandardCharsets.US_ASCII)).put("ICMT".getBytes(StandardCharsets.US_ASCII)).putInt(mb.length).put(mb);
        return b.array();
    }

    private void closeSession() { if (sessOut != null) { try { sessOut.close(); } catch (Exception ignored) { } sessOut = null; } }

    long sessionFrames() { synchronized (ringLock) { return sessFile == null ? 0 : sessFrames; } }

    /** The whole session (from the file, streamed – it can be 10+ minutes) as a 16-bit WAV with every beep position, like wav(). Returns the frames written. */
    long wavAll(String metaJson, OutputStream os) throws Exception { return wavRange(metaJson, os, 0, Long.MAX_VALUE); }

    /** Part of the session: frames [from, from + count) as a WAV (beep positions relative to the part, startFrame = from), so a long session
     *  can be saved in pieces small enough to upload. Returns the frames written. */
    long wavRange(String metaJson, OutputStream os, long from, long count) throws Exception {
        long n; File f; List<Long> ms = new ArrayList<>();
        synchronized (ringLock) {
            if (sessFile == null || sessFrames == 0) return 0;
            if (sessOut != null) sessOut.flush();
            from = Math.max(0, Math.min(from, sessFrames)); n = Math.min(count, sessFrames - from); f = sessFile;
            if (n <= 0) return 0;
            for (long F : allMarks) if (F >= from && F < from + n - 1000) ms.add(F - from);
        }
        JSONObject m = new JSONObject(metaJson == null || metaJson.isEmpty() ? "{}" : metaJson);
        JSONArray arr = new JSONArray(); for (long v : ms) arr.put(v);
        m.put("beepsAtSample", arr); m.put("app", "Breathe"); m.put("micSource", recSourceName); m.put("beepInterval", E); m.put("routes", routes()); m.put("whole", from == 0 && n == sessFrames); m.put("startFrame", from);
        byte[] mb0 = m.toString().getBytes(StandardCharsets.UTF_8), mb = mb0;
        if (mb0.length % 2 == 1) { mb = new byte[mb0.length + 1]; System.arraycopy(mb0, 0, mb, 0, mb0.length); mb[mb0.length] = ' '; }
        long dataLen = 2 * n; int listLen = 4 + 8 + mb.length;
        ByteBuffer h = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
        h.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt((int) (36 + dataLen + 8 + listLen)).put("WAVE".getBytes(StandardCharsets.US_ASCII));
        h.put("fmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16).putShort((short) 1).putShort((short) 1).putInt(FS).putInt(FS * 2).putShort((short) 2).putShort((short) 16);
        h.put("data".getBytes(StandardCharsets.US_ASCII)).putInt((int) dataLen);
        os.write(h.array());
        byte[] cp = new byte[1 << 16]; long left = dataLen;
        try (InputStream in = new FileInputStream(f)) {
            long skip = 2 * from; while (skip > 0) { long k = in.skip(skip); if (k <= 0) break; skip -= k; }
            while (left > 0) { int r = in.read(cp, 0, (int) Math.min(cp.length, left)); if (r < 0) break; os.write(cp, 0, r); left -= r; }
        }
        while (left > 0) { int z = (int) Math.min(cp.length, left); java.util.Arrays.fill(cp, 0, z, (byte) 0); os.write(cp, 0, z); left -= z; }   // never short: the header promised dataLen
        ByteBuffer t = ByteBuffer.allocate(8 + listLen).order(ByteOrder.LITTLE_ENDIAN);
        t.put("LIST".getBytes(StandardCharsets.US_ASCII)).putInt(listLen).put("INFO".getBytes(StandardCharsets.US_ASCII)).put("ICMT".getBytes(StandardCharsets.US_ASCII)).putInt(mb.length).put(mb);
        os.write(t.array());
        return n;
    }

    synchronized void stop() {
        running = false;
        if (writer != null) { try { writer.join(700); } catch (InterruptedException ignored) { } writer = null; }
        if (reader != null) { try { reader.join(700); } catch (InterruptedException ignored) { } reader = null; }
        if (track != null) { try { track.pause(); track.flush(); track.stop(); } catch (Exception ignored) { } track.release(); track = null; }
        if (rec != null) { try { rec.stop(); } catch (Exception ignored) { } rec.release(); rec = null; }
        synchronized (ringLock) { closeSession(); }   // the file stays until the next start, so the whole session can be saved after it ends
    }

    String routes() {
        AudioTrack t = track; AudioRecord r = rec;
        return "beeps → " + name(t != null ? t.getRoutedDevice() : null) + " · mic ← " + name(r != null ? r.getRoutedDevice() : null) + " (" + recSourceName + ")"
                + (reroutes > 0 ? " · re-routed " + reroutes + "× (" + routeNote + ")" : "")
                + (Double.isNaN(offset) ? "" : String.format(java.util.Locale.US, " · delay %.0f ms", offset * 1000.0 / FS));
    }

    private AudioDeviceInfo find(int flag, int type) { for (AudioDeviceInfo d : am.getDevices(flag)) if (d.getType() == type) return d; return null; }
    static String name(AudioDeviceInfo d) {
        if (d == null) return "–";
        switch (d.getType()) {
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER: return "phone speaker";
            case AudioDeviceInfo.TYPE_BUILTIN_MIC: return "phone mic";
            case AudioDeviceInfo.TYPE_BUILTIN_EARPIECE: return "earpiece";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET: return "wired headset";
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES: return "wired headphones";
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP: return "Bluetooth";
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO: return "Bluetooth call mode";
            case AudioDeviceInfo.TYPE_USB_HEADSET: return "USB headset";
            case 26: return "Bluetooth LE headset";   // TYPE_BLE_HEADSET (API 31)
            case 27: return "Bluetooth LE speaker";   // TYPE_BLE_SPEAKER (API 31)
            case 30: return "Bluetooth LE broadcast"; // TYPE_BLE_BROADCAST (API 33)
            default: return "type " + d.getType();
        }
    }
}
