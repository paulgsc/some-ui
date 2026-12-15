package dev.paulgsc.someui;

import static androidx.test.espresso.web.model.Atoms.castOrDie;
import static androidx.test.espresso.web.model.Atoms.script;
import static androidx.test.espresso.web.sugar.Web.onWebView;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import android.os.SystemClock;
import android.util.Log;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.filters.LargeTest;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;
import java.util.regex.Pattern;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * CBT1 (#3959, #3970) on a real Android: every tap that waits on Android's
 * permission question ends in words, whatever the person answers, and never
 * stays on "Asking…". The host dimension of CBT1's family; the www tests
 * hold the rest.
 *
 * In order, from a fresh grant (apps/mobile/launch/permission-ask.sh revokes
 * Nearby devices and clears its flags first, since revoking mid-test would
 * end the app's process and this test with it):
 *
 * 1. Settings › Permissions › Nearby devices › Turn on, answered Don't
 *    allow: the page says it stays off.
 * 2. Turn on again (Android asks a second time after one no), answered
 *    Allow: the row reads On.
 * 3. Settings › This phone › My car's Bluetooth › Choose: with it allowed
 *    no question shows, and the choice ends on what the phone's Bluetooth
 *    holds (on an emulator, no paired device, or Bluetooth off or absent).
 *
 * `uiautomator dump` shows no WebView text (launch-test.sh), so the page is
 * driven and read with espresso-web, and only Android's own question with
 * UiAutomator. The words below are www's (lib/phone-permissions/words.ts,
 * lib/car-link/words.ts); apps/www's launch-words test holds them to those
 * tables, so a reworded screen fails there, not here on the emulator.
 */
@RunWith(AndroidJUnit4.class)
@LargeTest
public class PermissionAskTest {

    private static final String TAG = "SomeUI";
    /** How long a screen may take to end in words once Android answered. */
    private static final long END_MS = 20_000;
    /** How long Android may take to put its question up. */
    private static final long QUESTION_MS = 15_000;

    static final String ASKING = "Asking Android for “Nearby devices”…";
    static final String DECLINED = "Nearby devices stays off. Tap Turn on again whenever you want it.";
    static final String TURN_ON = "Turn on";
    static final String CHOOSE = "Choose";
    static final String CAR_TITLE = "My car’s Bluetooth";
    /** How a choice ends with Nearby devices allowed, on a phone with nothing paired, or no Bluetooth. */
    static final String[] CAR_ENDS = {
        "This phone isn’t paired with any Bluetooth device.",
        "Bluetooth is off. Turn it on, then choose again.",
        "This phone has no Bluetooth.",
    };

    private static final Pattern ALLOW = Pattern.compile(".*:id/permission_allow_button");
    private static final Pattern DENY = Pattern.compile(".*:id/permission_deny_button");

    @Test
    public void everyAskEndsInWords() {
        try (ActivityScenario<MainActivity> ignored = ActivityScenario.launch(MainActivity.class)) {
            open("/settings/permissions");
            tapNearbyTurnOn();
            answer(DENY);
            String said = until("the declined words", text -> text.contains(DECLINED));
            assertTrue("still asking after Don't allow: " + said, !said.contains(ASKING));

            tapNearbyTurnOn();
            answer(ALLOW);
            until("Nearby devices reading On", text -> "on".equals(nearbyReading()));

            open("/settings/phone");
            tapCarChoose();
            String ended = until("the car's choice ending on its list", text -> endsCar(text));
            assertTrue("still asking after the choice: " + ended, !ended.contains(ASKING));
        }
    }

    private static boolean endsCar(String text) {
        for (String end : CAR_ENDS) {
            if (text.contains(end)) return true;
        }
        return false;
    }

    /** Opens a page of the app's own, whole, as a cold entry to it would. */
    private static void open(String path) {
        Log.i(TAG, "permission ask test: open " + path);
        onWebView().forceJavascriptEnabled();
        // The WebView starts on about:blank; a path assigned there resolves
        // against nothing, so wait for the app's own page first.
        until("the app's page to load", text -> "https:".equals(tryTap("return location.protocol;")));
        String moved = tryTap("location.assign('" + path + "'); return 'tapped';");
        if (!"tapped".equals(moved)) fail("couldn't open " + path);
        SystemClock.sleep(1_000);
        until("the page " + path, text -> text.contains(path.endsWith("permissions") ? TURN_ON : CAR_TITLE));
    }

    /** The page's visible text, or "" while the WebView can't be read (Android's question covers it). */
    private static String pageText() {
        try {
            String text = onWebView().perform(script("return document.body ? document.body.innerText : '';", castOrDie(String.class))).get();
            return text == null ? "" : text;
        } catch (RuntimeException covered) {
            return "";
        }
    }

    /** Nearby devices' reading on the Permissions page, lower-cased: "on", "off", or "" when absent. */
    private static String nearbyReading() {
        try {
            String reading = onWebView().perform(script(
                "var row = document.querySelector('[data-permission=\"nearby\"]');"
                    + "var s = row && row.querySelector('div > span:last-child');"
                    + "return s ? s.textContent.trim().toLowerCase() : '';",
                castOrDie(String.class))).get();
            return reading == null ? "" : reading;
        } catch (RuntimeException covered) {
            return "";
        }
    }

    /** Taps Nearby devices' Turn on once the row offers it, enabled. */
    private static void tapNearbyTurnOn() {
        Log.i(TAG, "permission ask test: tap Turn on");
        until("an enabled Turn on for Nearby devices", text -> "tapped".equals(tryTap(
            "var row = document.querySelector('[data-permission=\"nearby\"]');"
                + "var b = row && row.querySelector('button');"
                + "if (!b || b.textContent.trim() !== '" + TURN_ON + "') return 'absent';"
                + "if (b.disabled) return 'disabled'; b.click(); return 'tapped';")));
    }

    /**
     * Taps the car's Choose (`data-car-choice`, car-bluetooth.tsx) once it
     * is enabled: it stays disabled while the page reads what was chosen.
     */
    private static void tapCarChoose() {
        Log.i(TAG, "permission ask test: tap Choose");
        until("an enabled Choose under My car's Bluetooth", text -> "tapped".equals(tryTap(
            "var b = document.querySelector('[data-car-choice] button');"
                + "if (!b || b.textContent.trim() !== '" + CHOOSE + "') return 'absent';"
                + "if (b.disabled) return 'disabled'; b.click(); return 'tapped';")));
    }

    /** Runs a tap's script: what it found ("absent", "disabled", "tapped"), or "" while the page can't be read. */
    private static String tryTap(String js) {
        try {
            String done = onWebView().perform(script(js, castOrDie(String.class))).get();
            return done == null ? "" : done;
        } catch (RuntimeException covered) {
            return "";
        }
    }

    /** Answers Android's question with the button `which` names. */
    private static void answer(Pattern which) {
        UiDevice device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
        UiObject2 button = device.wait(Until.findObject(By.res(which)), QUESTION_MS);
        if (button == null) fail("Android put no question up within " + QUESTION_MS + " ms; the page said: " + pageText());
        Log.i(TAG, "permission ask test: answer " + which.pattern());
        button.click();
        device.waitForIdle();
    }

    private interface Ended {
        boolean test(String text);
    }

    /** Polls the page's text until `ended` holds, or fails naming what it waited for and what the page said. */
    private static String until(String what, Ended ended) {
        long by = SystemClock.uptimeMillis() + END_MS;
        String text = "";
        while (SystemClock.uptimeMillis() < by) {
            text = pageText();
            if (ended.test(text)) {
                Log.i(TAG, "permission ask test: saw " + what);
                return text;
            }
            SystemClock.sleep(500);
        }
        fail("waited " + END_MS + " ms for " + what + "; the page said: " + text);
        return text;
    }
}
