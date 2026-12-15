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
        onWebView().perform(script("location.assign('" + path + "'); return true;", castOrDie(Boolean.class)));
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

    private static void tapNearbyTurnOn() {
        Log.i(TAG, "permission ask test: tap Turn on");
        Boolean tapped = onWebView().perform(script(
            "var row = document.querySelector('[data-permission=\"nearby\"]');"
                + "var b = row && row.querySelector('button');"
                + "if (!b || b.disabled) return false; b.click(); return true;",
            castOrDie(Boolean.class))).get();
        if (!Boolean.TRUE.equals(tapped)) fail("no Turn on to tap for Nearby devices: " + pageText());
    }

    private static void tapCarChoose() {
        Log.i(TAG, "permission ask test: tap Choose");
        Boolean tapped = onWebView().perform(script(
            // The Choose whose card is the car's: up from each button to the
            // first ancestor that says the car's title.
            "var bs = Array.prototype.slice.call(document.querySelectorAll('button'))"
                + "  .filter(function (x) { return x.textContent.trim() === '" + CHOOSE + "'; });"
                + "var b = bs.filter(function (x) {"
                + "  for (var a = x.parentElement; a; a = a.parentElement) {"
                + "    if ((a.innerText || '').indexOf('" + CAR_TITLE + "') >= 0) return true;"
                + "  } return false; })[0];"
                + "if (!b || b.disabled) return false; b.click(); return true;",
            castOrDie(Boolean.class))).get();
        if (!Boolean.TRUE.equals(tapped)) fail("no Choose to tap under My car's Bluetooth: " + pageText());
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
