package io.github.koredin417.whereuat;

/**
 * 이어지는 위치로 걷는지, 타고 가는지 정하는 규칙. Android와 무관한 계산만 두어 PC에서 시험할 수 있습니다.
 * 50m(오차가 더 크면 오차)를 넘게 옮겨 갔을 때만 움직인 것으로 보고 빠르기를 잽니다. 쉬는 동안에는 보지 않습니다.
 */
final class MoveRules {
    static final String WALK = "walk", RIDE = "ride";
    private static final double ROUGH = 100;                          // m. 오차가 이보다 크면 쓰지 않습니다
    private static final double SLOW = 0.6, BRISK = 3, FAST = 4, NEVER = 100; // m/s. 걷기는 SLOW~BRISK, 타고 가는 것은 FAST부터, 그 사이는 하던 대로. NEVER를 넘으면 잘못 잡힌 위치입니다
    private static final long SOON = 10_000;                          // 이보다 잇달아 온 위치는 오차만으로도 빨라 보여 건너뜁니다
    private static final long STOP = 3 * 60_000, FORGET = 5 * 60_000; // 타고 가다 신호나 역에서 서 있는 시간, 움직임이 없으면 잊는 시간

    private MoveRules() { }

    private static final class Fix {
        final double lat, lon, acc;
        final long at;
        Fix(double lat, double lon, double acc, long at) { this.lat = lat; this.lon = lon; this.acc = acc; this.at = at; }
    }

    static final class State {
        private Fix last, base;  // 마지막 위치, 마지막으로 움직였다고 본 위치(천천히 걸으면 여러 번 모아야 50m를 넘습니다). 함께 있거나 함께 없습니다
        private Fix from;        // 걷기 시작한 듯한 곳. 튀었다가 제자리로 돌아온 것과 가립니다
        private String is;
        private long moved;      // 마지막으로 움직인 때
        void clear() { last = base = from = null; is = null; }
    }

    private static double meters(Fix a, Fix b) { return AlertRules.meters(a.lat, a.lon, b.lat, b.lon); }
    private static boolean far(Fix a, Fix b) { return meters(a, b) > Math.max(RestRules.MOVED, Math.max(a.acc, b.acc)); }

    /** 지금 "walk"인지 "ride"인지. 쉬고 있거나 한동안 움직이지 않았으면 null. */
    static String now(State s, long at, boolean resting) { return resting || s.is == null || at - s.moved > (s.is.equals(RIDE) ? STOP : FORGET) ? null : s.is; }

    /** 새 위치를 봅니다. at은 휴대폰이 켜진 뒤 흐른 시간(밀리초), speed는 위치에 적힌 빠르기(m/s, 모르면 NaN)입니다. */
    static String fix(State s, double lat, double lon, double acc, long at, double speed) {
        if (acc > ROUGH || s.last != null && at - s.last.at < SOON) return now(s, at, false);
        if ((s.is = now(s, at, false)) == null && at - s.moved > FORGET) s.from = null;
        Fix f = new Fix(lat, lon, acc, at), last = s.last;
        if (last == null || at - last.at > FORGET) { s.last = s.base = f; return s.is; } // 오래 끊긴 사이의 일은 알 수 없습니다
        if (meters(last, f) * 1000 / (at - last.at) > NEVER) { s.last = s.base = null; return s.is; } // 어느 쪽이 틀렸는지 모르므로 다음 위치부터 다시 봅니다
        Fix to = far(last, f) ? last : far(s.base, f) ? s.base : null;
        s.last = f;
        if (to == null) return s.is;
        s.base = f;
        double m = meters(to, f), sec = (at - to.at) / 1000.0, v = m / sec;
        if (speed >= Math.max(SLOW, (m - acc - to.acc) / sec) && speed <= NEVER) v = speed; // 적힌 빠르기가 옮겨 간 거리와 어긋나지 않으면 그것을 씁니다
        if (v < SLOW) return s.is;
        s.moved = at;
        if (v >= FAST) { s.is = RIDE; s.from = null; }
        else if (v <= BRISK && !WALK.equals(s.is)) {
            if (s.from != null && far(s.from, f)) { s.is = WALK; s.from = null; } else s.from = to; // 두 번 이어져야 걷는 것으로 봅니다
        }
        return s.is;
    }
}
