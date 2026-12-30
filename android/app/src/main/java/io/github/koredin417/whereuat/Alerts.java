package io.github.koredin417.whereuat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.SystemClock;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 가족 알림. 위치 공유가 돌고 있는 동안 가족의 마지막 위치를 읽어 도착·출발·배터리 부족·끊김을 이 휴대폰에 알립니다.
 * 서버(worker/family-alerts.js)가 살아 있으면 1분마다 보는 일을 서버에 맡기고 푸시를 기다립니다. 서버가 없거나 멈추면 앱이 직접 봅니다. 로그인 정보와 토큰은 로그에 남기지 않습니다(주소와 오류 글에도 들어 있습니다).
 */
final class Alerts {
    static final int NOTE = 3, SOS = 6, ASK = 5; // 알림 번호(가족 알림, 도와줘. 공유 1, 업데이트 2, 멈춤 4와 겹치지 않게)와 알림 권한 요청 번호
    private static final String TOKEN = "https://securetoken.googleapis.com/v1/token?key="; // 로그인 정보는 여기로만 보냅니다
    private static final String CHANNEL = "family", HELP = "sos", OLD = "alerts"; // HELP: 무음이어도 울리는 "도와줘" 칸, OLD: 진동이 없던 1.15까지의 칸
    private static final long EVERY = 60_000, IDLE = 60 * 60_000 - 30_000, EARLY = 5 * 60_000, VERIFY = 15 * 60_000 - 30_000, FRESH = 5 * 60; // 1분에 한 번만 보고(급한 것이 없으면 귀가 알림 설정만 1시간에 한 번), ID 토큰은 끝나기 5분 전에 다시 받습니다. 30초씩 뺀 것은 위치를 보내려고 깨는 때가 조금 일러도 놓치지 않고 함께 하기 위해서입니다
    private static final int MAX = 32 * 1024;

    private static final ExecutorService bg = Executors.newSingleThreadExecutor(r -> new Thread(r, "alerts")); // 위치 전송과 다른 줄에서 돕니다
    private static final AtomicBoolean busy = new AtomicBoolean();
    private static final Object LOCK = new Object();
    private static volatile long last; // 마지막으로 확인을 시작한 때
    private static volatile long seen; // 그때의 서버 시각
    // 아래 셋은 LOCK을 잡고 씁니다
    private static int gen;            // 설정이 바뀔 때마다 올립니다. 그 전에 시작한 확인의 결과는 버립니다
    private static String idToken;     // 메모리에만 둡니다
    private static long idUntil;
    private static String me = "";    // 내 계정 번호
    private static long verified;      // 서버가 살아 있는지 마지막으로 물은 때. 0이면 바로 묻습니다

    private Alerts() { }

