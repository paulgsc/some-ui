/**
 * LeetType's spoken answers on the phone (canon v1.2, Def. 9.5;
 * `@some-ui/leetype`'s `SpokenTakes`): a desk of takes on the take pattern
 * (`lib/takes-desk`'s `patternDesk`), at most forty, each at most sixty seconds, and beside each answer a note
 * of what it answered: the prompt, the rubric, the points ticked, and the
 * text when it was typed. Both go home (HF5, #2180): each take as a voice
 * note and each note as a study note (`lib/home-link/voice-copy` and the
 * drain's `./notes`), and the study-context export carries a copy of both.
 * Each list keeps forty: past it, a new one makes room by letting go the
 * oldest home holds, and is refused while home holds none. Phone-only
 * (`build.paths.ts`).
 */
import type {
  SpokenTakeNote,
  SpokenTakes,
  SpokenTakeSnapshot,
} from "@some-ui/leetype"
import type { PatternTake, savingShelf } from "@some-ui/voice-capture"

import { boundedList } from "@/lib/bounded-list"
import type { PatternDesk } from "@/lib/takes-desk"
import { inView, makesRoom, patternDesk } from "@/lib/takes-desk"

export type { Take as LeetypeTake } from "@/lib/takes-desk"

export const LEETYPE_TAKES_MAX = 40
/** A spoken answer runs up to sixty seconds (Def. 9.5). */
const MAX_MS = 60_000

/**
 * The desk, its audio on `shelf`: the device's own unless a test gives one
 * in memory (MIC7c).
 */
export function leetypeDesk(
  shelf?: ReturnType<typeof savingShelf>
): PatternDesk {
  return patternDesk({
    key: "some-ui:leetype-takes",
    screen: "leetype.spoken-answer",
    from: "leetype",
    dbName: "some-ui.leetype-takes",
    limits: { max: LEETYPE_TAKES_MAX, maxMs: MAX_MS },
    shelf,
  })
}

const desk = leetypeDesk()

/** A settled answer's note, by its own id. */
export type LeetypeTakeNote = SpokenTakeNote & {
  readonly id: string
  readonly notedAt: number
}

const isStrings = (value: unknown): value is Array<string> =>
  Array.isArray(value) && value.every((item) => typeof item === "string")

const isNote = (value: unknown): value is LeetypeTakeNote => {
  if (typeof value !== "object" || value === null) return false
  const take: unknown = Reflect.get(value, "take")
  const typed: unknown = Reflect.get(value, "typed")
  return (
    typeof Reflect.get(value, "id") === "string" &&
    typeof Reflect.get(value, "notedAt") === "number" &&
    (take === null || typeof take === "string") &&
    typeof Reflect.get(value, "file") === "string" &&
    typeof Reflect.get(value, "screen") === "string" &&
    typeof Reflect.get(value, "prompt") === "string" &&
    isStrings(Reflect.get(value, "rubric")) &&
    isStrings(Reflect.get(value, "ticks")) &&
    (typed === null || typeof typed === "string")
  )
}

const notes = boundedList(
  "some-ui:leetype-take-notes",
  LEETYPE_TAKES_MAX,
  isNote
)

// Home holds none until the voice lane says otherwise (`leetypeNotesHeldByHome`).
let notesHeld: () => (id: string) => boolean = () => () => false
/** Those reading the port or the notes, told when the notes or their room change. */
const notesListeners = new Set<() => void>()
/** Moves with each change to the notes or their room. */
let notesRevision = 0
const notesMoved = (): void => {
  notesRevision += 1
  for (const listener of notesListeners) listener()
}

/** The oldest note home holds, which a new one may replace at the cap. */
const roomFor = (): LeetypeTakeNote | null =>
  makesRoom(
    notes.read(),
    LEETYPE_TAKES_MAX,
    notesHeld(),
    (note) => note.notedAt
  )

const notesFull = (): boolean =>
  notes.read().length >= LEETYPE_TAKES_MAX && roomFor() === null

export const sweepLeetypeTakes = desk.sweep

/** The takes' desk, for the copy home (`lib/home-link/voice-copy`). */
export const leetypeTakesDesk = desk

