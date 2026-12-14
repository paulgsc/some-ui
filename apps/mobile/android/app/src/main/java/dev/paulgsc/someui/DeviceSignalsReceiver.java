package dev.paulgsc.someui;

import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;

/**
 * The next alarm changing with the app closed (Clock epic #3703, C2254):
 * reads it (AlarmSignal) and sends what it held home (ClockOutbox). Enabled
 * only while the owner has turned the alarm on for this phone in Settings.
 *
 * Whether Android delivers ACTION_NEXT_ALARM_CLOCK_CHANGED to a manifest
 * receiver is unsettled: the implicit-broadcast exceptions list names it,
 * while the AlarmManager reference says it goes to registered receivers
 * only. Settings says when a send with the app closed last reached home, so
 * the owner can tell on the phone; the page also reads the alarm at each
 * look, so a reading still reaches home when this never fires.
 */
public class DeviceSignalsReceiver extends BroadcastReceiver {

    /** Well inside the ten seconds a receiver's work may take. */
    private static final long BUDGET_MS = 8_000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!AlarmManager.ACTION_NEXT_ALARM_CLOCK_CHANGED.equals(intent.getAction())) return;
        Context app = context.getApplicationContext();
        long endsAt = SystemClock.uptimeMillis() + BUDGET_MS;
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                AlarmSignal.look(app);
                ClockOutbox.sendHeld(app, !DeviceSignalsPlugin.inFront(), endsAt);
            } catch (RuntimeException failed) {
                // Ignored: what is held stays for the page's next look, which reports a failure of its own.
            } finally {
                pending.finish();
            }
        }, "alarm-signal").start();
    }
}
