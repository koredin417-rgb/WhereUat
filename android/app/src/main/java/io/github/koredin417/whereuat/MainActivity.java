package io.github.koredin417.whereuat;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

/** WhereUat 웹 화면을 앱 안에 띄우고, 웹이 못 하는 것(Google 로그인, 화면이 꺼진 동안의 위치 전송, 권한)을 맡습니다. */
public class MainActivity extends Activity implements WebBridge.Host {
    static final String WEB = "https://koredin417-rgb.github.io/WhereUat/";
    // 색 번호: 바탕, 지도 아래 띠, 글자(진한·보통·옅은), 버튼, 주 버튼과 그 글자. 웹 화면의 어두운 모드와 밝은 모드에 맞춘 두 벌입니다
    private static final int BG = 0, BAR = 1, INK = 2, SOFT = 3, DIM = 4, KEY = 5, MAIN = 6, ON_MAIN = 7, NAV = 8; // NAV: 맨 아래 표시줄. 그 위에 닿는 웹 화면의 탭 줄과 같은 색
    private static final int[] DARK = {0xFF0B0E12, 0xFF1B212A, Color.WHITE, 0xFFB4BDC9, 0xFF8D97A5, 0xFF232A34, 0xFF74B4FF, 0xFF0B1420, 0xFF14181E};
    private static final int[] LIGHT = {0xFFF3F5F8, Color.WHITE, 0xFF131920, 0xFF566170, 0xFF606B79, 0xFFE1E6ED, 0xFF1660C4, Color.WHITE, Color.WHITE};
    private int[] pal = DARK;
    private FrameLayout root;
    WebView web;
    Login login = new GoogleLogin();
    private LinearLayout map, box, bar, offline;
    private ScrollView settings;
    private boolean front, blank; // 앱이 화면에 있는지, 웹 화면이 뒤에서 꺼져 다시 불러와야 하는지
    private final Runnable still = () -> web.pauseTimers();
    private GeolocationPermissions.Callback geoAnswer;
    private String geoOrigin;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        root = new FrameLayout(this);
        root.setFitsSystemWindows(true);

        map = column(); map.setTag("map");
        openWeb();
        offline = column(); offline.setGravity(Gravity.CENTER); offline.setPadding(dp(24), dp(24), dp(24), dp(24)); offline.setVisibility(View.GONE);
        bar = column(); bar.setPadding(dp(16), dp(10), dp(16), dp(14)); bar.setVisibility(View.GONE);
        map.addView(offline, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        map.addView(bar);

        settings = new ScrollView(this);
        box = column(); box.setPadding(dp(24), dp(40), dp(24), dp(24));
        settings.addView(box);

        // 웹 화면이 뜨기 전에 마지막으로 본 밝기로 칠해 둡니다. 그 뒤 휴대폰의 다크 모드가 바뀌었으면 웹 화면도 휴대폰을 따르므로 휴대폰에 맞춥니다
        SharedPreferences p = ShareService.prefs(this);
        String mode = p.getString("theme", "");
        paint(!mode.isEmpty() && p.getBoolean("themeNight", false) == night() ? mode.equals("light") : !night());
        root.addView(map); root.addView(settings);
        setContentView(root);
        if (b == null || web.restoreState(b) == null) web.loadUrl(WEB);
        show(getIntent().getBooleanExtra("settings", false));
    }

