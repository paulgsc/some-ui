package dev.paulgsc.someui;

import android.app.AlarmManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The next alarm the phone's clock will ring, as Clock's plan to wake (www's
 * lib/clock/alarm; Clock epic #3703, C2253, C2254): read with no permission
 * (AlarmManager.getNextAlarmClock), only while the owner has turned it on
 * for this phone in Settings. Each reading that differs from the one kept
 * last becomes an `alarm` record, held in ClockOutbox and sent home. The
 * one writer of alarm records: the page's look and DeviceSignalsReceiver
 * both come here.
 *
 * A record is `{ id, kind: "alarm", day, recordedAt, body }`, the body
 * `{ next?, off?, phone, recordedAt, seq }` in Clock's minutes (`minuteOf`,
 * as www's lib/clock/time has it): `next` absent when none is set, `off`
 * when the owner turned it off here, and `day` the day it was read, so a
 * week's read from home finds what moved or cancelled an alarm.
 */
final class AlarmSignal {

    private AlarmSignal() {}

    static final String PREFS = "alarm_signal";
    private static final String ON = "on";
    /** The reading kept last: the minute, or NONE; absent before the first. */
    private static final String KEPT = "kept";
    private static final String NONE = "none";
    /** When the reading kept last was kept, in Clock minutes. */
    private static final String KEPT_AT = "kept_at";
    /** How old an unchanged reading is before it is kept again: under the week home is read over (www's signals-home). */
    private static final long REFRESH = 3L * 1440L;
    private static final String SEQ = "seq";
    /** This install's own random id, which each reading names (never the phone's name). */
    private static final String PHONE = "phone";

    /** Clock's day 0, 2024-01-01, at UTC midnight. */
    private static final long EPOCH_UTC = 1_704_067_200_000L;
    private static final long DAY_MS = 86_400_000L;
    private static final int DAY = 1440;

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean isOn(Context context) {
        return prefs(context).getBoolean(ON, false);
    }

    /**
     * Turns reading this phone's alarm on or off, and the receiver that
     * hears it change with the app closed with it, so with it off the app
     * is never woken. Off forgets the reading kept last, so turning it on
     * again keeps the alarm as it is then.
     */
    static synchronized void turn(Context context, boolean on) {
        SharedPreferences prefs = prefs(context);
        // Off says so on the record, so no phone goes on planning the last alarm.
        if (!on && prefs.getBoolean(ON, false)) hold(context, null, true);
        SharedPreferences.Editor edit = prefs.edit().putBoolean(ON, on);
        if (!on) edit.remove(KEPT).remove(KEPT_AT);
        edit.commit();
        context.getPackageManager().setComponentEnabledSetting(
            new ComponentName(context, DeviceSignalsReceiver.class),
            on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP
        );
    }

    /** The minute `ms` falls in on this phone's wall clock, as www's minuteOf. */
    static long minuteOf(long ms) {
        // Gregorian whatever the locale's calendar, as JavaScript's Date is.
        Calendar local = new GregorianCalendar();
        local.setTimeInMillis(ms);
        Calendar utc = new GregorianCalendar(TimeZone.getTimeZone("UTC"));
        utc.clear();
        utc.set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH));
        long day = Math.round((utc.getTimeInMillis() - EPOCH_UTC) / (double) DAY_MS);
        return day * DAY + local.get(Calendar.HOUR_OF_DAY) * 60L + local.get(Calendar.MINUTE);
    }

    /** `ms` as JavaScript's toISOString writes it. */
    static String isoOf(long ms) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date(ms));
    }

    /**
     * Reads the next alarm and, while on, holds a record of it when it
     * differs from the one kept last. Whether a record was held.
     */
    static synchronized boolean look(Context context) {
        if (!isOn(context)) return false;
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        AlarmManager.AlarmClockInfo info = alarms == null ? null : alarms.getNextAlarmClock();
        long now = minuteOf(System.currentTimeMillis());
        // An alarm in the minute now is ringing: read as the plan it was.
        Long next = info == null ? null : Math.max(now, minuteOf(info.getTriggerTime()));
        String reading = next == null ? NONE : String.valueOf(next);
        SharedPreferences prefs = prefs(context);
        // The same reading is kept again once it is a few days old, so an
        // alarm set well ahead stays inside the week home is read over.
        boolean fresh = now - prefs.getLong(KEPT_AT, Long.MIN_VALUE / 2) < REFRESH;
        if (reading.equals(prefs.getString(KEPT, null)) && fresh) return false;
        if (!hold(context, next, false)) return false;
        prefs.edit().putString(KEPT, reading).putLong(KEPT_AT, now).commit();
        return true;
    }

    /** Holds a reading in ClockOutbox: `next`, or none set; `off` when turned off. Whether it was held. */
    private static boolean hold(Context context, Long next, boolean off) {
        SharedPreferences prefs = prefs(context);
        long nowMs = System.currentTimeMillis();
        long now = minuteOf(nowMs);
        long seq = prefs.getLong(SEQ, 0L);
        String phone = prefs.getString(PHONE, null);
        if (phone == null) {
            phone = UUID.randomUUID().toString();
            prefs.edit().putString(PHONE, phone).commit();
        }
        JSONObject record;
        try {
            JSONObject body = new JSONObject().put("phone", phone).put("recordedAt", now).put("seq", seq);
            if (next != null) body.put("next", next.longValue());
            if (off) body.put("off", true);
            record = new JSONObject()
                .put("id", UUID.randomUUID().toString())
                .put("kind", "alarm")
                .put("day", Math.floorDiv(now, (long) DAY))
                .put("recordedAt", isoOf(nowMs))
                .put("body", body);
        } catch (JSONException never) {
            return false;
        }
        ClockOutbox.keep(context, record);
        prefs.edit().putLong(SEQ, seq + 1).commit();
        return true;
    }
}
