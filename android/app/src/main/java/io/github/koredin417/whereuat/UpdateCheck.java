package io.github.koredin417.whereuat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.DigestOutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** 사이트에 올려 둔 버전 파일(version.json)을 읽고 설치 파일을 받습니다. 화면이나 설치와 무관한 부분만 둡니다. */
final class UpdateCheck {
    final long code;
    final String name, sha256;

    private UpdateCheck(long code, String name, String sha256) { this.code = code; this.name = name; this.sha256 = sha256; }

    static UpdateCheck parse(String json) throws IOException {
        try {
            JSONObject o = new JSONObject(json);
            long code = o.getLong("versionCode");
            String name = o.getString("versionName"), sha = o.getString("sha256");
            if (code <= 0 || !sha.matches("[0-9a-f]{64}")) throw new IOException("버전 파일 내용이 올바르지 않습니다");
            return new UpdateCheck(code, name, sha);
        } catch (JSONException e) { throw new IOException("버전 파일을 읽지 못했습니다", e); }
    }

    boolean newerThan(long installed) { return code > installed; }

    /** 시계가 뒤로 가도 다시 확인합니다. */
    static boolean due(long now, long last, long every) { return now - last >= every || last > now; }

    static UpdateCheck fetch(String base) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        get(base + "version.json", b, 64 * 1024);
        return parse(b.toString("UTF-8"));
    }

    /** 받은 파일이 버전 파일에 적힌 것과 다르면 지우고 실패합니다. 사이트에서 두 파일이 잠깐 어긋날 수 있습니다. */
    void download(String base, File out, long maxBytes) throws IOException {
        try {
            MessageDigest d = MessageDigest.getInstance("SHA-256");
            try (OutputStream o = new DigestOutputStream(new FileOutputStream(out), d)) { get(base + "WhereUat.apk", o, maxBytes); }
            StringBuilder hex = new StringBuilder();
            for (byte x : d.digest()) hex.append(String.format("%02x", x));
            if (!hex.toString().equals(sha256)) throw new IOException("받은 파일이 버전 파일과 다릅니다");
        } catch (NoSuchAlgorithmException e) {
            out.delete(); throw new IOException(e);
        } catch (IOException | RuntimeException e) {
            out.delete(); throw e;
        }
    }

    private static void get(String url, OutputStream to, long maxBytes) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setConnectTimeout(15_000); h.setReadTimeout(30_000); h.setUseCaches(false);
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            try (InputStream in = h.getInputStream()) {
                byte[] buf = new byte[16 * 1024];
                long total = 0;
                for (int n; (n = in.read(buf)) > 0; ) {
                    if ((total += n) > maxBytes) throw new IOException("파일이 너무 큽니다");
                    to.write(buf, 0, n);
                }
            }
        } finally { h.disconnect(); }
    }
}
