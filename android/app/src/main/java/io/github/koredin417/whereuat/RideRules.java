package io.github.koredin417.whereuat;

import java.util.Arrays;
import java.util.List;

/**
 * 저장해 둔 경로의 버스나 열차에 탔는지 알아내는 규칙. Android와 무관한 계산만 두어 PC에서 시험할 수 있습니다.
 * 타는 곳에 있다가 노선을 따라 걷기보다 빠르게 나아가면 탄 것으로 봅니다. 지하의 GTX는 위치가 끊긴 동안 그 역을 떠난 열차로 짐작합니다.
 */
final class RideRules {
    static final int BUS = 0, RAIL = 1, GTX = 2;
    private static final long MIN = 60_000L, WAITED = MIN, FORGET = 40 * MIN; // 1분은 기다려야 확실한 것으로 보고, 타는 곳을 떠난 지 40분이 넘으면 잊습니다
    private static final long LOST = 2 * MIN, DOWN = 5 * MIN; // 위치가 2분 넘게 끊겨야 지하로 보고, 역에 닿아 승강장까지 5분은 걸린다고 봅니다
    private static final List<String> LINE = Arrays.asList("운정중앙", "킨텍스", "대곡", "연신내", "서울역", "삼성", "수서", "성남", "구성", "동탄");

    private RideRules() { }

    /** 경로에서 타는 것 하나. line은 타는 곳부터 내리는 곳까지의 길, min은 타고 가는 분, rest는 내린 뒤 도착까지 남는 분입니다. */
    static final class Leg {
        final String name, from, to;
        final int kind;
        final double[][] line;
        final double min, rest;
        Leg(String name, int kind, String from, String to, double[][] line, double min, double rest) {
            this.name = name; this.kind = kind; this.from = from; this.to = to; this.line = line; this.min = min; this.rest = rest;
        }
    }

    static final class Route extends AlertRules.Window {
        final List<Leg> legs;
        Route(String id, Hours hours, boolean weekdays, boolean noHolidays, List<Leg> legs) { super(id, hours, weekdays, noHolidays); this.legs = legs; }
    }

    /** 오늘 어디까지 탔는지. leg는 다음에 탈 구간입니다. */
    static final class State {
        int day, leg;
        private long[] first, near;       // 구간마다 타는 곳에 처음, 마지막으로 있던 때. 0이면 아직
        private double[] along;           // 구간마다 노선 위에서 마지막으로 본 자리(m)와 때
        private long[] seen;
        private double lat, lon;          // 마지막 위치와 때
        private long at;
        private Boarding guess;           // 열차 시각으로 짐작한 탑승. 위치가 다시 잡히면 도착 예상을 고칩니다
    }

    static final class Boarding {
        final String name;
        final long at, eta;
        final boolean sure, update; // update: 이미 알린 탑승의 도착 예상만 고칩니다
        Boarding(String name, long at, long eta, boolean sure, boolean update) { this.name = name; this.at = at; this.eta = eta; this.sure = sure; this.update = update; }
    }

    /** 방금 그 역을 떠난 열차 */
    static final class Train {
        final String at, to;
        final long left;
        Train(String at, String to, long left) { this.at = at; this.to = to; this.left = left; }
    }

    private static void ready(State s, Route r, int day) {
        int n = r.legs.size();
        if (s.day != day) { s.day = day; s.leg = 0; s.first = null; }
        if (s.first == null || s.first.length != n) { s.first = new long[n]; s.near = new long[n]; s.along = new double[n]; s.seen = new long[n]; s.at = 0; s.guess = null; }
    }

