package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;

/** 저장한 경로를 따라 버스나 열차에 탔는지 알아내는 규칙. 지도는 동쪽으로 곧은 길 하나입니다. */
public class RideRulesTest {
    private static final double LAT = 37.5, LON = 127.0, M = 1 / (111194.93 * Math.cos(Math.toRadians(LAT)));
    private static final long MIN = 60_000, T0 = 1_800_000_000_000L;
    private static final int DAY = 20270302;
    /** 집 앞 정류장(0m) → 3km 버스 10분 → 역(3100m) → 20km GTX 20분. 버스에서 내린 뒤 28분, GTX에서 내린 뒤 5분. */
    private final RideRules.Route r = new RideRules.Route("a", null, false, false, Arrays.asList(
            new RideRules.Leg("3100번 버스", RideRules.BUS, "", "", new double[][]{at(0), at(1500), at(3000)}, 10, 33),
            new RideRules.Leg("GTX-A", RideRules.GTX, "운정중앙", "서울역", new double[][]{at(3100), at(23100)}, 20, 5)));
    private final RideRules.State s = new RideRules.State();

    private static double[] at(double m) { return new double[]{LAT, LON + m * M}; }
    private RideRules.Boarding see(double min, double m, double side, double acc) { return RideRules.fix(s, r, DAY, LAT + side / 111194.93, LON + m * M, acc, T0 + Math.round(min * MIN)); }
    private RideRules.Boarding see(double min, double m) { return see(min, m, 0, 15); }

    @Test public void waitingAtTheStopThenMovingAlongTheLine_isABoarding() {
        assertNull(see(0, 5)); assertNull(see(1, 10)); assertNull(see(2, 5));
        RideRules.Boarding b = see(3, 600);
        assertNotNull(b);
        assertEquals("3100번 버스", b.name); assertTrue(b.sure);
        assertEquals("남은 버스 8분 + 그 뒤 33분", T0 + 44 * MIN, b.eta);
        assertNull("한 번만", see(4, 1100));
    }

    @Test public void walkingAlongTheLine_isNot() {
        for (int i = 0; i < 30; i++) assertNull("" + i, see(i, i * 80));
    }

    @Test public void walkingWhereTheLineComesBackPastTheStop_isNot() { // 노선이 1.5km를 돌아 정류장 100m 옆을 다시 지나는 곳
        double n = 100 / 111194.93, far = 750 / 111194.93;
        RideRules.Route loop = new RideRules.Route("l", null, false, false, Collections.singletonList(new RideRules.Leg("80번 버스", RideRules.BUS, "", "",
                new double[][]{at(0), {LAT + far, LON}, {LAT + far, LON + 100 * M}, {LAT + n, LON + 100 * M}, {LAT + n, LON + 5000 * M}}, 20, 0)));
        for (int i = 0; i < 40; i++) assertNull("" + i, RideRules.fix(s, loop, DAY, LAT + (i < 4 ? 0 : n), LON + (i < 4 ? 0 : (i - 3) * 80) * M, 15, T0 + i * MIN));
    }

    @Test public void drivingPastTheStopWithoutWaiting_isOnlyAGuess() {
        assertNull(see(0, -500)); assertNull(see(1, 50));
        RideRules.Boarding b = see(2, 700);
        assertNotNull(b); assertFalse(b.sure);
    }

    @Test public void goingTheOtherWayOrOffTheLine_isNot() {
        see(0, 5); see(1, 5); see(2, 5);
        assertNull(see(3, -700)); assertNull(see(4, -1500));
        RideRules.State other = new RideRules.State();
        for (int i = 0; i < 3; i++) RideRules.fix(other, r, DAY, LAT, LON, 15, T0 + i * MIN);
        assertNull("옆길", RideRules.fix(other, r, DAY, LAT + 400 / 111194.93, LON + 800 * M, 15, T0 + 3 * MIN));
    }

    @Test public void slowBusInTraffic_isFoundOnceItMoves() {
        see(0, 5); see(1, 5); see(2, 5);
        assertNull(see(6, 310)); // 4분에 310m는 걷는 빠르기
        assertNotNull(see(7, 700));
    }

    @Test public void theStopMissed_isAGuessFromTwoFastFixes() {
        assertNull(see(0, 400)); RideRules.Boarding b = see(2, 1200);
        assertNotNull(b); assertFalse(b.sure);
    }

    @Test public void aBadFix_isIgnored() {
        see(0, 5); see(1, 5); assertNull(see(2, 900, 0, 1500));
        assertNull("버스는 거친 위치로 정하지 않는다", see(2.5, 900, 0, 400));
    }

    @Test public void undergroundTrain_isAGuessWhenItsTrainLeavesAfterTheSignalIsLost() {
        see(0, 3100); see(1, 3100);
        long now = T0 + 8 * MIN;
        assertTrue(RideRules.waiting(s, r, now)); assertTrue(RideRules.lost(s, r, now));
        assertFalse("막 끊겼을 때는 묻지 않는다", RideRules.lost(s, r, T0 + 2 * MIN));
        assertNull("다른 쪽", RideRules.train(s, r, Collections.singletonList(new RideRules.Train("운정중앙", "운정중앙", now - MIN)), now));
        assertNull("승강장에 닿기 전에 떠난 열차", RideRules.train(s, r, Collections.singletonList(new RideRules.Train("운정중앙", "서울역", T0 + 3 * MIN)), now));
        RideRules.Boarding b = RideRules.train(s, r, Collections.singletonList(new RideRules.Train("운정중앙", "서울역", now - MIN)), now);
        assertNotNull(b); assertEquals("GTX-A", b.name); assertFalse(b.sure);
        assertEquals(T0 + (7 + 25) * MIN, b.eta);
        assertFalse(RideRules.waiting(s, r, now));
    }

    @Test public void signalBackAfterTheTrain_correctsTheArrivalOnce_withoutTellingAgain() {
        see(0, 3100); long now = T0 + 8 * MIN;
        RideRules.train(s, r, Collections.singletonList(new RideRules.Train("운정중앙", "서울역", now - MIN)), now);
        RideRules.Boarding b = see(30, 23100);
        assertNotNull(b); assertTrue(b.update); assertTrue(b.sure);
        assertEquals("같은 탑승", T0 + 7 * MIN, b.at); assertEquals(T0 + 35 * MIN, b.eta);
        assertNull(see(31, 23100));
    }

    @Test public void signalBackAlongTheRailLine_isABoardingEvenWithoutTrainData() {
        see(0, 3100); see(2, 3100);
        RideRules.Boarding b = see(14, 9000, 100, 300);
        assertNotNull(b); assertEquals("GTX-A", b.name); assertTrue(b.sure); assertFalse(b.update);
    }

    @Test public void aNewDay_startsOver_andOutsideTheHoursNothingHappens() {
        see(0, 5); see(1, 5); assertNotNull(see(2, 600));
        long next = T0 + 24 * 60 * MIN;
        for (int i = 0; i < 2; i++) assertNull(RideRules.fix(s, r, DAY + 1, LAT, LON, 15, next + i * MIN));
        assertNotNull(RideRules.fix(s, r, DAY + 1, LAT, LON + 600 * M, 15, next + 2 * MIN));
        RideRules.State o = new RideRules.State();
        for (int i = 0; i < 4; i++) assertNull(RideRules.fix(o, r, 0, LAT, LON + i * 600 * M, 15, T0 + i * MIN));
    }
}
