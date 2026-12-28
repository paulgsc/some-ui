/**
 * LOA1 (#4277): what leaves is what home said it holds in that very run, over
 * every answer it may give, however the sending ends and whatever was
 * remembered before.
 */
import { expect, it } from "vitest"

import { leaveOnAnswer } from "@/lib/home-link/leave-on-answer"

const NOW = "now"
/** What home says of one, by its fingerprint: null where it tells nothing. */
const SAYS = { same: NOW, otherwise: "then", refused: null, nothing: null }

it("lets go by this run's answers alone", async () => {
  for (const [how, said] of Object.entries(SAYS))
    for (const isThrown of [false, true])
      for (const [isRemembered, stands] of [
        [false, true],
        [true, true],
        [false, false],
        [true, false],
      ]) {
        const at = `${stands ? "" : "another pairing, "}${how}, ${isThrown ? "thrown" : "done"}, ${isRemembered ? "remembered" : "not"}`
        const memory = new Map(isRemembered ? [["a", NOW]] : [])
        const left: Array<string> = []
        const order: Array<string> = []
        const run = leaveOnAnswer({
          forget: () => {
            order.push("forget")
            memory.delete("a")
          },
          send: async (heard) => {
            order.push("send")
            expect(memory.size, at).toBe(0)
            await Promise.resolve()
            if (said !== null) {
              heard("a", said)
              memory.set("a", said)
            }
            if (isThrown) throw new Error("no answer")
            return "ended"
          },
          stands: () => stands,
          letGo: (answers) => {
            order.push("letGo")
            if (answers["a"] === NOW) left.push("a")
          },
        })
        if (isThrown) await expect(run, at).rejects.toThrow("no answer")
        else expect(await run, at).toBe("ended")
        expect(order, at).toEqual([
          "forget",
          "send",
          ...(stands ? ["letGo"] : []),
        ])
        expect(left, at).toEqual(how === "same" && stands ? ["a"] : [])
        expect(memory.get("a"), at).toBe(said ?? undefined)
      }
})
