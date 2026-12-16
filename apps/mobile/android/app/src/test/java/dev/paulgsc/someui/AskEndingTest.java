package dev.paulgsc.someui;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * CBT2 (#4014) on the phone: an ask that ends without Android's answer is
 * "granted" exactly when Android holds the permission by then, for every
 * way it can end; never a failure for a permission Android holds.
 */
public class AskEndingTest {

    @Test
    public void everyEndingIsGrantedWhenHeldAndAFailureWhenNot() {
        for (AskEnding.Ending ending : AskEnding.Ending.values()) {
            assertTrue(ending.name(), AskEnding.grants(ending, true));
            assertFalse(ending.name(), AskEnding.grants(ending, false));
        }
    }
}
