package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 가족 알림을 언제 내는지. Android 없이 도는 계산만 봅니다. */
public class AlertRulesTest {
    private static final double LAT = 37.5, LON = 127.0, M = 1 / 111194.93; // 위도 1m
    private static final long T0 = 1_766_700_000L;
    private static final AlertRules.Place HOME = new AlertRules.Place("p1", "집", LAT, LON, 150), WORK = new AlertRules.Place("p2", "회사", LAT + 0.1, LON, 150);
    private static final List<AlertRules.Place> PLACES = Arrays.asList(HOME, WORK);
    private static final AlertRules.Person DAD = dad(true, true, true, true);

    private static Set<String> ids(String... s) { return new HashSet<>(Arrays.asList(s)); }
    private static AlertRules.Person dad(boolean arrive, boolean leave, boolean batt, boolean stale) {
        return new AlertRules.Person("u1", "아빠", "0123456789abcdef0123456789abcdef01234567", arrive ? ids("p1", "p2") : ids(), leave ? ids("p1", "p2") : ids(), batt, stale);
    }
    /** 집에서 북쪽으로 m미터 떨어진 위치. */
    private static AlertRules.Reading at(double m, double acc, long tst, int batt) { return new AlertRules.Reading(LAT + m * M, LON, acc, tst, batt); }
    /** 위치를 받은 지 1분 뒤에 봅니다. */
    private static AlertRules.Result step(AlertRules.State s, AlertRules.Reading r) { return AlertRules.step(s, r, DAD, PLACES, r.tst * 1000 + 60_000); }
    private static String told(AlertRules.Result r) {
        List<String> l = new ArrayList<>();
        for (AlertRules.Event e : r.events) l.add(e.who.name + ": " + e.text());
        return l.toString();
    }

    @Test public void firstLocation_onlySetsTheBaseline() {
        AlertRules.Result r = AlertRules.step(null, at(20, 10, T0, 5), DAD, PLACES, T0 * 1000 + 4 * 3600_000L); // 집 안, 배터리 5%, 4시간 전 위치
        assertEquals("[]", told(r));
        assertTrue(r.state.in.get("p1"));
        assertFalse(r.state.in.get("p2"));
        assertTrue(r.state.low && r.state.stale);
        r = AlertRules.step(r.state, at(20, 10, T0 + 60, 5), DAD, PLACES, T0 * 1000 + 4 * 3600_000L);
        assertEquals("[]", told(r)); // 이미 그런 상태였으니 다음에도 알리지 않습니다
    }

    @Test public void arrive_whenComingInFromOutsideWithGoodAccuracy() {
        AlertRules.Result r = step(step(null, at(500, 20, T0, 80)).state, at(400, 20, T0 + 60, 80));
        assertEquals("[]", told(r));
        r = step(r.state, at(60, 250, T0 + 120, 80)); // 오차가 200m를 넘으면 도착으로 보지 않습니다
        assertEquals("[]", told(r));
        assertFalse(r.state.in.get("p1"));
        r = step(r.state, at(60, 30, T0 + 180, 80));
        assertEquals("[아빠: 집에 도착했어요]", told(r));
        assertEquals(AlertRules.ARRIVE + ":u1:p1", r.events.get(0).key());
        assertEquals("[]", told(step(r.state, at(40, 30, T0 + 240, 80))));
    }

    @Test public void leave_onlyBeyondRadiusTimesOnePointThree_noFlappingAtTheEdge() {
        AlertRules.Result r = step(null, at(30, 10, T0, 80));
        long t = T0;
        for (double m : new double[]{140, 160, 140, 190, 149, 194, 151, 160}) {
            r = step(r.state, at(m, 0, t += 60, 80));
            assertEquals(m + "m", "[]", told(r));
        }
        r = step(r.state, at(200, 0, t += 60, 80));
        assertEquals("[아빠: 집에서 출발했어요]", told(r));
        r = step(r.state, at(160, 0, t += 60, 80)); // 반경 밖이라 도착이 아니고, 이미 나갔으니 출발도 아닙니다
        assertEquals("[]", told(r));
        assertEquals("[아빠: 집에 도착했어요]", told(step(r.state, at(140, 0, t + 60, 80))));
    }

    @Test public void leave_allowsForTheAccuracyOfTheLocation() {
        AlertRules.State in = step(null, at(30, 10, T0, 80)).state;
        AlertRules.Result r = step(in, at(230, 120, T0 + 60, 80)); // 기준 150×1.3+120 = 315m
        assertEquals("[]", told(r));
        assertTrue(r.state.in.get("p1"));
        assertEquals("[아빠: 집에서 출발했어요]", told(step(r.state, at(400, 20, T0 + 120, 80)))); // 기준 215m
        assertEquals("[]", told(step(in, at(480, 450, T0 + 60, 80)))); // 오차는 300m까지만 더합니다 (기준 495m)
        assertEquals("[아빠: 집에서 출발했어요]", told(step(in, at(500, 450, T0 + 60, 80))));
    }

    @Test public void veryInaccurateLocations_areIgnoredForPlaces() {
        AlertRules.State in = step(null, at(30, 10, T0, 80)).state;
        AlertRules.Result r = step(in, at(5000, 501, T0 + 60, 80));
        assertEquals("[]", told(r));
        assertTrue(r.state.in.get("p1"));
        assertEquals(T0, r.state.tst);
        assertEquals("[아빠: 집에서 출발했어요]", told(step(r.state, at(5000, 20, T0 + 60, 80))));
    }

