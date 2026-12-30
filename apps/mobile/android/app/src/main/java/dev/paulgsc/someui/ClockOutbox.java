package dev.paulgsc.someui;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.os.SystemClock;
import android.provider.Settings;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Clock records the phone makes itself, from what it reads of the owner's
 * day (www's lib/device-signals; Clock epic #3703, C2254; the alarm,
 * AlarmSignal, and phone use, UsageSignal): held here until
 * the page keeps each in its own list, and, with no page in front, sent home,
 * so a reading reaches home with the app closed. The page keeps each under the
 * same id, so its own send finds home holding it unchanged.
 *
 * The queue's reads and writes are synchronized on the class; a send copies
 * what it owes under the lock and talks to home outside it, so a slow home
 * never holds up the page's calls.
 */
final class ClockOutbox {

    private ClockOutbox() {}

    static final String PREFS = "clock_outbox";
    private static final String QUEUE = "queue";
    /** When a send with no page last reached home, by record kind. */
    private static final String SENT_CLOSED_AT = "sent_closed_at_";
    private static final String PHONE = "phone";
    /** A signal's own read state, by its key. */
    private static final String STATE = "state_";

    /**
     * Each request's connect and read timeouts. Home is on the local
     * network, and a route asks only with twice this left before its end,
     * so a receiver's eight seconds leave room to start (DeviceSignalsReceiver).
     */
    private static final int REQUEST_TIMEOUT_MS = 2_000;

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray queue(SharedPreferences prefs) {
        try {
            return new JSONArray(prefs.getString(QUEUE, "[]"));
        } catch (JSONException unreadable) {
            return new JSONArray();
        }
    }

    /** An entry's record, or null for an entry that holds none. */
    private static JSONObject recordOf(JSONArray queue, int i) {
        JSONObject entry = queue.optJSONObject(i);
        return entry == null ? null : entry.optJSONObject("record");
    }

    // commit(), not apply(): a record held must be on disk before the
    // receiver's process may be let go.
    private static void save(SharedPreferences prefs, JSONArray queue) {
        prefs.edit().putString(QUEUE, queue.toString()).commit();
    }

    /** Holds `record` until the page keeps it. */
    static synchronized void keep(Context context, JSONObject record) {
        SharedPreferences prefs = prefs(context);
        JSONArray queue = queue(prefs);
        try {
            queue.put(new JSONObject().put("record", record).put("home", false));
        } catch (JSONException never) {
            return;
        }
        save(prefs, queue);
    }

    /**
     * Holds `records` and writes `state` (a signal's own read state, such as
     * where it read to) in one commit, so a process killed between the two
     * can never hold a record its state says is still to make, or the
     * reverse. A null value removes its key.
     */
    static synchronized void keepAll(Context context, List<JSONObject> records, java.util.Map<String, String> state) {
        SharedPreferences prefs = prefs(context);
        JSONArray queue = queue(prefs);
        try {
            for (JSONObject record : records) queue.put(new JSONObject().put("record", record).put("home", false));
        } catch (JSONException never) {
            return;
        }
        SharedPreferences.Editor edit = prefs.edit().putString(QUEUE, queue.toString());
        for (java.util.Map.Entry<String, String> e : state.entrySet()) {
            if (e.getValue() == null) edit.remove(STATE + e.getKey());
            else edit.putString(STATE + e.getKey(), e.getValue());
        }
        edit.commit();
    }

    /**
     * This install's own random id, which every record the phone makes names
     * (never the phone's name): made the first time it is asked for, and
     * left out of backups with the rest of the outbox, so a restored or new
     * install is a phone of its own.
     */
    static synchronized String phone(Context context) {
        SharedPreferences prefs = prefs(context);
        String phone = prefs.getString(PHONE, null);
        if (phone == null) {
            phone = java.util.UUID.randomUUID().toString();
            prefs.edit().putString(PHONE, phone).commit();
        }
        return phone;
    }

    /** A signal's own read state kept by `keepAll`, or null. */
    static synchronized String state(Context context, String key) {
        return prefs(context).getString(STATE + key, null);
    }

