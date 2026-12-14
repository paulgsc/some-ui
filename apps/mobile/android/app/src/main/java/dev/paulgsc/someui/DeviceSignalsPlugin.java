package dev.paulgsc.someui;

import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * What the phone itself says about the owner's day, read on the phone with
 * no network (www's lib/device-signals; Clock epic #3703, C2253, C2254): the
 * signals Clock reads that are neither a place (CarLinkPlugin, home's
 * answers) nor asked of anyone else. Each is a member here and in
 * ClockOutbox, never a plugin of its own: the next alarm, and phone use.
 *
 * - alarmSignal: whether this phone's alarm plans the owner's wake (off
 *   until they turn it on in Settings), and when a send with the app closed
 *   last reached home (epoch ms, 0 before one).
 * - turnAlarm({ on }): turns it on or off (AlarmSignal.turn); on reads it
 *   at once.
 * - look: reads every signal that is on now (the alarm: AlarmSignal.look;
 *   phone use, while usage access is on: UsageSignal.look), resolves with
 *   what is held, and sends that home (ClockOutbox.sendHeld).
 * - held / drained({ ids }): the records the phone made, for the page to
 *   keep, and letting go of those it kept.
 * - "changed": fired while the app runs and the alarm is on, when the next
 *   alarm changes. Registered at runtime, the one way the AlarmManager
 *   reference documents for ACTION_NEXT_ALARM_CLOCK_CHANGED, and
 *   unregistered when the plugin goes; with the app closed,
 *   DeviceSignalsReceiver reads it, if Android wakes it.
 */
@CapacitorPlugin(name = "DeviceSignals")
public class DeviceSignalsPlugin extends Plugin {

    /** The tag `adb logcat -s SomeUI` reads, as www's reportFailure writes. */
    private static final String LOG_TAG = "SomeUI";

    /** A look's send waits at most this long for home. */
    private static final long SEND_BUDGET_MS = 12_000L;

    private BroadcastReceiver alarmChanged;

    /** Whether the app's page is in front: DeviceSignalsReceiver's send then is not one with the app closed. */
    private static volatile boolean inFront = false;

    static boolean inFront() {
        return inFront;
    }

    @Override
    protected void handleOnResume() {
        inFront = true;
    }

    @Override
    protected void handleOnPause() {
        inFront = false;
    }

    @Override
    public void load() {
        alarmChanged = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (AlarmSignal.isOn(context)) notifyListeners("changed", new JSObject());
            }
        };
        IntentFilter filter = new IntentFilter(AlarmManager.ACTION_NEXT_ALARM_CLOCK_CHANGED);
        Context context = getContext();
        // A protected broadcast that AlarmManager sends from the system
        // process, which reaches a receiver that isn't exported, so nothing
        // outside the app can call this one (as the manifest's
        // DeviceSignalsReceiver).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.registerReceiver(alarmChanged, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            context.registerReceiver(alarmChanged, filter);
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (alarmChanged != null) {
            try {
                getContext().unregisterReceiver(alarmChanged);
            } catch (IllegalArgumentException ignored) {
                // Ignored: already unregistered, which is all this wanted.
            }
            alarmChanged = null;
        }
    }

    @PluginMethod
    public void alarmSignal(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();
        result.put("on", AlarmSignal.isOn(context));
        result.put("sentClosedAt", ClockOutbox.sentClosedAt(context, "alarm"));
        call.resolve(result);
    }

    @PluginMethod
    public void turnAlarm(PluginCall call) {
        Boolean on = call.getBoolean("on");
        if (on == null) {
            call.reject("on is required");
            return;
        }
        Context context = getContext().getApplicationContext();
        AlarmSignal.turn(context, on);
        if (on) lookThenSend(call);
        else call.resolve(held(context));
    }

    @PluginMethod
    public void look(PluginCall call) {
        lookThenSend(call);
    }

    @PluginMethod
    public void held(PluginCall call) {
        call.resolve(held(getContext()));
    }

    @PluginMethod
    public void drained(PluginCall call) {
        JSArray ids = call.getArray("ids");
        if (ids == null) {
            call.reject("ids is required");
            return;
        }
        List<String> list = new ArrayList<>();
        try {
            for (int i = 0; i < ids.length(); i++) list.add(ids.getString(i));
        } catch (JSONException malformed) {
            call.reject("ids must be strings");
            return;
        }
        ClockOutbox.drained(getContext(), list);
        call.resolve();
    }

    /** Reads every signal, resolves with what is held, then sends it home off the call. */
    private void lookThenSend(PluginCall call) {
        Context context = getContext().getApplicationContext();
        new Thread(() -> {
            lookEach(context);
            call.resolve(held(context));
            try {
                ClockOutbox.sendHeld(context, false, SystemClock.uptimeMillis() + SEND_BUDGET_MS);
            } catch (RuntimeException failed) {
                // Ignored: what is held is the page's to keep and send, as without a pairing.
            }
        }, "signals-look").start();
    }

    /** Reads each signal on its own, so one that fails never keeps the others, or what is held, from the page. */
    static void lookEach(Context context) {
        try {
            AlarmSignal.look(context);
        } catch (RuntimeException failed) {
            Log.w(LOG_TAG, "the alarm couldn't be read", failed);
        }
        try {
            UsageSignal.look(context);
        } catch (RuntimeException failed) {
            Log.w(LOG_TAG, "phone use couldn't be read", failed);
        }
    }

    private static JSObject held(Context context) {
        JSArray records = new JSArray();
        JSONArray all = ClockOutbox.held(context);
        for (int i = 0; i < all.length(); i++) records.put(all.opt(i));
        JSObject result = new JSObject();
        result.put("records", records);
        return result;
    }
}
