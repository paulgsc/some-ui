package dev.paulgsc.someui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import org.junit.Test;

/**
 * HERD7 (#4574): the phone's native sends keep AD3's promise as the page's do.
 *
 * - Claim: with a page in front nothing native is sent; with none, one record
 *   goes at a time, EVERY_MS apart across runs and processes, none while home
 *   asked to be left alone, whichever of the page and native code heard it,
 *   none past the run's time, and none held back by one home refuses. So with the page's own pace, home's bucket
 *   of 60 never goes below 11.
 * - Family: how many are owed; a run after another, in this process or a new
 *   one; the phone restarted between them; the page in front, or coming to
 *   the front part way; when in a native run the page opens and spends its
 *   burst; home's answer (taken, the record refused, 429 or overload with a
 *   wait it can or can't read, another status, none); a busy the page heard, of this home or another; the run's time.
 * - Proof: here; `home-link/__tests__/busy-elsewhere.test.ts` for the page
 *   keeping what native code heard, and telling what it heard.
 * - Tolerance: one request already out as the page comes to the front, whose
 *   wait, should home ask for one, the page learns at its next run. A Sync
 *   goes, whatever native code heard, when the pairing can't be read. A phone
 *   restarted within home's wait starts afresh.
 */
public class NativeSendsTest {

    private static final class Phone implements NativeSends.Memory, NativeSends.Clock {
        final Map<String, String> kept = new HashMap<>();
        long now = 1_000_000L;
        long boot = 1L;

        @Override
        public String get(String key) {
            return kept.get(key);
        }

        @Override
        public void put(String key, String value) {
            kept.put(key, value);
        }

        @Override
        public long now() {
            return now;
        }

        @Override
        public long boot() {
            return boot;
        }

        /** Started again, `now` ms ago. */
        void restart(long now) {
            boot += 1;
            this.now = now;
        }

        @Override
        public void sleep(long ms) {
            now += ms;
        }
    }

    private static final String HOME = "https://home.example/api/v1";

    private static HomeRoutes.Answer answer(int status, String retryAfter, String data) {
        HomeRoutes.Answer answer = new HomeRoutes.Answer();
        answer.status = status;
        answer.data = data;
        if (retryAfter != null) answer.headers.put("Retry-After", retryAfter);
        return answer;
    }

    private static final BooleanSupplier CLOSED = () -> false;

    /** One run, as a fresh process makes it, of `count` records home answers `reply`: when each went. */
    private static List<Long> run(Phone phone, int count, BooleanSupplier inFront, long budgetMs, HomeRoutes.Answer reply) {
        List<Long> sent = new ArrayList<>();
        List<Integer> taken = new ArrayList<>();
        new NativeSends(phone, phone, HOME).run(Collections.nCopies(count, 0), inFront, phone.now + budgetMs, (each) -> {
            sent.add(phone.now);
            return reply;
        }, taken::add, taken::add);
        boolean settles = reply != null && (reply.status == 200 || reply.status == 422);
        assertEquals(settles ? sent.size() : 0, taken.size());
        return sent;
    }

    private static final HomeRoutes.Answer OK = answer(200, null, "{}");

    @Test
    public void sendsOneEachTwoSecondsWithNoBurstAcrossRunsAndStopsAtItsTime() {
        Phone phone = new Phone();
        List<Long> sent = run(phone, 100, CLOSED, 60_000L, OK);
        assertEquals(30, sent.size());
        sent.addAll(run(phone, 3, CLOSED, 60_000L, OK));
        for (int i = 1; i < sent.size(); i++) {
            assertTrue(sent.get(i) - sent.get(i - 1) >= NativeSends.EVERY_MS);
        }
        phone.restart(10L);
        assertEquals(1, run(phone, 1, CLOSED, 60_000L, OK).size());
    }

    @Test
    public void sendsNothingWithThePageInFrontAndNothingMoreOnceItComes() {
        Phone phone = new Phone();
        assertEquals(0, run(phone, 5, () -> true, 60_000L, OK).size());
        long opens = phone.now + 5_000L;
        assertEquals(3, run(phone, 50, () -> phone.now >= opens, 60_000L, OK).size());
    }

