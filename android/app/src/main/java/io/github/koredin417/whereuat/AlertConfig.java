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
    final List<AlertRules.Person> people = new ArrayList<>();
    final List<AlertRules.Place> places = new ArrayList<>();

    private AlertConfig(String key, String rt) { this.key = key; this.rt = rt; }

    /** 올바르지 않거나 켜 둔 알림이 하나도 없으면 null이고, 그러면 모두 지웁니다. */
    static AlertConfig parse(String json) {
        if (json == null || json.isEmpty() || json.length() > MAX) return null;
        try {
            JSONObject o = new JSONObject(json);
            AlertConfig c = new AlertConfig(str(o, "key"), str(o, "rt"));
            if (!c.key.matches("[A-Za-z0-9_-]{20,80}") || c.rt.isEmpty() || c.rt.length() > RT) return null;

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

            Set<String> seen = new HashSet<>();
            list = o.optJSONArray("people");
            for (int i = 0; list != null && i < list.length() && c.people.size() < MANY; i++) {
                JSONObject p = list.optJSONObject(i);
                if (p == null) continue;
                String id = str(p, "id"), token = str(p, "token");
                Set<String> arrive = pick(p.optJSONArray("arrive"), ids), leave = pick(p.optJSONArray("leave"), ids);
                boolean batt = p.optBoolean("batt"), stale = p.optBoolean("stale");
                if (!id(id) || !token.matches("[0-9a-f]{40}") || arrive.isEmpty() && leave.isEmpty() && !batt && !stale || !seen.add(id)) continue;
                c.people.add(new AlertRules.Person(id, name(p, "가족"), token, arrive, leave, batt, stale));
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

    /** 저장해 두는 글. 받은 모양 그대로이고, 로그인 정보가 바뀌었으면 새것(rt)을 넣습니다. */
    String json(String rt) throws JSONException {
        JSONArray ps = new JSONArray(), ws = new JSONArray();
        for (AlertRules.Place p : places) ps.put(new JSONObject().put("id", p.id).put("name", p.name).put("lat", p.lat).put("lon", p.lon).put("r", p.r));
        for (AlertRules.Person p : people) ws.put(new JSONObject().put("id", p.id).put("name", p.name).put("token", p.token)
                .put("arrive", new JSONArray(p.arrive)).put("leave", new JSONArray(p.leave)).put("batt", p.batt).put("stale", p.stale));
        return new JSONObject().put("key", key).put("rt", rt).put("people", ws).put("places", ps).toString();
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
            return new AlertRules.Reading(lat, lon, acc > 0 ? acc : 0, tst, batt >= 0 && batt <= 100 ? (int) Math.round(batt) : -1);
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
                s.tst = j.optLong("t"); s.low = j.optBoolean("low"); s.stale = j.optBoolean("stale");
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
            JSONObject in = new JSONObject();
            for (Map.Entry<String, Boolean> p : s.in.entrySet()) in.put(p.getKey(), p.getValue().booleanValue());
            o.put(e.getKey(), new JSONObject().put("t", s.tst).put("low", s.low).put("stale", s.stale).put("in", in));
        }
        return o.toString();
    }
}
