package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** 가족 모두가 서버 시각의 같은 때에 보내게 하는 계산. */
public class ServerClockTest {
    private static final long MIN = 60_000, T = 100 * 5 * MIN; // 서버 시각 5분 경계

    @Test public void movedPhone_isDueOncePerServerMinute() {
        assertFalse(ServerClock.due(T + 1_000, T + 59_999, ServerClock.MOVING));
        assertTrue(ServerClock.due(T + 59_000, T + MIN, ServerClock.MOVING));
    }

    @Test public void stillPhone_isDueOncePerFiveServerMinutes() {
        assertFalse(ServerClock.due(T, T + 5 * MIN - 1, ServerClock.ALL));
        assertTrue(ServerClock.due(T + 4 * MIN, T + 5 * MIN, ServerClock.ALL)); // 언제 보냈든 경계에서 모두 함께
    }

    @Test public void phonesStartedAtDifferentTimes_wakeAtTheSameMoment() {
        assertEquals(T + 5 * MIN, T + 10_000 + ServerClock.until(T + 10_000, 5 * MIN) - ServerClock.LATE);
        assertEquals(T + 5 * MIN, T + 200_000 + ServerClock.until(T + 200_000, 5 * MIN) - ServerClock.LATE);
        assertEquals(MIN + ServerClock.LATE, ServerClock.until(T, MIN));
    }

    @Test public void offset_isMeasuredFromTheMiddleOfTheRequest_andSlowAnswersAreIgnored() {
        assertEquals(T + 500 - 2_000, ServerClock.offset(T, 1_000, 3_000), 0);
        assertEquals(ServerClock.NONE, ServerClock.offset(T, 1_000, 12_000));
        assertEquals(ServerClock.NONE, ServerClock.offset(0, 1_000, 1_100)); // Date가 없는 응답
    }
}
