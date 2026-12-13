package dev.paulgsc.someui;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The car's Bluetooth stretches as the phone keeps them (#3907, C2242), with
 * no Android in it so a JVM test can hold it. The receiver turns each edge of
 * the chosen device into stretches: a connect opens one, its disconnect ends
 * it and adds it to the ended list ("<from ms> <until ms>" per line, oldest
 * first), which the app drains only once it has kept them. The phone holds
 * them, so the app keeps nothing it can't read again.
 *
 * - With none chosen, nothing is stored (`ours`).
 * - A stretch whose end went unheard (a connect while one is open, so its
 *   disconnect was missed; or one the phone can no longer vouch for) is
 *   never dropped and never stretched across the gap: it ends with its end
 *   unknown ("<from ms> <until ms> ?", `until` being when the phone found it
 *   unheard), and the app keeps it so, for the owner to say when it ended
 *   (the owner's ruling, C2243).
 * - A disconnect with none open (its connect was missed) ends nothing.
 */
final class CarEdges {

    private CarEdges() {}

    /** One ended stretch, in epoch ms; `unknown` when its end went unheard, `until` then being when the phone found it so. */
    static final class Stretch {
        final long from;
        final long until;
        final boolean unknown;

        Stretch(long from, long until, boolean unknown) {
            this.from = from;
            this.until = until;
            this.unknown = unknown;
        }
    }

    /** What the phone holds: the stretch open since (ms, -1 for none), and the ended list. */
    static final class Held {
        final long open;
        final String ended;

        Held(long open, String ended) {
            this.open = open;
            this.ended = ended == null ? "" : ended;
        }
    }

    /** Whether an edge of `address` is the chosen device's: never with none chosen. */
    static boolean ours(String chosen, String address) {
        if (chosen == null || chosen.isEmpty() || address == null) return false;
        return chosen.toUpperCase(Locale.ROOT).equals(address.toUpperCase(Locale.ROOT));
    }

    private static String append(String ended, String line) {
        return ended.isEmpty() ? line : ended + "\n" + line;
    }

    /** The open stretch, if any, ends unheard, found so at `at`. */
    static Held unheard(Held held, long at) {
        if (held.open < 0) return held;
        return new Held(-1, append(held.ended, held.open + " " + Math.max(held.open, at) + " ?"));
    }

    /** The device connected at `at`: one still open ended unheard. */
    static Held connect(Held held, long at) {
        return new Held(at, unheard(held, at).ended);
    }

    /** The device disconnected at `at`: the open stretch ends there, if there is one. */
    static Held disconnect(Held held, long at) {
        if (held.open < 0) return held;
        if (at < held.open) return unheard(held, held.open);
        return new Held(-1, append(held.ended, held.open + " " + at));
    }

    /** The ended stretches; a line that doesn't read as one is skipped. */
    static List<Stretch> parse(String ended) {
        List<Stretch> out = new ArrayList<>();
        if (ended == null || ended.isEmpty()) return out;
        for (String line : ended.split("\n")) {
            String[] parts = line.trim().split(" ");
            boolean unknown = parts.length == 3 && parts[2].equals("?");
            if (parts.length != 2 && !unknown) continue;
            try {
                long from = Long.parseLong(parts[0]);
                long until = Long.parseLong(parts[1]);
                if (until >= from) out.add(new Stretch(from, until, unknown));
            } catch (NumberFormatException e) {
                // Not a stretch: skipped.
            }
        }
        return out;
    }

    /** The ended list without the stretches ending at or before `through`: those the app kept. */
    static String dropThrough(String ended, long through) {
        StringBuilder out = new StringBuilder();
        for (Stretch s : parse(ended)) {
            if (s.until <= through) continue;
            if (out.length() > 0) out.append('\n');
            out.append(s.from).append(' ').append(s.until);
            if (s.unknown) out.append(" ?");
        }
        return out.toString();
    }
}
