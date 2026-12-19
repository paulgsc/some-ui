/**
 * Which of the routine's scenes come onto the phone as home's answer brings
 * them, and what each still needs (KO-HOME KH6, C2509). Pure, and the one
 * place the choice lives: the handheld only asks it and hands each scene to
 * its one way of adding sets (`addSetTexts`), which makes room as a pick
 * does (C2416) and keeps what the screen shows in step with the store.
 */

import type { RoutineFile } from "@topik/lib/topik/adapter/routine-files"
import { openedKey } from "@topik/lib/topik/adapter/routine-files"
import type { AddedSet } from "@topik/lib/topik/read-aloud/added-sets"
import { intakeSet } from "@topik/lib/topik/read-aloud/added-sets"
import type { ReadAloudWord } from "@topik/lib/topik/read-aloud/content"

/** A scene to try, by its key and its sets' texts as a pick would come in. */
export type Arriving = {
  readonly key: string
  readonly texts: ReadonlyArray<string>
}

/**
 * The scenes among `files`, newest first as home lists them, not opened
 * yet, never come in before (`arrived`) and not tried already while the
 * lesson is open (`tried`).
 */
export function scenesToTry(
  files: ReadonlyArray<RoutineFile>,
  arrived: ReadonlySet<string>,
  opened: ReadonlySet<string>,
  tried: ReadonlySet<string>
): Array<Arriving> {
  return files.flatMap((file) => {
    if (file.kind !== "scene") return []
    const key = openedKey(file)
    if (arrived.has(key) || opened.has(key) || tried.has(key)) return []
    return [{ key, texts: file.decks.map((deck) => JSON.stringify(deck)) }]
  })
}

/**
 * A scene's sets not on the phone yet, as texts, and all its sets' ids; null
 * when one of them can't come in now: a scene comes in whole or not at all,
 * as opening it would.
 */
export function missingOf(
  texts: ReadonlyArray<string>,
  added: ReadonlyArray<AddedSet>,
  keptWords: ReadonlyArray<ReadAloudWord>
): { missing: Array<string>; ids: Array<string> } | null {
  const ids = texts.flatMap((text) => {
    const intake = intakeSet(text, added, keptWords)
    return intake.ok ? [intake.deck.id] : []
  })
  if (ids.length !== texts.length) return null
  return {
    missing: texts.filter(
      (_, at) => !added.some((set) => set.deck.id === ids[at])
    ),
    ids,
  }
}
