/**
 * What the phone's routes hand to the home link of the soundbites (HF5,
 * #2180), as they do of Studio (`lib/studio-keeping`): `@some-ui/soundbites`
 * is the phone's alone, so only its `_apk` routes load it
 * (packages/some-vite-config/AUDIENCES.md). The store is handed in as the app
 * starts, whatever screen it starts on (`_apk/-phone-stores.ts`), or by a page
 * of theirs (`keepSoundbites`), and the voice lane and the drain
 * (`lib/home-link`) read it, naming soundbites' types alone. This module calls
 * nothing of the link and sends nothing: it only holds what was handed in.
 */
import type { SoundbiteStore } from "@some-ui/soundbites"
import type { HomeHolds, TakeKept } from "@some-ui/voice-capture"

import { handedIn } from "@/lib/handed-in"

/** What the lanes need of the soundbites, handed in by the phone's routes. */
type SoundbiteKeeping = {
  /**
   * What the lanes read of the kept soundbites, and the let-go of the audio
   * of those home holds (`letGoOnHome`, LG1) and of those it deleted for good
   * (`letGoDeleted`, LA19, HEARD4).
   */
  readonly store: Pick<
    SoundbiteStore,
    "list" | "audio" | "subscribe" | "letGoDeleted" | "letGoOnHome"
  >
  /**
   * How to read what home holds of them, audio and record both, once per
   * look: those may make room for a new one at the cap (soundbites'
   * `soundbitesAtHome`).
   */
  readonly atHome: (next: () => (id: string) => HomeHolds) => void
  /** Where each one's recording is, as its row says it (`soundbitesKeptWhere`). */
  readonly keptWhere: (next: (id: string) => TakeKept) => void
  /** How to hear one whose audio has left this phone (`soundbiteAudioFrom`). */
  readonly audioFrom: (
    next: (id: string) => Promise<Blob | null>,
    none?: (id: string) => boolean,
    lacks?: (id: string) => boolean
  ) => void
}

const soundbites = handedIn<SoundbiteKeeping>()

/** Hands the soundbites' pieces in; the lanes then carry them. */
export const keepSoundbites = soundbites.keep

/** The soundbites' pieces, once handed in; null until then. */
export const soundbiteKeeping = soundbites.kept

/** Calls `listener` once the soundbites' pieces are handed in. */
export const onSoundbitesKept = soundbites.onKept
