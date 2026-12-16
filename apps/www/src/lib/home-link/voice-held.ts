/**
 * Tells each store on this phone where home's word says its notes are kept
 * (MIC3, HF5, OS1): what home holds, read back, so each may make room at its
 * cap with those and no others, and what its rows say of each take.
 *
 * LG1 (`./voice-let-go`): nothing is let go on a third party's word; a cap
 * makes room only with what home holds.
 */
import type { TakeKept } from "@some-ui/voice-capture"
import { ON_PHONE } from "@some-ui/voice-capture"

import { dayTakesDesk } from "@/lib/day-takes"
import { hunchTakesDesk } from "@/lib/hunch-takes"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import { interviewDesk } from "@/lib/interview-week"
import { leetypeNotesHeldByHome, leetypeTakesDesk } from "@/lib/leetype-takes"
import { lensTakesDesk } from "@/lib/lens-takes"
import { libraryTakesDesk } from "@/lib/library-takes"
import type { Refused } from "@/lib/my-data/model"
import { reflectionNotesKept } from "@/lib/reflection-voice"
import { rustRoundsDesk, rustWeekDesk } from "@/lib/rust-rounds"
import { sceneNotesKept } from "@/lib/scene-voice"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { phoneVoiceHome } from "@/lib/voice-home"
import type { VoiceHomeState } from "@/lib/voice-home/model"
import { keptIn, retryable } from "@/lib/voice-home/model"

import { homeLink, pairing } from "./index"
import { koreanEntriesHeld } from "./korean-record"
import { lensEntriesHeld } from "./lens-record"
import type { Pairing } from "./model"
import { notesHeld } from "./notes"
import { askAudio } from "./voice-audio"
import { reported } from "./voice-report"
import { refusedWhy } from "./words"

/** Home's held notes as a set, made again only when the list changes. */
let heldFrom: ReadonlyArray<string> | null = null
let heldSet: ReadonlySet<string> = new Set()

export function heldIds(): ReadonlySet<string> {
  const { held } = phoneVoiceHome().getSnapshot()
  if (held !== heldFrom) {
    heldFrom = held
    heldSet = new Set(held)
  }
  return heldSet
}

const voiceHeld = (id: string): boolean => heldIds().has(id)

/** Where each note is kept, made again only when the record changes. */
let kept: {
  readonly from: VoiceHomeState
  readonly of: (id: string) => TakeKept
} | null = null

/**
 * Where a take of a kind this lane carries is kept, and since when (MIC3):
 * what its desk's rows say. A copy waiting while the phone is unpaired goes
 * nowhere, so its take is kept on this phone until the phone is paired again
 * (`holdOffline` hears the pairing change). A kind no lane carries is never
 * asked, so its rows say it is kept on this phone.
 */
export function voiceKept(id: string): TakeKept {
  const state = phoneVoiceHome().getSnapshot()
  if (kept?.from !== state) kept = { from: state, of: keptIn(state) }
  const where = kept.of(id)
  if (where.place !== "going") return where
  // Going home only on a paired phone; on this phone, saying nothing of
  // home, while the pairing record is read (PO1, #3157).
  return GOING_UNDER[pairing().kind]
}

/**
 * Why home didn't take note `id` (GWB23, #3975), in the person's terms as
 * Settings' list says it (`refusedWhy`), and whether Try again could change
 * it, since one longer than home keeps would be refused again. Undefined
 * for a note home didn't refuse.
 */
export function voiceRefusal(id: string): Refused | undefined {
  const refusal = phoneVoiceHome()
    .getSnapshot()
    .refused.find((each) => each.id === id)
  if (refusal === undefined) return undefined
  return {
    // An earlier build's refusal says no more than the row already does.
    why: refusal.because === undefined ? null : refusedWhy(refusal),
    retry: retryable(refusal),
  }
}

/**
 * Calls `listener` once the pairing record has been read, at once if it
 * has: from then on `voiceKept` says no take's place is `unknown` (#3152).
 * My data reads this phone's side again then, by itself. Returns the
 * unsubscribe.
 */
export function whenPlacesKnown(listener: () => void): () => void {
  const link = homeLink()
  const known = (): boolean => pairing(link.getSnapshot()).kind !== "reading"
  if (known()) {
    listener()
    return (): void => undefined
  }
  let heard = false
  const stop = link.subscribe(() => {
    if (heard || !known()) return
    heard = true
    stop()
    listener()
  })
  return stop
}

/** Where a take waiting to go home is kept, by whether this phone is paired. */
const GOING_UNDER: Readonly<Record<Pairing["kind"], TakeKept>> = {
  paired: { place: "going" },
  unpaired: ON_PHONE,
  reading: { place: "unknown" },
}

/**
 * Whether the grammar-lens record and the word sets have been told how to
 * read what home holds.
 */
let koreanTold = false

/**
 * Tells Korean's grammar-lens record and word sets (C2416), once, how to read
 * what home holds of them. Each reading follows the pairing on its own, so
 * once is enough, and a phone never paired loads none of topik for it.
 */
function holdKorean(): void {
  if (koreanTold || pairing().kind !== "paired") return
  koreanTold = true
  import("@some-ui/topik")
    .then(({ lensRecordHeldByHome, wordSetsHeldByHome }) => {
      lensRecordHeldByHome(lensEntriesHeld)
      wordSetsHeldByHome(koreanEntriesHeld)
    })
    .catch((error: unknown) => {
      koreanTold = false
      reported(error)
    })
}

/**
 * Hands the offline sets whose records go as study notes (`./notes`) what
 * home holds of them, read back: LeetType's answer notes by their study
 * notes, and a soundbite once home holds both its audio and its record. Each
 * store tells its screen, so a "full" line drawn before home held any clears
 * (OS1, #2408). Practice's drain calls it once its notes part ends, since
 * that run is what moves what home holds of their records.
 */
export function holdNotes(): void {
  leetypeNotesHeldByHome(() => notesHeld("leetype"))
  soundbiteKeeping()?.heldByHome((): ((id: string) => boolean) => {
    const records = notesHeld("soundbite")
    return (id): boolean => voiceHeld(id) && records(id)
  })
}

/**
 * Hands each offline set what home holds, read back, so it may make room at
 * its cap with those and no others (HF5): the lens takes, LeetType takes,
 * Rust Rounds notes, Studio idea takes and takes with no scene by their
 * voice notes, with where each is kept (MIC3,
 * `voiceKept`), where each scene note and each spoken reflection is kept,
 * the stores of study notes (`holdNotes`), and the grammar-lens record by
 * each entry as it is now. Each reads `sent` once per look.
 */
export function holdOffline(): void {
  lensTakesDesk.keptWhere(voiceKept)
  hunchTakesDesk.keptWhere(voiceKept)
  dayTakesDesk.keptWhere(voiceKept)
  leetypeTakesDesk.keptWhere(voiceKept)
  rustRoundsDesk.keptWhere(voiceKept)
  rustRoundsDesk.audioFrom(askAudio)
  ideaTakesDesk.keptWhere(voiceKept)
  ideaBundleDesk.keptWhere(voiceKept)
  ideaRedoDesk.keptWhere(voiceKept)
  rustWeekDesk.keptWhere(voiceKept)
  interviewDesk.keptWhere(voiceKept)
  libraryTakesDesk.keptWhere(voiceKept)
  sceneNotesKept(voiceKept)
  reflectionNotesKept(voiceKept)
  holdNotes()
  holdKorean()
}
