/**
 * My data (MY-DATA MD2, #2476): what you keep, where, how much and how it
 * grows, read only. `./model` is what the page shows, `./state` and
 * `./runtime` read it and play a recording, `./words` says it, and this
 * module wires the runtime to the phone: home through its read of what it
 * keeps, the record's count with it on the overview
 * (`lib/home-link/kept-read`, LA8), and this phone's recordings as
 * the voice lane lists them and says where each is kept
 * (`lib/home-link/voice-candidates`' `recordingsOnPhone` and
 * `lib/home-link/voice-held`'s `voiceKept`), and a
 * recording's audio from home when this phone let its own go
 * (`lib/home-link/voice-audio`, MD8). Phone-only
 * (`build.paths.ts`).
 *
 * Deleting a record home keeps (MD3, #2477) is `./deleting` and
 * `./deleting-runtime`; the Deleted page's receipts are `./receipts`.
 * The Korean word sets page (MD7, #2496) is `./word-sets` and
 * `./word-sets-runtime`, over topik's store on this phone.
 */
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import { audioPlayer } from "@some-ui/voice-capture"

import { feedVideos } from "@/lib/call-videos"
import { deleteCallStep, deleteNotes } from "@/lib/home-link/delete-note"
import { askDeleted } from "@/lib/home-link/deleted-read"
import { askKept } from "@/lib/home-link/kept-read"
import { retryVoiceNote } from "@/lib/home-link/voice"
import { askAudio } from "@/lib/home-link/voice-audio"
import { recordingsOnPhone } from "@/lib/home-link/voice-candidates"
import {
  voiceKept,
  voiceRefusal,
  whenPlacesKnown,
} from "@/lib/home-link/voice-held"
import { letGoDeleted } from "@/lib/home-link/voice-let-go"
import { askWhileBusy } from "@/lib/home-link/while-busy"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { studioKeeping } from "@/lib/studio-keeping"
import { phoneTakeUses } from "@/lib/take-uses"

import type { CallDeleting } from "./call-deleting-runtime"
import { createCallDeleting } from "./call-deleting-runtime"
import type { ReceiptsReading } from "./deleting"
import { readReceipts } from "./deleting"
import type { Deleting } from "./deleting-runtime"
import { createDeleting } from "./deleting-runtime"
import type { HomeReading, Of, PhoneNote, PhoneRead } from "./model"
import { readKept } from "./model"
import type { Receipts } from "./receipts"
import { createReceipts } from "./receipts"
import type { MyData } from "./runtime"
import { createMyData } from "./runtime"
import type { WordSetsPage } from "./word-sets-runtime"
import { createWordSetsPage } from "./word-sets-runtime"

export type { KindItem, Of, Overview, Where } from "./model"
export { isKind, kindOf, overviewOf, WHERE_ORDER } from "./model"
export type { DeletableKind, DeleteSheet, Receipt } from "./deleting"
export { offersDelete } from "./deleting"
export type { Deleting } from "./deleting-runtime"
export type { Receipts, ReceiptsState } from "./receipts"
export type { MyData } from "./runtime"
export type { MyDataState } from "./state"
export type { WordSetsPage } from "./word-sets-runtime"

async function askHome(
  of: Of | null,
  note: string | null = null
): Promise<HomeReading> {
  const asked = await askWhileBusy(() => askKept(of, note))
  if (asked.kind !== "answered") return asked
  const reading = readKept(asked.answer, asked.record)
  if (reading.kind === "read")
    phoneTakeUses().told(
      (reading.kept.notes ?? []).map(({ id, usedBy }) => ({ id, usedBy }))
    )
  return reading
}

async function askReceipts(): Promise<ReceiptsReading> {
  const asked = await askWhileBusy(askDeleted)
  return asked.kind === "answered" ? readReceipts(asked.answer) : asked
}

/**
 * Tries again a recording home didn't take (GWB23, #3975): it goes with the
 * next send, and this page reads this phone again.
 * Several at once read this phone again once.
 */
export function retryRefused(ids: ReadonlyArray<string>): void {
  for (const id of ids) retryVoiceNote(id)
  phoneMyData().refreshShown()
}

/**
 * This phone's recordings, each with its size and where it is kept: My
 * data's read, which What fills this phone (`lib/phone-room`) reads too.
 */
