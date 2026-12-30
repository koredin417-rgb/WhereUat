package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Application;
import android.content.Intent;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.hardware.TriggerEventListener;
import android.location.Location;
import android.location.LocationManager;
import android.location.LocationRequest;
import android.os.BatteryManager;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowAlarmManager;
import org.robolectric.shadows.ShadowSensor;
import org.robolectric.shadows.ShadowSensorManager;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.util.ReflectionHelpers;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 위치 공유 서비스가 언제 무엇을 보내는지, 그리고 가만히 있을 때(쉬기) LocationManager와 SensorManager에 무엇을 청하는지 봅니다.
 * 언제 쉬고 깨는지의 계산은 RestRulesTest가 봅니다. 서버는 이 PC 안의 가짜입니다.
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, shadows = {ShareServiceTest.Triggers.class, ShareServiceTest.Once.class})
public class ShareServiceTest {
    private static final String TOKEN = "0123456789abcdef0123456789abcdef01234567";
    private static final double LAT = 37.5, LON = 127.0, M = 1 / 111194.93; // 위도 1m
    private static final long MIN = 60_000;
    private static final String WATCH_DAD = "{\"key\":\"AIzaSy-test_key_0123456789abcdefghijklm\",\"rt\":\"refresh-token-of-me\","
            + "\"people\":[{\"id\":\"u1\",\"name\":\"아빠\",\"token\":\"89abcdef0123456789abcdef0123456789abcdef\",\"batt\":true}],\"places\":[]}";
    private final Application c = RuntimeEnvironment.getApplication();
    private final LocationManager lm = c.getSystemService(LocationManager.class);
    private final SensorManager sm = c.getSystemService(SensorManager.class);
    private AlertsTest.Net net;
    private ServiceController<ShareService> ctl;
    private ShareService s;
    private static final long T0 = 5_700_000L * 5 * MIN; // 서버 시각 5분 경계에서 시작합니다
    private long t = T0; // 위치에 적히는 시각. 시험 속 시계와 함께 흐릅니다
    private Location last;

    /** Robolectric은 한 번 울리고 풀리는 센서(trigger)를 흉내 내지 않아서, 서비스가 걸고 푸는 것을 여기서 받아 둡니다. */
    @Implements(SensorManager.class)
    public static class Triggers extends ShadowSensorManager {
        TriggerEventListener armed; // 걸려 있는 것. 없으면 null
        Sensor on;
        boolean broken;             // 센서는 있는데 걸리지 않는 휴대폰
        int cancels;

        @Implementation protected boolean requestTriggerSensor(TriggerEventListener l, Sensor sensor) {
            if (broken) return false;
            armed = l; on = sensor;
            return true;
        }

        @Implementation protected boolean cancelTriggerSensor(TriggerEventListener l, Sensor sensor) {
            if (l != armed || sensor != on) return false;
            armed = null; cancels++;
            return true;
        }

        /** 휴대폰을 들고 걷기 시작함. 진짜 센서처럼 한 번 울리면 저절로 풀립니다. */
        void fire() { TriggerEventListener l = armed; armed = null; l.onTrigger(null); }
    }

    /** 한 번만 묻는 위치 요청을 받아 둡니다. 답(reply)을 정해 두면 바로 돌려주고, 없으면 답하지 않습니다. */
    @Implements(LocationManager.class)
    public static class Once extends org.robolectric.shadows.ShadowLocationManager {
        final List<LocationRequest> asked = new ArrayList<>();
        java.util.function.Supplier<Location> reply;
        @Implementation(minSdk = 31) protected void getCurrentLocation(String p, LocationRequest r, android.os.CancellationSignal x, java.util.concurrent.Executor e, java.util.function.Consumer<Location> to) {
            asked.add(r);
            if (reply != null) { Location l = reply.get(); e.execute(() -> to.accept(l)); }
        }
    }
    private Once once() { return Shadow.extract(lm); }
    private boolean held() { android.os.PowerManager.WakeLock w = ReflectionHelpers.getField(s, "awake"); return w != null && w.isHeld(); }

