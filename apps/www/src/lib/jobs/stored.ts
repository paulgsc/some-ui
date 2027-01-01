/**
 * The Jobs record as kept on the phone: one `localStorage` key. It is my own
 * record and the phone may hold its only copy, so nothing here writes over
 * what it could not read (as `packages/ui/aph/src/lib/stored.ts`):
 *
 * - a value that does not parse, or is another version, is moved aside to a
 *   key of its own (`QUARANTINE_PREFIX`) before the record starts again
 *   empty, and stays there;
 * - when even that is impossible (the storage throws), the record opens
 *   read-only and refuses every change.
 */
import type { KeyedStorage } from "@some-ui/core-utils"
import { isRecord, openRecord, writeRecord } from "@some-ui/core-utils"
import {
  AppliedPartSchema,
  BOARDS,
  DEBRIEF_RESULTS,
  DebriefMinutesSchema,
  AppointmentReadSchema,
  DigestSchema,
  FRICTION,
  FrictionSchema,
  JobBriefSchema,
  JobsRunSchema,
  MAX_POSTING_TEXT,
  NEXT_STEP_REASONS,
  OUTCOMES,
  PASS_REASONS,
  READINESS,
  TrackedSchema,
  WAITING_OUTCOMES,
} from "@some-ui/job-desk"
import { z } from "zod"

import { rowsAside } from "@/lib/held-list/aside"

import type { JobEvent, JobsState } from "./model"
import type { NoticeState } from "./notice"
import { NO_NOTICE } from "./notice"

export const STORAGE_KEY = "some-ui:jobs"
/** Followed by 1, 2 …: an unreadable value, kept as it was found. */
const QUARANTINE_PREFIX = "some-ui:jobs:unreadable:"
const VERSION = 1

const Stamp = { id: z.string(), at: z.string() }
/** A step settled from mail (JOBMAIL-ACT), as home records it. */
const Settled = {
  ...Stamp,
  type: z.literal("step-settled"),
  outcomeId: z.string(),
  due: z.string(),
  source: z.literal("mail"),
}
/** What mail says of a step's appointment (#4550), as home records it. */
const Booking = {
  ...Stamp,
  type: z.literal("step-booking"),
  outcomeId: z.string(),
  source: z.literal("mail"),
}
const PickRef = { day: z.string(), pickId: z.string(), fingerprint: z.string() }
const Ids = z.array(z.string())
const Answered = {
  ...Stamp,
  type: z.literal("answered"),
  outcomeId: z.string(),
  note: z.string().optional(),
}

/** Every kind of event this build reads: a `Record`, so a kind left out fails to compile. */
const KNOWN_TYPES: Readonly<Record<JobEvent["type"], true>> = {
  answered: true,
  applied: true,
  "apply-opened": true,
  archived: true,
  arrived: true,
  debrief: true,
  disagree: true,
  "fit-note": true,
  "going-on": true,
  "mail-ties": true,
  "mail-waiting": true,
  outcome: true,
  "outcome-withdrawn": true,
  passed: true,
  read: true,
  "resume-ready": true,
  scout: true,
  shared: true,
  "step-booking": true,
  "step-settled": true,
  suggested: true,
  taken: true,
}

/**
 * The kind of `raw`, an event, when this build doesn't know it (one a newer
 * home records): passed over on a read, where one of a known kind that
 * doesn't parse fails it (JOBMAIL-ACT, C2046). Null for any other.
 */
export function unknownKindOf(raw: unknown): string | null {
  if (typeof raw !== "object" || raw === null || !("type" in raw)) return null
  const { type } = raw
  return typeof type === "string" && !Object.hasOwn(KNOWN_TYPES, type)
    ? type
    : null
}

