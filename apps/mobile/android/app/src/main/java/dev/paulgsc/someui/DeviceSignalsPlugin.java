package dev.paulgsc.someui;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * What the phone itself says about the owner's day, read on the phone with
 * no network (www's lib/device-signals; Clock epic #3703): the signals Clock
 * reads that are neither a place (CarLinkPlugin, home's answers) nor asked
 * of anyone else. Each is a method here, never a plugin of its own.
 *
 * - nextAlarm: the next alarm clock the phone will ring
 *   (AlarmManager.getNextAlarmClock, no permission), in epoch ms, and the
 *   app that set it; both null when none is set. Only alarms set with
 *   setAlarmClock count, from any app: the phone's Clock app's alarms, and
 *   any other app that sets one the same way.
 * - "alarm": fired while the app runs, when that alarm changes. The
 *   receiver is registered at runtime, the one way the AlarmManager
 *   reference documents for ACTION_NEXT_ALARM_CLOCK_CHANGED ("only sent to
 *   registered receivers"), and unregistered when the plugin goes. With the
 *   app closed nothing is heard; the page reads again when it next opens.
 */
@CapacitorPlugin(name = "DeviceSignals")
public class DeviceSignalsPlugin extends Plugin {

    private BroadcastReceiver alarmChanged;

    @Override
    public void load() {
        alarmChanged = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                notifyListeners("alarm", new JSObject());
            }
        };
        IntentFilter filter = new IntentFilter(AlarmManager.ACTION_NEXT_ALARM_CLOCK_CHANGED);
        Context context = getContext();
        // A protected broadcast only the system sends, so the receiver is
        // exported to the system alone; NOT_EXPORTED would keep it from it.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.registerReceiver(alarmChanged, filter, Context.RECEIVER_EXPORTED);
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
    public void nextAlarm(PluginCall call) {
        AlarmManager alarms = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        JSObject result = new JSObject();
        AlarmManager.AlarmClockInfo next = alarms == null ? null : alarms.getNextAlarmClock();
        if (next == null) {
            result.put("at", JSObject.NULL);
            result.put("by", JSObject.NULL);
        } else {
            result.put("at", next.getTriggerTime());
            PendingIntent show = next.getShowIntent();
            String by = show == null ? null : show.getCreatorPackage();
            result.put("by", by == null ? JSObject.NULL : by);
        }
        call.resolve(result);
    }
}
