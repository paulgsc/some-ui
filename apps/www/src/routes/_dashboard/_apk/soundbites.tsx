import type { JSX } from "react"
import { useEffect, useState } from "react"
import { Notice, useConfirmSheet } from "@some-ui/shared"
import type { SoundbiteSituation, SoundbiteSource } from "@some-ui/soundbites"
import {
  phoneSoundbiteKeeping,
  phoneSoundbiteStore,
  Soundbites,
  soundbitesOweMarks,
} from "@some-ui/soundbites"
import { missingSaid, NONE_MISSING } from "@some-ui/voice-capture"
import { createFileRoute, useNavigate } from "@tanstack/react-router"

import { handOff, shareAgentExport } from "@/lib/agent-export"
import { useArrivalKey } from "@/lib/arrival-key"
import { headStart } from "@/lib/head-start"
import { useIntentEffect } from "@/lib/intent"
import { IntentButton } from "@/lib/intent/render"
import { useShareIntent } from "@/lib/share-intent"
import { keepSoundbites } from "@/lib/soundbite-keeping"
import { useStudySessionsKnown } from "@/lib/study-sessions"
import type { SessionRecord, SessionStatus } from "@/lib/tenant"
import { sessionsQuery } from "@/lib/tenant"
import { voiceMarks } from "@/lib/voice-marks"
import { arrived, goingOut } from "@/components/reflection/copy"

/**
 * `?say=` comes from a tap that already meant "let me talk" (Practice's "Not
 * today? Say why", a reminder's "Not today"): the page starts listening at
 * once and records which.
 */
type SoundbitesSearch = {
  say?: "sessions" | "reminder"
}

const SAY_SOURCES: ReadonlyArray<NonNullable<SoundbitesSearch["say"]>> = [
  "sessions",
  "reminder",
]

function isSaySource(
  say: unknown
): say is NonNullable<SoundbitesSearch["say"]> {
  return SAY_SOURCES.some((s) => s === say)
}

/**
 * `?say=` as the source it names. Takes `unknown`: www declares no router
 * `Register`, so `useSearch` is untyped and this is where it is narrowed.
 */
function sourceOf(say: unknown): SoundbiteSource {
  return isSaySource(say) ? say : "direct"
}

const OPEN_STATUSES: ReadonlyArray<SessionStatus> = [
  "active",
  "paused",
  "scheduled",
]

/** What the soundbite notes about where things stood, from the sessions. */
function situationFrom(
  sessions: ReadonlyArray<SessionRecord>
): SoundbiteSituation {
  const latest = sessions.reduce<string | null>(
    (max, s) => (max === null || s.updatedAt > max ? s.updatedAt : max),
    null
  )
  return {
    lastSessionAt: latest,
    openSessions: sessions.filter((s) => OPEN_STATUSES.includes(s.status))
      .length,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
}

/** Said once a copy went without what home didn't give of the sessions' notes (SEX1). */
const LACKS_NOTES =
  "Home didn't give all it keeps of these sessions, so some reflections, stops and quick answers may not be in this copy. If home was out of reach, share again once it's back."

/**
 * Everything the phone knows about studying, out through the share sheet.
 * Held while a take is in flight, so the export cannot miss it.
 */
const ShareWithAgent = ({ taking }: { taking: boolean }): JSX.Element => {
  const [missing, setMissing] = useState(NONE_MISSING)
  const [lacksNotes, setLacksNotes] = useState(false)
  const without = [missingSaid(missing), lacksNotes ? LACKS_NOTES : null]
    .filter((line) => line !== null)
    .join(" ")
  const share = useShareIntent((_: undefined, wait) => {
    // What the last copy went without is not said of this one.
    setMissing(NONE_MISSING)
    setLacksNotes(false)
    return shareAgentExport(
      phoneSoundbiteStore(),
      undefined,
      wait,
      (gone, isLacking) => {
        setMissing(gone)
        setLacksNotes(isLacking)
      }
    )
  })
  const { ask, sheet } = useConfirmSheet()
  useIntentEffect(share, (result) => {
    const going = goingOut({
      reflections: result.sent.length,
      soundbites: result.soundbites.length,
      lensAnswers: result.lens.length,
      lensTakes: result.takes.length,
      leetypeAnswers: result.leetype.notes.length,
      leetypeTakes: result.leetype.takes.length,
    })
    if (result.outcome !== "shared" || going === "") return
    ask(arrived(`the ${going}`, "Not yet", () => handOff(result.sent)))
  })
  return (
    <section className="space-y-2">
      <p className="text-muted-foreground text-sm">
        Your sessions with their reflections, soundbites, stop reasons,
        grammar-lens answers and takes, and LeetType answers and takes, as files
        for an agent to read, with the recordings home has fetched from there.
        You pick where they go. It&apos;s a copy: nothing leaves this phone for
        it.
      </p>
      <IntentButton
        state={share.state}
        onPress={() => {
          setMissing(NONE_MISSING)
          setLacksNotes(false)
          share.start(undefined)
        }}
        disabled={taking}
        variant="outline"
        size="sm"
        idleLabel="Share with an agent"
        workingLabel="Preparing..."
        wait={{ letGo: share.letGo, said: share.waitingSaid("Preparing...") }}
      />
      {share.said}
      {without !== "" && (
        <Notice tone="warning" dismissible>
          {without}
        </Notice>
      )}
      {sheet}
    </section>
  )
}

/**
 * The page's footer on the phone. The flag is read inline, so other builds
 * drop the export and its plugins (vite-env.d.ts, VITE_DEVICE_BACKEND).
 */
const shareFooter =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? (taking: boolean): JSX.Element => <ShareWithAgent taking={taking} />
    : undefined

const SoundbitesRoute = (): JSX.Element => {
  const { say } = Route.useSearch()
  const navigate = useNavigate()
  // Never waited on: the recording starts whether or not the list has
  // loaded, and a soundbite saved before it has notes no sessions.
  const { sessions } = useStudySessionsKnown()
  // The way in. Read once by the page, which keeps it until a take is
  // stored, so clearing `?say=` below does not lose it.
  const source = sourceOf(say)
  // A new request remounts the recorder (it reads its way in once); the
  // clearing below is not a new request, so it never remounts mid-take.
  const arrival = useArrivalKey(isSaySource(say) ? say : undefined)
  // Hands the store to the home link, which copies each soundbite home and
  // says which home holds (`lib/soundbite-keeping`, HF5).
  useEffect(() => {
    // Let go owes each soundbite's set-aside mark through the voice lane
    // (`lib/voice-marks`, MIC2).
    soundbitesOweMarks({
      owe: (id, at) => voiceMarks.owe(id, at, "soundbite"),
      unowe: voiceMarks.unowe,
    })
    if (import.meta.env.VITE_DEVICE_BACKEND !== "true") return
    keepSoundbites(phoneSoundbiteKeeping())
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <Soundbites
        key={arrival}
        source={source}
        autoStart={source !== "direct"}
        // Forget the request once taken over, so going back or reloading does
        // not open the microphone again.
        onAutoStart={() =>
          void navigate({ to: "/soundbites", search: {}, replace: true })
        }
        situation={() => situationFrom(sessions)}
        footer={shareFooter}
      />
    </div>
  )
}

function validateSearch(search: Record<string, unknown>): SoundbitesSearch {
  return isSaySource(search.say) ? { say: search.say } : {}
}

export const Route = createFileRoute("/_dashboard/_apk/soundbites")({
  validateSearch,
  loader: ({ context }) => {
    void headStart(context.queryClient, sessionsQuery)
  },
  component: SoundbitesRoute,
})
