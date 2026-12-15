package dev.paulgsc.someui;

/**
 * The one permission ask PermissionsPlugin waits on, and when it gives up
 * on it (CBT1, #3959). Pure: the plugin runs the timers and settles the
 * calls; this only decides (reading at most which thread asks), so
 * AskWatchTest holds every order of events.
 *
 * Android puts its question up over the app, which pauses the app, and
 * hands back its answer as the app resumes. So an ask that never paused
 * the app within the plugin's QUESTION_MS had no question put up, and one
 * whose app resumed and stayed resumed for ANSWER_MS with no answer lost
 * its answer: either way the plugin rejects it rather than wait.
 *
 * @param <C> the call waiting: a PluginCall in the app, anything in a test
 */
final class AskWatch<C> {

    private C asking;
    /** The thread launching Android's question for `asking`, while it launches. */
    private Thread launching;
    /**
     * Questions launched whose answer has not reached the app yet. Android's
     * answer names no ask, so the app launches no new question while one is
     * out: an answer then always belongs to the one launch out (C2403).
     */
    private int out;
    /** How many times the app went behind something since `asking` began. */
    private int pauses;

    /**
     * Starts waiting on `call`. The plugin begins only when no answer is
     * due (`mayLaunch`), and every way an answer stops being due also ends
     * the wait, so nothing is waiting here then.
     */
    synchronized void begin(C call) {
        asking = call;
        pauses = 0;
    }

    /** The activity closed: nothing is out any longer, and the ask that waited, or null. */
    synchronized C closed() {
        out = 0;
        launching = null;
        return answered();
    }

    /** The ask waiting, or null. */
    synchronized C waiting() {
        return asking;
    }

    /** The app went behind something (Android's question, most likely). */
    synchronized void paused() {
        if (asking != null) pauses++;
    }

    /** The app is in front again: the mark to check after ANSWER_MS, or -1 when nothing is due. */
    synchronized int resumed() {
        return asking == null || pauses == 0 ? -1 : pauses;
    }

    /** QUESTION_MS after `call` began: true, and it no longer waits, when nothing ever covered the app. */
    synchronized boolean unshown(C call) {
        if (asking != call || pauses > 0) return false;
        asking = null;
        return true;
    }

    /** ANSWER_MS after a resume marked `mark`: true, and it no longer waits, when nothing covered the app since. */
    synchronized boolean unanswered(C call, int mark) {
        if (mark < 0 || asking != call || pauses != mark) return false;
        asking = null;
        return true;
    }

    /** Android answered: the ask it answers, now no longer waiting, or null when none waits. */
    synchronized C answered() {
        C call = asking;
        asking = null;
        return call;
    }

    /** Whether a new question may be launched: no earlier one's answer is still due. */
    synchronized boolean mayLaunch() {
        return out == 0;
    }

    /** The calling thread is launching Android's question for the ask begun last. */
    synchronized void launching() {
        launching = Thread.currentThread();
        out++;
    }

    /** A launch that threw: nothing was launched, so no answer is due. */
    synchronized void unlaunched() {
        if (out > 0) out--;
    }

    /**
     * An answer, or a refusal, reached the app: one launch fewer is out, and
     * the ask it settles, now no longer waiting, or null when none waits. One
     * step, so no new ask can begin between the two (C2403).
     */
    synchronized C heard() {
        if (out > 0) out--;
        return answered();
    }

    /** The launch has returned, however it ended. */
    synchronized void launched() {
        launching = null;
    }

    /**
     * Whether an answer arriving on the calling thread now is Android
     * refusing the question: it came inside the launch, which Android does
     * only when an earlier question is still out, with nothing answered. Such
     * an ask is settled as refused (C2402), never as the person's answer.
     */
    synchronized boolean isRefusal() {
        return launching == Thread.currentThread();
    }

    /** Gives up on `call`: true, and it no longer waits, when it was the one waiting. */
    synchronized boolean drop(C call) {
        if (asking != call) return false;
        asking = null;
        return true;
    }
}
