import { pacificDay } from "@some-ui/core-utils"
import { z } from "zod"

import { parseWith, SentSchema, type Parsed } from "./shared"

/**
 * What one run of the mail check planned and did (#4554), as members of the
 * routine's run records (`some-ui.routine-run/1`): `mailstart`, put before
 * anything else, so a run that dies is seen, and `mail`, put last. Home turns
 * the newest into gauges for Grafana, so they hold numbers and words from
 * closed sets alone: no message, sender, subject, company or address.
 *
 * Confirmations, rejections, views and mail about no job are one class, and
 * what left the inbox, for `Jobs kept` or for Trash, is one total, so no number says how many were rejections (C1896).
 */

const RUN_SCHEMA = z.literal("some-ui.routine-run/1")

/** When something of a run happened: UTC, to the second. */
export const RunInstantSchema = SentSchema.regex(/:\d{2}Z$/)

const Count = z.int().nonnegative()

const MailStartSchema = z.strictObject({
  schema: RUN_SCHEMA,
  routine: z.literal("mailstart"),
  startedAt: RunInstantSchema,
})

/** Why a run stopped before it read anything; `out-of-time` is why one read a part. */
const WHYS = [
  /** Its switch is off. */
  "off",
  /** The mail couldn't be reached. */
  "no-mail",
  /** What I applied to couldn't be known. */
  "no-index",
  /** A file it needs was archived, and is on its way back. */
  "waiting-files",
  /** The run ended with messages still to read. */
  "out-of-time",
] as const

const MailRunSchema = z.strictObject({
  schema: RUN_SCHEMA,
  routine: z.literal("mail"),
  startedAt: RunInstantSchema,
  finishedAt: RunInstantSchema,
  outcome: z.enum(["done", "partly", "stopped"]),
  why: z.enum(WHYS).nullable(),
  /** The messages that were unread as it began; null when it never listed the inbox. */
  found: Count.nullable(),
  /** Those it came to a class for, or tried to. */
  reached: Count,
  classes: z.strictObject({ waits: Count, "nothing-to-do": Count }),
  /** Those it couldn't tell, read or keep. */
  unsettled: Count,
  /** The day of the oldest message still unread; null with none, or not known with `found` null. */
  unreadSince: z.iso.date().nullable(),
  /** The messages it meant to take out of the inbox, to `Jobs kept` or to Trash, or out of `Jobs kept`, and what became of each. */
  trash: z.strictObject({
    /** All of them: those held and those tried. */
    planned: Count,
    /** Left on purpose: starred. */
    held: Count,
    tried: Count,
    /** Read back where it was to go. An answer without an error is no proof. */
    seen: Count,
    refused: Count,
    /** Tried, and what became of it couldn't be read back. */
    unknown: Count,
  }),
  /**
   * Whether the phone is to say that an email asking something of me is still
   * in my inbox (`asksLeft`, `./seen`; C3221). Only while MAIL-EVERY.md has it
   * told: a home from before that can't read a record that has it.
   */
  asksLeft: z.boolean().optional(),
})

type MailStart = z.infer<typeof MailStartSchema>
export type MailRun = z.infer<typeof MailRunSchema>

const MailRecordSchema = z.discriminatedUnion("routine", [
  MailStartSchema,
  MailRunSchema,
])

export function parseMailRun(raw: string): Parsed<MailStart | MailRun> {
  return parseWith(MailRecordSchema, "a mail check's run record", raw)
}

/** `run-<routine>-<stamp>.json`, the stamp being `at`, in UTC to the second. */
export const runName = (routine: string, at: string): string =>
  `run-${routine}-${at.replace(/[-:]/g, "")}.json`

/**
 * What is wrong with a record about to be put as `name`, beyond its schema:
 * the name, the clock, numbers that don't add up, and an outcome that says
 * more than was done.
 */
export function mailRunFindings(
  run: MailStart | MailRun,
  name: string
): ReadonlyArray<string> {
  const named = runName(run.routine, run.startedAt)
  const findings = name === named ? [] : [`The file must be named ${named}.`]
  if (run.routine === "mailstart") return findings
  const { outcome, why, found, reached, classes, unsettled, trash } = run
  if (Date.parse(run.finishedAt) < Date.parse(run.startedAt)) {
    findings.push("It finished before it started.")
  }
  if (reached !== classes.waits + classes["nothing-to-do"] + unsettled) {
    findings.push("What it reached is each class and the unsettled, added up.")
  }
  if (trash.planned !== trash.held + trash.tried) {
    findings.push(
      "What was to leave the inbox is what was held and what was tried."
    )
  }
  if (trash.tried !== trash.seen + trash.refused + trash.unknown) {
    findings.push(
      "Each one tried was seen where it was to go, refused or is unknown."
    )
  }
  if (outcome === "stopped") {
    if (why === null || why === "out-of-time") {
      findings.push("A run that stopped says what stopped it.")
    }
    if (
      found !== null ||
      reached > 0 ||
      trash.planned > 0 ||
      run.unreadSince !== null ||
      run.asksLeft !== undefined
    ) {
      findings.push(
        "A run that stopped listed, read and trashed nothing: found and unreadSince are null, and it has no asksLeft."
      )
    }
    return findings
  }
  if (found === null || reached > found) {
    findings.push(
      "It reached no more than it found, which a run that read says."
    )
  }
  if (why !== null && why !== "out-of-time") {
    findings.push("A run stopped for that read nothing.")
  }
  if (
    run.unreadSince !== null &&
    run.unreadSince > pacificDay(new Date(run.startedAt))
  ) {
    findings.push("What is unread came before the run began.")
  }
  const isWhole = why === null && found === reached && run.unreadSince === null
  if (outcome === "done" && !isWhole) {
    findings.push("A run that left anything unread is partly.")
  }
  if (outcome === "partly" && run.unreadSince === null) {
    findings.push("A run that did a part says since when mail is unread.")
  }
  return findings
}
