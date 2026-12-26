package io.github.koredin417.whereuat;

import android.os.SystemClock;

/**
 * 서버 시각. 휴대폰 시계는 저마다 어긋날 수 있어, 서버 응답에 적힌 시각에 맞춥니다.
 * 모두가 서버 시각의 같은 분, 같은 5분 경계에 보내므로 가족의 위치가 한꺼번에 새로워집니다.
 */
final class ServerClock {
    static final long MOVING = 60_000, ALL = 5 * 60_000, LULL = 30 * 60_000; // 초절전 시간에 쉬는 동안은 30분 경계마다, 움직이면 1분 경계마다, 가만히 있어도 모두 5분 경계마다
    static final long LATE = 1_000;                      // 경계를 확실히 넘기도록 1초 뒤에 깹니다 (서버가 주는 시각은 초 단위)
    static final long NONE = Long.MIN_VALUE;
    static volatile long offset = NONE;                  // 서버 시각 - 켜진 뒤 흐른 시간. 아직 모르면 NONE

    private ServerClock() { }

    static long now() { long o = offset; return o == NONE ? System.currentTimeMillis() : SystemClock.elapsedRealtime() + o; }

    /** 응답의 Date와 요청 앞뒤 시각으로 차이를 구합니다. 오래 걸린 응답은 부정확해서 쓰지 않습니다. */
    static long offset(long date, long before, long after) {
        return date <= 0 || after - before > 10_000 ? NONE : date + 500 - (before + after) / 2;
    }

    static void learn(long date, long before, long after) { long o = offset(date, before, after); if (o != NONE) offset = o; }

    /** 마지막으로 보낸 뒤 새 경계를 넘었는지. */
    static boolean due(long sent, long now, long every) { return now / every > sent / every; }

    /** 다음 경계에 깰 때까지 남은 시간. */
    static long until(long now, long every) { return every - now % every + LATE; }
}
