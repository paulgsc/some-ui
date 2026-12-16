package dev.paulgsc.someui;

import java.util.function.BooleanSupplier;

/**
 * How a permission ask that ended without Android's answer settles (CBT2,
 * #4014): "granted" when Android holds the permission by the time it ends,
 * whatever ended the wait, since Android puts up no question for a
 * permission it already holds; otherwise the failure it ended with. Pure,
 * so AskEndingTest holds every ending; PermissionsPlugin sends every ask
 * that ends without an answer through it (`fail`).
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

    /**
     * Whether an ask that ended with `ending` is answered "granted" after
     * all: when Android holds the permission, as `held` reads it now. A
     * reading that throws is no grant: the ask ends with its failure.
     */
    static boolean grants(Ending ending, BooleanSupplier held) {
        switch (ending) {
            case NO_QUESTION:
            case NO_ANSWER:
            case STILL_ASKING:
            case CLOSED:
            case ASK_FAILED:
            case ANSWER_FAILED:
                try {
                    return held.getAsBoolean();
                } catch (RuntimeException e) {
                    return false;
                }
            default:
                throw new IllegalArgumentException("Unknown ending " + ending);
        }
    }
}
