import { reportFailure, toIntentError } from "@some-ui/intent-kit"
/**
 * What home says was played of Rust Rounds' cards (HS8, #4277; `./kinds`'
 * `roundLog`, over `./home-copy`): when each card was last played, and the
 * notes and pastes the log names, over every sitting home holds
 * (`GET /rust-round-log/played`). The cards' order, and what is new, need all
 * of the history, so the phone keeps this answer in place of every sitting
 * (C2923). Asked as Rust Rounds opens and each time the app comes back to
 * the front while it is open, and kept, so the cards say the same away from
 * home.
 *
 * One record, whole at each read: home folds, and `@some-ui/rust-rounds`
 * lays this phone's own sittings over it (its `joinPlayed`). Before home has
 * answered under this pairing the cards say they don't know; a phone with no
 * home has its own sittings, which are all of them. Past `COPIES.roundPlayed`
 * the notes' names go first and then the cards played longest ago, and the
 * cards and the native log say so.
 */
import type { Played, PlayedAnswer } from "@some-ui/rust-rounds"
import {
  keptPlayed,
  NOTHING_PLAYED,
  readPlayed,
  UNHEARD,
} from "@some-ui/rust-rounds"
import { z } from "zod"

import { COPIES } from "./copy-keys"
import type { CopySpec, Held } from "./home-copy"
import { homeCopy } from "./home-copy"
import { askRoundPlayed } from "./logs-read"
import { phoneCopy } from "./phone-copy"
import { whileOpen } from "./visibility"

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
  /** What home says was played; the same object while nothing changed. */
  readonly played: () => Played
  readonly refresh: () => Promise<void>
}

/** The copy over `ports`: what the app uses, and what a test hands in. */
export function roundPlayedCopy({
  maxBytes = COPIES.roundPlayed.bytes,
  ...ports
}: Pick<
  CopySpec<null, null>,
  "key" | "storage" | "inFront" | "pairing" | "watchPairing"
> & {
  readonly ask: CopySpec<null, null>["ask"]
  readonly maxBytes?: number
}): PlayedCopy {
  const answer = answerWithin(maxBytes)
  const copy = homeCopy<null, null>({
    ...ports,
    pages: () => [null],
    answer,
    heard: async (records) => {
      const [record] = records
      if (readPlayed(record)?.missing.names === "no-room") tooLong()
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
  return {
    played: (): Played => {
      if (ports.pairing().kind === "unpaired") return NOTHING_PLAYED
      const record = copy.held().at(0)
      if (record === undefined) return UNHEARD
      if (last?.of !== record)
        last = { of: record, played: readPlayed(record) ?? UNHEARD }
      return last.played
    },
    refresh: copy.refresh,
  }
}

const copy = roundPlayedCopy({
  ...phoneCopy("roundPlayed"),
  ask: askRoundPlayed,
})

/** Handed to the cards (`RustRoundsPorts`' `playedAtHome`). */
export const roundsPlayedAtHome = copy.played

/** Asks home now and as the app comes back to the front, until the returned stop. */
export const watchRoundsPlayed = (): (() => void) => whileOpen(copy.refresh)
