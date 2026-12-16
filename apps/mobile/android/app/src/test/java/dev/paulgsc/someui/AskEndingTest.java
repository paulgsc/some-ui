package dev.paulgsc.someui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.Test;

/**
 * CBT2 (#4014) on the phone: an ask that ends without Android's answer is
 * "granted" exactly when Android holds the permission by then, for every
 * way it can end, and never on a reading that failed; and every way
 * PermissionsPlugin's ask ends without an answer goes through that end
 * (`fail`), so nothing rejects an ask past it.
 */
public class AskEndingTest {

    @Test
    public void everyEndingIsGrantedExactlyWhenHeld() {
        for (AskEnding.Ending ending : AskEnding.Ending.values()) {
            assertTrue(ending.name(), AskEnding.grants(ending, () -> true));
            assertFalse(ending.name(), AskEnding.grants(ending, () -> false));
        }
    }

    @Test
    public void aReadingThatThrowsGrantsNothing() {
        for (AskEnding.Ending ending : AskEnding.Ending.values()) {
            assertFalse(
                ending.name(),
                AskEnding.grants(ending, () -> {
                    throw new IllegalStateException("no context");
                })
            );
        }
    }

    /** PermissionsPlugin's source, as the build has it. */
    private static String plugin() throws IOException {
        Path path = Paths.get("src/main/java/dev/paulgsc/someui/PermissionsPlugin.java");
        return new String(Files.readAllBytes(path), StandardCharsets.UTF_8);
    }

    /** The body of `method` in `source`, by brace depth from its declaration. */
    private static String body(String source, String declaration) {
        int start = source.indexOf(declaration);
        if (start < 0) throw new AssertionError("no " + declaration);
        int open = source.indexOf('{', start);
        int depth = 0;
        for (int i = open; i < source.length(); i++) {
            char c = source.charAt(i);
            if (c == '{') depth++;
            if (c == '}' && --depth == 0) return source.substring(open, i + 1);
        }
        throw new AssertionError("unclosed " + declaration);
    }

    private static int count(String text, String regex) {
        Matcher m = Pattern.compile(regex).matcher(text);
        int n = 0;
        while (m.find()) n++;
        return n;
    }

    @Test
    public void everyAskEndsWithoutAnAnswerOnlyThroughFail() throws IOException {
        String source = plugin();
        // The ask's own ways out, and the activity's: only an unknown alias,
        // which names no permission to hold, is rejected outside `fail`.
        String ask = body(source, "public void ask(PluginCall call)");
        assertEquals(1, count(ask, "\\.reject\\("));
        assertTrue(ask.contains("\"BAD_ASK\""));
        for (String declaration : new String[] {
            "private void answered(PluginCall saved)",
            "protected void handleOnDestroy()",
            "protected void handleOnResume()",
        }) {
            assertEquals(declaration, 0, count(body(source, declaration), "\\.reject\\("));
        }
        // And `fail` asks AskEnding before it rejects anything.
        String fail = body(source, "private void fail(PluginCall call, AskEnding.Ending ending");
        assertTrue(fail.indexOf("AskEnding.grants(") < fail.indexOf(".reject("));
    }
}
