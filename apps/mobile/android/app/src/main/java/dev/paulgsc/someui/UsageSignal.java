package dev.paulgsc.someui;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * How long each app was in front on this phone, as Clock's phone use (www's
 * lib/clock/usage; Clock epic #3703, C2256): read from Android's usage
 * events once the owner has turned usage access on, never what was done in
 * an app. Each closed stretch of use (UsageStretches) becomes a `usage`
 * record, held in ClockOutbox and sent home. The one writer of usage
 * records: the page's look and UsageJobService both come here.
 *
 * A record is `{ id, kind: "usage", day, recordedAt, body }`, the body
 * `{ from, until, apps: [[name, minutes]], phone, recordedAt, seq }` in Clock's
 * minutes (AlarmSignal.minuteOf). An app is named as the launcher names it;
 * apps under a minute are left out, and at most MAX_APPS kept, the most
 * used first. This app and the home screen are left out: Clock knows this
 * app's own use already.
 *
 * Reading starts when usage access is first seen on, with nothing read
 * from before (no backfill); turned off, the cursor goes, so turned on
 * again it reads from then.
 */
final class UsageSignal {

    private UsageSignal() {}

    /** Its read state, kept in ClockOutbox with the records it makes. */
    private static final String CURSOR = "usage_cursor";
    private static final String FRONT = "usage_front";
    private static final String SEQ = "usage_seq";

    /** UsageEvents.Event.DEVICE_SHUTDOWN and DEVICE_STARTUP (API 29). */
    private static final int DEVICE_SHUTDOWN = 26;
    private static final int DEVICE_STARTUP = 27;

    /** Use further apart than this is two stretches. Policy (C2256). */
    static final long GAP_MS = 15L * 60_000L;
    /** The most apps a stretch names. Policy (C2256); home holds 1 to 24. */
    static final int MAX_APPS = 24;
    /** The longest name home keeps, in UTF-16 units. */
    private static final int MAX_NAME = 64;

    /** How often the job reads with the app closed: Android keeps events only a few days. */
    private static final long JOB_EVERY_MS = 3L * 3_600_000L;
    static final int JOB_ID = 3703;

    /**
     * Reads the stretches closed since the last read and holds a record of
     * each; with usage access off, nothing, and the job stops. How many
     * were held.
     */
    static synchronized int look(Context context) {
        if (!PermissionsPlugin.usageOn(context)) {
            unschedule(context);
            // Turned on again later, it reads from then: never the time it was off.
            if (ClockOutbox.state(context, CURSOR) != null) {
                Map<String, String> forget = new HashMap<>();
                forget.put(CURSOR, null);
                forget.put(FRONT, null);
                ClockOutbox.keepAll(context, new ArrayList<>(), forget);
            }
            return 0;
        }
        schedule(context);
        long now = System.currentTimeMillis();
        Long was = number(ClockOutbox.state(context, CURSOR));
        if (was == null) {
            // First seen on (or what was kept doesn't read): from now, nothing before.
            Map<String, String> start = new HashMap<>();
            start.put(CURSOR, String.valueOf(now));
            ClockOutbox.keepAll(context, new ArrayList<>(), start);
            return 0;
        }
        long cursor = was;
        // The clock set back: nothing to read until it passes the cursor again,
        // and the app in front there stays the one carried.
        if (now <= cursor) return 0;
        UsageStatsManager usage = context.getSystemService(UsageStatsManager.class);
        if (usage == null) return 0;
        UsageEvents events = usage.queryEvents(cursor, now);
        // Null before the phone's first unlock after a restart: read later.
        if (events == null) return 0;
        List<UsageStretches.Event> read = new ArrayList<>();
        UsageEvents.Event e = new UsageEvents.Event();
        while (events.hasNextEvent()) {
            events.getNextEvent(e);
            int kind = kindOf(e.getEventType());
            if (kind != 0) read.add(new UsageStretches.Event(e.getTimeStamp(), kind, e.getPackageName()));
        }
        String front = ClockOutbox.state(context, FRONT);
        UsageStretches.Read stretches = UsageStretches.read(read, cursor, front, now, GAP_MS, UsageSignal::dayStart, ignored(context));
        Long seqWas = number(ClockOutbox.state(context, SEQ));
        long seq = seqWas == null ? 0L : seqWas;
        List<JSONObject> records = new ArrayList<>();
        PackageManager packages = context.getPackageManager();
        for (UsageStretches.Stretch s : stretches.closed) {
            JSONObject record = recordOf(s, packages, ClockOutbox.phone(context), seq, now);
            if (record == null) continue;
            records.add(record);
            seq++;
        }
        Map<String, String> state = new HashMap<>();
        state.put(CURSOR, String.valueOf(stretches.cursor));
        state.put(FRONT, stretches.front);
        state.put(SEQ, String.valueOf(seq));
        // The records and where they were read to, in one commit (ClockOutbox.keepAll).
        ClockOutbox.keepAll(context, records, state);
        return records.size();
    }

    /** `text` as a whole number, or null when it is none or doesn't read as one. */
    private static Long number(String text) {
        if (text == null) return null;
        try {
            return Long.parseLong(text);
        } catch (NumberFormatException unreadable) {
            return null;
        }
    }

