package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.os.SystemClock;

import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowSystemClock;

import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 가족 확인을 서버에 맡기고, 서버가 멈추면 다시 직접 보는 부분. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class PushTest {
    private static final String DAD = "0123456789abcdef0123456789abcdef01234567", RT = "refresh-token-of-me";
    private static final String CFG = "{\"key\":\"AIzaSy-test_key_0123456789abcdefghijklm\",\"rt\":\"" + RT + "\",\"app\":\"1:123456789012:android:0123456789abcdef\",\"project\":\"demo-app\","
            + "\"people\":[{\"id\":\"u1\",\"name\":\"아빠\",\"token\":\"" + DAD + "\",\"arrive\":[\"p1\"]}],\"places\":[{\"id\":\"p1\",\"name\":\"집\",\"lat\":37.5,\"lon\":127.0,\"r\":150}]}";
    private final Application c = RuntimeEnvironment.getApplication();
    private final Push.Source real = Push.source;
    private AlertsTest.Net net;

    @Before public void setUp() throws Exception {
        net = new AlertsTest.Net();
        ServerClock.offset = System.currentTimeMillis() - SystemClock.elapsedRealtime();
        ShareService.prefs(c).edit().putString("token", DAD).putBoolean("on", true).apply();
        Push.source = (x, cfg) -> "PUSH-1";
        net.put("/token", 200, "{\"id_token\":\"ID1\",\"expires_in\":\"3600\",\"refresh_token\":\"" + RT + "\",\"user_id\":\"me\"}");
        net.put("/dev/" + DAD + ".json", 200, at(900));
        beat(20);
        String d = Alerts.device(c);
        net.put("/watch/me/" + d + ".json", 200, "");
        net.put("/watch/me/" + d + "/push.json", 200, "\"PUSH-1\"");
        Alerts.set(c, CFG);
    }
    @After public void tearDown() throws Exception { Push.source = real; ServerClock.offset = ServerClock.NONE; net.close(); }

    private static String at(double m) { return "{\"lat\":" + (37.5 + m / 111194.93) + ",\"lon\":127.0,\"acc\":20,\"tst\":" + System.currentTimeMillis() / 1000 + ",\"batt\":50}"; }
    private void beat(long ago) { net.put("/srv/beat.json", 200, "" + (ServerClock.now() / 1000 - ago)); }
    private void look() throws Exception { net.seen.clear(); Alerts.run(c, net.base() + "token?key=", net.base() + "dev/"); }
    private long asked(String part) { return net.seen.stream().filter(s -> s.contains(part)).count(); }
    private void pass(int min) { ShadowSystemClock.advanceBy(Duration.ofMinutes(min)); }
    private List<Notification> notes() { return shadowOf(c.getSystemService(NotificationManager.class)).getAllNotifications(); }
    private static Map<String, String> arrival() { Map<String, String> m = new HashMap<>(); m.put("key", "0:u1:p1"); m.put("name", "아빠"); m.put("text", "집에 도착했어요"); m.put("update", ""); return m; }

    @Test public void serverAlive_takesOver_andPhoneStopsReadingFamily() throws Exception {
        assertTrue(Alerts.on(c));
        look();
        assertEquals("가족 위치를 읽지 않는다", 0, asked("GET /dev/"));
        assertFalse("1분마다 깨지 않는다", Alerts.on(c));
        String put = net.seen.stream().filter(s -> s.startsWith("POST /watch/me/")).findFirst().get();
        assertTrue(put.contains("x-http-method-override=PUT"));
        JSONObject o = new JSONObject(put.substring(put.indexOf("\r\n\r\n") + 4));
        assertEquals("PUSH-1", o.getString("push"));
        assertEquals("아빠", new JSONObject(o.getString("cfg")).getJSONArray("people").getJSONObject(0).getString("name"));
        assertFalse("로그인 정보는 서버로 가지 않는다", put.contains(RT) || put.contains("AIzaSy"));
    }

    @Test public void serverAlive_isAskedEveryFifteenMinutes_andNothingIsSentAgain() throws Exception {
        look(); pass(10); look();
        assertEquals(0, net.seen.size());
        pass(6); beat(20); look();
        assertEquals(1, asked("/srv/beat")); assertEquals(0, asked("POST /watch")); assertEquals(0, asked("GET /dev/"));
    }

    @Test public void serverIsAskedWithTheFifteenMinuteBeat_evenIfItWakesALittleEarly() throws Exception { // 놓치면 통신 장치를 따로 한 번 더 켜게 됩니다
        look(); ShadowSystemClock.advanceBy(Duration.ofMillis(15 * 60_000 - 800)); beat(20); look();
        assertEquals(1, asked("/srv/beat"));
    }

    @Test public void wrongPhoneClock_doesNotSayThreeHours() throws Exception { // 휴대폰이 직접 보는 중에 휴대폰 시계가 네 시간 빨라졌을 때
        Alerts.set(c, CFG.replace("\"arrive\":[\"p1\"]", "\"arrive\":[],\"stale\":true"));
        beat(600); look();
        ServerClock.offset -= 4 * 60 * 60_000L; beat(600);
        net.put("/dev/" + DAD + ".json", 200, "{\"lat\":37.6,\"lon\":127.0,\"acc\":20,\"tst\":" + ServerClock.now() / 1000 + ",\"batt\":50}");
        look();
        assertEquals("방금 온 위치", 0, notes().size());
        pass(200); beat(600); look();
        assertEquals("정말 세 시간 넘게", 1, notes().size());
    }

    @Test public void push_isShownEvenAfterMyLoginWasRefused() throws Exception { // 서버는 내 로그인 없이도 보냅니다. 버리면 앱을 열 때까지 모든 알림이 조용히 사라집니다
        look(); Alerts.prefs(c).edit().putBoolean("bad", true).apply();
        Alerts.pushed(c, arrival());
        assertEquals(1, notes().size());
    }

    @Test public void serverStopped_phoneLooksAgain_andFirstLookOnlyRemembers() throws Exception {
        look(); pass(16); beat(900);
        net.put("/dev/" + DAD + ".json", 200, at(10));
        look();
        assertTrue(Alerts.on(c)); assertEquals(1, asked("GET /dev/")); assertTrue(notes().isEmpty());
        net.put("/dev/" + DAD + ".json", 200, at(900).replace("\"tst\":", "\"tst\":1")); look();
        net.put("/dev/" + DAD + ".json", 200, at(10).replace("\"tst\":", "\"tst\":2")); look();
        assertEquals("집에 도착했어요", notes().get(0).extras.getString(Notification.EXTRA_TEXT));
    }

    @Test public void noServer_worksAsBefore() throws Exception {
        net.put("/srv/beat.json", 401, "");
        look();
        assertEquals(1, asked("GET /dev/")); assertEquals(0, asked("POST /watch")); assertTrue(Alerts.on(c));
        look();
        assertEquals("없는 서버를 1분마다 찾지 않는다", 0, asked("/srv/beat"));
    }

    @Test public void cannotGetPushAddress_worksAsBefore() throws Exception {
        Push.source = (x, cfg) -> { throw new java.io.IOException("SERVICE_NOT_AVAILABLE"); };
        look();
        assertEquals(1, asked("GET /dev/")); assertTrue(Alerts.on(c));
    }

    @Test public void withoutAppNumber_serverIsNeverAsked() throws Exception {
        Alerts.set(c, CFG.replace("1:123456789012:android:0123456789abcdef", ""));
        look();
        assertEquals(0, asked("/srv/beat")); assertEquals(1, asked("GET /dev/"));
    }

    @Test public void changedSettingsOrAddress_areSentAtOnce() throws Exception {
        look();
        Alerts.set(c, CFG.replace("집", "회사")); look();
        assertEquals(1, asked("POST /watch"));
        Alerts.set(c, CFG.replace("집", "회사")); look(); // 앱을 열 때마다 같은 설정이 옵니다
        assertEquals(0, asked("POST /watch"));
        net.put("/watch/me/" + Alerts.device(c) + "/push.json", 200, "null"); // 서버가 지웠습니다
        pass(16); beat(20); look();
        assertEquals(1, asked("POST /watch"));
    }

    @Test public void offline_keepsWaitingForPush() throws Exception {
        look(); pass(16); net.close();
        Alerts.run(c, net.base() + "token?key=", net.base() + "dev/");
        assertFalse(Alerts.on(c));
    }

    @Test public void push_showsTheNotification() throws Exception {
        look(); Alerts.pushed(c, arrival());
        assertEquals(1, notes().size());
        assertEquals("아빠", notes().get(0).extras.getString(Notification.EXTRA_TITLE));
        assertEquals("집에 도착했어요", notes().get(0).extras.getString(Notification.EXTRA_TEXT));
    }

    @Test public void push_isIgnoredInQuietHours_whenSharingIsOff_orWhenAlertsAreOff() throws Exception {
        look();
        ShareService.prefs(c).edit().putBoolean("on", false).apply(); Alerts.pushed(c, arrival());
        String now = new java.text.SimpleDateFormat("HH", java.util.Locale.US).format(new java.util.Date(ServerClock.now()));
        int h = Integer.parseInt(now);
        ShareService.prefs(c).edit().putBoolean("on", true).putString("quiet", String.format("%02d:00-%02d:00", h, (h + 2) % 24)).apply(); Alerts.pushed(c, arrival());
        assertTrue(notes().isEmpty());
        ShareService.prefs(c).edit().putString("quiet", "").apply(); Alerts.set(c, ""); Alerts.pushed(c, arrival());
        assertTrue(notes().isEmpty());
    }

    @Test public void push_isShownEvenIfThePhoneThinksItLooksItself_andAsksTheServerAgain() throws Exception {
        look(); beat(600); pass(16); look(); // 서버가 멈춘 줄 알고 직접 보는 중
        assertTrue(Alerts.on(c)); beat(20);
        Alerts.pushed(c, arrival());
        assertEquals("서버가 보낸 것을 버리지 않는다", 1, notes().size());
        look(); assertEquals("15분을 기다리지 않고 다시 묻는다", 1, asked("GET /srv/beat")); assertFalse(Alerts.on(c));
    }

    @Test public void testPush_alwaysShows_andIsCounted() throws Exception {
        look(); Map<String, String> m = arrival(); m.put("key", "9:test:");
        int h = Integer.parseInt(new java.text.SimpleDateFormat("HH", java.util.Locale.US).format(new java.util.Date(ServerClock.now())));
        ShareService.prefs(c).edit().putBoolean("on", false).putString("quiet", String.format("%02d:00-%02d:00", h, (h + 2) % 24)).apply();
        Alerts.pushed(c, m); assertEquals("직접 누른 것이므로 초절전 시간에도 띄운다", 1, notes().size());
        Alerts.pushed(c, m); assertEquals("화면이 닿은 것을 알 수 있다", 2, Alerts.prefs(c).getInt("got", 0));
        assertFalse(Alerts.blocked(c));
        shadowOf(c.getSystemService(NotificationManager.class)).setNotificationsEnabled(false);
        assertTrue("알림이 꺼져 있음을 알 수 있다", Alerts.blocked(c));
    }

    // ---------- 도와줘
    private static Map<String, String> sos(String on, String who, String text) { Map<String, String> m = new HashMap<>(); m.put("key", "9:sos:" + System.nanoTime()); m.put("name", "엄마"); m.put("text", text); m.put("update", ""); m.put("sos", on); if (who != null) m.put("who", who); return m; }
    private List<Notification> urgent() { return notes().stream().filter(n -> "sos".equals(n.getChannelId())).collect(java.util.stream.Collectors.toList()); }
    private static String text(Notification n) { return n.extras.getString(Notification.EXTRA_TEXT); }

    @Test public void sos_isLoud_onItsOwnChannel_evenInQuietHours() throws Exception {
        look();
        int h = Integer.parseInt(new java.text.SimpleDateFormat("HH", java.util.Locale.US).format(new java.util.Date(ServerClock.now())));
        ShareService.prefs(c).edit().putBoolean("on", false).putString("quiet", String.format("%02d:00-%02d:00", h, (h + 2) % 24)).apply();
        Alerts.pushed(c, sos("1", "u2", "<b>도와줘</b>"));
        assertEquals(1, notes().size()); assertEquals(1, urgent().size());
        Notification n = urgent().get(0);
        assertEquals("엄마", n.extras.getString(Notification.EXTRA_TITLE)); assertEquals("받은 글 그대로", "<b>도와줘</b>", text(n));
        assertEquals(Notification.CATEGORY_ALARM, n.category);
        assertEquals(MainActivity.class.getName(), shadowOf(n.contentIntent).getSavedIntent().getComponent().getClassName());
        android.app.NotificationChannel ch = c.getSystemService(NotificationManager.class).getNotificationChannel("sos");
        assertEquals("도와줘", ch.getName().toString()); assertEquals(NotificationManager.IMPORTANCE_HIGH, ch.getImportance());
        assertEquals(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_ALARM), ch.getSound());
        assertEquals("무음이어도 들리게", android.media.AudioAttributes.USAGE_ALARM, ch.getAudioAttributes().getUsage());
        assertTrue(ch.shouldVibrate()); assertEquals(5000, java.util.Arrays.stream(ch.getVibrationPattern()).sum());
        assertEquals("화면이 닿은 것을 알 수 있다", 1, Alerts.prefs(c).getInt("got", 0));
    }

    @Test public void sos_staysWhenOtherAlertsCome_andIsOnePerSender() throws Exception {
        look();
        Alerts.pushed(c, sos("1", "u1", "도와줘")); Alerts.pushed(c, arrival());
        Map<String, String> say = arrival(); say.put("key", "9:say:1"); Alerts.pushed(c, say);
        assertEquals(3, notes().size()); assertEquals("도와줘", text(urgent().get(0)));
        Alerts.pushed(c, sos("1", "u2", "나도"));
        assertEquals("보낸 사람마다", 2, urgent().size());
        Alerts.pushed(c, sos("1", "u1", "빨리"));
        assertEquals("같은 사람은 새것 하나", 2, urgent().size()); assertTrue(urgent().stream().anyMatch(n -> "빨리".equals(text(n))));
    }

    @Test public void sosOver_removesOnlyThatSenders_andTellsQuietly() throws Exception {
        look();
        Alerts.pushed(c, sos("1", "u1", "도와줘")); Alerts.pushed(c, sos("1", "u2", "나도"));
        Alerts.pushed(c, sos("0", "u1", "이제 괜찮아"));
        assertEquals(1, urgent().size()); assertEquals("나도", text(urgent().get(0)));
        assertEquals(1, notes().stream().filter(n -> "family".equals(n.getChannelId()) && "이제 괜찮아".equals(text(n))).count());
        assertEquals(3, Alerts.prefs(c).getInt("got", 0));
    }

    @Test public void sos_withoutAUsableSender_sharesOne() throws Exception {
        look();
        for (String who : new String[]{null, "", "a b", "../x", "가", "x".repeat(129)}) { Alerts.pushed(c, sos("1", who, "도와줘")); assertEquals("" + who, 1, urgent().size()); }
        Alerts.pushed(c, sos("1", "u2", "나도")); assertEquals(2, urgent().size());
        Alerts.pushed(c, sos("0", null, "이제 괜찮아"));
        assertEquals(1, urgent().size()); assertEquals("나도", text(urgent().get(0)));
    }

    @Test public void otherSosValues_areOrdinary() throws Exception {
        look(); Alerts.pushed(c, sos("", "u1", "안녕")); Alerts.pushed(c, sos("true", "u1", "안녕"));
        assertEquals(2, notes().size()); assertEquals(0, urgent().size());
    }

    @Test public void familyAlerts_vibrate_evenAfterUpdating_butStayOffIfTurnedOff() throws Exception {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new android.app.NotificationChannel("alerts", "가족 알림", NotificationManager.IMPORTANCE_DEFAULT)); // 1.15까지의 칸: 한번 만들면 진동을 바꿀 수 없습니다
        look(); Alerts.pushed(c, arrival());
        android.app.NotificationChannel ch = nm.getNotificationChannel(notes().get(0).getChannelId());
        assertTrue(ch.shouldVibrate()); assertEquals("옛 칸은 지운다", 1, nm.getNotificationChannels().stream().filter(x -> "가족 알림".contentEquals(x.getName())).count());
        nm.deleteNotificationChannel(ch.getId()); nm.createNotificationChannel(new android.app.NotificationChannel("alerts", "가족 알림", NotificationManager.IMPORTANCE_NONE));
        assertTrue("꺼 둔 것은 업데이트 뒤에도 꺼져 있다", Alerts.blocked(c));
    }

    @Test public void turnedOff_removesMeFromTheServer() throws Exception {
        look(); Alerts.prefs(c).edit().remove("cfg").apply(); net.seen.clear();
        Alerts.leave(c, CFG, net.base() + "token?key=", net.base() + "dev/");
        assertEquals(1, asked("x-http-method-override=DELETE"));
    }
}
