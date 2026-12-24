/**
 * The voice lane's run (`sendVoice`): a copy pass, then each copy waiting
 * sent, then what rides the same exchange once it synced, in order.
 *
 * LG1 (`./voice-let-go`): nothing is let go on a third party's word; Drive's
 * word lets a Studio take go only as home says it and the owner's choice
 * allows (`letGoOnHomesWord`).
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { localStorageOrNull } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { studioKeeping } from "@/lib/studio-keeping"
import { takeConveyor } from "@/lib/take-conveyor"
import { phoneVoiceHome } from "@/lib/voice-home"
import { exchangeVoice } from "@/lib/voice-home/home"
import type { AsidePort } from "@/lib/voice-home/model"
import { NO_PASS, runEnd } from "@/lib/voice-home/model"
import type { PairingPort } from "@/lib/voice-home/runtime"

import { noteDeleted, withoutDeleted } from "./deleted-here"
import { phoneEpisodeNotes, sendEpisodeNotes } from "./episode-notes"
import { phoneIdeas, sendIdeas } from "./ideas"
import { homeLink, pairing } from "./index"
import { askOnDrive } from "./on-drive"
import { markSetAside } from "./set-aside"
import { blockedOf, unanswered } from "./settle"
import { sendStationMoves } from "./take-stations"
import { phoneVideos, sendVideos } from "./videos"
import { candidates } from "./voice-candidates"
import { copyPasses, copyRunning, copySoon } from "./voice-copy"
import {
  letGoDeleted,
  letGoWentAtClose,
  readyToLetGo,
  settleRefused,
} from "./voice-let-go"
import { marksSendable } from "./voice-marks-owed"
import { letGoRefused } from "./went-at-close"

/**
 * The pairing this phone holds, as the voice record follows it (HP1,
 * `lib/voice-home/model.ts`).
 */
export const linkPairing: PairingPort = {
  current: () => pairing(),
  subscribe: (listener) => homeLink().subscribe(listener),
}

/** Home's word on Drive could not be read or acted on, to the native log. */
function unheard(error: unknown): void {
  // Home's silence, or a name or certificate that stopped the request, is
  // the link's to tell, once a stretch (AW1, NA1).
  if (unanswered(error) || blockedOf(error) !== null) return
  reportFailure({
    port: "voice notes (which takes Drive has)",
    error: {
      ...toIntentError(error),
      summary:
        "Home couldn't be asked which Studio takes Drive has, so those takes stay on this phone.",
    },
  })
}

/**
 * Under "Keep each until Drive has it too", asks home which of the Studio
 * takes it holds, still on this phone, a Build Journal session found in
 * Drive (`./on-drive`, HF11), and lets those go, as the owner's choice allows (LG1). Under any
 * other choice, or none, it asks nothing: home holding them lets them go already. What it cannot read lets nothing go, and
 * the run it rides ends as its notes did.
 */
async function letGoOnHomesWord(send: HomeCall): Promise<void> {
  const studio = studioKeeping()
  if (studio?.letGo() !== "drive") return
  try {
    const ids = studio.waitingIds(await studio.store.list())
    if (ids.length === 0) return
    const onDrive = await askOnDrive(send, ids)
    if (onDrive === null) {
      unheard(new Error("home did not answer which takes Drive has"))
      return
    }
    await studio.letGoOnDrive(onDrive)
  } catch (error) {
    unheard(error)
  }
}

/**
 * The voice lane's exchange: a copy pass first, so a note the watch could
 * not copy yet is tried again, and one with no room for a copy, or for the
 * record of it, is handed over to go straight from its store
 * (VO3), then each copy waiting sent (`exchangeVoice`), then, once that
 * synced, home's word on which Studio takes Drive has (`letGoOnHomesWord`),
 * each Studio idea sent whole that home doesn't hold (`sendIdeas`, ST26),
 * whose said answers name notes that have just gone, each note left on an
 * episode home doesn't hold (`sendEpisodeNotes`, SFEED6), the set-aside marks due
 * (`markSetAside`, MIC2), and, once those synced, each Studio video kept for
 * home to make (`sendVideos`, ST33), whose takes name notes too, then each
 * move of a Studio take along the conveyor (`sendStationMoves`, CONVEYOR1),
 * which ends the run in its exchange's place. A run that sent all it had still fails,
 * saying why, if that pass left a note it could copy uncopied (`runEnd`,
 * LA14).
 */
export async function sendVoice(
  send: HomeCall,
  at: { readonly pairing: string }
): Promise<HomeExchanged> {
  phoneVoiceHome().follow(linkPairing)
  copySoon()
  const running = copyRunning()
  if (running !== null) await running
  const pass = running === null ? NO_PASS : copyPasses.getSnapshot()
  const home = phoneVoiceHome()
  const exchanged = await exchangeVoice(
    // Never one another home deleted for good (DHG1).
    {
      ...home.keeping,
      state: () => withoutDeleted(home.keeping.state(), at.pairing),
    },
    send,
    {
      // Home refuses a take it let go of at a week's close alike (IA2).
      letGo: (of, ids) =>
        letGoRefused(
          send,
          {
            letGo: (kind, gone) => letGoDeleted(kind, gone, at.pairing),
            // Paired with another home since: this one's word is not its.
            letGoWent: (went) =>
              letGoWentAtClose(went, () => {
                const now = pairing()
                return now.kind === "paired" && now.id === at.pairing
              }),
            settle: (went) => settleRefused(went, at.pairing),
          },
          of,
          ids
        ),
      ready: readyToLetGo,
      note: (kind, id) => {
        noteDeleted(kind, [id], at.pairing)
      },
      heldBack: home.deletedHeldBack,
    },
    at.pairing
  )
  if (exchanged.kind !== "synced") return runEnd(pass, exchanged)
  await letGoOnHomesWord(send)
  const ideas = await sendIdeas(
    phoneIdeas(localStorageOrNull(), at.pairing),
    send
  )
  if (ideas.kind !== "synced") return runEnd(pass, ideas)
  const notes = await sendEpisodeNotes(
    phoneEpisodeNotes(localStorageOrNull(), at.pairing),
    send
  )
  if (notes.kind !== "synced") return runEnd(pass, notes)
  const listed = candidates()
  const sendable = marksSendable(listed)
  // One whose audio has left has none to send again, so a home it is paired
  // with anew is never told of it, and may hold it all the same: ask.
  const away = new Set(
    listed.filter((each) => each.away === true).map(({ note }) => note.id)
  )
  const marks: AsidePort = {
    due: () => home.marks.due(away).filter(sendable),
    answered: home.marks.answered,
  }
  const marked = await markSetAside(marks, send)
  if (marked.kind !== "synced") return runEnd(pass, marked)
  // After the marks, so a video home won't take never holds them up.
  const videos = await sendVideos(
    phoneVideos(localStorageOrNull(), at.pairing),
    send
  )
  if (videos.kind !== "synced") return runEnd(pass, videos)
  // Last, so a move home answers oddly never holds up what came before.
  return runEnd(pass, await sendStationMoves(takeConveyor().port, send))
}
