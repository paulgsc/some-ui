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
 * - A connect while one is open means the disconnect was missed: the open
 *   one is dropped, never stretched across the gap (the app's own record of
 *   it, kept while it was seen connected, stands as the last known).
 * - A disconnect with none open (its connect was missed) ends nothing.
 */
final class CarEdges {

    private CarEdges() {}

    /** One ended stretch, in epoch ms. */
    static final class Stretch {
        final long from;
        final long until;

        Stretch(long from, long until) {
            this.from = from;
            this.until = until;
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

    /** The device connected at `at`. */
    static Held connect(Held held, long at) {
        return new Held(at, held.ended);
    }

    /** The device disconnected at `at`: the open stretch ends there, if there is one. */
    static Held disconnect(Held held, long at) {
        if (held.open < 0 || at < held.open) return new Held(-1, held.ended);
        String line = held.open + " " + at;
        return new Held(-1, held.ended.isEmpty() ? line : held.ended + "\n" + line);
    }

    /** The ended stretches; a line that doesn't read as one is skipped. */
    static List<Stretch> parse(String ended) {
        List<Stretch> out = new ArrayList<>();
        if (ended == null || ended.isEmpty()) return out;
        for (String line : ended.split("\n")) {
            String[] parts = line.trim().split(" ");
            if (parts.length != 2) continue;
            try {
                long from = Long.parseLong(parts[0]);
                long until = Long.parseLong(parts[1]);
                if (until >= from) out.add(new Stretch(from, until));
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
        }
        return out.toString();
    }
}