export async function readPhone(): Promise<PhoneRead> {
  const { notes, unread } = await recordingsOnPhone().catch(
    (error: unknown) => {
      reportFailure({
        port: "my data: this phone's recordings",
        error: toIntentError(error),
      })
      // Unread for deleting too: no store's copy is let go unknown.
      return {
        notes: [],
        unread: [
          ...(studioKeeping() === null ? (["studio"] as const) : []),
          ...(soundbiteKeeping() === null ? (["soundbite"] as const) : []),
        ],
      }
    }
  )
  const read = await Promise.all(
    notes.map(async ({ id, of, at, audio }): Promise<PhoneNote | null> => {
      const blob = await audio()
        // Ignored: a recording whose audio this phone can't read isn't
        // counted this time; the next open or drag down reads it again.
        .catch(() => null)
      if (blob === null) return null
      // Where every screen's row says it is (MIC3): not known yet while
      // the pairing record is read, which the runtime reads again after
      // (#3152).
      const { place } = voiceKept(id)
      const refused = voiceRefusal(id)
      return {
        id,
        of,
        at,
        // IndexedDB hands back a handle whose size is known without its
        // bytes being read.
        bytes: blob.size,
        place,
        ...(refused === undefined ? {} : { refused }),
      }
    })
  )
  return {
    notes: read.filter((note): note is PhoneNote => note !== null),
    unread,
  }
}

/** Recording `id`'s audio: this phone's copy, else home's (MD8). */
async function audioOf(id: string): Promise<Blob | null> {
  const { notes } = await recordingsOnPhone().catch(() => ({ notes: [] }))
  const found = notes.find((note) => note.id === id)
  const here = await found
    ?.audio()
    // Ignored: a copy this phone can't read is asked of home instead.
    .catch(() => null)
  return here ?? askAudio(id)
}

/**
 * The Studio takes My data would offer to delete (MD4): those of home's
 * newest Studio recordings home marks deletable, once Studio's store is
 * handed in, as `offersDelete` decides it, from one read of what home
 * keeps of Studio's (`askHome`). Empty when home can't say; never rejects.
 * Studio's own list of what it keeps (`StudioRecords`) offers Delete… on
 * these, which opens My data on the take.
 */
export async function deletableStudioTakes(): Promise<ReadonlySet<string>> {
  const home = await askHome("studio")
  // This phone lets its own copy go only through Studio's store.
  if (home.kind !== "read" || studioKeeping() === null) return new Set()
  return new Set(
    (home.kept.notes ?? [])
      .filter((note) => note.deletable)
      .map((note) => note.id)
  )
}

/**
 * Calls `listener` once the pairing record has been read (#3152): My data's
 * wait, for a page that reads `readPhone` too (`lib/phone-room`).
 */
export const placesKnown = whenPlacesKnown

let myData: MyData | null = null

/** Made on first use, so importing this module reads nothing. */
export function phoneMyData(): MyData {
  myData ??= createMyData({
    askHome,
    readPhone,
    placesKnown: whenPlacesKnown,
    audioOf,
    player: audioPlayer,
  })
  return myData
}

let deleting: Deleting | null = null

/** Who hears what home deleted for good, with a receipt each. */
const deletedHearers = new Set<(ids: ReadonlyArray<string>) => void>()

/**
 * Hears each delete My data's delete path made, with the ids home answered
 * a receipt for, whichever page asked it (My data, or Takes › Needs your
 * attention, HEARD3); returns the unsubscribe.
 */
export function hearDeletes(
  listener: (ids: ReadonlyArray<string>) => void
): () => void {
  deletedHearers.add(listener)
  return (): void => {
    deletedHearers.delete(listener)
  }
}

/** Made on first use, so importing this module sends nothing. */
export function phoneDeleting(): Deleting {
  deleting ??= createDeleting({
    deleteNotes,
    letGo: (of, ids) => {
      for (const hear of deletedHearers) hear(ids)
      return letGoDeleted(of, ids)
    },
    reread: () => {
      phoneMyData().refreshShown()
      phoneTakeUses().refresh()
    },
    uses: () => phoneTakeUses().read(),
    failed: (error) => {
      reportFailure({
        port: "my data: what uses a take",
        error: toIntentError(error),
      })
    },
  })
  return deleting
}

let receipts: Receipts | null = null

/** Made on first use, so importing this module reads nothing. */
export function phoneReceipts(): Receipts {
  receipts ??= createReceipts({ askHome: askReceipts })
  return receipts
}

let callDeleting: CallDeleting | null = null

/**
 * My data's let-go of a feed's episode (ST38, FEED4), one per page load:
 * home's delete of the step (LA19), the phone's copy of the video once it
 * went, and the feed's episodes read again.
 */
export function phoneCallDeleting(): CallDeleting {
  callDeleting ??= createCallDeleting({
    deleteCallStep,
    forgetCopy: (feed, key) => feedVideos(feed).forget(key),
    reread: (feed) => {
      void feedVideos(feed).open()
    },
  })
  return callDeleting
}

let wordSets: WordSetsPage | null = null

/**
 * My data's Korean word sets (MD7), one per page load, over topik's store
 * of them on this phone, loaded when the page first reads it.
 */
export function phoneWordSetsPage(): WordSetsPage {
  wordSets ??= createWordSetsPage({
    open: async () => (await import("@some-ui/topik")).phoneWordSets(),
    failed: (error) => {
      reportFailure({
        port: "my data: this phone's word sets",
        error: toIntentError(error),
      })
    },
  })
  return wordSets
}
