/**
 * Home's answer to `GET /voice-notes/takes` (paulgsc/server, ST32), read as
 * Takes on home means it: pure, so every answer can be held by a test.
 *
 * From contract epoch 19 (TAKES20, #3219), asked with `kind=all`, home lists
 * every kind: each take says its `kind`, how home keeps it (`status`), and
 * what it is about (`about`, by kind), and the answer says where the next
 * page starts (`next`). A home before it answers Studio's alone, as before.
 * A game's `about` carries home's name for the game (`label`), the
 * bite's moment, which may be left out (`bite: null`), and the play home
 * matched it to, or why none (`match`, null until home has matched it,
 * GWB14 #3039), and, for a bite about a game today, the game home placed it
 * in by its time (`game`, `placedFrom`) or why it couldn't (`match.reason`,
 * GWB22); the rest of a kind's `about` is what its ref already says,
 * which Takes' ports read. Each take may say whether home hears it again on
 * the owner's ask (`hearAgain`, `lib/hear-again`, #3339).
 */
import type { HomeAnswer, RecordPlace } from "@some-ui/core-utils"
import { readAs } from "@some-ui/core-utils"
import type { StoredBite } from "@some-ui/game-week"
import type { LibraryPage, LibraryRead, PhoneTake } from "@some-ui/soundbites"
import {
  DAY_REF_PREFIX,
  MATCH_METHODS,
  TAKE_OFS,
  UNPLACED_REASONS,
} from "@some-ui/soundbites/contract"
import { z } from "zod"

import { HearAgainSchema } from "@/lib/hear-again/model"
import type { OnPhone } from "@/lib/home-link/voice-candidates"
import { SAID_ABOUT } from "@/lib/speak/said-about"
import { isTakeStation } from "@/lib/take-conveyor/model"
import type { HomeSaid } from "@/lib/take-uses/model"
import { UsedBySchema } from "@/lib/take-uses/model"

