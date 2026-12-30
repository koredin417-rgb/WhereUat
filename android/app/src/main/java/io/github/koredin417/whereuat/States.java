package io.github.koredin417.whereuat;

import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 위치와 함께 보내는 휴대폰 상태: 소리, 움직임, 통신, 통화 중, 이어폰. 웹 화면에서 켠 것만 읽고, 전화번호나 듣는 곡은 보지 않습니다. */
final class States {
    static final List<String> KEYS = Arrays.asList("snd", "mov", "net", "call", "ear");

    private States() { }

    /** 웹 화면이 넘긴 "snd,mov"에서 아는 것만 남깁니다. */
    static String pick(String keys) {
        List<String> on = new ArrayList<>(KEYS);
        on.retainAll(Arrays.asList((keys == null ? "" : keys).trim().split("\\s*,\\s*")));
        return String.join(",", on);
    }

    /** 켠 것만 지금 상태로. 읽지 못한 것은 비워 두고, 여기서 무슨 일이 나도 위치 전송은 그대로 이어집니다. mov는 MoveRules가 정한 것입니다. */
    static Map<String, Object> read(Context c, String mov) {
        Map<String, Object> out = new HashMap<>();
        for (String k : pick(ShareService.prefs(c).getString("states", "")).split(",")) try {
            Object v = k.equals("snd") ? sound(c) : k.equals("mov") ? mov : k.equals("net") ? network(c) : k.equals("call") ? call(c) : k.equals("ear") ? ear(c) : null;
            if (v != null) out.put(k, v);
        } catch (Throwable t) { /* 이것만 비웁니다 */ }
        return out;
    }

    private static AudioManager audio(Context c) { return c.getSystemService(AudioManager.class); }

    private static String sound(Context c) {
        int f = c.getSystemService(NotificationManager.class).getCurrentInterruptionFilter();
        if (f == NotificationManager.INTERRUPTION_FILTER_PRIORITY || f == NotificationManager.INTERRUPTION_FILTER_ALARMS || f == NotificationManager.INTERRUPTION_FILTER_NONE) return "dnd";
        return audio(c).getRingerMode() == AudioManager.RINGER_MODE_SILENT ? "mute" : null;
    }

    /** 울리는 중(MODE_RINGTONE)은 통화가 아닙니다. */
    private static Integer call(Context c) { int m = audio(c).getMode(); return m == AudioManager.MODE_IN_CALL || m == AudioManager.MODE_IN_COMMUNICATION ? 1 : null; }

    /** 보청기(TYPE_HEARING_AID)는 알리지 않습니다. */
    private static String ear(Context c) {
        if (audio(c).isMusicActive()) return "music";
        for (AudioDeviceInfo d : audio(c).getDevices(AudioManager.GET_DEVICES_OUTPUTS)) switch (d.getType()) {
            case AudioDeviceInfo.TYPE_WIRED_HEADSET: case AudioDeviceInfo.TYPE_WIRED_HEADPHONES: case AudioDeviceInfo.TYPE_USB_HEADSET:
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP: case AudioDeviceInfo.TYPE_BLE_HEADSET: return "ear";
        }
        return null;
    }

    private static String network(Context c) {
        ConnectivityManager cm = c.getSystemService(ConnectivityManager.class);
        NetworkCapabilities n = cm.getNetworkCapabilities(cm.getActiveNetwork());
        String is = kind(n);
        if (is != null || n == null || !n.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return is;
        for (Network x : cm.getAllNetworks()) { // 예전 Android는 VPN이 무엇 위에서 도는지 알려 주지 않습니다. 함께 이어진 것을 보되 Wi-Fi가 먼저입니다
            NetworkCapabilities u = cm.getNetworkCapabilities(x);
            String k = u != null && u.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) ? kind(u) : null;
            if ("wifi".equals(k)) return k;
            if (k != null) is = k;
        }
        return is;
    }

    /** 유선(ethernet)도 "wifi"로 봅니다. VPN은 보통 그것이 도는 연결도 함께 적혀 있습니다. */
    private static String kind(NetworkCapabilities n) {
        if (n == null) return null;
        if (n.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || n.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "wifi";
        return n.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ? "cell" : null;
    }
}
