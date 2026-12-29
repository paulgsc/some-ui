/** @vitest-environment node */
import { createHash } from "node:crypto"
import {
  DESIGNS,
  frameAt,
  prepare,
  runtimeMs,
  type Kind,
} from "@burn-ins/lib/burn-in"
import { frameName, FRAMES } from "@burn-ins/lib/geometry"
import {
  samplesOf,
  SIDELINE_CAPTIONS,
  SIDELINE_HOSTS,
  STILL_SAMPLE_MS,
} from "@burn-ins/lib/samples"
import { describe, expect, it } from "vitest"

/** Every kind the cards layout holds, all drawn there before the sideline layouts (PDIP2, #3668). */
const CARDS_KINDS: ReadonlyArray<Kind> = [
  "captions",
  "headline",
  "card",
  "authorship",
  "game-card",
  "preview-mark",
  "status-badge",
  "terminal",
  "cheat-sheet",
  "legend",
  "rule",
  "flow",
  "bars",
  "stat-pair",
  "scatter",
  "host",
]

/**
 * Designs added since the pin, which it leaves out (with the sideline
 * captions sample): the sideline caption look (PDIP2), the pause card
 * (`sheet-v2`, #2980), whose plain sheets its own test holds equal to
 * `sheet-v1`'s wherever `sheet-v1` draws them, the live log
 * (`terminal-v3`, #2980), a different window over the same params, and the
 * key phrase (`key-v1`, C2966), another drawing of the card.
 */
const LATER: ReadonlyArray<string> = [
  "sideline",
  "sheet-v2",
  "terminal-v3",
  "key-v1",
]

/** Every sample of every cards kind, in every design, drawn every 50 ms. */
function drawn(): string {
  const out: Array<unknown> = []
  for (const frame of FRAMES)
    for (const kind of CARDS_KINDS)
      for (const design of DESIGNS[kind].filter((d) => !LATER.includes(d)))
        for (const [i, params] of samplesOf(kind)
          .filter((p) => p !== SIDELINE_CAPTIONS && !SIDELINE_HOSTS.includes(p))
          .entries()) {
          const p = prepare({ kind, design, params }, frame)
          const at = `${frameName(frame)} ${kind} ${design} ${i}`
          if (!p.ok) {
            out.push([at, p.problems])
            continue
          }
          const total = runtimeMs(p.value) ?? STILL_SAMPLE_MS
          for (let t = 0; t <= total; t += 50)
            out.push([at, t, frameAt(p.value, t)])
        }
  return createHash("sha256").update(JSON.stringify(out)).digest("hex")
}

/**
 * Pinned again for C3057, which took the web address off the authorship
 * mark's end card: every other kind drew the same bytes before and after.
 */
describe("the cards layout", () => {
  it("draws every sample exactly as it did before layouts were a family", () => {
    expect(drawn()).toBe(
      "700ef6a39e6541068ccbe6b5d94638a8d6504988b157961959fcf08fc8bb9a13"
    )
  })
})
