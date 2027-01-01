/**
 * Every limit the phone can reach, each on the Settings page of its concern
 * (paulgsc/some-ui#2121, SM2): the row's words (`./words`), the bounds in
 * code it shows (`sources`, which `__tests__/coverage.test.ts` holds against
 * the code), and a read of where it stands, from the store that keeps it and
 * never from a copy. Phone-only (`build.paths.ts`): Settings' concern pages
 * are the APK's, and most of these stores exist only there.
 *
 * `limits` runs the reads: one snapshot per page load, which a page refreshes
 * when it opens. A read that fails says so on its row and is reported
 * (`reportFailure`); the others still show.
 */
import { CONTENT_CACHES, formatSize } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { NoEdge } from "@some-ui/shared"
import type { TopikKeptCounts } from "@some-ui/topik"
import type { BlobShelf } from "@some-ui/voice-capture"

import type { FileRoutesByTo } from "@/routeTree.gen"
import { hasAudience } from "@/lib/build-profile"
import type { JobsState } from "@/lib/jobs/model"
import type { Of } from "@/lib/my-data/model"

import type { LimitWords, NO_PAGE } from "./words"
import { HOME_LIMITS, LIMITS_WORDS, PHONE_LIMITS, STATUS_LIMITS } from "./words"

/** The Settings concerns that show limits (`lib/front-desk`'s ids). */
export type LimitConcern = "phone" | "home" | "status"

/** How a row's numbers read: a count, a size, or days. */
type Unit = "count" | "bytes" | "days"

/** Where a limit stands: `kept` is `null` when there is nothing to count. */
export type LimitCount = {
  readonly kept: number | null
  readonly limit: number
}

/**
 * A page with no part to fill in its path: what a row can open as it stands.
 */
export type Page = Exclude<keyof FileRoutesByTo, `${string}$${string}`>

/**
 * Where a row opens (#3976, the open edge of #3981): the page that shows
 * what it counts, a kind of recording's page in My data, or none, with why
 * (`NO_PAGE`). Required, so a new row can't land as dead text.
 */
export type LimitOpens =
  | { readonly kind: "page"; readonly to: Page }
  | { readonly kind: "recordings"; readonly of: Of }
  | NoEdge<keyof typeof NO_PAGE>

