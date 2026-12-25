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
}
