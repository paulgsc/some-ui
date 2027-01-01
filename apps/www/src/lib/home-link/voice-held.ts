/**
 * Tells each store on this phone where home's word says its notes are kept
 * (MIC3, HF5, OS1): what home holds, read back, for what its rows say of each
 * take, and so a cap refuses a new one only for those home doesn't hold.
 * Letting their audio go is `./voice-let-go`'s (LG1).
 */
import type { HomeWord } from "@some-ui/core-utils"
import { assertNever } from "@some-ui/core-utils"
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
import { quickfireDesk } from "@/lib/quickfire"
import {
  reflectionAudioFrom,
  reflectionNotesKept,
} from "@/lib/reflection-voice"
import { rustRoundsDesk, rustWeekDesk } from "@/lib/rust-rounds"
import { sceneNotesFrom, sceneNotesKept } from "@/lib/scene-voice"
import { soundbiteKeeping } from "@/lib/soundbite-keeping"
import { speakDesk } from "@/lib/speak"
import { studioKeeping } from "@/lib/studio-keeping"
import type { PatternDesk } from "@/lib/takes-desk"
import { takeAtHome } from "@/lib/takes-desk"
import { phoneVoiceHome } from "@/lib/voice-home"
import type { VoiceHomeState } from "@/lib/voice-home/model"
import { keptIn, retryable } from "@/lib/voice-home/model"

import { keptUnlessDeleted } from "./deleted-here"
import { homeLacksSound } from "./home-sound"
import { pairing } from "./index"
import type { Pairing } from "./model"
import { notesAtHome, notesSaidAtHome } from "./notes"
import { whenPairingKnown } from "./pairing-known"
import { askAudio, homeHasNoSound } from "./voice-audio"
import { refusedWhy } from "./words"

/** Home's held notes as a set, made again only when the list changes. */
let heldFrom: ReadonlyArray<string> | null = null
let heldSet: ReadonlySet<string> = new Set()
const NONE: ReadonlySet<string> = new Set()

/**
 * Whether the voice record's word is that of the home this phone is known to
 * be paired with now (HP1). While the pairing is read, or before the record
 * follows it, what is stored can be another home's word: where storage was
 * full as the pairing changed, the record still names the one before.
 */
function wordStands(state: VoiceHomeState): boolean {
  const now = pairing()
  return now.kind === "paired" && now.id === state.pairing
}

/** What the home paired with now is known to hold; none until that is known. */
export function heldIds(): ReadonlySet<string> {
  const state = phoneVoiceHome().getSnapshot()
  const { held } = state
  if (!wordStands(state)) return NONE
  if (held !== heldFrom) {
    heldFrom = held
    heldSet = new Set(held)
  }
  return heldSet
}

/** Calls `listener` each time what home holds of the notes may have moved; returns the stop. */
export const onVoiceHeld = (listener: () => void): (() => void) =>
  phoneVoiceHome().subscribe(listener)

/** Where each note is kept, made again only when the record changes. */
let kept: {
  readonly from: VoiceHomeState
  readonly of: (id: string) => TakeKept
} | null = null

/**
 * Where a take of a kind this lane carries is kept, and since when (MIC3):
 * what its desk's rows say. A copy waiting while the phone is unpaired goes
 * nowhere, so its take is kept on this phone until the phone is paired again
 * (`tellWhereKept` hears the pairing change). A kind no lane carries is never
 * asked, so its rows say it is kept on this phone.
 */
export function voiceKept(id: string): TakeKept {
  const state = phoneVoiceHome().getSnapshot()
  if (kept?.from !== state) kept = { from: state, of: keptIn(state) }
  const where = kept.of(id)
  // No cap may trust it: whose word it is isn't known until the pairing is
  // read, and then it is another home's, so none of this one's.
  if (where.place === "home" && !wordStands(state))
    return pairing().kind === "reading" ? { place: "unknown" } : ON_PHONE
  // Home answered it has no sound for it (OHS1), so it isn't held (HLS1).
  if (where.place === "phone" && homeLacksSound(id))
    return { ...where, soundless: true }
  if (where.place !== "going") return where
  // Going home only on a paired phone; on this phone, saying nothing of
  // home, while the pairing record is read (PO1, #3157).
  const now = pairing()
  return keptUnlessDeleted(
    GOING_UNDER[now.kind],
    id,
    now.kind === "paired" ? now.id : null
  )
}

