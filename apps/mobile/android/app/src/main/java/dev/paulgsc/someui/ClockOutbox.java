package dev.paulgsc.someui;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.SystemClock;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Clock records the phone makes itself, from what it reads of the owner's
 * day (www's lib/device-signals; Clock epic #3703, C2254): held here until
 * the page keeps each in its own list, and sent home straight away, so a
 * reading reaches home with the app closed. The page keeps each under the
 * same id, so its own send finds home holding it unchanged.
 *
 * - keep: holds a record (the alarm read, AlarmSignal; phone use,
 *   UsageSignal).
 * - sendHeld: PUTs each held record home has not taken yet over the
 *   phone's Wi-Fi or Ethernet (HomeRoutes), with the pairing's token
 *   (HomeCredentialPlugin.storedPairing). Without a pairing, over https
 *   only, nothing is sent and the page's own send carries them later.
 * - held / drained: what the page reads and, once kept, lets go.
 *
 * Every method is synchronized on the class: the receiver's thread and the
 * page's calls share one queue.
 */
final class ClockOutbox {

    private ClockOutbox() {}

    static final String PREFS = "clock_outbox";
    private static final String QUEUE = "queue";
    /** When a send with no page last reached home, by record kind: this, then the kind. */
    private static final String SENT_CLOSED_AT = "sent_closed_at_";

    private static final int REQUEST_TIMEOUT_MS = 4_000;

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

    /** Each held record, oldest first. */
    static synchronized JSONArray held(Context context) {
        JSONArray queue = queue(prefs(context));
        JSONArray records = new JSONArray();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject entry = queue.optJSONObject(i);
            if (entry != null && entry.optJSONObject("record") != null) records.put(entry.optJSONObject("record"));
        }
        return records;
    }

    /** Lets go of the records with these ids: the page keeps them. */
    static synchronized void drained(Context context, List<String> ids) {
        SharedPreferences prefs = prefs(context);
        JSONArray queue = queue(prefs);
        JSONArray left = new JSONArray();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject entry = queue.optJSONObject(i);
            JSONObject record = entry == null ? null : entry.optJSONObject("record");
            if (record != null && !ids.contains(record.optString("id"))) left.put(entry);
        }
        save(prefs, left);
    }

    /** When a send of a `kind` record with no page last reached home, epoch ms, or 0 before one. */
    static long sentClosedAt(Context context, String kind) {
        return prefs(context).getLong(SENT_CLOSED_AT + kind, 0L);
    }

    /**
     * Sends home each held record it has not taken, before `endsAt`
     * (SystemClock.uptimeMillis). `closed`: sent with no page, so the time
     * of a send that reached home is kept for Settings to say.
     */
    static synchronized void sendHeld(Context context, boolean closed, long endsAt) {
        String pairing = HomeCredentialPlugin.storedPairing(context);
        if (pairing == null) return;
        String base;
        String token;
        try {
            JSONObject paired = new JSONObject(pairing);
            base = paired.getString("base");
            token = paired.getString("token");
        } catch (JSONException unreadable) {
            return;
        }
        // The token travels over https only (LA8), as the page sends it.
        if (!base.startsWith("https://")) return;
        ConnectivityManager connectivity = context.getSystemService(ConnectivityManager.class);
        if (connectivity == null) return;
        SharedPreferences prefs = prefs(context);
        JSONArray queue = queue(prefs);
        java.util.Set<String> reached = new java.util.HashSet<>();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject entry = queue.optJSONObject(i);
            JSONObject record = entry == null ? null : entry.optJSONObject("record");
            if (record == null || entry.optBoolean("home")) continue;
            int status = put(connectivity, base, token, record, endsAt);
            // 200: added or already held as it is. Anything else waits for
            // the page's own send, which says what went wrong.
            if (status != 200) break;
            reached.add(record.optString("kind"));
            try {
                entry.put("home", true);
            } catch (JSONException never) {
                // Ignored: it is sent again, and home answers unchanged.
            }
        }
        SharedPreferences.Editor edit = prefs.edit().putString(QUEUE, queue.toString());
        if (closed) {
            long now = System.currentTimeMillis();
            for (String kind : reached) edit.putLong(SENT_CLOSED_AT + kind, now);
        }
        edit.commit();
    }

    /** PUTs `record` over the phone's local networks; home's status, or 0 when none answered. */
    private static int put(ConnectivityManager connectivity, String base, String token, JSONObject record, long endsAt) {
        HomeRoutes.Request request = new HomeRoutes.Request();
        request.method = "PUT";
        request.url = base.replaceAll("/+$", "") + "/clock/records/" + record.optString("id");
        request.headers.put("Authorization", "Bearer " + token);
        request.headers.put("Content-Type", "application/json");
        request.body = record.toString().getBytes(StandardCharsets.UTF_8);
        request.timeoutMs = REQUEST_TIMEOUT_MS;
        List<Network> networks = new ArrayList<>(HomeRoutes.candidates(connectivity, null));
        for (Network network : networks) {
            if (SystemClock.uptimeMillis() + 2L * request.timeoutMs > endsAt) return 0;
            try {
                return HomeRoutes.send(network, request, endsAt).status;
            } catch (Exception failed) {
                // Ignored: the next network is asked; a PUT of the same
                // record twice changes nothing on home.
            }
        }
        return 0;
    }
}