export const EventSchema: z.ZodType<JobEvent> = z.discriminatedUnion("type", [
  z.object({ ...Stamp, ...PickRef, type: z.literal("taken") }),
  z.object({ ...Stamp, ...PickRef, type: z.literal("archived") }),
  z.object({
    ...Stamp,
    ...PickRef,
    type: z.literal("passed"),
    reasons: z.array(z.enum(PASS_REASONS)),
    note: z.string(),
    voice: Ids,
  }),
  z.object({
    ...Stamp,
    ...PickRef,
    type: z.literal("fit-note"),
    note: z.string(),
    voice: Ids,
  }),
  z.object({ ...Stamp, ...PickRef, type: z.literal("resume-ready") }),
  z.object({ ...Stamp, ...PickRef, type: z.literal("apply-opened") }),
  z.object({ ...Stamp, ...PickRef, type: z.literal("read") }),
  z.object({
    ...Stamp,
    ...PickRef,
    type: z.literal("debrief"),
    minutes: DebriefMinutesSchema.nullable(),
    friction: FrictionSchema.nullable(),
    chips: z.array(z.enum(FRICTION)),
    what: z.string(),
    voice: Ids,
    result: z.enum(DEBRIEF_RESULTS),
  }),
  z.object({
    ...Stamp,
    type: z.literal("outcome"),
    fingerprint: z.string(),
    event: z.enum(OUTCOMES),
    on: z.string(),
    note: z.string(),
    source: z.literal("mail").optional(),
  }),
  z.object({
    ...Stamp,
    type: z.literal("applied"),
    fingerprint: z.string(),
    company: AppliedPartSchema,
    title: AppliedPartSchema,
    location: AppliedPartSchema,
    board: z.enum(BOARDS),
    on: z.string(),
    note: z.string(),
    source: z.literal("mail"),
  }),
  z.object({
    ...Stamp,
    type: z.literal("mail-waiting"),
    company: AppliedPartSchema,
    event: z.enum(WAITING_OUTCOMES),
    on: z.string(),
    note: z.string(),
    source: z.literal("mail"),
  }),
  z.discriminatedUnion("settled", [
    z.object({
      ...Settled,
      settled: z.literal("scheduled"),
      on: z.string().optional(),
      evidence: z.enum(["booking", "invite"]),
    }),
    z.object({
      ...Settled,
      settled: z.literal("done"),
      evidence: z.literal("completed"),
    }),
    z.object({ ...Settled, settled: z.literal("lapsed") }),
  ]),
  z.discriminatedUnion("says", [
    z.object({
      ...Booking,
      says: z.literal("booked"),
      appointment: AppointmentReadSchema,
    }),
    z.object({ ...Booking, says: z.literal("cancelled") }),
  ]),
  z.object({
    ...Stamp,
    type: z.literal("going-on"),
    fingerprint: z.string(),
    on: z.string(),
    source: z.literal("mail"),
  }),
  z.object({
    ...Stamp,
    type: z.literal("mail-ties"),
    on: z.string(),
    role: z.string().nullable(),
    cleaned: z.number(),
    sender: z.object({ site: z.string(), isLikeName: z.boolean() }).nullable(),
    ties: z.array(z.object({ is: z.string(), code: z.string() })),
    source: z.literal("mail"),
  }),
  z.object({
    ...Stamp,
    type: z.literal("suggested"),
    company: z.string(),
    title: z.string(),
    location: z.string(),
    pay: z.string().nullable(),
    board: z.enum(BOARDS),
    on: z.string(),
    source: z.literal("mail"),
  }),
  z.object({
    ...Stamp,
    type: z.literal("outcome-withdrawn"),
    outcomeId: z.string(),
  }),
  z.discriminatedUnion("answer", [
    z.object({
      ...Answered,
      answer: z.literal("scheduled"),
      on: z.string().optional(),
    }),
    z.object({ ...Answered, answer: z.literal("done") }),
    z.object({
      ...Answered,
      answer: z.literal("go"),
      readiness: z.enum(READINESS).optional(),
    }),
    z.object({
      ...Answered,
      answer: z.literal("no-go"),
      reason: z.enum(NEXT_STEP_REASONS),
      voice: Ids.optional(),
    }),
    z.object({ ...Answered, answer: z.literal("later") }),
  ]),
  z.object({
    ...Stamp,
    type: z.literal("disagree"),
    day: z.string(),
    fingerprint: z.string(),
    note: z.string(),
  }),
  z.object({
    ...Stamp,
    type: z.literal("scout"),
    scout: z
      .object({
        id: z.string(),
        url: z.string(),
        title: z.string(),
        why: z.string(),
        postingText: z.string().max(MAX_POSTING_TEXT).nullable(),
        location: z.string().optional(),
        postedOn: z.string().nullable().optional(),
        suggestionId: z.string().optional(),
      })
      .and(TrackedSchema),
    voice: Ids,
  }),
  z.object({
    ...Stamp,
    type: z.literal("shared"),
    kind: z.enum(["decisions", "scouts"]),
    day: z.string(),
    file: z.string(),
    through: z.number(),
    voice: Ids,
    untouched: Ids.optional(),
  }),
  z.object({ ...Stamp, type: z.literal("arrived"), shareId: z.string() }),
])

