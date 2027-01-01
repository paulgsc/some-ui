/**
 * What the owner said a note said with Speak is about (#4724): what was on
 * the screen, or the app itself. It is kept here only until home has it
 * (`lib/home-link/said-about` sends it, once home holds the note); home's
 * list then says it, on every phone.
 *
 * The word said last stands: said again before it went, only the last goes.
 * Phone-only (`build.paths.ts`).
 */
import { createListeners } from "@some-ui/core-utils"

import { boundedList } from "@/lib/bounded-list"

export const SAID_ABOUT = ["this", "app"] as const
export type SaidAbout = (typeof SAID_ABOUT)[number]

export const isSaidAbout = (value: unknown): value is SaidAbout =>
  SAID_ABOUT.some((each) => each === value)

/** One word, not with home yet. */
export type Word = {
  /** The note. */
  readonly id: string
  readonly is: SaidAbout
  /** When it was said, ISO 8601. */
  readonly at: string
}

const isWord = (value: unknown): value is Word =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "id") === "string" &&
  isSaidAbout(Reflect.get(value, "is")) &&
  typeof Reflect.get(value, "at") === "string"

/** Far past what waits on a phone away from home; one more is refused, never one dropped. */
const WORDS_MAX = 500

const list = boundedList("some-ui:said-about", WORDS_MAX, isWord)
const listeners = createListeners()
/** What home took in this run of the app, and when of it, until its list is read again. */
const taken = new Map<
  string,
  { readonly is: SaidAbout; readonly nth: number }
>()
let takings = 0
let said = 0

export const saidAbout = {
  subscribe: listeners.add,
  /** What the owner last said of `id` here, if home's list may not say so yet. */
  of: (id: string): SaidAbout | null =>
    list.read().find((word) => word.id === id)?.is ?? taken.get(id)?.is ?? null,
  /** Keeps what is said of `id` now; says whether the phone stored it. */
  say(id: string, is: SaidAbout, at: Date): boolean {
    const words = list.read()
    if (words.length >= WORDS_MAX && !words.some((word) => word.id === id))
      return false
    const kept = list.put(
      { id, is, at: at.toISOString() },
      (other) => other.id === id
    )
    if (kept === "unwritable") return false
    said += 1
    listeners.notify()
    return true
  },
  /** Those home doesn't have yet. */
  owed: (): ReadonlyArray<Word> => list.read(),
  /** Moves with each word kept here, so the lane asks for a run (`lib/home-link/voice`). */
  revision: (): number => said,
  /** Home has `word`: it is kept here no more, unless another was said since. */
  took({ id, is, at }: Word): void {
    takings += 1
    taken.set(id, { is, nth: takings })
    list.remove((word) => word.id === id && word.at === at && word.is === is)
    listeners.notify()
  },
  /** How many home has taken: read as a read of home's list begins. */
  takings: (): number => takings,
  /**
   * Home's list, asked for at `since`, says each of `ids` itself: what it took
   * before is its to say now, another phone's later word among it.
   */
  listed(ids: ReadonlyArray<string>, since: number): void {
    for (const id of ids) {
      const word = taken.get(id)
      if (word !== undefined && word.nth <= since) taken.delete(id)
    }
  },
  /** Home deleted these notes for good: what they were about goes nowhere. */
  forget(ids: ReadonlyArray<string>): void {
    for (const id of ids) taken.delete(id)
    if (list.read().some(({ id }) => ids.includes(id)))
      list.remove(({ id }) => ids.includes(id))
  },
}
