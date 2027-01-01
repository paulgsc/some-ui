/**
 * The voice lane's run (`sendVoice`): a copy pass, then each copy waiting
 * sent, then what rides the same exchange, in order (STEP1, core-utils'
 * `steps`): none of it needs every note to have gone but what lets a take go.
 *
 * LG1 (`./voice-let-go`): nothing is let go on a third party's word; Drive's
 * word lets a Studio take go only as home says it and the owner's choice
 * allows (`letGoOnHomesWord`).
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { inSteps, localStorageOrNull, onceSynced } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"

import { SyncStoppedError } from "@/lib/device-backend/home-sync"
import { justRead } from "@/lib/pull-refresh/policy"
import { saidAbout } from "@/lib/speak/said-about"
import { studioKeeping } from "@/lib/studio-keeping"
import { takeConveyor } from "@/lib/take-conveyor"
import type { StationsPort } from "@/lib/take-conveyor/runtime"
import { phoneVoiceHome } from "@/lib/voice-home"
import type { VoiceHomePort } from "@/lib/voice-home/home"
import { exchangeVoice } from "@/lib/voice-home/home"
import type { AsidePort } from "@/lib/voice-home/model"
import { NO_PASS, runEnd } from "@/lib/voice-home/model"
import type { PairingPort } from "@/lib/voice-home/runtime"

import { noteDeleted, withoutDeleted } from "./deleted-here"
import { phoneEpisodeNotes, sendEpisodeNotes } from "./episode-notes"
import { phoneIdeas, sendIdeas } from "./ideas"
import { homeLink, pairing } from "./index"
import { askOnDrive } from "./on-drive"
import { sendSaidAbout } from "./said-about"
import { markSetAside, takesAside } from "./set-aside"
import { blockedOf, unanswered } from "./settle"
import { askHomeOf, askOfGone, homeHas } from "./still-on-home"
import { sendStationMoves } from "./take-stations"
import { phoneVideos, sendVideos } from "./videos"
import { candidates, ownAudio } from "./voice-candidates"
import { copyPasses, copyRunning, copySoon, goneUnasked } from "./voice-copy"
import {
  letGoDeleted,
  letGoWentAtClose,
  readyToLetGo,
  settleRefused,
} from "./voice-let-go"
import { letGoAt, marksSendable } from "./voice-marks-owed"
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
  // Stopped, or stepped aside for another lane: the rest of the run ends so.
  if (error instanceof SyncStoppedError) return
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

/** Home's last word on which takes Drive has: under which pairing, of which takes, and when (epoch ms). */
let driveSaid: {
  readonly pairing: string
  readonly of: string
  readonly at: number
} | null = null

/**
 * Under "Keep each until Drive has it too", asks home which of the Studio
 * takes it holds, still on this phone, a Build Journal session found in
 * Drive (`./on-drive`, HF11), and lets those go, as the owner's choice allows (LG1). Under any
 * other choice, or none, or moments after it asked of the same takes, it asks nothing: home holding them lets them go already. What it cannot read lets nothing go, and
 * the run it rides ends as its notes did.
 */
async function letGoOnHomesWord(
  send: HomeCall,
  pairing: string
): Promise<void> {
  const studio = studioKeeping()
  if (studio?.letGo() !== "drive") return
  try {
    const ids = studio.waitingIds(await studio.store.list())
    if (ids.length === 0) return
    const of = ids.join()
    if (
      driveSaid?.pairing === pairing &&
      driveSaid.of === of &&
      justRead(driveSaid.at, Date.now())
    )
      return
    const onDrive = await askOnDrive(send, ids)
    if (onDrive === null) {
      unheard(new Error("home did not answer which takes Drive has"))
      return
    }
    await studio.letGoOnDrive(onDrive)
    driveSaid = { pairing, of, at: Date.now() }
  } catch (error) {
    unheard(error)
  }
}

/**
 * The set-aside marks due, of what the phone's stores hold now, and of
 * `onHome`, the notes home listed as it was asked, with none here to send (VO5).
 */
function marksDueNow(onHome: ReadonlyArray<string>): AsidePort {
  const { marks } = phoneVoiceHome()
  const listed = candidates()
  const sendable = marksSendable(listed)
  // One whose audio has left has none to send again, so a home it is paired
  // with anew is never told of it, and may hold it all the same: ask.
  // Nor has one of `onHome`.
  const away = new Set([
    ...listed.filter((each) => each.away === true).map(({ note }) => note.id),
    ...onHome,
  ])
  return {
    due: () => marks.due(away).filter(sendable),
    answered: marks.answered,
  }
}

