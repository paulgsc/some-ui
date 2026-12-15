/** Clock: the day guessed and planned, and what happened (CLK3, #3706). */
import type { Pipeline } from "@engagement/lib/registry"

const clock: Pipeline = {
  id: "clock",
  name: "Clock",
  wing: "clock",
  // Clock plans practice into free hours; saying what you're doing is not
  // practising, so nothing here touches the domain. The practice it plans is
  // counted where it is taken, in Practice.
  domain: "practice",
  opened: { kind: "not-measured", why: "Nothing of it is counted yet." },
  affordances: [
    // Today: the Now bar, the plan and the day hour by hour.
    {
      id: "today",
      surface: "apk",
      name: "Today",
      routes: ["/clock"],
      offer: null,
      emits: ["taken"],
      touches: false,
    },
    // Week (CLK5, #3708): seven days of hours, as Today draws each.
    {
      id: "week",
      surface: "apk",
      name: "Week",
      routes: ["/clock-week"],
      offer: null,
      emits: ["taken"],
      touches: false,
    },
    // Facts (CLK5, #3708): shifts, the drive, games, appointments and errands.
    {
      id: "facts",
      surface: "apk",
      name: "Facts",
      routes: ["/clock-facts"],
      offer: null,
      emits: ["taken"],
      touches: false,
    },
    // Practice that fits now (#3933, RD3a; C2350): Now's offer of a practice
    // planned for a window that can hold it. Shown is `offered`, Open is
    // `taken` (it opens the practice, which records any practice itself),
    // Not now and a window gone are `passed-over`. Taking it touches no
    // domain: only the practice's own sitting does.
    {
      id: "practice-offer",
      surface: "apk",
      name: "Practice that fits now",
      routes: ["/clock"],
      offer: "served",
      emits: ["offered", "taken", "passed-over"],
      touches: false,
    },
    // Over time (CLK5, #3708): does planning help?
    {
      id: "over-time",
      surface: "apk",
      name: "Over time",
      routes: ["/clock-over-time"],
      offer: null,
      emits: ["taken"],
      touches: false,
    },
  ],
}

export const CLOCK: ReadonlyArray<Pipeline> = [clock]
