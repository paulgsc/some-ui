/**
 * A write this device refused (its storage is full, or blocked), for the
 * stores whose own screen has no place to say so (#2122). The store calls
 * `reportNotKept` where it would have thrown the refusal away: the failure
 * goes to the log as every other does (`reportFailure`), and the app's shell,
 * which listens, says it to the person (www's `lib/not-kept`). A store whose
 * screen says it itself (a take, a tally, an added word set) keeps doing so.
 *
 * What wasn't kept is a member of `NotKept`, so the shell's words for each
 * are a table the compiler holds whole.
 */
import { reportFailure } from "./foreign"
import { toIntentError } from "./intent-error"

/**
 * Each thing, and how often its refusal is told on one page (C2820): `each`
 * for an answer, a choice or a session left; `once` for what is written again
 * and again as the app is used, which a full phone would refuse as often.
 */
const TOLD = {
  /** Where a session was left, as its screen went. */
  stopLeft: "each",
  /** That a session was left, once it was away too long to pick up. */
  stopLapsed: "each",
  /** Why a session was stopped. */
  stopReason: "each",
  /** That a stopped session was picked up, or closed, by a tap or by time. */
  stopEnd: "once",
  /** Which reflections were shared. */
  shared: "each",
  /** The address typed for home. */
  homeAddress: "each",
  /** What was answered to the welcome, or on signing out. */
  welcome: "each",
  /** What the person chose: the theme, a sound, an order, a pace, an account. */
  choice: "each",
  /** Read aloud's paces, its day counts and the set left unfinished. */
  readAloud: "once",
  /** The place in a drama, and the drama played last. */
  drama: "once",
  /** What the person said of a drama as it ended, written at each letter. */
  dramaReview: "once",
  /** Which word sets and scenes were opened. */
  opened: "once",
  /** How fast the person types, which the typing game starts from. */
  typingSpeed: "once",
  /** How the app was used and how its takes ended. */
  usage: "once",
} as const satisfies Readonly<Record<string, "each" | "once">>

export type NotKept = keyof typeof TOLD

const told = new Set<NotKept>()
const listeners = new Set<(thing: NotKept) => void>()
/** Told before anything listened (the shell still loading): for the first to. */
let unheard: ReadonlyArray<NotKept> = []

/**
 * Calls `listener` for each thing told not kept from now on, and for those
 * told before anything listened. Returns the stop.
 */
export function onNotKept(listener: (thing: NotKept) => void): () => void {
  listeners.add(listener)
  const waiting = unheard
  unheard = []
  for (const thing of waiting) listener(thing)
  return (): void => {
    listeners.delete(listener)
  }
}

/** What this device wouldn't keep since the app opened, each once. */
export const notKeptSoFar = (): ReadonlyArray<NotKept> => [...told]

/** This device wouldn't keep `thing`: logged, and told to the person. */
export function reportNotKept(thing: NotKept): void {
  if (TOLD[thing] === "once" && told.has(thing)) return
  told.add(thing)
  reportFailure({
    port: `not kept (${thing})`,
    error: {
      ...toIntentError(new Error("storage refused the write")),
      summary: "This device refused a write.",
    },
  })
  if (listeners.size === 0) unheard = [...unheard, thing]
  for (const listener of listeners) listener(thing)
}