export type LimitRow = {
  readonly id: string
  readonly concern: LimitConcern
  readonly words: LimitWords
  readonly unit: Unit
  readonly opens: LimitOpens
  /**
   * Each bound in code this row shows, as `<path from the repo root>#<name>`:
   * the constant, or the argument a `boundedList` or audio shelf is given.
   */
  readonly sources: ReadonlyArray<string>
  readonly read: () => Promise<LimitCount>
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The bytes a shelf's audio holds, read from the shelf. */
async function shelfBytes(shelf: BlobShelf): Promise<number> {
  const blobs = await Promise.all(
    (await shelf.ids()).map((id) => shelf.get(id))
  )
  return blobs.reduce((sum, blob) => sum + (blob?.size ?? 0), 0)
}

async function topik(): Promise<TopikKeptCounts> {
  const { topikKeptCounts } = await import("@some-ui/topik")
  return topikKeptCounts()
}

/** Korean's shelf as its list shows it: what home holds and what waits here. */
async function shelfCount(): Promise<LimitCount> {
  const { phoneShelf } = await import("@/lib/shelf-home")
  const shelf = phoneShelf()
  if (shelf === undefined) throw new Error("this build keeps no shelf")
  const { items, cap } = await shelf.list()
  return { kept: items.length, limit: cap }
}

async function jobsKept(): Promise<JobsState | null> {
  const [{ openStored }, { browserLocalStorage }] = await Promise.all([
    import("@/lib/jobs/stored"),
    import("@/lib/tenant/storage"),
  ])
  const opened = openStored(browserLocalStorage)
  if (opened.kind === "unreadable") throw new Error("jobs record unreadable")
  return opened.kind === "kept" ? opened.state : null
}

const none = (why: keyof typeof NO_PAGE): LimitOpens => ({
  kind: "none",
  why,
})
/** The phone's pages, in a build that has them (A3); elsewhere, none. */
const PAGES = hasAudience("apk")
const page = (to: Page): LimitOpens =>
  PAGES ? { kind: "page", to } : none("notHere")
const recordings = (of: Of): LimitOpens =>
  PAGES ? { kind: "recordings", of } : none("notHere")

const WWW = "apps/www/src/lib"
const TOPIK = "packages/ui/topik/src/lib/topik"
/** Where every content cache names its cap (`ContentKind`, #3983). */
const CONTENT_CACHE = "packages/core-utils/src/lib/content-cache.ts"

/** A desk of takes: how many it keeps now, against its cap. */
const deskCount = (
  desk: { readonly held: () => number },
  limit: number
): LimitCount => ({ kept: desk.held(), limit })

export const LIMIT_ROWS: ReadonlyArray<LimitRow> = [
  {
    id: "storage",
    concern: "phone",
    words: PHONE_LIMITS.storage,
    unit: "bytes",
    opens: page("/settings/data/phone"),
    sources: [`${WWW}/device-backend/storage/index.ts#ANDROID_BACKUP_BUDGET`],
    read: async (): Promise<LimitCount> => {
      const [{ deviceBackend }, { storageUse }] = await Promise.all([
        import("@/lib/device-backend/boot"),
        import("@/lib/device-backend/storage"),
      ])
      const { context } = await deviceBackend()
      const use = await storageUse(context.db, context.budget)
      return {
        kept: use.databaseBytes + use.webViewBytes,
        limit: use.quotaBytes,
      }
    },
  },
  {
    id: "clock",
    concern: "phone",
    words: PHONE_LIMITS.clock,
    unit: "count",
    opens: page("/clock"),
    sources: [`${WWW}/clock/records.ts#CLOCK_RECORDS_MAX`],
    read: async (): Promise<LimitCount> => {
      const { clockRecords, CLOCK_RECORDS_MAX } =
        await import("@/lib/clock/records")
      return { kept: clockRecords().length, limit: CLOCK_RECORDS_MAX }
    },
  },
  {
    id: "reflections",
    concern: "phone",
    words: PHONE_LIMITS.reflections,
    unit: "count",
    opens: page("/sessions"),
    sources: [`${WWW}/session-reflection/policy.ts#REFLECTION_LIMIT`],
    read: async (): Promise<LimitCount> => {
      const [{ reflections }, { REFLECTION_LIMIT }] = await Promise.all([
        import("@/lib/session-reflection"),
        import("@/lib/session-reflection/policy"),
      ])
      return {
        kept: reflections.getSnapshot().kept.length,
        limit: REFLECTION_LIMIT,
      }
    },
  },
  {
    id: "reflectionVoice",
    concern: "phone",
    words: PHONE_LIMITS.reflectionVoice,
    unit: "bytes",
    opens: recordings("reflection"),
    sources: [
      `${WWW}/reflection-voice/budget.ts#REFLECTION_AUDIO_MAX_BYTES`,
      `${WWW}/reflection-voice/index.ts#REFLECTION_AUDIO_MAX_BYTES`,
    ],
    read: async (): Promise<LimitCount> => {
      const [{ reflectionAudio }, { REFLECTION_AUDIO_MAX_BYTES }] =
        await Promise.all([
          import("@/lib/reflection-voice"),
          import("@/lib/reflection-voice/budget"),
        ])
      return {
        kept: await shelfBytes(reflectionAudio()),
        limit: REFLECTION_AUDIO_MAX_BYTES,
      }
    },
  },
  {
    id: "sharedMarks",
    concern: "phone",
    words: PHONE_LIMITS.sharedMarks,
    unit: "count",
    opens: page("/sessions"),
    sources: [`${WWW}/session-reflection/index.ts#SHARED_LIMIT`],
    read: async (): Promise<LimitCount> => {
      const { reflections, SHARED_LIMIT } =
        await import("@/lib/session-reflection")
      return {
        kept: reflections.getSnapshot().shared.length,
        limit: SHARED_LIMIT,
      }
    },
  },
  {
    id: "sceneNotes",
    concern: "phone",
    words: PHONE_LIMITS.sceneNotes,
    unit: "count",
    opens: recordings("scene"),
    sources: [
      `${WWW}/scene-voice/budget.ts#SCENE_NOTES_KEPT`,
      `${WWW}/scene-voice/budget.ts#SCENE_NOTES_MAX`,
      `${WWW}/scene-voice/budget.ts#SCENE_AUDIO_MAX_BYTES`,
      `${WWW}/scene-voice/index.ts#SCENE_NOTES_KEPT`,
      `${WWW}/scene-voice/index.ts#SCENE_AUDIO_MAX_BYTES`,
    ],
    read: async (): Promise<LimitCount> => {
      const [{ keptSceneNotes }, { SCENE_NOTES_KEPT }] = await Promise.all([
        import("@/lib/scene-voice"),
        import("@/lib/scene-voice/budget"),
      ])
      return { kept: keptSceneNotes(), limit: SCENE_NOTES_KEPT }
    },
  },
  {
    id: "lensTakes",
    concern: "phone",
    words: PHONE_LIMITS.lensTakes,
    unit: "count",
    opens: recordings("lens"),
    sources: [`${WWW}/lens-takes/budget.ts#LENS_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const [{ lensTakesDesk }, { LENS_TAKES_MAX }] = await Promise.all([
        import("@/lib/lens-takes"),
        import("@/lib/lens-takes/budget"),
      ])
      return deskCount(lensTakesDesk, LENS_TAKES_MAX)
    },
  },
  {
    id: "hunchTakes",
    concern: "phone",
    words: PHONE_LIMITS.hunchTakes,
    unit: "count",
    opens: recordings("hunch"),
    sources: [`${WWW}/hunch-takes/budget.ts#HUNCH_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const [{ hunchTakesDesk }, { HUNCH_TAKES_MAX }] = await Promise.all([
        import("@/lib/hunch-takes"),
        import("@/lib/hunch-takes/budget"),
      ])
      return deskCount(hunchTakesDesk, HUNCH_TAKES_MAX)
    },
  },
  {
    id: "spoken",
    concern: "phone",
    words: PHONE_LIMITS.spoken,
    unit: "count",
    opens: recordings("soundbite"),
    sources: [`${WWW}/speak/index.ts#SPOKEN_MAX`],
    read: async (): Promise<LimitCount> => {
      const { speakDesk, SPOKEN_MAX } = await import("@/lib/speak")
      return deskCount(speakDesk, SPOKEN_MAX)
    },
  },
  {
    id: "quickfireTakes",
    concern: "phone",
    words: PHONE_LIMITS.quickfireTakes,
    unit: "count",
    opens: recordings("quickfire"),
    sources: [`${WWW}/quickfire/budget.ts#QUICKFIRE_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const [{ quickfireDesk }, { QUICKFIRE_TAKES_MAX }] = await Promise.all([
        import("@/lib/quickfire"),
        import("@/lib/quickfire/budget"),
      ])
      return deskCount(quickfireDesk, QUICKFIRE_TAKES_MAX)
    },
  },
  {
    id: "dayTakes",
    concern: "phone",
    words: PHONE_LIMITS.dayTakes,
    unit: "count",
    opens: recordings("day"),
    sources: [`${WWW}/day-takes/budget.ts#DAY_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const [{ dayTakesDesk }, { DAY_TAKES_MAX }] = await Promise.all([
        import("@/lib/day-takes"),
        import("@/lib/day-takes/budget"),
      ])
      return deskCount(dayTakesDesk, DAY_TAKES_MAX)
    },
  },
  {
    id: "lensRecord",
    concern: "phone",
    words: PHONE_LIMITS.lensRecord,
    unit: "count",
    opens: none("lensRecord"),
    sources: [`${TOPIK}/adapter/lens-record-store/index.ts#LENS_RECORD_MAX`],
    read: async () => (await topik()).lensRecord,
  },
  {
    id: "leetypeTakes",
    concern: "phone",
    words: PHONE_LIMITS.leetypeTakes,
    unit: "count",
    opens: recordings("leetype"),
    sources: [`${WWW}/leetype-takes/index.ts#LEETYPE_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const { leetypeTakesDesk, LEETYPE_TAKES_MAX } =
        await import("@/lib/leetype-takes")
      return deskCount(leetypeTakesDesk, LEETYPE_TAKES_MAX)
    },
  },
  {
    id: "leetypeNotes",
    concern: "phone",
    words: PHONE_LIMITS.leetypeNotes,
    unit: "count",
    opens: recordings("leetype"),
    sources: [`${WWW}/leetype-takes/index.ts#LEETYPE_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const { leetypeNotes, LEETYPE_TAKES_MAX } =
        await import("@/lib/leetype-takes")
      return { kept: leetypeNotes().length, limit: LEETYPE_TAKES_MAX }
    },
  },
  {
    id: "ideaTakes",
    concern: "phone",
    words: PHONE_LIMITS.ideaTakes,
    unit: "count",
    opens: recordings("studio"),
    sources: [`${WWW}/idea-takes/index.ts#IDEA_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const { ideaTakesDesk, IDEA_TAKES_MAX } = await import("@/lib/idea-takes")
      return deskCount(ideaTakesDesk, IDEA_TAKES_MAX)
    },
  },
  {
    id: "ideaBundleTakes",
    concern: "phone",
    words: PHONE_LIMITS.ideaBundleTakes,
    unit: "count",
    opens: recordings("studio"),
    sources: [`${WWW}/idea-takes/index.ts#IDEA_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const { ideaBundleDesk, IDEA_TAKES_MAX } =
        await import("@/lib/idea-takes")
      return deskCount(ideaBundleDesk, IDEA_TAKES_MAX)
    },
  },
  {
    id: "ideaRedoTakes",
    concern: "phone",
    words: PHONE_LIMITS.ideaRedoTakes,
    unit: "count",
    opens: recordings("studio"),
    sources: [`${WWW}/idea-takes/index.ts#IDEA_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const { ideaRedoDesk, IDEA_TAKES_MAX } = await import("@/lib/idea-takes")
      return deskCount(ideaRedoDesk, IDEA_TAKES_MAX)
    },
  },
  {
    id: "libraryTakes",
    concern: "phone",
    words: PHONE_LIMITS.libraryTakes,
    unit: "count",
    opens: page("/journal/takes"),
    sources: [`${WWW}/library-takes/index.ts#LIBRARY_TAKES_MAX`],
    read: async (): Promise<LimitCount> => {
      const { libraryTakesDesk, LIBRARY_TAKES_MAX } =
        await import("@/lib/library-takes")
      return deskCount(libraryTakesDesk, LIBRARY_TAKES_MAX)
    },
  },
  {
    id: "videoNotes",
    concern: "phone",
    words: PHONE_LIMITS.videoNotes,
    unit: "count",
    opens: page("/journal/video-notes"),
    sources: [`${WWW}/episode-feedback/video-notes/store.ts#VIDEO_NOTES_MAX`],
    read: async (): Promise<LimitCount> => {
      const { readWorking, VIDEO_NOTES_MAX } =
        await import("@/lib/episode-feedback/video-notes/store")
      const working = readWorking()
      return {
        kept: working.kind === "working" ? working.notes.length : 0,
        limit: VIDEO_NOTES_MAX,
      }
    },
  },
  {
    id: "videoNoteTakes",
    concern: "phone",
    words: PHONE_LIMITS.videoNoteTakes,
    unit: "count",
    opens: page("/journal/video-notes"),
    sources: [
      `${WWW}/episode-feedback/video-notes/takes.ts#VIDEO_NOTE_TAKES_MAX`,
    ],
    read: async (): Promise<LimitCount> => {
      const { videoNoteTakesDesk, VIDEO_NOTE_TAKES_MAX } =
        await import("@/lib/episode-feedback/video-notes/takes")
      return deskCount(videoNoteTakesDesk, VIDEO_NOTE_TAKES_MAX)
    },
  },
  {
    id: "wordSets",
    concern: "phone",
    words: PHONE_LIMITS.wordSets,
    unit: "count",
    opens: page("/settings/data/word-sets"),
    sources: [`${CONTENT_CACHE}#CONTENT_CACHES.wordSets`],
    read: async (): Promise<LimitCount> => {
      const { kept, limit } = (await topik()).wordSets
      return { kept, limit }
    },
  },
  {
    id: "readings",
    concern: "phone",
    words: PHONE_LIMITS.readings,
    unit: "count",
    opens: none("readings"),
    sources: [`${CONTENT_CACHE}#CONTENT_CACHES.readings`],
    read: async (): Promise<LimitCount> => {
      const [{ readingsKept }, { browserLocalStorage }] = await Promise.all([
        import("@some-ui/rust-rounds"),
        import("@/lib/tenant/storage"),
      ])
      return {
        kept: readingsKept(browserLocalStorage).length,
        limit: CONTENT_CACHES.readings.cap,
      }
    },
  },
  {
    id: "quickfireSets",
    concern: "phone",
    words: PHONE_LIMITS.quickfireSets,
    unit: "count",
    opens: none("quickfireSets"),
    sources: [`${CONTENT_CACHE}#CONTENT_CACHES.quickfireSets`],
    read: async (): Promise<LimitCount> => ({
      kept: (await import("@/lib/quickfire")).phoneQuickfireStore().sets()
        .length,
      limit: CONTENT_CACHES.quickfireSets.cap,
    }),
  },
  {
    id: "practiceDays",
    concern: "phone",
    words: PHONE_LIMITS.practiceDays,
    unit: "count",
    opens: none("practiceDays"),
    sources: [`${TOPIK}/read-aloud/records/index.ts#RECORD_DAYS`],
    read: async () => (await topik()).practiceDays,
  },
  {
    id: "lastDrama",
    concern: "phone",
    words: PHONE_LIMITS.lastDrama,
    unit: "days",
    opens: none("lastDrama"),
    sources: [`${TOPIK}/adapter/last-drama-store/index.ts#LAST_DRAMA_TTL_MS`],
    read: async (): Promise<LimitCount> => {
      const { ageMs, keptMs } = (await topik()).lastDrama
      return {
        kept: ageMs === null ? null : Math.floor(ageMs / DAY_MS),
        limit: Math.floor(keptMs / DAY_MS),
      }
    },
  },
  {
    id: "shelfKorean",
    concern: "phone",
    words: PHONE_LIMITS.shelfKorean,
    unit: "count",
    opens: none("shelfKorean"),
    sources: [`${WWW}/device-backend/handlers/shelf/index.ts#SHELF_CAP`],
    read: shelfCount,
  },
  {
    id: "shelfKoreanSize",
    concern: "phone",
    words: PHONE_LIMITS.shelfKoreanSize,
    unit: "bytes",
    opens: none("shelfKoreanSize"),
    sources: [
      `${WWW}/device-backend/handlers/shelf/index.ts#SHELF_BODY_MAX_BYTES`,
    ],
    // Nothing here counts toward it: each thing kept is held to it alone.
    read: async (): Promise<LimitCount> => {
      const { SHELF_BODY_MAX_BYTES } =
        await import("@/lib/device-backend/handlers/shelf")
      return { kept: null, limit: SHELF_BODY_MAX_BYTES }
    },
  },
  {
    id: "jobDigests",
    concern: "phone",
    words: PHONE_LIMITS.jobDigests,
    unit: "count",
    opens: page("/jobs"),
    sources: [`${WWW}/jobs/model.ts#DIGESTS_KEPT`],
    read: async (): Promise<LimitCount> => {
      const [state, { DIGESTS_KEPT }] = await Promise.all([
        jobsKept(),
        import("@/lib/jobs/model"),
      ])
      return { kept: state?.digests.length ?? 0, limit: DIGESTS_KEPT }
    },
  },
  {
    id: "jobRuns",
    concern: "phone",
    words: PHONE_LIMITS.jobRuns,
    unit: "count",
    opens: page("/jobs"),
    sources: [`${WWW}/jobs/model.ts#RUNS_KEPT`],
    read: async (): Promise<LimitCount> => {
      const [state, { RUNS_KEPT }] = await Promise.all([
        jobsKept(),
        import("@/lib/jobs/model"),
      ])
      return { kept: state?.home.runs?.length ?? 0, limit: RUNS_KEPT }
    },
  },
  {
    id: "jobVoice",
    concern: "phone",
    words: PHONE_LIMITS.jobVoice,
    unit: "bytes",
    opens: recordings("jobs"),
    sources: [`${WWW}/jobs/index.ts#JOB_VOICE_MAX_BYTES`],
    read: async (): Promise<LimitCount> => {
      const { jobVoiceAudio, JOB_VOICE_MAX_BYTES } = await import("@/lib/jobs")
      return {
        kept: await shelfBytes(jobVoiceAudio()),
        limit: JOB_VOICE_MAX_BYTES,
      }
    },
  },
  {
    id: "voiceWaiting",
    concern: "home",
    words: HOME_LIMITS.voiceWaiting,
    unit: "bytes",
    opens: page("/settings/home"),
    sources: [`${WWW}/voice-home/index.ts#VOICE_HOME_MAX_BYTES`],
    read: async (): Promise<LimitCount> => {
      const { voiceHomeAudio, VOICE_HOME_MAX_BYTES } =
        await import("@/lib/voice-home")
      return {
        kept: await shelfBytes(voiceHomeAudio()),
        limit: VOICE_HOME_MAX_BYTES,
      }
    },
  },
  {
    id: "failureLog",
    concern: "status",
    words: STATUS_LIMITS.failureLog,
    unit: "count",
    opens: page("/settings/status"),
    sources: [`${WWW}/failure-log/index.ts#FAILURE_LOG_CAP`],
    read: async (): Promise<LimitCount> => {
      const { failureLogSnapshot, FAILURE_LOG_CAP } =
        await import("@/lib/failure-log")
      return { kept: failureLogSnapshot().length, limit: FAILURE_LOG_CAP }
    },
  },
  {
    id: "appEvents",
    concern: "status",
    words: STATUS_LIMITS.appEvents,
    unit: "count",
    opens: page("/settings/status"),
    sources: [`${WWW}/app-events/index.ts#APP_EVENTS_WAITING`],
    read: async (): Promise<LimitCount> => {
      const { appEventsWaiting, APP_EVENTS_WAITING } =
        await import("@/lib/app-events")
      return { kept: appEventsWaiting().length, limit: APP_EVENTS_WAITING }
    },
  },
]