    @SuppressLint("SetJavaScriptEnabled") // WhereUat 화면만 띄우고, 다른 사이트는 브라우저로 넘깁니다
    private void openWeb() {
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true); // 로그인을 기억합니다
        web.addJavascriptInterface(new WebBridge(this), WebBridge.NAME);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Asks());
        web.setBackgroundColor(pal[BG]);
        map.addView(web, 0, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); show(i.getBooleanExtra("settings", false)); }
    @Override protected void onResume() {
        super.onResume();
        front = true;
        root.removeCallbacks(still); web.resumeTimers(); web.onResume();
        if (blank) { blank = false; web.loadUrl(WEB); }
        ShareService.start(this);
        Updater.check(this, Updater.SOON, this::checked); // 화면을 열 때마다 보되 10분 안에는 다시 묻지 않습니다
        tellApp(); // 설정에서 설치 허용을 켜고 돌아왔을 수 있습니다
        redraw();
    }
    /** 화면이 20초 뒤에 서버 연결을 끊으므로(family.js) 그 뒤에 화면의 타이머도 모두 멈춥니다. */
    @Override protected void onPause() { front = false; web.onPause(); root.postDelayed(still, 30_000); super.onPause(); }
    @Override protected void onDestroy() { root.removeCallbacks(still); web.destroy(); super.onDestroy(); }
    @Override public void onBackPressed() {
        if (settings.getVisibility() == View.VISIBLE) show(false);
        else if (trusted()) web.evaluateJavascript("!!(window.appBack&&window.appBack())", v -> { if (!"true".equals(v)) leave(); }); // 떠 있는 창이나 경로부터 닫습니다 (tabs.js)
        else leave();
    }
    private void leave() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override public void onRequestPermissionsResult(int r, String[] p, int[] g) {
        if (geoAnswer != null) { geoAnswer.invoke(geoOrigin, ShareService.canLocate(this), false); geoAnswer = null; }
        if (r == Alerts.ASK && p.length > 0) Alerts.prefs(this).edit().putBoolean("asked", true).apply(); // 다른 권한 창에 밀려 뜨지 못했으면 다음에 다시 묻습니다
        if (r == 1 && !ShareService.canLocate(this) && !shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION)) appSettings(); // 두 번 거부하면 설정에서만 바꿀 수 있습니다
        if (r == 6 && p.length > 0 && !exact() && !shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION)) appSettings();
        ShareService.start(this); redraw();
    }

    // ---------- 웹 화면이 부르는 것 (WebBridge.Host)
    @Override public boolean trusted() { return ours(web.getUrl()); }

    @Override public void login() {
        login.start(this, new Login.Result() {
            @Override public void token(String t) { tell("whereuatLogin", t); }
            @Override public void failed(String m) { tell("whereuatLoginFailed", m); }
        });
    }
    private void tell(String fn, String arg) { if (trusted()) web.evaluateJavascript("window." + fn + "(" + JSONObject.quote(arg) + ")", null); }

    /** 웹 화면은 열릴 때마다 공유가 켜져 있다고 알려 줍니다. 새로 켰을 때만 권한을 바로 묻습니다. */
    @Override public void share(String token) {
        boolean fresh = !ShareService.on(this) || !token.equals(ShareService.token(this));
        ShareService.prefs(this).edit().putString("token", token).putBoolean("on", true).apply();
        if (fresh) next(); else ShareService.start(this);
        redraw();
    }

    @Override public void shareOff() {
        ShareService.prefs(this).edit().putBoolean("on", false).apply();
        stopService(new Intent(this, ShareService.class));
        redraw();
    }

    @Override public void settings() { show(true); }

    /** 초절전 시간. 바뀌었을 때만 서비스를 다시 맞춥니다. */
    @Override public void quiet(String hours) {
        if (hours.equals(ShareService.prefs(this).getString("quiet", ""))) return;
        ShareService.prefs(this).edit().putString("quiet", hours).apply();
        ShareService.start(this);
    }

    /** 위치와 함께 보낼 상태. 다음에 위치를 보낼 때부터 따르므로 서비스를 깨우지 않습니다. */
    @Override public void states(String keys) { ShareService.prefs(this).edit().putString("states", keys).apply(); }

    @Override public void rides(String json) { if (Rides.set(this, json)) ShareService.start(this); }

    // ---------- 설정 탭의 앱 카드: 버전과 업데이트를 웹 화면에서 바로
    @Override public void appInfo() { tellApp(); }

    /** 설치 허용이 꺼져 있으면 그 설정을 열고, 켜져 있으면 지금 새 버전을 확인해 설치합니다. */
    @Override public void update() {
        if (!Updater.allowed(this)) { open(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); return; }
        if (Updater.check(this, 0, this::checked)) Updater.say(this, "새 버전을 확인하고 있습니다");
        checked();
    }

    private void checked() { redraw(); tellApp(); }

    /** 설치된 버전, 설치 허용 여부, 업데이트 상태를 웹 화면에 알려 줍니다 (window.whereuatApp). 웹 화면이 아직 준비되지 않았으면 아무 일도 없습니다. */
    private void tellApp() {
        if (!trusted()) return;
        try {
            String j = new JSONObject().put("name", Updater.version(this)).put("code", Updater.installed(this)).put("allowed", Updater.allowed(this)).put("status", Updater.status(this))
                    .put("got", Alerts.prefs(this).getInt("got", 0)).put("blocked", Alerts.blocked(this)).toString();
            web.evaluateJavascript("window.whereuatApp&&window.whereuatApp(" + JSONObject.quote(j) + ")", null);
        } catch (org.json.JSONException e) { /* 알리지 못해도 앱은 그대로 */ }
    }

    /**
     * 가족 알림 설정을 받아 둡니다. 알릴 것이 생겼는데 알림 권한이 없으면 한 번 묻습니다 (Android 13부터).
     * 알림은 위치 공유가 도는 동안에만 보므로 공유가 켜져 있을 때 묻습니다. 위치 권한이 아직 없을 때는 그쪽 창과 겹치지 않게 미룹니다.
     */
    @Override public void alerts(String json) {
        if (!Alerts.set(this, json) || Build.VERSION.SDK_INT < 33 || ShareService.has(this, Manifest.permission.POST_NOTIFICATIONS)) return;
        if (ShareService.on(this) && ShareService.canLocate(this) && !Alerts.prefs(this).getBoolean("asked", false)) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, Alerts.ASK);
    }

    /** 웹 화면의 밝기를 기억해 두고, 바뀌었으면 앱이 그리는 부분도 같은 색으로 바꿉니다. */
    @Override public void theme(boolean light) {
        ShareService.prefs(this).edit().putString("theme", light ? "light" : "dark").putBoolean("themeNight", night()).apply();
        if (light != (pal == LIGHT)) paint(light);
    }

    private boolean night() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }

    /** 창 바탕, 위아래 표시줄, 앱이 직접 그리는 화면을 웹 화면의 바탕색으로 맞춥니다. 밝은 바탕에서는 표시줄의 아이콘을 어둡게 합니다. */
    private void paint(boolean light) {
        pal = light ? LIGHT : DARK;
        Window w = getWindow();
        w.setBackgroundDrawable(new ColorDrawable(pal[BG]));
        w.setStatusBarColor(pal[BG]); w.setNavigationBarColor(pal[NAV]);
        View d = w.getDecorView();
        int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR; // Android 10까지는 이것으로, 11부터는 아래 것도 함께
        d.setSystemUiVisibility(light ? d.getSystemUiVisibility() | flags : d.getSystemUiVisibility() & ~flags);
        if (Build.VERSION.SDK_INT >= 30 && w.getInsetsController() != null) {
            int bars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            w.getInsetsController().setSystemBarsAppearance(light ? bars : 0, bars);
        }
        root.setBackgroundColor(pal[BG]); web.setBackgroundColor(pal[BG]); bar.setBackgroundColor(pal[BAR]);
        if (offline.getVisibility() == View.VISIBLE) drawOffline();
        redraw();
    }

    // ---------- 웹 화면
    /** 우리 사이트의 주소인지. 위치 권한은 주소가 아니라 출처(https://호스트)로 물어 와서 경로가 없을 수 있습니다. */
    private static boolean ours(String url) {
        if (url == null) return false;
        Uri u = Uri.parse(url), w = Uri.parse(WEB);
        String path = u.getPath();
        return "https".equals(u.getScheme()) && w.getHost().equals(u.getHost()) && (path == null || path.isEmpty() || path.startsWith(w.getPath()));
    }

    /** 위치를 묻는 출처가 우리 사이트인지. 출처는 주소가 아니라 "https://호스트/"로 옵니다 (끝의 "/"는 있을 수도 없을 수도 있습니다). */
    private static boolean oursOrigin(String origin) {
        if (origin == null) return false;
        Uri u = Uri.parse(origin), w = Uri.parse(WEB);
        return "https".equals(u.getScheme()) && w.getHost().equals(u.getHost()) && u.getPort() == -1;
    }

    private final class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (!r.isForMainFrame() || ours(r.getUrl().toString())) return false;
            open(new Intent(Intent.ACTION_VIEW, r.getUrl())); // 다른 사이트와 전화, 지도 앱 링크는 밖에서 엽니다
            return true;
        }
        /** 웹 화면의 프로세스가 죽었을 때. 처리하지 않으면 Android가 위치를 보내는 서비스까지 앱을 통째로 끕니다. */
        @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
            if (v != web) return true;
            map.removeView(web); web.destroy(); geoAnswer = null;
            openWeb();
            if (front) web.loadUrl(WEB); else blank = true;
            return true;
        }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return;
            drawOffline();
            web.setVisibility(View.GONE); offline.setVisibility(View.VISIBLE);
        }
    }

    private final class Asks extends WebChromeClient {
        /** 지도에서 내 위치를 보려면 앱에 위치 권한이 있어야 합니다. */
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!oursOrigin(origin)) { cb.invoke(origin, false, false); return; }
            if (ShareService.canLocate(MainActivity.this)) { cb.invoke(origin, true, false); return; }
            geoOrigin = origin; geoAnswer = cb;
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 3);
        }
    }

    // ---------- 권한
    private boolean exact() { return ShareService.has(this, Manifest.permission.ACCESS_FINE_LOCATION); }
    private boolean ready() { return exact() && ShareService.canBackground(this) && unrestricted(); }
    private boolean unrestricted() { return getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()); }

    /** 공유에 아직 필요한 것: {설명, 버튼}. 없으면 null. */
    private String[] todo() {
        if (!ShareService.on(this) || ready()) return null;
        if (!ShareService.canLocate(this)) return new String[]{"위치를 허용해야 가족에게 보낼 수 있습니다.", "위치 허용하기"};
        if (!exact()) return new String[]{"대략 위치는 2km까지 어긋나 가족에게 보내지 않습니다. 정확한 위치를 켜 주세요.", "정확한 위치 허용하기"};
        if (!ShareService.canBackground(this)) return new String[]{"휴대폰을 다시 켜도 이어지게 위치를 \"항상 허용\"으로 바꿔 주세요.", "항상 허용으로 바꾸기"};
        return new String[]{"절전 기능이 공유를 멈추지 않게 배터리 제한을 풀어 주세요.", "배터리 제한 풀기"};
    }

    /** 남은 권한을 한 번에 하나씩 묻습니다. Android는 위치와 "항상 허용"을 함께 물을 수 없습니다. */
    private void next() {
        ShareService.start(this);
        SharedPreferences p = ShareService.prefs(this);
        boolean notes = Build.VERSION.SDK_INT >= 33 && !ShareService.has(this, Manifest.permission.POST_NOTIFICATIONS);
        if (!ShareService.canLocate(this)) {
            requestPermissions(notes ? new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS}
                    : new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
            p.edit().putBoolean("askedNote", true).apply();
        } else if (notes && !p.getBoolean("askedNote", false)) { // 공유 중 알림과 업데이트 알림. 한 번만 묻습니다
            p.edit().putBoolean("askedNote", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 4);
        } else if (!exact()) requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 6);
        else if (!ShareService.canBackground(this)) requestPermissions(new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION}, 2);
        else if (!unrestricted()) open(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
        redraw();
    }

    // ---------- 화면 그리기
    private void show(boolean set) {
        settings.setVisibility(set ? View.VISIBLE : View.GONE);
        map.setVisibility(set ? View.GONE : View.VISIBLE);
        redraw();
    }

    private void redraw() {
        if (isFinishing() || isDestroyed() || box == null) return;
        String[] todo = todo();
        bar.removeAllViews();
        bar.setVisibility(todo == null ? View.GONE : View.VISIBLE);
        if (todo != null) { text(bar, todo[0], 14, SOFT); button(bar, todo[1], true, v -> next()); }
        if (settings.getVisibility() == View.VISIBLE) draw(todo);
    }

    private void drawOffline() {
        offline.removeAllViews();
        text(offline, "인터넷에 연결하지 못했습니다", 20, INK);
        text(offline, "연결을 확인한 뒤 다시 시도해 주세요. 위치 공유는 연결되면 이어집니다.", 15, SOFT);
        button(offline, "다시 시도", true, x -> { offline.setVisibility(View.GONE); web.setVisibility(View.VISIBLE); web.loadUrl(WEB); });
    }

    private void draw(String[] todo) {
        box.removeAllViews();
        boolean on = ShareService.on(this);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.logo);
        box.addView(logo, new LinearLayout.LayoutParams(dp(108), dp(108)));
        text(box, !on ? "위치 공유가 꺼져 있습니다" : exact() ? "위치를 공유하고 있습니다" : "위치 권한이 필요합니다", 24, INK);
        text(box, !on ? "지도 화면의 가족 화면에서 내 위치 공유를 켜면, 화면이 꺼져 있어도 이 앱이 위치를 보냅니다." : todo != null ? todo[0] : "화면이 꺼져 있어도 계속 보냅니다.", 16, SOFT);
        if (todo != null) button(box, todo[1], true, v -> next());
        button(box, "지도로 돌아가기", todo == null, v -> show(false));
        if (on) text(box, "공유를 끄려면 가족 화면에서 내 위치 공유를 끄세요. 저장된 마지막 위치도 함께 지워집니다.", 14, DIM);

        String status = Updater.status(this); // 맨 아래: 지금 버전과 새 버전 확인
        text(box, "버전 " + Updater.version(this) + (status.isEmpty() ? "" : " · " + status), 14, DIM);
        if (!Updater.allowed(this)) {
            text(box, "새 버전이 나오면 스스로 설치하도록 이 앱의 \"앱 설치\"를 허용해 주세요. 한 번만 하면 됩니다.", 14, SOFT);
            button(box, "자동 업데이트 허용하기", false, v -> open(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))));
        }
        button(box, "업데이트 확인", false, v -> {
            if (Updater.check(this, 0, this::redraw)) { Updater.say(this, "새 버전을 확인하고 있습니다"); redraw(); }
        });
    }

    private LinearLayout column() { LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); return l; }

    private void text(LinearLayout to, String s, int size, int tone) {
        TextView t = new TextView(this);
        t.setText(s); t.setTextSize(size); t.setTextColor(pal[tone]); t.setPadding(0, dp(8), 0, dp(8));
        to.addView(t);
    }

    /** 버튼은 아이콘만 보입니다. 이름은 화면 읽기와 길게 눌렀을 때 뜨는 글에 남깁니다. */
    private void button(LinearLayout to, String s, boolean main, View.OnClickListener f) {
        Button b = new Button(this);
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(14)); g.setColor(pal[main ? MAIN : KEY]);
        Drawable icon = getDrawable(icon(s)).mutate();
        icon.setTint(pal[main ? ON_MAIN : INK]);
        LayerDrawable both = new LayerDrawable(new Drawable[]{g, icon});
        both.setLayerGravity(1, Gravity.CENTER); both.setLayerSize(1, dp(24), dp(24));
        b.setBackground(both); b.setContentDescription(s); b.setTooltipText(s); b.setOnClickListener(f);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(dp(72), dp(52));
        p.topMargin = dp(12);
        to.addView(b, p);
    }

    private static int icon(String name) {
        return name.contains("배터리") ? R.drawable.ic_batt : name.contains("허용") && name.contains("업데이트") ? R.drawable.ic_down
                : name.contains("허용") ? R.drawable.ic_pin : name.contains("지도") ? R.drawable.ic_map : R.drawable.ic_refresh; // 남은 것: 업데이트 확인, 다시 시도
    }

    private void appSettings() { open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); }
    private void open(Intent i) { try { startActivity(i); } catch (ActivityNotFoundException e) { redraw(); } }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
