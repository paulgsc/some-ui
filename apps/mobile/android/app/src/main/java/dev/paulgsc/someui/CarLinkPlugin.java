package dev.paulgsc.someui;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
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
 * - read: the edges queued since the last drain, and since when the chosen
 *   device is connected now, or null. Whether it is connected is asked of
 *   the phone's audio and call profiles each time; since when is the
 *   connect the receiver noted in this boot, or now for a device chosen
 *   while already connected.
 * - drained: drops the edges at or before `through`, once the app kept them.
 * - "edge": sent while the app runs, whenever the receiver queues one.
 */
@CapacitorPlugin(
    name = "CarLink",
    permissions = @Permission(alias = CarLinkPlugin.NEARBY, strings = { Manifest.permission.BLUETOOTH_CONNECT })
)
public class CarLinkPlugin extends Plugin {

    static final String NEARBY = "nearby";
    static final String KEY_CHOSEN = "chosen";
    static final String KEY_NAME = "name";
    static final String KEY_QUEUE = "queue";
    static final String KEY_SINCE = "since";
    static final String KEY_SINCE_BOOT = "sinceBoot";
    /** Every write of the queue holds this: the receiver's and the drain's. */
    static final Object LOCK = new Object();
    /** How long the audio and call profiles get to answer whether the device is connected. */
    private static final long PROFILE_WAIT_MS = 2_000;

    private static volatile WeakReference<CarLinkPlugin> running = new WeakReference<>(null);

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("car_link", Context.MODE_PRIVATE);
    }

    /** The phone's boot count, so a connection noted before a restart isn't taken as still on. */
    static int bootCount(Context context) {
        return Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
    }

    /** The receiver queued an edge: tell the app, if it runs. */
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
            SharedPreferences.Editor edit = prefs.edit().clear();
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
            call.resolve(new JSObject().put("edges", new JSArray()).put("since", JSObject.NULL));
            return;
        }
        JSArray edges = new JSArray();
        String queue;
        synchronized (LOCK) {
            queue = prefs.getString(KEY_QUEUE, "");
            for (CarEdges.Edge edge : CarEdges.parse(queue)) {
                edges.put(new JSObject().put("on", edge.on).put("at", edge.at));
            }
        }
        // Whether it is connected is always asked of the phone: a disconnect
        // the receiver missed (the app force-stopped, the permission taken
        // back) must not leave the car sensed. What the receiver noted is
        // only when it connected.
        connectedNow(id, connected -> {
            Object since = JSObject.NULL;
            synchronized (LOCK) {
                // An edge queued meanwhile says more than this look: the app
                // hears of it and reads again, so this look changes nothing.
                boolean unchanged = queue.equals(prefs.getString(KEY_QUEUE, ""));
                boolean sameBoot = prefs.getInt(KEY_SINCE_BOOT, -2) == bootCount(getContext());
                long noted = sameBoot ? prefs.getLong(KEY_SINCE, -1) : -1;
                if (connected) {
                    if (noted >= 0) {
                        since = noted;
                    } else if (unchanged) {
                        long now = System.currentTimeMillis();
                        prefs.edit().putLong(KEY_SINCE, now).putInt(KEY_SINCE_BOOT, bootCount(getContext())).apply();
                        since = now;
                    }
                } else if (unchanged) {
                    prefs.edit().remove(KEY_SINCE).remove(KEY_SINCE_BOOT).apply();
                }
            }
            call.resolve(new JSObject().put("edges", edges).put("since", since));
        });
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
            prefs.edit().putString(KEY_QUEUE, CarEdges.dropThrough(prefs.getString(KEY_QUEUE, ""), through)).commit();
        }
        call.resolve();
    }

    private interface Answer {
        void connected(boolean connected);
    }

    /**
     * Whether the device is connected now, by the phone's audio (A2DP) and
     * call (headset) profiles; false when neither says so in time.
     */
    private void connectedNow(String id, Answer answer) {
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !mayConnect()) {
            answer.connected(false);
            return;
        }
        final BluetoothDevice device;
        try {
            device = adapter.getRemoteDevice(id);
        } catch (IllegalArgumentException e) {
            answer.connected(false);
            return;
        }
        int[] profiles = { BluetoothProfile.A2DP, BluetoothProfile.HEADSET };
        AtomicInteger left = new AtomicInteger(profiles.length);
        boolean[] said = { false, false };
        Handler main = new Handler(Looper.getMainLooper());
        Runnable done = () -> {
            if (!said[1]) {
                said[1] = true;
                answer.connected(said[0]);
            }
        };
        main.postDelayed(done, PROFILE_WAIT_MS);
        for (int profile : profiles) {
            boolean asked = adapter.getProfileProxy(getContext(), new BluetoothProfile.ServiceListener() {
                @Override
                public void onServiceConnected(int which, BluetoothProfile proxy) {
                    try {
                        if (proxy.getConnectionState(device) == BluetoothProfile.STATE_CONNECTED) said[0] = true;
                    } catch (SecurityException e) {
                        // Not allowed to ask: not known to be connected.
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