    /** 설정(cfg), 사람별 상태(state), 로그인이 거절됐는지(bad), 알림 권한을 물었는지(asked), 서버에 맡겼는지(srv), 서버에 적은 글(put), 이 휴대폰 번호(dev). */
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("alerts", Context.MODE_PRIVATE); }

    /** 볼 것이 있는지. 설정이 없거나, 로그인이 거절돼 쉬고 있으면 false입니다. */
    private static boolean any(SharedPreferences p) { return p.contains("cfg") && !p.getBoolean("bad", false); }

    /** 가족 알림을 서버가 아니라 이 휴대폰이 직접 보고 있는지. */
    static boolean self(Context c) { SharedPreferences p = prefs(c); return any(p) && !p.getBoolean("srv", false); }

    /** 지금 1분마다 볼 가족 알림이 있는지. 초절전 시간에는 보지 않고, 귀가 알림은 정한 시간대에만 봅니다. */
    static boolean on(Context c) {
        SharedPreferences p = prefs(c);
        if (!any(p) || p.getBoolean("srv", false) || ShareService.quiet(c)) return false;
        AlertConfig cfg = AlertConfig.parse(p.getString("cfg", null));
        return cfg != null && cfg.busy(ServerClock.now());
    }

    /** 웹 화면이 넘긴 설정을 확인해 저장합니다. 올바르지 않거나 켜 둔 알림이 없으면 모두 지웁니다. 알릴 것이 있으면 true. */
    static boolean set(Context c, String json) {
        AlertConfig cfg = AlertConfig.parse(json);
        SharedPreferences p = prefs(c);
        final String old; final boolean had;
        synchronized (LOCK) {
            gen++; idToken = null; verified = 0; // 로그인한 사람이 바뀌었을 수 있습니다
            String store = null, state = null;
            if (cfg != null) try {
                Map<String, AlertRules.State> all = AlertConfig.states(p.getString("state", null));
                AlertRules.prune(all, cfg.people, cfg.places); // 빠진 사람과 장소의 기억은 지웁니다
                store = cfg.json(cfg.rt); state = AlertConfig.json(all);
            } catch (Exception x) { cfg = null; }
            SharedPreferences.Editor e = p.edit().remove("bad"); // 로그인이 거절돼 쉬고 있었다면 다시 해 봅니다
            old = p.getString("cfg", null); had = p.contains("put");
            if (cfg == null) e.remove("cfg").remove("state").remove("srv").remove("put"); else e.putString("cfg", store).putString("state", state);
            e.apply();
        }
        if (cfg != null) last = 0; // 바뀐 설정을 다음에 깰 때 바로 서버에 적습니다
        else if (had) { Context app = c.getApplicationContext(); bg.execute(() -> { try { leave(app, old, TOKEN, ShareService.DB); } catch (Throwable t) { Log.w("WhereUat", "서버에서 지우지 못함: " + t.getClass().getSimpleName()); } }); }
        return cfg != null;
    }

    /** 서버 시각으로 이번 분에 아직 안 봤는지. 분마다 가장 먼저 깨는 때, 곧 내 위치를 보낼 때 함께 보아서 통신 장치를 한 번만 켭니다. */
    static boolean turn(long seen, long now) { return now / EVERY != seen / EVERY; }

    /**
     * 공유 서비스가 위치를 받을 때와 2분마다 부릅니다. 1분에 한 번만 보고, 설정이 없으면 아무것도 하지 않습니다.
     * 여기서 무슨 일이 나도 위치 전송에는 영향을 주지 않습니다.
     */
    static void check(Context c) {
        boolean mine = false;
        try {
            long now = SystemClock.elapsedRealtime();
            long server = ServerClock.now();
            if (last != 0 && !turn(seen, server)) return;
            SharedPreferences p = prefs(c);
            if (!any(p)) return;
            if (ShareService.quiet(c)) { if (!p.getBoolean("muted", false)) p.edit().putBoolean("muted", true).apply(); return; } // 초절전 시간에 생긴 일은 앱을 열어야 보입니다
            if (last != 0 && now - last < (p.getBoolean("srv", false) ? VERIFY : IDLE) && !on(c)) return;
            if (!busy.compareAndSet(false, true)) return;
            mine = true;
            last = now; seen = server;
            Context app = c.getApplicationContext();
            bg.execute(() -> {
                try { run(app, TOKEN, ShareService.DB); }
                catch (Throwable t) { Log.w("WhereUat", "가족 알림 확인 실패: " + t.getClass().getSimpleName()); } // 오류 글은 남기지 않습니다
                finally { busy.set(false); }
            });
            mine = false; // 이제 위의 일이 끝나면서 풉니다
        } catch (Throwable t) {
            if (mine) busy.set(false);
        }
    }

    /** 한 번 확인합니다. 주소는 시험할 때만 바꿉니다. */
    static void run(Context c, String tokenUrl, String db) throws Exception {
        SharedPreferences p = prefs(c);
        int g; String saved, was;
        synchronized (LOCK) { g = gen; saved = p.getString("cfg", null); was = p.getString("state", null); }
        AlertConfig cfg = AlertConfig.parse(saved);
        if (cfg == null || p.getBoolean("bad", false)) return;
        String auth = login(p, g, cfg, tokenUrl);
        if (auth == null || server(c, p, g, cfg, auth, db)) return;

        Map<String, AlertRules.State> all = AlertConfig.states(was);
        AlertRules.prune(all, cfg.people, cfg.places);
        boolean muted = p.getBoolean("muted", false);
        String zones = cfg.json(cfg.rt);
        List<AlertRules.Event> events = new ArrayList<>();
        for (AlertRules.Person who : cfg.people) {
            Answer a = http(db + who.token + ".json?auth=" + URLEncoder.encode(auth, "UTF-8"), null);
            if (a.code == 0) break;      // 인터넷이 끊겼습니다. 다음에 다시 봅니다
            if (a.code != 200) continue; // 이 사람의 위치는 볼 수 없습니다 (공유를 껐거나 가족에서 나감)
            AlertRules.Reading at = AlertConfig.reading(a.body);
            if (at != null) { who.zones.clear(); who.zones.addAll(AlertConfig.zones(a.body)); who.rides.clear(); who.rides.addAll(AlertConfig.rides(a.body)); } // 공유를 잠깐 껐을 때는 알던 것을 둡니다
            AlertRules.Result r = AlertRules.step(all.get(who.id), at, who, cfg.places, ServerClock.now(), cfg.holidays);
            if (r.state != null) all.put(who.id, r.state);
            events.addAll(r.events);
        }
        String state = AlertConfig.json(all);
        synchronized (LOCK) {
            if (g != gen) return; // 그 사이 설정이 바뀌었으면 버립니다
            if (!state.equals(was)) p.edit().putString("state", state).apply();
            if (!zones.equals(cfg.json(cfg.rt))) p.edit().putString("cfg", cfg.json(AlertConfig.parse(p.getString("cfg", null)).rt)).apply(); // 로그인 정보는 방금 바뀌었을 수 있어 저장된 것을 씁니다
            if (muted) p.edit().remove("muted").apply();
        }
        if (muted) return; // 초절전 뒤 첫 확인은 기준만 잡습니다
        for (AlertRules.Event e : events) note(c, e);
    }

    /**
     * 가족의 위치를 내 이름으로 읽을 때 쓰는 ID 토큰. 한 시간쯤 쓰고 다시 받습니다. 받지 못했으면 null.
     * 거절(400, 401, 403)당하면 웹 화면이 설정을 다시 넘겨 줄 때까지 쉽니다. 웹 화면은 앱을 열 때마다 넘겨 줍니다.
     */
    private static String login(SharedPreferences p, int g, AlertConfig cfg, String tokenUrl) throws Exception {
        synchronized (LOCK) {
            if (g != gen) return null;
            if (idToken != null && SystemClock.elapsedRealtime() < idUntil) return idToken;
        }
        long asked = SystemClock.elapsedRealtime();
        Answer a = http(tokenUrl + cfg.key, "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(cfg.rt, "UTF-8"));
        if (a.code == 400 || a.code == 401 || a.code == 403) {
            synchronized (LOCK) { if (g == gen) p.edit().putBoolean("bad", true).apply(); }
            Log.w("WhereUat", "가족 알림: 로그인이 거절됨 " + a.code);
            return null;
        }
        if (a.code != 200) return null;
        JSONObject o = new JSONObject(a.body);
        Object id = o.opt("id_token"), fresh = o.opt("refresh_token");
        long sec = Math.min(o.optLong("expires_in", 0), 24 * 60 * 60);
        if (!(id instanceof String) || ((String) id).isEmpty() || sec <= 0) return null;
        synchronized (LOCK) {
            if (g != gen) return null;
            me = o.optString("user_id"); idToken = (String) id; idUntil = asked + sec * 1000 - EARLY;
            if (fresh instanceof String && !((String) fresh).isEmpty() && !fresh.equals(cfg.rt)) p.edit().putString("cfg", cfg.json((String) fresh)).apply(); // 로그인 정보가 새것으로 바뀌면 그것을 씁니다
        }
        return (String) id;
    }

    private static final class Answer {
        final int code; final String body;
        Answer(int code, String body) { this.code = code; this.body = body; }
    }

    /** form이 있으면 POST({로 시작하면 JSON), 없으면 GET. 인터넷이 끊겼으면 code가 0이고, 200이 아니면 body는 비어 있습니다. */
    private static Answer http(String url, String form) {
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(15_000); h.setReadTimeout(15_000); h.setUseCaches(false);
            h.setInstanceFollowRedirects(false); // 토큰이 든 요청을 다른 곳으로 따라 보내지 않습니다
            if (form != null) {
                h.setRequestMethod("POST"); h.setDoOutput(true);
                h.setRequestProperty("Content-Type", form.startsWith("{") ? "application/json" : "application/x-www-form-urlencoded");
                h.setRequestProperty("Referer", MainActivity.WEB); // 웹 API 열쇠가 우리 사이트에서 온 요청만 받게 묶여 있어도 통하게 합니다
                try (OutputStream o = h.getOutputStream()) { o.write(form.getBytes(StandardCharsets.UTF_8)); }
            }
            int code = h.getResponseCode();
            if (code != 200) return new Answer(code, "");
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) {
                byte[] buf = new byte[8 * 1024];
                for (int n; (n = in.read(buf)) > 0; ) {
                    if (b.size() + n > MAX) return new Answer(-1, ""); // 위치 하나나 토큰이 이렇게 클 수 없습니다
                    b.write(buf, 0, n);
                }
            }
            return new Answer(200, b.toString("UTF-8"));
        } catch (Exception e) { return new Answer(0, ""); } finally { if (h != null) h.disconnect(); }
    }

    /** 이 휴대폰 번호. 한 사람이 휴대폰을 여럿 써도 섞이지 않게 합니다. */
    static String device(Context c) {
        SharedPreferences p = prefs(c);
        synchronized (LOCK) {
            String d = p.getString("dev", "");
            if (d.isEmpty()) p.edit().putString("dev", d = java.util.UUID.randomUUID().toString().replace("-", "")).apply();
            return d;
        }
    }

    /** 푸시를 받을 주소가 바뀌었습니다. 다음 확인 때 서버에 다시 적습니다. */
    static void renew() { synchronized (LOCK) { verified = 0; } last = 0; }

    /**
     * 서버에 맡길 수 있으면 맡기고 true. 서버가 5분 안에 돌았는지를 15분에 한 번 묻고, 그 사이에는 푸시만 기다립니다.
     * 서버가 없거나 멈췄거나 푸시를 받을 수 없으면 false이고, 전처럼 휴대폰이 직접 봅니다. 그때 첫 확인은 기준만 잡습니다(muted).
     */
    private static boolean server(Context c, SharedPreferences p, int g, AlertConfig cfg, String auth, String db) throws Exception {
        boolean was = p.getBoolean("srv", false);
        if (cfg.app.isEmpty()) return was && settle(p, g, false, null);
        String who; long now = SystemClock.elapsedRealtime();
        synchronized (LOCK) {
            if (g != gen) return true;
            if (verified != 0 && now - verified < VERIFY) return was;
            verified = now; who = me;
        }
        if (who.isEmpty()) return settle(p, g, false, null);
        String root = db.substring(0, db.length() - "dev/".length()), q = "auth=" + URLEncoder.encode(auth, "UTF-8");
        Answer beat = http(root + "srv/beat.json?" + q, null);
        if (beat.code == 0 && was) return true; // 인터넷이 끊긴 동안에는 직접 볼 수도 없습니다. 이어지면 푸시가 옵니다
        long at = 0; try { at = Long.parseLong(beat.body.trim()); } catch (NumberFormatException e) { /* 아직 돈 적이 없음 */ }
        if (beat.code != 200 || Math.abs(ServerClock.now() / 1000 - at) > FRESH) return settle(p, g, false, null);
        String push = null;
        try { push = Push.source.token(c, cfg); } catch (Exception e) { Log.w("WhereUat", "푸시 주소를 받지 못함: " + e.getClass().getSimpleName()); }
        if (push == null || push.isEmpty()) return settle(p, g, false, null);
        String mine = root + "watch/" + URLEncoder.encode(who, "UTF-8") + "/" + device(c);
        String body = new JSONObject().put("push", push).put("cfg", cfg.watch()).put("quiet", ShareService.prefs(c).getString("quiet", "")).toString();
        Answer have = http(mine + "/push.json?" + q, null);
        if (have.code == 0 && was) return true;
        if (!body.equals(p.getString("put", null)) || have.code != 200 || !JSONObject.quote(push).equals(have.body.trim())) {
            Answer a = http(mine + ".json?x-http-method-override=PUT&print=silent&" + q, body);
            if (a.code / 100 != 2) return settle(p, g, false, null);
        }
        return settle(p, g, true, body);
    }

    /** 맡겼는지를 적어 두고 그대로 돌려줍니다. 그 사이 설정이 바뀌었으면 이번 확인은 그만둡니다(true). */
    private static boolean settle(SharedPreferences p, int g, boolean on, String body) {
        synchronized (LOCK) {
            if (g != gen) return true;
            if (on) p.edit().putBoolean("srv", true).putString("put", body).putBoolean("muted", true).apply(); else if (p.getBoolean("srv", false)) p.edit().remove("srv").apply();
        }
        return on;
    }

    /** 서버가 보낸 알림. 초절전 시간이거나 공유를 껐거나 휴대폰이 직접 보고 있으면 띄우지 않습니다. */
    static void pushed(Context c, Map<String, String> d) {
        SharedPreferences p = prefs(c);
        String key = d.get("key"), name = d.get("name"), text = d.get("text");
        if (!p.contains("cfg") || key == null || name == null || text == null) return;
        if (key.startsWith("9:")) { // 설정에서 직접 누른 시험 알림은 언제나 띄우고, 닿았다는 것을 화면이 알 수 있게 셉니다
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            String sos = d.get("sos"), who = d.get("who"), tag = "sos:" + (who != null && who.matches("[\\w-]{1,128}") ? who : ""); // 도와줘는 보낸 사람마다 하나. 누구인지 모르면 함께 하나를 씁니다
            if ("1".equals(sos) || "0".equals(sos)) nm.cancel(tag, SOS); // 0은 끝났다는 것. 1이 또 오면 다시 울리게 지우고 새로 띄웁니다
            nm.cancel(key, NOTE); // 떠 있던 것이 조용히 바뀌지 않고 새로 뜨게
            if ("1".equals(sos)) help(c, nm, tag, name, text); else note(c, key, name, text, false);
            p.edit().putInt("got", p.getInt("got", 0) + 1).apply();
            return;
        }
        if (!ShareService.on(c) || ShareService.quiet(c)) return; // 내 로그인이 거절된 동안(bad)에도 서버가 보낸 것은 띄웁니다
        if (!p.getBoolean("srv", false)) renew(); // 직접 보는 중에도 버리지 않습니다. 서버가 살아 있으니 다음 확인 때 다시 맡깁니다. 둘 다 알려도 key가 같아 하나로 보입니다
        note(c, key, name, text, "1".equals(d.get("update")));
    }

    /** 알림을 모두 끄거나 로그아웃했을 때: 서버에 적어 둔 이 휴대폰을 지웁니다. json은 방금까지 쓰던 설정입니다. */
    static void leave(Context c, String json, String tokenUrl, String db) throws Exception {
        AlertConfig cfg = AlertConfig.parse(json);
        if (cfg == null) return;
        Answer a = http(tokenUrl + cfg.key, "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(cfg.rt, "UTF-8"));
        if (a.code != 200 || prefs(c).contains("cfg")) return; // 그 사이 다시 켰으면 그대로 둡니다
        JSONObject o = new JSONObject(a.body);
        http(db.substring(0, db.length() - "dev/".length()) + "watch/" + URLEncoder.encode(o.getString("user_id"), "UTF-8") + "/" + device(c) + ".json?x-http-method-override=DELETE&print=silent&auth=" + URLEncoder.encode(o.getString("id_token"), "UTF-8"), "{}");
    }

    /** 제목은 사람 이름. 같은 사람의 같은 알림(종류, 장소)은 새것이 옛것을 덮고, 누르면 지도를 엽니다. */
    /** 진동하는 "가족 알림" 칸. 만든 칸의 진동은 앱이 바꿀 수 없어 새 칸을 만들고 옛 칸은 지웁니다. 사용자가 꺼 두었거나 조용히 해 둔 것은 이어받습니다. */
    private static NotificationChannel channel(NotificationManager nm) {
        NotificationChannel ch = nm.getNotificationChannel(CHANNEL), old = nm.getNotificationChannel(OLD);
        if (ch == null) {
            ch = new NotificationChannel(CHANNEL, "가족 알림", old == null ? NotificationManager.IMPORTANCE_DEFAULT : old.getImportance());
            ch.setVibrationPattern(new long[]{0, 300, 150, 300}); ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }
        if (old != null) nm.deleteNotificationChannel(OLD);
        return ch;
    }

    /** 휴대폰 설정에서 이 앱의 알림이나 "가족 알림"이 꺼져 있는지. */
    static boolean blocked(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = channel(nm);
        return !nm.areNotificationsEnabled() || ch.getImportance() == NotificationManager.IMPORTANCE_NONE;
    }

    private static void note(Context c, AlertRules.Event e) { note(c, e.key(), e.who.name, e.text(), e.update); }

    private static void note(Context c, String key, String name, String text, boolean update) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (update) { // 도착 예상이 바뀐 것은 떠 있는 알림에서만 고칩니다
            boolean up = false;
            for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications()) up |= key.equals(n.getTag());
            if (!up) return;
        }
        channel(nm);
        nm.notify(key, NOTE, card(c, CHANNEL, name, text).setOnlyAlertOnce(update).build());
    }

    /** 도와줘. 무음이어도 들리게 알람 소리로 울리고 5초쯤 진동합니다. */
    private static void help(Context c, NotificationManager nm, String tag, String name, String text) {
        NotificationChannel ch = new NotificationChannel(HELP, "도와줘", NotificationManager.IMPORTANCE_HIGH);
        ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        ch.setVibrationPattern(new long[]{0, 800, 200, 800, 200, 800, 200, 800, 200, 1000}); ch.enableVibration(true);
        nm.createNotificationChannel(ch); // 이미 있으면 그대로입니다
        nm.notify(tag, SOS, card(c, HELP, name, text).setCategory(Notification.CATEGORY_ALARM).build());
    }

    private static Notification.Builder card(Context c, String channel, String name, String text) {
        PendingIntent open = PendingIntent.getActivity(c, NOTE, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(c, channel).setSmallIcon(R.drawable.notif).setColor(0xFF4FDCA6).setAutoCancel(true).setShowWhen(true).setContentTitle(name).setContentText(text).setContentIntent(open);
    }
}
