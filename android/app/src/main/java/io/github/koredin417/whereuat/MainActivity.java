package io.github.koredin417.whereuat;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** 지도는 로그인되어 있는 브라우저 화면으로 열고, 여기서는 연결과 권한만 다룹니다. */
public class MainActivity extends Activity {
    private static final String WEB = "https://koredin417-rgb.github.io/WhereUat/";
    private LinearLayout box;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Intent i = getIntent();
        boolean plain = Intent.ACTION_MAIN.equals(i.getAction()) && !i.getBooleanExtra("settings", false);
        if (b == null && plain && ShareService.on(this) && ready()) { ShareService.start(this); openMap(); finish(); return; } // 다 켜져 있으면 바로 지도로
        ScrollView s = new ScrollView(this);
        s.setFitsSystemWindows(true);
        box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(24), dp(40), dp(24), dp(24));
        s.addView(box);
        setContentView(s);
        if (b == null) connect(i);
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); connect(i); }
    @Override protected void onResume() {
        super.onResume();
        if (box == null) return;
        ShareService.start(this);
        Updater.check(this, Updater.SOON, this::redraw); // 화면을 열 때마다 보되 10분 안에는 다시 묻지 않습니다
        draw();
    }
    private void redraw() { if (!isFinishing() && !isDestroyed()) draw(); }
    @Override public void onRequestPermissionsResult(int r, String[] p, int[] g) {
        if (r == 1 && !ShareService.canLocate(this) && !shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION)) appSettings(); // 두 번 거부하면 설정에서만 바꿀 수 있습니다
        ShareService.start(this); draw();
    }

    /** 아무 웹페이지나 이 링크를 열 수 있으므로, 사람이 확인해야만 연결합니다. */
    private void connect(Intent i) {
        Uri u = i.getData();
        if (!Intent.ACTION_VIEW.equals(i.getAction()) || u == null || !u.isHierarchical()) return;
        String t = u.getQueryParameter("t");
        if (t == null || !t.matches("[0-9a-f]{40}")) return;
        if (t.equals(ShareService.token(this)) && ShareService.on(this)) return;
        new AlertDialog.Builder(this).setTitle("위치 공유를 시작할까요?")
                .setMessage("WhereUat 가족 그룹에 이 휴대폰의 위치를 계속 보냅니다.\n\n방금 WhereUat 가족 화면에서 \"앱과 연결하기\"를 직접 눌렀을 때만 시작하세요.")
                .setNegativeButton("취소", null)
                .setPositiveButton("시작", (d, w) -> { ShareService.prefs(this).edit().putString("token", t).putBoolean("on", true).apply(); next(); })
                .show();
    }

    private boolean ready() { return ShareService.canBackground(this) && unrestricted(); }
    private boolean unrestricted() { return getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()); }

    /** 남은 권한을 한 번에 하나씩 묻습니다. Android는 위치와 "항상 허용"을 함께 물을 수 없습니다. */
    private void next() {
        ShareService.start(this);
        if (!ShareService.canLocate(this)) {
            requestPermissions(Build.VERSION.SDK_INT >= 33
                    ? new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS}
                    : new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 1);
        } else if (!ShareService.canBackground(this)) requestPermissions(new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION}, 2);
        else if (!unrestricted()) open(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
        draw();
    }

    private void draw() {
        box.removeAllViews();
        boolean linked = !ShareService.token(this).isEmpty(), on = ShareService.on(this);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.logo);
        box.addView(logo, new LinearLayout.LayoutParams(dp(108), dp(108)));
        text(!linked ? "가족 그룹에 연결해 주세요" : !on ? "위치 공유를 껐습니다" : ShareService.canLocate(this) ? "위치를 공유하고 있습니다" : "위치 권한이 필요합니다", 24, Color.WHITE);
        if (!linked) {
            text("WhereUat에 로그인하고, 가족 화면에서 내 위치 공유를 켠 뒤 \"화면이 꺼져도 공유\" 안의 \"앱과 연결하기\"를 누르세요.\n\n평소 쓰는 브라우저에 이미 로그인되어 있다면 그 브라우저에서 여는 것이 가장 쉽습니다.", 16, 0xFFB4BDC9);
            button("WhereUat 열기", true, v -> openMap());
            update();
            return;
        }
        text(!on ? "다시 켤 때까지 이 휴대폰은 위치를 보내지 않습니다." : !ShareService.canLocate(this) ? "위치를 허용해야 가족에게 보낼 수 있습니다."
                : !ShareService.canBackground(this) ? "휴대폰을 다시 켜도 이어지게 위치를 \"항상 허용\"으로 바꿔 주세요." : !unrestricted() ? "절전 기능이 공유를 멈추지 않게 배터리 제한을 풀어 주세요." : "화면이 꺼져 있어도 계속 보냅니다.", 16, 0xFFB4BDC9);
        if (on && !ready()) button(!ShareService.canLocate(this) ? "위치 허용하기" : !ShareService.canBackground(this) ? "항상 허용으로 바꾸기" : "배터리 제한 풀기", true, v -> next());
        button("지도 열기", !on || ready(), v -> openMap());
        button(on ? "위치 공유 끄기" : "위치 공유 켜기", false, v -> {
            ShareService.prefs(this).edit().putBoolean("on", !on).apply();
            if (on) { stopService(new Intent(this, ShareService.class)); draw(); } else next();
        });
        if (on) text("마지막 위치까지 지우려면 WhereUat 가족 화면에서 내 위치 공유를 끄세요.", 14, 0xFF8D97A5);
        update();
    }

    /** 화면 맨 아래: 지금 버전과 새 버전 확인. */
    private void update() {
        String status = Updater.status(this);
        text("버전 " + Updater.version(this) + (status.isEmpty() ? "" : " · " + status), 14, 0xFF8D97A5);
        if (!Updater.allowed(this)) {
            text("새 버전이 나오면 스스로 설치하도록 이 앱의 \"앱 설치\"를 허용해 주세요. 한 번만 하면 됩니다.", 14, 0xFFB4BDC9);
            button("자동 업데이트 허용하기", false, v -> open(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))));
        }
        button("업데이트 확인", false, v -> {
            if (Updater.check(this, 0, this::redraw)) { Updater.say(this, "새 버전을 확인하고 있습니다"); draw(); }
        });
    }

    private void text(String s, int size, int color) {
        TextView t = new TextView(this);
        t.setText(s); t.setTextSize(size); t.setTextColor(color); t.setPadding(0, dp(8), 0, dp(8));
        box.addView(t);
    }

    private void button(String s, boolean main, View.OnClickListener f) {
        Button b = new Button(this);
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(10)); g.setColor(main ? 0xFF74B4FF : 0xFF232A34);
        b.setBackground(g); b.setText(s); b.setAllCaps(false); b.setTextSize(16); b.setTextColor(main ? 0xFF0B1420 : Color.WHITE); b.setOnClickListener(f);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(52));
        p.topMargin = dp(12);
        box.addView(b, p);
    }

    /** 앱 안 화면(Custom Tab)에서는 Google 로그인 창이 따로 떨어져 로그인이 끝나지 않는 브라우저가 있어, 브라우저에서 바로 엽니다. */
    private void openMap() { open(new Intent(Intent.ACTION_VIEW, Uri.parse(WEB))); }

    private void appSettings() { open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); }
    private void open(Intent i) { try { startActivity(i); } catch (ActivityNotFoundException e) { draw(); } }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
