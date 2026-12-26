package io.github.koredin417.whereuat;

import java.util.Calendar;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 하루 중 시간대 "HH:MM-HH:MM". 끝이 시작보다 이르면 자정을 넘깁니다. 휴대폰의 시간대로 봅니다. */
final class Hours {
    private static final Pattern FORM = Pattern.compile("([01]\\d|2[0-3]):([0-5]\\d)-([01]\\d|2[0-3]):([0-5]\\d)");
    private final String text;
    private final int from, to; // 자정부터 센 분

    private Hours(String text, int from, int to) { this.text = text; this.from = from; this.to = to; }

    /** 모양이 다르거나 시작과 끝이 같으면 null. */
    static Hours parse(String s) {
        Matcher m = FORM.matcher(s == null ? "" : s);
        if (!m.matches()) return null;
        int a = at(m, 1), b = at(m, 3);
        return a == b ? null : new Hours(s, a, b);
    }

    private static int at(Matcher m, int i) { return Integer.parseInt(m.group(i)) * 60 + Integer.parseInt(m.group(i + 1)); }

    private static Calendar cal(long ms) { Calendar c = Calendar.getInstance(); c.setTimeInMillis(ms); return c; }
    private static int minute(Calendar c) { return c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE); }

    boolean in(long ms) { int m = minute(cal(ms)); return from < to ? m >= from && m < to : m >= from || m < to; }

    /** 시간대가 시작한 날의 0시 무렵. 자정을 넘긴 새벽은 전날 밤으로 칩니다. 시간대 밖이면 null. */
    Calendar start(long ms) {
        if (!in(ms)) return null;
        Calendar c = cal(ms);
        if (from > to && minute(c) < to) c.add(Calendar.DATE, -1);
        return c;
    }

    /** 시간대 안에서, 끝날 때까지 남은 시간(밀리초). */
    long left(long ms) { return ((to - minute(cal(ms)) + 1440) % 1440) * 60_000L - Math.floorMod(ms, 60_000L); }

    @Override public String toString() { return text; }
}
