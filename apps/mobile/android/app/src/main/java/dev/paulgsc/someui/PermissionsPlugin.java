package dev.paulgsc.someui;

import android.Manifest;
import android.app.AppOpsManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.provider.Settings;
import android.util.Log;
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
import java.util.HashMap;
import java.util.Map;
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
 *   key is {by: "ask", ask}, or {by: "special", special} for a special
 *   access Android never asks about (usage access).
 * - ask({ask}) answers {answer}: "granted"; "denied", when Android would
 *   ask again; "blocked", when it gives no sign it would (the person said
 *   no for good, here or anywhere else in the app, or dismissed the
 *   question: Android tells these apart to no app), so the page offers its
 *   settings screen rather than guessing; or "settings-only", for
 *   notifications before Android 13, which have no question at all.
 * - open({screen}) starts the screen and resolves once it is started.
 *
 * An ask always settles (CBT1, #3959). Android's answer arrives through
 * Capacitor's queue of permission calls, which hands back whichever call
 * it saved first, so this keeps the one call it is waiting on itself
 * (AskWatch, as ListenPlugin keeps `asking`) and answers that one. If Android puts no
 * question up (the app never goes behind it within QUESTION_MS), or the
 * question closes and no answer follows within ANSWER_MS, the ask is
 * rejected with NO_QUESTION or NO_ANSWER rather than left waiting; if
 * Android refuses it at once because an earlier question is still out, it
 * is rejected with STILL_ASKING; a failure reading the answer is rejected
 * too, never only printed. Each step
 * is one line under NativeLogPlugin's tag: adb logcat -s SomeUI.
 *
 * An ask that ends without an answer while Android holds the permission is
 * answered "granted" (CBT2, #4014; AskEnding). Whether a permission is on
 * is `isOn`: notifications by whether they are enabled, Nearby devices
 * before Android 12 always (no question there), and the rest by Capacitor's
 * getPermissionState, which is Android's own checkSelfPermission
 * (Bridge.getPermissionStates); the failure log names both readings.
 */
@CapacitorPlugin(
    name = "Permissions",
    permissions = {
        @Permission(alias = PermissionsPlugin.MICROPHONE, strings = { Manifest.permission.RECORD_AUDIO }),
        @Permission(alias = PermissionsPlugin.NOTIFICATIONS, strings = { Manifest.permission.POST_NOTIFICATIONS }),
        @Permission(alias = PermissionsPlugin.NEARBY, strings = { Manifest.permission.BLUETOOTH_CONNECT })
    }
)
public class PermissionsPlugin extends Plugin {

    static final String MICROPHONE = "microphone";
    static final String NOTIFICATIONS = "notifications";
    /** The car's Bluetooth (#3907): its paired devices and their connections. */
    static final String NEARBY = "nearby";
    /** Usage access (C2256): a special access, read here, turned on only in its screen. */
    static final String USAGE = "usage";

    /** How long Android has to put its question up before the ask is called lost. */
    static final long QUESTION_MS = 5_000;
    /** How long after the question closes Android has to hand back its answer. */
    static final long ANSWER_MS = 3_000;

    private final Handler main = new Handler(Looper.getMainLooper());

    /** The ask waiting on Android, if any: one at a time, as Android asks. */
    private final AskWatch<PluginCall> watch = new AskWatch<>();

    /** Each alias's manifest permission: what www's PhoneAsk may name. */
    private static final Map<String, String> MANIFEST_NAMES = new HashMap<>();

    static {
        MANIFEST_NAMES.put(MICROPHONE, Manifest.permission.RECORD_AUDIO);
        MANIFEST_NAMES.put(NOTIFICATIONS, Manifest.permission.POST_NOTIFICATIONS);
        MANIFEST_NAMES.put(NEARBY, Manifest.permission.BLUETOOTH_CONNECT);
    }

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
                } else if ("special".equals(by) && USAGE.equals(key.optString("special"))) {
                    on = usageOn(getContext());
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
        if (!MANIFEST_NAMES.containsKey(alias)) {
            call.reject("Unknown ask " + alias, "BAD_ASK");
            return;
        }
        if (isOn(alias)) {
            answer(call, "granted");
            return;
        }
        // Notifications have no question before Android 13, nor once granted
        // and then switched off in settings: only their screen turns them on.
        if (NOTIFICATIONS.equals(alias)
            && (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || getPermissionState(NOTIFICATIONS) == PermissionState.GRANTED)) {
            answer(call, "settings-only");
            return;
        }
        // An earlier question's answer is still due (its ask was given up
        // on, or let go of): a new launch now could be handed that answer.
        if (!watch.mayLaunch()) {
            fail(call, AskEnding.Ending.STILL_ASKING, "An earlier question's answer is still due", null);
            return;
        }
        watch.begin(call);
        Log.i(NativeLogPlugin.TAG, "permission ask: " + alias);
        watch.launching();
        try {
            requestPermissionForAlias(alias, call, "answered");
        } catch (RuntimeException e) {
            watch.unlaunched();
            if (watch.drop(call)) fail(call, AskEnding.Ending.ASK_FAILED, "Asking Android failed", e);
            return;
        } finally {
            watch.launched();
        }
        main.postDelayed(() -> {
            if (watch.unshown(call)) fail(call, AskEnding.Ending.NO_QUESTION, "Android put no question up", null);
        }, QUESTION_MS);
    }

    /**
     * The activity is going: its timers go with it, and an ask still waiting
     * is told so rather than left to the page's deadline.
     */
    @Override
    protected void handleOnDestroy() {
        main.removeCallbacksAndMessages(null);
        PluginCall call = watch.closed();
        if (call != null) fail(call, AskEnding.Ending.CLOSED, "The app closed while Android was asking", null);
    }

    @Override
    protected void handleOnPause() {
        watch.paused();
    }

    /** Back from Android's question: its answer is due now. */
    @Override
    protected void handleOnResume() {
        PluginCall call = watch.waiting();
        int mark = watch.resumed();
        if (call == null || mark < 0) return;
        main.postDelayed(() -> {
            if (watch.unanswered(call, mark)) fail(call, AskEnding.Ending.NO_ANSWER, "Android closed its question with no answer", null);
        }, ANSWER_MS);
    }

    /**
     * Android's answer. Capacitor passes the call it saved first, which is
     * not always the one waiting (an ask let go of before Android answered
     * stays first in its queue), so this answers the watched one instead.
     */
    @PermissionCallback
    private void answered(PluginCall saved) {
        boolean refusal = watch.isRefusal();
        PluginCall call = watch.heard();
        if (call == null) return;
        // An answer inside the launch itself is Android refusing a second
        // question while an earlier one is still out ("only one set at a
        // time"), with nothing answered. That earlier question may be about
        // another permission, and its answer is not this ask's: say at once
        // that Android is still asking (C2402).
        if (refusal) {
            fail(call, AskEnding.Ending.STILL_ASKING, "Android is still asking an earlier question", null);
            return;
        }
        try {
            String alias = call.getString("ask");
            if (isOn(alias)) {
                answer(call, "granted");
                return;
            }
            boolean asksAgain = ActivityCompat.shouldShowRequestPermissionRationale(getActivity(), MANIFEST_NAMES.get(alias));
            Log.i(NativeLogPlugin.TAG, "permission ask: " + alias + (asksAgain ? " denied" : " blocked"));
            answer(call, asksAgain ? "denied" : "blocked");
        } catch (RuntimeException e) {
            fail(call, AskEnding.Ending.ANSWER_FAILED, "Reading Android's answer failed", e);
        }
    }

    /**
     * The permission, and what Android says of it to this app as it runs
     * now, for the failure log's parenthesis (#3959): which Android user and
     * which virtual device the app runs on (Android 14+ keeps some grants per
     * device, and a second copy of the app in another profile has its own),
     * and whether Android counts it held. Settings can show it allowed for
     * one of these while the app runs as another.
     */
    private String where(String alias) {
        String permission = MANIFEST_NAMES.get(alias);
        Context context = getContext();
        StringBuilder said = new StringBuilder(String.valueOf(alias));
        try {
            said.append("; user ").append(Process.myUid() / 100000);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                said.append(", device ").append(context.getDeviceId());
            }
            if (permission != null) {
                boolean held = context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
                said.append(", held ").append(held ? "yes" : "no");
                // Capacitor's own reading beside Android's (#4014), so a log
                // shows whether the two ever disagree.
                PermissionState state = getPermissionState(alias);
                said.append(", state ").append(state == null ? "none" : state.toString());
            }
        } catch (RuntimeException e) {
            said.append("; unreadable");
        }
        return said.toString();
    }

    /**
     * Ends `call`, which no longer waits, without Android's answer: "granted"
     * when Android holds the permission by now (CBT2, #4014: Android puts up
     * no question for a permission it already holds, so an ask for one can
     * end this way), and otherwise rejected with `ending`'s code; either way
     * with a line in the app's native log.
     */
    private void fail(PluginCall call, AskEnding.Ending ending, String message, Exception cause) {
        String alias = call.getString("ask");
        String said = message + " (" + where(alias) + ")";
        AskEnding.settle(
            ending,
            () -> isOn(alias),
            new AskEnding.Outcome() {
                @Override
                public void granted() {
                    // A warning, not news: the ask still ended without
                    // Android's answer, and a launch whose answer never came
                    // stays out.
                    Log.w(NativeLogPlugin.TAG, "permission ask: " + ending + " but held, granted " + said);
                    answer(call, "granted");
                }

                @Override
                public void rejected(String code) {
                    Log.e(NativeLogPlugin.TAG, "permission ask: " + code + " " + said, cause);
                    call.reject(said, code, cause);
                }
            }
        );
    }

    @PluginMethod
    public void open(PluginCall call) {
        String screen = call.getString("screen");
        Context context = getContext();
        Uri app = Uri.fromParts("package", context.getPackageName(), null);
        Intent intent;
        if ("app-details".equals(screen)) {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app);
        } else if ("usage-access".equals(screen)) {
            // Straight to this app's switch where Android allows it (10 and
            // later take the package); the list of apps otherwise.
            intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) intent.setData(app);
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
        } catch (ActivityNotFoundException atThisApp) {
            if (!"usage-access".equals(screen) || intent.getData() == null) {
                call.reject("No such screen", "NO_SCREEN", atThisApp);
                return;
            }
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS));
            } catch (ActivityNotFoundException e) {
                call.reject("No such screen", "NO_SCREEN", e);
                return;
            }
        }
        call.resolve();
    }

    private boolean isOn(String alias) {
        if (NOTIFICATIONS.equals(alias)) {
            return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
        }
        // Before Android 12 there is no question: the install-time BLUETOOTH
        // (maxSdkVersion 30) does the same.
        if (NEARBY.equals(alias) && Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        return getPermissionState(alias) == PermissionState.GRANTED;
    }

    /**
     * Whether usage access is on for this app: its app op allowed, or left
     * at the default with the permission granted (which is what the default
     * means for this op).
     */
    static boolean usageOn(Context context) {
        AppOpsManager ops = context.getSystemService(AppOpsManager.class);
        if (ops == null) return false;
        int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName())
            : ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName());
        if (mode == AppOpsManager.MODE_DEFAULT) {
            return context.checkSelfPermission(Manifest.permission.PACKAGE_USAGE_STATS) == PackageManager.PERMISSION_GRANTED;
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    /** The name the person gave the phone (About phone), else its model. */
    private String phoneName() {
        String named = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1
            ? Settings.Global.getString(getContext().getContentResolver(), Settings.Global.DEVICE_NAME)
            : null;
        return named != null && !named.trim().isEmpty() ? named.trim() : Build.MODEL;
    }

    private static void answer(PluginCall call, String answer) {
        JSObject result = new JSObject();
        result.put("answer", answer);
        call.resolve(result);
    }
}
