/**
 * Home, as Studio's Takes on home reads it (ST32): `@some-ui/soundbites`'
 * `TakesHome` port over the link's one request per read
 * (`lib/home-link/takes-read`, LA8), its answer read by `./model`, and a
 * take's audio for Play (`lib/home-link/voice-audio`). Every call resolves.
 * A busy link is asked again (`askWhileBusy`), but not once the screen no
 * longer wants the read (a newer one, or the screen left).
 *
 * And this phone's takes of every kind, as Takes reads them (TAKES20,
 * #3219): `LibraryOnPhone` over the recordings still here
 * (`recordingsOnPhone`, the same list My data reads; the soundbites once
 * Takes' route hands their store in) and the game bites home
 * holds (`lib/game-bites`), merged by `./model`'s `phoneTakesOf`, a bite
 * whose audio has left playing from home. Read again after each copy pass,
 * each change to the bites, and once the pairing record is read; a read
 * overtaken by a newer one is dropped. It sends nothing of its own.
 * Phone-only (`build.paths.ts`).
 */
import type { Keeps, RecordPlace } from "@some-ui/core-utils"
import { placeOf } from "@some-ui/core-utils"
import type {
  LibraryNoted,
  LibraryOnPhone,
  PhoneTake,
  TakesHome,
} from "@some-ui/soundbites"

import { phoneGameBites } from "@/lib/game-bites"
import { hearAgainHome } from "@/lib/hear-again"
import { homeLacksSound, onHomeSound } from "@/lib/home-link/home-sound"
import { soundbiteNotes } from "@/lib/home-link/soundbite-notes"
import { askTakes } from "@/lib/home-link/takes-read"
import { askAudio } from "@/lib/home-link/voice-audio"
import { recordingsOnPhone } from "@/lib/home-link/voice-candidates"
import { copyPasses } from "@/lib/home-link/voice-copy"
import {
  homeWordOf,
  voiceKept,
  whenPlacesKnown,
} from "@/lib/home-link/voice-held"
import { keptHereBy } from "@/lib/home-link/voice-let-go"
import { askWhileBusy } from "@/lib/home-link/while-busy"
import { onSoundbitesKept } from "@/lib/soundbite-keeping"
import { onStudioKept } from "@/lib/studio-keeping"
import { phoneTakeUses } from "@/lib/take-uses"

import { phoneTakesOf, readTakes, readUsedBy } from "./model"

export const takesHome: TakesHome = {
  async takes(q, wanted, after = null, query) {
    const asked = await askWhileBusy(() => askTakes(q, after, query), wanted)
    if (asked.kind === "answered") {
      phoneTakeUses().told(readUsedBy(asked.answer))
      return readTakes(asked.answer)
    }
    return asked.kind === "unreachable" ? { kind: "away" } : asked
  },
  audio: (id) => askAudio(id),
  hearAgain: hearAgainHome,
}

/** What a phone noted beside each soundbite home lists (HS5). */
export const soundbitesNoted: LibraryNoted = soundbiteNotes()

const NONE: ReadonlyArray<PhoneTake> = []

/** The port, made once its first reader subscribes. */
export function phoneOnlyTakes(): LibraryOnPhone {
  let takes = NONE
  let isMissing = false
  let seq = 0
  const listeners = new Set<() => void>()
  let stops: ReadonlyArray<() => void> = []
  /** This phone's own as last read, by id; null before the first read. */
  let mineRead: {
    readonly byId: ReadonlyMap<string, RecordPlace>
    readonly unread: ReadonlySet<string>
    /** Why each stays, asked of one home lists that this phone hasn't heard it has. */
    readonly keeps: ReadonlyMap<string, Keeps | null>
  } | null = null

  const read = (): void => {
    seq += 1
    const mine = seq
    // Before the copies are read, as My data's read does.
    const keptBy = keptHereBy()
    // A store that can't be read lists none of its takes, as My data's does,
    // and is said to (`couldNotRead`).
    void recordingsOnPhone()
      .catch(() => ({ notes: [], unread: null, failed: ["all"] }))
      .then(({ notes, unread, failed }) => {
        if (mine !== seq) return
        isMissing = failed.length > 0
        takes = phoneTakesOf(
          notes,
          phoneGameBites().getSnapshot(),
          (id) => voiceKept(id).place === "home",
          { bite: (id) => phoneGameBites().audio(id), home: askAudio },
          (note, here) => placeOf(homeWordOf(note), here, () => keptBy(note))
        )
        mineRead =
          unread === null
            ? null
            : {
                byId: new Map(takes.map(({ id, place }) => [id, place])),
                unread: new Set<string>(unread),
                keeps: new Map(notes.map((note) => [note.id, keptBy(note)])),
              }
        for (const listener of listeners) listener()
      })
  }

  return {
    getSnapshot: () => takes,
    couldNotRead: () => isMissing,
    readAgain: read,
    placeOf({ id, of, storedAt }): RecordPlace {
      const own = mineRead?.byId.get(id)
      const here =
        mineRead === null || (of !== undefined && mineRead.unread.has(of))
          ? null
          : own?.at === "checking"
            ? null
            : own?.at === "both" || own?.at === "phone"
      return placeOf(
        homeLacksSound(id)
          ? { says: "lost" }
          : { says: "has", since: storedAt },
        here,
        () =>
          own?.at === "both"
            ? own.keeps
            : (mineRead?.keeps.get(id) ?? "leaving")
      )
    },
    subscribe(listener) {
      listeners.add(listener)
      if (listeners.size === 1) {
        stops = [
          copyPasses.subscribe(read),
          phoneGameBites().subscribe(read),
          whenPlacesKnown(read),
          onHomeSound(read),
          // Studio's and the soundbites' stores, once each is handed in.
          onStudioKept(read),
          onSoundbitesKept(read),
        ]
        read()
      }
      return (): void => {
        listeners.delete(listener)
        if (listeners.size > 0) return
        for (const stop of stops) stop()
        stops = []
        seq += 1
      }
    },
  }
}
