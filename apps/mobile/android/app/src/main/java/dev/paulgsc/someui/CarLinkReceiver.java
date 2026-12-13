package dev.paulgsc.someui;

import android.bluetooth.BluetoothDevice;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

/**
 * Hears the chosen car Bluetooth connect and disconnect, even while the app
 * is closed (#3907, C2242). Android still wakes a manifest receiver for
 * BluetoothDevice.ACTION_ACL_CONNECTED and ACTION_ACL_DISCONNECTED (they are
 * on its list of implicit broadcasts exempt from the Android 8 limits), but
 * not once the app is force-stopped, until it is opened again.
 *
 * It does one small thing and returns: when the edge is the chosen
 * device's, it opens or ends the phone's stretch (CarEdges) and tells a
 * running app. The receiver is disabled in the
 * manifest and enabled only while a device is chosen (CarLinkPlugin.choose),
 * and even if woken with none chosen it stores nothing.
 */
public class CarLinkReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        boolean on = BluetoothDevice.ACTION_ACL_CONNECTED.equals(action);
        if (!on && !BluetoothDevice.ACTION_ACL_DISCONNECTED.equals(action)) return;
        BluetoothDevice device = deviceOf(intent);
        if (device == null) return;
        SharedPreferences prefs = CarLinkPlugin.prefs(context);
        String chosen = prefs.getString(CarLinkPlugin.KEY_CHOSEN, null);
        String address;
        try {
            address = device.getAddress();
        } catch (SecurityException e) {
            return;
        }
        if (!CarEdges.ours(chosen, address)) return;
        // A car with both classic and low-energy links connects on each: the
        // classic link is the radio's, and the low-energy one would end it early.
        if (intent.getIntExtra(BluetoothDevice.EXTRA_TRANSPORT, BluetoothDevice.TRANSPORT_AUTO) == BluetoothDevice.TRANSPORT_LE) return;
        long at = System.currentTimeMillis();
        int boot = CarLinkPlugin.bootCount(context);
        // The plugin reads and drains on its own thread.
        synchronized (CarLinkPlugin.LOCK) {
            CarEdges.Held held = CarLinkPlugin.held(prefs);
            // Opened before the phone restarted: it ended unheard, so this
            // disconnect is not its end.
            if (held.open >= 0 && prefs.getInt(CarLinkPlugin.KEY_OPEN_BOOT, -2) != boot) {
                held = new CarEdges.Held(-1, held.ended);
            }
            CarEdges.Held next = on ? CarEdges.connect(held, at) : CarEdges.disconnect(held, at);
            CarLinkPlugin.hold(prefs, next, on ? boot : -1);
            if (!on) prefs.edit().putLong(CarLinkPlugin.KEY_LAST_OFF, at).apply();
        }
        CarLinkPlugin.heard();
    }

    @SuppressWarnings("deprecation")
    private static BluetoothDevice deviceOf(Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice.class);
        }
        return intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
    }
}
