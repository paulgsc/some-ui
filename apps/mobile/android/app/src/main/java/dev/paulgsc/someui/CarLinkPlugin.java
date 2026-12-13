package dev.paulgsc.someui;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The car's Bluetooth (#3907, C2240, C2242; www's lib/car-link): the one
 * paired device the owner chose, whose connects and disconnects tell Clock
 * they are in their car. No location, no scan: only the devices the phone is
 * already paired with, and the connection of the one chosen.
 *
 * - paired: the paired devices, by name. On Android 12 and later it first
 *   asks for "nearby devices" (BLUETOOTH_CONNECT), the only permission this
 *   asks for, and only here, when the owner taps to choose. Rejects
 *   "DENIED" when refused, "NO_BLUETOOTH" on a phone without it,
 *   "BLUETOOTH_OFF" while it is off.
 * - chosen / choose: the device kept, or none. Choosing enables
 *   CarLinkReceiver; choosing none disables it and drops the queue and what
 *   it knew, so nothing is heard or stored. The app reads the queue first.
 *   Choosing the same device again changes nothing.
 * - read: the stretches ended since the last drain, and since when the
 *   one under way is open, or null. One opened before the phone restarted,
 *   or with "Nearby devices" taken back, ends with its end unknown. For an
 *   audio device, its audio and call profiles are asked whether it is
 *   connected now: both saying not (past a grace for them to come up) ends
 *   what is open unknown, and within the grace answers `lookAgainMs`, when
 *   the app should read again; one saying connected opens one now.
 * - drained: drops the stretches ended at or before `through`, once the
 *   app kept them.
 * - "edge": sent while the app runs, whenever the receiver changes one.
 */
@CapacitorPlugin(
    name = "CarLink",
    permissions = @Permission(alias = CarLinkPlugin.NEARBY, strings = { Manifest.permission.BLUETOOTH_CONNECT })
)
public class CarLinkPlugin extends Plugin {

    static final String NEARBY = "nearby";
    static final String KEY_CHOSEN = "chosen";
    static final String KEY_NAME = "name";
    static final String KEY_OPEN = "open";
    static final String KEY_OPEN_BOOT = "openBoot";
    static final String KEY_ENDED = "ended";
    /** Bumped by every write of the stretches, so a look can tell one landed meanwhile. */
    static final String KEY_VERSION = "version";
    /** When the receiver last heard a disconnect: the profiles may still say connected for a moment after. */
    static final String KEY_LAST_OFF = "lastOff";
    /** Every write of the queue holds this: the receiver's and the drain's. */
    static final Object LOCK = new Object();
    /** How long the audio and call profiles get to answer whether the device is connected. */
    private static final long PROFILE_WAIT_MS = 2_000;
    /**
     * How long after a connect the profiles may still say it isn't: they come
     * up a few seconds after the connection itself.
     */
    private static final long PROFILE_GRACE_MS = 2 * 60_000;
    /** How long after a disconnect the profiles' "connected" opens nothing. */
    private static final long AFTER_OFF_MS = 60_000;

