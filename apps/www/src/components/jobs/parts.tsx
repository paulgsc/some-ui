/**
 * Pieces the Jobs screens share. Each reads the phone's jobs runtime
 * (`@/lib/jobs`) and forwards taps to it; none decides anything. The Jobs
 * screens are phone-only (`build.paths.ts`): render them behind an inline
 * `VITE_DEVICE_BACKEND`.
 */
import type { ChangeEvent, JSX, ReactNode } from "react"
import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react"
import { Button, Notice, TakeList, useTakePattern } from "@some-ui/shared"
import { FolderOpen } from "lucide-react"

import type { Pairing } from "@/lib/home-link/model"
import { RESUME_BUILDER } from "@/lib/home-web"
import type { JobsSnapshot } from "@/lib/jobs"
import { phoneJobs } from "@/lib/jobs"
import { BRIEF_WORDS } from "@/lib/jobs/brief-words"
import type { JourneyContext } from "@/lib/jobs/journey"
import type { ShareKind } from "@/lib/jobs/model"
import { SCOUT_OWNER, askOf, formTakes } from "@/lib/jobs/voice-forms"
import {
  openFromDrive,
  pickVoiceGoesHome,
  voiceGoesHome,
  recordLacking,
} from "@/lib/jobs/words"
import type { Journey, Noun } from "@/lib/journey"
import { lookIn } from "@/lib/share-files"
import { journeyBarState, StatusCard } from "@/components/journey-status"

export function useJobs(): JobsSnapshot {
  const jobs = phoneJobs()
  return useSyncExternalStore(jobs.subscribe, jobs.getSnapshot)
}

/** Whether `owner`'s voice note is still opening, recording or being kept. */
export function useVoiceBusy(owner: string): boolean {
  const { take, answers } = useTakePattern(phoneJobs().voice)
  return take.kind !== "idle" && answers === owner
}

/** The résumé builder with a composition and layout preselected, for pick or scout `id`. */
export function builderHref(
  sends: { variant: string; template: string },
  id: string
): string {
  return `${RESUME_BUILDER}?${new URLSearchParams({
    variant: sends.variant,
    template: sends.template,
    pick: id,
  }).toString()}`
}

/** Where `owner`'s notes go, said under them. */
const goesWhere = (owner: string): string =>
  askOf(owner) !== null
    ? BRIEF_WORDS.sayWhyStays
    : owner === SCOUT_OWNER
      ? voiceGoesHome
      : pickVoiceGoesHome

/**
 * `owner`'s voice notes on the take pattern's parts: tap to talk, tap to
 * keep, then each note's row with Play, Redo and Let it go. Many a form,
 * each a minute at most (`JOB_VOICE_OPTIONS`). A note goes home with what
 * it is added to. Let go sets it aside (D3), and Redo keeps the one it
 * records again (D2), neither added to the form: each goes home beside what
 * was. Those of a form given up on go home without one, never while it is
 * open here (`formOpen`, #2443).
 */
export const VoiceNotes = ({
  owner,
  hint,
}: {
  owner: string
  /** What the form's notes are for, said under them. */
  hint: string
}): JSX.Element => {
  const { state } = useJobs()
  const { voice } = phoneJobs()
  useEffect(() => phoneJobs().formOpen(owner), [owner])
  // Leaving the form ends its note under way rather than recording on, and
  // stops one of its notes playing, whose Stop goes with it.
  useEffect(
    () => (): void => {
      const { answers, playback } = voice.getSnapshot()
      if (answers === owner) {
        voice.leave()
        return
      }
      // By owner, not the draft: recording the form names or files its
      // notes, and one may be playing as it goes.
      const { voice: notes } = phoneJobs().getSnapshot().state
      if (
        playback.kind !== "quiet" &&
        notes.some((n) => n.id === playback.id && n.owner === owner)
      ) {
        voice.stopPlaying()
      }
    },
    [voice, owner]
  )
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed p-3">
      <TakeList
        fullPage="sendHome"
        pattern={voice}
        answers={owner}
        takes={formTakes(state, owner)}
        label="Voice notes"
      />
      <p className="text-muted-foreground text-xs">
        {hint}. {goesWhere(owner)}
      </p>
    </div>
  )
}

/** The system picker: Android lists Drive beside the phone's own files. */
export const OpenDigest = (): JSX.Element => {
  const { importing } = useJobs()
  const where = lookIn("job-digest")
  const onPick = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    // Cleared, so picking the same file again still reads it.
    event.target.value = ""
    if (file) phoneJobs().open(file)
  }
  return (
    <div className="flex flex-col gap-1.5">
      <Button asChild variant="outline" size="sm">
        <label className="cursor-pointer">
          <FolderOpen aria-hidden />
          {importing.kind === "reading" ? "Reading…" : openFromDrive}
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={onPick}
          />
        </label>
      </Button>
      {where && <span className="text-muted-foreground text-xs">{where}</span>}
      {importing.kind === "rejected" && (
        <Notice key={importing.problem} tone="danger" dismissible>
          {importing.problem}
        </Notice>
      )}
    </div>
  )
}

/**
 * Whether this phone is paired with home, as the wing's layout reads it
 * (`usePairing`): only then does an exchange file the cards' files. Outside
 * the wing, not known (#3157), so a card claims nothing of where its file is.
 */
const KeptOnHomeContext = createContext<Pairing>({ kind: "reading" })

export const KeptOnHome = KeptOnHomeContext.Provider

/**
 * What the Jobs cards read their state from (`lib/jobs/journey`); `pairing`
 * where a page outside the wing knows it, the wing's layout's otherwise.
 */
export function useJourneyContext(pairing?: Pairing): JourneyContext {
  const { state } = useJobs()
  const wing = useContext(KeptOnHomeContext)
  return {
    state,
    pairing: pairing ?? wing,
    outgoing: phoneJobs().keeping.outgoing,
  }
}

/** A card whose title bar wears where its file is, and what it holds. */
export const JourneyCard = ({
  title,
  journey,
  noun,
  heading,
  children,
}: {
  title: ReactNode
  journey: Journey | null
  noun: Noun
  heading?: "h2" | "h3"
  children?: ReactNode
}): JSX.Element => (
  <StatusCard
    title={title}
    // oxlint-disable-next-line react/purity -- the clock read at render on purpose; Oxlint's port counts `new Date()`, which eslint-plugin-react-hooks did not (C2193)
    state={journeyBarState(journey, noun, new Date())}
    heading={heading}
  >
    {children}
  </StatusCard>
)

/**
 * Why `kind`'s file can't be filed, when the record holds something the
 * morning run couldn't read; nothing otherwise.
 */
export const FileProblem = ({
  kind,
}: {
  kind: ShareKind
}): JSX.Element | null => {
  // Read again whenever the record changes.
  useJobs()
  const outgoing = phoneJobs().keeping.outgoing(kind)
  const problem =
    outgoing !== null && "problem" in outgoing ? outgoing.problem : null
  if (problem === null) return null
  return (
    <Notice key={problem} tone="danger" dismissible>
      {problem}
    </Notice>
  )
}

/** What the record refused to keep, said once; else that it lacks some of home's (JR1). */
export const Problem = (): JSX.Element | null => {
  const { problem, state } = useJobs()
  const { recordLacks, recordRead } = state.home
  if (problem === null) {
    const says = recordLacking(recordLacks, recordRead)
    return says === null ? null : (
      <Notice key={says} tone="warning" dismissible>
        {says}
      </Notice>
    )
  }
  return (
    <Notice tone="danger" onDismiss={() => phoneJobs().dismissProblem()}>
      {problem}
    </Notice>
  )
}
