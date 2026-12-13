package dev.paulgsc.someui;

import android.Manifest;
import android.app.AppOpsManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Settings › Permissions (www's lib/phone-permissions, #3908): reads whether
 * each permission the app can ask for is on, asks for one, and opens
 * Android's own screen for one, straight to this app's page.
 *
 * The aliases are www's PhoneAsk, and the screens its PhoneScreen
 * (lib/phone-permissions/table.ts); a row added there that needs a new one
 * adds it here.
 *
 * - read({keys}) answers {readings, phone}: "on" or "off" per key, in
 *   order, and the phone's name (the one the person sees in Android's About
 *   phone, else its model), since what is on differs from phone to phone. A
 *   key is {by: "ask", ask} or {by: "special", check}.
 * - ask({ask}) answers {answer}: "granted", "denied", or "blocked" when
 *   Android will not show its question (the person said no for good, or,
 *   for notifications before Android 13, there is no question to show).
 * - open({screen}) starts the screen and resolves once it is started.
 */
@CapacitorPlugin(
    name = "Permissions",
    permissions = {
        @Permission(alias = PermissionsPlugin.MICROPHONE, strings = { Manifest.permission.RECORD_AUDIO }),
        @Permission(alias = PermissionsPlugin.NOTIFICATIONS, strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class PermissionsPlugin extends Plugin {

    static final String MICROPHONE = "microphone";
    static final String NOTIFICATIONS = "notifications";

    @PluginMethod
    public void read(PluginCall call) {
        JSArray keys = call.getArray("keys");
        if (keys == null) {
            call.reject("No keys", "BAD_KEYS");
            return;
        }
        JSArray readings = new JSArray();
        try {
            for (int i = 0; i < keys.length(); i++) {
                JSONObject key = keys.getJSONObject(i);
                String by = key.optString("by");
                boolean on;
                if ("ask".equals(by)) {
                    on = isOn(key.optString("ask"));
                } else if ("special".equals(by) && "usage-access".equals(key.optString("check"))) {
                    on = hasUsageAccess();
                } else {
                    call.reject("Unknown key " + key, "BAD_KEYS");
                    return;
                }
                readings.put(on ? "on" : "off");
            }
        } catch (JSONException e) {
            call.reject("Unreadable keys", "BAD_KEYS", e);
            return;
        }
        JSObject result = new JSObject();
        result.put("readings", readings);
        result.put("phone", phoneName());
        call.resolve(result);
    }

    @PluginMethod
    public void ask(PluginCall call) {
        String alias = call.getString("ask");
        if (!MICROPHONE.equals(alias) && !NOTIFICATIONS.equals(alias)) {
            call.reject("Unknown ask " + alias, "BAD_ASK");
            return;
        }
        if (isOn(alias)) {
            answer(call, "granted");
            return;
        }
        // Before Android 13 notifications are not asked for: only their screen turns them on.
        if (NOTIFICATIONS.equals(alias) && Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            answer(call, "blocked");
            return;
        }
        requestPermissionForAlias(alias, call, "answered");
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        String alias = call.getString("ask");
        if (isOn(alias)) {
            answer(call, "granted");
            return;
        }
        // No rationale after a no: Android will not ask again.
        String permission = MICROPHONE.equals(alias) ? Manifest.permission.RECORD_AUDIO : Manifest.permission.POST_NOTIFICATIONS;
        boolean askable = ActivityCompat.shouldShowRequestPermissionRationale(getActivity(), permission);
        answer(call, askable ? "denied" : "blocked");
    }

    @PluginMethod
    public void open(PluginCall call) {
        String screen = call.getString("screen");
        Context context = getContext();
        Uri app = Uri.fromParts("package", context.getPackageName(), null);
        Intent intent;
        if ("app-details".equals(screen)) {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app);
        } else if ("app-notifications".equals(screen)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app);
            }
        } else if ("usage-access".equals(screen)) {
            // With the package, Android 10 and later open this app's own switch.
            intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, app);
        } else {
            call.reject("Unknown screen " + screen, "BAD_SCREEN");
            return;
        }
        try {
            getActivity().startActivity(intent);
        } catch (ActivityNotFoundException e) {
            if (!"usage-access".equals(screen)) {
                call.reject("No such screen", "NO_SCREEN", e);
                return;
            }
            // Some phones take the list without a package.
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS));
            } catch (ActivityNotFoundException again) {
                call.reject("No such screen", "NO_SCREEN", again);
                return;
            }
        }
        call.resolve();
    }

    private boolean isOn(String alias) {
        if (NOTIFICATIONS.equals(alias)) {
            return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
        }
        return getPermissionState(alias) == PermissionState.GRANTED;
    }

    /** The name the person gave the phone (About phone), else its model. */
    private String phoneName() {
        String named = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1
            ? Settings.Global.getString(getContext().getContentResolver(), Settings.Global.DEVICE_NAME)
            : null;
        return named != null && !named.trim().isEmpty() ? named.trim() : Build.MODEL;
    }

    private boolean hasUsageAccess() {
        AppOpsManager ops = (AppOpsManager) getContext().getSystemService(Context.APP_OPS_SERVICE);
        if (ops == null) return false;
        int mode;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            mode = ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), getContext().getPackageName());
        } else {
            mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), getContext().getPackageName());
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    private static void answer(PluginCall call, String answer) {
        JSObject result = new JSObject();
        result.put("answer", answer);
        call.resolve(result);
    }
}
