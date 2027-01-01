/**
 * The notes said on a screen, for the line at the end of its page (#4724):
 * this phone's own (`./index`'s desk) and those home holds, told apart by
 * what each is about (`./subjects`). Home's are its newest soundbites, read
 * through Takes' own port (`takesHome`) once for every page, so turning
 * to another page asks nothing; it reads again as a note reaches home, as
 * the owner pulls down, as a line is opened on a note home hasn't heard, and
 * once it can after a read that failed.
 *
 * A read under way or failed leaves what the last one brought. Let it go is
 * a note of this phone's alone: one from another phone is let go there.
 *
 * Phone-only (`build.paths.ts`).
 */
import { createListeners } from "@some-ui/core-utils"
import type { RecordPlace } from "@some-ui/core-utils"
import type { LibraryQuery, LibraryTake, TakesHome } from "@some-ui/soundbites"
import type { PatternTake, TakePlace } from "@some-ui/voice-capture"
import { placeOfTake } from "@some-ui/voice-capture"

import { copyPasses } from "@/lib/home-link/voice-copy"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { takesHome } from "@/lib/take-library"

import { phoneSpeak } from "./index"
import type { SaidAbout } from "./said-about"
import { isSaidAbout, saidAbout } from "./said-about"
import { isOnPage, staysHome } from "./subjects"
import { SPEAK_WORDS } from "./words"

type Heard =
  | { readonly kind: "words"; readonly text: string }
  | { readonly kind: "not-yet" | "unknown" }

/** One note said on a page. */
export type NoteHere = {
  readonly id: string
  /** When it was said, ISO 8601. */
  readonly at: string
  /**
   * The words home heard, empty for none; `not-yet` until it has heard it,
   * and `unknown` where home's last answer didn't list the note: an older
   * one, or home not asked or out of reach.
   */
  readonly heard: Heard
  /**
   * What the owner said it is about; null until they say, and `unknown` where
   * home has the note and its last answer didn't list it.
   */
  readonly about: SaidAbout | "unknown" | null
  /** Its words stay at home unless it is about the app (C3205, C3206). */
  readonly stays: boolean
  /** Where it is; null when this phone can't tell. */
  readonly place: RecordPlace | null
  /** Where Let it go sets it aside; null for one that isn't this phone's. */
  readonly letGo: TakePlace | null
}

type Here = {
  /** What was said here of a note, which home's list may not say yet. */
  readonly said: (id: string) => SaidAbout | null
  readonly mine: ReadonlyArray<PatternTake>
  readonly home: ReadonlyArray<LibraryTake>
  /** Those set aside here, whatever home's answer still says, their rows gone too. */
  readonly gone: ReadonlySet<string>
  /** Home holds older soundbites than it listed. */
  readonly older: boolean
  /** The note playing or on its way from home; null while none is. */
  readonly playing: string | null
  readonly fetching: boolean
  /** The last note whose sound couldn't be had. */
  readonly unplayable: string | null
}

const isSame = (a: Here, b: Here): boolean =>
  a.said === b.said &&
  a.mine === b.mine &&
  a.home === b.home &&
  a.gone === b.gone &&
  a.older === b.older &&
  a.playing === b.playing &&
  a.fetching === b.fetching &&
  a.unplayable === b.unplayable

const heardOf = (take: LibraryTake | undefined): Heard =>
  take === undefined
    ? { kind: "unknown" }
    : take.heard === null
      ? { kind: "not-yet" }
      : { kind: "words", text: take.heard.text }

/** What home's list says it is about. */
function aboutAtHome(take: LibraryTake): SaidAbout | null {
  const said = take.fields?.["saidAbout"]
  return isSaidAbout(said) ? said : null
}

