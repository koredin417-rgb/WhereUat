package io.github.koredin417.whereuat;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.hardware.TriggerEvent;
import android.hardware.TriggerEventListener;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.LocationRequest;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 화면이 꺼져 있어도 가족 그룹에 위치를 보냅니다. 마지막 위치 하나만 덮어쓰고 기록은 남기지 않습니다. */
public class ShareService extends Service implements LocationListener {
    static final String DB = "https://whereuat-37e0d-default-rtdb.asia-southeast1.firebasedatabase.app/dev/"; // 가족 알림(Alerts)도 여기서 읽습니다
    static String db = DB; // 위치를 보내는 곳. 시험할 때만 바꿉니다
    private static final String CHANNEL = "share";
    private static final long CHECK = 60_000, IDLE = 5 * 60_000; // 1분마다 확인하고, 멈춰 있으면 5분마다 보냅니다
    private static final long WATCH = 2 * 60_000; // 휴대폰이 가만히 있어 위치가 오지 않는 동안에도 2분마다 가족 알림을 봅니다
    private static final long EARLY = 30_000; // 쉬는 동안에는 위치가 5분마다 와서, 몇 초 일찍 온 것을 건너뛰면 10분 만에야 보내게 됩니다. 그래서 30초 일찍부터 보냅니다

