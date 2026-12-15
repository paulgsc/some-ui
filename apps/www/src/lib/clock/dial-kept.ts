/**
 * What is already kept, as stretches (#3845, C2137): each what `observed`
 * says held there, a session an app recorded or what was said or dialled.
 * The gap deck's time face draws them, and Now names those a start would
 * write over (`now-say`'s `checkStart`), which it never does. Pure.
 */
import type { Observed, World } from "@/lib/clock/observed"
import { liveFacts, observed } from "@/lib/clock/observed"
import type { Minute, Span } from "@/lib/clock/types"
import { STEP } from "@/lib/clock/types"

/** A stretch the face shows as kept: what held there, and since when. */
export type Kept = Span & {
  readonly held: Extract<Observed, { src: "practice" | "said" }>
}

const heldOf = (o: Observed | null): Kept["held"] | null =>
  o !== null && (o.src === "practice" || o.src === "said") ? o : null

const sameHeld = (a: Kept["held"], b: Kept["held"]): boolean =>
  a.src === "practice"
    ? b.src === "practice" && a.recorded === b.recorded
    : b.src === "said" && a.checkIn === b.checkIn

/** What was kept between `from` and the world's now, in the plan's five-minute steps, as stretches. */
export function keptSince(world: World, from: Minute): ReadonlyArray<Kept> {
  const out: Array<{ from: Minute; until: Minute; held: Kept["held"] }> = []
  const factAt = liveFacts(world)
  for (let m = from; m < world.now; m += STEP) {
    const held = heldOf(observed(m, world, factAt))
    const last = out.at(-1)
    const end = Math.min(m + STEP, world.now)
    if (held === null) continue
    if (last?.until === m && sameHeld(last.held, held)) last.until = end
    else out.push({ from: m, until: end, held })
  }
  return out
}
