package io.github.koredin417.whereuat;

import android.content.Context;
import android.util.Log;

import com.google.android.gms.tasks.Tasks;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.concurrent.TimeUnit;

/**
 * 서버(worker/family-alerts.js)가 보내는 가족 알림을 받습니다. 받을 주소는 웹 화면이 앱 번호(config.js의 androidAppId)를 넘겨 준 뒤에만 만듭니다.
 * 주소는 로그에 남기지 않습니다.
 */
public class Push extends FirebaseMessagingService {
    interface Source { String token(Context c, AlertConfig cfg) throws Exception; }
    static Source source = (c, cfg) -> ready(c, cfg) ? Tasks.await(FirebaseMessaging.getInstance().getToken(), 20, TimeUnit.SECONDS) : null; // 시험할 때만 바꿉니다

    /** Firebase를 켭니다. 앱 번호를 아직 모르면 false. */
    static synchronized boolean ready(Context c, AlertConfig cfg) {
        if (cfg == null || cfg.app.isEmpty()) return false;
        if (FirebaseApp.getApps(c).isEmpty()) FirebaseApp.initializeApp(c, new FirebaseOptions.Builder().setApplicationId(cfg.app).setApiKey(cfg.key).setProjectId(cfg.project).setGcmSenderId(cfg.app.split(":")[1]).build());
        return true;
    }

    /** 앱이 꺼져 있다가 알림을 받으러 깨어날 때도 Firebase가 먼저 켜져 있게 합니다. */
    public static class App extends android.app.Application {
        @Override public void onCreate() {
            super.onCreate();
            try { ready(this, AlertConfig.parse(Alerts.prefs(this).getString("cfg", null))); } catch (RuntimeException e) { Log.w("WhereUat", "푸시를 켜지 못함: " + e.getClass().getSimpleName()); }
        }
    }

    @Override public void onMessageReceived(RemoteMessage m) { Alerts.pushed(this, m.getData()); }
    @Override public void onNewToken(String token) { Alerts.renew(); } // 다음 확인 때 새 주소를 적습니다
}
