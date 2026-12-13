package dev.paulgsc.someui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.junit.Test;

/** What a read makes of the audio profiles' answer (#3907): open, end unheard, stay, and when to look again. */
public class CarLookTest {

    private static final CarEdges.Held NONE = new CarEdges.Held(-1, "");
    private static final long T = 1_000_000L;

    @Test
    public void connectedWithNoneOpenOpensNow() {
        CarLook.Looked looked = CarLook.look(CarLook.Said.CONNECTED, NONE, T, T - 5 * 60_000);
        assertEquals(T, looked.held.open);
        assertEquals(-1L, looked.againMs);
    }

    @Test
    public void connectedJustAfterADisconnectOpensNothingAndLooksAgainOnceTheMinuteHasPassed() {
        CarLook.Looked looked = CarLook.look(CarLook.Said.CONNECTED, NONE, T, T - 20_000);
        assertSame(NONE, looked.held);
        // 40 s left of the minute, and a second past it.
        assertEquals(41_000L, looked.againMs);
        // Looked at again then, it opens.
        CarLook.Looked again = CarLook.look(CarLook.Said.CONNECTED, NONE, T + looked.againMs, T - 20_000);
        assertEquals(T + looked.againMs, again.held.open);
    }

    @Test
    public void notConnectedWithinTheGraceStaysAndLooksAgainOnceItHasPassed() {
        CarEdges.Held open = CarEdges.connect(NONE, T);
        CarLook.Looked looked = CarLook.look(CarLook.Said.NOT_CONNECTED, open, T + 30_000, 0);
        assertSame(open, looked.held);
        assertEquals(CarLook.GRACE_MS - 30_000 + 1_000, looked.againMs);
    }

    @Test
    public void notConnectedPastTheGraceEndsTheStretchUnheardNeverDropsIt() {
        CarEdges.Held open = CarEdges.connect(NONE, T);
        CarLook.Looked looked = CarLook.look(CarLook.Said.NOT_CONNECTED, open, T + CarLook.GRACE_MS + 1, 0);
        assertEquals(-1L, looked.held.open);
        List<CarEdges.Stretch> ended = CarEdges.parse(looked.held.ended);
        assertEquals(1, ended.size());
        assertEquals(T, ended.get(0).from);
        assertTrue(ended.get(0).unknown);
        assertEquals(-1L, looked.againMs);
    }

    @Test
    public void noAnswerInTimeChangesNothing() {
        CarEdges.Held open = CarEdges.connect(NONE, T);
        assertUnchanged(open, CarLook.look(CarLook.Said.UNKNOWN, open, T + CarLook.GRACE_MS + 1, 0));
        assertUnchanged(NONE, CarLook.look(CarLook.Said.UNKNOWN, NONE, T, 0));
    }

    @Test
    public void anAnswerThatAgreesWithWhatIsHeldChangesNothing() {
        CarEdges.Held open = CarEdges.connect(NONE, T);
        assertUnchanged(open, CarLook.look(CarLook.Said.CONNECTED, open, T + 5, 0));
        assertUnchanged(NONE, CarLook.look(CarLook.Said.NOT_CONNECTED, NONE, T, 0));
    }

    @Test
    public void theBoundariesFallWhereTheyShould() {
        // A disconnect exactly a minute ago no longer holds a connect back.
        assertEquals(T, CarLook.look(CarLook.Said.CONNECTED, NONE, T, T - CarLook.AFTER_OFF_MS).held.open);
        // No disconnect ever heard: it opens at once.
        assertEquals(T, CarLook.look(CarLook.Said.CONNECTED, NONE, T, 0).held.open);
        // Exactly at the grace's end the stretch still stays.
        CarEdges.Held open = CarEdges.connect(NONE, T);
        assertSame(open, CarLook.look(CarLook.Said.NOT_CONNECTED, open, T + CarLook.GRACE_MS, 0).held);
    }

    @Test
    public void aClockSetBackNeverAsksForALongerWaitThanTheRuleItself() {
        long future = T + 40L * 24 * 60 * 60_000;
        CarLook.Looked afterOff = CarLook.look(CarLook.Said.CONNECTED, NONE, T, future);
        assertEquals(CarLook.AFTER_OFF_MS + 1_000, afterOff.againMs);
        CarLook.Looked grace = CarLook.look(CarLook.Said.NOT_CONNECTED, CarEdges.connect(NONE, future), T, 0);
        assertEquals(CarLook.GRACE_MS + 1_000, grace.againMs);
    }

    private static void assertUnchanged(CarEdges.Held held, CarLook.Looked looked) {
        assertSame(held, looked.held);
        assertEquals(-1L, looked.againMs);
    }
}