    /** Android's event type as a stretch's, or 0 for one that says nothing of the front. */
    private static int kindOf(int type) {
        // ACTIVITY_RESUMED and ACTIVITY_PAUSED are MOVE_TO_FOREGROUND and
        // MOVE_TO_BACKGROUND renamed (API 29): the same values.
        if (type == UsageEvents.Event.MOVE_TO_FOREGROUND) return UsageStretches.FRONT;
        if (type == UsageEvents.Event.MOVE_TO_BACKGROUND) return UsageStretches.BACK;
        if (type == UsageEvents.Event.SCREEN_NON_INTERACTIVE) return UsageStretches.SCREEN_OFF;
        // The phone shutting down or starting up (API 29, inlined so older
        // phones never send them): nothing was in front while it was off.
        if (type == DEVICE_SHUTDOWN || type == DEVICE_STARTUP) return UsageStretches.SCREEN_OFF;
        return 0;
    }

    /** This app and every home screen. */
    private static Set<String> ignored(Context context) {
        Set<String> out = new HashSet<>();
        out.add(context.getPackageName());
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        for (ResolveInfo info : context.getPackageManager().queryIntentActivities(home, 0)) {
            if (info.activityInfo != null) out.add(info.activityInfo.packageName);
        }
        return out;
    }

    static long dayStart(long ms) {
        Calendar at = Calendar.getInstance();
        at.setTimeInMillis(ms);
        at.set(Calendar.HOUR_OF_DAY, 0);
        at.set(Calendar.MINUTE, 0);
        at.set(Calendar.SECOND, 0);
        at.set(Calendar.MILLISECOND, 0);
        return at.getTimeInMillis();
    }

    /** The name the launcher shows for `app`, at most MAX_NAME units; "Another app" when it can't be seen. */
    private static String nameOf(PackageManager packages, String app) {
        try {
            ApplicationInfo info = packages.getApplicationInfo(app, 0);
            String name = packages.getApplicationLabel(info).toString().trim();
            if (name.isEmpty()) return "Another app";
            if (name.length() <= MAX_NAME) return name;
            // Never half a character: a cut surrogate pair is no name home keeps.
            int end = Character.isHighSurrogate(name.charAt(MAX_NAME - 1)) ? MAX_NAME - 1 : MAX_NAME;
            return name.substring(0, end);
        } catch (PackageManager.NameNotFoundException unseen) {
            return "Another app";
        }
    }

    /** `s` as a record, or null when no app was in front a whole minute. */
    static JSONObject recordOf(UsageStretches.Stretch s, PackageManager packages, String phone, long seq, long nowMs) {
        // By name: two apps the launcher names alike count as one.
        Map<String, Long> byName = new LinkedHashMap<>();
        for (Map.Entry<String, Long> app : s.ms.entrySet()) {
            byName.merge(nameOf(packages, app.getKey()), app.getValue(), Long::sum);
        }
        return recordOf(s.from, s.until, byName, phone, seq, nowMs);
    }

    /** The record of a stretch from `fromMs` to `untilMs` with each app's ms by name, or null when none reached a minute. */
    static JSONObject recordOf(long fromMs, long untilMs, Map<String, Long> byName, String phone, long seq, long nowMs) {
        List<Map.Entry<String, Long>> apps = new ArrayList<>();
        for (Map.Entry<String, Long> app : byName.entrySet()) {
            if (app.getValue() >= 60_000L) apps.add(app);
        }
        if (apps.isEmpty()) return null;
        // The most used first; a tie keeps the order of first use.
        apps.sort((a, b) -> Long.compare(b.getValue(), a.getValue()));
        long from = AlarmSignal.minuteOf(fromMs);
        long until = AlarmSignal.minuteOf(untilMs);
        if (until <= from) return null;
        try {
            JSONArray named = new JSONArray();
            // Together never more than the stretch on the wall clock: the
            // hour the clocks go back is the same minutes twice.
            long left = until - from;
            for (int i = 0; i < apps.size() && named.length() < MAX_APPS && left > 0; i++) {
                long minutes = Math.min(apps.get(i).getValue() / 60_000L, left);
                left -= minutes;
                named.put(new JSONArray().put(apps.get(i).getKey()).put(minutes));
            }
            JSONObject body = new JSONObject()
                .put("from", from)
                .put("until", until)
                .put("apps", named)
                .put("phone", phone)
                .put("recordedAt", AlarmSignal.minuteOf(nowMs))
                .put("seq", seq);
            return new JSONObject()
                .put("id", UUID.randomUUID().toString())
                .put("kind", "usage")
                .put("day", Math.floorDiv(from, 1440L))
                .put("recordedAt", AlarmSignal.isoOf(nowMs))
                .put("body", body);
        } catch (JSONException never) {
            return null;
        }
    }

    /** Reads every few hours with the app closed, while usage access is on. */
    private static void schedule(Context context) {
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        if (jobs == null || jobs.getPendingJob(JOB_ID) != null) return;
        jobs.schedule(
            new JobInfo.Builder(JOB_ID, new ComponentName(context, UsageJobService.class))
                .setPeriodic(JOB_EVERY_MS)
                .setPersisted(true)
                .build()
        );
    }

    private static void unschedule(Context context) {
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        if (jobs != null) jobs.cancel(JOB_ID);
    }
}
