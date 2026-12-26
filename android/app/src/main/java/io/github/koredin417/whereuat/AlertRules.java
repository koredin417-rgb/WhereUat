package io.github.koredin417.whereuat;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 가족 알림을 낼지 정하는 규칙. Android와 무관한 계산만 두어 PC에서 시험할 수 있습니다. */
final class AlertRules {
    static final int ARRIVE = 0, LEAVE = 1, BATT = 2, STALE = 3, NEAR = 4, OFF = 5, RIDE = 6;
    static final long LEAD = 10 * 60_000L, LATE = 30 * 60_000L; // 스케줄: 시간대 10분 전부터 안에 있는지 밖에 있는지 보고, 30분 넘게 지난 일은 알리지 않습니다
    static final long STALE_MS = 3 * 60 * 60_000L; // 3시간 넘게 위치가 오지 않으면 알립니다
    static final int LOW = 20, CHARGED = 25;       // 20% 아래에서 알리고, 25%를 넘어야 다시 알립니다
    static final double FAR = 1.3;                 // 반경의 1.3배를 넘어야 나간 것으로 봅니다 (경계에서 깜빡이지 않게)
    static final double BAD_ACC = 500, ARRIVE_ACC = 200, LEAVE_ACC = 300; // m. 위치가 Wi-Fi·기지국 기준일 때가 많아 오차만큼 조심합니다

    private AlertRules() { }

    static final class Place {
        final String id, name;
        final double lat, lon, r;
        Place(String id, String name, double lat, double lon, double r) { this.id = id; this.name = name; this.lat = lat; this.lon = lon; this.r = r; }
    }

    /** 알리는 시간대와 요일. */
    static class Window {
        final String id;
        final Hours hours;
        final boolean weekdays, noHolidays;
        Window(String id, Hours hours, boolean weekdays, boolean noHolidays) { this.id = id; this.hours = hours; this.weekdays = weekdays; this.noHolidays = noHolidays; }

        /** 알릴 수 있는 때면 그날(20270301 같은 수), 아니면 0. */
        int day(long ms, Set<Integer> holidays) {
            Calendar c = hours.start(ms);
            if (c == null) return 0;
            int w = c.get(Calendar.DAY_OF_WEEK), d = c.get(Calendar.YEAR) * 10000 + (c.get(Calendar.MONTH) + 1) * 100 + c.get(Calendar.DATE);
            return weekdays && (w == Calendar.SATURDAY || w == Calendar.SUNDAY) || noHolidays && holidays.contains(d) ? 0 : d;
        }

        /** 지금, 또는 곧 시작할 시간대의 날. */
        int soon(long ms, Set<Integer> holidays) { int d = day(ms, holidays); return d != 0 ? d : day(ms + LEAD, holidays); }
    }

    /** 스케줄 하나: 그 사람이 정한 구역, 시간대, 요일. leave면 나갈 때, 아니면 들어올 때 알립니다. */
    static final class Zone extends Window {
        final String name;
        final boolean leave;
        final double lat, lon, r;
        Zone(String id, String name, boolean leave, double lat, double lon, double r, Hours hours, boolean weekdays, boolean noHolidays) {
            super(id, hours, weekdays, noHolidays); this.name = name; this.leave = leave; this.lat = lat; this.lon = lon; this.r = r;
        }
    }

    /** 그 사람의 휴대폰이 알아낸 마지막 탑승. 시각은 초입니다. */
    static final class Ride {
        final long at, eta;
        final String name;
        final boolean sure;
        Ride(long at, String name, boolean sure, long eta) { this.at = at; this.name = name; this.sure = sure; this.eta = eta; }
        String text() {
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("HH:mm", java.util.Locale.US);
            return name + (sure ? " 탔어요 · " : " 탄 것 같아요 · ") + f.format(new java.util.Date(Math.round(eta / 300.0) * 300_000L)) + "쯤 도착 예상"; // 5분 단위
        }
    }

