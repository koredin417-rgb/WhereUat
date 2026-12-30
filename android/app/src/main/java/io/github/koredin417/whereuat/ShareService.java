package io.github.koredin417.whereuat;

import android.Manifest;
import android.app.AlarmManager;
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
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 화면이 꺼져 있어도 가족 그룹에 위치를 보냅니다. 마지막 위치 하나만 덮어쓰고 기록은 남기지 않습니다. */
public class ShareService extends Service implements LocationListener {
    static final String DB = "https://whereuat-37e0d-default-rtdb.asia-southeast1.firebasedatabase.app/dev/"; // 가족 알림(Alerts)도 여기서 읽습니다
    static String db = DB; // 위치를 보내는 곳. 시험할 때만 바꿉니다
    private static final String CHANNEL = "share";
    static final int STOPPED = 4; // 공유가 멈췄다는 알림 번호(공유 1, 업데이트 2, 가족 알림 3과 겹치지 않게)
    static final String BEAT = "beat"; // 알람이 서비스를 깨울 때
    private static final long CHECK = 60_000; // 보통 때 위치를 묻는 간격. 언제 보내는지는 ServerClock이 정합니다
    private static final long WAIT = 10_000;  // 보낼 때가 되어 새 위치를 청하고 기다리는 시간. 그때까지 안 오면 마지막 위치를 보냅니다
    private static final float GOOD = 50;     // m. 기다리는 동안 이보다 부정확한 위치가 오면 더 나은 것을 기다립니다
    private static final long WATCH = 2 * 60_000; // 휴대폰이 가만히 있어 위치가 오지 않는 동안에도 2분마다 가족 알림을 봅니다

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
    private Location best;       // 그 자리에서 받은 가장 정확한 위치. 핀은 여기에 둡니다
    private Location latest;     // 보통 때 받은 마지막 위치
    private long heard;          // 쉬는 동안 머문 자리를 마지막으로 확인한 때
    private boolean waiting;     // 보낼 때가 되어 새 위치를 기다리는 중
    private PowerManager.WakeLock awake;
    private final Runnable late = () -> { if (waiting && latest != null) deliver(latest); rested(); };
    private boolean resting;
    private boolean eco;         // 마지막으로 보낼 때 초절전 시간이었는지
    private long coarse;         // 쉬는 동안 받은 마지막 위치가 잡힌 때 (Location.getElapsedRealtimeNanos)
    private long every;          // 지금 위치를 묻고 있는 간격
    private Sensor motion;       // 걸어 둔 큰 움직임 센서. 걸지 않았으면 null
    private Rides rides;         // 탑승 알림을 켠 경로들. 없으면 null
    private RideRules.Boarding news; // 아직 가족에게 닿지 않은 탑승
    private final MoveRules.State move = new MoveRules.State(); // 걷는지, 타고 가는지
    private boolean telling, asking; // 탑승을 보내는 중, 열차가 떠났는지 묻는 중
    private final TriggerEventListener moved = new TriggerEventListener() {
        @Override public void onTrigger(TriggerEvent e) { motion = null; if (resting) wake(); } // 한 번 울리면 저절로 풀립니다
    };

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("share", MODE_PRIVATE); }
    static String token(Context c) { return prefs(c).getString("token", ""); }
    static boolean on(Context c) { return prefs(c).getBoolean("on", false) && !token(c).isEmpty(); }
    private static Hours hours(Context c) { return Hours.parse(prefs(c).getString("quiet", "")); }
    /** 지금이 이 휴대폰의 초절전 시간인지. */
    static boolean quiet(Context c) { Hours h = hours(c); return h != null && h.in(ServerClock.now()); }
    static boolean has(Context c, String p) { return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
    static boolean canLocate(Context c) { return has(c, Manifest.permission.ACCESS_FINE_LOCATION) || has(c, Manifest.permission.ACCESS_COARSE_LOCATION); }
    static boolean canBackground(Context c) { return canLocate(c) && (Build.VERSION.SDK_INT < 29 || has(c, Manifest.permission.ACCESS_BACKGROUND_LOCATION)); }

    static void start(Context c) {
        if (!on(c) || !canLocate(c)) return;
        try { c.startForegroundService(new Intent(c, ShareService.class)); } catch (RuntimeException e) { Log.w("WhereUat", "공유를 시작하지 못함", e); stopped(c); }
    }

    /** 뒤에서 다시 켤 수 없어 공유가 멈췄음을 알립니다. 눌러서 앱을 열면 이어지고, 이 알림도 사라집니다. */
    static void stopped(Context c) {
        if (!on(c)) return;
        c.getSystemService(NotificationManager.class).notify(STOPPED, plain(c, "위치 공유가 멈췄습니다", "눌러서 앱을 열면 다시 이어집니다").setAutoCancel(true).build());
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        boolean go = on(this) && canLocate(this);
        if (go && i != null && BEAT.equals(i.getAction()) && lm != null) { beat(); return START_STICKY; } // 이미 떠 있는 알림을 깰 때마다 다시 올리지 않습니다
        refused = false; // 앱을 열면 거절됐던 것도 처음처럼 해 봅니다
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(1, note());
        } catch (RuntimeException e) { Log.w("WhereUat", "백그라운드 위치 권한 없음", e); stopped(this); stopSelf(); return START_NOT_STICKY; }
        if (!go) { stopSelf(); return START_NOT_STICKY; }
        getSystemService(NotificationManager.class).cancel(STOPPED);
        sent = null; sentAt = 0;
        String was = rides == null ? null : rides.json, now = Rides.prefs(this).getString("cfg", null);
        if (!java.util.Objects.equals(was, now)) rides = Rides.load(this); // 앱을 여는 것만으로는 어디까지 탔는지 잊지 않습니다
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
                lm.requestLocationUpdates(LocationManager.FUSED_PROVIDER, new LocationRequest.Builder(every).setQuality(resting || slow() ? LocationRequest.QUALITY_LOW_POWER : LocationRequest.QUALITY_HIGH_ACCURACY).build(), getMainExecutor(), this);
            } else for (String p : new String[]{LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER}) {
                boolean gps = !resting && has(this, Manifest.permission.ACCESS_FINE_LOCATION);
                if (lm.getAllProviders().contains(p) && (gps || p.equals(LocationManager.NETWORK_PROVIDER))) lm.requestLocationUpdates(p, every, 0, this, Looper.getMainLooper());
            }
        } catch (SecurityException e) { stopSelf(); }
    }

    /** 위치를 묻는 간격. 가족 알림을 켜 두었으면 쉬는 동안에도 1분마다 묻습니다: 화면이 꺼져 있으면 위치가 올 때에야 가족 알림을 봅니다. */
    private long pace() { return slow() ? ServerClock.ALL : !resting || boarding() ? CHECK : quiet(this) ? ServerClock.LULL : Alerts.on(this) ? CHECK : RestRules.every(motion != null); }

    /** 서버가 받지 않는 동안(다른 기기에서 공유를 껐을 때)에는 움직여도 5분마다만 해 봅니다. 가족 알림을 이 휴대폰이 직접 볼 때는 늦어지지 않게 그대로 둡니다. */
    private boolean slow() { return refused && !resting && !Alerts.self(this); }

    private boolean fused() { return Build.VERSION.SDK_INT >= 31 && lm.hasProvider(LocationManager.FUSED_PROVIDER); }

    /** 싸게 물을 곳이 있는지. 예전 Android에서 네트워크 위치가 없거나 꺼져 있으면(GPS뿐이면) 쉬지 않습니다. */
    private boolean cheap() { return fused() || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER); }

    /** 쉬기 시작: 걷거나 차를 타면 바로 깨도록 큰 움직임 센서를 걸고, 위치는 싸게 묻습니다. */
    private void rest() { resting = true; move.clear(); heard = SystemClock.elapsedRealtime(); arm(); listen(); alarm(); }

    /** 원래대로 1분마다 묻습니다. 머문 자리를 잊으므로 다시 3분을 내리 머물러야 쉽니다. */
    private void wake() { disarm(); resting = false; spot = null; best = null; latest = null; listen(); alarm(); }

    private PendingIntent beatIntent() { return PendingIntent.getForegroundService(this, 2, new Intent(this, ShareService.class).setAction(BEAT), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }

    /** 다음 차례까지. 초절전 시간에 쉬는 동안은 30분 경계마다, 그리고 시간대가 끝날 때입니다. */
    private long next() {
        long now = ServerClock.now();
        if (slow()) return ServerClock.until(now, ServerClock.ALL);
        if (!resting || boarding()) return ServerClock.until(now, ServerClock.MOVING);
        return quiet(this) ? Math.min(ServerClock.until(now, ServerClock.LULL), hours(this).left(now) + ServerClock.LATE) : ServerClock.until(now, ServerClock.ALL);
    }

    /** 다음에 모두 함께 보낼 서버 시각에 깨웁니다. 정확한 알람은 배터리 제한을 푼 휴대폰에서 됩니다. 안 되면 조금 늦고, 그때는 위치가 올 때 보냅니다. */
    private void alarm() {
        AlarmManager am = getSystemService(AlarmManager.class);
        long at = SystemClock.elapsedRealtime() + next();
        try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) { am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, beatIntent()); return; }
        } catch (SecurityException e) { Log.w("WhereUat", "정확한 알람을 쓸 수 없음", e); }
        am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, beatIntent());
    }

    /** 정류장이나 역에서 곧 탈 것을 기다리는 중인지. */
    private boolean boarding() { return rides != null && rides.waiting(ServerClock.now()); }

    private void hold() {
        if (awake == null) { awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "whereuat:beat"); awake.setReferenceCounted(false); }
        awake.acquire(WAIT + 20_000); // 잡고 보내는 동안만. 끝나면 바로 놓습니다
    }

    /** 새 위치로 탔는지 봅니다. */
    private void ride(Location l) {
        if (rides == null) return;
        long nanos = l.getElapsedRealtimeNanos(), at = nanos == 0 ? l.getTime() : ServerClock.now() - (SystemClock.elapsedRealtime() - nanos / 1_000_000);
        tell(rides.fix(this, l.getLatitude(), l.getLongitude(), l.getAccuracy(), at));
    }

    /** GTX 역에서 위치가 끊겼으면 그 역을 떠난 열차가 있는지 묻습니다. */
    private void askTrains() {
        if (rides == null || asking || !rides.lost(ServerClock.now())) return;
        asking = true; hold();
        Rides r = rides;
        net.execute(() -> { List<RideRules.Train> l = r.trains(); onMain(() -> { asking = false; if (net.isShutdown()) return; if (r == rides) tell(r.train(this, l, ServerClock.now())); if (!waiting) rested(); }); });
    }

    /** 탄 것을 가족에게 적어 둡니다. 인터넷이 끊겼으면 다음에 다시 보냅니다. */
    private void tell(RideRules.Boarding b) {
        if (b != null) news = b;
        if (news == null || telling) return;
        RideRules.Boarding n = news;
        if (ServerClock.now() - n.at > AlertRules.LATE && !n.update) { news = null; return; }
        telling = true; hold();
        String t = token(this);
        net.execute(() -> { int code = post(t, Rides.body(n)); onMain(() -> { telling = false; if (news == n && code != 0 && code / 100 != 5) news = null; if (!waiting) rested(); }); });
    }

    /** 모두 함께 보낼 때. 쉬는 중이면 머문 자리를 바로, 아니면 위치를 새로 잡아 보냅니다. */
    private void beat() {
        alarm();
        hold();
        watchFamily();
        askTrains(); tell(null);
        if (resting) { // 한참 확인하지 못한 자리를 지금 것처럼 보내지는 않습니다
            long old = SystemClock.elapsedRealtime() - heard, one = eco || quiet(this) ? ServerClock.LULL : ServerClock.ALL;
            if (old <= 2 * one + CHECK) deliver(pin());
            if (pace() != every) listen(); // 초절전 시간이나 가족의 귀가 시간대가 시작되거나 끝났습니다
            if (old > one) confirm();
            rested();
            return;
        }
        if (pace() != every) listen(); // 거절된 동안 가족 알림을 보는 쪽이 바뀌었습니다
        waiting = true;
        tick.removeCallbacks(late); tick.postDelayed(late, WAIT);
        try {
            if (fused()) once(LocationRequest.QUALITY_HIGH_ACCURACY, l -> {
                if (l == null || resting || !waiting) return;
                onLocationChanged(l);
                if (waiting && l.getAccuracy() <= GOOD) late.run(); // 방금 전에 본 위치를 돌려준 것입니다. 더 기다려도 새것이 없으니 바로 보내고 휴대폰을 재웁니다
            });
            else listen(); // 예전 Android는 다시 청하면 곧 새로 잡습니다
        } catch (SecurityException e) { stopSelf(); }
    }

    /** 지금 한 번만 묻습니다. 간격은 0이어야 합니다: 60초로 물으면 Android가 걸어 둔 요청과 같다고 보고 새로 잡지 않습니다. */
    private void once(int quality, java.util.function.Consumer<Location> to) { lm.getCurrentLocation(LocationManager.FUSED_PROVIDER, new LocationRequest.Builder(0).setQuality(quality).setDurationMillis(WAIT).build(), null, getMainExecutor(), to); }

    /** 머문 자리를 다시 확인합니다. 가만히 둔 휴대폰이 깊이 잠들면(Doze) Android는 걸어 둔 저전력 요청을 멈추고, 새로 물을 때에야 마지막 위치를 다시 줍니다. */
    private void confirm() {
        try { if (fused()) once(LocationRequest.QUALITY_LOW_POWER, l -> { if (l != null && resting) onLocationChanged(l); }); else listen(); } catch (SecurityException e) { stopSelf(); }
    }

    /** 이번 차례가 끝났습니다. 보내는 중이면 다 보낸 뒤에 휴대폰을 재웁니다. */
    private void rested() { waiting = false; tick.removeCallbacks(late); if (!sending && !telling && !asking && awake != null && awake.isHeld()) awake.release(); }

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
        p.setLatitude(best.getLatitude()); p.setLongitude(best.getLongitude()); p.setAccuracy(best.getAccuracy()); p.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
        return p;
    }

    @Override public void onLocationChanged(Location l) {
        Updater.check(this, Updater.DAY, null); // 앱 화면을 열지 않아도 하루에 한 번 새 버전을 봅니다
        watchFamily();
        boolean before = boarding();
        ride(l);
        if (resting && !before && boarding()) alarm(); // 역에서 위치가 끊겨도 1분마다 깨어 열차를 봅니다
        long now = SystemClock.elapsedRealtime(); // 휴대폰 시계를 고쳐도 흔들리지 않는 시계로 간격을 잽니다
        if (resting) { // 쉬는 동안의 위치는 거칠어서(수백 m) 그대로 보내지 않습니다. 머문 자리와 맞으면 그 자리를 보내고, 아니면 움직인 것이니 깹니다
            coarse = l.getElapsedRealtimeNanos();
            if (!RestRules.here(spot, l.getLatitude(), l.getLongitude(), l.getAccuracy())) { wake(); return; }
            heard = now;
            if (pace() != every) listen(); // 그 사이 가족 알림을 켜거나 껐으면 묻는 간격을 맞춥니다
            deliver(pin());
            return;
        }
        if (l.getAccuracy() > 1000) return;
        long at = l.getElapsedRealtimeNanos();
        if (at != 0 && at <= coarse) return; // 깨서 위치를 새로 청하면 Android 12부터는 방금 받은 거친 위치를 한 번 더 줍니다. 그것은 버립니다
        if (latest != null && at != 0 && at <= latest.getElapsedRealtimeNanos()) return; // 이미 본 위치
        RestRules.Spot was = spot;
        spot = RestRules.stay(spot, l.getLatitude(), l.getLongitude(), l.getAccuracy(), now);
        if (spot != was || l.getAccuracy() < best.getAccuracy()) best = l;
        latest = l;
        MoveRules.fix(move, l.getLatitude(), l.getLongitude(), l.getAccuracy(), at == 0 ? now : at / 1_000_000, l.hasSpeed() ? l.getSpeed() : Double.NaN);
        if (RestRules.settled(spot, now) && cheap()) rest();
        if (waiting && !resting && l.getAccuracy() > GOOD) return; // 더 정확한 것을 잠깐 기다립니다. 안 오면 late가 보냅니다
        deliver(l);
        rested();
    }

    /** 더 정확히 잡아 둔 위치와 어긋나지 않는 부정확한 위치로는 핀을 옮기지 않고, 정확한 쪽을 이 위치의 시각으로 보냅니다. */
    private Location steady(Location l) {
        if (best == null || best == l || l.getAccuracy() <= best.getAccuracy() || l.distanceTo(best) > l.getAccuracy()) return l;
        Location p = new Location(best);
        p.setTime(l.getTime()); p.setElapsedRealtimeNanos(l.getElapsedRealtimeNanos());
        return p;
    }

    /** 서버에 보내는 글. 상태 다섯 가지는 없어도 null로 적습니다: 그래야 서버에 남은 것이 지워집니다. */
    static String body(double lat, double lon, float acc, long tst, int batt, boolean eco, Map<String, ?> states) {
        StringBuilder b = new StringBuilder(String.format(Locale.US, "{\"lat\":%.6f,\"lon\":%.6f,\"acc\":%d,\"tst\":%d,\"batt\":%s,\"by\":\"app\",\"eco\":%s",
                lat, lon, Math.round(acc), tst, batt >= 0 && batt <= 100 ? "" + batt : "null", eco ? "1" : "null"));
        for (String k : States.KEYS) { Object v = states.get(k); b.append(",\"").append(k).append("\":").append(v instanceof String ? JSONObject.quote((String) v) : v); }
        return b.append('}').toString();
    }

    /** 가족에게 보냅니다. 서버 시각으로 움직였으면 1분에 한 번, 제자리면 5분에 한 번이고, 그 경계는 모두에게 같습니다. */
    private void deliver(Location raw) {
        if (sending) return;
        Location l = steady(raw);
        long now = SystemClock.elapsedRealtime(), server = ServerClock.now();
        boolean lull = quiet(this), moved = sent != null && l.distanceTo(sent) >= Math.max(RestRules.MOVED, l.getAccuracy());
        if (sent != null && lull == eco && !ServerClock.due(server - (now - sentAt), server, moved ? ServerClock.MOVING : lull && resting ? ServerClock.LULL : ServerClock.ALL)) return;
        long nanos = l.getElapsedRealtimeNanos(), tst = nanos == 0 ? l.getTime() : server - (now - nanos / 1_000_000); // 잡힌 때를 서버 시각으로
        sending = true; hold(); // 알람이 아니라 위치가 깨웠을 때도 다 보낼 때까지 잠들지 않게
        BatteryManager bm = getSystemService(BatteryManager.class);
        int batt = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
        String json = body(l.getLatitude(), l.getLongitude(), l.getAccuracy(), tst / 1000, batt, lull, States.read(this, MoveRules.now(move, now, resting)));
        String t = token(this);
        net.execute(() -> {
            int code = post(t, json);
            onMain(() -> {
                if (net.isShutdown()) return; // 그 사이 공유를 껐습니다
                sending = false;
                if (code / 100 == 2) { sent = l; sentAt = now; eco = lull; }
                boolean no = code == 401 || code == 403; // 웹에서 공유를 끄면 서버가 거절합니다. 다시 켜면 그대로 이어집니다
                if (!waiting) rested();
                if (code > 0 && no != refused) { refused = no; getSystemService(NotificationManager.class).notify(1, note()); if (pace() != every) listen(); alarm(); }
            });
        });
    }

    /** 가족 알림(Alerts)을 볼 때가 됐으면 봅니다. 다른 줄에서 돌고, 여기서 무슨 일이 나도 위치 전송은 그대로 이어집니다. */
    private void watchFamily() { try { Alerts.check(this); } catch (Throwable t) { /* 알림만 건너뜁니다 */ } }

    private void onMain(Runnable r) { new android.os.Handler(Looper.getMainLooper()).post(r); }

    /** 응답 코드를 돌려줍니다. 인터넷이 끊겼으면 0이고 다음 위치 때 다시 보냅니다. */
    private static int post(String token, String json) {
        HttpURLConnection h = null;
        long before = SystemClock.elapsedRealtime();
        try {
            h = (HttpURLConnection) new URL(db + token + ".json?x-http-method-override=PATCH&print=silent").openConnection();
            h.setConnectTimeout(15_000); h.setReadTimeout(15_000);
            h.setRequestMethod("POST"); h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = h.getOutputStream()) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
            int code = h.getResponseCode();
            ServerClock.learn(h.getDate(), before, SystemClock.elapsedRealtime());
            return code;
        } catch (Exception e) { return 0; } finally { if (h != null) h.disconnect(); }
    }

    private Notification note() {
        return plain(this, refused ? "위치 공유가 꺼져 있습니다" : "가족에게 위치를 공유하고 있습니다", refused ? "WhereUat 가족 화면에서 내 위치 공유를 켜 주세요" : "누르면 공유를 끌 수 있습니다").setOngoing(true).build();
    }

    private static Notification.Builder plain(Context c, String title, String text) {
        c.getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "위치 공유", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).putExtra("settings", true), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.notif).setColor(0xFF4FDCA6).setContentIntent(open).setContentTitle(title).setContentText(text);
    }

    @Override public void onDestroy() { tick.removeCallbacks(watch); getSystemService(AlarmManager.class).cancel(beatIntent()); sending = telling = asking = false; rested(); disarm(); if (lm != null) lm.removeUpdates(this); net.shutdown(); super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
    // 예전 Android는 아래 세 가지가 없으면 멈춥니다
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }
    @Override public void onStatusChanged(String p, int s, Bundle b) { }
}
