package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/** 위치가 이어지는 것만 보고 걷는지 타고 가는지. Android 없이 도는 계산만 봅니다. */
public class MoveRulesTest {
    private static final double LAT = 37.5, LON = 127.0, M = 1 / 111194.93, NONE = Double.NaN; // 위도 1m, 빠르기를 모르는 위치
    private static final long T0 = 1_000_000L, SEC = 1000L, MIN = 60_000L;
    private final MoveRules.State s = new MoveRules.State();
    private long t = T0;
    private double m;

    /** after 뒤에, 처음 자리에서 북쪽으로 m미터 떨어진 위치(오차 acc, 빠르기 speed). */
    private String at(long after, double to, double acc, double speed) { t += after; m = to; return MoveRules.fix(s, LAT + m * M, LON, acc, t, speed); }
    private String at(long after, double to) { return at(after, to, 20, NONE); }
    /** 1분마다 step미터씩 n번 나아갑니다. 마지막 답을 돌려줍니다. */
    private String go(int n, double step) { String is = null; for (int i = 0; i < n; i++) is = at(MIN, m + step); return is; }
    private String now(long after) { return MoveRules.now(s, t + after, false); }
    private void riding() { at(0, 0); assertEquals("ride", go(2, 600)); }
    private void walking() { at(0, 0); assertEquals("walk", go(3, 75)); }

    @Test public void firstFix_andStayingStill_areNothing() {
        assertNull(at(0, 0));
        assertNull(go(5, 5));
    }

    @Test public void movingFast_isARide_atTheFirstLook() {
        at(0, 0);
        assertEquals("ride", at(MIN, 250));
    }

    @Test public void walking_needsToKeepUp() {
        at(0, 0);
        assertNull("한 번으로는 아직", at(MIN, 75));
        assertEquals("walk", at(MIN, 150));
    }

    @Test public void slowWalk_isSeenOverSeveralFixes() { // 1분에 40m: 한 번에는 50m를 넘지 못합니다
        at(0, 0);
        assertEquals("walk", go(5, 40));
        assertEquals("walk", go(3, 40));
    }

    @Test public void drifting_slowerThanAWalk_isNothing() {
        at(0, 0);
        assertNull(go(15, 14));
    }

    @Test public void oneOutlier_thereAndBack_isNotAWalk() {
        at(0, 0);
        assertNull(at(MIN, 80)); assertNull(at(MIN, 5)); assertNull(at(MIN, 0));
    }

    @Test public void displacementWithinTheAccuracy_isNotMovement() {
        at(0, 0);
        assertNull(at(MIN, 90, 95, NONE)); assertNull(at(MIN, 0, 95, NONE)); assertNull(at(MIN, 94, 95, NONE));
    }

    @Test public void betweenWalkAndRide_keepsWhatItWas() { // 3~4m/s
        at(0, 0);
        assertNull(go(3, 210));
        assertEquals("walk", go(2, 75)); assertEquals("walk", go(3, 210));
        assertEquals("ride", go(1, 600)); assertEquals("ride", go(5, 210));
    }

    @Test public void stops_upToThreeMinutes_areStillTheRide() {
        riding();
        assertEquals("ride", go(3, 0));
        assertEquals("ride", now(0));
        assertNull(now(1)); // 3분을 넘김
        assertNull(go(1, 0));
        assertEquals("다시 달리면 바로", "ride", go(1, 600));
    }

    @Test public void rideToWalk_afterTwoWalkingFixes() {
        riding();
        assertEquals("ride", go(1, 80));
        assertEquals("walk", go(1, 80));
        assertEquals("walk", go(3, 80));
    }

    @Test public void slowTrafficForOneFix_isStillTheRide() {
        riding();
        assertEquals("ride", go(1, 100)); assertEquals("ride", go(1, 500)); assertEquals("ride", go(1, 100));
    }

    @Test public void walkToRide_atOnce() {
        walking();
        assertEquals("ride", go(1, 500));
    }

    @Test public void fiveMinutesWithoutMovement_isNothing() {
        walking();
        assertEquals("walk", go(5, 0));
        assertNull(now(1));
        assertNull(go(1, 0));
    }

    @Test public void resting_isNothing_andForgets() {
        riding();
        assertNull(MoveRules.now(s, t, true));
        s.clear();
        assertNull(now(0));
        assertNull("깬 뒤 첫 위치는 기준일 뿐", at(MIN, 9000));
    }

    @Test public void badFixes_areIgnored() {
        at(0, 0);
        assertNull("오차가 100m를 넘음", at(MIN, 3000, 101, 20));
        assertNull(at(MIN, 0));
        assertNull("있을 수 없는 빠르기", at(MIN, 6100));
        assertNull("돌아온 것도 탄 것이 아님", at(90 * SEC, 0));
        assertNull(at(MIN, 10));
    }

    @Test public void wrongFirstFix_isNotARideFromThere() { // 기준이 틀렸던 것입니다
        at(0, 7000);
        assertNull(at(MIN, 0)); assertNull(at(MIN, 5)); assertNull(at(MIN, 0));
    }

    @Test public void badFixWhileRiding_doesNotEndTheRide() {
        riding();
        assertEquals("ride", at(MIN, m + 50_000)); assertEquals("ride", at(MIN, 1800)); assertEquals("ride", at(MIN, 2400));
    }

    @Test public void thirtyMinuteGap_startsOver() {
        riding();
        assertNull(now(30 * MIN));
        assertNull("그 사이는 알 수 없음", at(30 * MIN, 20_000));
        assertEquals("ride", go(1, 600));
    }

    @Test public void equalOrOlderTime_isIgnored() {
        at(0, 0);
        assertNull(at(0, 900)); assertNull(at(-MIN, 900));
        t = T0; assertNull(at(MIN, 10));
        riding(); assertEquals("ride", at(0, m + 5000)); assertEquals("ride", at(0, m));
    }

    @Test public void fixesSecondsApart_areNotJudgedByTheirNoise() {
        at(0, 0);
        assertNull(at(2 * SEC, 60)); assertNull(at(2 * SEC, 0)); assertNull(at(2 * SEC, 60));
    }

    @Test public void reportedSpeed_isPreferredWhenPlausible() {
        at(0, 0);
        assertEquals("1분 평균은 느려도 막 떠난 버스", "ride", at(MIN, 150, 20, 11));
        s.clear(); at(MIN, 0, 40, NONE);
        assertNull("12초에 60m로 튀었지만 걷는 중", at(12 * SEC, 60, 40, 1.3));
    }

    @Test public void reportedSpeed_thatCannotBe_isNotUsed() {
        at(0, 0);
        assertNull("500m/s", at(MIN, 75, 20, 500)); assertEquals("walk", at(MIN, 150, 20, Double.NEGATIVE_INFINITY));
        assertEquals("방금 멈춘 버스: 1분에 600m는 걸을 수 없음", "ride", at(MIN, 750, 20, 0));
    }

    @Test public void reportedSpeed_withoutGoingAnywhere_isNothing() { // 실내에서 튀는 값
        at(0, 0);
        for (int i = 0; i < 4; i++) assertNull(at(MIN, 10 * (i % 2), 20, 6));
    }
}
