package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.Application;
import android.content.Intent;
import android.net.Uri;
import android.os.Looper;
import android.os.PowerManager;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.widget.Button;
import android.widget.TextView;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.util.Collections;
import java.util.Map;

/** 앱 안에 지도와 가족 화면을 띄우고, 로그인과 위치 공유를 웹 화면 대신 맡는 부분. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class AppScreenTest {
    private static final String TOKEN = "0123456789abcdef0123456789abcdef01234567", SITE = "https://koredin417-rgb.github.io/WhereUat/";
    private final Application c = RuntimeEnvironment.getApplication();

    @Before public void setUp() { ShareService.prefs(c).edit().putLong("upAt", System.currentTimeMillis()).apply(); } // 새 버전 확인은 여기서 보지 않습니다

    private MainActivity open() { return Robolectric.buildActivity(MainActivity.class, new Intent(Intent.ACTION_MAIN)).setup().get(); }
    private WebBridge bridge(MainActivity a) { return (WebBridge) shadowOf(a.web).getJavascriptInterface("WhereUatApp"); }
    private static void settle() { shadowOf(Looper.getMainLooper()).idle(); } // 웹 화면이 부른 것은 화면 스레드로 넘어와 처리됩니다
    private void allowLocation() { shadowOf(c).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION); }
    private void allowEverything() {
        allowLocation();
        shadowOf(c).grantPermissions(Manifest.permission.ACCESS_BACKGROUND_LOCATION, Manifest.permission.POST_NOTIFICATIONS);
        shadowOf(c.getSystemService(PowerManager.class)).setIgnoringBatteryOptimizations(c.getPackageName(), true);
    }

    /** 화면에 실제로 보이는 글이나 버튼만 찾습니다. */
    private static TextView shown(View v, String text, boolean button) {
        if (v.getVisibility() != View.VISIBLE) return null;
        if (v instanceof TextView && (v instanceof Button) == button && ((TextView) v).getText().toString().contains(text)) return (TextView) v;
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) {
            TextView t = shown(((ViewGroup) v).getChildAt(i), text, button);
            if (t != null) return t;
        }
        return null;
    }
    private static TextView label(MainActivity a, String text) { return shown(a.findViewById(android.R.id.content), text, false); }
    private static TextView button(MainActivity a, String text) { return shown(a.findViewById(android.R.id.content), text, true); }

    private static WebResourceRequest request(String url, boolean mainFrame) {
        return new WebResourceRequest() {
            @Override public Uri getUrl() { return Uri.parse(url); }
            @Override public boolean isForMainFrame() { return mainFrame; }
            @Override public boolean isRedirect() { return false; }
            @Override public boolean hasGesture() { return true; }
            @Override public String getMethod() { return "GET"; }
            @Override public Map<String, String> getRequestHeaders() { return Collections.emptyMap(); }
        };
    }

    // ---------- 앱을 열면 지도가 앱 안에 뜬다
    @Test public void open_showsSiteInsideTheApp() {
        MainActivity a = open();
        assertEquals(SITE, shadowOf(a.web).getLastLoadedUrl());
        assertEquals(View.VISIBLE, a.web.getVisibility());
        assertNull(shadowOf(c).getNextStartedActivity()); // 브라우저를 따로 열지 않습니다
    }

    @Test public void open_pageCanRunScriptsAndKeepLogin() {
        MainActivity a = open();
        assertTrue(a.web.getSettings().getJavaScriptEnabled());
        assertTrue(a.web.getSettings().getDomStorageEnabled());
    }

    @Test public void links_toOtherSitesOpenInBrowser() {
        MainActivity a = open();
        assertTrue(shadowOf(a.web).getWebViewClient().shouldOverrideUrlLoading(a.web, request("https://map.kakao.com/link/to/x", true)));
        assertEquals("https://map.kakao.com/link/to/x", shadowOf(c).getNextStartedActivity().getDataString());
    }

    @Test public void links_insideSiteStayInTheApp() {
        MainActivity a = open();
        assertFalse(shadowOf(a.web).getWebViewClient().shouldOverrideUrlLoading(a.web, request(SITE + "#join-abc", true)));
        assertNull(shadowOf(c).getNextStartedActivity());
    }

    @Test public void offline_showsRetryInsteadOfBrowserErrorPage() {
        MainActivity a = open();
        shadowOf(a.web).getWebViewClient().onReceivedError(a.web, request(SITE, true), (WebResourceError) null); // 오류 내용은 쓰지 않습니다
        assertNotNull(label(a, "인터넷에 연결하지 못했습니다"));
        a.web.loadUrl("about:blank");
        button(a, "다시 시도").performClick();
        assertEquals(SITE, shadowOf(a.web).getLastLoadedUrl());
        assertNull(label(a, "인터넷에 연결하지 못했습니다"));
    }

    @Test public void offline_ignoresFailuresOfImagesAndOtherParts() {
        MainActivity a = open();
        shadowOf(a.web).getWebViewClient().onReceivedError(a.web, request("https://dapi.kakao.com/x.png", false), (WebResourceError) null); // 오류 내용은 쓰지 않습니다
        assertNull(label(a, "인터넷에 연결하지 못했습니다"));
    }

    // ---------- 로그인: 앱이 Google에서 받아 웹 화면에 넘긴다
    @Test public void login_givesGoogleTokenToPage() {
        MainActivity a = open();
        a.login = (activity, result) -> result.token("ab\"c\\d.e-f_g");
        bridge(a).login();
        settle();
        assertEquals("window.whereuatLogin(\"ab\\\"c\\\\d.e-f_g\")", shadowOf(a.web).getLastEvaluatedJavascript());
    }

    @Test public void login_tellsPageWhyItFailed() {
        MainActivity a = open();
        a.login = (activity, result) -> result.failed("Google 로그인을 하지 못했습니다");
        bridge(a).login();
        settle();
        assertEquals("window.whereuatLoginFailed(\"Google 로그인을 하지 못했습니다\")", shadowOf(a.web).getLastEvaluatedJavascript());
    }

    @Test public void login_isIgnoredWhenAnotherSiteIsShowing() {
        MainActivity a = open();
        boolean[] asked = {false};
        a.login = (activity, result) -> asked[0] = true;
        a.web.loadUrl("https://example.com/");
        bridge(a).login();
        settle();
        assertFalse(asked[0]);
    }

    // ---------- 위치 공유: 웹 화면에서 켜면 앱이 열쇠를 받아 보낸다 (연결 단계 없음)
    @Test public void share_startsSendingWithKeyFromPage() {
        allowEverything();
        MainActivity a = open();
        bridge(a).share(TOKEN);
        settle();
        assertEquals(TOKEN, ShareService.token(c));
        assertTrue(ShareService.on(c));
        assertEquals(ShareService.class.getName(), shadowOf(c).getNextStartedService().getComponent().getClassName());
    }

    @Test public void share_ignoresKeyThatIsNotAKey() {
        MainActivity a = open();
        bridge(a).share("../tokens");
        settle();
        assertFalse(ShareService.on(c));
        assertEquals("", ShareService.token(c));
    }

    @Test public void share_isIgnoredWhenAnotherSiteIsShowing() {
        MainActivity a = open();
        a.web.loadUrl("https://example.com/");
        bridge(a).share(TOKEN);
        settle();
        assertFalse(ShareService.on(c));
    }

    @Test public void share_asksForLocationRightAwayWhenTurnedOn() {
        MainActivity a = open();
        bridge(a).share(TOKEN);
        settle();
        assertEquals(Manifest.permission.ACCESS_FINE_LOCATION, shadowOf(a).getLastRequestedPermission().requestedPermissions[0]);
    }

    @Test public void share_doesNotAskAgainEveryTimeTheAppOpens() {
        ShareService.prefs(c).edit().putString("token", TOKEN).putBoolean("on", true).apply();
        MainActivity a = open();
        bridge(a).share(TOKEN); // 웹 화면은 열릴 때마다 켜져 있다고 알려 줍니다
        settle();
        assertNull(shadowOf(a).getLastRequestedPermission());
    }

    @Test public void share_asksForNotificationsWhenLocationWasAlreadyAllowed() {
        allowLocation(); // 지도에서 내 위치를 보려고 먼저 허용한 경우
        MainActivity a = open();
        bridge(a).share(TOKEN);
        settle();
        assertEquals(Manifest.permission.POST_NOTIFICATIONS, shadowOf(a).getLastRequestedPermission().requestedPermissions[0]);
    }

    @Test public void shareOff_stopsSending() {
        allowEverything();
        ShareService.prefs(c).edit().putString("token", TOKEN).putBoolean("on", true).apply();
        MainActivity a = open();
        bridge(a).shareOff();
        settle();
        assertFalse(ShareService.on(c));
        assertEquals(ShareService.class.getName(), shadowOf(c).getNextStoppedService().getComponent().getClassName());
    }

    // ---------- 남은 권한은 지도 아래 띠로 알린다
    @Test public void bar_tellsNextPermissionWhileSharingIsNotFullySetUp() {
        allowLocation();
        ShareService.prefs(c).edit().putString("token", TOKEN).putBoolean("on", true).putBoolean("askedNote", true).apply();
        MainActivity a = open();
        assertNotNull(label(a, "항상 허용"));
        button(a, "항상 허용으로 바꾸기").performClick();
        assertEquals(Manifest.permission.ACCESS_BACKGROUND_LOCATION, shadowOf(a).getLastRequestedPermission().requestedPermissions[0]);
    }

    @Test public void bar_isHiddenWhenEverythingIsAllowed() {
        allowEverything();
        ShareService.prefs(c).edit().putString("token", TOKEN).putBoolean("on", true).apply();
        MainActivity a = open();
        assertNull(button(a, "항상 허용으로 바꾸기"));
        assertNull(button(a, "배터리 제한 풀기"));
    }

    @Test public void bar_isHiddenWhenNotSharing() {
        assertNull(button(open(), "위치 허용하기"));
    }

    // ---------- 지도에서 내 위치 보기
    private static final class Answer implements GeolocationPermissions.Callback {
        Boolean allowed; String origin;
        @Override public void invoke(String o, boolean allow, boolean retain) { origin = o; allowed = allow; }
    }

    @Test public void pageLocation_isAllowedWhenAppMayUseLocation() {
        allowLocation();
        MainActivity a = open();
        Answer ans = new Answer();
        shadowOf(a.web).getWebChromeClient().onGeolocationPermissionsShowPrompt("https://koredin417-rgb.github.io", ans);
        assertEquals(Boolean.TRUE, ans.allowed);
    }

    @Test public void pageLocation_asksUserFirstThenAnswersPage() {
        MainActivity a = open();
        Answer ans = new Answer();
        shadowOf(a.web).getWebChromeClient().onGeolocationPermissionsShowPrompt("https://koredin417-rgb.github.io", ans);
        assertNull(ans.allowed);
        assertEquals(Manifest.permission.ACCESS_FINE_LOCATION, shadowOf(a).getLastRequestedPermission().requestedPermissions[0]);
        allowLocation();
        a.onRequestPermissionsResult(shadowOf(a).getLastRequestedPermission().requestCode, new String[]{Manifest.permission.ACCESS_FINE_LOCATION}, new int[]{0});
        assertEquals(Boolean.TRUE, ans.allowed);
    }

    /** 실제 휴대폰의 웹 화면은 출처 끝에 "/"를 붙여 묻습니다. 이것을 남의 사이트로 보면 지도에서 내 위치를 영영 쓸 수 없습니다. */
    @Test public void pageLocation_isAllowedWhenOriginEndsWithSlash() {
        allowLocation();
        MainActivity a = open();
        Answer ans = new Answer();
        shadowOf(a.web).getWebChromeClient().onGeolocationPermissionsShowPrompt("https://koredin417-rgb.github.io/", ans);
        assertEquals(Boolean.TRUE, ans.allowed);
    }

    @Test public void pageLocation_isRefusedForOtherSitesWithSlash() {
        allowLocation();
        MainActivity a = open();
        Answer ans = new Answer();
        shadowOf(a.web).getWebChromeClient().onGeolocationPermissionsShowPrompt("https://example.com/", ans);
        assertEquals(Boolean.FALSE, ans.allowed);
    }

    @Test public void pageLocation_isRefusedForOtherSites() {
        allowLocation();
        MainActivity a = open();
        Answer ans = new Answer();
        shadowOf(a.web).getWebChromeClient().onGeolocationPermissionsShowPrompt("https://example.com", ans);
        assertEquals(Boolean.FALSE, ans.allowed);
    }

    // ---------- 앱 설정 화면
    @Test public void settings_opensFromPageAndBackReturnsToMap() {
        MainActivity a = open();
        bridge(a).settings();
        settle();
        assertNotNull(label(a, "버전 " + Updater.version(c)));
        assertEquals(View.GONE, a.findViewById(android.R.id.content).findViewWithTag("map").getVisibility());
        a.onBackPressed();
        assertNull(label(a, "버전 " + Updater.version(c)));
        assertEquals(View.VISIBLE, a.web.getVisibility());
        assertFalse(a.isFinishing());
    }

    @Test public void settings_opensFromNotification() {
        MainActivity a = Robolectric.buildActivity(MainActivity.class, new Intent().putExtra("settings", true)).setup().get();
        assertNotNull(label(a, "버전 " + Updater.version(c)));
        button(a, "지도로 돌아가기").performClick();
        assertNull(label(a, "버전 " + Updater.version(c)));
    }

    @Test public void settings_saysHowToTurnSharingOnWhenOff() {
        MainActivity a = Robolectric.buildActivity(MainActivity.class, new Intent().putExtra("settings", true)).setup().get();
        assertNotNull(label(a, "가족 화면에서 내 위치 공유를 켜면"));
    }
}
