package io.github.koredin417.whereuat;

/**
 * 휴대폰이 가만히 있는 동안 위치를 싸게, 드물게 묻기로(쉬기) 정하는 규칙. Android와 무관한 계산만 두어 PC에서 시험할 수 있습니다.
 * 한 자리에 3분을 내리 머물면 쉬고, 쉬는 동안 받은 위치가 그 자리와 맞지 않으면 깹니다. 깨면 머문 자리를 잊습니다(null).
 */
final class RestRules {
    static final double MOVED = 50;           // m. 이보다(오차가 더 크면 오차보다) 가까우면 제자리로 봅니다. 위치를 보낼지 정할 때와 같습니다
    static final double NEAR = 100;           // m. 쉬는 동안의 위치는 거칠어서 넉넉히 봅니다
    static final long STILL_MS = 3 * 60_000L; // 3분을 내리 머물러야 쉽니다
    static final long SENSED = 5 * 60_000L, UNSENSED = 2 * 60_000L; // 쉬는 동안 위치를 묻는 간격

    private RestRules() { }

    /** 머물고 있는 자리. 처음 받은 위치 그대로이고, since는 여기 머물기 시작한 때(밀리초)입니다. */
    static final class Spot {
        final double lat, lon, acc;
        final long since;
        Spot(double lat, double lon, double acc, long since) { this.lat = lat; this.lon = lon; this.acc = acc; this.since = since; }
    }

    /**
     * 보통 때 받은 위치로 머문 자리를 정합니다. 자리에서 벗어났거나 자리가 아직 없으면(null) 이 위치가 새 자리입니다.
     * 늘 처음 자리와 견주므로 천천히 걸어도 자리가 따라 움직이지 않습니다.
     */
    static Spot stay(Spot at, double lat, double lon, double acc, long now) {
        return at != null && AlertRules.meters(at.lat, at.lon, lat, lon) < Math.max(MOVED, acc) ? at : new Spot(lat, lon, acc, now);
    }

    /** 한 자리에 3분을 내리 머물렀는지. */
    static boolean settled(Spot at, long now) { return at != null && now - at.since >= STILL_MS; }

    /** 쉬는 동안 받은 거친 위치가 머문 자리와 맞는지. 두 오차를 더한 것보다 멀면 움직인 것입니다. */
    static boolean here(Spot at, double lat, double lon, double acc) {
        return AlertRules.meters(at.lat, at.lon, lat, lon) <= Math.max(NEAR, acc + at.acc);
    }

    /** 쉬는 동안 위치를 묻는 간격. 큰 움직임 센서가 깨워 주면 5분, 없으면 떠난 것을 너무 늦게 알지 않게 2분입니다. */
    static long every(boolean sensor) { return sensor ? SENSED : UNSENSED; }
}