    @Test public void sameTimestamp_isNotEvaluatedAgain() {
        AlertRules.State out = step(null, at(500, 20, T0, 80)).state;
        AlertRules.Result r = step(out, at(30, 20, T0, 80));
        assertEquals("[]", told(r));
        assertFalse(r.state.in.get("p1"));
        assertEquals("[]", told(step(r.state, at(30, 20, T0 - 600, 80))));
        assertEquals("[아빠: 집에 도착했어요]", told(step(r.state, at(30, 20, T0 + 1, 80))));
    }

    @Test public void onlyAlertsThatAreTurnedOn_butStateIsStillTracked() {
        AlertRules.Person leaveOnly = dad(false, true, false, false);
        AlertRules.Result r = AlertRules.step(step(null, at(500, 20, T0, 80)).state, at(30, 20, T0 + 60, 10), leaveOnly, PLACES, (T0 + 120) * 1000);
        assertEquals("[]", told(r));
        assertTrue(r.state.in.get("p1") && r.state.low);
        assertEquals("[아빠: 집에서 출발했어요]", told(AlertRules.step(r.state, at(500, 20, T0 + 120, 10), leaveOnly, PLACES, (T0 + 180) * 1000)));
    }

    @Test public void battery_tellsOnceBelowTwenty_andAgainOnlyAfterTwentyFive() {
        int[] batt = {19, 15, 22, 19, -1, 25, 19, 24, 100, 3};
        String[] want = {"[아빠: 배터리가 19%예요]", "[]", "[]", "[]", "[]", "[]", "[아빠: 배터리가 19%예요]", "[]", "[]", "[아빠: 배터리가 3%예요]"};
        AlertRules.Result r = step(null, at(500, 20, T0, 50));
        for (int i = 0; i < batt.length; i++) {
            r = step(r.state, at(500, 20, T0 + 60 * (i + 1), batt[i]));
            assertEquals(i + "번째 " + batt[i] + "%", want[i], told(r));
        }
    }

    @Test public void stale_tellsOnceAfterThreeHours_andAgainAfterANewLocation() {
        AlertRules.Reading old = at(500, 20, T0, 80);
        AlertRules.State s = AlertRules.step(null, old, DAD, PLACES, T0 * 1000 + 60_000).state;
        AlertRules.Result r = AlertRules.step(s, old, DAD, PLACES, T0 * 1000 + AlertRules.STALE_MS);
        assertEquals("[]", told(r));
        r = AlertRules.step(r.state, old, DAD, PLACES, T0 * 1000 + AlertRules.STALE_MS + 1000);
        assertEquals("[아빠: 3시간 넘게 위치가 오지 않아요]", told(r));
        r = AlertRules.step(r.state, old, DAD, PLACES, T0 * 1000 + 5 * 3600_000L);
        assertEquals("[]", told(r));
        r = AlertRules.step(r.state, at(500, 20, T0 + 6 * 3600, 80), DAD, PLACES, (T0 + 6 * 3600) * 1000 + 60_000);
        assertEquals("[]", told(r));
        assertFalse(r.state.stale);
        assertEquals("[아빠: 3시간 넘게 위치가 오지 않아요]", told(AlertRules.step(r.state, at(500, 20, T0 + 6 * 3600, 80), DAD, PLACES, (T0 + 10 * 3600) * 1000)));
    }

    @Test public void missingLocation_changesNothing() {
        AlertRules.Result r = AlertRules.step(null, null, DAD, PLACES, T0 * 1000);
        assertTrue(r.events.isEmpty());
        assertNull(r.state);
        AlertRules.State s = step(null, at(30, 10, T0, 10)).state;
        r = AlertRules.step(s, null, DAD, PLACES, T0 * 1000 + 9 * 3600_000L);
        assertTrue(r.events.isEmpty());
        assertSame(s, r.state);
    }

    @Test public void removedPeopleAndPlaces_areForgotten() {
        Map<String, AlertRules.State> all = new LinkedHashMap<>();
        all.put("u1", step(null, at(30, 10, T0, 80)).state);
        all.put("u2", step(null, at(500, 10, T0, 80)).state);
        assertTrue(AlertRules.prune(all, Collections.singletonList(DAD), Collections.singletonList(HOME)));
        assertEquals(Collections.singleton("u1"), all.keySet());
        assertEquals(Collections.singleton("p1"), all.get("u1").in.keySet());
        assertFalse(AlertRules.prune(all, Collections.singletonList(DAD), Collections.singletonList(HOME)));

        AlertRules.Result r = AlertRules.step(all.get("u1"), at(30, 10, T0, 80), DAD, PLACES, T0 * 1000); // 회사가 다시 생김: 같은 위치로 기준만 잡습니다
        assertEquals("[]", told(r));
        assertFalse(r.state.in.get("p2"));
        AlertRules.Reading work = new AlertRules.Reading(WORK.lat, WORK.lon, 20, T0 + 3600, 80);
        assertEquals("[아빠: 집에서 출발했어요, 아빠: 회사에 도착했어요]", told(AlertRules.step(r.state, work, DAD, PLACES, work.tst * 1000)));
    }
}
