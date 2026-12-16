package dev.paulgsc.someui;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BooleanSupplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.Test;

/**
 * CBT2 (#4014) on the phone: an ask that ends without Android's answer is
 * "granted" exactly when Android holds the permission by then, for every
 * way it can end, and is rejected with that ending's code otherwise or when
 * the reading fails; and every way PermissionsPlugin's ask ends without an
 * answer goes through that end (`fail`), reading the permission it asked
 * for, so nothing rejects an ask past it.
 */
public class AskEndingTest {

    /** What `settle` did, as words. */
    private static List<String> settled(AskEnding.Ending ending, BooleanSupplier held) {
        List<String> did = new ArrayList<>();
        AskEnding.settle(ending, held, new AskEnding.Outcome() {
            @Override
            public void granted() {
                did.add("granted");
            }

            @Override
            public void rejected(String code) {
                did.add("rejected " + code);
            }
        });
        return did;
    }

    @Test
    public void everyEndingIsGrantedWhenHeldAndRejectedWithItsOwnCodeWhenNot() {
        for (AskEnding.Ending ending : AskEnding.Ending.values()) {
            assertEquals(ending.name(), List.of("granted"), settled(ending, () -> true));
            assertEquals(ending.name(), List.of("rejected " + ending.name()), settled(ending, () -> false));
        }
    }

    @Test
    public void aReadingThatThrowsIsRejectedWithTheEndingsCode() {
        for (AskEnding.Ending ending : AskEnding.Ending.values()) {
            assertEquals(
                ending.name(),
                List.of("rejected " + ending.name()),
                settled(ending, () -> {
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

    /** The body of the method declared by `declaration` in `source`, by brace depth. */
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

    /** `text` without its // and block comments, so a call only in a comment counts for nothing. */
    private static String code(String text) {
        return text.replaceAll("(?s)/\\*.*?\\*/", "").replaceAll("//[^\n]*", "");
    }

    private static int count(String text, String regex) {
        Matcher m = Pattern.compile(regex).matcher(text);
        int n = 0;
        while (m.find()) n++;
        return n;
    }

    @Test
    public void everyAskEndsWithoutAnAnswerOnlyThroughFail() throws IOException {
        String source = code(plugin());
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
    }

    @Test
    public void failSettlesThroughAskEndingOnTheAskedPermission() throws IOException {
        String fail = body(code(plugin()), "private void fail(PluginCall call, AskEnding.Ending ending");
        // It settles through AskEnding, reading whether the asked permission is held.
        int settle = fail.indexOf("AskEnding.settle(");
        assertTrue("fail settles through AskEnding", settle >= 0);
        assertTrue("on the asked permission, and nothing else", fail.indexOf("() -> isOn(alias),") > settle);
        // Its only reject is the outcome's, under the code settle gives.
        int rejected = fail.indexOf("public void rejected(String code)");
        assertTrue("the outcome rejects", rejected > settle);
        assertEquals(1, count(fail, "\\.reject\\("));
        assertTrue(fail.indexOf("call.reject(said, code, cause)") > rejected);
        // And it grants only from the outcome's granted, before its rejected.
        int granted = fail.indexOf("public void granted()");
        int grants = fail.indexOf("answer(call, \"granted\")");
        assertTrue("the outcome grants", granted > settle);
        assertTrue(grants > granted && grants < rejected);
        assertEquals(1, count(fail, "answer\\(call, \"granted\"\\)"));
    }
}
