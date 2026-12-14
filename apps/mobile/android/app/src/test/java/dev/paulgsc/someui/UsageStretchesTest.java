package dev.paulgsc.someui;

import static org.junit.Assert.assertEquals;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.Test;

/** Stretches of phone use from usage events (C2256): merged, split, closed once. */
public class UsageStretchesTest {

    private static final long MIN = 60_000L;
    private static final long DAY = 1440L * MIN;
    private static final long GAP = 15L * MIN;
    /** Days start at whole multiples of DAY: one fixed zone with no clock changes. */
    private static final UsageStretches.Days DAYS = ms -> Math.floorDiv(ms, DAY) * DAY;
    private static final Set<String> NONE = Collections.emptySet();

    /** Day 10 at hh:mm. */
    private static long at(int hh, int mm) {
        return 10 * DAY + hh * 60L * MIN + mm * MIN;
    }

    private static UsageStretches.Event front(long at, String app) {
        return new UsageStretches.Event(at, UsageStretches.FRONT, app);
    }

    private static UsageStretches.Event back(long at, String app) {
        return new UsageStretches.Event(at, UsageStretches.BACK, app);
    }

    private static UsageStretches.Event off(long at) {
        return new UsageStretches.Event(at, UsageStretches.SCREEN_OFF, "");
    }

    private static UsageStretches.Read read(List<UsageStretches.Event> events, long cursor, long now) {
        return UsageStretches.read(events, cursor, now, GAP, DAYS, NONE);
    }

    @Test
    public void appsUsedCloseTogetherAreOneStretchWithEachAppsTime() {
        List<UsageStretches.Event> events = Arrays.asList(
            front(at(8, 0), "yt"), back(at(8, 30), "yt"),
            front(at(8, 40), "x"), off(at(8, 50))
        );
        UsageStretches.Read r = read(events, at(7, 0), at(10, 0));
        assertEquals(1, r.closed.size());
        UsageStretches.Stretch s = r.closed.get(0);
        assertEquals(at(8, 0), s.from);
        assertEquals(at(8, 50), s.until);
        assertEquals(30 * MIN, (long) s.ms.get("yt"));
        assertEquals(10 * MIN, (long) s.ms.get("x"));
        assertEquals(at(10, 0), r.cursor);
    }

    @Test
    public void aGapLongerThanThePolicyStartsAnotherStretch() {
        List<UsageStretches.Event> events = Arrays.asList(
            front(at(8, 0), "yt"), off(at(8, 10)),
            front(at(8, 30), "x"), off(at(8, 40))
        );
        assertEquals(2, read(events, at(7, 0), at(10, 0)).closed.size());
    }

    @Test
    public void aStretchStillInFrontOrWithinTheGapIsLeftForTheNextReadFromItsStart() {
        List<UsageStretches.Event> open = Collections.singletonList(front(at(9, 0), "yt"));
        UsageStretches.Read r = read(open, at(7, 0), at(9, 30));
        assertEquals(0, r.closed.size());
        assertEquals(at(9, 0), r.cursor);

        List<UsageStretches.Event> recent = Arrays.asList(front(at(9, 0), "yt"), off(at(9, 20)));
        UsageStretches.Read r2 = read(recent, at(7, 0), at(9, 30));
        assertEquals(0, r2.closed.size());
        assertEquals(at(9, 0), r2.cursor);
    }

    @Test
    public void eachStretchIsMadeOnceAcrossReads() {
        List<UsageStretches.Event> events = new ArrayList<>(Arrays.asList(
            front(at(8, 0), "yt"), off(at(8, 20))
        ));
        UsageStretches.Read first = read(events, at(7, 0), at(8, 25));
        assertEquals(0, first.closed.size());
        events.add(front(at(9, 0), "x"));
        events.add(off(at(9, 5)));
        UsageStretches.Read second = read(events, first.cursor, at(10, 0));
        assertEquals(2, second.closed.size());
        UsageStretches.Read third = read(events, second.cursor, at(11, 0));
        assertEquals(0, third.closed.size());
    }

    @Test
    public void anAppInFrontBeforeTheCursorCountsOnlyFromIt() {
        List<UsageStretches.Event> events = Arrays.asList(front(at(8, 0), "yt"), off(at(9, 0)));
        UsageStretches.Read r = read(events, at(8, 30), at(10, 0));
        assertEquals(30 * MIN, (long) r.closed.get(0).ms.get("yt"));
        assertEquals(at(8, 30), r.closed.get(0).from);
    }

    @Test
    public void useAcrossMidnightIsTwoStretchesOneADay() {
        List<UsageStretches.Event> events = Arrays.asList(front(at(23, 30), "yt"), off(11 * DAY + 20 * MIN));
        UsageStretches.Read r = read(events, at(22, 0), 11 * DAY + 2 * 60 * MIN);
        assertEquals(2, r.closed.size());
        assertEquals(11 * DAY, r.closed.get(0).until);
        assertEquals(30 * MIN, (long) r.closed.get(0).ms.get("yt"));
        assertEquals(11 * DAY, r.closed.get(1).from);
        assertEquals(20 * MIN, (long) r.closed.get(1).ms.get("yt"));
    }

    @Test
    public void theDayBeforeClosesAtMidnightThoughUseGoesOn() {
        List<UsageStretches.Event> events = Collections.singletonList(front(at(23, 50), "yt"));
        UsageStretches.Read r = read(events, at(22, 0), 11 * DAY + 5 * MIN);
        assertEquals(1, r.closed.size());
        assertEquals(11 * DAY, r.cursor);
    }

    @Test
    public void ignoredAppsLeaveAGapAndNoTime() {
        Set<String> launcher = new HashSet<>(Collections.singletonList("home"));
        List<UsageStretches.Event> events = Arrays.asList(
            front(at(8, 0), "home"), front(at(8, 5), "yt"), off(at(8, 15))
        );
        UsageStretches.Read r = UsageStretches.read(events, at(7, 0), at(10, 0), GAP, DAYS, launcher);
        assertEquals(1, r.closed.size());
        assertEquals(at(8, 5), r.closed.get(0).from);
        assertEquals(null, r.closed.get(0).ms.get("home"));
    }

    @Test
    public void aBackOfAnAppNotInFrontChangesNothing() {
        List<UsageStretches.Event> events = Arrays.asList(
            front(at(8, 0), "yt"), back(at(8, 5), "x"), off(at(8, 30))
        );
        assertEquals(30 * MIN, (long) read(events, at(7, 0), at(10, 0)).closed.get(0).ms.get("yt"));
    }
}
