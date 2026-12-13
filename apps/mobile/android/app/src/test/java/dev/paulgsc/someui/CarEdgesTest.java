package dev.paulgsc.someui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.junit.Test;

/** The car's Bluetooth edges as the phone keeps them (#3907): only the chosen device's, and never with none chosen. */
public class CarEdgesTest {

    private static final String RADIO = "00:11:22:33:44:55";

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
    public void queuesInOrderAndReadsBack() {
        String q = CarEdges.append(CarEdges.append("", true, 1000L), false, 2000L);
        List<CarEdges.Edge> edges = CarEdges.parse(q);
        assertEquals(2, edges.size());
        assertTrue(edges.get(0).on);
        assertEquals(1000L, edges.get(0).at);
        assertFalse(edges.get(1).on);
        assertEquals(2000L, edges.get(1).at);
    }

    @Test
    public void drainKeepsOnlyWhatCameAfter() {
        String q = CarEdges.append(CarEdges.append(CarEdges.append("", true, 1000L), false, 2000L), true, 3000L);
        List<CarEdges.Edge> left = CarEdges.parse(CarEdges.dropThrough(q, 2000L));
        assertEquals(1, left.size());
        assertEquals(3000L, left.get(0).at);
        assertEquals("", CarEdges.dropThrough(q, 3000L));
    }

    @Test
    public void skipsALineThatIsNoEdge() {
        assertEquals(1, CarEdges.parse("garbage\n1 5000\n2 7\n1 x").size());
        assertEquals(0, CarEdges.parse(null).size());
    }
}