    /** 지켜볼 사람과 켜 둔 알림. arrive와 leave는 장소 id입니다. */
    static final class Person {
        final String id, name, token;
        final Set<String> arrive, leave;
        final boolean batt, stale;
        boolean home; // 이 사람의 스케줄 알림을 받을지
        final List<Zone> zones = new ArrayList<>(); // 이 사람이 켜 둔 스케줄
        final List<Window> rides = new ArrayList<>(); // 탑승을 알리는 시간대
        Person(String id, String name, String token, Set<String> arrive, Set<String> leave, boolean batt, boolean stale) {
            this.id = id; this.name = name; this.token = token; this.arrive = arrive; this.leave = leave; this.batt = batt; this.stale = stale;
        }
    }

    /** 서버에 있는 마지막 위치. tst는 초, acc는 없으면 0, batt는 없으면 -1. */
    static final class Reading {
        final double lat, lon, acc;
        final long tst;
        final int batt;
        Ride ride; // 없으면 null
        Reading(double lat, double lon, double acc, long tst, int batt) { this.lat = lat; this.lon = lon; this.acc = acc; this.tst = tst; this.batt = batt; }
    }

    /** 한 사람에 대해 기억해 두는 것. 이것이 없으면(null) 아직 한 번도 보지 못한 사람입니다. */
    static final class State {
        long tst;           // 도착·출발을 마지막으로 따져 본 위치의 시각(초)
        long ride, eta;     // 마지막으로 본 탑승과 그 도착 예상(초)
        final Map<String, int[]> plans = new LinkedHashMap<>(); // 스케줄 id → { 반대쪽(들어오면: 밖, 나가면: 안)에서 마지막으로 본 날, 이미 알린 날 }
        boolean low, stale; // 배터리 부족과 끊김을 이미 알렸는지
        final Map<String, Boolean> in = new LinkedHashMap<>(); // 장소 id → 안에 있는지. 없으면 아직 모릅니다
    }

    static final class Event {
        final int kind, batt;
        final Person who;
        final Place place; // 배터리와 끊김 알림에는 없습니다
        Ride ride;         // 탑승 알림에만 있습니다
        boolean update;    // 떠 있는 알림의 글만 조용히 고칩니다
        Event(int kind, Person who, Place place, int batt) { this.kind = kind; this.who = who; this.place = place; this.batt = batt; }

        /** 같은 사람의 같은 알림은 새것이 옛것을 덮습니다. */
        String key() { return kind + ":" + who.id + ":" + (place == null ? "" : place.id); }

        String text() {
            switch (kind) {
                case ARRIVE: return place.name + "에 도착했어요";
                case LEAVE: return place.name + "에서 출발했어요";
                case NEAR: return place.name + "에 거의 다 왔어요";
                case OFF: return place.name + "에서 퇴근합니다";
                case RIDE: return ride.text();
                case BATT: return "배터리가 " + batt + "%예요";
                default: return "3시간 넘게 위치가 오지 않아요";
            }
        }
    }

    static final class Result {
        final State state; // 위치가 없었으면 받은 것 그대로
        final List<Event> events = new ArrayList<>();
        Result(State state) { this.state = state; }
    }

    /**
     * 한 사람의 새 위치를 보고 알릴 것을 고릅니다. now는 밀리초입니다.
     * 처음 본 위치는 기준으로만 삼고 알리지 않습니다. 위치가 없으면(null) 아무것도 바꾸지 않습니다.
     */
    static Result step(State prev, Reading r, Person who, List<Place> places, long now) { return step(prev, r, who, places, now, Collections.emptySet()); }

