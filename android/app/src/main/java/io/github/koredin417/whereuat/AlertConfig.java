package io.github.koredin417.whereuat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 웹 화면이 넘긴 알림 설정을 확인해 쓸 수 있는 것만 남깁니다. 서버의 위치와 기억해 둔 상태를 읽고 쓰는 것도 여기 있습니다. */
final class AlertConfig {
    static final int MAX = 64 * 1024; // 글자 수. 이보다 긴 설정은 받지 않습니다
    private static final int MANY = 20, NAME = 40, ID = 64, RT = 4096;

    final String key, rt; // Firebase 웹 API 열쇠와, 내 이름으로 위치를 읽을 때 쓰는 로그인 정보. 로그에 남기지 않습니다
    String app = "", project = ""; // 서버가 알림을 보낼 때 쓰는 Firebase 앱 번호와 프로젝트. 아직 없으면 비어 있고, 그러면 휴대폰이 직접 봅니다
    final List<AlertRules.Person> people = new ArrayList<>();
    final List<AlertRules.Place> places = new ArrayList<>();

    final Set<Integer> holidays = new LinkedHashSet<>(); // 20270301 같은 수

    private AlertConfig(String key, String rt) { this.key = key; this.rt = rt; }

    /** 올바르지 않거나 켜 둔 알림이 하나도 없으면 null이고, 그러면 모두 지웁니다. */
    static AlertConfig parse(String json) {
        if (json == null || json.isEmpty() || json.length() > MAX) return null;
        try {
            JSONObject o = new JSONObject(json);
            AlertConfig c = new AlertConfig(str(o, "key"), str(o, "rt"));
            if (!c.key.matches("[A-Za-z0-9_-]{20,80}") || c.rt.isEmpty() || c.rt.length() > RT) return null;

            if (str(o, "app").matches("1:\\d{6,20}:android:[0-9a-f]{8,64}") && str(o, "project").matches("[a-z0-9-]{4,40}")) { c.app = str(o, "app"); c.project = str(o, "project"); }

            Set<String> ids = new HashSet<>();
            JSONArray list = o.optJSONArray("places");
            for (int i = 0; list != null && i < list.length() && c.places.size() < MANY; i++) {
                JSONObject p = list.optJSONObject(i);
                if (p == null) continue;
                String id = str(p, "id");
                double lat = p.optDouble("lat"), lon = p.optDouble("lon"), r = p.optDouble("r", 150);
                if (!id(id) || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) || !ids.add(id)) continue; // 숫자가 아니면(NaN) 여기서 걸립니다
                c.places.add(new AlertRules.Place(id, name(p, "장소"), lat, lon, Double.isNaN(r) ? 150 : Math.max(50, Math.min(2000, r)))); // 반경은 50~2000m
            }

            c.holidays.addAll(holidays(o));

            Set<String> seen = new HashSet<>();
            list = o.optJSONArray("people");
            for (int i = 0; list != null && i < list.length() && c.people.size() < MANY; i++) {
                JSONObject p = list.optJSONObject(i);
                if (p == null) continue;
                String id = str(p, "id"), token = str(p, "token");
                Set<String> arrive = pick(p.optJSONArray("arrive"), ids), leave = pick(p.optJSONArray("leave"), ids);
                boolean batt = p.optBoolean("batt"), stale = p.optBoolean("stale"), home = p.optBoolean("home");
                if (!id(id) || !token.matches("[0-9a-f]{40}") || arrive.isEmpty() && leave.isEmpty() && !batt && !stale && !home || !seen.add(id)) continue;
                AlertRules.Person who = new AlertRules.Person(id, name(p, "가족"), token, arrive, leave, batt, stale);
                who.home = home; who.zones.addAll(zones(p)); who.rides.addAll(rides(p));
                c.people.add(who);
            }
            return c.people.isEmpty() ? null : c;
        } catch (JSONException | RuntimeException e) { return null; }
    }

    private static String str(JSONObject o, String k) { Object v = o.opt(k); return v instanceof String ? (String) v : ""; }

    private static boolean id(String s) {
        if (s.isEmpty() || s.length() > ID) return false;
        for (int i = 0; i < s.length(); i++) if (s.charAt(i) < ' ') return false;
        return true;
    }

    /** 스케줄들 [{on, id, name, leave, lat, lon, r, hours, wk, hol}]. 꺼 두었거나 올바르지 않은 것은 뺍니다. 1.10은 하나만 "home"에 두었습니다. */
    private static List<AlertRules.Zone> zones(JSONObject from) {
        List<AlertRules.Zone> out = new ArrayList<>();
        JSONArray a = from.optJSONArray("plans");
        if (a == null) { a = new JSONArray(); JSONObject old = from.optJSONObject("home"); if (old != null) a.put(old); }
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < a.length() && out.size() < MANY; i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null || !o.optBoolean("on")) continue;
            double lat = o.optDouble("lat"), lon = o.optDouble("lon"), r = o.optDouble("r", 1000);
            Hours h = Hours.parse(str(o, "hours"));
            String id = str(o, "id").isEmpty() ? "home" : str(o, "id");
            if (h == null || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) || Double.isNaN(r) || !id(id) || !seen.add(id)) continue;
            out.add(new AlertRules.Zone(id, name(o, "집"), o.optBoolean("leave"), lat, lon, Math.max(200, Math.min(5000, r)), h, o.optBoolean("wk"), o.optBoolean("hol")));
        }
        return out;
    }

    static Set<Integer> holidays(JSONObject o) {
        Set<Integer> out = new LinkedHashSet<>();
        JSONArray a = o.optJSONArray("hol");
        for (int i = 0; a != null && i < a.length() && i < 400; i++) {
            String d = a.optString(i);
            if (d.matches("\\d{4}-\\d{2}-\\d{2}")) out.add(Integer.parseInt(d.replace("-", "")));
        }
        return out;
    }

    /** 시간대 하나 {on, id, hours, wk, hol}. 꺼 두었거나 올바르지 않으면 null. */
    static AlertRules.Window window(JSONObject o) {
        Hours h = Hours.parse(str(o, "hours"));
        return !o.optBoolean("on") || h == null || !id(str(o, "id")) ? null : new AlertRules.Window(str(o, "id"), h, o.optBoolean("wk"), o.optBoolean("hol"));
    }

    /** 그 사람이 탑승을 알리는 시간대들. 경로 자체는 서버에 없습니다. */
    private static List<AlertRules.Window> rides(JSONObject from) {
        List<AlertRules.Window> out = new ArrayList<>();
        JSONArray a = from.optJSONArray("rides");
        for (int i = 0; a != null && i < a.length() && out.size() < MANY; i++) {
            JSONObject o = a.optJSONObject(i);
            AlertRules.Window w = o == null ? null : window(o);
            if (w != null) out.add(w);
        }
        return out;
    }

    static List<AlertRules.Window> rides(String body) {
        try { return rides(new JSONObject(body)); } catch (JSONException | RuntimeException e) { return new ArrayList<>(); }
    }

    /** 서버의 위치에 함께 적힌 스케줄. 본인이 바꾸면 앱을 열지 않아도 따라갑니다. */
    static List<AlertRules.Zone> zones(String body) {
        try { return zones(new JSONObject(body)); } catch (JSONException | RuntimeException e) { return new ArrayList<>(); }
    }

    /** 지금 1분마다 봐야 하는지: 늘 보는 알림이 있거나, 누군가의 스케줄 시간대입니다. */
    boolean busy(long now) {
        for (AlertRules.Person p : people) {
            if (!p.arrive.isEmpty() || !p.leave.isEmpty() || p.batt || p.stale) return true;
            if (p.home) for (AlertRules.Zone z : p.zones) if (z.soon(now, holidays) != 0) return true;
            if (p.home) for (AlertRules.Window w : p.rides) if (w.soon(now, holidays) != 0) return true;
        }
        return false;
    }

    /** 이름은 40자까지만 씁니다. */
    private static String name(JSONObject o, String or) {
        String s = str(o, "name").trim();
        if (s.codePointCount(0, s.length()) > NAME) s = s.substring(0, s.offsetByCodePoints(0, NAME));
        return s.isEmpty() ? or : s;
    }

    /** 설정에 있는 장소만 남깁니다. */
    private static Set<String> pick(JSONArray a, Set<String> known) {
        Set<String> out = new LinkedHashSet<>();
        for (int i = 0; a != null && i < a.length(); i++) {
            Object v = a.opt(i);
            if (v instanceof String && known.contains(v)) out.add((String) v);
        }
        return out;
    }

    private static JSONArray plans(AlertRules.Person p) throws JSONException {
        JSONArray a = new JSONArray();
        for (AlertRules.Zone z : p.zones) a.put(new JSONObject().put("on", true).put("id", z.id).put("name", z.name).put("leave", z.leave).put("lat", z.lat).put("lon", z.lon).put("r", z.r)
                .put("hours", z.hours.toString()).put("wk", z.weekdays).put("hol", z.noHolidays));
        return a;
    }

    private static JSONArray rides(AlertRules.Person p) throws JSONException {
        JSONArray a = new JSONArray();
        for (AlertRules.Window w : p.rides) a.put(new JSONObject().put("on", true).put("id", w.id).put("hours", w.hours.toString()).put("wk", w.weekdays).put("hol", w.noHolidays));
        return a;
    }

    /** 저장해 두는 글. 받은 모양 그대로이고, 로그인 정보가 바뀌었으면 새것(rt)을 넣습니다. */
    String json(String rt) throws JSONException {
        JSONArray ps = new JSONArray(), ws = new JSONArray(), hs = new JSONArray();
        for (AlertRules.Place p : places) ps.put(new JSONObject().put("id", p.id).put("name", p.name).put("lat", p.lat).put("lon", p.lon).put("r", p.r));
        for (int d : holidays) hs.put(String.format(java.util.Locale.US, "%04d-%02d-%02d", d / 10000, d / 100 % 100, d % 100));
        for (AlertRules.Person p : people) ws.put(new JSONObject().put("id", p.id).put("name", p.name).put("token", p.token)
                .put("arrive", new JSONArray(p.arrive)).put("leave", new JSONArray(p.leave)).put("batt", p.batt).put("stale", p.stale).put("home", p.home)
                .put("plans", plans(p)).put("rides", rides(p)));
        return new JSONObject().put("key", key).put("rt", rt).put("app", app).put("project", project).put("hol", hs).put("people", ws).put("places", ps).toString();
    }

    /** 서버에 맡길 때 적는 글: 누구의 무엇을 볼지만. 로그인 정보는 빼고, 스케줄은 서버가 그 사람의 위치에서 바로 읽습니다. */
    String watch() throws JSONException {
        JSONObject o = new JSONObject(json(""));
        for (String k : new String[]{"key", "rt", "app", "project"}) o.remove(k);
        JSONArray ps = o.getJSONArray("people");
        for (int i = 0; i < ps.length(); i++) { ps.getJSONObject(i).remove("plans"); ps.getJSONObject(i).remove("rides"); }
        return o.toString();
    }

    /** 서버가 준 위치 {lat, lon, acc, tst, batt}. 없거나(null) 읽을 수 없으면 null. */
    static AlertRules.Reading reading(String body) {
        try {
            Object v = new JSONTokener(body).nextValue();
            if (!(v instanceof JSONObject)) return null;
            JSONObject o = (JSONObject) v;
            double lat = o.optDouble("lat"), lon = o.optDouble("lon"), acc = o.optDouble("acc", 0), batt = o.optDouble("batt", -1);
            long tst = o.optLong("tst", 0);
            if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) || tst <= 0) return null;
            AlertRules.Reading r = new AlertRules.Reading(lat, lon, acc > 0 ? acc : 0, tst, batt >= 0 && batt <= 100 ? (int) Math.round(batt) : -1);
            JSONObject ride = o.optJSONObject("ride");
            if (ride != null && ride.optLong("at") > 0 && ride.optLong("eta") > 0 && !str(ride, "n").isEmpty())
                r.ride = new AlertRules.Ride(ride.optLong("at"), name(new JSONObject().put("name", str(ride, "n")), "차"), ride.optBoolean("ok"), ride.optLong("eta"));
            return r;
        } catch (JSONException | RuntimeException e) { return null; }
    }

    /** 사람별로 기억해 둔 상태. 읽을 수 없으면 처음부터 다시 기준을 잡습니다. */
    static Map<String, AlertRules.State> states(String json) {
        Map<String, AlertRules.State> all = new LinkedHashMap<>();
        if (json == null) return all;
        try {
            JSONObject o = new JSONObject(json);
            for (Iterator<String> i = o.keys(); i.hasNext(); ) {
                String who = i.next();
                JSONObject j = o.optJSONObject(who), in = j == null ? null : j.optJSONObject("in");
                if (j == null) continue;
                AlertRules.State s = new AlertRules.State();
                s.tst = j.optLong("t"); s.low = j.optBoolean("low"); s.stale = j.optBoolean("stale"); s.ride = j.optLong("ride"); s.eta = j.optLong("eta");
                JSONObject plans = j.optJSONObject("plans");
                if (plans != null) for (Iterator<String> k = plans.keys(); k.hasNext(); ) { String id = k.next(); JSONArray d = plans.optJSONArray(id); if (d != null) s.plans.put(id, new int[]{d.optInt(0), d.optInt(1)}); }
                if (in != null) for (Iterator<String> k = in.keys(); k.hasNext(); ) { String place = k.next(); s.in.put(place, in.optBoolean(place)); }
                all.put(who, s);
            }
        } catch (JSONException | RuntimeException e) { all.clear(); }
        return all;
    }

    static String json(Map<String, AlertRules.State> all) throws JSONException {
        JSONObject o = new JSONObject();
        for (Map.Entry<String, AlertRules.State> e : all.entrySet()) {
            AlertRules.State s = e.getValue();
            JSONObject in = new JSONObject(), plans = new JSONObject();
            for (Map.Entry<String, int[]> p : s.plans.entrySet()) plans.put(p.getKey(), new JSONArray().put(p.getValue()[0]).put(p.getValue()[1]));
            for (Map.Entry<String, Boolean> p : s.in.entrySet()) in.put(p.getKey(), p.getValue().booleanValue());
            o.put(e.getKey(), new JSONObject().put("t", s.tst).put("low", s.low).put("stale", s.stale).put("ride", s.ride).put("eta", s.eta).put("plans", plans).put("in", in));
        }
        return o.toString();
    }
}