const amount = (unit: Unit, n: number): string => {
  if (unit === "bytes") return formatSize(n)
  if (unit === "days") {
    return n < 1 ? LIMITS_WORDS.underADay : LIMITS_WORDS.days(n)
  }
  return String(n)
}

/** Where `row` stands at `count`, as its page says it. */
export function standingOf(
  row: Pick<LimitRow, "words" | "unit">,
  count: LimitCount
): string {
  const limit = amount(row.unit, count.limit)
  if (count.kept === null) {
    return row.words.nothing?.(limit) ?? row.words.standing("0", limit)
  }
  return row.words.standing(amount(row.unit, count.kept), limit)
}

export type LimitReading =
  | { readonly kind: "counting" }
  | { readonly kind: "counted"; readonly count: LimitCount }
  | { readonly kind: "unread" }

/** Each row's reading, by its id; a row not read yet is absent. */
export type LimitsSnapshot = Readonly<Partial<Record<string, LimitReading>>>

export type Limits = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => LimitsSnapshot
  /**
   * Reads `concern`'s rows again. A read that lands after a newer refresh of
   * the same row began is dropped: the newer one says where it stands.
   */
  refresh: (concern: LimitConcern) => Promise<void>
  /**
   * A pull's read again (PULL1): `refresh`, rejecting when any of
   * `concern`'s rows could not be counted, so the pull says so.
   */
  checkAgain: (concern: LimitConcern) => Promise<void>
}