    static Result step(State prev, Reading r, Person who, List<Place> places, long now, Set<Integer> holidays) {
        if (r == null) return new Result(prev);
        boolean first = prev == null;
        State s = new State();
        if (!first) { s.tst = prev.tst; s.low = prev.low; s.stale = prev.stale; s.ride = prev.ride; s.eta = prev.eta; }
        for (Zone z : who.zones) { int[] was = first ? null : prev.plans.get(z.id); s.plans.put(z.id, was == null ? new int[2] : was.clone()); }
        Result out = new Result(s);

        // 도착·출발: 새로 온 위치만 따집니다. 아직 안팎을 모르는 장소는 같은 위치로도 기준을 잡습니다
        boolean usable = r.acc <= BAD_ACC, newer = r.tst > s.tst;
        for (Place p : places) {
            Boolean was = first ? null : prev.in.get(p.id), is = was;
            if (usable && (newer || was == null)) {
                double d = meters(r.lat, r.lon, p.lat, p.lon);
                if (d <= p.r && r.acc <= ARRIVE_ACC) {
                    is = true;
                    if (was != null && !was && who.arrive.contains(p.id)) out.events.add(new Event(ARRIVE, who, p, -1));
                } else if (d > p.r * FAR + Math.min(r.acc, LEAVE_ACC)) {
                    is = false;
                    if (was != null && was && who.leave.contains(p.id)) out.events.add(new Event(LEAVE, who, p, -1));
                }
            }
            if (is != null) s.in.put(p.id, is); // 설정에서 빠진 장소는 여기서 사라집니다
        }
        if (usable && who.home) for (Zone z : who.zones) plan(s.plans.get(z.id), z, r, who, now, holidays, out);
        if (usable && newer) s.tst = r.tst;
        if (r.ride != null && (r.ride.at > s.ride || r.ride.at == s.ride && r.ride.eta != s.eta)) {
            boolean update = r.ride.at == s.ride;
            s.ride = r.ride.at; s.eta = r.ride.eta;
            if (!first && who.home && (update ? now < r.ride.eta * 1000 + LATE : now - r.ride.at * 1000 <= LATE)) { Event e = new Event(RIDE, who, null, -1); e.ride = r.ride; e.update = update; out.events.add(e); }
        }

        if (r.batt >= 0) { // 배터리 값이 없으면 그대로 둡니다
            if (r.batt < LOW) {
                if (!first && !s.low && who.batt) out.events.add(new Event(BATT, who, null, r.batt));
                s.low = true;
            } else if (r.batt >= CHARGED) s.low = false;
        }

        if (now - r.tst * 1000 > STALE_MS) {
            if (!first && !s.stale && who.stale) out.events.add(new Event(STALE, who, null, -1));
            s.stale = true;
        } else s.stale = false;
        return out;
    }

    /** 스케줄 하나: 그 시간대에 구역을 들어오거나 나가면 하루에 한 번. 처음부터 그쪽에 있었으면 알리지 않습니다. */
    private static void plan(int[] mem, Zone z, Reading r, Person who, long now, Set<Integer> holidays, Result out) {
        long at = r.tst * 1000;
        double d = meters(r.lat, r.lon, z.lat, z.lon);
        boolean in = d <= z.r && r.acc <= ARRIVE_ACC, away = d > z.r + Math.min(r.acc, LEAVE_ACC);
        if (z.leave ? in : away) { int soon = z.soon(at, holidays); if (soon != 0) mem[0] = soon; return; }
        int day = z.day(at, holidays);
        if (!(z.leave ? away : in) || day == 0 || mem[0] != day || mem[1] == day) return;
        mem[1] = day;
        if (now - at <= LATE) out.events.add(new Event(z.leave ? OFF : NEAR, who, new Place(z.id, z.name, z.lat, z.lon, z.r), -1));
    }

    /** 설정에서 빠진 사람과 장소의 기억을 지웁니다. 지운 것이 있으면 true. */
    static boolean prune(Map<String, State> all, Collection<Person> people, Collection<Place> places) {
        Set<String> who = new HashSet<>(), where = new HashSet<>();
        for (Person p : people) who.add(p.id);
        for (Place p : places) where.add(p.id);
        boolean cut = all.keySet().retainAll(who);
        for (State s : all.values()) cut |= s.in.keySet().retainAll(where);
        return cut;
    }

    /** 두 곳 사이의 거리(m). */
    static double meters(double lat1, double lon1, double lat2, double lon2) {
        double a = Math.toRadians(lat1), b = Math.toRadians(lat2), dLat = b - a, dLon = Math.toRadians(lon2 - lon1);
        double h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a) * Math.cos(b) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
    }
}
