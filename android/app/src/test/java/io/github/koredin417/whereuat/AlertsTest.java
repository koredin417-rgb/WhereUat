package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Intent;
import android.os.Looper;
import android.os.SystemClock;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowLog;
import org.robolectric.shadows.ShadowSystemClock;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 가족 알림: 웹 화면이 넘긴 설정을 확인해 받아 두고, 가족의 위치를 읽어 알리는 부분. 언제 알리는지는 AlertRulesTest가 봅니다. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class AlertsTest {
    private static final String KEY = "AIzaSy-test_key_0123456789abcdefghijklm", RT = "refresh-token-of-me";
    private static final String DAD = "0123456789abcdef0123456789abcdef01234567", MOM = "89abcdef0123456789abcdef0123456789abcdef";
    private static final String HOME = "{\"id\":\"p1\",\"name\":\"집\",\"lat\":37.5,\"lon\":127.0,\"r\":150}";
    private final Application c = RuntimeEnvironment.getApplication();
    private Net net;

    @Before public void setUp() throws Exception {
        ShareService.prefs(c).edit().putLong("upAt", System.currentTimeMillis()).apply(); // 새 버전 확인은 여기서 보지 않습니다
        net = new Net();
    }
    @After public void tearDown() throws Exception { net.close(); }

    private static String person(String id, String name, String token, String rules) { return "{\"id\":\"" + id + "\",\"name\":\"" + name + "\",\"token\":\"" + token + "\"," + rules + "}"; }
    private static String settings(String people, String places) { return "{\"key\":\"" + KEY + "\",\"rt\":\"" + RT + "\",\"people\":[" + people + "],\"places\":[" + places + "]}"; }
    private static final String WATCH_DAD = settings(person("u1", "아빠", DAD, "\"arrive\":[\"p1\"],\"leave\":[\"p1\"],\"batt\":true,\"stale\":false"), HOME);

    private MainActivity open() { return Robolectric.buildActivity(MainActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get(); }
    private WebBridge bridge(MainActivity a) { return (WebBridge) shadowOf(a.web).getJavascriptInterface("WhereUatApp"); }
    private static void settle() { shadowOf(Looper.getMainLooper()).idle(); }
    private AlertConfig stored() { return AlertConfig.parse(Alerts.prefs(c).getString("cfg", null)); }
    private void look() throws Exception { Alerts.run(c, net.base() + "token?key=", net.base() + "dev/"); }
    private List<Notification> notes() { return shadowOf(c.getSystemService(NotificationManager.class)).getAllNotifications(); }
    private static long nowSec() { return System.currentTimeMillis() / 1000; }
    /** 집에서 북쪽으로 m미터 떨어진 위치. */
    private static String location(double m, long tst, String batt) { return "{\"lat\":" + (37.5 + m / 111194.93) + ",\"lon\":127.0,\"acc\":20,\"tst\":" + tst + ",\"batt\":" + batt + ",\"by\":\"app\"}"; }
    /** 로그인 정보와 토큰은 로그에 남기지 않습니다. */
    private static void assertNoSecretsInLog() {
        for (ShadowLog.LogItem l : ShadowLog.getLogs()) {
            String s = l.msg + " " + l.throwable;
            assertFalse(s, s.contains(RT) || s.contains("ID.TOKEN") || s.contains(KEY) || s.contains(DAD));
        }
    }
    private void login() { net.put("/token", 200, "{\"id_token\":\"ID.TOKEN-1\",\"expires_in\":\"3600\",\"refresh_token\":\"" + RT + "\",\"user_id\":\"me\"}"); }

    // ---------- 웹 화면이 넘긴 설정은 확인해서 쓸 수 있는 것만 받는다
    @Test public void settings_keepOnlyPeopleAndPlacesThatAreValid() {
        String longName = new String(new char[60]).replace('\0', '가');
        AlertConfig cfg = AlertConfig.parse(settings(
                person("u1", longName, DAD, "\"arrive\":[\"p1\",\"nowhere\"],\"leave\":[],\"batt\":false,\"stale\":false") + ","
                        + person("u2", "열쇠가 이상함", "../../users", "\"batt\":true") + ","
                        + person("u3", "켠 알림이 없음", MOM, "\"arrive\":[\"nowhere\"],\"batt\":false,\"stale\":false") + ","
                        + person("u4", "엄마", MOM, "\"stale\":true"),
                HOME + ",{\"id\":\"p2\",\"name\":\"작은 곳\",\"lat\":37.6,\"lon\":127.1,\"r\":5},{\"id\":\"p3\",\"name\":\"큰 곳\",\"lat\":37.7,\"lon\":127.2,\"r\":99999},"
                        + "{\"id\":\"p4\",\"name\":\"지구 밖\",\"lat\":137.5,\"lon\":127.0,\"r\":150},{\"id\":\"p5\",\"name\":\"좌표 없음\"}"));
        assertEquals(2, cfg.people.size());
        assertEquals("u1", cfg.people.get(0).id);
        assertEquals(40, cfg.people.get(0).name.length()); // 이름은 40자까지
        assertEquals(Collections.singleton("p1"), cfg.people.get(0).arrive); // 없는 장소는 뺍니다
        assertEquals("u4", cfg.people.get(1).id);
        assertEquals(3, cfg.places.size());
        assertEquals(150, cfg.places.get(0).r, 0);
        assertEquals(50, cfg.places.get(1).r, 0);   // 반경은 50m부터
        assertEquals(2000, cfg.places.get(2).r, 0); // 2000m까지
    }

    @Test public void settings_keepAtMostTwentyPeopleAndPlaces() {
        StringBuilder people = new StringBuilder(), places = new StringBuilder();
        for (int i = 0; i < 30; i++) {
            people.append(i == 0 ? "" : ",").append(person("u" + i, "가족" + i, DAD, "\"batt\":true"));
            places.append(i == 0 ? "" : ",").append("{\"id\":\"p" + i + "\",\"name\":\"곳\",\"lat\":37.5,\"lon\":127.0,\"r\":150}");
        }
        AlertConfig cfg = AlertConfig.parse(settings(people.toString(), places.toString()));
        assertEquals(20, cfg.people.size());
        assertEquals(20, cfg.places.size());
    }

    @Test public void settings_areRefusedWhenBrokenOrNothingIsTurnedOn() {
        assertNull(AlertConfig.parse(""));
        assertNull(AlertConfig.parse("{not json"));
        assertNull(AlertConfig.parse(WATCH_DAD.replace(KEY, "short")));
        assertNull(AlertConfig.parse(WATCH_DAD.replace(KEY, KEY + "&x=1")));
        assertNull(AlertConfig.parse(WATCH_DAD.replace(RT, "")));
        assertNull(AlertConfig.parse(settings("", HOME)));
        assertNull(AlertConfig.parse(settings(person("u1", "아빠", DAD, "\"arrive\":[],\"leave\":[],\"batt\":false,\"stale\":false"), HOME)));
        assertNotNull(AlertConfig.parse(WATCH_DAD));
    }

    // ---------- 초절전 시간과 귀가 알림
    private static String clock(long ms) { return new java.text.SimpleDateFormat("HH:mm", java.util.Locale.US).format(new java.util.Date(ms)); }
    private static String around() { long n = System.currentTimeMillis(); return clock(n - 3600_000) + "-" + clock(n + 3600_000); }
    private static String later() { long n = System.currentTimeMillis(); return clock(n + 5 * 3600_000) + "-" + clock(n + 6 * 3600_000); }
    private static String zone(String hours) { return "{\"on\":true,\"lat\":37.5,\"lon\":127.0,\"r\":1000,\"hours\":\"" + hours + "\",\"wk\":false,\"hol\":false}"; }
    private static String leaving(String hours) { return zone(hours).replace("{", "{\"id\":\"z2\",\"name\":\"회사\",\"leave\":true,"); }
    private static String withPlans(String location, String plans) { return location.replace("}", ",\"plans\":[" + plans + "]}"); }
    private static String withZone(String location, String zone) { return location.replace("}", ",\"home\":" + zone + "}"); }

    @Test public void quietHours_nothingIsAsked_andWhatHappenedIsNotToldLater() throws Exception {
        assertTrue(Alerts.set(c, WATCH_DAD)); login();
        net.put("/dev/" + DAD + ".json", 200, location(3000, nowSec() - 60, "80")); look();
        ShareService.prefs(c).edit().putString("quiet", around()).apply();
        assertFalse(Alerts.on(c));
        int asked = net.seen.size();
        ShadowSystemClock.advanceBy(Duration.ofHours(2)); Alerts.check(c); Thread.sleep(200);
        assertEquals("초절전 시간에는 묻지도 않는다", asked, net.seen.size());
        ShareService.prefs(c).edit().remove("quiet").apply();
        net.put("/dev/" + DAD + ".json", 200, location(20, nowSec(), "10")); look();
        assertEquals("그동안의 도착과 배터리는 나중에도 알리지 않는다", 0, notes().size());
        net.put("/dev/" + DAD + ".json", 200, location(3000, nowSec() + 60, "10")); look();
        assertEquals("그 뒤의 일은 다시 알린다", 1, notes().size());
    }

    @Test public void homeAlert_comesFromTheZoneOnTheServer() throws Exception {
        assertTrue(Alerts.set(c, settings(person("u1", "엄마", MOM, "\"home\":true"), ""))); login();
        assertFalse("구역을 아직 모르면 자주 보지 않는다", Alerts.on(c));
        net.put("/dev/" + MOM + ".json", 200, withZone(location(5000, nowSec() - 60, "80"), zone(around()))); look();
        assertTrue("정한 시간대에는 1분마다 본다", Alerts.on(c));
        net.put("/dev/" + MOM + ".json", 200, withZone(location(400, nowSec(), "80"), zone(around()))); look(); look();
        assertEquals(1, notes().size());
        assertEquals("엄마", notes().get(0).extras.getString(Notification.EXTRA_TITLE));
        assertEquals("집에 거의 다 왔어요", notes().get(0).extras.getString(Notification.EXTRA_TEXT));
        net.put("/dev/" + MOM + ".json", 200, withZone(location(400, nowSec(), "80"), zone(later()))); look();
        assertFalse("시간대 밖에서는 자주 보지 않는다", Alerts.on(c));
        net.put("/dev/" + MOM + ".json", 200, location(400, nowSec(), "80")); look();
        assertTrue("본인이 끄면 구역도 잊는다", stored().people.get(0).zones.isEmpty());
    }

    @Test public void leavingAlert_comesFromThePlansOnTheServer() throws Exception {
        assertTrue(Alerts.set(c, settings(person("u1", "엄마", MOM, "\"home\":true"), ""))); login();
        String plans = zone(around()).replace("37.5", "35.0") + "," + leaving(around());
        net.put("/dev/" + MOM + ".json", 200, withPlans(location(10, nowSec() - 60, "80"), plans)); look();
        net.put("/dev/" + MOM + ".json", 200, withPlans(location(5000, nowSec(), "80"), plans)); look(); look();
        assertEquals(1, notes().size());
        assertEquals("회사에서 퇴근합니다", notes().get(0).extras.getString(Notification.EXTRA_TEXT));
    }

    @Test public void rideAlert_comesFromTheServer_andItsHoursKeepTheAppWatching() throws Exception {
        assertTrue(Alerts.set(c, settings(person("u1", "엄마", MOM, "\"home\":true,\"rides\":[{\"on\":true,\"id\":\"r1\",\"hours\":\"" + around() + "\"}]"), ""))); login();
        assertTrue("탑승 시간대에는 1분마다 본다", Alerts.on(c));
        String first = location(10, nowSec() - 60, "80"), rides = ",\"rides\":[{\"on\":true,\"id\":\"r1\",\"hours\":\"" + around() + "\"}]}";
        net.put("/dev/" + MOM + ".json", 200, first.substring(0, first.length() - 1) + rides); look();
        String ride = ",\"ride\":{\"at\":" + (nowSec() - 30) + ",\"n\":\"3100번 버스\",\"ok\":true,\"eta\":" + (nowSec() + 1800) + "}" + rides;
        net.put("/dev/" + MOM + ".json", 200, first.substring(0, first.length() - 1) + ride); look(); look();
        assertEquals(1, notes().size());
        assertTrue(notes().get(0).extras.getString(Notification.EXTRA_TEXT).startsWith("3100번 버스 탔어요 · "));
        assertEquals(1, stored().people.get(0).rides.size());
        assertTrue(Alerts.set(c, settings(person("u1", "엄마", MOM, "\"home\":true"), "")));
        assertFalse(Alerts.on(c));
    }

    @Test public void rides_fromThePageAreStored_andNonsenseClearsThem() {
        MainActivity a = open();
        String j = "{\"api\":\"https://example.com/\",\"hol\":[],\"rides\":[{\"on\":true,\"id\":\"r1\",\"hours\":\"06:00-10:00\",\"legs\":[{\"n\":\"80번 버스\",\"k\":0,\"line\":[[37.5,127],[37.5,127.1]],\"min\":10,\"rest\":5}]}]}";
        bridge(a).rides(j); settle();
        assertEquals(1, Rides.load(c).routes.size());
        bridge(a).rides("{}"); settle();
        assertNull(Rides.load(c));
    }

    @Test public void homeZone_andHolidays_areKeptFromThePage() {
        String j = settings(person("u1", "엄마", MOM, "\"home\":true,\"plans\":[" + zone("17:00-22:00") + "," + leaving("18:00-20:00") + "]"), "").replace("\"people\"", "\"hol\":[\"2027-03-01\",\"x\"],\"people\"");
        assertTrue(Alerts.set(c, j));
        assertEquals(Collections.singleton(20270301), stored().holidays);
        assertEquals("17:00-22:00", stored().people.get(0).zones.get(0).hours.toString());
        AlertRules.Zone z = stored().people.get(0).zones.get(1);
        assertTrue(z.leave && z.name.equals("회사") && z.id.equals("z2"));
    }

    @Test public void quiet_fromThePageIsStored_andBadValuesClearIt() {
        MainActivity a = open();
        bridge(a).quiet("00:00-06:00"); settle();
        assertEquals("00:00-06:00", ShareService.prefs(c).getString("quiet", ""));
        bridge(a).quiet("nonsense"); settle();
        assertEquals("", ShareService.prefs(c).getString("quiet", ""));
    }

    // ---------- 웹 화면이 부르는 것 (WhereUatApp.alerts)
    @Test public void alerts_fromPageAreStoredAfterChecking() {
        MainActivity a = open();
        bridge(a).alerts(settings(person("u1", "아빠", DAD, "\"arrive\":[\"p1\"],\"batt\":true") + "," + person("u2", "나쁜 열쇠", "xyz", "\"batt\":true"), HOME));
        settle();
        AlertConfig cfg = stored();
        assertEquals(KEY, cfg.key);
        assertEquals(RT, cfg.rt);
        assertEquals(1, cfg.people.size());
        assertEquals("아빠", cfg.people.get(0).name);
        assertTrue(cfg.people.get(0).batt);
        assertEquals("집", cfg.places.get(0).name);
    }

    @Test public void alerts_emptyOrBrokenClearsEverything() {
        MainActivity a = open();
        bridge(a).alerts(WATCH_DAD);
        settle();
        assertNotNull(stored());
        bridge(a).alerts("");
        settle();
        assertFalse(Alerts.prefs(c).contains("cfg"));
        assertFalse(Alerts.prefs(c).contains("state"));
        bridge(a).alerts(WATCH_DAD);
        bridge(a).alerts("{\"key\":");
        settle();
        assertFalse(Alerts.prefs(c).contains("cfg"));
    }

    @Test public void alerts_areIgnoredWhenAnotherSiteIsShowing() {
        MainActivity a = open();
        a.web.loadUrl("https://example.com/");
        bridge(a).alerts(WATCH_DAD);
        settle();
        assertFalse(Alerts.prefs(c).contains("cfg"));
    }

    @Test public void alerts_thatAreTooLongAreNotTaken() {
        MainActivity a = open();
        bridge(a).alerts(WATCH_DAD);
        bridge(a).alerts(WATCH_DAD + new String(new char[64 * 1024]).replace('\0', ' '));
        settle();
        assertNotNull(stored()); // 먼저 받은 설정은 그대로
    }

    /** 위치 공유가 켜져 있고 위치 권한도 있는 휴대폰. 알림 권한은 아직 없습니다. */
    private MainActivity openWhileSharing() {
        shadowOf(c).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION);
        ShareService.prefs(c).edit().putString("token", MOM).putBoolean("on", true).putBoolean("askedNote", true).apply();
        return open();
    }

    @Test public void alerts_askForNotificationPermissionOnce() {
        MainActivity a = openWhileSharing();
        bridge(a).alerts(WATCH_DAD);
        settle();
        Object asked = shadowOf(a).getLastRequestedPermission();
        assertEquals(Manifest.permission.POST_NOTIFICATIONS, shadowOf(a).getLastRequestedPermission().requestedPermissions[0]);
        assertEquals(Alerts.ASK, shadowOf(a).getLastRequestedPermission().requestCode);
        a.onRequestPermissionsResult(Alerts.ASK, new String[]{Manifest.permission.POST_NOTIFICATIONS}, new int[]{-1}); // 거절
        bridge(a).alerts(WATCH_DAD); // 웹 화면은 열릴 때마다 다시 넘겨 줍니다
        settle();
        assertSame(asked, shadowOf(a).getLastRequestedPermission());
    }

    @Test public void alerts_askAgainWhenTheQuestionCouldNotBeShown() {
        MainActivity a = openWhileSharing();
        bridge(a).alerts(WATCH_DAD);
        settle();
        Object asked = shadowOf(a).getLastRequestedPermission();
        a.onRequestPermissionsResult(Alerts.ASK, new String[0], new int[0]); // 다른 권한 창이 떠 있으면 Android가 이렇게 돌려줍니다
        bridge(a).alerts(WATCH_DAD);
        settle();
        assertTrue(asked != shadowOf(a).getLastRequestedPermission());
    }

    @Test public void alerts_doNotAskWhileSharingIsOffOrLocationIsNotAllowedYet() {
        MainActivity a = open(); // 위치 권한을 묻는 창과 겹치면 Android가 한쪽을 취소합니다
        bridge(a).alerts(WATCH_DAD);
        settle();
        assertNull(shadowOf(a).getLastRequestedPermission());
        assertNotNull(stored()); // 설정은 받아 둡니다
        shadowOf(c).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION);
        bridge(a).alerts(WATCH_DAD);
        settle();
        assertNull(shadowOf(a).getLastRequestedPermission()); // 공유가 꺼져 있으면 알림을 보지 않으므로 묻지 않습니다
    }

    @Test public void alerts_doNotAskWhenNotificationsAreAllowedOrNothingIsWatched() {
        MainActivity a = openWhileSharing();
        bridge(a).alerts("");
        settle();
        assertNull(shadowOf(a).getLastRequestedPermission());
        shadowOf(c).grantPermissions(Manifest.permission.POST_NOTIFICATIONS);
        bridge(a).alerts(WATCH_DAD);
        settle();
        assertNull(shadowOf(a).getLastRequestedPermission());
    }

    // ---------- 가족의 위치를 읽어 알린다
    @Test public void look_firstTimeOnlyRemembers_thenTellsArrival() throws Exception {
        login();
        Alerts.set(c, WATCH_DAD);
        net.put("/dev/" + DAD + ".json", 200, location(800, nowSec() - 60, "71"));
        look();
        assertTrue(notes().isEmpty());

        net.put("/dev/" + DAD + ".json", 200, location(30, nowSec(), "71"));
        look();
        assertEquals(1, notes().size());
        Notification n = notes().get(0);
        assertEquals("아빠", n.extras.getString(Notification.EXTRA_TITLE));
        assertEquals("집에 도착했어요", n.extras.getString(Notification.EXTRA_TEXT));
        assertEquals("family", n.getChannelId());
        assertEquals(0, n.flags & Notification.FLAG_ONGOING_EVENT);
        assertEquals(MainActivity.class.getName(), shadowOf(n.contentIntent).getSavedIntent().getComponent().getClassName());
        assertEquals("가족 알림", c.getSystemService(NotificationManager.class).getNotificationChannel("family").getName());
        assertEquals(NotificationManager.IMPORTANCE_DEFAULT, c.getSystemService(NotificationManager.class).getNotificationChannel("family").getImportance());

        look(); // 같은 위치로는 다시 알리지 않습니다
        assertEquals(1, notes().size());
    }

    @Test public void look_logsInOnlyAtTheTokenServerAndReadsWithIdToken() throws Exception {
        login();
        Alerts.set(c, WATCH_DAD);
        net.put("/dev/" + DAD + ".json", 200, location(800, nowSec(), "71"));
        look();
        look();
        assertEquals(3, net.seen.size()); // 로그인은 한 번만 하고 ID 토큰을 다시 씁니다
        String loginRequest = net.seen.get(0), read = net.seen.get(1);
        assertTrue(loginRequest.startsWith("POST /token?key=" + KEY + " "));
        assertTrue(loginRequest.contains("Referer: https://koredin417-rgb.github.io/WhereUat/\r\n"));
        assertTrue(loginRequest.endsWith("\r\n\r\ngrant_type=refresh_token&refresh_token=" + RT));
        assertTrue(read.startsWith("GET /dev/" + DAD + ".json?auth=ID.TOKEN-1 "));
        assertFalse(read.contains(RT)); // 로그인 정보는 위치를 읽는 곳으로 가지 않습니다
        assertTrue(net.seen.get(2).startsWith("GET /dev/" + DAD + ".json?auth=ID.TOKEN-1 "));
        assertNoSecretsInLog();
    }

    @Test public void look_tellsLowBatteryAndLeavingSeparately() throws Exception {
        login();
        Alerts.set(c, WATCH_DAD);
        net.put("/dev/" + DAD + ".json", 200, location(30, nowSec() - 120, "50"));
        look();
        net.put("/dev/" + DAD + ".json", 200, location(900, nowSec(), "12"));
        look();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        assertEquals(2, notes().size());
        assertEquals("집에서 출발했어요", shadowOf(nm).getNotification(AlertRules.LEAVE + ":u1:p1", Alerts.NOTE).extras.getString(Notification.EXTRA_TEXT));
        assertEquals("배터리가 12%예요", shadowOf(nm).getNotification(AlertRules.BATT + ":u1:", Alerts.NOTE).extras.getString(Notification.EXTRA_TEXT));
        assertNull(shadowOf(nm).getNotification(1)); // 공유 알림(1), 업데이트 알림(2)과 겹치지 않습니다
        assertNull(shadowOf(nm).getNotification(Updater.NOTE));
    }

    @Test public void look_staysQuietWhenLocationIsMissingOrCannotBeRead() throws Exception {
        login();
        Alerts.set(c, WATCH_DAD);
        net.put("/dev/" + DAD + ".json", 200, location(30, nowSec() - 120, "50"));
        look();
        String remembered = Alerts.prefs(c).getString("state", null);
        net.put("/dev/" + DAD + ".json", 200, "null"); // 공유를 꺼서 위치가 지워짐
        look();
        net.put("/dev/" + DAD + ".json", 401, "{\"error\":\"Permission denied\"}");
        look();
        net.put("/dev/" + DAD + ".json", 200, "<html>고장</html>");
        look();
        assertTrue(notes().isEmpty());
        assertEquals(remembered, Alerts.prefs(c).getString("state", null));
    }

    @Test public void look_stopsAfterLoginIsRefusedUntilPageSendsSettingsAgain() throws Exception {
        net.put("/token", 400, "{\"error\":{\"message\":\"TOKEN_EXPIRED\"}}");
        net.put("/dev/" + DAD + ".json", 200, location(800, nowSec(), "71"));
        Alerts.set(c, WATCH_DAD);
        look();
        look();
        assertEquals(1, net.seen.size()); // 한 번 거절당한 뒤로는 묻지 않습니다
        assertTrue(Alerts.prefs(c).getBoolean("bad", false));
        assertNoSecretsInLog();

        login();
        Alerts.set(c, WATCH_DAD); // 앱을 다시 열면 웹 화면이 새 로그인 정보를 넘겨 줍니다
        look();
        assertEquals(3, net.seen.size());
    }

    @Test public void look_triesAgainLaterWhenTokenServerIsDown() throws Exception {
        net.put("/token", 503, "");
        Alerts.set(c, WATCH_DAD);
        look();
        assertFalse(Alerts.prefs(c).getBoolean("bad", false));
        look();
        assertEquals(2, net.seen.size());
    }

    @Test public void look_keepsNewLoginWhenServerChangesIt() throws Exception {
        net.put("/token", 200, "{\"id_token\":\"ID.TOKEN-1\",\"expires_in\":\"3600\",\"refresh_token\":\"newer-login\"}");
        net.put("/dev/" + DAD + ".json", 200, "null");
        Alerts.set(c, WATCH_DAD);
        look();
        assertEquals("newer-login", stored().rt);
        assertEquals(1, stored().people.size());
    }

    @Test public void look_forgetsPeopleAndPlacesThatLeftTheSettings() throws Exception {
        login();
        String both = settings(person("u1", "아빠", DAD, "\"arrive\":[\"p1\",\"p2\"]") + "," + person("u2", "엄마", MOM, "\"arrive\":[\"p1\"]"),
                HOME + ",{\"id\":\"p2\",\"name\":\"회사\",\"lat\":37.6,\"lon\":127.0,\"r\":150}");
        Alerts.set(c, both);
        net.put("/dev/" + DAD + ".json", 200, location(30, nowSec(), "50"));
        net.put("/dev/" + MOM + ".json", 200, location(900, nowSec(), "50"));
        look();
        Map<String, AlertRules.State> all = AlertConfig.states(Alerts.prefs(c).getString("state", null));
        assertEquals(2, all.size());
        assertEquals(2, all.get("u1").in.size());

        Alerts.set(c, WATCH_DAD); // 엄마와 회사가 빠짐
        all = AlertConfig.states(Alerts.prefs(c).getString("state", null));
        assertEquals(Collections.singleton("u1"), all.keySet());
        assertEquals(Collections.singleton("p1"), all.get("u1").in.keySet());
        assertTrue(all.get("u1").in.get("p1")); // 남은 것은 그대로 기억합니다
    }

    @Test public void look_doesNothingWithoutSettings() throws Exception {
        look();
        Alerts.check(c);
        assertTrue(net.seen.isEmpty());
        assertTrue(notes().isEmpty());
    }

    // ---------- 공유 서비스가 도는 동안 2분마다 본다
    @Test public void service_keepsLookingEveryTwoMinutesUntilItStops() {
        shadowOf(c).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION);
        ShareService.prefs(c).edit().putString("token", DAD).putBoolean("on", true).apply();
        ServiceController<ShareService> s = Robolectric.buildService(ShareService.class).create();
        s.get().onStartCommand(null, 0, 1);
        settle();
        assertEquals(SystemClock.uptimeMillis() + 120_000, shadowOf(Looper.getMainLooper()).getNextScheduledTaskTime().toMillis());
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMinutes(2));
        assertEquals(SystemClock.uptimeMillis() + 120_000, shadowOf(Looper.getMainLooper()).getNextScheduledTaskTime().toMillis()); // 다음 차례가 다시 잡힙니다
        s.destroy();
        assertEquals(Duration.ZERO, shadowOf(Looper.getMainLooper()).getNextScheduledTaskTime());
    }

    /** 받은 요청(첫 줄, 머리글, 본문)을 적어 두고 정해 둔 답을 주는 작은 서버. */
    static final class Net implements AutoCloseable {
        private final ServerSocket server = new ServerSocket(0);
        private final Thread t;
        private final Map<String, Object[]> pages = new HashMap<>();
        final List<String> seen = Collections.synchronizedList(new ArrayList<>());

        Net() throws IOException {
            t = new Thread(() -> {
                while (!server.isClosed()) try (Socket s = server.accept()) { answer(s); } catch (IOException e) { /* 닫힘 */ }
            });
            t.setDaemon(true);
            t.start();
        }

        void put(String path, int status, String body) { synchronized (pages) { pages.put(path, new Object[]{status, body.getBytes(StandardCharsets.UTF_8)}); } }
        String base() { return "http://127.0.0.1:" + server.getLocalPort() + "/"; }

        private void answer(Socket s) throws IOException {
            InputStream in = s.getInputStream();
            StringBuilder head = new StringBuilder();
            for (int c; head.indexOf("\r\n\r\n") < 0 && (c = in.read()) >= 0; ) head.append((char) c);
            Matcher m = Pattern.compile("(?i)content-length: *(\\d+)").matcher(head);
            byte[] sent = new byte[m.find() ? Integer.parseInt(m.group(1)) : 0];
            for (int n = 0, k; n < sent.length && (k = in.read(sent, n, sent.length - n)) > 0; ) n += k;
            seen.add(head + new String(sent, StandardCharsets.UTF_8));
            Object[] page;
            synchronized (pages) { page = pages.get(head.toString().split(" ")[1].split("\\?")[0]); }
            int status = page == null ? 404 : (Integer) page[0];
            byte[] body = page == null ? new byte[0] : (byte[]) page[1];
            OutputStream o = s.getOutputStream();
            o.write(("HTTP/1.1 " + status + " X\r\nContent-Length: " + body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            o.write(body);
            o.flush();
        }

        @Override public void close() throws IOException { server.close(); try { t.join(2000); } catch (InterruptedException e) { /* 그만 기다림 */ } } // 닫은 뒤에 하나 더 답하는 일이 없게
    }
}
