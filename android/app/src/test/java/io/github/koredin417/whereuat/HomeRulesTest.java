package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.util.ArrayList;
import java.util.Collections;
import java.util.GregorianCalendar;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.TimeZone;

/** 귀가 알림("집에 거의 다 왔어요")을 언제 내는지와, 시간대(Hours) 계산. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class HomeRulesTest {
    private static final Set<Integer> HOL = Collections.singleton(20270301);
    private TimeZone was;
    private AlertRules.State s;
    private int told;
    private final List<String> texts = new ArrayList<>();

    @Before public void setUp() { was = TimeZone.getDefault(); TimeZone.setDefault(TimeZone.getTimeZone("Asia/Seoul")); s = null; told = 0; }
    @After public void tearDown() { TimeZone.setDefault(was); }

    /** 2027년 3월 (1일은 월요일이고 삼일절) */
    private static long at(int day, int h, int m) { return new GregorianCalendar(2027, 2, day, h, m).getTimeInMillis(); }
    private static AlertRules.Person mom(String hours, boolean weekdays, boolean noHolidays) {
        AlertRules.Person p = new AlertRules.Person("u1", "엄마", "t", new HashSet<>(), new HashSet<>(), false, false);
        p.home = true; p.zones.add(new AlertRules.Zone("z1", "집", false, 37.5, 127.0, 1000, Hours.parse(hours), weekdays, noHolidays));
        return p;
    }
    /** 구역 한가운데에서 m미터 떨어진 위치가 그때 막 왔습니다. 알린 횟수를 더합니다. */
    private void see(AlertRules.Person p, long when, double m, long lateMs) {
        AlertRules.Reading r = new AlertRules.Reading(37.5 + m / 111194.93, 127.0, 20, when / 1000, 80);
        AlertRules.Result x = AlertRules.step(s, r, p, new ArrayList<>(), when + lateMs, HOL);
        s = x.state;
        for (AlertRules.Event e : x.events) { texts.add(e.text()); told++; }
    }
    private void see(AlertRules.Person p, long when, double m) { see(p, when, m, 0); }

    @Test public void enteringTheZoneInTheWindow_tellsOnceADay() {
        AlertRules.Person p = mom("17:00-22:00", false, false);
        see(p, at(2, 18, 0), 5000); assertEquals(0, told);
        see(p, at(2, 18, 20), 700); assertEquals(1, told);
        see(p, at(2, 18, 21), 300); see(p, at(2, 19, 0), 5000); see(p, at(2, 19, 30), 300);
        assertEquals("같은 날 다시 나갔다 와도 한 번", 1, told);
        see(p, at(3, 18, 0), 5000); see(p, at(3, 18, 20), 700);
        assertEquals("다음 날은 다시", 2, told);
    }

    @Test public void leavingTheZone_tellsOnceADay_withThePlaceName() {
        AlertRules.Person p = mom("17:00-22:00", true, false); p.zones.clear();
        p.zones.add(new AlertRules.Zone("z2", "회사", true, 37.5, 127.0, 400, Hours.parse("17:00-22:00"), true, false));
        see(p, at(2, 12, 0), 50); see(p, at(2, 12, 30), 2000); see(p, at(2, 13, 0), 50); assertEquals("점심에 나간 것은 시간 밖", 0, told);
        see(p, at(2, 16, 55), 50); see(p, at(2, 18, 5), 410); assertEquals("오차 안에서는 나간 것으로 보지 않는다", 0, told);
        see(p, at(2, 18, 10), 900); see(p, at(2, 18, 40), 50); see(p, at(2, 19, 0), 900);
        assertEquals(java.util.Arrays.asList("회사에서 퇴근합니다"), texts);
    }

    @Test public void leavingBeforeTheWindow_isNotToldWhenTheWindowOpens() {
        AlertRules.Person p = mom("17:00-22:00", true, false); p.zones.clear();
        p.zones.add(new AlertRules.Zone("z2", "회사", true, 37.5, 127.0, 400, Hours.parse("17:00-22:00"), true, false));
        see(p, at(2, 14, 0), 50); see(p, at(2, 17, 30), 3000);
        assertEquals(0, told);
    }

    @Test public void severalSchedules_eachTellOnTheirOwn() {
        AlertRules.Person p = mom("17:00-22:00", false, false);
        p.zones.add(new AlertRules.Zone("z2", "회사", true, 37.6, 127.0, 400, Hours.parse("17:00-22:00"), false, false));
        double office = 0.1 * 111194.93;
        see(p, at(2, 17, 30), office); see(p, at(2, 18, 0), 6000); see(p, at(2, 18, 30), 700);
        assertEquals(java.util.Arrays.asList("회사에서 퇴근합니다", "집에 거의 다 왔어요"), texts);
    }

    @Test public void outsideTheWindow_isSilent() {
        AlertRules.Person p = mom("17:00-22:00", false, false);
        see(p, at(2, 14, 0), 5000); see(p, at(2, 14, 20), 300);
        assertEquals(0, told);
        see(p, at(2, 17, 30), 300); assertEquals("이미 집에 있던 사람", 0, told);
    }

    @Test public void yesterdaysAbsence_doesNotCountAsArrivingToday() {
        AlertRules.Person p = mom("17:00-22:00", false, false);
        see(p, at(2, 21, 0), 5000); see(p, at(3, 17, 30), 100);
        assertEquals(0, told);
    }

    @Test public void seenOutsideJustBeforeTheWindow_counts() {
        AlertRules.Person p = mom("17:00-22:00", false, false);
        see(p, at(2, 16, 55), 3000); see(p, at(2, 17, 2), 700);
        assertEquals(1, told);
    }

    @Test public void weekdaysOnly_skipsTheWeekend_andHolidaysCanBeSkipped() {
        see(mom("17:00-22:00", true, false), at(6, 18, 0), 5000); see(mom("17:00-22:00", true, false), at(6, 18, 20), 300); // 토
        see(mom("17:00-22:00", true, true), at(1, 18, 0), 5000); see(mom("17:00-22:00", true, true), at(1, 18, 20), 300);   // 삼일절
        assertEquals(0, told);
        see(mom("17:00-22:00", true, false), at(1, 18, 0), 5000); see(mom("17:00-22:00", true, false), at(1, 18, 20), 300); // 공휴일도 받기
        assertEquals(1, told);
    }

    @Test public void windowPastMidnight_isOneNight() {
        AlertRules.Person p = mom("22:00-02:00", true, false);
        see(p, at(5, 23, 0), 5000); see(p, at(6, 0, 30), 300); // 금요일 밤에서 토요일 새벽
        assertEquals(1, told);
        see(p, at(6, 1, 0), 5000); see(p, at(6, 1, 30), 300);
        assertEquals(1, told);
    }

    @Test public void anOldArrival_isNotTold() {
        AlertRules.Person p = mom("17:00-22:00", false, false);
        see(p, at(2, 18, 0), 5000); see(p, at(2, 18, 20), 300, 60 * 60_000L);
        assertEquals(0, told);
    }

    @Test public void turnedOffByTheReceiver_isSilent() {
        AlertRules.Person p = mom("17:00-22:00", false, false); p.home = false;
        see(p, at(2, 18, 0), 5000); see(p, at(2, 18, 20), 300);
        assertEquals(0, told);
    }

    @Test public void hours_parseAndEdges() {
        for (String bad : new String[]{null, "", "0-6", "24:00-06:00", "06:00-06:00", "00:60-01:00", "00:00-06:00x"}) assertNull(bad, Hours.parse(bad));
        Hours h = Hours.parse("23:30-06:00");
        assertTrue(h.in(at(2, 23, 30))); assertTrue(h.in(at(3, 5, 59)));
        assertFalse(h.in(at(3, 6, 0))); assertFalse(h.in(at(2, 23, 29)));
        assertEquals(30 * 60_000L, h.left(at(3, 5, 30)));
        assertEquals(6 * 3600_000L, h.left(at(3, 0, 0)));
        assertEquals("23:30-06:00", h.toString());
    }

    // ---------- 탑승 알림: 타는 사람의 휴대폰이 적어 둔 것을 가족의 앱이 띄웁니다
    private AlertRules.Result ride(AlertRules.Person p, long when, long at, String name, boolean sure, long eta) {
        AlertRules.Reading r = new AlertRules.Reading(37.5, 127.0, 20, when / 1000, 80);
        if (at != 0) r.ride = new AlertRules.Ride(at / 1000, name, sure, eta / 1000);
        AlertRules.Result x = AlertRules.step(s, r, p, new ArrayList<>(), when, HOL);
        s = x.state;
        return x;
    }

    @Test public void aNewRide_isToldOnce_andACorrectionReplacesIt() {
        AlertRules.Person p = mom("17:00-22:00", false, false);
        assertEquals(0, ride(p, at(2, 18, 0), at(2, 17, 0), "80번 버스", true, at(2, 18, 0)).events.size()); // 처음 본 것은 기준
        AlertRules.Result x = ride(p, at(2, 18, 5), at(2, 18, 4), "GTX-A", false, at(2, 18, 42));
        assertEquals("GTX-A 탄 것 같아요 · 18:40쯤 도착 예상", x.events.get(0).text()); assertFalse(x.events.get(0).update);
        assertEquals(0, ride(p, at(2, 18, 6), at(2, 18, 4), "GTX-A", false, at(2, 18, 42)).events.size());
        x = ride(p, at(2, 18, 30), at(2, 18, 4), "GTX-A", true, at(2, 18, 48));
        assertEquals("GTX-A 탔어요 · 18:50쯤 도착 예상", x.events.get(0).text()); assertTrue(x.events.get(0).update);
        x = ride(p, at(2, 18, 35), at(2, 18, 34), "80번 버스", true, at(2, 18, 50));
        assertEquals("80번 버스 탔어요 · 18:50쯤 도착 예상", x.events.get(0).text()); assertFalse(x.events.get(0).update);
    }

    @Test public void anOldRide_orATurnedOffReceiver_isSilent() {
        AlertRules.Person p = mom("17:00-22:00", false, false); ride(p, at(2, 17, 0), 0, null, false, 0);
        assertEquals(0, ride(p, at(2, 18, 0), at(2, 17, 20), "GTX-A", true, at(2, 18, 0)).events.size());
        p.home = false;
        assertEquals(0, ride(p, at(2, 18, 5), at(2, 18, 4), "GTX-A", true, at(2, 18, 30)).events.size());
    }
}