export function createLimits(rows: ReadonlyArray<LimitRow>): Limits {
  let snapshot: LimitsSnapshot = {}
  /** Each row's newest refresh: a read from an older one is stale. */
  const generations = new Map<string, number>()
  const listeners = new Set<() => void>()

  const set = (id: string, reading: LimitReading): void => {
    snapshot = { ...snapshot, [id]: reading }
    for (const listener of listeners) listener()
  }

  /** Reads `row`, and answers what this read found, stale or not. */
  const readRow = async (row: LimitRow): Promise<LimitReading> => {
    const generation = (generations.get(row.id) ?? 0) + 1
    generations.set(row.id, generation)
    if (snapshot[row.id] === undefined) set(row.id, { kind: "counting" })
    let reading: LimitReading
    try {
      reading = { kind: "counted", count: await row.read() }
    } catch (error) {
      reportFailure({ port: `limits (${row.id})`, error: toIntentError(error) })
      reading = { kind: "unread" }
    }
    if (generations.get(row.id) === generation) set(row.id, reading)
    return reading
  }

  const readConcern = (
    concern: LimitConcern
  ): Promise<ReadonlyArray<LimitReading>> =>
    Promise.all(rows.filter((row) => row.concern === concern).map(readRow))

  const refresh = async (concern: LimitConcern): Promise<void> => {
    await readConcern(concern)
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => snapshot,
    refresh,
    checkAgain: async (concern): Promise<void> => {
      // Judged on this check's own reads, not on a newer refresh's.
      const unread = (await readConcern(concern)).filter(
        (reading) => reading.kind === "unread"
      )
      if (unread.length > 0) {
        throw new Error(`${String(unread.length)} limits not counted`)
      }
    },
  }
}

/** The phone's limits, one snapshot per page load. */
export const limits = createLimits(LIMIT_ROWS)

/** `concern`'s rows, in the order its page lists them. */
export const rowsOf = (concern: LimitConcern): ReadonlyArray<LimitRow> =>
  LIMIT_ROWS.filter((row) => row.concern === concern)
