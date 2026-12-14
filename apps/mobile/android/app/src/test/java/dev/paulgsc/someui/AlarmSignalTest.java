package dev.paulgsc.someui;

import static org.junit.Assert.assertEquals;

import java.util.Calendar;
import java.util.TimeZone;
import org.junit.After;
import org.junit.Test;

/** An alarm record's times as www reads them (C2254): Clock's minutes (lib/clock/time's minuteOf) and toISOString's instant. */
public class AlarmSignalTest {

    private final TimeZone before = TimeZone.getDefault();

    @After
    public void restoreZone() {
        TimeZone.setDefault(before);
    }

    /** `ms` of a local wall-clock time in the default zone. */
    private static long local(int year, int month, int day, int hour, int minute) {
        Calendar at = Calendar.getInstance();
        at.clear();
        at.set(year, month - 1, day, hour, minute);
        return at.getTimeInMillis();
    }

    @Test
    public void clockDayZeroIsMidnightOnTheFirstOfJanuary2024() {
        TimeZone.setDefault(TimeZone.getTimeZone("America/Los_Angeles"));
        assertEquals(0L, AlarmSignal.minuteOf(local(2024, 1, 1, 0, 0)));
    }

    @Test
    public void aMinuteIsTheWallClocksWhateverTheZone() {
        for (String zone : new String[] {"America/Los_Angeles", "UTC", "Asia/Seoul", "Pacific/Kiritimati"}) {
            TimeZone.setDefault(TimeZone.getTimeZone(zone));
            assertEquals(zone, 1_552_710L, AlarmSignal.minuteOf(local(2026, 12, 14, 6, 30)));
        }
    }

    @Test
    public void theMorningTheClocksGoForwardCountsFromTheWallClock() {
        TimeZone.setDefault(TimeZone.getTimeZone("America/Los_Angeles"));
        assertEquals(1_147_890L, AlarmSignal.minuteOf(local(2026, 3, 8, 3, 30)));
    }

    @Test
    public void anInstantIsWrittenAsToISOStringWritesIt() {
        assertEquals("2026-12-14T14:30:05.007Z", AlarmSignal.isoOf(1_797_258_605_007L));
    }
}
