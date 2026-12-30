package io.github.koredin417.whereuat;

import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;

/** 웹 화면(family.js)이 window.WhereUatApp으로 부르는 것. 웹 스레드에서 불리므로 화면 스레드로 넘깁니다. */
final class WebBridge {
    interface Host {
        boolean trusted(); // 지금 보이는 것이 WhereUat 화면일 때만 듣습니다
        void login();
        void share(String token);
        void shareOff();
        void settings();
        void alerts(String json); // 가족 알림 설정. 빈 글이면 모두 지웁니다
        void quiet(String hours); void rides(String json); // 초절전 시간 "HH:MM-HH:MM". 빈 글이면 끕니다
        void states(String keys); // 위치와 함께 보낼 휴대폰 상태 "snd,mov,net,call,ear" 가운데 켠 것. 빈 글이면 모두 끕니다
        void theme(boolean light);
        void appInfo(); // 설치된 버전과 업데이트 상태를 웹 화면에 알려 달라는 것
        void update();  // 지금 새 버전을 확인해 설치
    }

    static final String NAME = "WhereUatApp";
    private final Host host;
    private final Handler main = new Handler(Looper.getMainLooper());

    WebBridge(Host host) { this.host = host; }

    private void run(Runnable r) { main.post(() -> { if (host.trusted()) r.run(); }); }

    @JavascriptInterface public void login() { run(host::login); }
    @JavascriptInterface public void share(String token) { if (token != null && token.matches("[0-9a-f]{40}")) run(() -> host.share(token)); }
    @JavascriptInterface public void shareOff() { run(host::shareOff); }
    @JavascriptInterface public void settings() { run(host::settings); }
    /** 너무 긴 것(64KB 초과)은 받지 않습니다. 내용은 Alerts.set이 확인합니다. */
    @JavascriptInterface public void alerts(String json) {
        String j = json == null ? "" : json;
        if (j.length() <= AlertConfig.MAX) run(() -> host.alerts(j));
    }
    /** 설정 탭의 앱 카드가 부릅니다. 답은 window.whereuatApp(글)로 돌아갑니다. */
    @JavascriptInterface public void appInfo() { run(host::appInfo); }
    @JavascriptInterface public void quiet(String hours) { String h = Hours.parse(hours) == null ? "" : hours; run(() -> host.quiet(h)); }
    @JavascriptInterface public void states(String keys) { String k = States.pick(keys); run(() -> host.states(k)); }
    /** 탑승 알림을 켠 경로들. 내용은 Rides.set이 확인합니다. */
    @JavascriptInterface public void rides(String json) { String j = json == null ? "" : json; if (j.length() <= AlertConfig.MAX) run(() -> host.rides(j)); }
    @JavascriptInterface public void update() { run(host::update); }
    /** 웹 화면이 밝은지 어두운지. 열릴 때와 바뀔 때마다 알려 줍니다. */
    @JavascriptInterface public void theme(String mode) { if ("light".equals(mode) || "dark".equals(mode)) run(() -> host.theme("light".equals(mode))); }
}
