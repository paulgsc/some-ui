package dev.paulgsc.someui;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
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
 * A permission with no row in www's table gets no code here: a row that
 * needs a new question or screen adds it with the row.
 *
 * The aliases are www's PhoneAsk, and the screens its PhoneScreen
 * (lib/phone-permissions/table.ts); a row added there that needs a new one
 * adds it here.
 *
 * - read({keys}) answers {readings, phone}: "on" or "off" per key, in
 *   order, and the phone's name (the one the person sees in Android's About
 *   phone, else its model), since what is on differs from phone to phone. A
 *   key is {by: "ask", ask}.
 * - ask({ask}) answers {answer}: "granted", "denied" (the person said no
 *   to the question), or "blocked" when Android showed no question: it was
 *   refused for good earlier, or, for notifications before Android 13, there
 *   is no question to show. Android gives no direct sign of either, so a no
 *   counts as blocked only when the app has asked before and Android offered
 *   no reason to ask, before the question or after it.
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
        Activity activity = getActivity();
        call.getData().put("rationaleBefore", ActivityCompat.shouldShowRequestPermissionRationale(activity, manifestName(alias)));
        call.getData().put("askedBefore", asked().getBoolean(alias, false));
        asked().edit().putBoolean(alias, true).apply();
        requestPermissionForAlias(alias, call, "answered");
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        String alias = call.getString("ask");
        if (isOn(alias)) {
            answer(call, "granted");
            return;
        }
        boolean rationaleAfter = ActivityCompat.shouldShowRequestPermissionRationale(getActivity(), manifestName(alias));
        boolean showedNone = call.getBoolean("askedBefore", false) && !call.getBoolean("rationaleBefore", false) && !rationaleAfter;
        answer(call, showedNone ? "blocked" : "denied");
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
        } else {
            call.reject("Unknown screen " + screen, "BAD_SCREEN");
            return;
        }
        try {
            getActivity().startActivity(intent);
        } catch (ActivityNotFoundException e) {
            call.reject("No such screen", "NO_SCREEN", e);
            return;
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

    private static String manifestName(String alias) {
        return MICROPHONE.equals(alias) ? Manifest.permission.RECORD_AUDIO : Manifest.permission.POST_NOTIFICATIONS;
    }

    /** Which questions the app has asked, so a no can be told from no question. */
    private SharedPreferences asked() {
        return getContext().getSharedPreferences("some-ui.permissions-asked", Context.MODE_PRIVATE);
    }

    private static void answer(PluginCall call, String answer) {
        JSObject result = new JSObject();
        result.put("answer", answer);
        call.resolve(result);
    }
}
