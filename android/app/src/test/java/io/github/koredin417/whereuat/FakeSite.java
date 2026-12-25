package io.github.koredin417.whereuat;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;

/** 정해 둔 경로에만 답하는 아주 작은 웹 서버. */
final class FakeSite implements AutoCloseable {
    private final ServerSocket server = new ServerSocket(0);
    private final Map<String, Object[]> pages = new HashMap<>();

    FakeSite() throws IOException {
        Thread t = new Thread(() -> {
            while (!server.isClosed()) try (Socket s = server.accept()) { answer(s); } catch (IOException e) { /* 닫힘 */ }
        });
        t.setDaemon(true);
        t.start();
    }

    void put(String path, int status, byte[] body) { synchronized (pages) { pages.put(path, new Object[]{status, body}); } }
    String base() { return "http://127.0.0.1:" + server.getLocalPort() + "/apk/"; }

    private void answer(Socket s) throws IOException {
        InputStream in = s.getInputStream();
        StringBuilder head = new StringBuilder();
        for (int c; head.indexOf("\r\n\r\n") < 0 && (c = in.read()) >= 0; ) head.append((char) c);
        String path = head.toString().split(" ")[1].split("\\?")[0];
        Object[] page;
        synchronized (pages) { page = pages.get(path); }
        int status = page == null ? 404 : (Integer) page[0];
        byte[] body = page == null ? "Not Found".getBytes(StandardCharsets.UTF_8) : (byte[]) page[1];
        OutputStream o = s.getOutputStream();
        o.write(("HTTP/1.1 " + status + " X\r\nContent-Length: " + body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        o.write(body);
        o.flush();
    }

    @Override public void close() throws IOException { server.close(); }

    static String versionJson(long code, String name, String sha) {
        return "{\"versionCode\":" + code + ",\"versionName\":\"" + name + "\",\"sha256\":\"" + sha + "\"}";
    }

    static String sha(byte[] b) throws Exception {
        StringBuilder s = new StringBuilder();
        for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format("%02x", x));
        return s.toString();
    }

    /** 버전 파일과 그에 맞는 설치 파일을 함께 올립니다. */
    void publish(long code, String name, byte[] apk) throws Exception {
        put("/apk/WhereUat.apk", 200, apk);
        put("/apk/version.json", 200, versionJson(code, name, sha(apk)).getBytes(StandardCharsets.UTF_8));
    }
}
