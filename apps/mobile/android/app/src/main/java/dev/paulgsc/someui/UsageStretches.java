package dev.paulgsc.someui;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Stretches of phone use from Android's usage events (C2256, UsageSignal):
 * which app was in front, from when to when, merged across gaps no longer
 * than `gapMs` and split at each local midnight, so a stretch is one day's.
 * Pure Java over plain values, so the JVM tests run it (UsageStretchesTest).
 *
 * A read starts at its `cursor` with the app the read before found in front
 * there (`front`), and makes the stretches from it on: each closed one (its
 * end `gapMs` or more ago, nothing of it still in front) once. The next
 * cursor is where the first stretch not yet closed starts, or now when
 * there is none, and the next `front` the app in front at that instant, so
 * a stretch is never made twice nor missed, however long an app stays in
 * front. An app is in front by package: two activities of one app resumed
 * at once (split screen) count as the app's until either leaves.
 */
final class UsageStretches {

    private UsageStretches() {}

    /** An app came to the front. */
    static final int FRONT = 1;
    /** An app left the front. */
    static final int BACK = 2;
    /** The screen went off: nothing is in front. */
    static final int SCREEN_OFF = 3;

    /** One usage event, in epoch ms. */
    static final class Event {
        final long at;
        final int kind;
        final String app;

        Event(long at, int kind, String app) {
            this.at = at;
            this.kind = kind;
            this.app = app;
        }
    }

    /** Where the local day that holds `ms` began, epoch ms. */
    interface Days {
        long startOf(long ms);
    }

    /** A closed stretch: from and until, epoch ms, and each app's ms in front, in order of first use. */
    static final class Stretch {
        final long from;
        final long until;
        final Map<String, Long> ms;

        Stretch(long from, long until, Map<String, Long> ms) {
            this.from = from;
            this.until = until;
            this.ms = ms;
        }
    }

    static final class Read {
        final List<Stretch> closed;
        final long cursor;
        /** The app in front at `cursor`, or null. */
        final String front;

        Read(List<Stretch> closed, long cursor, String front) {
            this.closed = closed;
            this.cursor = cursor;
            this.front = front;
        }
    }

    /** One app in front, from and until. `open`: still in front now. */
    private static final class Span {
        final String app;
        final long from;
        final long until;
        final boolean open;

        Span(String app, long from, long until, boolean open) {
            this.app = app;
            this.from = from;
            this.until = until;
            this.open = open;
        }
    }

    /**
     * The stretches closed by `now` from `cursor` on, with `front` in front
     * there, of `events` (in any order; any before the cursor are passed
     * over), leaving out the apps in `ignored`.
     */
    static Read read(List<Event> events, long cursor, String front, long now, long gapMs, Days days, java.util.Set<String> ignored) {
        List<Event> sorted = new ArrayList<>(events);
        Collections.sort(sorted, (a, b) -> Long.compare(a.at, b.at));
        List<Span> spans = new ArrayList<>();
        long since = cursor;
        for (Event e : sorted) {
            if (e.at < cursor) continue;
            if (e.at > now) break;
            if (e.kind == FRONT) {
                if (front != null && !front.equals(e.app)) spans.add(new Span(front, since, e.at, false));
                if (front == null || !front.equals(e.app)) {
                    front = e.app;
                    since = e.at;
                }
            } else if ((e.kind == BACK && e.app.equals(front)) || e.kind == SCREEN_OFF) {
                if (front != null) spans.add(new Span(front, since, e.at, false));
                front = null;
            }
        }
        if (front != null) spans.add(new Span(front, since, now, true));

        // From the cursor on, split at each midnight, the ignored left out.
        List<Span> pieces = new ArrayList<>();
        for (Span s : spans) {
            if (ignored.contains(s.app)) continue;
            long from = Math.max(s.from, cursor);
            if (s.until <= from) continue;
            while (true) {
                long midnight = days.startOf(from) + dayMs(days, from);
                if (s.until <= midnight) {
                    pieces.add(new Span(s.app, from, s.until, s.open));
                    break;
                }
                pieces.add(new Span(s.app, from, midnight, false));
                from = midnight;
            }
        }

        // Merged across short gaps, never across a midnight.
        List<Stretch> closed = new ArrayList<>();
        long next = now;
        int i = 0;
        while (i < pieces.size()) {
            Span first = pieces.get(i);
            long from = first.from;
            long until = first.until;
            boolean open = first.open;
            long day = days.startOf(from);
            Map<String, Long> ms = new LinkedHashMap<>();
            add(ms, first);
            int j = i + 1;
            while (j < pieces.size()) {
                Span p = pieces.get(j);
                if (p.from - until > gapMs || days.startOf(p.from) != day) break;
                until = Math.max(until, p.until);
                open = open || p.open;
                add(ms, p);
                j++;
            }
            boolean ended = !open && now - until >= gapMs;
            // A stretch the next day starts can't grow past its midnight.
            boolean dayOver = !open && j < pieces.size();
            if (ended || dayOver) {
                closed.add(new Stretch(from, until, ms));
            } else {
                next = from;
                break;
            }
            i = j;
        }
        return new Read(closed, next, frontAt(spans, next));
    }

    /** The app in front at `at` by `spans`, ignored ones too, or null. */
    private static String frontAt(List<Span> spans, long at) {
        for (Span s : spans) {
            if (s.from <= at && (at < s.until || s.open)) return s.app;
        }
        return null;
    }

    private static void add(Map<String, Long> ms, Span s) {
        ms.merge(s.app, s.until - s.from, Long::sum);
    }

    /** The length of the local day that holds `ms` (23 or 25 hours when the clocks change). */
    private static long dayMs(Days days, long ms) {
        long start = days.startOf(ms);
        // A day is never shorter than 22 hours nor longer than 26.
        return days.startOf(start + 26L * 3_600_000L) - start;
    }
}
