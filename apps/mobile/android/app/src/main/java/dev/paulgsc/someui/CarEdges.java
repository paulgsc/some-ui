package dev.paulgsc.someui;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The car's Bluetooth edges as the phone keeps them (#3907, C2242), with no
 * Android in it so a JVM test can hold it: whether an edge is the chosen
 * device's, and the queue of edges the app has not read yet, one per line
 * ("1 <epoch ms>" a connect, "0 <epoch ms>" a disconnect), oldest first.
 *
 * An edge is queued only when a device is chosen and the edge is that
 * device's. With none chosen, nothing is stored.
 */
final class CarEdges {

    private CarEdges() {}

    /** One edge: connected or not, at epoch ms. */
    static final class Edge {
        final boolean on;
        final long at;

        Edge(boolean on, long at) {
            this.on = on;
            this.at = at;
        }
    }

    /** Whether an edge of `address` is the chosen device's: never with none chosen. */
    static boolean ours(String chosen, String address) {
        if (chosen == null || chosen.isEmpty() || address == null) return false;
        return chosen.toUpperCase(Locale.ROOT).equals(address.toUpperCase(Locale.ROOT));
    }

    static String append(String queue, boolean on, long at) {
        String line = (on ? "1 " : "0 ") + at;
        return queue == null || queue.isEmpty() ? line : queue + "\n" + line;
    }

    /** The queue's edges; a line that doesn't read as one is skipped. */
    static List<Edge> parse(String queue) {
        List<Edge> out = new ArrayList<>();
        if (queue == null || queue.isEmpty()) return out;
        for (String line : queue.split("\n")) {
            String[] parts = line.trim().split(" ");
            if (parts.length != 2 || !(parts[0].equals("1") || parts[0].equals("0"))) continue;
            try {
                out.add(new Edge(parts[0].equals("1"), Long.parseLong(parts[1])));
            } catch (NumberFormatException e) {
                // Not an edge: skipped.
            }
        }
        return out;
    }

    /** The queue without the edges at or before `through`: those the app has kept. */
    static String dropThrough(String queue, long through) {
        StringBuilder out = new StringBuilder();
        for (Edge edge : parse(queue)) {
            if (edge.at <= through) continue;
            if (out.length() > 0) out.append('\n');
            out.append(edge.on ? "1 " : "0 ").append(edge.at);
        }
        return out.toString();
    }
}
