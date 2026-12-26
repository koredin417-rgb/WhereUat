package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** 가만히 있을 때 언제 쉬고 언제 깨는지. Android 없이 도는 계산만 봅니다. */
public class RestRulesTest {
    private static final double LAT = 37.5, LON = 127.0, M = 1 / 111194.93; // 위도 1m
    private static final long T0 = 1_000_000L, MIN = 60_000L;

    /** 집에서 북쪽으로 m미터 떨어진 위치(오차 acc)를 now에 받습니다. */
    private static RestRules.Spot stay(RestRules.Spot at, double m, double acc, long now) { return RestRules.stay(at, LAT + m * M, LON, acc, now); }
    private static boolean here(RestRules.Spot at, double m, double acc) { return RestRules.here(at, LAT + m * M, LON, acc); }

    @Test public void notSettled_untilThreeMinutesAtOneSpot() {
        RestRules.Spot home = stay(null, 0, 20, T0);
        assertFalse(RestRules.settled(null, T0));
        assertFalse(RestRules.settled(home, T0));
        assertSame(home, stay(home, 30, 20, T0 + MIN));
        assertSame(home, stay(home, 49.9, 20, T0 + 2 * MIN));
        assertFalse(RestRules.settled(home, T0 + 3 * MIN - 1));
        assertTrue(RestRules.settled(home, T0 + 3 * MIN));
    }

    @Test public void fixFartherThanFiftyMetres_startsTheThreeMinutesOver() {
        RestRules.Spot home = stay(null, 0, 20, T0);
        RestRules.Spot away = stay(home, 50.1, 20, T0 + 2 * MIN);
        assertEquals(LAT + 50.1 * M, away.lat, 0);
        assertEquals(LON, away.lon, 0);
        assertEquals(20, away.acc, 0);
        assertFalse(RestRules.settled(away, T0 + 3 * MIN));
        assertFalse(RestRules.settled(away, T0 + 5 * MIN - 1));
        assertTrue(RestRules.settled(away, T0 + 5 * MIN));
    }

    @Test public void inaccurateFix_isStillWhenWithinItsOwnAccuracy() {
        RestRules.Spot home = stay(null, 0, 20, T0);
        assertSame(home, stay(home, 199, 200, T0 + MIN)); // 50m와 그 위치의 오차 가운데 큰 쪽
        RestRules.Spot away = stay(home, 201, 200, T0 + 2 * MIN);
        assertEquals(200, away.acc, 0);
        assertEquals(T0 + 2 * MIN, away.since);
    }

    @Test public void slowWalk_isMeasuredFromTheFirstSpot_notFromTheLastFix() {
        RestRules.Spot home = stay(null, 0, 20, T0);
        assertSame(home, stay(home, 40, 20, T0 + MIN));
        RestRules.Spot away = stay(home, 80, 20, T0 + 2 * MIN); // 앞 위치에서는 40m지만 처음 자리에서는 80m
        assertEquals(T0 + 2 * MIN, away.since);
    }

    @Test public void restingFix_isHereWithinOneHundredMetres() {
        RestRules.Spot home = stay(null, 0, 20, T0);
        assertTrue(here(home, 99, 0));
        assertTrue(here(home, 99, 30)); // 30+20m보다 100m가 큽니다
        assertFalse(here(home, 101, 30));
    }

    @Test public void restingFix_isHereWithinItsAccuracyPlusTheSpots() {
        RestRules.Spot home = stay(null, 0, 20, T0);
        assertTrue(here(home, 419, 400));
        assertFalse(here(home, 421, 400));
        assertTrue(here(home, 1500, 1500)); // 기지국만으로 잡은 아주 거친 위치
        assertFalse(here(home, 5000, 1500));
        RestRules.Spot rough = stay(null, 0, 300, T0);
        assertTrue(here(rough, 699, 400));
        assertFalse(here(rough, 701, 400));
    }

    @Test public void restingInterval_isFiveMinutesWithMotionSensor_twoWithout() {
        assertEquals(5 * MIN, RestRules.every(true));
        assertEquals(2 * MIN, RestRules.every(false));
    }

    @Test public void afterWaking_theThreeMinutesStartOver() { // 깨면 머문 자리를 잊습니다(null)
        RestRules.Spot home = stay(null, 0, 20, T0);
        assertTrue(RestRules.settled(home, T0 + 30 * MIN));
        RestRules.Spot again = stay(null, 0, 20, T0 + 30 * MIN);
        assertFalse(RestRules.settled(again, T0 + 33 * MIN - 1));
        assertTrue(RestRules.settled(again, T0 + 33 * MIN));
    }
}