/** One take, as the route serves it; fields home adds are dropped. */
const TakeSchema = z.object({
  id: z.string().min(1),
  // Its kind: a home before it says none, and lists Studio's
  // alone; a kind this phone doesn't know still shows, as another kind.
  kind: z
    .unknown()
    .transform((value) =>
      value === undefined
        ? undefined
        : (TAKE_OFS.find((of) => of === value) ?? "unknown")
    )
    .optional(),
  // How home keeps it; one this phone doesn't know reads as none said.
  status: z
    .enum(["kept", "set-aside", "recording-let-go", "deleted"])
    .optional()
    .catch(undefined),
  // What a game is about, as far as the phone reads it: home's name for the
  // game, the bite's moment, and the play home matched it to. Anything else,
  // or none, reads as nothing.
  about: z
    .object({
      label: z.string().min(1).nullable().optional().catch(undefined),
      // The game a bite about a game today was placed in, and the day it
      // was about (`day:YYYY-MM-DD`), once home placed it (GWB22).
      game: z.string().min(1).nullable().optional().catch(undefined),
      placedFrom: z
        .string()
        .regex(new RegExp(`^${DAY_REF_PREFIX}\\d{4}-\\d{2}-\\d{2}$`))
        .nullable()
        .optional()
        .catch(undefined),
      bite: z
        .object({
          scenario: z.string().nullable().optional().catch(undefined),
          strip: z.string().nullable().optional().catch(undefined),
          started: z.string().nullable().optional().catch(undefined),
          unit: z.string().min(1).nullable().optional().catch(undefined),
          unitSide: z.string().min(1).nullable().optional().catch(undefined),
        })
        .nullable()
        .optional()
        .catch(undefined),
      // What the owner said a note said with Speak is about (#4724); null
      // until they say, and a home before it says nothing.
      saidAbout: z.enum(SAID_ABOUT).nullable().optional().catch(undefined),
      // The half it was in, from its matched play or the game's clock.
      half: z.string().min(1).nullable().optional().catch(undefined),
      match: z
        .object({
          method: z.enum(MATCH_METHODS).optional().catch(undefined),
          // Why home left a bite about a game today unplaced (GWB22).
          reason: z
            .enum(UNPLACED_REASONS)
            .nullable()
            .optional()
            .catch(undefined),
          play: z
            .object({
              // ESPN's id for the play: a game's moments of it (GWB14 D15).
              id: z.string().min(1).nullable().optional().catch(undefined),
              period: z
                .number()
                .int()
                .positive()
                .nullable()
                .optional()
                .catch(undefined),
              clock: z.string().min(1).nullable().optional().catch(undefined),
            })
            .nullable()
            .optional()
            .catch(undefined),
        })
        .nullable()
        .optional()
        .catch(undefined),
    })
    .nullable()
    .optional()
    .catch(undefined),
  // A deleted take keeps no ref, by design.
  ref: z.string().nullable(),
  recordedAt: z.string().min(1),
  storedAt: z.string().min(1),
  size: z.number().int().nonnegative(),
  setAsideAt: z.string().min(1).nullable(),
  // How long it is, once home heard it; a home before it says nothing.
  durationMs: z
    .number()
    .int()
    .nonnegative()
    .nullable()
    .optional()
    .catch(undefined),
  // When its recording went, or all of it, as its receipt says.
  receipt: z
    .object({ deletedAt: z.string().min(1) })
    .nullable()
    .optional()
    .catch(undefined),
  heard: z
    .object({
      text: z.string(),
      language: z.string().nullable(),
      model: z.string(),
      heardAt: z.string().min(1),
    })
    .nullable(),
  // Where it is on the conveyor (CONVEYOR1): null for a take on none (an
  // idea's answer); a home before it says neither, and a station this phone
  // doesn't know reads as none said.
  station: z
    .unknown()
    .transform((value) =>
      value === null ? null : isTakeStation(value) ? value : undefined
    )
    .optional(),
  stationAt: z.string().min(1).nullable().optional().catch(undefined),
  stationSeq: z
    .number()
    .int()
    .nonnegative()
    .nullable()
    .optional()
    .catch(undefined),
  stationUnpicked: z.boolean().nullable().optional().catch(undefined),
  hearAgain: HearAgainSchema,
  // The videos home holds that play it (INUSE): told to `lib/take-uses`,
  // not shown by Takes itself.
  usedBy: UsedBySchema,
})

const TakesSchema = z.object({
  takes: z.array(TakeSchema),
  total: z.number().int().nonnegative(),
  matched: z.number().int().nonnegative().nullable(),
  // "meaning" is home's once its index of meaning lands; read it already.
  by: z.enum(["newest", "words", "meaning"]),
  // Where the next page starts; a home before it says nothing.
  next: z.string().min(1).nullable().optional(),
})

type ReadTake = z.infer<typeof TakeSchema>

/** A game's moment, by the names its port reads (`fields`). */
function gameFields(
  about: ReadTake["about"]
): Readonly<Record<string, string>> | undefined {
  if (about == null) return undefined
  const fields: Record<string, string> = {}
  if (about.label != null) fields.label = about.label
  // A bite about a game today (GWB22): its day, and, once home placed it by
  // its time, the game; unplaced or not looked at yet, home names its day
  // again where the game would be.
  if (about.placedFrom != null) {
    fields.placedFrom = about.placedFrom
    if (about.game != null && !about.game.startsWith(DAY_REF_PREFIX)) {
      fields.placedGame = about.game
    }
  }
  const { scenario, strip, started, unit, unitSide } = about.bite ?? {}
  if (scenario != null) fields.scenario = scenario
  if (strip != null) fields.strip = strip
  if (started != null) fields.started = started
  // By the names the phone sends a bite's unit by (`biteFields`).
  if (unit != null) {
    fields.unit = unit
    if (unitSide != null) fields.unitSide = unitSide
  }
  if (about.half != null) fields.half = about.half
  const { method, play, reason } = about.match ?? {}
  if (method != null) {
    fields.matchedBy = method
    if (reason != null) fields.matchReason = reason
    if (play?.period != null) fields.playPeriod = String(play.period)
    if (play?.clock != null) fields.playClock = play.clock
    if (play?.id != null) fields.playId = play.id
  }
  return fields
}