/**
 * The voice lane's exchange: a copy pass first, so a note the watch could
 * not copy yet is tried again, and one with no room for a copy, or for the
 * record of it, is handed over to go straight from its store
 * (VO3), then each copy waiting sent (`exchangeVoice`), then, once that
 * synced, home's word on which Studio takes Drive has (`letGoOnHomesWord`).
 * Then, whether or not the notes all went (STEP1): each Studio idea sent
 * whole that home doesn't hold (`sendIdeas`, ST26), whose said answers name
 * notes that have just gone, each note left on an
 * episode home doesn't hold (`sendEpisodeNotes`, SFEED6), the set-aside marks due
 * (`markSetAside`, MIC2), each Studio video kept for
 * home to make (`sendVideos`, ST33), whose takes name notes too, then each
 * move of a Studio take along the conveyor (`sendStationMoves`, CONVEYOR1).
 * One naming a note home doesn't hold yet is answered so, and goes again on a
 * later run; a move of a take whose note or mark a step left behind
 * waits with it. The run ends as the first of these that failed did. A run that sent all it had still fails,
 * saying why, if that pass left a note it could copy uncopied (`runEnd`,
 * LA14).
 */
export async function sendVoice(
  send: HomeCall,
  at: { readonly pairing: string }
): Promise<HomeExchanged> {
  phoneVoiceHome().follow(linkPairing)
  copySoon()
  let pass = NO_PASS
  // And the pass that one under way owes after it: what a run sends goes by
  // the stores as last read, which a pass just begun has yet to read (LA13).
  for (let on = copyRunning(); on !== null; on = copyRunning()) {
    await on
    pass = copyPasses.getSnapshot()
  }
  const home = phoneVoiceHome()
  const ask = askHomeOf(send, at.pairing)
  // Those home lists as it is asked in this run (VO5).
  const onHome = new Set<string>()
  // Never one another home deleted for good (DHG1).
  const keeping: VoiceHomePort = {
    ...home.keeping,
    state: () => withoutDeleted(home.keeping.state(), at.pairing),
    answered: (answer) => {
      if (answer.kind === "listed") onHome.add(answer.id)
      home.keeping.answered(answer)
    },
  }
  // The takes the steps before left behind: a move of one waits, since home
  // drops a move of a take it doesn't hold, and files one ready for pickup
  // that it hasn't heard was set aside.
  const leftBehind = new Set<string>()
  const notesGo = async (): Promise<HomeExchanged> => {
    const ended = await exchangeVoice(
      keeping,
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
      at.pairing,
      { own: ownAudio, home: ask },
      { at: letGoAt, taken: takesAside }
    )
    // One can wait though the step synced: its store isn't read yet (VO5).
    for (const { id } of keeping.state().waiting) leftBehind.add(id)
    return ended
  }
  const marksGo = async (): Promise<HomeExchanged> => {
    const { waiting, aside } = keeping.state()
    const waits = new Set(waiting.map(({ id }) => id))
    const owed = aside.owed.map(({ id }) => id)
    const owing = owed.filter((id) => onHome.has(id))
    // One listed in an earlier run, set aside since, waits for no send.
    const settled = owed.filter(
      (id) => !waits.has(id) && homeHas(pairing(), id) === true
    )
    const marks = marksDueNow([...owing, ...settled])
    const ended = await markSetAside(marks, send)
    // Each whose mark home took waits no more, but for one whose audio came
    // back meanwhile: that is sent.
    for (const id of owing)
      if ((await home.keeping.audio(id)) === null)
        home.keeping.answered({ kind: "listed", id, pairing: at.pairing })
    if (ended.kind === "failed")
      for (const { id } of marks.due()) leftBehind.add(id)
    return ended
  }
  const conveyor = takeConveyor().port
  const moves: StationsPort = {
    due: () => conveyor.due().filter(({ take }) => !leftBehind.has(take)),
    answered: conveyor.answered,
  }
  return runEnd(
    pass,
    await inSteps([
      // Only once every note went: it lets takes go.
      onceSynced(notesGo, async () => {
        await letGoOnHomesWord(send, at.pairing)
        return { kind: "synced" }
      }),
      (): Promise<HomeExchanged> =>
        sendIdeas(phoneIdeas(localStorageOrNull(), at.pairing), send),
      (): Promise<HomeExchanged> =>
        sendEpisodeNotes(
          phoneEpisodeNotes(localStorageOrNull(), at.pairing),
          send
        ),
      marksGo,
      (): Promise<HomeExchanged> => {
        const waits = new Set(keeping.state().waiting.map(({ id }) => id))
        return sendSaidAbout(
          {
            due: () =>
              [...saidAbout.owed()]
                .reverse()
                .filter(({ id }) => !waits.has(id) && !leftBehind.has(id)),
            took: saidAbout.took,
          },
          send
        )
      },
      (): Promise<HomeExchanged> =>
        sendVideos(phoneVideos(localStorageOrNull(), at.pairing), send),
      (): Promise<HomeExchanged> => sendStationMoves(moves, send),
      // After all that is sent, so asking of these holds none of it up (VO5).
      async (): Promise<HomeExchanged> => {
        await askOfGone(goneUnasked(), ask)
        return { kind: "synced" }
      },
    ])
  )
}