    /** Each held record, oldest first. */
    static synchronized JSONArray held(Context context) {
        JSONArray queue = queue(prefs(context));
        JSONArray records = new JSONArray();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject record = recordOf(queue, i);
            if (record != null) records.put(record);
        }
        return records;
    }

    /** Lets go of the records with these ids: the page keeps them. */
    static synchronized void drained(Context context, List<String> ids) {
        SharedPreferences prefs = prefs(context);
        JSONArray queue = queue(prefs);
        JSONArray left = new JSONArray();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject record = recordOf(queue, i);
            if (record != null && !ids.contains(record.optString("id"))) left.put(queue.opt(i));
        }
        save(prefs, left);
    }

    /** When a `kind` record sent with no page last reached home, epoch ms, or 0 before one. */
    static long sentClosedAt(Context context, String kind) {
        return prefs(context).getLong(SENT_CLOSED_AT + kind, 0L);
    }

    /** The held records home has neither taken nor refused, oldest first. */
    private static synchronized List<JSONObject> owed(Context context) {
        JSONArray queue = queue(prefs(context));
        List<JSONObject> owed = new ArrayList<>();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject record = recordOf(queue, i);
            JSONObject entry = queue.optJSONObject(i);
            if (record != null && !entry.optBoolean("home") && !entry.optBoolean("refused")) owed.add(record);
        }
        return owed;
    }

    /**
     * Marks this record `as` "home", taken, with when its kind last reached
     * home with no page; or "refused", which native code offers no more: it
     * stays held for the page, whose own send says what went wrong.
     */
    private static synchronized void answered(Context context, JSONObject sent, String as) {
        SharedPreferences prefs = prefs(context);
        JSONArray queue = queue(prefs);
        for (int i = 0; i < queue.length(); i++) {
            JSONObject record = recordOf(queue, i);
            if (record == null || !sent.optString("id").equals(record.optString("id"))) continue;
            try {
                queue.getJSONObject(i).put(as, true);
            } catch (JSONException never) {
                // Ignored: it is sent again, and home answers unchanged.
            }
        }
        SharedPreferences.Editor edit = prefs.edit().putString(QUEUE, queue.toString());
        if ("home".equals(as)) edit.putLong(SENT_CLOSED_AT + sent.optString("kind"), System.currentTimeMillis());
        edit.commit();
    }

    /** One native send at a time, whoever starts it. */
    private static final AtomicBoolean SENDING = new AtomicBoolean();

    /** The turns of native sends to the home at `base`, and its busy, kept across processes. */
    static NativeSends sends(Context context, String base) {
        SharedPreferences prefs = prefs(context);
        int boot = Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 0);
        return new NativeSends(
            new NativeSends.Memory() {
                @Override
                public String get(String key) {
                    return prefs.getString(key, null);
                }

                @Override
                public void put(String key, String value) {
                    prefs.edit().putString(key, value).commit();
                }
            },
            new NativeSends.Clock() {
                @Override
                public long now() {
                    return SystemClock.elapsedRealtime();
                }

                @Override
                public long boot() {
                    return boot;
                }

                @Override
                public void sleep(long ms) throws InterruptedException {
                    Thread.sleep(ms);
                }
            },
            base
        );
    }

    /**
     * Sends home each held record it has not taken, over the phone's Wi-Fi or
     * Ethernet (HomeRoutes) with the pairing's token
     * (HomeCredentialPlugin.storedPairing), for at most `budgetMs`, as
     * NativeSends says. Without a pairing, or one not over https, nothing is
     * sent, and the page's own send carries them later.
     */
    static void sendHeld(Context context, long budgetMs) {
        if (!SENDING.compareAndSet(false, true)) return;
        try {
            sendOwed(context, budgetMs);
        } finally {
            SENDING.set(false);
        }
    }

    private static void sendOwed(Context context, long budgetMs) {
        long endsAt = SystemClock.uptimeMillis() + budgetMs;
        long turnsEndAt = SystemClock.elapsedRealtime() + budgetMs;
        String pairing = HomeCredentialPlugin.storedPairing(context);
        if (pairing == null) return;
        JSONObject paired;
        try {
            paired = new JSONObject(pairing);
        } catch (JSONException unreadable) {
            return;
        }
        String base = paired.optString("base");
        String token = paired.optString("token");
        if (token.isEmpty()) return;
        // The token travels over https only (LA22), as the page sends it.
        if (!base.startsWith("https://")) return;
        ConnectivityManager connectivity = context.getSystemService(ConnectivityManager.class);
        if (connectivity == null) return;
        String records = base.replaceAll("/+$", "") + "/clock/records/";
        NativeSends sends = sends(context, base);
        // Again while it went through them all: one held meanwhile goes too.
        for (List<JSONObject> owed = owed(context); !owed.isEmpty(); owed = owed(context)) {
            boolean all = sends.run(
                owed,
                DeviceSignalsPlugin::inFront,
                turnsEndAt,
                (record) -> HomeRoutes.route(connectivity, putOf(record, records, token), endsAt, null).answer,
                (record) -> answered(context, record, "home"),
                (record) -> answered(context, record, "refused")
            );
            if (!all) return;
        }
    }

    /** Home keeping `record`: it answers 200 for one added, or already held as it is. */
    private static HomeRoutes.Request putOf(JSONObject record, String records, String token) {
        HomeRoutes.Request request = new HomeRoutes.Request();
        request.method = "PUT";
        request.url = records + record.optString("id");
        request.headers.put("Authorization", "Bearer " + token);
        request.headers.put("Content-Type", "application/json");
        request.body = record.toString().getBytes(StandardCharsets.UTF_8);
        request.timeoutMs = REQUEST_TIMEOUT_MS;
        return request;
    }
}
