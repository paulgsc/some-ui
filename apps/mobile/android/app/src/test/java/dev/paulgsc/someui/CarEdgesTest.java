package dev.paulgsc.someui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.junit.Test;

/** The car's Bluetooth stretches as the phone keeps them (#3907): only the chosen device's, never with none chosen, never across a missed edge. */
public class CarEdgesTest {

    private static final String RADIO = "00:11:22:33:44:55";
    private static final CarEdges.Held NONE = new CarEdges.Held(-1, "");

    @Test
    public void noneChosenStoresNothing() {
        assertFalse(CarEdges.ours(null, RADIO));
        assertFalse(CarEdges.ours("", RADIO));
    }

    @Test
    public void onlyTheChosenDevicesEdgesAreOurs() {
        assertTrue(CarEdges.ours(RADIO, RADIO));
        assertTrue(CarEdges.ours(RADIO, RADIO.toLowerCase()));
        assertFalse(CarEdges.ours(RADIO, "66:77:88:99:AA:BB"));
        assertFalse(CarEdges.ours(RADIO, null));
    }

    @Test
    public void aConnectThenItsDisconnectIsOneStretch() {
        CarEdges.Held held = CarEdges.disconnect(CarEdges.connect(NONE, 1000L), 5000L);
        assertEquals(-1L, held.open);
        List<CarEdges.Stretch> ended = CarEdges.parse(held.ended);
        assertEquals(1, ended.size());
        assertEquals(1000L, ended.get(0).from);
        assertEquals(5000L, ended.get(0).until);
    }

    @Test
    public void aMissedDisconnectEndsTheOpenStretchUnknownRatherThanBridgeTheGap() {
        CarEdges.Held held = CarEdges.connect(CarEdges.connect(NONE, 1000L), 9000L);
        assertEquals(9000L, held.open);
        held = CarEdges.disconnect(held, 9500L);
        List<CarEdges.Stretch> ended = CarEdges.parse(held.ended);
        assertEquals(2, ended.size());
        assertEquals(1000L, ended.get(0).from);
        assertTrue(ended.get(0).unknown);
        assertEquals(9000L, ended.get(1).from);
        assertEquals(9500L, ended.get(1).until);
        assertFalse(ended.get(1).unknown);
    }

    @Test
    public void aStretchThePhoneCantVouchForEndsUnknownAndIsNeverDropped() {
        CarEdges.Held held = CarEdges.unheard(CarEdges.connect(NONE, 1000L), 7000L);
        assertEquals(-1L, held.open);
        List<CarEdges.Stretch> ended = CarEdges.parse(held.ended);
        assertEquals(1, ended.size());
        assertEquals(1000L, ended.get(0).from);
        assertEquals(7000L, ended.get(0).until);
        assertTrue(ended.get(0).unknown);
        // Nothing open: nothing to end.
        assertEquals("", CarEdges.unheard(NONE, 7000L).ended);
    }

    @Test
    public void anUnknownEndSurvivesADrainOfWhatCameBefore() {
        CarEdges.Held held = CarEdges.disconnect(CarEdges.connect(NONE, 1000L), 2000L);
        held = CarEdges.unheard(CarEdges.connect(held, 3000L), 8000L);
        List<CarEdges.Stretch> left = CarEdges.parse(CarEdges.dropThrough(held.ended, 2000L));
        assertEquals(1, left.size());
        assertTrue(left.get(0).unknown);
    }

    @Test
    public void aDisconnectWithNoneOpenEndsNothing() {
        assertEquals("", CarEdges.disconnect(NONE, 5000L).ended);
    }

    @Test
    public void drainKeepsOnlyWhatEndedAfter() {
        CarEdges.Held held = CarEdges.disconnect(CarEdges.connect(NONE, 1000L), 2000L);
        held = CarEdges.disconnect(CarEdges.connect(held, 3000L), 4000L);
        List<CarEdges.Stretch> left = CarEdges.parse(CarEdges.dropThrough(held.ended, 2000L));
        assertEquals(1, left.size());
        assertEquals(3000L, left.get(0).from);
        assertEquals("", CarEdges.dropThrough(held.ended, 4000L));
    }

    @Test
    public void skipsALineThatIsNoStretch() {
        assertEquals(2, CarEdges.parse("garbage\n1 5000\n9 7\n1 x\n3 9 ?\n3 9 !").size());
        assertEquals(0, CarEdges.parse(null).size());
    }
}