    /** 새 위치(at은 잡힌 때). day가 0이면 알릴 시간대가 아닙니다. 방금 탄 것을 알았으면 돌려줍니다. */
    static Boarding fix(State s, Route r, int day, double lat, double lon, double acc, long at) {
        if (day == 0 || acc > 1000) return null;
        ready(s, r, day);
        if (at <= s.at) return null;
        double pLat = s.lat, pLon = s.lon; long pAt = s.at;
        s.lat = lat; s.lon = lon; s.at = at;

        if (s.guess != null) {
            Leg g = r.legs.get(s.leg - 1);
            double[] on = project(g.line, lat, lon);
            if (on[0] <= Math.max(400, acc) && on[1] >= 800 + acc) {
                Boarding was = s.guess; s.guess = null;
                return new Boarding(g.name, was.at, eta(g, on, at), true, true);
            }
        }
        for (int i = s.leg; i < r.legs.size(); i++) {
            Leg g = r.legs.get(i);
            boolean bus = g.kind == BUS;
            double toStop = AlertRules.meters(lat, lon, g.line[0][0], g.line[0][1]);
            if (toStop <= Math.max(bus ? 120 : 300, Math.min(acc, 300))) {
                if (s.near[i] == 0 || at - s.near[i] > 15 * MIN) s.first[i] = at;
                s.near[i] = at; s.seen[i] = 0;
                continue;
            }
            double[] on = project(g.line, lat, lon);
            if (acc > (bus ? 200 : 1000) || on[0] > Math.max(bus ? 80 : 400, acc) || on[1] < (bus ? 300 : 800 + acc)) { s.seen[i] = 0; continue; }
            double was = s.along[i]; long then = s.seen[i];
            s.along[i] = on[1]; s.seen[i] = at;
            boolean known = s.near[i] != 0 && at - s.near[i] <= FORGET;
            double pace = then == 0 ? 0 : (on[1] - was) * 1000 / (at - then); // 앞서 노선 위에서 본 뒤의 빠르기(m/s)
            boolean ride;
            if (known) ride = on[1] * 1000 / (at - s.near[i]) >= 3 || pace >= (bus ? 4 : 6);
            else if (bus) ride = pace >= 5 && on[1] - was >= 600;
            else ride = pAt != 0 && AlertRules.meters(pLat, pLon, g.line[0][0], g.line[0][1]) < 1500 && AlertRules.meters(pLat, pLon, lat, lon) * 1000 / (at - pAt) >= 8; // 역에 들어가는 것을 놓쳤습니다
            // 노선이 되돌아오는 곳에서는 걷기만 해도 노선 위의 자리가 껑충 뜁니다. 실제로 움직인 거리도 걷기보다 빨라야 합니다
            boolean fast = known && (toStop - (bus ? 120 : 300)) * 1000 / (at - s.near[i]) >= 2.2 || pAt != 0 && AlertRules.meters(pLat, pLon, lat, lon) * 1000 / (at - pAt) >= 3;
            if (!ride || !fast) continue;
            s.leg = i + 1; s.guess = null;
            return new Boarding(g.name, at, eta(g, on, at), known && s.near[i] - s.first[i] >= WAITED, false);
        }
        return null;
    }

    private static long eta(Leg g, double[] on, long at) { return at + Math.round((g.min * (1 - on[1] / on[2]) + g.rest) * MIN); }

    /** 타는 곳에 와 있는 구간. 없으면 null. */
    private static Leg here(State s, Route r, long now) {
        if (s.first == null || s.first.length != r.legs.size()) return null;
        for (int i = s.leg; i < r.legs.size(); i++) if (s.near[i] != 0 && now - s.near[i] <= FORGET) return r.legs.get(i);
        return null;
    }

    /** 곧 탈 곳에 와 있어 위치를 자주 봐야 하는지. */
    static boolean waiting(State s, Route r, long now) { return here(s, r, now) != null; }

    /** GTX 역에 왔다가 위치가 끊겼는지. 그러면 열차가 떠났는지 물어봅니다. */
    static boolean lost(State s, Route r, long now) {
        Leg g = here(s, r, now);
        return g != null && g.kind == GTX && now - s.at >= LOST && now - s.first[r.legs.indexOf(g)] >= DOWN;
    }

    static Boarding train(State s, Route r, List<Train> trains, long now) {
        if (!lost(s, r, now)) return null;
        Leg g = here(s, r, now);
        int i = r.legs.indexOf(g), a = LINE.indexOf(g.from), b = LINE.indexOf(g.to);
        for (Train t : trains) {
            int c = LINE.indexOf(t.to);
            if (a < 0 || b < 0 || c < 0 || !t.at.equals(g.from) || (b > a ? c < b : c > b)) continue; // 내릴 역까지 가는 열차만
            if (t.left < s.first[i] + DOWN || t.left < s.near[i] - MIN / 2) continue;
            s.leg = i + 1;
            return s.guess = new Boarding(g.name, t.left, t.left + Math.round((g.min + g.rest) * MIN), false, false);
        }
        return null;
    }

    /** 길에서 떨어진 거리, 가장 가까운 곳까지 길을 따라간 거리, 길 전체의 길이(m). */
    static double[] project(double[][] line, double lat, double lon) {
        double k = Math.cos(Math.toRadians(lat)) * 111194.93, off = Double.MAX_VALUE, along = 0, run = 0;
        for (int i = 1; i < line.length; i++) {
            double ax = (line[i - 1][1] - lon) * k, ay = (line[i - 1][0] - lat) * 111194.93, dx = (line[i][1] - lon) * k - ax, dy = (line[i][0] - lat) * 111194.93 - ay;
            double l = Math.hypot(dx, dy), u = l == 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (l * l))), d = Math.hypot(ax + u * dx, ay + u * dy);
            if (d < off - 1) { off = d; along = run + u * l; }
            run += l;
        }
        return new double[]{off, along, Math.max(1, run)};
    }
}
