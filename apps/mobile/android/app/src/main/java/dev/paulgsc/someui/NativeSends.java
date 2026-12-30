package dev.paulgsc.someui;

import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.Function;

/**
 * When the phone's native code may send home (AD3 in some-ui's assurance
 * ledger): only with no page in front, whose own pace (www's
 * lib/home-link/pace) counts every request it sends but none of these. One at
 * a time, EVERY_MS apart, with no burst, so this and the page together never
 * send faster than home's limit refills once the page's burst is spent.
 *
 * Home saying it is busy (a 429, or its overload) ends the run, and nothing
 * native goes until that wait is over, this run's or a later one's. The page
 * and this tell each other theirs (HomeCredentialPlugin).
 *
 * Plain Java over what it is handed, so the JVM tests run it
 * (NativeSendsTest).
 */
final class NativeSends {

    /** The page's own pace after its burst (www's MS_PER_REQUEST). */
    static final long EVERY_MS = 2_000L;

    /** How long home's busy is held to, and what stands in for a wait that can't be read (www's homeBusyFor). */
    static final long BUSY_MIN_MS = 1_000L;
    static final long BUSY_MAX_MS = 600_000L;
    static final long BUSY_UNREAD_MS = 60_000L;

    /** Short texts kept across runs and processes; null where none is kept. */
    interface Memory {
        String get(String key);

        void put(String key, String value);
    }

    /** Milliseconds since the phone started, asleep too: never set by anyone. */
    interface Clock {
        long now();

        /** Which start of the phone `now` counts from. */
        long boot();

        void sleep(long ms) throws InterruptedException;
    }

    private static final String SENT_AT = "native_sent_at";
    /** Home's busy as native code heard it, and as the page told it, each with the home that said it. */
    private static final String HEARD = "native_busy_heard ";
    private static final String TOLD = "native_busy_told ";

    private final Memory memory;
    private final Clock clock;
    /** The home these sends go to. */
    private final String base;

    NativeSends(Memory memory, Clock clock, String base) {
        this.memory = memory;
        this.clock = clock;
        this.base = base;
    }

    /** A time on the clock kept under `key`, or `or` when none is, or it is from before the phone last started. */
    private long at(String key, long or) {
        String kept = memory.get(key);
        String boot = clock.boot() + " ";
        return kept == null || !kept.startsWith(boot) ? or : Long.parseLong(kept.substring(boot.length()));
    }

    private void keep(String key, long at) {
        memory.put(key, clock.boot() + " " + at);
    }

    private long left(String key) {
        return Math.max(0L, at(key + base, 0L) - clock.now());
    }

    /** Holds under `key` for `forMs` from now; never shortens a longer wait. One at a time, whichever thread. */
    private void hold(String key, long forMs) {
        synchronized (NativeSends.class) {
            long held = Math.min(BUSY_MAX_MS, Math.max(BUSY_MIN_MS, forMs));
            if (held > left(key)) keep(key + base, clock.now() + held);
        }
    }

    /** The page heard this home ask to be left alone for `forMs`. */
    void told(long forMs) {
        hold(TOLD, forMs);
    }

    /** How long this home still asked native code to leave it alone; never the page's own wait back to it. */
    long heardLeft() {
        return left(HEARD);
    }

    /** How long this home is still to be left alone, whoever heard it; 0 when it isn't. */
    long busyLeft() {
        return Math.max(left(HEARD), left(TOLD));
    }

    /** How long until the next send may go. */
    private long turnIn() {
        return Math.max(at(SENT_AT, -EVERY_MS) + EVERY_MS - clock.now(), busyLeft());
    }

    /**
     * Sends each of `owed`, in order, at its turn, while no page is in front
     * and before `endsAt` on the clock; tells `taken` each one home took, and
     * `refused` each it answered it never will as it is, which the run goes on
     * past. Any other end is home's or the phone's, not that record's, and
     * ends the run: `send` answers null for no answer. Whether it went
     * through them all.
     */
    <T> boolean run(
        List<T> owed,
        BooleanSupplier pageInFront,
        long endsAt,
        Function<T, HomeRoutes.Answer> send,
        Consumer<T> taken,
        Consumer<T> refused
    ) {
        for (T each : owed) {
            for (long wait = turnIn(); wait > 0; wait = turnIn()) {
                if (pageInFront.getAsBoolean() || clock.now() + wait >= endsAt) return false;
                try {
                    clock.sleep(wait);
                } catch (InterruptedException stopped) {
                    Thread.currentThread().interrupt();
                    return false;
                }
            }
            if (pageInFront.getAsBoolean() || clock.now() >= endsAt) return false;
            keep(SENT_AT, clock.now());
            HomeRoutes.Answer answer = send.apply(each);
            if (answer == null) return false;
            long busyFor = busyFor(answer);
            if (busyFor > 0) hold(HEARD, busyFor);
            if (answer.status == 200) taken.accept(each);
            else if (isOfTheRecord(answer.status)) refused.accept(each);
            else return false;
        }
        return true;
    }

    /** Whether `status` says home won't take this record as it is: malformed, another under its id, or too large. */
    private static boolean isOfTheRecord(int status) {
        return status == 400 || status == 409 || status == 413 || status == 422;
    }

    /** How long `answer` asks home to be left alone (www's `overloaded` and `homeBusyFor`), or 0. */
    static long busyFor(HomeRoutes.Answer answer) {
        long asked = retryAfterMs(answer);
        if (answer.status == 429) return asked < 0 ? BUSY_UNREAD_MS : Math.max(BUSY_MIN_MS, asked);
        boolean overloaded = answer.status == 503 && answer.data != null && answer.data.contains("\"service_overloaded\"");
        return overloaded && asked >= 0 ? Math.max(BUSY_MIN_MS, asked) : 0L;
    }

    /** Its Retry-After in whole seconds, as ms; -1 when it has none that reads so. */
    private static long retryAfterMs(HomeRoutes.Answer answer) {
        for (Map.Entry<String, String> header : answer.headers.entrySet()) {
            if (!"retry-after".equalsIgnoreCase(header.getKey())) continue;
            try {
                long seconds = Long.parseLong(header.getValue().trim());
                return seconds < 0 ? -1L : Math.min(seconds, BUSY_MAX_MS) * 1_000L;
            } catch (NumberFormatException unread) {
                return -1L;
            }
        }
        return -1L;
    }
}