/** One take as Takes means it. */
function asTake({
  kind,
  about,
  ref,
  usedBy: _usedBy,
  receipt,
  ...take
}: ReadTake): LibraryPage["takes"][number] {
  return {
    ...take,
    of: kind,
    ref: ref ?? "",
    goneAt: receipt?.deletedAt ?? null,
    ...(kind === "game" ? { fields: gameFields(about) } : {}),
    ...(kind === "soundbite" && about?.saidAbout != null
      ? { fields: { saidAbout: about.saidAbout } }
      : {}),
  }
}

/** What home's answer says each take it listed is used by (INUSE). */
export function readUsedBy(answer: HomeAnswer): HomeSaid {
  if (answer.status !== 200) return []
  const page = readAs(TakesSchema, answer.body)
  return (page?.takes ?? []).map(({ id, usedBy }) => ({ id, usedBy }))
}

/** What home's answer says, for the screen. */
export function readTakes(answer: HomeAnswer): LibraryRead {
  // A home before the route serves no such path.
  if (answer.status === 404) return { kind: "older" }
  if (answer.status !== 200) return { kind: "unreadable" }
  const page = readAs(TakesSchema, answer.body)
  if (page === null) return { kind: "unreadable" }
  return {
    kind: "read",
    page: {
      ...page,
      takes: page.takes.map(asTake),
      covers: page.next === undefined ? "studio" : "every",
    },
  }
}

/**
 * This phone's takes of every kind, for Takes: each recording still
 * here (`recordingsOnPhone`), saying whether home holds it (`held`), each
 * game bite home holds whose audio has left this phone, which plays from
 * home, and each bite still held back for Undo, which plays from here. Studio's takes are listed too; Takes leaves out those
 * home lists and those its recorder shows.
 */
export function phoneTakesOf(
  notes: ReadonlyArray<OnPhone>,
  bites: ReadonlyArray<StoredBite>,
  held: (id: string) => boolean,
  audio: {
    /** A bite's audio on this phone. */
    readonly bite: (id: string) => Promise<Blob | null>
    /** A take's audio from home. */
    readonly home: (id: string) => Promise<Blob | null>
  },
  /** Where one is, given whether this phone has its sound (#4348). */
  place: (
    note: Pick<OnPhone, "id" | "of" | "keeps" | "staysHere">,
    here: boolean
  ) => RecordPlace
): ReadonlyArray<PhoneTake> {
  // One whose audio left for home is home's, whatever this phone knows now.
  const onHome = ({ id, away }: OnPhone): boolean => away === true || held(id)
  const here = notes.map((note): PhoneTake => ({
    id: note.id,
    of: note.of,
    ref: note.ref,
    fields: note.fields,
    noted: note.noted,
    recordedAt: note.at,
    home: onHome(note),
    place: place(note, note.away !== true),
    // A note home holds may have let its audio go here (LG1): home's plays.
    audio: onHome(note)
      ? (): Promise<Blob | null> =>
          note
            .audio()
            .catch(() => {
              // Ignored: audio this phone can't read back is asked of home.
              return null
            })
            .then((here) => here ?? audio.home(note.id))
      : note.audio,
  }))
  const listed = new Set(here.map(({ id }) => id))
  // A bite not listed is one home holds (its audio gone from here), or one
  // still held back for Undo, not sent yet, whose audio is still here.
  const rest = bites
    .filter(({ id }) => !listed.has(id))
    .map((bite): PhoneTake => {
      const onHome = bite.homeSince !== undefined
      return {
        id: bite.id,
        of: "game",
        ref: bite.gameId,
        fields: bite.fields,
        recordedAt: bite.at,
        home: onHome,
        place: place({ id: bite.id, of: "game" }, !onHome),
        audio: () => (onHome ? audio.home(bite.id) : audio.bite(bite.id)),
      }
    })
  return [...here, ...rest]
}
