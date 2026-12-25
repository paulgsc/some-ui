/**
 * Wires the voice lane to the stores its notes live in, while `./voice`'s
 * hook keeps it started (`watchVoiceNotes`): each change asks for a copy
 * pass (`./voice-copy`), and each move of what home holds hands it on
 * (`./voice-held`, `./voice-let-go`).
 */
import { dayTakesDesk } from "@/lib/day-takes"
import { phoneGameBites } from "@/lib/game-bites"
import { hunchTakesDesk } from "@/lib/hunch-takes"
import { ideaBundleDesk, ideaRedoDesk, ideaTakesDesk } from "@/lib/idea-takes"
import { interviewDesk } from "@/lib/interview-week"
import { phoneJobs } from "@/lib/jobs"
import { leetypeTakesDesk } from "@/lib/leetype-takes"
import { lensTakesDesk } from "@/lib/lens-takes"
import { libraryTakesDesk } from "@/lib/library-takes"
import { onAudioSettled } from "@/lib/reflection-voice"
import { rustRoundsDesk, rustWeekDesk } from "@/lib/rust-rounds"
import { phoneSceneVoice } from "@/lib/scene-voice"
import { reflections } from "@/lib/session-reflection"
import { onSoundbitesKept, soundbiteKeeping } from "@/lib/soundbite-keeping"
import { onStudioKept, studioKeeping } from "@/lib/studio-keeping"
import { phoneVoiceHome } from "@/lib/voice-home"
import { wireVoiceMarks } from "@/lib/voice-marks"

import { onHomeSound } from "./home-sound"
import { homeLink, pairing } from "./index"
import { onHomeVersion, onServes } from "./serves-now"
import { copySoon } from "./voice-copy"
import { tellWhereKept } from "./voice-held"
import { letGoDeletedHere, letGoHeld } from "./voice-let-go"
import { linkPairing } from "./voice-run"

/**
 * Copies each new note while the phone is paired, until stopped. The stores
 * that hold notes are listened to only once the phone is paired, so a phone
 * that never was builds none of them for this.
 */
export function watchVoiceNotes(): () => void {
  // First, so what home holds is read under the pairing alone (HP1).
  phoneVoiceHome().follow(linkPairing)
  const stores: Array<() => void> = []
  let takes = false
  let saidBites = false
  const changed = (): void => {
    if (pairing().kind === "paired" && stores.length === 0) {
      stores.push(
        reflections.subscribe(copySoon),
        // A spoken reflection is listed before its audio is written.
        onAudioSettled(copySoon),
        phoneJobs().subscribe(copySoon),
        // A scene note is listed once its audio is written.
        phoneSceneVoice().subscribe(() => {
          copySoon()
          letGoHeld()
        }),
        // A bite's release (Undo closed) is a change to its record.
        phoneGameBites().subscribe(copySoon),
        lensTakesDesk.phone().takes.subscribe(copySoon),
        hunchTakesDesk.phone().takes.subscribe(copySoon),
        dayTakesDesk.phone().takes.subscribe(copySoon),
        leetypeTakesDesk.phone().takes.subscribe(copySoon),
        rustRoundsDesk.phone().takes.subscribe(copySoon),
        ideaTakesDesk.phone().subscribe(copySoon),
        // A new idea's takes go once it is sent (ST26): its Send is a change.
        ideaBundleDesk.phone().takes.subscribe(copySoon),
        // An answer said again goes once its idea is sent again (#2579).
        ideaRedoDesk.phone().takes.subscribe(copySoon),
        // A week's takes go once it is sent (RR13): its Send is a change.
        rustWeekDesk.phone().takes.subscribe(copySoon),
        // An interview week's take goes once its page is left (IW20).
        interviewDesk.phone().takes.subscribe(copySoon),
        libraryTakesDesk.phone().takes.subscribe(copySoon),
        // A point's note waits for home to serve this build (RR24, C681).
        onServes(copySoon)
      )
    }
    // A kept take is a write to its project, once Studio has handed it in.
    const studio = studioKeeping()
    if (stores.length > 0 && studio !== null && !takes) {
      takes = true
      stores.push(studio.store.subscribe(copySoon))
    }
    // Likewise a soundbite, once its store is handed in.
    const bites = soundbiteKeeping()
    if (stores.length > 0 && bites !== null && !saidBites) {
      saidBites = true
      stores.push(bites.store.subscribe(copySoon))
    }
    copySoon()
  }
  // First, so nothing below can leave Let go owing nothing for the launch:
  // it owes each note's mark in the record before its standing is written
  // (LA13).
  const unwire = wireVoiceMarks({
    owe: (id, at, from) => phoneVoiceHome().owe(id, at, from),
    unowe: (id): void => {
      phoneVoiceHome().unowe(id)
    },
  })
  tellWhereKept()
  changed()
  letGoHeld()
  void letGoDeletedHere()
  let under: string | null = null
  const stops = [
    unwire,
    phoneVoiceHome().subscribe(letGoHeld),
    // Another version of home may read what the last one couldn't (VO4).
    onHomeVersion((version) => {
      phoneVoiceHome().homeIs(version)
      copySoon()
    }),
    // What home holds moved: each row says so.
    phoneVoiceHome().subscribe(tellWhereKept),
    // Home answered whether it has a note's sound (OHS1): one it lacks, still
    // here, goes to it again (HLS1).
    onHomeSound(() => {
      tellWhereKept()
      copySoon()
    }),
    // The pairing read, or a new one: what home holds is known now.
    homeLink().subscribe(() => {
      tellWhereKept()
      const now = pairing()
      const id = now.kind === "paired" ? now.id : null
      if (id === under) return
      under = id
      letGoHeld()
      void letGoDeletedHere()
    }),
    homeLink().subscribe(changed),
    onStudioKept(() => {
      tellWhereKept()
      changed()
      letGoHeld()
      void letGoDeletedHere()
    }),
    onSoundbitesKept(() => {
      tellWhereKept()
      changed()
      letGoHeld()
      void letGoDeletedHere()
    }),
  ]
  return (): void => {
    for (const stop of [...stops, ...stores]) stop()
  }
}
