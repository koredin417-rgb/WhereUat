package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.Application;
import android.content.Intent;
import android.location.Location;
import android.location.LocationManager;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.TextView;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.nio.charset.StandardCharsets;

/** 앱 화면과 위치 공유 서비스가 새 버전 확인을 제때 부르는지 봅니다. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class UpdateScreenTest {
    private final Application c = RuntimeEnvironment.getApplication();
    private FakeSite site;

    @Before public void setUp() throws Exception {
        site = new FakeSite();
        site.publish(Updater.installed(c), "지금 버전", "설치 파일".getBytes(StandardCharsets.UTF_8));
        Updater.site = site.base();
        shadowOf(c.getPackageManager()).setCanRequestPackageInstalls(true);
    }

    @After public void tearDown() throws Exception { site.close(); }

    private void checkedJustNow() { ShareService.prefs(c).edit().putLong("upAt", System.currentTimeMillis()).apply(); }

    private MainActivity open() { return Robolectric.buildActivity(MainActivity.class, new Intent().putExtra("settings", true)).setup().get(); }

    private static String name(TextView t) { CharSequence d = t.getContentDescription(); return t.getText().length() > 0 || d == null ? t.getText().toString() : d.toString(); } // 아이콘만 있는 버튼은 이름으로 찾습니다
    private static TextView find(View v, String text, Class<? extends TextView> kind) {
        if (kind.isInstance(v) && (kind == Button.class || !(v instanceof Button)) && name((TextView) v).contains(text)) return (TextView) v;
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) {
            TextView t = find(((ViewGroup) v).getChildAt(i), text, kind);
            if (t != null) return t;
        }
        return null;
    }
    private static TextView label(MainActivity a, String text) { return find(a.findViewById(android.R.id.content), text, TextView.class); }
    private static TextView button(MainActivity a, String text) { return find(a.findViewById(android.R.id.content), text, Button.class); }

    /** 백그라운드 확인이 끝나 화면에 반영될 때까지 기다립니다. */
    private void waitForStatus(String status) throws Exception {
        for (int i = 0; i < 250 && !status.equals(Updater.status(c)); i++) Thread.sleep(20);
        assertEquals(status, Updater.status(c));
        for (int i = 0; i < 10; i++) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10); }
    }

    // ---------- 앱 화면
    @Test public void screen_showsInstalledVersion() {
        checkedJustNow();
        assertNotNull(label(open(), "버전 " + Updater.version(c)));
    }

    @Test public void screen_checksForNewVersionWhenOpened() throws Exception {
        MainActivity a = open();
        waitForStatus("최신 버전입니다");
        assertNotNull(label(a, "최신 버전입니다"));
    }

    @Test public void checkButton_checksEvenWhenCheckedJustNow() throws Exception {
        checkedJustNow();
        MainActivity a = open();
        button(a, "업데이트 확인").performClick();
        waitForStatus("최신 버전입니다");
        assertNotNull(label(a, "최신 버전입니다"));
    }

    @Test public void allowButton_opensInstallPermissionSettingsWhenNotAllowed() {
        checkedJustNow();
        shadowOf(c.getPackageManager()).setCanRequestPackageInstalls(false);
        button(open(), "자동 업데이트 허용하기").performClick();
        Intent started = shadowOf(c).getNextStartedActivity();
        assertEquals(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, started.getAction());
        assertEquals("package:" + c.getPackageName(), started.getDataString());
    }

    @Test public void allowButton_isHiddenOnceAllowed() {
        checkedJustNow();
        assertNull(button(open(), "자동 업데이트 허용하기"));
    }

    // ---------- 웹 화면의 설정 탭에서 바로 (WhereUatApp.appInfo, update)
    private WebBridge bridge(MainActivity a) { return (WebBridge) shadowOf(a.web).getJavascriptInterface("WhereUatApp"); }
    private static void settle() { shadowOf(Looper.getMainLooper()).idle(); }

    /** 웹 화면에 마지막으로 알려 준 앱 상태. */
    private static org.json.JSONObject told(MainActivity a) throws Exception {
        String js = shadowOf(a.web).getLastEvaluatedJavascript(), head = "window.whereuatApp&&window.whereuatApp(";
        assertNotNull(js);
        assertEquals(js, true, js.startsWith(head) && js.endsWith(")"));
        return new org.json.JSONObject((String) new org.json.JSONTokener(js.substring(head.length(), js.length() - 1)).nextValue());
    }

    @Test public void page_isToldInstalledVersionWhenItAsks() throws Exception {
        checkedJustNow();
        MainActivity a = open();
        bridge(a).appInfo();
        settle();
        org.json.JSONObject o = told(a);
        assertEquals(Updater.version(c), o.getString("name"));
        assertEquals(Updater.installed(c), o.getLong("code"));
        assertEquals(true, o.getBoolean("allowed"));
    }

    @Test public void page_updateChecksNowAndTellsThePage() throws Exception {
        checkedJustNow();
        Updater.say(c, "지난번 상태"); // 방금 확인했더라도 누르면 다시 확인해야 이 글이 바뀝니다
        MainActivity a = open();
        bridge(a).update();
        settle();
        waitForStatus("최신 버전입니다");
        assertEquals("최신 버전입니다", told(a).getString("status"));
    }

    @Test public void page_updateOpensInstallPermissionSettingsWhenNotAllowed() throws Exception {
        checkedJustNow();
        shadowOf(c.getPackageManager()).setCanRequestPackageInstalls(false);
        MainActivity a = open();
        bridge(a).appInfo();
        settle();
        assertEquals(false, told(a).getBoolean("allowed"));
        bridge(a).update();
        settle();
        Intent started = shadowOf(c).getNextStartedActivity();
        assertEquals(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, started.getAction());
        assertEquals("package:" + c.getPackageName(), started.getDataString());
    }

    @Test public void page_isToldAgainWhenAppComesBack() throws Exception { // 설치 허용을 켜고 돌아오면 설정 탭이 바로 바뀌게
        checkedJustNow();
        shadowOf(c.getPackageManager()).setCanRequestPackageInstalls(false);
        org.robolectric.android.controller.ActivityController<MainActivity> ctl = Robolectric.buildActivity(MainActivity.class, new Intent()).setup();
        shadowOf(c.getPackageManager()).setCanRequestPackageInstalls(true);
        ctl.pause().resume();
        settle();
        assertEquals(true, told(ctl.get()).getBoolean("allowed"));
    }

    // ---------- 위치 공유 서비스: 화면을 열지 않아도 하루에 한 번
    private ShareService sharing() {
        shadowOf(c).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION);
        ShareService.prefs(c).edit().putString("token", "0123456789abcdef0123456789abcdef01234567").putBoolean("on", true).apply();
        ShareService s = Robolectric.buildService(ShareService.class).create().get();
        s.onStartCommand(null, 0, 1);
        return s;
    }

    @Test public void service_checksForNewVersionWhenSharingStarts() throws Exception {
        sharing();
        waitForStatus("최신 버전입니다");
    }

    @Test public void service_checksAgainWhenLocationArrivesADayLater() throws Exception {
        ShareService s = sharing();
        waitForStatus("최신 버전입니다");
        ShareService.prefs(c).edit().putLong("upAt", System.currentTimeMillis() - Updater.DAY - 1).putString("upMsg", "").apply();
        Location far = new Location(LocationManager.NETWORK_PROVIDER);
        far.setAccuracy(5000); // 너무 부정확해서 가족에게는 보내지 않는 위치
        s.onLocationChanged(far);
        waitForStatus("최신 버전입니다");
    }

    @Test public void service_doesNotCheckAgainOnEveryLocation() throws Exception {
        ShareService s = sharing();
        waitForStatus("최신 버전입니다");
        ShareService.prefs(c).edit().putString("upMsg", "").apply();
        Location far = new Location(LocationManager.NETWORK_PROVIDER);
        far.setAccuracy(5000);
        s.onLocationChanged(far);
        Thread.sleep(300);
        assertEquals("", Updater.status(c));
    }
}
