/**
 * Tells each store on this phone where home's word says its notes are kept
 * (MIC3, HF5, OS1): what home holds, read back, so each may make room at its
 * cap with those and no others, and what its rows say of each take.
 *
 * LG1 (`./voice-let-go`): nothing is let go on a third party's word; a cap
 * makes room only with what home holds.
 */
import type { HomeHolds, TakeKept } from "@some-ui/voice-capture"
import { ON_PHONE } from "@some-ui/voice-capture"

import { dayTakesDesk } from "@/lib/day-takes"
import { hunchTakesDesk } from "@/lib/hunch-takes"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import { interviewDesk } from "@/lib/interview-week"
import { leetypeNotesAtHome, leetypeTakesDesk } from "@/lib/leetype-takes"
import { lensTakesDesk } from "@/lib/lens-takes"
import { libraryTakesDesk } from "@/lib/library-takes"
import type { Refused } from "@/lib/my-data/model"
import { reflectionNotesKept } from "@/lib/reflection-voice"
import { rustRoundsDesk, rustWeekDesk } from "@/lib/rust-rounds"
import { sceneNotesKept } from "@/lib/scene-voice"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { takeAtHome } from "@/lib/takes-desk"
import { phoneVoiceHome } from "@/lib/voice-home"
import type { VoiceHomeState } from "@/lib/voice-home/model"
import { keptIn, retryable } from "@/lib/voice-home/model"

import { pairing } from "./index"
import type { Pairing } from "./model"
import { notesAtHome } from "./notes"
import { whenPairingKnown } from "./pairing-known"
import { askAudio } from "./voice-audio"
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
 * `whenPairingKnown`, as a reader of places says it: from then on `voiceKept`
 * says no take's place is `unknown` (#3152). My data reads this phone's side
 * again then, by itself.
 */
export const whenPlacesKnown = whenPairingKnown

/** Where a take waiting to go home is kept, by whether this phone is paired. */
const GOING_UNDER: Readonly<Record<Pairing["kind"], TakeKept>> = {
  paired: { place: "going" },
  unpaired: ON_PHONE,
  reading: { place: "unknown" },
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
  leetypeNotesAtHome(() => notesAtHome("leetype"))
  soundbiteKeeping()?.atHome((): ((id: string) => HomeHolds) => {
    const records = notesAtHome("soundbite")
    return (id) => {
      const audio = takeAtHome(voiceKept(id))
      return audio === "held" ? records(id) : audio
    }
  })
}

/**
 * Hands each offline set what home holds, read back, so it may make room at
 * its cap with those and no others (HF5): the lens takes, LeetType takes,
 * Rust Rounds notes, Studio idea takes and takes with no scene by their
 * voice notes, with where each is kept (MIC3,
 * `voiceKept`), where each scene note and each spoken reflection is kept,
 * and the stores of study notes (`holdNotes`). Korean's word sets and
 * grammar-lens record ask for themselves (`koreanEntriesAtHome`,
 * `lensEntriesAtHome`). Each reads `sent` once per look.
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
  rustWeekDesk.audioFrom(askAudio)
  interviewDesk.keptWhere(voiceKept)
  interviewDesk.audioFrom(askAudio)
  libraryTakesDesk.keptWhere(voiceKept)
  sceneNotesKept(voiceKept)
  reflectionNotesKept(voiceKept)
  holdNotes()
}
