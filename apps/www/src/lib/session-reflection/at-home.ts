/**
 * The written reflections home holds that this phone's own list lacks
 * (HOME-STATE HS5, #4050): typed on another phone paired to the same home,
 * or past this phone's offline set. The home link hands them in
 * (`lib/home-link/reflections-copy`); nothing here asks home, and with
 * nothing handed in (every build but the Android app's) there are none.
 */
import type { Reflection } from "./policy"
import { parseReflection } from "./policy"

/** What the home link hands in: its copy of home's, and when to ask again. */
export type ReflectionsAtHome = {
  /** Home's, as last read: the same array until one moves. */
  readonly held: () => ReadonlyArray<unknown>
  readonly subscribe: (listener: () => void) => () => void
  /** Asks home now and as the app comes back to the front, until the returned stop. */
  readonly watch: () => () => void
  /**
   * Lets go of its copy of `ids`, and of each other one this phone's person
   * has let go; false if the device would not store that.
   */
  readonly sweep: (ids: ReadonlySet<string>) => boolean
  /** Whether a home may hold a set of one-tap answers from this phone (C2928). */
  readonly mayHoldAnswers: () => boolean
}

/**
 * `held`'s written reflections beside `kept`, this phone's own: one it holds
 * itself is its own, and one its person let go here (`letGo`) stays gone
 * here, though home keeps it.
 */
export function besideKept(
  held: ReadonlyArray<unknown>,
  kept: ReadonlyArray<Reflection>,
  letGo: ReadonlySet<string>
): ReadonlyArray<Reflection> {
  if (held.length === 0) return []
  const own = new Set(kept.map((r) => r.id))
  return held.flatMap((value) => {
    const reflection = parseReflection(value)
    return reflection?.body.kind === "text" &&
      !own.has(reflection.id) &&
      !letGo.has(reflection.id)
      ? [reflection]
      : []
  })
}
