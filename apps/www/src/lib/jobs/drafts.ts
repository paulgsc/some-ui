/**
 * What I have typed into a pick's pass, fit note or debrief, or the scout form, and not yet
 * kept: one draft per form, under the owner its voice notes use
 * (`pickOwner`), so leaving the app halfway loses nothing (JB1). Drafts are
 * not the record: they live under a `localStorage` key of their own, never
 * go home or into a share, and a form's draft is cleared once the event
 * that settles it is recorded.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import {
  assertNever,
  onJson,
  openKept,
  salvageEntries,
  writeKept,
} from "@some-ui/core-utils"
import type { AdjacentFamily, Track } from "@some-ui/job-desk"
import {
  ADJACENT_FAMILIES,
  FRICTION,
  PASS_REASONS,
  TRACKS,
} from "@some-ui/job-desk"
import { z } from "zod"

import type { Draft, FrictionChip, PassReason } from "./model"
import { askOwner, pickOwner, scoutOwner } from "./voice-forms"

const DRAFTS_KEY = "some-ui:jobs:drafts"
/** Followed by 1, 2 …: an unreadable value, kept as it was found. */
const QUARANTINE_PREFIX = "some-ui:jobs:drafts:unreadable:"

export type PassDraft = {
  form: "pass"
  reasons: ReadonlyArray<PassReason>
  note: string
}

type FitDraft = { form: "fit"; note: string }

export type DebriefDraft = {
  form: "debrief"
  /** As typed; null while the form offers the timed minutes. */
  minutes: string | null
  friction: number | null
  chips: ReadonlyArray<FrictionChip>
  what: string
}

/**
 * What I began on an ask and haven't said (JC4): its last slide as I left it,
 * and the day I opened their page or my reply. Having one is what makes an
 * ask in progress, on this phone alone.
 */
export type AskDraft = {
  form: "ask"
  open: "scheduled" | "no-go" | null
  /** The day being set, `""` while none is. */
  day: string
  note: string
  /** Whether "not interested" is meant for every open ask of its job. */
  wholeJob: boolean
  /** The day I last opened what it is done with; opening is never doing. */
  openedOn: string | null
  /** What a message on a job board asks, as I paste it (`./board-message`); null while the field is shut. */
  asks: string | null
}

/** The scout form as I left it: my own, or one for a suggested job's posting. */
export type ScoutFormDraft = {
  form: "scout"
  url: string
  title: string
  why: string
  postingText: string
  location: string
  /** As its input has it; `""` while none is said. */
  posted: string
  notShown: boolean
  track: Track
  family: AdjacentFamily
}

export type FormDraft =
  | PassDraft
  | FitDraft
  | DebriefDraft
  | AskDraft
  | ScoutFormDraft

export type FormDrafts = Readonly<Record<string, FormDraft>>

const FormDraftSchema = z.discriminatedUnion("form", [
  z.object({
    form: z.literal("pass"),
    reasons: z.array(z.enum(PASS_REASONS)),
    note: z.string(),
  }),
  z.object({ form: z.literal("fit"), note: z.string() }),
  z.object({
    form: z.literal("debrief"),
    minutes: z.string().nullable(),
    friction: z.number().nullable(),
    chips: z.array(z.enum(FRICTION)),
    what: z.string(),
  }),
  z.object({
    form: z.literal("ask"),
    open: z.enum(["scheduled", "no-go"]).nullable(),
    day: z.string(),
    note: z.string(),
    wholeJob: z.boolean(),
    openedOn: z.string().nullable(),
    // One kept before #4715 has none.
    asks: z.string().nullable().default(null),
  }),
  z.object({
    form: z.literal("scout"),
    url: z.string(),
    title: z.string(),
    why: z.string(),
    postingText: z.string(),
    location: z.string(),
    posted: z.string(),
    notShown: z.boolean(),
    track: z.enum(TRACKS),
    family: z.enum(ADJACENT_FAMILIES),
  }),
])

function isForm<F extends FormDraft["form"]>(
  draft: FormDraft | undefined,
  form: F
): draft is Extract<FormDraft, { form: F }> {
  return draft?.form === form
}

/** `owner`'s draft of `form`, or null while there is none. */
export function draftOf<F extends FormDraft["form"]>(
  drafts: FormDrafts,
  owner: string,
  form: F
): Extract<FormDraft, { form: F }> | null {
  const draft = drafts[owner]
  return isForm(draft, form) ? draft : null
}

/** `draft` of an ask, or null when it says nothing. */
export const askDraftOrNone = (draft: AskDraft): AskDraft | null =>
  draft.open === null &&
  draft.day === "" &&
  draft.note === "" &&
  draft.openedOn === null &&
  draft.asks === null
    ? null
    : draft

export function withDraft(
  drafts: FormDrafts,
  owner: string,
  draft: FormDraft | null
): FormDrafts {
  if (draft !== null) return { ...drafts, [owner]: draft }
  if (!(owner in drafts)) return drafts
  return Object.fromEntries(
    Object.entries(drafts).filter(([key]) => key !== owner)
  )
}

/**
 * The draft an event settles, which it clears once kept: a pass, fit note
 * or debrief its own form's, and taking a pick the pass it was not.
 */
export function draftRecordedBy(event: Draft): string | null {
  switch (event.type) {
    case "passed":
    case "taken": {
      return pickOwner(event.day, event.pickId, "pass")
    }
    case "fit-note": {
      return pickOwner(event.day, event.pickId, "fit")
    }
    case "debrief": {
      return pickOwner(event.day, event.pickId, "debrief")
    }
    case "answered": {
      return event.answer === "later" ? null : askOwner(event.outcomeId)
    }
    case "scout": {
      return scoutOwner(event.scout.suggestionId)
    }
    // What I wrote to answer with stays: only the paste is settled (`./runtime`).
    case "message-read":
    case "archived":
    case "resume-ready":
    case "apply-opened":
    case "read":
    case "outcome":
    case "applied":
    case "mail-waiting":
    case "step-settled":
    case "going-on":
    case "mail-ties":
    case "suggested":
    case "step-booking":
    case "outcome-withdrawn":
    case "disagree":
    case "shared":
    case "arrived": {
      return null
    }
    default: {
      return assertNever(event)
    }
  }
}

/** The drafts, entry by entry: a draft it can't read is left out. */
const readEntries = onJson(
  salvageEntries((value): FormDraft | null => {
    const draft = FormDraftSchema.safeParse(value)
    return draft.success ? draft.data : null
  })
)

/**
 * The drafts kept on this phone, each entry read on its own, and whether
 * they may be written: a value with any entry it can't read is first copied
 * aside, and when that fails (or the storage throws) nothing is written over
 * it, so the drafts last only while Jobs stays open.
 */
export function readDrafts(storage: KeyedStorage): {
  drafts: FormDrafts
  writable: boolean
} {
  const kept = openKept(storage, DRAFTS_KEY, readEntries, {}, QUARANTINE_PREFIX)
  return { drafts: kept.value, writable: kept.writable }
}

/** False when the phone could not keep `drafts`. */
export function writeDrafts(
  storage: KeyedStorage,
  drafts: FormDrafts
): boolean {
  return writeKept(storage, DRAFTS_KEY, drafts, readEntries, QUARANTINE_PREFIX)
}
