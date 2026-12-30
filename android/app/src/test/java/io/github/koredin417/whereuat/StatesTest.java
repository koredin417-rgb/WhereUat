package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.app.NotificationManager;
import android.content.Context;
import android.content.ContextWrapper;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;

import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.AudioDeviceInfoBuilder;
import org.robolectric.shadows.ShadowNetwork;
import org.robolectric.shadows.ShadowNetworkCapabilities;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/** 위치와 함께 보내는 휴대폰 상태 다섯 가지를 읽는 부분과, 서버에 보내는 글. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class StatesTest {
    private final Application c = RuntimeEnvironment.getApplication();
    private final AudioManager am = c.getSystemService(AudioManager.class);
    private final ConnectivityManager cm = c.getSystemService(ConnectivityManager.class);

    @Before public void setUp() { choose("snd,mov,net,call,ear"); }

    private void choose(String keys) { ShareService.prefs(c).edit().putString("states", keys).apply(); }
    private Object read(String key) { return States.read(c, "walk").get(key); }

    // ---------- 고른 것만
    @Test public void nothingIsRead_untilChosen() {
        am.setRingerMode(AudioManager.RINGER_MODE_SILENT); am.setMode(AudioManager.MODE_IN_CALL); shadowOf(am).setIsMusicActive(true);
        ShareService.prefs(c).edit().remove("states").apply();
        assertEquals(Collections.emptyMap(), States.read(c, "walk"));
        choose("");
        assertEquals(Collections.emptyMap(), States.read(c, "walk"));
        choose("mov,call");
        Map<String, Object> want = new HashMap<>(); want.put("mov", "walk"); want.put("call", 1);
        assertEquals(want, States.read(c, "walk"));
    }

    @Test public void pick_keepsOnlyKnownWords() {
        assertEquals("", States.pick(null)); assertEquals("", States.pick("")); assertEquals("", States.pick("lat,SND,sound"));
        assertEquals("snd,ear", States.pick(" ear ,x,snd,ear,"));
        assertEquals("snd,mov,net,call,ear", States.pick("snd,mov,net,call,ear"));
    }

    // ---------- 하나씩
    @Test public void sound_doNotDisturbComesBeforeMute_andVibrateIsNothing() {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        assertNull(read("snd"));
        am.setRingerMode(AudioManager.RINGER_MODE_VIBRATE); assertNull(read("snd"));
        am.setRingerMode(AudioManager.RINGER_MODE_SILENT); assertEquals("mute", read("snd"));
        for (int f : new int[]{NotificationManager.INTERRUPTION_FILTER_PRIORITY, NotificationManager.INTERRUPTION_FILTER_ALARMS, NotificationManager.INTERRUPTION_FILTER_NONE}) { nm.setInterruptionFilter(f); assertEquals("" + f, "dnd", read("snd")); }
        nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL); assertEquals("mute", read("snd"));
        am.setRingerMode(AudioManager.RINGER_MODE_NORMAL); assertNull(read("snd"));
    }

    private void online(int... transports) {
        NetworkCapabilities n = ShadowNetworkCapabilities.newInstance();
        for (int t : transports) shadowOf(n).addTransportType(t);
        shadowOf(cm).setNetworkCapabilities(cm.getActiveNetwork(), n);
    }

    @Test public void network_wifiOrCell() {
        online(NetworkCapabilities.TRANSPORT_WIFI); assertEquals("wifi", read("net"));
        online(NetworkCapabilities.TRANSPORT_CELLULAR); assertEquals("cell", read("net"));
        online(NetworkCapabilities.TRANSPORT_ETHERNET); assertEquals("wifi", read("net"));
        online(NetworkCapabilities.TRANSPORT_BLUETOOTH); assertNull(read("net"));
        shadowOf(cm).setDefaultNetworkActive(false); shadowOf(cm).setActiveNetworkInfo(null); assertNull("연결 없음", read("net"));
    }

    @Test public void vpn_isWhatItRunsOn() {
        online(NetworkCapabilities.TRANSPORT_VPN, NetworkCapabilities.TRANSPORT_WIFI); assertEquals("wifi", read("net"));
        online(NetworkCapabilities.TRANSPORT_VPN, NetworkCapabilities.TRANSPORT_CELLULAR); assertEquals("cell", read("net"));
        shadowOf(cm).clearAllNetworks(); // 예전 Android는 VPN이 무엇 위에서 도는지 알려 주지 않아 함께 이어진 것을 봅니다
        online(NetworkCapabilities.TRANSPORT_VPN); assertNull(read("net"));
        Network under = ShadowNetwork.newInstance(77);
        NetworkCapabilities n = ShadowNetworkCapabilities.newInstance();
        shadowOf(n).addTransportType(NetworkCapabilities.TRANSPORT_CELLULAR); shadowOf(n).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        shadowOf(cm).addNetwork(under, null); shadowOf(cm).setNetworkCapabilities(under, n);
        assertEquals("cell", read("net"));
    }

    @Test public void call_isOnlyWhileTalking() {
        assertNull(read("call"));
        am.setMode(AudioManager.MODE_RINGTONE); assertNull("울리는 것은 통화가 아님", read("call"));
        am.setMode(AudioManager.MODE_IN_CALL); assertEquals(1, read("call"));
        am.setMode(AudioManager.MODE_IN_COMMUNICATION); assertEquals(1, read("call"));
        am.setMode(AudioManager.MODE_NORMAL); assertNull(read("call"));
    }

    private void plug(int type) { shadowOf(am).setOutputDevices(Collections.singletonList(AudioDeviceInfoBuilder.newBuilder().setType(type).build())); }

    @Test public void ear_musicFirst_thenHeadphones_neverHearingAids() {
        assertNull(read("ear"));
        for (int t : new int[]{AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLE_HEADSET}) { plug(t); assertEquals("" + t, "ear", read("ear")); }
        shadowOf(am).setIsMusicActive(true); assertEquals("music", read("ear"));
        shadowOf(am).setIsMusicActive(false);
        for (int t : new int[]{AudioDeviceInfo.TYPE_HEARING_AID, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER, AudioDeviceInfo.TYPE_BUILTIN_EARPIECE, AudioDeviceInfo.TYPE_BLE_SPEAKER}) { plug(t); assertNull("" + t, read("ear")); }
    }

    @Test public void anythingThatFails_isLeftOut() {
        Context broken = new ContextWrapper(c) { @Override public Object getSystemService(String n) { if (n.equals(Context.AUDIO_SERVICE)) throw new SecurityException(); return n.equals(Context.CONNECTIVITY_SERVICE) ? null : super.getSystemService(n); } };
        Map<String, Object> m = States.read(broken, "ride");
        for (String k : new String[]{"snd", "net", "call", "ear"}) assertNull(k, m.get(k));
        assertEquals("ride", m.get("mov"));
    }

    // ---------- 서버에 보내는 글
    @Test public void body_alwaysHasAllFive_nullWhenUnknown() {
        assertEquals("{\"lat\":37.500000,\"lon\":127.000000,\"acc\":20,\"tst\":1710000000,\"batt\":71,\"by\":\"app\",\"eco\":null,\"snd\":null,\"mov\":null,\"net\":null,\"call\":null,\"ear\":null}",
                ShareService.body(37.5, 127, 19.6f, 1710000000L, 71, false, Collections.emptyMap()));
    }

    @Test public void body_withStates_keepsTheOldKeys() {
        Map<String, Object> m = new HashMap<>(); m.put("snd", "dnd"); m.put("mov", "ride"); m.put("net", "cell"); m.put("call", 1); m.put("ear", "music");
        assertEquals("{\"lat\":-1.234568,\"lon\":0.100000,\"acc\":5,\"tst\":1,\"batt\":null,\"by\":\"app\",\"eco\":1,\"snd\":\"dnd\",\"mov\":\"ride\",\"net\":\"cell\",\"call\":1,\"ear\":\"music\"}",
                ShareService.body(-1.2345678, 0.1, 5, 1, -1, true, m));
    }

    @Test public void body_escapesText_andIgnoresOtherKeys() throws Exception {
        String odd = "a\"b\\c\n,\"lat\":0";
        String j = ShareService.body(37.5, 127, 20, 1, 71, false, Map.of("ear", odd, "who", "x"));
        assertEquals(odd, new JSONObject(j).getString("ear")); assertEquals(37.5, new JSONObject(j).getDouble("lat"), 0);
        assertTrue(j, j.endsWith("\"ear\":\"a\\\"b\\\\c\\n,\\\"lat\\\":0\"}"));
    }
}