/**
 * What home has told this phone of recording `id` (#4348, C2980):
 * `voiceKept`'s word, and what one home doesn't have waits for.
 */
export function homeWord(id: string): HomeWord {
  const kept = voiceKept(id)
  const under = pairing().kind
  const until = under === "unpaired" ? ("paired" as const) : null
  switch (kept.place) {
    case "home": {
      return kept.soundless === true
        ? { says: "lost" }
        : { says: "has", since: kept.since }
    }
    case "going": {
      return { says: "going" }
    }
    case "refused": {
      return { says: "refused", because: voiceRefusal(id)?.why ?? null }
    }
    case "phone": {
      return kept.soundless === true
        ? { says: "lost" }
        : { says: "not-yet", until }
    }
    case "unknown": {
      return { says: "unread" }
    }
    default: {
      return assertNever(kept)
    }
  }
}

/** `homeWord` of a recording this phone lists, which may be one that never goes. */
export const homeWordOf = ({
  id,
  staysHere,
}: {
  readonly id: string
  readonly staysHere?: true
}): HomeWord =>
  staysHere === true ? { says: "not-yet", until: null } : homeWord(id)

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
 * Hands the stores whose records go as study notes (`./notes`) what
 * home holds of them, read back: LeetType's answer notes by their study
 * notes, and a soundbite once home holds both its audio and its record, which
 * is what lets it leave, never what its row says of where it is (SBP1). Each
 * store tells its screen, so a "full" line drawn before home held any clears
 * (OS1, #2408). Practice's drain calls it once its notes part ends, since
 * that run is what moves what home holds of their records.
 */
export function holdNotes(): void {
  leetypeNotesAtHome(
    () => notesAtHome("leetype"),
    () => notesSaidAtHome("leetype")
  )
  soundbiteKeeping()?.atHome((): ((id: string) => HomeHolds) => {
    const records = notesAtHome("soundbite")
    return (id) => {
      const audio = takeAtHome(voiceKept(id))
      return audio === "held" ? records(id) : audio
    }
  })
}

/**
 * Tells every store of recordings where each is kept, from the voice lane
 * (MIC3, `voiceKept`), and where to hear one whose audio has left this phone
 * (LG1, `askAudio`); the stores of study notes hear what home holds of them
 * (`holdNotes`). A store at its cap refuses a new recording only for those
 * home doesn't hold. Korean's word sets and grammar-lens record ask for
 * themselves (`koreanEntriesAtHome`, `lensEntriesAtHome`). Each reads `sent`
 * once per look.
 */
export function tellWhereKept(): void {
  for (const desk of DESKS) {
    desk.keptWhere(voiceKept)
    desk.audioFrom(askAudio)
  }
  sceneNotesKept(voiceKept)
  sceneNotesFrom(askAudio)
  reflectionNotesKept(voiceKept)
  reflectionAudioFrom(askAudio)
  const bites = soundbiteKeeping()
  bites?.keptWhere(voiceKept)
  bites?.audioFrom(askAudio, homeHasNoSound, homeLacksSound)
  studioKeeping()?.atHome((id) => voiceKept(id).place === "home")
  holdNotes()
}

/** The desks of takes whose recordings the voice lane carries. */
const DESKS: ReadonlyArray<Pick<PatternDesk, "keptWhere" | "audioFrom">> = [
  lensTakesDesk,
  hunchTakesDesk,
  quickfireDesk,
  speakDesk,
  dayTakesDesk,
  leetypeTakesDesk,
  rustRoundsDesk,
  rustWeekDesk,
  interviewDesk,
  ideaTakesDesk,
  ideaBundleDesk,
  ideaRedoDesk,
  libraryTakesDesk,
]
