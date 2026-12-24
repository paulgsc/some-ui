/**
 * What the reflections routine left for the learner on home: the word sets
 * and dramas that answer their study reflections and drama prompts
 * (paulgsc/server `GET /routine/files`, through the Jobs mailbox's `scene`
 * and `drama` folders). The handheld lists them under "From the routine";
 * opening one adds it exactly as a file picked from storage is added
 * (`intakeSet`, or `intakeTree` here, so a drama the phone could not play
 * is never listed).
 *
 * Which files this phone opened is kept on it (`createOpenedStore`), by
 * folder and name, and which any of the learner's phones opened comes with
 * home's answer (C2860, `adapter/routine-runs`' `opened`), so the list can
 * say so of either; an opened file stays listed, since home's list is the
 * only way back to it. The record only grows: a few names a day.
 *
 * Home's answer is not kept on the device (KH6, #2106, C2509): the host
 * holds the last one in memory under its pairing, and a scene's sets join
 * the phone's 50 as home's answer brings them, so what the routine brought
 * is on the phone away from home. Before KH6 the phone kept a copy of the
 * answer (`topik:routine-answers`) and of the runs (`topik:routine-runs`);
 * both were copies of what home keeps, and `forgetRoutineCopies` lets them
 * go (the owner, C2510: "yes, retire both, home keeps everything").
 */

import { localStorageOrNull } from "@some-ui/core-utils"
import {
  reportFailure,
  reportNotKept,
  toIntentError,
} from "@some-ui/intent-kit"
import type { RunLog } from "@topik/lib/topik/adapter/routine-runs"
import {
  parseRoutineRuns,
  sharedRunLog,
} from "@topik/lib/topik/adapter/routine-runs"
import type { DramaLesson } from "@topik/lib/topik/core/drama"
import { intakeTree } from "@topik/lib/topik/generation/tree-intake"
import { z } from "zod"

/** The host's way to home; absent, the handheld lists nothing from it. */
export type RoutineFilesPort = {
  /**
   * Whose answers these are, where the host can reach more than one home
   * (the Android app's pairing, and its person's choice to show them): a
   * new key lists nothing of the old one's. Absent, there is one.
   */
  key?: string
  /** Home's answer, as it came: parsed here. */
  list: () => Promise<unknown>
  /** Tells home which were opened (`openedKey`s); absent where not chosen. */
  opened?: (keys: ReadonlyArray<string>) => void
}

export type RoutineFile =
  | {
      kind: "scene"
      name: string
      /** The scene folder's name: `TOPIK 2 · 로맨스 · its title`. */
      title: string
      /** The read-aloud set and the lens set, each as `intakeSet` takes it. */
      decks: ReadonlyArray<unknown>
    }
  | {
      kind: "drama"
      name: string
      /** The scene tree, checked: `intakeTree` found nothing in it. */
      tree: DramaLesson
    }

const SceneSchema = z.object({
  schema: z.literal("some-ui.routine-scene/1"),
  title: z.string().min(1),
  decks: z.array(z.unknown()).length(2),
})

const DramaSchema = z.object({
  schema: z.literal("some-ui.routine-drama/1"),
  tree: z.unknown(),
})

const AnswerSchema = z.object({
  files: z.array(
    z.object({
      folder: z.string(),
      name: z.string(),
      file: z.unknown(),
    })
  ),
})

/**
 * Home's answer as files, newest first. A file of a shape this build does
 * not know, or a drama the intake does not pass whole, is left out, not
 * shown broken; an answer that is not one at all is no files.
 */
export function parseRoutineFiles(answer: unknown): ReadonlyArray<RoutineFile> {
  const parsed = AnswerSchema.safeParse(answer)
  if (!parsed.success) return []
  return parsed.data.files.flatMap((held): Array<RoutineFile> => {
    if (held.folder === "scene") {
      const scene = SceneSchema.safeParse(held.file)
      return scene.success
        ? [
            {
              kind: "scene",
              name: held.name,
              title: scene.data.title,
              decks: scene.data.decks,
            },
          ]
        : []
    }
    if (held.folder === "drama") {
      const drama = DramaSchema.safeParse(held.file)
      if (!drama.success || drama.data.tree === undefined) return []
      const intake = intakeTree(JSON.stringify(drama.data.tree))
      return intake.status === "checked" && intake.findings.length === 0
        ? [{ kind: "drama", name: held.name, tree: intake.lesson }]
        : []
    }
    return []
  })
}

/** Home's files, parsed: what the handheld's query reads. */
export type RoutineFeed = {
  /** The port's `key`: what the query is keyed on. */
  key?: string
  list: () => Promise<ReadonlyArray<RoutineFile>>
  /** The port's `opened`: absent where home is not to be told. */
  tellOpened?: (keys: ReadonlyArray<string>) => void
  /**
   * The routine's runs home told this page, under `key`, as each look brings
   * them (`adapter/routine-runs`). Absent, none are said.
   */
  runs?: RunLog
}