/** One kind of notice (`./notice`). */
const NoticeOfKind = z.object({
  wanted: z.boolean(),
  filed: z.string().nullable(),
  unoffered: z.boolean(),
})

/** A voice note as the record keeps it. */
const VoiceNoteSchema = z.object({
  id: z.string(),
  mimeType: z.string(),
  durationMs: z.number(),
  owner: z.string(),
  at: z.string().optional(),
  standing: z.enum(["earlier", "set-aside"]).optional(),
  setAsideAt: z.string().optional(),
  filed: z.object({ ref: z.string(), at: z.string() }).optional(),
})

const VoiceEntrySchema = z.object({
  item: VoiceNoteSchema,
  supersedes: z.string().nullable(),
  /** It is from a record moved aside, whose log went with it. */
  aside: z.literal(true).optional(),
})

/** A note's entry as it was put beside its audio (KS1); null when unreadable. */
export const readVoiceEntry = (
  value: unknown
): z.infer<typeof VoiceEntrySchema> | null =>
  VoiceEntrySchema.safeParse(value).data ?? null

/** The notes in a record moved aside, for a sound nothing names (KS1). */
export const voiceAside = (
  storage: KeyedStorage
): ReturnType<typeof rowsAside<z.infer<typeof VoiceNoteSchema>>> =>
  rowsAside({
    storage,
    prefix: QUARANTINE_PREFIX,
    rows: (record) => (isRecord(record) ? record.voice : undefined),
    read: (row) => VoiceNoteSchema.safeParse(row).data ?? null,
  })

const StoredSchema = z.object({
  v: z.literal(VERSION),
  digests: z.array(DigestSchema),
  current: z.string().nullable(),
  firstOpened: z.record(z.string(), z.string()),
  log: z.array(EventSchema),
  // A record kept before briefs came home has none. Each is a copy of home's,
  // so one this build can't read is left out, and the phone then reads them
  // all from home again (`parse`), each kept once by name.
  briefs: z
    .array(z.object({ name: z.string(), file: z.unknown() }))
    .default([])
    .transform((briefs) =>
      briefs.flatMap(({ name, file }) => {
        const read = JobBriefSchema.safeParse(file)
        return read.success ? [{ name, file: read.data }] : []
      })
    ),
  voice: z.array(VoiceNoteSchema),
  // A record kept by the first Jobs build has no `home`: nothing there yet.
  // One kept before HF8 (#2182) carries a `kept` switch, which is dropped.
  home: z
    .object({
      held: Ids,
      refused: z.array(z.object({ id: z.string(), why: z.string() })),
      // A record kept before files went home has none.
      refusedFiles: z.array(z.string()).default([]),
      // A record kept before #4311 names no version: its refusals go again.
      refusedBy: z.string().nullable().default(null),
      // A record kept before the phone noted when home last answered has none.
      lookedAt: z.iso.datetime().nullable().default(null),
      // A copy of home's word, as the runs are: one it can't read is no yes.
      asksLeftAt: z.iso.datetime().nullable().default(null).catch(null),
      asksLeftAside: z.iso.datetime().nullable().default(null).catch(null),
      // A record kept before the phone read the runs' records has none. Each
      // is a copy of home's, so one this build can't read is left out rather
      // than setting the whole record aside.
      runs: z
        .array(z.unknown())
        .nullable()
        .default(null)
        .transform((runs) =>
          runs === null
            ? null
            : runs.flatMap((run) => {
                const read = JobsRunSchema.safeParse(run)
                return read.success ? [read.data] : []
              })
        ),
      // A record kept before the phone could be told of a run has none, and
      // one kept before the kinds of notice holds the run's alone.
      notice: z
        .union([
          z.object({
            token: z.string().nullable(),
            kinds: z.object({ run: NoticeOfKind, reply: NoticeOfKind }),
          }),
          z
            .object({
              wanted: z.boolean(),
              token: z.string().nullable(),
              filed: z.string().nullable(),
            })
            .transform(({ wanted, token, filed }): NoticeState => ({
              token,
              kinds: {
                ...NO_NOTICE.kinds,
                run: { wanted, filed, unoffered: false },
              },
            })),
        ])
        .default(NO_NOTICE),
      // A record kept before briefs came home reads them from the first.
      briefsAfter: z.string().nullable().default(null),
      briefsUnread: z.array(z.string()).default([]),
      briefsUnreadBy: z.string().nullable().default(null),
      // A record kept before #3830 may be one that was reset and never read
      // home's whole copy: it reads it once.
      recordRead: z.boolean().default(false),
      recordLacks: z.number().default(0),
      unvouched: Ids.default([]),
      // A record kept before TP1 took nothing in from another phone.
      received: Ids.default([]),
      takenFiles: z.array(z.string()).default([]),
    })
    .default({
      held: [],
      refused: [],
      refusedFiles: [],
      refusedBy: null,
      lookedAt: null,
      asksLeftAt: null,
      asksLeftAside: null,
      runs: null,
      notice: NO_NOTICE,
      briefsAfter: null,
      briefsUnread: [],
      briefsUnreadBy: null,
      recordRead: false,
      recordLacks: 0,
      unvouched: [],
      received: [],
      takenFiles: [],
    }),
  // A record kept before shares noted where they began has none.
  carried: z.record(z.string(), z.number()).default({}),
  // One kept before #4388 goes by when each file was filed.
  untouched: z.record(z.string(), z.array(z.string())).default({}),
  before: z.record(z.string(), z.array(z.string())).default({}),
})