/** The notes as kept, for the drain (`lib/home-link`). */
export const leetypeNotes = (): ReadonlyArray<LeetypeTakeNote> => notes.read()

/**
 * For `useSyncExternalStore` and the drain's lane (`lib/home-link/practice`):
 * moves each time a note is kept or let go, or their room changes.
 */
export const leetypeNotesMoved = {
  getSnapshot: (): number => notesRevision,
  subscribe(listener: () => void): () => void {
    notesListeners.add(listener)
    return (): void => {
      notesListeners.delete(listener)
    }
  },
}

/**
 * How to read what home holds of the notes, read back: those may make room
 * at forty. `next` is asked once per look at the notes. A screen reading the
 * port hears it, so one that showed the notes full can take an answer again.
 */
export function leetypeNotesHeldByHome(
  next: () => (id: string) => boolean
): void {
  notesHeld = next
  notesMoved()
}

/** The study-context export's notes and takes. */
export type LeetypeExport = {
  notes: Array<LeetypeTakeNote>
  takes: Awaited<ReturnType<PatternDesk["forExport"]>>
}

/**
 * The spoken answers' port and export over `desk`, beside the phone's one
 * list of notes: the phone's desk below, one in memory in a test (MIC7c).
 */
export function spokenTakesOn(desk: PatternDesk): {
  readonly phoneSpokenTakes: () => SpokenTakes
  readonly leetypeTakesForExport: () => Promise<LeetypeExport>
} {
  /**
   * The port's snapshot, made again only when the takes change or either list
   * fills. A take needs room on both, so `full` when either is; a typed answer
   * needs only a note, so `notesFull` alone stops it. The two part whenever a
   * take is kept with no note: one that answered nothing (the learner moved
   * on, or the surface closed mid-take), one a Redo superseded or Let go set
   * aside, or one an export kept because it could not read its audio while
   * letting its note go.
   */
  function adapted(): () => SpokenTakeSnapshot {
    let from: ReadonlyArray<PatternTake> | null = null
    let fromFull = false
    let fromNotesFull = false
    let made: SpokenTakeSnapshot | null = null
    return () => {
      const phone = desk.phone()
      const takes = phone.takes.getSnapshot()
      const noRoom = notesFull()
      const full = phone.full() || noRoom
      if (
        made === null ||
        takes !== from ||
        full !== fromFull ||
        noRoom !== fromNotesFull
      ) {
        from = takes
        fromFull = full
        fromNotesFull = noRoom
        made = { takes, full, notesFull: noRoom }
      }
      return made
    }
  }

  let port: SpokenTakes | null = null

  function phoneSpokenTakes(): SpokenTakes {
    port ??= {
      pattern: desk.phone().pattern,
      getSnapshot: adapted(),
      subscribe: (listener): (() => void) => {
        notesListeners.add(listener)
        const stop = desk.phone().takes.subscribe(listener)
        return (): void => {
          notesListeners.delete(listener)
          stop()
        }
      },
      note: (note): boolean => {
        // Refused when full, never evicting one home does not hold.
        if (notesFull()) return false
        const room = roomFor()
        if (room !== null && !notes.remove(({ id }) => id === room.id)) {
          return false
        }
        const kept = notes.put(
          { ...note, id: crypto.randomUUID(), notedAt: Date.now() },
          () => false
        )
        notesMoved()
        return kept !== "unwritable"
      },
    }
    return port
  }

  /**
   * The notes and the takes with their audio, for the study-context export:
   * those in view. A take recorded again or set aside is out of what routines
   * read (D2, D3), and so is the note of what it answered.
   */
  async function leetypeTakesForExport(): Promise<LeetypeExport> {
    const aside = new Set(
      desk
        .kept()
        .filter((take) => !inView(take))
        .map(({ id }) => id)
    )
    return {
      notes: notes
        .read()
        .filter((note) => note.take === null || !aside.has(note.take)),
      takes: await desk.forExport(),
    }
  }

  return { phoneSpokenTakes, leetypeTakesForExport }
}

export const { phoneSpokenTakes, leetypeTakesForExport } = spokenTakesOn(desk)