/** Those of `here` said on the page about `page`, newest first. */
export function notesOn(
  page: string,
  { said, mine, home, gone }: Pick<Here, "said" | "mine" | "home" | "gone">
): ReadonlyArray<NoteHere> {
  const atHome = new Map(home.map((take) => [take.id, take]))
  const own = new Set(mine.map(({ id }) => id))
  const here = mine
    .filter(
      (take) =>
        take.standing === "current" &&
        take.deleted === undefined &&
        isOnPage(take.answers, page)
    )
    .map((take): NoteHere => {
      const listed = atHome.get(take.id)
      const place = placeOfTake(take)
      const unlisted = place?.at === "phone" ? null : "unknown"
      return {
        id: take.id,
        at: take.recordedAt,
        heard: heardOf(listed),
        about:
          said(take.id) ??
          (listed === undefined ? unlisted : aboutAtHome(listed)),
        stays: staysHome(take.answers),
        place,
        letGo: take.kept?.place ?? "unknown",
      }
    })
  const there = home
    .filter(
      (take) =>
        // This phone's own word stands over home's older one.
        !own.has(take.id) &&
        !gone.has(take.id) &&
        take.setAsideAt === null &&
        take.status !== "deleted" &&
        isOnPage(take.ref, page)
    )
    .map((take): NoteHere => ({
      id: take.id,
      at: take.recordedAt,
      heard: heardOf(take),
      about: said(take.id) ?? aboutAtHome(take),
      stays: staysHome(take.ref),
      place:
        take.status === "recording-let-go"
          ? { at: "gone" }
          : { at: "home", since: take.storedAt },
      letGo: null,
    }))
  return [...here, ...there].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

export type NotesHere = {
  /** The same object while nothing changed. */
  readonly getSnapshot: () => Here
  /** Reads home while anything listens. */
  readonly subscribe: (listener: () => void) => () => void
  /** A line was opened on `notes`. */
  readonly opened: (notes: ReadonlyArray<NoteHere>) => void
  /** Plays a note, or stops it when it is the one playing. */
  readonly play: (note: NoteHere) => void
  /** The page with the line went, and its Stop with it: nothing plays on. */
  readonly left: () => void
  /** What was said of one that couldn't play is closed, until the next play. */
  readonly close: () => void
  readonly letGo: (note: NoteHere) => void
  /** Keeps what the owner says `note` is about; says whether the phone stored it. */
  readonly say: (note: NoteHere, is: SaidAbout) => boolean
}

/** Home's newest soundbites: the notes, and what the Soundbites page left. */
const ASKED = {
  kinds: ["soundbite"],
  about: null,
  sort: "newest",
} as const satisfies LibraryQuery

const homeHas = (takes: ReadonlyArray<PatternTake>): ReadonlySet<string> =>
  new Set(
    takes.filter(({ kept }) => kept?.place === "home").map(({ id }) => id)
  )

/** The notes of `desk` and of `home`. */
export function notesHere(
  desk: Pick<
    ReturnType<typeof phoneSpeak>,
    "pattern" | "getSnapshot" | "subscribe"
  >,
  home: Pick<TakesHome, "takes">,
  words: Pick<
    typeof saidAbout,
    "listed" | "of" | "say" | "subscribe" | "takings"
  > = saidAbout
): NotesHere {
  const { pattern } = desk
  const listeners = createListeners()
  let listed: Pick<Here, "home" | "older"> = { home: [], older: false }
  let gone: ReadonlySet<string> = new Set()
  let isClosed = false
  let said: Here["said"] = (id) => words.of(id)
  const look = (): Here => {
    const { playback, unplayable } = pattern.getSnapshot()
    const mine = desk.getSnapshot().takes
    const aside = mine.filter(
      ({ id, standing }) => standing === "set-aside" && !gone.has(id)
    )
    if (aside.length > 0)
      gone = new Set([...gone, ...aside.map(({ id }) => id)])
    const playing = playback.kind === "quiet" ? null : playback.id
    return {
      ...listed,
      said,
      gone,
      mine,
      playing,
      fetching:
        playback.kind === "loading" &&
        !mine.some((take) => take.id === playing && take.away !== true),
      unplayable: isClosed ? null : unplayable,
    }
  }
  let here = look()
  const again = (): void => {
    const now = look()
    // The pattern says again on each tick of a recording.
    if (isSame(here, now)) return
    here = now
    listeners.notify()
  }

  let readers = 0
  let seq = 0
  let state: "reading" | "read" | "failed" = "failed"
  /** Asks home; only the newest ask's answer counts, and a failed one takes nothing away. */
  const read = async (): Promise<void> => {
    seq += 1
    const mine = seq
    const since = words.takings()
    state = "reading"
    const answer = await home.takes(
      null,
      () => readers > 0 && mine === seq,
      null,
      ASKED
    )
    if (mine !== seq) return
    state = answer.kind === "read" ? "read" : "failed"
    if (answer.kind !== "read") return
    const { takes, next } = answer.page
    words.listed(
      takes.map(({ id }) => id),
      since
    )
    listed = { home: takes, older: (next ?? null) !== null }
    again()
  }

  let held = homeHas(here.mine)
  const moved = (): void => {
    const now = homeHas(desk.getSnapshot().takes)
    const isMore = [...now].some((id) => !held.has(id))
    held = now
    again()
    if (isMore) void read()
  }
  const start = (): (() => void) => {
    const stops = [
      pattern.subscribe(again),
      words.subscribe(() => {
        // Another function, so what reads it is drawn again.
        said = (id): SaidAbout | null => words.of(id)
        again()
      }),
      desk.subscribe(moved),
      // Every page has this line, so a pull is never held up or failed by it.
      screenRefreshers.register({
        what: SPEAK_WORDS.pullWhat,
        checkAgain: read,
        unsaid: true,
      }),
      // This phone is in touch with home: what it couldn't read, it can now.
      copyPasses.subscribe(() => {
        if (state === "failed") void read()
      }),
    ]
    held = homeHas(desk.getSnapshot().takes)
    again()
    void read()
    return (): void => {
      for (const stop of stops) stop()
      pattern.stopPlaying()
    }
  }
  let stop: (() => void) | null = null
  return {
    getSnapshot: () => here,
    subscribe(listener): () => void {
      const drop = listeners.add(listener)
      readers += 1
      if (readers === 1) stop = start()
      return (): void => {
        drop()
        readers -= 1
        if (readers === 0) stop?.()
      }
    },
    opened(notes): void {
      if (state === "reading") return
      if (
        state === "failed" ||
        notes.some(({ heard }) => heard.kind === "not-yet")
      )
        void read()
    },
    // One not on this phone is asked of home (`patternDesk`'s `audioFrom`).
    play({ id }): void {
      isClosed = false
      pattern.play(id)
    },
    left: pattern.stopPlaying,
    close(): void {
      isClosed = true
      again()
    },
    letGo({ id, letGo }): void {
      if (letGo !== null) pattern.letGo(id, letGo)
    },
    // The same word again is no news to home.
    say: ({ id, about }, is) => about === is || words.say(id, is, new Date()),
  }
}

let phone: NotesHere | null = null

/** The phone's own. */
export function phoneNotesHere(): NotesHere {
  phone ??= notesHere(phoneSpeak(), takesHome)
  return phone
}
