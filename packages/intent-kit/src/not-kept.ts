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
  /** A scene the person pasted or opened, held while they play it. */
  scene: "each",
  /** The place in a drama, and the drama played last. */
  drama: "once",
  /** What the person said of a drama as it ended, written at each letter. */
  dramaReview: "once",
  /** Which word sets and scenes were opened. */
  opened: "once",
  /** How fast the person types, which the typing game starts from. */
  typingSpeed: "once",
  /** A game's bite its store still tries to keep, once Game Week had gone. */
  gameBite: "each",
  /** How the app was used and how its takes ended. */
  usage: "once",
  /*
   * A take that wasn't kept once its screen had gone, by the screen it was
   * said on (`@some-ui/voice-capture`'s VC6): the one list of the screens
   * that record through the take kit.
   */
  "take:clock.today": "each",
  "take:game-week": "each",
  "take:interview-week": "each",
  "take:jobs.notes": "each",
  "take:leetype.spoken-answer": "each",
  "take:reflection.voice": "each",
  "take:rust-rounds.note": "each",
  "take:rust-rounds.week": "each",
  "take:soundbites": "each",
  "take:speak": "each",
  "take:studio.idea-answers": "each",
  "take:studio.idea-say-again": "each",
  "take:studio.new-idea": "each",
  "take:studio.take-library": "each",
  "take:studio.video-notes": "each",
  "take:topik.grammar-lens": "each",
  "take:topik.scene-voice": "each",
  "take:quickfire": "each",
  "take:topik.shop": "each",
} as const satisfies Readonly<Record<string, "each" | "once">>

export type NotKept = keyof typeof TOLD

type ScreenOf<Thing> = Thing extends `take:${infer Screen}` ? Screen : never

/** A screen that records, as its takes' outcomes and their loss name it. */
export type TakeScreen = ScreenOf<NotKept>

/**
 * Why it wasn't kept, as the log says it: storage refused the write, there
 * was no room for it, or what makes it failed (a recording).
 */
const CAUSES = {
  refused: "storage refused the write",
  full: "there was no room for it",
  failed: "it failed before it could be kept",
} as const

export type NotKeptWhy = keyof typeof CAUSES

type Listener = (thing: NotKept, why: NotKeptWhy) => void

const told = new Set<NotKept>()
const listeners = new Set<Listener>()
/** Told before anything listened (the shell still loading): for the first to. */
let unheard: ReadonlyArray<Parameters<Listener>> = []

/**
 * Calls `listener` for each thing told not kept from now on, and for those
 * told before anything listened. Returns the stop.
 */
export function onNotKept(listener: Listener): () => void {
  listeners.add(listener)
  const waiting = unheard
  unheard = []
  for (const each of waiting) listener(...each)
  return (): void => {
    listeners.delete(listener)
  }
}

/** What this device wouldn't keep since the app opened, each once. */
export const notKeptSoFar = (): ReadonlyArray<NotKept> => [...told]

/** This device didn't keep `thing`, and `why`: logged, and told to the person. */
export function reportNotKept(
  thing: NotKept,
  why: NotKeptWhy = "refused"
): void {
  if (TOLD[thing] === "once" && told.has(thing)) return
  told.add(thing)
  reportFailure({
    port: `not kept (${thing})`,
    error: {
      ...toIntentError(new Error(CAUSES[why])),
      summary: "This device didn't keep something.",
    },
  })
  if (listeners.size === 0) unheard = [...unheard, [thing, why]]
  for (const listener of listeners) listener(thing, why)
}