export function createRoutineFeed(
  port: RoutineFilesPort,
  runs: RunLog = sharedRunLog()
): RoutineFeed {
  const key = port.key ?? ""
  return {
    ...(port.key === undefined ? {} : { key: port.key }),
    list: async (): Promise<ReadonlyArray<RoutineFile>> => {
      const answer = await port.list()
      // Home dates each answer it gives; one the port hands back without a
      // date (no answer, away from home) says nothing of the runs.
      const heard = parseRoutineRuns(answer)
      if (heard !== null) runs.keep(key, heard)
      return parseRoutineFiles(answer)
    },
    ...(port.opened ? { tellOpened: port.opened } : {}),
    runs,
  }
}

/** What a build before KH6 kept of home's answers, and what it moved aside. */
const ROUTINE_COPIES = ["topik:routine-answers", "topik:routine-runs"] as const

/**
 * Lets go of the copies of home's routine answers and runs a build before
 * KH6 kept, and any it moved aside as unreadable (C2510): home keeps every
 * file and run (its mailbox copy only grows), so nothing goes with them.
 */
export function forgetRoutineCopies(
  storage:
    | (Pick<Storage, "removeItem"> & Partial<Pick<Storage, "length" | "key">>)
    | null = localStorageOrNull()
): void {
  if (storage === null) return
  const names = new Set<string>(ROUTINE_COPIES)
  for (let at = 0; at < (storage.length ?? 0); at += 1) {
    const name = storage.key?.(at) ?? null
    if (
      name !== null &&
      ROUTINE_COPIES.some((copy) => name.startsWith(`${copy}:unreadable:`))
    )
      names.add(name)
  }
  for (const name of names) {
    try {
      storage.removeItem(name)
    } catch {
      // Ignored: a storage that throws keeps the copy, which nothing reads
      // now; it is home's already, so nothing is lost either way.
    }
  }
}

export const ROUTINE_OPENED_KEY = "topik:routine-opened"

/** A file's key in the opened record: home keys it by folder and name. */
/** A routine file's key, `<folder>/<name>`, as home names it. */
export const routineKey = (folder: string, name: string): string =>
  `${folder}/${name}`

export const openedKey = (file: RoutineFile): string =>
  routineKey(file.kind, file.name)

const NamesSchema = z.object({
  version: z.literal(1),
  names: z.array(z.string()),
})

/** A few routine file names kept on this device, under `key`, only added to. */
type NamesStore = {
  /** The same set until a name is added; names are `openedKey`'s. */
  names: () => ReadonlySet<string>
  add: (names: ReadonlyArray<string>) => void
}

/** A failed read is none; a failed write is `refused`'s, and missed next time. */
function createNamesStore(
  key: string,
  storage: Pick<Storage, "getItem" | "setItem"> | null,
  refused: () => void
): NamesStore {
  const read = (): Set<string> => {
    try {
      const parsed = NamesSchema.safeParse(
        JSON.parse(storage?.getItem(key) ?? "null")
      )
      return new Set(parsed.success ? parsed.data.names : [])
    } catch {
      return new Set()
    }
  }
  let names = read()
  return {
    names: () => names,
    add: (more): void => {
      const fresh = more.filter((name) => !names.has(name))
      if (fresh.length === 0) return
      names = new Set([...names, ...fresh])
      try {
        if (storage === null) throw new Error("no storage")
        storage.setItem(key, JSON.stringify({ version: 1, names: [...names] }))
      } catch {
        // Quota, privacy mode, no storage.
        refused()
      }
    },
  }
}

export type OpenedStore = {
  /** The same set until a key is added; keys are `openedKey`'s. */
  opened: () => ReadonlySet<string>
  markOpened: (key: string) => void
}

/** The names opened on this device: the list says which (a record). */
export function createOpenedStore(
  storage: Pick<Storage, "getItem" | "setItem"> | null = localStorageOrNull()
): OpenedStore {
  const store = createNamesStore(ROUTINE_OPENED_KEY, storage, () =>
    reportNotKept("opened")
  )
  return {
    opened: store.names,
    markOpened: (name): void => store.add([name]),
  }
}

const ROUTINE_ARRIVED_KEY = "topik:routine-arrived"

export type ArrivedStore = {
  /** The scenes whose sets came onto this phone as home's answer brought them. */
  arrived: () => ReadonlySet<string>
  markArrived: (keys: ReadonlyArray<string>) => void
}

/**
 * The scenes whose sets already came onto this phone with home's answer
 * (KH6, C2509): one never comes in again, whatever home's answer or this
 * phone's other stores say later, so a set that left to make room stays
 * left. A few names a day.
 */
export function createArrivedStore(
  storage: Pick<Storage, "getItem" | "setItem"> | null = localStorageOrNull()
): ArrivedStore {
  const store = createNamesStore(ROUTINE_ARRIVED_KEY, storage, () =>
    // Nobody opened anything (C2509): logged, and it comes in again.
    reportFailure({
      port: "word sets (arrived names)",
      error: toIntentError(new Error("storage refused the write")),
    })
  )
  return { arrived: store.names, markArrived: store.add }
}