    private final ExecutorService net = Executors.newSingleThreadExecutor();
    private final Handler tick = new Handler(Looper.getMainLooper());
    private final Runnable watch = new Runnable() {
        @Override public void run() { tick.postDelayed(this, WATCH); watchFamily(); }
    };
    private LocationManager lm;
    private Location sent;
    private volatile long sentAt;
    private volatile boolean refused, sending;
    // 쉬기: 한 자리에 3분을 내리 머물면 위치를 싸게, 드물게 묻습니다 (언제 쉬고 깨는지는 RestRules)
    private RestRules.Spot spot; // 머물고 있는 자리. 깨면 잊습니다
    private boolean resting;
    private long coarse;         // 쉬는 동안 받은 마지막 위치가 잡힌 때 (Location.getElapsedRealtimeNanos)
    private long every;          // 지금 위치를 묻고 있는 간격
    private Sensor motion;       // 걸어 둔 큰 움직임 센서. 걸지 않았으면 null
    private final TriggerEventListener moved = new TriggerEventListener() {
        @Override public void onTrigger(TriggerEvent e) { motion = null; if (resting) wake(); } // 한 번 울리면 저절로 풀립니다
    };

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("share", MODE_PRIVATE); }
    static String token(Context c) { return prefs(c).getString("token", ""); }
    static boolean on(Context c) { return prefs(c).getBoolean("on", false) && !token(c).isEmpty(); }
    static boolean has(Context c, String p) { return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
    static boolean canLocate(Context c) { return has(c, Manifest.permission.ACCESS_FINE_LOCATION) || has(c, Manifest.permission.ACCESS_COARSE_LOCATION); }
    static boolean canBackground(Context c) { return canLocate(c) && (Build.VERSION.SDK_INT < 29 || has(c, Manifest.permission.ACCESS_BACKGROUND_LOCATION)); }

    static void start(Context c) {
        if (!on(c) || !canLocate(c)) return;
        try { c.startForegroundService(new Intent(c, ShareService.class)); } catch (RuntimeException e) { Log.w("WhereUat", "공유를 시작하지 못함", e); }
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(1, note());
        } catch (RuntimeException e) { Log.w("WhereUat", "백그라운드 위치 권한 없음", e); stopSelf(); return START_NOT_STICKY; }
        if (!on(this) || !canLocate(this)) { stopSelf(); return START_NOT_STICKY; }
        sent = null; sentAt = 0;
        wake(); // 시작할 때는 늘 보통 때(1분마다)부터입니다
        tick.removeCallbacks(watch); tick.post(watch);
        Updater.check(this, Updater.DAY, null);
        return START_STICKY;
    }

    /** 보통 때는 1분마다 묻습니다. 쉬는 동안에는 저전력으로(예전 Android는 GPS 없이 네트워크 위치만) 드물게 묻습니다. */
    private void listen() {
        if (lm == null) lm = getSystemService(LocationManager.class);
        lm.removeUpdates(this);
        every = pace();
        try {
            if (fused()) {
                lm.requestLocationUpdates(LocationManager.FUSED_PROVIDER, new LocationRequest.Builder(every).setQuality(resting ? LocationRequest.QUALITY_LOW_POWER : LocationRequest.QUALITY_BALANCED_POWER_ACCURACY).build(), getMainExecutor(), this);
            } else for (String p : new String[]{LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER}) {
                boolean gps = !resting && has(this, Manifest.permission.ACCESS_FINE_LOCATION);
                if (lm.getAllProviders().contains(p) && (gps || p.equals(LocationManager.NETWORK_PROVIDER))) lm.requestLocationUpdates(p, every, 0, this, Looper.getMainLooper());
            }
        } catch (SecurityException e) { stopSelf(); }
    }

    /** 위치를 묻는 간격. 가족 알림을 켜 두었으면 쉬는 동안에도 1분마다 묻습니다: 화면이 꺼져 있으면 위치가 올 때에야 가족 알림을 봅니다. */
    private long pace() { return !resting || Alerts.on(this) ? CHECK : RestRules.every(motion != null); }

    private boolean fused() { return Build.VERSION.SDK_INT >= 31 && lm.hasProvider(LocationManager.FUSED_PROVIDER); }

    /** 싸게 물을 곳이 있는지. 예전 Android에서 네트워크 위치가 없거나 꺼져 있으면(GPS뿐이면) 쉬지 않습니다. */
    private boolean cheap() { return fused() || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER); }

    /** 쉬기 시작: 걷거나 차를 타면 바로 깨도록 큰 움직임 센서를 걸고, 위치는 싸게 묻습니다. */
    private void rest() { resting = true; arm(); listen(); }

    /** 원래대로 1분마다 묻습니다. 머문 자리를 잊으므로 다시 3분을 내리 머물러야 쉽니다. */
    private void wake() { disarm(); resting = false; spot = null; listen(); }

    /** 큰 움직임 센서는 한 번 울리고 풀리며 권한이 필요 없습니다. 없는 휴대폰도 있고, 그러면 쉬는 동안 위치를 더 자주 묻습니다. */
    private void arm() {
        SensorManager sm = getSystemService(SensorManager.class);
        Sensor s = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION);
        if (s != null && sm.requestTriggerSensor(moved, s)) motion = s;
    }

    private void disarm() {
        if (motion != null) getSystemService(SensorManager.class).cancelTriggerSensor(moved, motion);
        motion = null;
    }

    /** 머문 자리를 지금 시각으로. 쉬는 동안에는 이것을 보내서, 가족이 보는 핀은 그대로 두고 시각만 새로 합니다. */
    private Location pin() {
        Location p = new Location(LocationManager.PASSIVE_PROVIDER);
        p.setLatitude(spot.lat); p.setLongitude(spot.lon); p.setAccuracy((float) spot.acc); p.setTime(System.currentTimeMillis());
        return p;
    }

    @Override public void onLocationChanged(Location l) {
        Updater.check(this, Updater.DAY, null); // 앱 화면을 열지 않아도 하루에 한 번 새 버전을 봅니다
        watchFamily();
        long now = SystemClock.elapsedRealtime(); // 휴대폰 시계를 고쳐도 흔들리지 않는 시계로 간격을 잽니다
        if (resting) { // 쉬는 동안의 위치는 거칠어서(수백 m) 그대로 보내지 않습니다. 머문 자리와 맞으면 그 자리를 보내고, 아니면 움직인 것이니 깹니다
            coarse = l.getElapsedRealtimeNanos();
            if (!RestRules.here(spot, l.getLatitude(), l.getLongitude(), l.getAccuracy())) { wake(); return; }
            if (pace() != every) listen(); // 그 사이 가족 알림을 켜거나 껐으면 묻는 간격을 맞춥니다
            send(pin(), now, IDLE - EARLY);
            return;
        }
        if (l.getAccuracy() > 1000) return;
        long at = l.getElapsedRealtimeNanos();
        if (at != 0 && at <= coarse) return; // 깨서 위치를 새로 청하면 Android 12부터는 방금 받은 거친 위치를 한 번 더 줍니다. 그것은 버립니다
        spot = RestRules.stay(spot, l.getLatitude(), l.getLongitude(), l.getAccuracy(), now);
        if (RestRules.settled(spot, now) && cheap()) rest();
        send(l, now, IDLE);
    }

    /** 가족에게 보냅니다. 15초 안에는 다시 보내지 않고, 제자리면 마지막으로 보낸 지 idle이 지나야 보냅니다. */
    private void send(Location l, long now, long idle) {
        if (sending) return;
        if (sent != null && (l.getTime() <= sent.getTime() || now - sentAt < 15_000)) return;
        if (sent != null && now - sentAt < idle && l.distanceTo(sent) < Math.max(RestRules.MOVED, l.getAccuracy())) return;
        sending = true;
        BatteryManager bm = getSystemService(BatteryManager.class);
        int batt = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
        String json = String.format(Locale.US, "{\"lat\":%.6f,\"lon\":%.6f,\"acc\":%d,\"tst\":%d,\"batt\":%s,\"by\":\"app\"}",
                l.getLatitude(), l.getLongitude(), Math.round(l.getAccuracy()), l.getTime() / 1000, batt >= 0 && batt <= 100 ? "" + batt : "null");
        String t = token(this);
        net.execute(() -> {
            int code = post(t, json);
            onMain(() -> {
                sending = false;
                if (code / 100 == 2) { sent = l; sentAt = now; }
                boolean no = code == 401 || code == 403; // 웹에서 공유를 끄면 서버가 거절합니다. 다시 켜면 그대로 이어집니다
                if (code > 0 && no != refused) { refused = no; getSystemService(NotificationManager.class).notify(1, note()); }
            });
        });
    }

    /** 가족 알림(Alerts)을 볼 때가 됐으면 봅니다. 다른 줄에서 돌고, 여기서 무슨 일이 나도 위치 전송은 그대로 이어집니다. */
    private void watchFamily() { try { Alerts.check(this); } catch (Throwable t) { /* 알림만 건너뜁니다 */ } }

    private void onMain(Runnable r) { new android.os.Handler(Looper.getMainLooper()).post(r); }

    /** 응답 코드를 돌려줍니다. 인터넷이 끊겼으면 0이고 다음 위치 때 다시 보냅니다. */
    private static int post(String token, String json) {
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(db + token + ".json?x-http-method-override=PATCH&print=silent").openConnection();
            h.setConnectTimeout(15_000); h.setReadTimeout(15_000);
            h.setRequestMethod("POST"); h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = h.getOutputStream()) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
            return h.getResponseCode();
        } catch (Exception e) { return 0; } finally { if (h != null) h.disconnect(); }
    }

    private Notification note() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "위치 공유", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).putExtra("settings", true), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.notif).setColor(0xFF4FDCA6).setOngoing(true).setContentIntent(open)
                .setContentTitle(refused ? "위치 공유가 꺼져 있습니다" : "가족에게 위치를 공유하고 있습니다")
                .setContentText(refused ? "WhereUat 가족 화면에서 내 위치 공유를 켜 주세요" : "누르면 공유를 끌 수 있습니다").build();
    }

    @Override public void onDestroy() { tick.removeCallbacks(watch); disarm(); if (lm != null) lm.removeUpdates(this); net.shutdown(); super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
    // 예전 Android는 아래 세 가지가 없으면 멈춥니다
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }
    @Override public void onStatusChanged(String p, int s, Bundle b) { }
}
