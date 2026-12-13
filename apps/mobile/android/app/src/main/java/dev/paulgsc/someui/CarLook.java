package dev.paulgsc.someui;

/**
 * What a read makes of the audio profiles' answer (#3907, C2242), with no
 * Android in it so a JVM test can hold it: whether the stretch the phone
 * holds opens, ends unheard, or stays, and when the app should look again.
 *
 * - Connected, with none open: one opens now, unless a disconnect was heard
 *   in the last `AFTER_OFF_MS`, when the profiles may still lag it; then the
 *   app looks again once that has passed.
 * - Not connected (both profiles said so), with one open: it ends unheard
 *   past `GRACE_MS` from its start, when the profiles have had time to come
 *   up; within it, the app looks again once it has passed.
 * - Anything else (connected and open, not connected and none open, or no
 *   answer in time): it stays as it is.
 */
final class CarLook {

    private CarLook() {}

    /** How long after a connect the profiles may still say it isn't: they come up seconds after the connection. */
    static final long GRACE_MS = 2 * 60_000;
    /** How long after a disconnect the profiles' "connected" opens nothing. */
    static final long AFTER_OFF_MS = 60_000;
    /** A look again lands this long after the wait it is for, so the wait has passed. */
    private static final long PAST_MS = 1_000;

    /** What the profiles said. */
    enum Said { CONNECTED, NOT_CONNECTED, UNKNOWN }

    /** The stretches after the look, and in how many ms to look again (-1: no need). */
    static final class Looked {
        final CarEdges.Held held;
        final long againMs;

        Looked(CarEdges.Held held, long againMs) {
            this.held = held;
            this.againMs = againMs;
        }
    }

    /** What `read`, looked at `now` with the last disconnect heard at `lastOff`, comes to. */
    static Looked look(Said said, CarEdges.Held read, long now, long lastOff) {
        if (said == Said.CONNECTED && read.open < 0) {
            long sinceOff = now - lastOff;
            if (sinceOff >= AFTER_OFF_MS) return new Looked(new CarEdges.Held(now, read.ended), -1);
            // A disconnect "in the future" (the clock went back) counts as just heard.
            return new Looked(read, Math.min(AFTER_OFF_MS, AFTER_OFF_MS - sinceOff) + PAST_MS);
        }
        if (said == Said.NOT_CONNECTED && read.open >= 0) {
            if (now - read.open > GRACE_MS) return new Looked(CarEdges.unheard(read, now), -1);
            // An open "in the future" (the clock went back) counts as just opened.
            return new Looked(read, Math.min(GRACE_MS, read.open + GRACE_MS - now) + PAST_MS);
        }
        return new Looked(read, -1);
    }
}