    @Before public void setUp() throws Exception {
        ServerClock.offset = T0 - SystemClock.elapsedRealtime();
        net = new AlertsTest.Net();
        net.put("/dev/" + TOKEN + ".json", 200, "");
        ShareService.db = net.base() + "dev/"; // 진짜 서버로는 보내지 않습니다
        shadowOf(c).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION);
        shadowOf(c.getSystemService(BatteryManager.class)).setIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY, 71);
        ShareService.prefs(c).edit().putString("token", TOKEN).putBoolean("on", true).putLong("upAt", System.currentTimeMillis()).apply(); // 새 버전 확인은 여기서 보지 않습니다
    }

    @After public void tearDown() throws Exception {
        stop();
        ShareService.db = ShareService.DB;
        ServerClock.offset = ServerClock.NONE;
        Rides.api = null;
        alertsBusy().set(false);
        net.close();
    }

    private static void idle() { shadowOf(Looper.getMainLooper()).idle(); }
    private void share() {
        ctl = Robolectric.buildService(ShareService.class).create();
        s = ctl.get();
        s.onStartCommand(null, 0, 1);
        idle();
    }
    /** 공유를 끄면 Android가 서비스를 없앱니다. */
    private void stop() { if (ctl != null) ctl.destroy(); ctl = null; }
    private boolean sending() { return ReflectionHelpers.getField(s, "sending"); }

    /** Android 12부터 있는 fused 위치가 있는 휴대폰. 없으면 예전 Android처럼 네트워크와 GPS에 따로 묻습니다. */
    private void fused() { shadowOf(lm).setProviderEnabled(LocationManager.FUSED_PROVIDER, true); }
    /** 네트워크(Wi-Fi·기지국) 위치가 켜져 있는 휴대폰. */
    private void network() { shadowOf(lm).setProviderEnabled(LocationManager.NETWORK_PROVIDER, true); }
    private static AtomicBoolean alertsBusy() { return ReflectionHelpers.getStaticField(Alerts.class, "busy"); }
    /** 가족 알림을 켜거나(웹 화면이 설정을 넘김) 끕니다. 확인은 이미 하는 중인 것처럼 막아 두어, 시험에서는 Google과 서버에 묻지 않습니다. */
    private void alerts(boolean on) {
        alertsBusy().set(true);
        assertEquals(on, Alerts.set(c, on ? WATCH_DAD : ""));
    }
    /** 큰 움직임 센서가 있는 휴대폰. */
    private Triggers motion() { shadowOf(sm).addSensor(ShadowSensor.newInstance(Sensor.TYPE_SIGNIFICANT_MOTION)); return Shadow.extract(sm); }

    /** 지금 LocationManager에 걸어 둔 요청: 공급자와 간격, fused는 품질도. */
    private String asking() {
        List<String> out = new ArrayList<>();
        for (String p : new String[]{LocationManager.FUSED_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER})
            for (LocationRequest r : shadowOf(lm).getLocationRequests(p))
                out.add(p + " " + r.getIntervalMillis() / 1000 + "s" + (!p.equals(LocationManager.FUSED_PROVIDER) ? ""
                        : r.getQuality() == LocationRequest.QUALITY_LOW_POWER ? " low" : r.getQuality() == LocationRequest.QUALITY_BALANCED_POWER_ACCURACY ? " balanced" : " high"));
        return out.toString();
    }

    /** after 밀리초 뒤에, 집에서 북쪽으로 m미터 떨어진 위치(오차 acc)를 받습니다. 그것으로 전송을 시작했으면 끝날 때까지 기다립니다. */
    private void fix(long after, double m, float acc) throws Exception {
        ShadowSystemClock.advanceBy(Duration.ofMillis(after));
        t += after;
        idle();
        last = new Location(LocationManager.NETWORK_PROVIDER);
        last.setLatitude(LAT + m * M); last.setLongitude(LON); last.setAccuracy(acc); last.setTime(t); last.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
        again();
    }

    /** 방금 받은 위치를 한 번 더 받습니다. Android 12부터는 위치를 새로 청하면 1분 안에 잡힌 마지막 위치를 바로 다시 줍니다. */
    private void again() throws Exception {
        s.onLocationChanged(last);
        for (int i = 0; i < 500 && sending(); i++) { Thread.sleep(10); idle(); }
        assertFalse("전송이 끝나지 않음", sending());
    }

    /** 집(0m, 오차 20m)에서 1분마다 위치를 받으며 3분을 내리 머뭅니다. 첫 위치만 서버로 갑니다. */
    private void stayHome() throws Exception { fix(0, 0, 20); fix(MIN, 10, 20); fix(MIN, 5, 20); fix(MIN, 10, 20); }
    /** 집에서 3분을 머물러 쉬게 하고, 쉬는 요청(asks)이 걸렸는지 봅니다. */
    private void rest(String asks) throws Exception { stayHome(); assertEquals(asks, asking()); }

    /** n번째로 서버에 보낸 내용. */
    private String sent(int n) { String r = net.seen.get(n - 1); return r.substring(r.indexOf("\r\n\r\n") + 4); }
    /** 집에서 북쪽으로 m미터 떨어진 위치를 보낼 때의 내용. */
    private static String json(double m, int acc, long tst) {
        return String.format(Locale.US, "{\"lat\":%.6f,\"lon\":%.6f,\"acc\":%d,\"tst\":%d,\"batt\":71,\"by\":\"app\",\"eco\":null" + NONE + "}", LAT + m * M, LON, acc, tst);
    }
    private static final String NONE = ",\"snd\":null,\"mov\":null,\"net\":null,\"call\":null,\"ear\":null"; // 켜지 않은 상태 다섯 가지

    // ---------- 보통 때: 1분마다 묻고 새 위치를 그대로 보낸다
    @Test public void start_asksFusedEveryMinute() {
        fused();
        share();
        assertEquals("[fused 60s high]", asking());
    }

    @Test public void oldAndroid_start_asksNetworkAndGpsEveryMinute() {
        share();
        assertEquals("[network 60s, gps 60s]", asking());
    }

    @Test public void fix_isSentWithItsOwnPlaceTimeAndBattery() throws Exception {
        share();
        fix(0, 30, 20);
        assertEquals(1, net.seen.size());
        assertTrue(net.seen.get(0), net.seen.get(0).startsWith("POST /dev/" + TOKEN + ".json?x-http-method-override=PATCH&print=silent "));
        assertEquals(json(30, 20, t / 1000), sent(1));
    }

    @Test public void fixWorseThanOneKilometre_isNotSent() throws Exception {
        share();
        fix(0, 30, 1001);
        assertEquals(0, net.seen.size());
    }

    @Test public void movedPhone_sendsOncePerServerMinute() throws Exception {
        share();
        fix(50_000, 0, 20);
        fix(9_999, 500, 20);
        assertEquals(1, net.seen.size());
        fix(1, 600, 20); // 서버 시각으로 다음 분
        assertEquals(2, net.seen.size());
        assertEquals(json(600, 20, t / 1000), sent(2));
    }

    @Test public void stillPhone_sendsAgainOnlyAfterFiveMinutes() throws Exception { // 여기서는 네트워크 위치가 꺼져 있어 쉬지 않습니다
        share();
        fix(0, 0, 20);
        for (int i = 0; i < 4; i++) fix(MIN, 10, 20);
        fix(MIN - 1, 49, 20);
        assertEquals(1, net.seen.size());
        fix(1, 30, 80); // 50m와 오차 가운데 큰 쪽 안이면 제자리입니다
        assertEquals(2, net.seen.size());
        assertEquals(json(0, 20, t / 1000), sent(2)); // 더 부정확한 위치로 핀을 흔들지 않습니다
    }

    // ---------- 쉬기: 한 자리에 3분을 내리 머물면 위치를 싸게, 드물게 묻는다
    @Test public void stillForThreeMinutes_asksCheaply() throws Exception {
        fused();
        share();
        fix(0, 0, 20); fix(MIN, 10, 20); fix(MIN, 5, 20); fix(MIN - 1, 10, 20);
        assertEquals("[fused 60s high]", asking());
        fix(1, 10, 20);
        assertEquals("[fused 120s low]", asking()); // 이 휴대폰에는 움직임 센서가 없습니다
    }

    @Test public void fixFartherThanFiftyMetres_putsOffTheRest() throws Exception {
        fused();
        share();
        fix(0, 0, 20); fix(MIN, 10, 20); fix(MIN, 60, 20); fix(MIN, 60, 20); // 2분째에 60m 옮겨 감
        fix(MIN, 65, 20);
        assertEquals("[fused 60s high]", asking());
        fix(MIN, 60, 20); // 옮겨 간 자리에서 3분
        assertEquals("[fused 120s low]", asking());
    }

    @Test public void resting_asksEveryFiveMinutesWhileMotionSensorIsArmed() throws Exception {
        fused();
        Triggers sensor = motion();
        share();
        assertNull(sensor.armed);
        stayHome();
        assertEquals("[fused 300s low]", asking());
        assertNotNull(sensor.armed);
        assertEquals(Sensor.TYPE_SIGNIFICANT_MOTION, sensor.on.getType());
    }

    @Test public void resting_asksEveryTwoMinutesWhenMotionSensorCannotBeArmed() throws Exception {
        fused();
        motion().broken = true;
        share();
        stayHome();
        assertEquals("[fused 120s low]", asking());
    }

    @Test public void oldAndroid_restsOnNetworkOnly() throws Exception {
        network();
        share();
        assertEquals("[network 60s, gps 60s]", asking());
        stayHome();
        assertEquals("[network 120s]", asking());
    }

    @Test public void oldAndroid_withoutNetworkProvider_keepsAskingAsBefore() throws Exception {
        shadowOf(lm).removeProvider(LocationManager.NETWORK_PROVIDER);
        share();
        stayHome();
        fix(MIN, 10, 20);
        assertEquals("[gps 60s]", asking());
    }

    @Test public void oldAndroid_withNetworkLocationTurnedOff_keepsAskingAsBefore() throws Exception {
        share();
        stayHome();
        fix(MIN, 10, 20);
        assertEquals("[network 60s, gps 60s]", asking());
    }

    // ---------- 가족 알림을 켜 두었으면 쉬는 동안에도 1분마다 묻는다 (화면이 꺼져 있으면 위치가 올 때 가족 알림을 봅니다)
    @Test public void resting_withFamilyAlertsOn_asksEveryMinuteAtLowPower() throws Exception {
        alerts(true);
        fused();
        motion();
        share();
        stayHome();
        assertEquals("[fused 60s low]", asking());
    }

    @Test public void oldAndroid_resting_withFamilyAlertsOn_asksNetworkEveryMinute() throws Exception {
        alerts(true);
        network();
        share();
        stayHome();
        assertEquals("[network 60s]", asking());
    }

    @Test public void resting_familyAlertsTurnedOn_nextFixAsksEveryMinute() throws Exception {
        fused();
        motion();
        share();
        rest("[fused 300s low]");
        alerts(true);
        fix(5 * MIN, 10, 400);
        assertEquals("[fused 60s low]", asking());
    }

    @Test public void resting_familyAlertsTurnedOff_nextFixAsksRarelyAgain() throws Exception {
        alerts(true);
        fused();
        motion();
        share();
        rest("[fused 60s low]");
        alerts(false);
        fix(MIN, 10, 400);
        assertEquals("[fused 300s low]", asking());
    }

    // ---------- 쉬는 동안: 거친 위치가 핀을 옮기지 않는다
    @Test public void resting_coarseFixNearby_sendsTheSpotNotTheFix() throws Exception {
        fused();
        share();
        stayHome();
        assertEquals(1, net.seen.size());
        fix(2 * MIN, 800, 1500); // 마지막으로 보낸 지 5분. 기지국만으로 잡은 위치
        assertEquals(2, net.seen.size());
        JSONObject o = new JSONObject(sent(2));
        assertEquals(json(0, 20, o.getLong("tst")), sent(2)); // 머문 자리(0m, 오차 20m) 그대로
        assertTrue(sent(2), o.getLong("tst") == T0 / 1000 + 300); // 시각은 지금
    }

    @Test public void resting_sendsOnTheSharedFiveMinuteMark() throws Exception {
        fused();
        share();
        fix(70_000, 0, 20); fix(MIN, 10, 20); fix(MIN, 5, 20); fix(MIN, 5, 30); // 서버 시각 4분 10초까지
        assertEquals(1, net.seen.size());
        fix(49_999, 80, 30); // 4분 59.999초. 쉬는 동안의 거친 위치는 움직인 것으로 보지 않습니다
        assertEquals(1, net.seen.size());
        fix(1, 5, 30);
        assertEquals(2, net.seen.size());
        fix(2 * MIN, 5, 30);
        assertEquals(2, net.seen.size());
    }

    // ---------- 모두 같은 서버 시각에: 알람이 깨우면 보낸다
    private long alarmIn() { ShadowAlarmManager.ScheduledAlarm a = shadowOf(c.getSystemService(AlarmManager.class)).peekNextScheduledAlarm(); return a.getTriggerAtMs() - SystemClock.elapsedRealtime(); }
    private void beat() throws Exception {
        long in = alarmIn(); ShadowSystemClock.advanceBy(Duration.ofMillis(in)); t += in;
        s.onStartCommand(new Intent(c, ShareService.class).setAction(ShareService.BEAT), 0, 2);
        settle();
    }
    private void settle() throws Exception { idle(); for (int i = 0; i < 500 && sending(); i++) { Thread.sleep(10); idle(); } }

    // ---------- 초절전 시간
    private void quiet(long from, long to) { // 시험 시작(T0)에서 잰 분
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("HH:mm", Locale.US);
        ShareService.prefs(c).edit().putString("quiet", f.format(new java.util.Date(T0 + from * MIN)) + "-" + f.format(new java.util.Date(T0 + to * MIN))).apply();
    }

    @Test public void quietHours_restingAsksAndSendsEveryThirtyMinutes() throws Exception {
        fused(); motion(); quiet(-10, 45); alerts(true); share(); // 가족 알림을 켜 두었어도
        rest("[fused 1800s low]");
        assertEquals(T0 + 30 * MIN + ServerClock.LATE, ServerClock.now() + alarmIn());
        assertTrue(sent(1), sent(1).contains("\"eco\":1"));
        beat();
        assertEquals(2, net.seen.size());
        assertEquals("끝나는 때에 맞춰 깬다", T0 + 45 * MIN + ServerClock.LATE, ServerClock.now() + alarmIn());
        beat();
        assertEquals("끝나면 바로 보통 때로 알린다", 3, net.seen.size());
        assertTrue(sent(3), sent(3).contains("\"eco\":null"));
        assertEquals("[fused 60s low]", asking());
        assertEquals(T0 + 50 * MIN + ServerClock.LATE, ServerClock.now() + alarmIn());
    }

    @Test public void quietHours_startingWhileResting_slowsDownAtTheNextBeat() throws Exception {
        fused(); motion(); quiet(5, 120); share();
        rest("[fused 300s low]");
        beat();
        assertEquals("[fused 1800s low]", asking());
        assertTrue(sent(net.seen.size()), sent(net.seen.size()).contains("\"eco\":1"));
        assertEquals(T0 + 30 * MIN + ServerClock.LATE, ServerClock.now() + alarmIn());
    }

    @Test public void quietHours_movingWakesAtOnce() throws Exception {
        fused(); Triggers sensor = motion(); quiet(-10, 120); share();
        rest("[fused 1800s low]");
        sensor.fire(); idle();
        assertEquals("[fused 60s high]", asking());
    }

    @Test public void alarm_isSetForTheNextServerMinute_andFiveMinutesWhileResting() throws Exception {
        fused(); motion(); share();
        fix(20_000, 0, 20);
        beat(); // 다음 분
        assertEquals(MIN, alarmIn(), 0);
        fix(0, 5, 20); fix(MIN, 5, 20); fix(MIN, 5, 20); // 20초부터 3분을 채우지 못함
        assertEquals("[fused 60s high]", asking());
        fix(MIN, 5, 20);
        assertEquals("[fused 300s low]", asking());
        assertEquals(T0 + 5 * MIN + ServerClock.LATE, ServerClock.now() + alarmIn());
    }

    @Test public void restingBeat_sendsTheSpotWithoutWaitingForAFix() throws Exception {
        fused(); motion(); share();
        rest("[fused 300s low]");
        beat();
        assertEquals(2, net.seen.size());
        assertEquals(json(0, 20, t / 1000), sent(2));
    }

    @Test public void restingBeat_isSilentWhenThePlaceWasNotConfirmedForLong() throws Exception { // 위치를 못 잡는 휴대폰을 "방금"으로 꾸미지 않습니다
        fused(); motion(); share();
        rest("[fused 300s low]");
        beat(); beat(); beat(); beat();
        assertEquals(3, net.seen.size());
    }

    @Test public void movingBeat_asksForAFreshFix_andSendsTheLastOneIfNoneComes() throws Exception {
        fused(); share();
        fix(0, 0, 20); fix(40_000, 700, 20);
        assertEquals(1, net.seen.size());
        beat();
        assertEquals(1, net.seen.size());
        ShadowSystemClock.advanceBy(Duration.ofSeconds(11)); settle();
        assertEquals(2, net.seen.size());
        assertEquals(json(700, 20, T0 / 1000 + 40), sent(2)); // 잡힌 때를 그대로 적습니다
    }

    @Test public void movingBeat_waitsForABetterFixThanACoarseOne() throws Exception {
        fused(); share();
        fix(0, 0, 20);
        beat();
        fix(1_000, 900, 300);
        assertEquals(1, net.seen.size());
        fix(2_000, 700, 12);
        assertEquals(2, net.seen.size());
        assertEquals(json(700, 12, t / 1000), sent(2));
    }

    @Test public void movingBeat_asksToLookRightNow() throws Exception { // 간격을 60초로 물으면 Android가 이미 걸린 60초 요청과 같다고 보고 새로 잡지 않습니다
        fused(); share();
        fix(0, 0, 20);
        beat();
        assertEquals(0, once().asked.get(0).getIntervalMillis());
        assertEquals(LocationRequest.QUALITY_HIGH_ACCURACY, once().asked.get(0).getQuality());
    }

    @Test public void movingBeat_givenTheFixAlreadySeen_sendsItAndSleepsAtOnce() throws Exception { // Android는 30초 안에 잡은 위치가 있으면 그것을 돌려줍니다
        fused(); share();
        fix(0, 0, 20); fix(40_000, 700, 12);
        once().reply = () -> last;
        beat();
        assertEquals(2, net.seen.size());
        assertEquals(json(700, 12, T0 / 1000 + 40), sent(2));
        assertFalse("10초를 더 깨어 있지 않는다", held());
    }

    @Test public void restingBeat_inDoze_keepsConfirmingThePlace() throws Exception { // 가만히 둔 휴대폰이 깊이 잠들면 걸어 둔 저전력 요청에는 위치가 오지 않고, 새로 물어야 마지막 위치를 다시 줍니다
        fused(); motion(); share();
        rest("[fused 300s low]");
        once().reply = () -> { Location l = new Location(last); l.setTime(t); l.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos()); return l; };
        for (int i = 0; i < 12; i++) beat();
        assertEquals("한 시간 내내 5분마다", 13, net.seen.size());
        for (LocationRequest r : once().asked) assertEquals(LocationRequest.QUALITY_LOW_POWER, r.getQuality());
    }

    @Test public void restingBeat_doesNotAskWhenFixesKeepComing() throws Exception {
        fused(); motion(); share();
        rest("[fused 300s low]");
        for (int i = 0; i < 4; i++) { beat(); fix(0, 5, 30); }
        assertEquals(0, once().asked.size());
    }

    @Test public void beat_doesNotPostTheNotificationAgain() throws Exception {
        fused(); share(); fix(0, 0, 20);
        Object was = shadowOf(s).getLastForegroundNotification();
        beat();
        org.junit.Assert.assertSame(was, shadowOf(s).getLastForegroundNotification());
    }

    @Test public void sendingOutsideABeat_keepsThePhoneAwakeUntilSent() throws Exception {
        share();
        fix(0, 0, 20); fix(MIN, 700, 20);
        ShadowSystemClock.advanceBy(Duration.ofMillis(MIN)); t += MIN; last = new Location(last); last.setLatitude(LAT + 1400 * M); last.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
        s.onLocationChanged(last);
        assertTrue(sending()); assertTrue(held());
        settle();
        assertFalse(held());
    }

    @Test public void refusedByServer_slowsDown_andReturnsWhenAccepted() throws Exception { // 다른 기기에서 공유를 껐을 때
        fused(); share();
        net.put("/dev/" + TOKEN + ".json", 401, "");
        fix(0, 0, 20); idle();
        assertEquals("[fused 300s low]", asking());
        assertEquals(T0 + 5 * MIN + ServerClock.LATE, ServerClock.now() + alarmIn());
        net.put("/dev/" + TOKEN + ".json", 200, "");
        fix(5 * MIN, 700, 20); idle();
        assertEquals("[fused 60s high]", asking());
        assertEquals(T0 + 6 * MIN + ServerClock.LATE, ServerClock.now() + alarmIn());
    }

    @Test public void refusedByServer_quietHoursAndAlertsThePhoneChecksItself_stayAsTheyWere() throws Exception {
        fused(); motion(); quiet(-10, 45); share();
        rest("[fused 1800s low]");
        net.put("/dev/" + TOKEN + ".json", 401, "");
        beat(); idle();
        assertEquals("[fused 1800s low]", asking());
        assertEquals("끝나는 때에 맞춰 깬다", T0 + 45 * MIN + ServerClock.LATE, ServerClock.now() + alarmIn());
        ShareService.prefs(c).edit().putString("quiet", "").apply();
        alerts(true);
        s.onStartCommand(null, 0, 2);
        fix(MIN, 700, 20); idle();
        assertEquals("[fused 60s high]", asking());
        assertTrue(alarmIn() <= MIN + ServerClock.LATE);
    }

    @Test public void refusedByServer_openingTheAppTriesAsUsual() throws Exception {
        fused(); share();
        net.put("/dev/" + TOKEN + ".json", 401, "");
        fix(0, 0, 20); idle();
        s.onStartCommand(null, 0, 2);
        assertEquals("[fused 60s high]", asking());
    }

    @Test public void cannotRunInBackground_tellsThatSharingStopped() {
        shadowOf(c).denyPermissions(Manifest.permission.ACCESS_BACKGROUND_LOCATION);
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED));
        android.app.NotificationManager nm = c.getSystemService(android.app.NotificationManager.class);
        assertEquals("위치 공유가 멈췄습니다", shadowOf(nm).getNotification(ShareService.STOPPED).extras.getString(android.app.Notification.EXTRA_TITLE));
        assertNull(shadowOf(c).getNextStartedService());
        share(); // 앱을 열면
        assertNull(shadowOf(nm).getNotification(ShareService.STOPPED));
        ShareService.prefs(c).edit().putBoolean("on", false).apply();
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED));
        assertNull("공유를 껐으면 알리지 않는다", shadowOf(nm).getNotification(ShareService.STOPPED));
    }

    @Test public void restingSpot_isTheMostAccurateFixOfTheStay() throws Exception {
        fused(); motion(); share();
        fix(0, 0, 90); fix(MIN, 20, 8); fix(MIN, 30, 40); fix(MIN, 10, 60);
        beat();
        assertEquals(json(20, 8, t / 1000), sent(2));
    }

    @Test public void stopping_cancelsTheAlarm() throws Exception {
        fused(); share(); fix(0, 0, 20); stop();
        assertEquals(0, shadowOf(c.getSystemService(AlarmManager.class)).getScheduledAlarms().size());
    }

    // ---------- 깨기: 원래대로 1분마다 묻고, 다시 3분을 머물러야 쉰다
    @Test public void resting_fixFarFromTheSpot_wakesAndAsksAsBefore() throws Exception {
        fused();
        share();
        rest("[fused 120s low]");
        fix(2 * MIN, 5000, 300);
        assertEquals("[fused 60s high]", asking());
        assertEquals(1, net.seen.size()); // 거친 위치는 보내지 않습니다
    }

    @Test public void oldAndroid_wakingAsksNetworkAndGpsAgain() throws Exception {
        network();
        share();
        rest("[network 120s]");
        fix(2 * MIN, 5000, 300);
        assertEquals("[network 60s, gps 60s]", asking());
    }

    @Test public void wakingByLocation_cancelsTheMotionTrigger() throws Exception {
        fused();
        Triggers sensor = motion();
        share();
        rest("[fused 300s low]");
        fix(2 * MIN, 5000, 300);
        assertNull(sensor.armed);
        assertEquals(1, sensor.cancels);
    }

    @Test public void motionTrigger_wakesAndAsksAsBefore() throws Exception {
        fused();
        Triggers sensor = motion();
        share();
        rest("[fused 300s low]");
        sensor.fire();
        assertEquals("[fused 60s high]", asking());
    }

    @Test public void motionTrigger_isCancelledWhenSharingStops() throws Exception {
        fused();
        Triggers sensor = motion();
        share();
        rest("[fused 300s low]");
        stop();
        assertNull(sensor.armed);
        assertEquals(1, sensor.cancels);
        assertEquals("[]", asking());
    }

    @Test public void startingAgain_whileResting_goesBackToNormal() throws Exception { // 앱을 열면 서비스를 다시 시작시킵니다
        fused();
        Triggers sensor = motion();
        share();
        rest("[fused 300s low]");
        s.onStartCommand(null, 0, 2);
        assertEquals("[fused 60s high]", asking());
        assertNull(sensor.armed);
    }

    @Test public void afterWaking_restNeedsThreeMoreMinutesStill() throws Exception {
        fused();
        Triggers sensor = motion();
        share();
        rest("[fused 300s low]");
        sensor.fire();
        fix(MIN, 5, 20); fix(MIN, 5, 20); fix(MIN, 5, 20); fix(MIN - 1, 5, 20); // 깬 뒤 첫 위치부터 2분 59.999초
        assertEquals("[fused 60s high]", asking());
        assertNull(sensor.armed);
        fix(1, 5, 20);
        assertEquals("[fused 300s low]", asking());
        assertNotNull(sensor.armed);
    }

    @Test public void afterWaking_coarseFixGivenAgain_isNotSent() throws Exception {
        fused();
        share();
        rest("[fused 120s low]");
        fix(2 * MIN, 5000, 300); // 이 위치로 깨서 위치를 새로 청합니다
        again();
        assertEquals(1, net.seen.size());
        fix(MIN, 5000, 300); // 새로 잡힌 위치는 평소대로 보냅니다
        assertEquals(2, net.seen.size());
    }

    @Test public void afterWaking_nextFixIsSentAsUsual() throws Exception {
        fused();
        share();
        rest("[fused 120s low]");
        fix(2 * MIN, 5000, 300);
        fix(MIN, 4000, 15);
        assertEquals(2, net.seen.size());
        assertEquals(json(4000, 15, t / 1000), sent(2));
    }

    // ---------- 휴대폰 상태: 켠 것만 위치와 함께
    private void choose(String keys) { ShareService.prefs(c).edit().putString("states", keys).apply(); }
    private String state(int n, String key) throws Exception { JSONObject o = new JSONObject(sent(n)); assertTrue("늘 적는다: " + key, o.has(key)); return o.isNull(key) ? null : o.get(key).toString(); }

    @Test public void states_goWithTheNextRegularSend_andAreClearedWhenTurnedOff() throws Exception {
        android.media.AudioManager am = c.getSystemService(android.media.AudioManager.class);
        am.setMode(android.media.AudioManager.MODE_IN_CALL); am.setRingerMode(android.media.AudioManager.RINGER_MODE_SILENT);
        share();
        fix(0, 0, 20); assertEquals("켜기 전에는 아무것도", json(0, 20, t / 1000), sent(1));
        choose("call");
        fix(MIN, 600, 20); assertEquals("1", state(2, "call")); assertNull(state(2, "snd"));
        choose("");
        fix(MIN, 1200, 20); assertEquals(json(1200, 20, t / 1000), sent(3));
    }

    @Test public void movement_isSentWhileRiding_andNotWhileResting() throws Exception {
        fused(); motion(); choose("mov,snd"); share();
        fix(0, 0, 20); assertNull(state(1, "mov"));
        fix(MIN, 700, 20); assertEquals("ride", state(2, "mov"));
        s.onStartCommand(null, 0, 2); idle(); // 앱을 열어도
        fix(MIN, 1400, 20); assertEquals("ride", state(3, "mov"));
        fix(MIN, 1400, 20); fix(MIN, 1400, 20); fix(MIN, 1400, 20); assertEquals("[fused 300s low]", asking());
        c.getSystemService(android.media.AudioManager.class).setRingerMode(android.media.AudioManager.RINGER_MODE_SILENT);
        int was = net.seen.size(); beat();
        assertEquals(was + 1, net.seen.size());
        assertNull(state(was + 1, "mov")); assertEquals("쉬는 동안에도 지금 상태", "mute", state(was + 1, "snd"));
    }

    @Implements(android.media.AudioManager.class)
    public static class Broken extends org.robolectric.shadows.ShadowAudioManager {
        @Implementation protected int getMode() { throw new IllegalStateException(); }
        @Implementation protected boolean isMusicActive() { throw new SecurityException(); }
        @Implementation protected int getRingerMode() { throw new NoSuchMethodError(); }
    }

    @Config(shadows = Broken.class) @Test public void statesThatCannotBeRead_doNotStopTheLocation() throws Exception {
        choose("snd,mov,net,call,ear"); share();
        fix(0, 30, 20);
        assertEquals(1, net.seen.size());
        for (String k : new String[]{"snd", "mov", "call", "ear"}) assertNull(k, state(1, k));
        assertEquals(LAT + 30 * M, new JSONObject(sent(1)).getDouble("lat"), 1e-6);
    }

    // ---------- 탑승 알림
    /** 지금부터 네 시간 동안의 경로 하나: 여기(0m)에서 북쪽으로 6km. k는 0 버스, 2 GTX입니다. */
    private void route(int k) {
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("HH:mm", Locale.US);
        String line = "[[" + LAT + "," + LON + "],[" + (LAT + 6000 * M) + "," + LON + "]]";
        assertTrue(Rides.set(c, "{\"api\":\"https://example.com/\",\"rides\":[{\"on\":true,\"id\":\"r1\",\"hours\":\"" + f.format(new java.util.Date(T0 - 60 * MIN)) + "-" + f.format(new java.util.Date(T0 + 180 * MIN))
                + "\",\"legs\":[{\"n\":\"탈것\",\"k\":" + k + ",\"from\":\"운정중앙\",\"to\":\"서울역\",\"line\":" + line + ",\"min\":12,\"rest\":10}]}]}"));
        Rides.api = net.base() + "trains";
    }

    private List<JSONObject> told() throws Exception {
        List<JSONObject> out = new ArrayList<>();
        for (String r : new ArrayList<>(net.seen)) { String b = r.substring(r.indexOf("\r\n\r\n") + 4); if (b.contains("\"ride\"")) out.add(new JSONObject(b).getJSONObject("ride")); }
        return out;
    }
    private void heard() throws Exception { for (int i = 0; i < 300 && ((boolean) ReflectionHelpers.getField(s, "telling") || (boolean) ReflectionHelpers.getField(s, "asking")); i++) { Thread.sleep(10); idle(); } }

    @Test public void boardingABus_isToldAtOnce_andOnlyOnce() throws Exception {
        fused(); route(0); share();
        fix(0, 0, 15); fix(MIN, 10, 15); fix(MIN, 5, 15); heard(); assertEquals(0, told().size());
        fix(MIN, 700, 15); heard(); fix(MIN, 1400, 15); heard();
        s.onStartCommand(null, 0, 2); idle(); // 앱을 열어도
        fix(MIN, 2100, 15); fix(MIN, 2800, 15); heard();
        assertEquals(1, told().size());
        assertEquals("탈것", told().get(0).getString("n")); assertTrue(told().get(0).getBoolean("ok"));
    }

    @Test public void boarding_failedToSend_isSentLater() throws Exception {
        fused(); route(0); share();
        fix(0, 0, 15); fix(MIN, 10, 15); net.put("/dev/" + TOKEN + ".json", 503, ""); fix(MIN, 700, 15); heard();
        net.put("/dev/" + TOKEN + ".json", 200, ""); fix(MIN, 1400, 15); heard(); fix(MIN, 2000, 15); heard();
        assertEquals(2, told().size());
    }

    @Test public void waitingAtTheStation_wakesEveryMinute_andTellsWhenTheTrainLeaves() throws Exception {
        fused(); motion(); route(2); share();
        net.put("/trains", 200, "{\"list\":[{\"at\":\"운정중앙\",\"to\":\"서울역\",\"st\":\"2\",\"age\":30}]}");
        stayHome(); // 3분 머물러 쉬기 시작
        assertTrue("쉬는 중에도 1분마다", asking().contains(" 60s"));
        for (int i = 0; i < 4; i++) { ShadowSystemClock.advanceBy(Duration.ofMillis(MIN)); t += MIN; s.onStartCommand(new Intent(c, ShareService.class).setAction(ShareService.BEAT), 0, 9); idle(); heard(); }
        assertEquals(1, told().size());
        assertFalse(told().get(0).getBoolean("ok"));
    }

    @Test public void sharingStoppedWhileAskingAboutTrains_doesNotCrash() throws Exception {
        fused(); motion(); route(2); share();
        net.put("/trains", 200, "{\"list\":[{\"at\":\"운정중앙\",\"to\":\"서울역\",\"st\":\"2\",\"age\":0}]}");
        stayHome();
        boolean asking = false;
        for (int i = 0; i < 6 && !asking; i++) { idle(); ShadowSystemClock.advanceBy(Duration.ofMillis(MIN)); t += MIN; s.onStartCommand(new Intent(c, ShareService.class).setAction(ShareService.BEAT), 0, 9); asking = ReflectionHelpers.getField(s, "asking"); }
        assertTrue(asking);
        for (int i = 0; i < 300 && net.seen.stream().noneMatch(r -> r.contains("/trains")); i++) Thread.sleep(10);
        Thread.sleep(300); // 답이 화면 스레드로 넘어왔지만 아직 처리되지 않은 때
        stop();
        idle();
    }
}