    @Test
    public void endsAtAnAnswerThatIsNotOfTheRecordAndKeepsHomesWaitAcrossRuns() {
        String overload = "{\"error\":{\"code\":\"service_overloaded\"}}";
        Object[][] cases = {
            { answer(429, "7", ""), 7_000L },
            { answer(429, "0", ""), 1_000L },
            { answer(429, "soon", ""), 60_000L },
            { answer(429, null, ""), 60_000L },
            { answer(429, "99999999999", ""), 600_000L },
            { answer(503, "9", overload), 9_000L },
            { answer(503, null, overload), 0L },
            { answer(503, "9", "{}"), 0L },
            { answer(500, "9", ""), 0L },
            { answer(401, null, ""), 0L },
            { answer(404, null, ""), 0L },
            { null, 0L },
        };
        for (Object[] each : cases) {
            Phone phone = new Phone();
            long held = (Long) each[1];
            assertEquals(1, run(phone, 5, CLOSED, 60_000L, (HomeRoutes.Answer) each[0]).size());
            long at = phone.now;
            assertEquals(held, new NativeSends(phone, phone, HOME).busyLeft());
            List<Long> next = run(phone, 1, CLOSED, 700_000L, OK);
            assertEquals(at + Math.max(held, NativeSends.EVERY_MS), (long) next.get(0));
        }
    }

    /** One home refuses for good is set aside, still at its turn, so those behind it go. */
    @Test
    public void goesOnPastARecordHomeRefuses() {
        for (int status : new int[] { 400, 409, 413, 422 }) {
            Phone phone = new Phone();
            List<String> taken = new ArrayList<>();
            List<String> refused = new ArrayList<>();
            List<Long> sent = new ArrayList<>();
            new NativeSends(phone, phone, HOME).run(Arrays.asList("bad", "a", "b"), CLOSED, phone.now + 60_000L, (each) -> {
                sent.add(phone.now);
                return "bad".equals(each) ? answer(status, null, "") : OK;
            }, taken::add, refused::add);
            assertEquals(Arrays.asList("a", "b"), taken);
            assertEquals(Collections.singletonList("bad"), refused);
            assertEquals(2 * NativeSends.EVERY_MS, sent.get(2) - sent.get(0));
        }
    }

    @Test
    public void waitsOutABusyThePageHeardAndNeverShortensOneNorTellsItBack() {
        Phone phone = new Phone();
        NativeSends sends = new NativeSends(phone, phone, HOME);
        sends.told(30_000L);
        sends.told(2_000L);
        assertEquals(30_000L, sends.busyLeft());
        assertEquals(0L, sends.heardLeft());
        assertEquals(0, run(phone, 5, CLOSED, 8_000L, OK).size());
        phone.now += 30_000L;
        assertEquals(1, run(phone, 1, CLOSED, 8_000L, OK).size());
        phone.now += 10_000L;
        run(phone, 1, CLOSED, 8_000L, answer(429, "9", ""));
        assertEquals(9_000L, sends.heardLeft());
    }

    /** A wait is of the home that asked for it, and of this start of the phone, however long it has been on. */
    @Test
    public void holdsNoOtherHomeAndNothingAfterARestart() {
        Phone phone = new Phone();
        new NativeSends(phone, phone, "https://other.example/api/v1").told(600_000L);
        assertEquals(1, run(phone, 1, CLOSED, 8_000L, OK).size());
        NativeSends sends = new NativeSends(phone, phone, HOME);
        long at = phone.now;
        sends.told(600_000L);
        for (long now : new long[] { 10L, at, at + 1_000L }) {
            phone.restart(now);
            assertEquals(0L, sends.busyLeft());
        }
    }

    /**
     * Home's bucket of 60, refilled one a second, with the page opened at any
     * second of a native run, spending its burst of 20 and then sending one
     * each 2 s, even were the native run to go on beside it.
     */
    @Test
    public void neverTakesHomesBucketBelow11WheneverThePageOpens() {
        for (int opens = 0; opens <= 60; opens++) {
            Phone phone = new Phone();
            long start = phone.now;
            List<Long> sent = run(phone, 100, CLOSED, 600_000L, OK);
            for (int i = 0; i < 20; i++) sent.add(start + opens * 1_000L);
            for (int i = 1; i <= 300; i++) sent.add(start + opens * 1_000L + i * 2_000L);
            Collections.sort(sent);
            double tokens = 60;
            long at = start;
            for (long each : sent) {
                tokens = Math.min(60, tokens + (each - at) / 1_000.0) - 1;
                at = each;
                assertTrue("at " + (each - start) + " ms, the page opened at " + opens + " s: " + tokens, tokens >= 11);
            }
        }
    }
}