/**
 * What opening the storage found: a record (`kept`, or `empty` when there
 * was none or an unreadable one was moved aside), or `unreadable` when the
 * storage itself threw and nothing may be written.
 */
export type Opened =
  | { kind: "kept"; state: JobsState }
  | { kind: "empty" }
  | { kind: "unreadable" }

/**
 * The build this is, as a brief it couldn't read is named against
 * (`home.briefsUnreadBy`); null in a build that doesn't say.
 */
export const THIS_BUILD: string | null =
  import.meta.env.VITE_BUILD_COMMIT || null

/** How many briefs a kept record lists, read or not. */
const BriefCount = z.object({ briefs: z.array(z.unknown()).default([]) })

/**
 * The kept record, as `build` opens it. A brief the record names as unread
 * by another build, or one kept that this build can't read, sends the phone
 * back to read every brief from the first (`briefsAfter`), once per build:
 * a build that can read it gets it, and one that can't doesn't read the
 * whole history again on every open.
 */
const parseFor =
  (build: string | null) =>
  (raw: string): JobsState | null => {
    try {
      const json: unknown = JSON.parse(raw)
      const stored = StoredSchema.safeParse(json)
      if (!stored.success) return null
      const {
        digests,
        current,
        firstOpened,
        log,
        briefs,
        voice,
        home,
        carried,
        untouched,
        before,
      } = stored.data
      const listed = BriefCount.safeParse(json).data?.briefs.length ?? 0
      const unreadByAnother =
        home.briefsUnread.length > 0 && home.briefsUnreadBy !== build
      // Read again once per build: the read is this build's from now on, so an
      // open before it finishes carries on from where it stopped.
      const reread =
        listed > briefs.length || unreadByAnother
          ? {
              ...home,
              briefsAfter: null,
              ...(unreadByAnother ? { briefsUnreadBy: build } : {}),
            }
          : home
      return {
        digests,
        current,
        firstOpened,
        log,
        briefs,
        voice,
        home: reread,
        carried,
        untouched,
        before,
      }
    } catch {
      return null
    }
  }

export function openStored(
  storage: KeyedStorage,
  build: string | null = THIS_BUILD
): Opened {
  const opened = openRecord(
    storage,
    STORAGE_KEY,
    parseFor(build),
    QUARANTINE_PREFIX
  )
  if (opened.kind === "kept") return { kind: "kept", state: opened.value }
  return opened.kind === "moved" ? { kind: "empty" } : opened
}

/** Whether the phone kept `state`; false leaves the old value as it was. */
export function writeStored(storage: KeyedStorage, state: JobsState): boolean {
  try {
    const text = JSON.stringify({ v: VERSION, ...state })
    return writeRecord(storage, STORAGE_KEY, text, parseFor(THIS_BUILD))
  } catch {
    return false
  }
}
