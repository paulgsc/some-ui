package dev.paulgsc.someui;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;
import android.os.SystemClock;

/**
 * Reads the phone's use every few hours with the app closed, and sends home
 * what it holds (C2256): Android keeps usage events only a few days, and the
 * phone at home rarely has the app open. Scheduled by UsageSignal while
 * usage access is on; with it off, the read unschedules it.
 */
public class UsageJobService extends JobService {

    /** A job's work may take up to ten minutes; a send waits far less. */
    private static final long BUDGET_MS = 60_000L;

    @Override
    public boolean onStartJob(JobParameters params) {
        Context app = getApplicationContext();
        long endsAt = SystemClock.uptimeMillis() + BUDGET_MS;
        new Thread(() -> {
            try {
                DeviceSignalsPlugin.lookEach(app);
                ClockOutbox.sendHeld(app, !DeviceSignalsPlugin.inFront(), endsAt);
            } catch (RuntimeException failed) {
                // Ignored: what is held stays for the next run or the page's next look.
            } finally {
                jobFinished(params, false);
            }
        }, "usage-signal").start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        // Ignored: what was held stays held, and the next run sends it.
        return false;
    }
}
