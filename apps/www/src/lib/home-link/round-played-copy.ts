/**
 * What home says was played of Rust Rounds' cards (HS8, #4277; `./kinds`'
 * `roundLog`, over `./home-copy`): when each card was last played, and the
 * notes and pastes the log names, over every sitting home holds
 * (`GET /rust-round-log/played`). The cards' order, and what is new, need all
 * of the history, so they read this answer and no longer need every sitting
 * (C2923), which leave the phone (`./sittings-let-go`). Asked as Rust Rounds opens
 * and each time the app comes back to the front while it is open, and kept, so
 * the cards say the same away from home.
 *
 * One record, whole at each read: home folds, and `@some-ui/rust-rounds`
 * lays this phone's own sittings over it (its `joinPlayed`). Before home has
 * answered under this pairing the cards say they don't know; a phone with no
 * home has its own sittings, which are all of them. One that couldn't read its
 * pairing just now may have a home, so it doesn't know either. Once some left for a
 * home it isn't paired with now, what isn't here may be there, and they say so.
 * Until the pairing is read the menu says nothing of what is new, a card opened
 * says it isn't known, and no kept answer is shown, since it may be another
 * home's.
 * Past `COPIES.roundPlayed` the notes' names go first, which the native log
 * and a tutor's copy say, and then the cards played longest ago, which the
 * cards say too.
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { Played, PlayedAnswer } from "@some-ui/rust-rounds"
import {
  keptPlayed,
  NOTHING_PLAYED,
  READING_HOME,
  readPlayed,
  UNHEARD,
  withElsewhere,
} from "@some-ui/rust-rounds"
import { z } from "zod"

import { phoneRounds } from "@/lib/rust-rounds"

import { COPIES } from "./copy-keys"
import type { CopySpec, Held } from "./home-copy"
import { homeCopy } from "./home-copy"
import { homeLink, pairing } from "./index"
import { askRoundPlayed } from "./logs-read"
import { phoneCopy } from "./phone-copy"

/** The answer's one id in the copy, and the room its record takes beside it. */
const ID = "played"
const AROUND = JSON.stringify({ id: ID }).length + 2

const answerWithin = (
  max: number
): z.ZodType<ReadonlyArray<Held & PlayedAnswer>> =>
  z.unknown().transform((value, ctx) => {
    const kept = keptPlayed(value, max - AROUND)
    if (kept === null) {
      ctx.addIssue({ code: "custom", message: "Not what was played." })
      return z.NEVER
    }
    return [{ ...kept, id: ID }]
  })

/** Home's answer had more than the phone keeps, to the native log. */
const tooLong = (): void =>
  reportFailure({
    port: "Rust Rounds: what home says was played",
    error: {
      ...toIntentError(null),
      summary: "What was played is more than this phone has room for.",
    },
  })

export type PlayedCopy = {
  /** What the home paired with now said was played, alone. */
  readonly heard: () => Played
  /** The same, and whether more is at another home; the same object while nothing changed. */
  readonly getSnapshot: () => Played
  readonly subscribe: (listener: () => void) => () => void
  readonly refresh: () => Promise<void>
  /** Reads as a screen shows it and as the app comes back (`./home-copy`). */
  readonly watch: () => () => void
}

/** The copy over `ports`: what the app uses, and what a test hands in. */
export function roundPlayedCopy({
  maxBytes = COPIES.roundPlayed.bytes,
  isElsewhere,
  isUnread,
  ...ports
}: Pick<
  CopySpec<null, null>,
  "key" | "storage" | "inFront" | "pairing" | "watchPairing"
> & {
  readonly ask: CopySpec<null, null>["ask"]
  /** Whether it reads as unpaired only for a record it couldn't read just now. */
  readonly isUnread: () => boolean
  readonly maxBytes?: number
  /** Whether sittings of this phone's own left it for a home it isn't paired with now. */
  readonly isElsewhere: () => boolean
}): PlayedCopy {
  const answer = answerWithin(maxBytes)
  const copy = homeCopy<null, null>({
    ...ports,
    pages: () => [null],
    answer,
    heard: async (records) => {
      const [record] = records
      const isNew = JSON.stringify(record) !== JSON.stringify(copy.held().at(0))
      if (isNew && readPlayed(record)?.missing.names === "no-room") tooLong()
      return Promise.resolve()
    },
    through: () => null,
    readThrough: () => null,
    own: () => new Set(),
    takes: () => true,
    // Home's latest answer stands for all of it, in place of the last.
    grows: (held, got) => JSON.stringify(held) !== JSON.stringify(got),
    order: () => 0,
    maxBytes,
  })
  let last: { readonly of: Held; readonly played: Played } | null = null
  let marked: { readonly of: Played; readonly played: Played } | null = null
  const heard = (): Played => {
    const { kind } = ports.pairing()
    if (kind === "unpaired") return isUnread() ? UNHEARD : NOTHING_PLAYED
    if (kind === "reading") return READING_HOME
    const record = copy.held().at(0)
    if (record === undefined) return UNHEARD
    if (last?.of !== record)
      last = { of: record, played: readPlayed(record) ?? UNHEARD }
    return last.played
  }
  return {
    heard,
    getSnapshot: (): Played => {
      const said = heard()
      if (said === READING_HOME || said === UNHEARD || !isElsewhere())
        return said
      if (marked?.of !== said)
        marked = { of: said, played: withElsewhere(said) }
      return marked.played
    },
    subscribe: copy.subscribe,
    refresh: copy.refresh,
    watch: copy.watch,
  }
}

/**
 * Whether any sitting left for a home other than the one paired with now, as
 * the log's store notes it: by what is remembered of this home (`./sent`) as
 * the app starts, and by home's own list as Rust Rounds opens.
 */
function leftElsewhere(): boolean {
  const now = pairing()
  return Object.keys(phoneRounds().leftFor()).some(
    (under) => now.kind !== "paired" || under !== now.id
  )
}

const copy = roundPlayedCopy({
  ...phoneCopy("roundPlayed"),
  ask: askRoundPlayed,
  isElsewhere: leftElsewhere,
  isUnread: () => {
    const { link } = homeLink().getSnapshot()
    return link.kind === "unpaired" && link.note === "unreadable"
  },
})

/** Handed to the cards (`RustRoundsPorts`' `playedAtHome`). */
export const roundsPlayedAtHome = {
  heard: copy.heard,
  getSnapshot: copy.getSnapshot,
  subscribe: copy.subscribe,
}

/** Asks home for it once, in front (`./home-copy`). */
export const refreshRoundsPlayed = copy.refresh

/** Asks home now and as the app comes back to the front, until the returned stop. */
export const watchRoundsPlayed = (): (() => void) => copy.watch()
