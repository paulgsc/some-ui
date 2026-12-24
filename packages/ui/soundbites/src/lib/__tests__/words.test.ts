// @vitest-environment node
import { bite } from "@soundbites/lib/memory-store"
import { replacedBy, SOUNDBITE_WORDS } from "@soundbites/lib/words"
import { describe, expect, it } from "vitest"

describe("the page's words about the cap", () => {
  const DELETED = { deletedAt: "2026-01-01T00:00:00.000Z" }
  const no = (): boolean => false
  const yes = (): boolean => true

  it.each([undefined, "set-aside", "earlier"] as const)(
    "SBF1: say why the next one replaces that one, whatever home has of it (standing: %s)",
    (standing) => {
      const one = { ...bite("a", 5), ...(standing && { standing }) }
      for (const held of [no, yes]) {
        for (const lacks of [no, yes]) {
          expect(replacedBy({ ...one, ...DELETED }, held, lacks)).toBe(
            "deleted"
          )
          expect(replacedBy(one, held, lacks)).toBe(
            standing ?? (lacks() ? "lost" : held() ? "home" : "away")
          )
        }
      }
    }
  )

  it("say nothing of the machinery", () => {
    const lines = [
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
