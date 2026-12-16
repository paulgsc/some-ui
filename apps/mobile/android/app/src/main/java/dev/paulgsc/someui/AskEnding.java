package dev.paulgsc.someui;

import java.util.function.BooleanSupplier;

/**
 * How a permission ask that ended without Android's answer settles (CBT2,
 * #4014): "granted" when Android holds the permission by the time it ends,
 * whatever ended the wait, since Android puts up no question for a
 * permission it already holds; otherwise the failure it ended with, by
 * that ending's code. Pure, so AskEndingTest settles every ending, held,
 * not held and unreadable; PermissionsPlugin sends every ask that ends
 * without an answer through it (`fail`).
 */
final class AskEnding {

    /** Every way an ask ends without Android's answer. */
    enum Ending {
        /** Android put no question up within QUESTION_MS. */
        NO_QUESTION,
        /** The question closed and no answer followed within ANSWER_MS. */
        NO_ANSWER,
        /** An earlier question's answer was still due, or Android said one still was. */
        STILL_ASKING,
        /** The app closed while Android was asking. */
        CLOSED,
        /** Launching the question threw. */
        ASK_FAILED,
        /** Reading Android's answer threw. */
        ANSWER_FAILED,
    }

    private AskEnding() {}

    /** Where an ask's ending goes: Android's "granted", or a failure with its code. */
    interface Outcome {
        void granted();

        void rejected(String code);
    }

    /**
     * Settles an ask that ended with `ending`: "granted" when Android holds
     * the permission, as `held` reads it now, and otherwise rejected with
     * `ending`'s code. A reading that throws holds nothing.
     */
    static void settle(Ending ending, BooleanSupplier held, Outcome outcome) {
        boolean holds;
        try {
            holds = held.getAsBoolean();
        } catch (RuntimeException e) {
            holds = false;
        }
        if (holds) outcome.granted();
        else outcome.rejected(ending.name());
    }
}
