package io.github.koredin417.whereuat;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** 탑승 알림을 켠 경로들. 경로는 이 휴대폰에만 두고, 탄 것과 도착 예상만 가족에게 보냅니다. 언제 탄 것인지는 RideRules가 정합니다. */
final class Rides {
    static String api = null; // 시험할 때만 바꿉니다
    private static final int MANY = 10, LEGS = 8, POINTS = 400;

    final List<RideRules.Route> routes = new ArrayList<>();
    private final List<RideRules.State> states = new ArrayList<>();
    private final Set<Integer> holidays = new LinkedHashSet<>();
    private String trains = "";
    final String json;

    private Rides(String json) { this.json = json; }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("rides", Context.MODE_PRIVATE); }

    /** 웹 화면이 넘긴 경로를 확인해 저장합니다. 쓸 것이 없으면 지웁니다. 바뀌었으면 true. */
    static boolean set(Context c, String json) {
        SharedPreferences p = prefs(c);
        String next = parse(json) == null ? null : json;
        if (java.util.Objects.equals(next, p.getString("cfg", null))) return false;
        SharedPreferences.Editor e = p.edit();
        if (next == null) e.clear(); else e.putString("cfg", next);
        e.apply();
        return true;
    }

    static Rides load(Context c) {
        SharedPreferences p = prefs(c);
        Rides r = parse(p.getString("cfg", null));
        if (r != null) for (int i = 0; i < r.routes.size(); i++) { // 앱이 다시 시작돼도 오늘 이미 알린 탑승은 다시 알리지 않습니다
            String[] v = p.getString("told:" + r.routes.get(i).id, "0:0").split(":");
            r.states.get(i).day = Integer.parseInt(v[0]); r.states.get(i).leg = Integer.parseInt(v[1]);
        }
        return r;
    }

    static Rides parse(String json) {
        if (json == null || json.isEmpty() || json.length() > AlertConfig.MAX) return null;
        try {
            JSONObject o = new JSONObject(json);
            Rides out = new Rides(json);
            out.trains = o.optString("api");
            if (!out.trains.startsWith("https://")) out.trains = "";
            out.holidays.addAll(AlertConfig.holidays(o));
            JSONArray a = o.optJSONArray("rides");
            for (int i = 0; a != null && i < a.length() && out.routes.size() < MANY; i++) {
                JSONObject r = a.optJSONObject(i);
                AlertRules.Window w = r == null ? null : AlertConfig.window(r);
                List<RideRules.Leg> legs = w == null ? new ArrayList<>() : legs(r.optJSONArray("legs"));
                if (legs.isEmpty()) continue;
                out.routes.add(new RideRules.Route(w.id, w.hours, w.weekdays, w.noHolidays, legs)); out.states.add(new RideRules.State());
            }
            return out.routes.isEmpty() ? null : out;
        } catch (JSONException | RuntimeException e) { return null; }
    }

    private static List<RideRules.Leg> legs(JSONArray a) throws JSONException {
        List<RideRules.Leg> out = new ArrayList<>();
        for (int i = 0; a != null && i < a.length() && i < LEGS; i++) {
            JSONObject o = a.getJSONObject(i);
            JSONArray l = o.getJSONArray("line");
            int n = Math.min(POINTS, l.length()), kind = o.optInt("k");
            double[][] line = new double[n][];
            for (int j = 0; j < n; j++) line[j] = new double[]{l.getJSONArray(j).getDouble(0), l.getJSONArray(j).getDouble(1)};
            double min = o.getDouble("min"), rest = o.getDouble("rest");
            if (n < 2 || o.optString("n").isEmpty() || !(min > 0 && min < 600) || !(rest >= 0 && rest < 600)) return new ArrayList<>();
            out.add(new RideRules.Leg(o.getString("n"), kind == RideRules.GTX || kind == RideRules.RAIL ? kind : RideRules.BUS, o.optString("from"), o.optString("to"), line, min, rest));
        }
        return out;
    }

    private interface Look { RideRules.Boarding at(RideRules.State s, RideRules.Route r, int day); }

    private RideRules.Boarding each(Context c, long now, Look look) {
        RideRules.Boarding out = null;
        for (int i = 0; i < routes.size(); i++) {
            RideRules.Route r = routes.get(i); RideRules.State s = states.get(i);
            int leg = s.leg, day = r.day(now, holidays);
            RideRules.Boarding b = look.at(s, r, day);
            if (s.leg != leg) prefs(c).edit().putString("told:" + r.id, s.day + ":" + s.leg).apply();
            if (out == null) out = b; // 두 경로의 시간대가 겹쳐도 한 번만 알립니다
        }
        return out;
    }

    RideRules.Boarding fix(Context c, double lat, double lon, double acc, long at) { return each(c, at, (s, r, day) -> RideRules.fix(s, r, day, lat, lon, acc, at)); }
    RideRules.Boarding train(Context c, List<RideRules.Train> l, long now) { return each(c, now, (s, r, day) -> day == 0 ? null : RideRules.train(s, r, l, now)); }

    boolean waiting(long now) { for (int i = 0; i < routes.size(); i++) if (routes.get(i).day(now, holidays) != 0 && RideRules.waiting(states.get(i), routes.get(i), now)) return true; return false; }
    boolean lost(long now) { for (int i = 0; i < routes.size(); i++) if (routes.get(i).day(now, holidays) != 0 && RideRules.lost(states.get(i), routes.get(i), now)) return true; return false; }

    /** 가족에게 보낼 글. 다음 탑승이 이것을 덮습니다. */
    static String body(RideRules.Boarding b) {
        try {
            return new JSONObject().put("ride", new JSONObject().put("at", b.at / 1000).put("n", b.name).put("ok", b.sure).put("eta", b.eta / 1000)).toString();
        } catch (JSONException e) { return ""; }
    }

    /** 방금 역을 떠난 GTX-A 열차들. 길찾기 중계 서버에 묻고, 못 받으면 비어 있습니다. */
    List<RideRules.Train> trains() {
        List<RideRules.Train> out = new ArrayList<>();
        String url = api != null ? api : trains;
        if (url.isEmpty()) return out;
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(8_000); h.setReadTimeout(8_000); h.setRequestMethod("POST"); h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json");
            h.setRequestProperty("Origin", MainActivity.WEB.replaceAll("^(https://[^/]+)/.*", "$1")); // 중계 서버는 우리 사이트에서 온 요청만 받습니다
            try (OutputStream o = h.getOutputStream()) { o.write("{\"live\":\"gtx\"}".getBytes(StandardCharsets.UTF_8)); }
            if (h.getResponseCode() != 200) return out;
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) { byte[] buf = new byte[4096]; for (int n; (n = in.read(buf)) > 0 && b.size() < 64 * 1024; ) b.write(buf, 0, n); }
            long now = ServerClock.now();
            JSONArray l = new JSONObject(b.toString("UTF-8")).optJSONArray("list");
            for (int i = 0; l != null && i < l.length(); i++) {
                JSONObject t = l.getJSONObject(i);
                if ("2".equals(t.optString("st"))) out.add(new RideRules.Train(station(t.optString("at")), station(t.optString("to")), now - t.optLong("age") * 1000)); // 2는 역을 떠남
            }
        } catch (Exception e) { out.clear(); } finally { if (h != null) h.disconnect(); }
        return out;
    }

    private static String station(String s) { String n = s.replaceAll("\\(.*\\)", "").replaceAll("역$", ""); return n.equals("서울") ? "서울역" : n; }
}
