import type { TakeKept } from "@some-ui/voice-capture"
// @vitest-environment node
import { bite } from "@soundbites/lib/memory-store"
import type { ReplacedBy } from "@soundbites/lib/words"
import { replacedBy, SOUNDBITE_WORDS } from "@soundbites/lib/words"
import { describe, expect, it } from "vitest"

describe("the page's words about the cap", () => {
  const DELETED = { deletedAt: "2026-01-01T00:00:00.000Z" }
  const HAS: ReadonlyArray<[boolean, TakeKept, ReplacedBy]> = [
    [true, { place: "home", since: null }, "home"],
    // Its recording is there, and not what was noted with it.
    [false, { place: "home", since: null }, "away"],
    [false, { place: "home", since: null, soundless: true }, "lost"],
    [false, { place: "phone", soundless: true }, "lost"],
    [false, { place: "phone" }, "away"],
    [false, { place: "going" }, "away"],
    [false, { place: "refused" }, "away"],
    [false, { place: "unknown" }, "away"],
  ]

  it.each([undefined, "set-aside", "earlier"] as const)(
    "SBF1: say why the next one replaces that one, whatever home has of it (standing: %s)",
    (standing) => {
      const one = { ...bite("a", 5), ...(standing && { standing }) }
      for (const [whole, kept, because] of HAS) {
        const asked = [(): boolean => whole, (): TakeKept => kept] as const
        expect(replacedBy({ ...one, ...DELETED }, ...asked)).toBe("deleted")
        expect(replacedBy(one, ...asked)).toBe(standing ?? because)
      }
    }
  )

  it("say nothing of the machinery", () => {
    const lines = [
      SOUNDBITE_WORDS.heading,
      SOUNDBITE_WORDS.fullReplaces,
      ...Object.values(SOUNDBITE_WORDS.whichGoes),
      ...Object.values(SOUNDBITE_WORDS.fullNoneLeaves),
      SOUNDBITE_WORDS.unreadable,
    ]
    expect(
      lines.filter((line) =>
        /standing|set-aside|supersede|current|lacks|held/.test(line)
      )
    ).toEqual([])
  })
})
