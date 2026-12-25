package io.github.koredin417.whereuat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.atomic.AtomicBoolean;

/** 사이트에 새 버전이 올라오면 받아서 설치합니다. 같은 열쇠로 서명한 파일만 Android가 받아 줍니다. */
final class Updater {
    static String site = "https://koredin417-rgb.github.io/WhereUat/apk/"; // version.json과 WhereUat.apk가 있는 곳
    static final long DAY = 24 * 60 * 60_000L, SOON = 10 * 60_000L, RETRY = 60 * 60_000L;
    static final int NOTE = 2;
    private static final String CHANNEL = "update";
    private static final long MAX = 50L << 20;
    private static final AtomicBoolean busy = new AtomicBoolean();

    static long installed(Context c) {
        try {
            PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        } catch (PackageManager.NameNotFoundException e) { return Long.MAX_VALUE; } // 알 수 없으면 업데이트하지 않습니다
    }

    static String version(Context c) {
        try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName; } catch (PackageManager.NameNotFoundException e) { return ""; }
    }

    /** 휴대폰 설정에서 이 앱의 "앱 설치"를 허용했는지. 꺼져 있으면 Android가 설치를 받아 주지 않습니다. */
    static boolean allowed(Context c) { return c.getPackageManager().canRequestPackageInstalls(); }

    static String status(Context c) { return ShareService.prefs(c).getString("upMsg", ""); }
    static void say(Context c, String s) { ShareService.prefs(c).edit().putString("upMsg", s).apply(); }

    /** every보다 자주 확인하지 않습니다. 확인을 시작했으면 true이고, 끝나면 화면에서 after를 부릅니다. */
    static boolean check(Context c, long every, Runnable after) {
        String base = site;
        SharedPreferences p = ShareService.prefs(c);
        long now = System.currentTimeMillis();
        if (!UpdateCheck.due(now, p.getLong("upAt", 0), every) || !busy.compareAndSet(false, true)) return false;
        p.edit().putLong("upAt", now).apply();
        Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                if (!run(app, base)) p.edit().putLong("upAt", now - DAY + RETRY).apply(); // 인터넷이 끊겨 있었다면 하루가 아니라 한 시간 뒤에 다시 봅니다
            } finally {
                busy.set(false);
                if (after != null) new Handler(Looper.getMainLooper()).post(after);
            }
        }, "update").start();
        return true;
    }

    /** 사이트에서 답을 받지 못했으면 false. */
    static boolean run(Context c, String base) {
        try {
            UpdateCheck u = UpdateCheck.fetch(base);
            if (!u.newerThan(installed(c))) { say(c, "최신 버전입니다"); return true; }
            if (!allowed(c)) { askToAllow(c, u); return true; }
            File apk = new File(c.getCacheDir(), "update.apk");
            u.download(base, apk, MAX);
            try { install(c, apk, u.name); } finally { apk.delete(); }
            say(c, "새 버전 " + u.name + " 설치 중입니다. 앱이 잠깐 닫힐 수 있습니다");
            return true;
        } catch (IOException | RuntimeException e) {
            Log.w("WhereUat", "새 버전 확인 실패", e);
            say(c, "새 버전을 확인하지 못했습니다");
            return false;
        }
    }

    /** 새 버전으로 바뀐 뒤 처음 불립니다. 설치 결과 알림은 앱이 꺼졌다 켜지는 사이에 오지 않을 수 있습니다. */
    static void updated(Context c) {
        say(c, "버전 " + version(c) + " 업데이트 완료");
        note(c, "WhereUat 업데이트 완료", "설치된 버전: " + version(c), openApp(c)); // 스스로 바뀌었으니 알려 둡니다
    }

    private static PendingIntent openApp(Context c) {
        Intent open = new Intent(c, MainActivity.class).putExtra("settings", true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void askToAllow(Context c, UpdateCheck u) {
        say(c, "새 버전 " + u.name + ": 자동 업데이트를 허용해 주세요");
        SharedPreferences p = ShareService.prefs(c);
        if (p.getLong("upAsked", 0) == u.code) return; // 같은 버전으로 여러 번 알리지 않습니다
        p.edit().putLong("upAsked", u.code).apply();
        note(c, "WhereUat 새 버전 " + u.name, "눌러서 자동 업데이트를 허용해 주세요", openApp(c));
    }

    static void note(Context c, String title, String text, PendingIntent tap) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "앱 업데이트", NotificationManager.IMPORTANCE_DEFAULT));
        nm.notify(NOTE, new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.notif).setColor(0xFF74B4FF).setAutoCancel(true)
                .setContentTitle(title).setContentText(text).setContentIntent(tap).build());
    }

    private static void install(Context c, File apk, String name) throws IOException {
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo old : pi.getMySessions()) try { pi.abandonSession(old.getSessionId()); } catch (RuntimeException e) { /* 이미 끝난 것 */ }
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName());
        p.setSize(apk.length());
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED); // Android 12부터는 앱이 자기 자신을 업데이트할 때 묻지 않게 할 수 있습니다
        int id = pi.createSession(p);
        try (PackageInstaller.Session s = pi.openSession(id)) {
            try (OutputStream o = s.openWrite("WhereUat.apk", 0, apk.length()); InputStream in = new FileInputStream(apk)) {
                byte[] buf = new byte[16 * 1024];
                for (int n; (n = in.read(buf)) > 0; ) o.write(buf, 0, n);
                s.fsync(o);
            }
            Intent done = new Intent(c, UpdateReceiver.class).putExtra("name", name);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0); // 결과는 Android가 채워 넣습니다
            s.commit(PendingIntent.getBroadcast(c, id, done, flags).getIntentSender());
        }
    }
}