    private static volatile WeakReference<CarLinkPlugin> running = new WeakReference<>(null);

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("car_link", Context.MODE_PRIVATE);
    }

    /** The phone's boot count, so a connection noted before a restart isn't taken as still on. */
    static int bootCount(Context context) {
        return Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
    }

    /** What the phone holds now. Hold LOCK. */
    static CarEdges.Held held(SharedPreferences prefs) {
        return new CarEdges.Held(prefs.getLong(KEY_OPEN, -1), prefs.getString(KEY_ENDED, ""));
    }

    /** Writes what the phone holds, `boot` the boot an opened stretch began in. Hold LOCK. */
    static void hold(SharedPreferences prefs, CarEdges.Held held, int boot) {
        SharedPreferences.Editor edit = prefs.edit()
            .putString(KEY_ENDED, held.ended)
            .putInt(KEY_VERSION, prefs.getInt(KEY_VERSION, 0) + 1);
        if (held.open < 0) {
            edit.remove(KEY_OPEN).remove(KEY_OPEN_BOOT);
        } else {
            edit.putLong(KEY_OPEN, held.open);
            if (held.open != prefs.getLong(KEY_OPEN, -1)) edit.putInt(KEY_OPEN_BOOT, boot);
        }
        edit.apply();
    }

    /** The receiver changed the stretches: tell the app, if it runs. */
    static void heard() {
        CarLinkPlugin plugin = running.get();
        if (plugin != null) plugin.notifyListeners("edge", new JSObject());
    }

    @Override
    public void load() {
        running = new WeakReference<>(this);
    }

    private boolean mayConnect() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || getPermissionState(NEARBY) == PermissionState.GRANTED;
    }

    private BluetoothAdapter adapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager == null ? null : manager.getAdapter();
    }

    @PluginMethod
    public void paired(PluginCall call) {
        if (adapter() == null) {
            call.reject("This phone has no Bluetooth", "NO_BLUETOOTH");
            return;
        }
        if (!mayConnect()) {
            requestPermissionForAlias(NEARBY, call, "nearbyAnswered");
            return;
        }
        listPaired(call);
    }

    @PermissionCallback
    private void nearbyAnswered(PluginCall call) {
        if (mayConnect()) listPaired(call);
        else call.reject("Nearby devices was refused", "DENIED");
    }

    private void listPaired(PluginCall call) {
        BluetoothAdapter adapter = adapter();
        if (adapter == null) {
            call.reject("This phone has no Bluetooth", "NO_BLUETOOTH");
            return;
        }
        // Off, the phone lists no paired devices at all.
        if (!adapter.isEnabled()) {
            call.reject("Bluetooth is off", "BLUETOOTH_OFF");
            return;
        }
        JSArray devices = new JSArray();
        try {
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            if (bonded != null) {
                for (BluetoothDevice device : bonded) {
                    // Classic devices only: a car's radio adapter is one; a
                    // watch or tag that pairs over low energy alone is not.
                    if (device.getType() == BluetoothDevice.DEVICE_TYPE_LE) continue;
                    String name = device.getName();
                    devices.put(new JSObject().put("id", device.getAddress()).put("name", name == null ? "" : name));
                }
            }
        } catch (SecurityException e) {
            call.reject("Nearby devices was refused", "DENIED");
            return;
        }
        call.resolve(new JSObject().put("devices", devices));
    }

    @PluginMethod
    public void chosen(PluginCall call) {
        SharedPreferences prefs = prefs(getContext());
        String id = prefs.getString(KEY_CHOSEN, null);
        JSObject out = new JSObject();
        if (id == null) {
            out.put("device", JSObject.NULL);
        } else {
            out.put("device", new JSObject().put("id", id).put("name", prefs.getString(KEY_NAME, "")));
        }
        call.resolve(out);
    }

    @PluginMethod
    public void choose(PluginCall call) {
        JSObject device = call.getObject("device");
        String id = device == null ? null : device.getString("id");
        boolean choosing = id != null && !id.isEmpty();
        if (choosing && !mayConnect()) {
            call.reject("Nearby devices was refused", "DENIED");
            return;
        }
        synchronized (LOCK) {
            SharedPreferences prefs = prefs(getContext());
            // The same device again: what was heard of it stays.
            if (choosing && id.equals(prefs.getString(KEY_CHOSEN, null))) {
                call.resolve();
                return;
            }
            // Cleared, with the version moved on, so a look in flight writes nothing.
            SharedPreferences.Editor edit = prefs.edit().clear().putInt(KEY_VERSION, prefs.getInt(KEY_VERSION, 0) + 1);
            if (choosing) {
                String name = device.getString("name");
                edit.putString(KEY_CHOSEN, id).putString(KEY_NAME, name == null ? "" : name);
            }
            edit.commit();
        }
        getContext().getPackageManager().setComponentEnabledSetting(
            new ComponentName(getContext(), CarLinkReceiver.class),
            choosing ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP
        );
        call.resolve();
    }

    @PluginMethod
    public void read(PluginCall call) {
        SharedPreferences prefs = prefs(getContext());
        String id = prefs.getString(KEY_CHOSEN, null);
        if (id == null) {
            call.resolve(answer(new CarEdges.Held(-1, "")));
            return;
        }
        final CarEdges.Held read;
        final int version;
        synchronized (LOCK) {
            CarEdges.Held held = held(prefs);
            // Opened before the phone restarted, or with "Nearby devices" taken
            // back (Android then sends no disconnect): it may have ended unheard.
            boolean unheard = !mayConnect() || prefs.getInt(KEY_OPEN_BOOT, -2) != bootCount(getContext());
            if (held.open >= 0 && unheard) {
                held = CarEdges.unheard(held, System.currentTimeMillis());
                hold(prefs, held, -1);
            }
            read = held;
            version = prefs.getInt(KEY_VERSION, 0);
        }
        if (!audio(id)) {
            // Any other device is sensed by its connects and disconnects alone.
            call.resolve(answer(read));
            return;
        }
        // An audio device's profiles say whether it is connected now: a
        // disconnect the receiver missed (the app force-stopped) ends the
        // open stretch, and a connection it never heard (chosen in the car,
        // connected before the phone was unlocked) opens one now.
        connectedNow(id, said -> {
            CarEdges.Held looked = read;
            long again = -1;
            synchronized (LOCK) {
                // A stretch changed meanwhile says more than this look; the app
                // hears of it and reads again.
                if (prefs.getInt(KEY_VERSION, 0) == version) {
                    long now = System.currentTimeMillis();
                    boolean afterOff = now - prefs.getLong(KEY_LAST_OFF, 0) < AFTER_OFF_MS;
                    if (said == Said.CONNECTED && read.open < 0 && !afterOff) {
                        looked = new CarEdges.Held(now, read.ended);
                    } else if (said == Said.NOT_CONNECTED && read.open >= 0) {
                        if (now - read.open > PROFILE_GRACE_MS) {
                            looked = CarEdges.unheard(read, now);
                        } else {
                            // Within the grace the profiles may not be up yet: ask
                            // the app to look again once it has passed.
                            again = read.open + PROFILE_GRACE_MS - now + 1_000;
                        }
                    }
                    if (looked != read) hold(prefs, looked, bootCount(getContext()));
                }
            }
            JSObject out = answer(looked);
            out.put("lookAgainMs", again < 0 ? JSObject.NULL : again);
            call.resolve(out);
        });
    }

    private static JSObject answer(CarEdges.Held held) {
        JSArray ended = new JSArray();
        for (CarEdges.Stretch s : CarEdges.parse(held.ended)) {
            ended.put(new JSObject().put("from", s.from).put("until", s.until).put("unknown", s.unknown));
        }
        return new JSObject().put("ended", ended).put("open", held.open < 0 ? JSObject.NULL : held.open);
    }

    /**
     * Whether the device is an audio one (a car's radio adapter, a
     * headset), whose audio and call profiles can say it is connected. Any
     * other is sensed by its connects and disconnects alone.
     */
    private boolean audio(String id) {
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !mayConnect()) return false;
        try {
            BluetoothClass type = adapter.getRemoteDevice(id).getBluetoothClass();
            return type != null && type.getMajorDeviceClass() == BluetoothClass.Device.Major.AUDIO_VIDEO;
        } catch (IllegalArgumentException | SecurityException e) {
            return false;
        }
    }

    @PluginMethod
    public void drained(PluginCall call) {
        Long through = call.getLong("through");
        if (through == null) {
            call.reject("No through", "BAD_ARGUMENT");
            return;
        }
        synchronized (LOCK) {
            SharedPreferences prefs = prefs(getContext());
            CarEdges.Held held = held(prefs);
            hold(prefs, new CarEdges.Held(held.open, CarEdges.dropThrough(held.ended, through)), prefs.getInt(KEY_OPEN_BOOT, -1));
        }
        call.resolve();
    }

    /** What the profiles said: connected, not connected, or nothing in time (unknown). */
    private enum Said { CONNECTED, NOT_CONNECTED, UNKNOWN }

    private interface Answer {
        void said(Said said);
    }

    /**
     * Whether the device is connected now, by the phone's audio (A2DP) and
     * call (headset) profiles. Not connected only when both answered so in
     * time; a profile that didn't answer leaves it unknown.
     */
    private void connectedNow(String id, Answer answer) {
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !mayConnect()) {
            answer.said(Said.UNKNOWN);
            return;
        }
        final BluetoothDevice device;
        try {
            device = adapter.getRemoteDevice(id);
        } catch (IllegalArgumentException e) {
            answer.said(Said.UNKNOWN);
            return;
        }
        int[] profiles = { BluetoothProfile.A2DP, BluetoothProfile.HEADSET };
        AtomicInteger left = new AtomicInteger(profiles.length);
        // [0]: one said connected; [1]: how many said not connected; [2]: answered already.
        int[] heard = { 0, 0, 0 };
        Handler main = new Handler(Looper.getMainLooper());
        Runnable done = () -> {
            if (heard[2] != 0) return;
            heard[2] = 1;
            answer.said(heard[0] > 0 ? Said.CONNECTED : heard[1] == profiles.length ? Said.NOT_CONNECTED : Said.UNKNOWN);
        };
        main.postDelayed(done, PROFILE_WAIT_MS);
        for (int profile : profiles) {
            boolean asked = adapter.getProfileProxy(getContext(), new BluetoothProfile.ServiceListener() {
                @Override
                public void onServiceConnected(int which, BluetoothProfile proxy) {
                    try {
                        if (proxy.getConnectionState(device) == BluetoothProfile.STATE_CONNECTED) heard[0] += 1;
                        else heard[1] += 1;
                    } catch (SecurityException e) {
                        // Not allowed to ask: this profile says nothing.
                    } finally {
                        adapter.closeProfileProxy(which, proxy);
                    }
                    if (left.decrementAndGet() == 0) main.post(done);
                }

                @Override
                public void onServiceDisconnected(int which) {}
            }, profile);
            if (!asked && left.decrementAndGet() == 0) main.post(done);
        }
    }
}
