package dev.paulgsc.someui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayDeque;
import java.util.Deque;
import org.junit.Test;

/**
 * CBT1 (#3959) on the phone: a permission ask settles exactly once, and
 * keeps waiting only while something covers the app (Android's question,
 * which a person may leave up). Every order of up to six events is tried.
 */
public class AskWatchTest {

    private static final String ASK = "ask";
    /** Pause, Resume, Answer, the Question timer, the Timer due after a resume. */
    private static final char[] EVENTS = { 'P', 'R', 'A', 'Q', 'T' };

    /** Runs `events` after an ask begins, then every timer still due: how many times it settled, and whether the app ends covered. */
    private static int[] run(String events) {
        AskWatch<String> watch = new AskWatch<>();
        watch.begin(ASK);
        int settled = 0;
        boolean covered = false;
        boolean questionDue = true;
        Deque<Integer> answersDue = new ArrayDeque<>();
        for (char event : events.toCharArray()) {
            switch (event) {
                case 'P':
                    covered = true;
                    watch.paused();
                    break;
                case 'R': {
                    covered = false;
                    String waiting = watch.waiting();
                    int mark = watch.resumed();
                    if (waiting != null && mark >= 0) answersDue.add(mark);
                    break;
                }
                case 'A':
                    if (watch.heard() != null) settled++;
                    break;
                case 'Q':
                    if (questionDue && watch.unshown(ASK)) {
                        assertFalse(events + " gave up under the question", covered);
                        settled++;
                    }
                    questionDue = false;
                    break;
                case 'T':
                    if (!answersDue.isEmpty() && watch.unanswered(ASK, answersDue.poll())) {
                        assertFalse(events + " gave up under the question", covered);
                        settled++;
                    }
                    break;
                default:
                    throw new IllegalArgumentException(events);
            }
        }
        if (questionDue && watch.unshown(ASK)) settled++;
        while (!answersDue.isEmpty()) {
            if (watch.unanswered(ASK, answersDue.poll())) settled++;
        }
        return new int[] { settled, covered ? 1 : 0 };
    }

    private static void every(String prefix, int left) {
        int[] outcome = run(prefix);
        assertTrue(prefix + " settled twice", outcome[0] <= 1);
        if (outcome[1] == 0) assertEquals(prefix + " left waiting in front", 1, outcome[0]);
        if (left == 0) return;
        for (char event : EVENTS) every(prefix + event, left - 1);
    }

    @Test
    public void everyOrderSettlesOnceUnlessCovered() {
        every("", 6);
    }

    /** An answer inside the launch, on the launching thread, is a refusal (C2402); one from any other thread, or after the launch, is not. */
    @Test
    public void onlyAnAnswerInsideTheLaunchIsARefusal() throws InterruptedException {
        AskWatch<String> watch = new AskWatch<>();
        watch.begin(ASK);
        assertFalse(watch.isRefusal());
        watch.launching();
        assertTrue(watch.isRefusal());
        boolean[] elsewhere = new boolean[1];
        Thread main = new Thread(() -> elsewhere[0] = watch.isRefusal());
        main.start();
        main.join();
        assertFalse("an answer on another thread is the person's", elsewhere[0]);
        watch.launched();
        assertFalse(watch.isRefusal());
        assertEquals(ASK, watch.answered());
    }

    /** An ask given up on leaves its question out: nothing new launches until its answer arrives, which then settles nothing. */
    @Test
    public void aLateAnswerNeverReachesANewerAsk() {
        AskWatch<String> watch = new AskWatch<>();
        assertTrue(watch.mayLaunch());
        watch.begin("first");
        watch.launching();
        watch.launched();
        assertTrue(watch.unshown("first"));
        assertFalse("the first's answer is still due", watch.mayLaunch());
        assertNull(watch.heard());
        assertTrue(watch.mayLaunch());
        watch.begin(ASK);
        watch.launching();
        watch.launched();
        assertEquals(ASK, watch.heard());
    }

    /** A refusal inside the launch releases its own count and settles the ask it refused; a launch that threw releases its count too. */
    @Test
    public void aRefusalOrAThrowReleasesItsCount() {
        AskWatch<String> watch = new AskWatch<>();
        watch.begin(ASK);
        watch.launching();
        assertTrue(watch.isRefusal());
        assertEquals(ASK, watch.heard());
        watch.launched();
        assertTrue(watch.mayLaunch());
        watch.begin("thrown");
        watch.launching();
        watch.unlaunched();
        assertEquals("a throw leaves the ask for the plugin to settle", "thrown", watch.waiting());
        watch.launched();
        assertTrue(watch.mayLaunch());
    }

    @Test
    public void noQuestionIsGivenUpOn() {
        AskWatch<String> watch = new AskWatch<>();
        watch.begin(ASK);
        assertTrue(watch.unshown(ASK));
        assertNull(watch.answered());
    }

    @Test
    public void aQuestionUpIsWaitedOn() {
        AskWatch<String> watch = new AskWatch<>();
        watch.begin(ASK);
        watch.paused();
        assertFalse(watch.unshown(ASK));
        assertEquals(ASK, watch.answered());
    }

    /** The activity closing ends what was out and hands back the ask that waited, once. */
    @Test
    public void closingGivesUpTheWaitingAsk() {
        AskWatch<String> watch = new AskWatch<>();
        watch.begin(ASK);
        watch.launching();
        watch.launched();
        assertFalse(watch.mayLaunch());
        assertEquals(ASK, watch.closed());
        assertTrue(watch.mayLaunch());
        assertFalse(watch.isRefusal());
        assertNull(watch.heard());
        assertNull(watch.closed());
    }

    @Test
    public void anAnswerAfterTheQuestionClosedIsKept() {
        AskWatch<String> watch = new AskWatch<>();
        watch.begin(ASK);
        watch.paused();
        int mark = watch.resumed();
        assertEquals(ASK, watch.answered());
        assertFalse(watch.unanswered(ASK, mark));
    }
}
