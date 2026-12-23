import type { HomeHolds } from "@voice-capture/lib/bundle-store"
import { noRoomWhile } from "@voice-capture/lib/no-room"
import { describe, expect, it } from "vitest"

const ANSWERS: ReadonlyArray<HomeHolds> = ["held", "notHeld", "unread"]

/** Every list of three things, by what is known of home holding each. */
const LISTS = ANSWERS.flatMap((a) =>
  ANSWERS.flatMap((b) => ANSWERS.map((c) => [a, b, c] as const))
)

describe("noRoomWhile (PO1, #4198)", () => {
  it.each([1, 2, 3])(
    "over every list needing %i to leave: room on what is held alone, home named only once enough isn't there",
    (needed) => {
      for (const list of LISTS) {
        const why = noRoomWhile<HomeHolds>(
          (leaves) => list.filter(leaves).length >= needed,
          (each) => each
        )
        const held = list.filter((each) => each === "held").length
        const unread = list.filter((each) => each === "unread").length
        expect(why, list.join()).toBe(
          held >= needed
            ? null
            : held + unread >= needed
              ? "checking"
              : "untilHome"
        )
      }
    }
  )
})
