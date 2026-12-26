package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.content.Intent;
import android.content.res.TypedArray;
import android.graphics.drawable.ColorDrawable;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.TextView;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

/** 밝은 화면과 어두운 화면: 웹 화면이 알려 주는 밝기에 앱이 그리는 부분을 맞추고, 웹 화면은 휴대폰의 다크 모드를 따릅니다. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class ThemeTest {
    private static final int LIGHT = 0xFFF3F5F8, DARK = 0xFF0B0E12;
    private static final int LIGHT_BARS = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
    private final Application c = RuntimeEnvironment.getApplication();

    @Before public void setUp() { ShareService.prefs(c).edit().putLong("upAt", System.currentTimeMillis()).apply(); } // 새 버전 확인은 여기서 보지 않습니다

    private ActivityController<MainActivity> start() { return Robolectric.buildActivity(MainActivity.class, new Intent(Intent.ACTION_MAIN)).setup(); }
    private WebBridge bridge(MainActivity a) { return (WebBridge) shadowOf(a.web).getJavascriptInterface("WhereUatApp"); }
    private static void settle() { shadowOf(Looper.getMainLooper()).idle(); }
    private static int background(View v) { return ((ColorDrawable) v.getBackground()).getColor(); }
    private static int iconFlags(MainActivity a) { return a.getWindow().getDecorView().getSystemUiVisibility() & LIGHT_BARS; }

    /** 웹 화면이 prefers-color-scheme을 정할 때 읽는 값. */
    private static boolean lightTheme(MainActivity a) {
        TypedArray t = a.getTheme().obtainStyledAttributes(new int[]{android.R.attr.isLightTheme});
        try { assertTrue(t.hasValue(0)); return t.getBoolean(0, true); } finally { t.recycle(); }
    }

    private static String name(TextView t) { CharSequence d = t.getContentDescription(); return t.getText().length() > 0 || d == null ? t.getText().toString() : d.toString(); } // 아이콘만 있는 버튼은 이름으로 찾습니다
    private static TextView shown(View v, String text) {
        if (v.getVisibility() != View.VISIBLE) return null;
        if (v instanceof TextView && name((TextView) v).contains(text)) return (TextView) v;
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) {
            TextView t = shown(((ViewGroup) v).getChildAt(i), text);
            if (t != null) return t;
        }
        return null;
    }

    private void assertPainted(MainActivity a, int color) {
        assertEquals(color, a.getWindow().getStatusBarColor());
        assertEquals(color == LIGHT ? 0xFFFFFFFF : 0xFF14181E, a.getWindow().getNavigationBarColor()); // 맨 아래 표시줄은 그 위의 탭 줄과 같은 색
        assertEquals(color, background(a.getWindow().getDecorView()));
        assertEquals(color, background((View) a.web.getParent().getParent())); // 웹 화면 둘레의 바탕
        assertEquals(color == LIGHT ? LIGHT_BARS : 0, iconFlags(a)); // 밝은 바탕에서는 표시줄 아이콘이 어둡게
    }

    // ---------- 웹 화면이 알려 주는 밝기 (WhereUatApp.theme)
    @Test public void theme_paintsWindowAndBarsLikeThePage() {
        MainActivity a = start().get();
        bridge(a).theme("dark");
        settle();
        assertPainted(a, DARK);
        bridge(a).theme("light");
        settle();
        assertPainted(a, LIGHT);
        assertEquals("light", ShareService.prefs(c).getString("theme", ""));
    }

    @Test public void theme_ignoresAnythingElse() {
        MainActivity a = start().get();
        bridge(a).theme("dark");
        bridge(a).theme("blue");
        bridge(a).theme(null);
        bridge(a).theme("");
        settle();
        assertPainted(a, DARK);
        assertEquals("dark", ShareService.prefs(c).getString("theme", ""));
    }

    @Test public void theme_isIgnoredWhenAnotherSiteIsShowing() {
        MainActivity a = start().get();
        bridge(a).theme("dark");
        settle();
        a.web.loadUrl("https://example.com/");
        bridge(a).theme("light");
        settle();
        assertPainted(a, DARK);
    }

    @Test public void theme_recolorsScreensTheAppDrawsItself() {
        MainActivity a = Robolectric.buildActivity(MainActivity.class, new Intent().putExtra("settings", true)).setup().get();
        bridge(a).theme("dark");
        settle();
        int darkText = shown(a.findViewById(android.R.id.content), "위치 공유가 꺼져 있습니다").getCurrentTextColor();
        bridge(a).theme("light");
        settle();
        int lightText = shown(a.findViewById(android.R.id.content), "위치 공유가 꺼져 있습니다").getCurrentTextColor();
        assertEquals(0xFFFFFFFF, darkText);
        assertEquals(0xFF131920, lightText);
        assertTrue(shown(a.findViewById(android.R.id.content), "지도로 돌아가기") instanceof Button);
    }

    // ---------- 앱을 열 때: 웹 화면이 뜨기 전에 칠해 둔다
    @Test public void start_usesTheModeThePageHadLastTime() {
        ShareService.prefs(c).edit().putString("theme", "dark").putBoolean("themeNight", false).apply(); // 휴대폰은 밝은 모드, 웹 화면은 어두웠음
        assertPainted(start().get(), DARK);
    }

    @Test public void start_followsPhoneWhenNothingIsRemembered() {
        assertPainted(start().get(), LIGHT);
    }

    @Config(qualifiers = "night")
    @Test public void start_followsPhoneInDarkModeWhenNothingIsRemembered() {
        assertPainted(start().get(), DARK);
    }

    @Config(qualifiers = "night")
    @Test public void start_followsPhoneWhenItsDarkModeChangedSinceLastTime() {
        ShareService.prefs(c).edit().putString("theme", "light").putBoolean("themeNight", false).apply(); // 낮에 밝게 쓰다가 닫았고, 지금은 다크 모드
        assertPainted(start().get(), DARK);
    }

    // ---------- 웹 화면의 prefers-color-scheme은 휴대폰의 다크 모드를 따른다 (WebView는 테마의 isLightTheme을 읽습니다)
    @Test public void page_seesLightWhenPhoneIsLight() {
        assertTrue(lightTheme(start().get()));
    }

    @Config(qualifiers = "night")
    @Test public void page_seesDarkWhenPhoneIsDark() {
        assertFalse(lightTheme(start().get()));
    }

    @Test public void page_followsWhenPhoneSwitchesWhileAppIsOpen() {
        ActivityController<MainActivity> s = start();
        MainActivity a = s.get();
        assertTrue(lightTheme(a));
        RuntimeEnvironment.setQualifiers("+night");
        s.configurationChange();
        assertSame(a, s.get()); // 화면을 다시 만들지 않으므로 웹 화면도 다시 불러오지 않습니다
        assertFalse(lightTheme(a));
        RuntimeEnvironment.setQualifiers("+notnight");
        s.configurationChange();
        assertTrue(lightTheme(a));
    }
}
