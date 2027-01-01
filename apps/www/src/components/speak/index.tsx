/**
 * Speak, the phone menu's own tab (#4724): a tap says a note about what is on
 * the screen, and a second ends it. It is a tab like its neighbours; while it
 * records, only it changes, to a stop and the time. What a note came to is
 * said over the screen, never in it (HS1). Phone-only (`build.paths.ts`), as
 * the menu is.
 */
import type { JSX } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { cn, createListeners, formatTimecode } from "@some-ui/core-utils"
import {
  Notice,
  speakAbout,
  TakeNotices,
  TalkGlyph,
  useTakePattern,
} from "@some-ui/shared"
import type { TakePatternSnapshot } from "@some-ui/voice-capture"
import { takeItemView } from "@some-ui/voice-capture"
import { useMatches } from "@tanstack/react-router"
import { Square } from "lucide-react"

import { phoneSpeak, showsScreen } from "@/lib/speak"
import { subjectAt } from "@/lib/speak/subjects"
import { SPEAK_TAKE_WORDS, SPEAK_WORDS, TIME_UP } from "@/lib/speak/words"

/** Whether a note is under way: the menu then stays in reach. */
export const useSpeaking = (): boolean => {
  const { subscribe } = phoneSpeak().pattern
  return useSyncExternalStore(subscribe, phoneSpeak().isUnderWay)
}

/** Where notices are drawn now, in the order drawn: the last is in front. */
const hosts = new Set<number>()
const hostsMoved = createListeners()
let places = 0

/** Whether this is the one in front: a sheet's, over the page's. */
function useInFront(): boolean {
  const [place] = useState(() => (places += 1))
  useEffect(() => {
    hosts.add(place)
    hostsMoved.notify()
    return (): void => {
      hosts.delete(place)
      hostsMoved.notify()
    }
  }, [place])
  return useSyncExternalStore(
    hostsMoved.add,
    () => Math.max(...hosts) === place
  )
}

/** The screen that shows: its route, and what its address names. */
const useScreen = (): {
  id: string
  params: Readonly<Record<string, string | undefined>>
} | null =>
  useMatches({
    select: (
      matches
    ): {
      id: string
      params: Readonly<Record<string, string | undefined>>
    } | null => {
      const match = matches.at(-1)
      return match === undefined
        ? null
        : { id: match.routeId, params: match.params }
    },
  })

/**
 * What the last note came to, said once, on the plane in front: the shell's,
 * which every page keeps, or an open sheet's. Closed, it isn't said again.
 * One nothing was heard in is said again by one tap. `away` is a screen with
 * no menu (a lesson): a note under way ends there, kept.
 */
export const SpeakNotices = ({
  away = false,
}: {
  away?: boolean
}): JSX.Element | null => {
  const speak = phoneSpeak()
  const { pattern, tap, close, isClosed, isTimeUp, isLateStop } = speak
  const { noRoom } = useSyncExternalStore(speak.subscribe, speak.getSnapshot)
  const screen = useScreen()
  const about = screen === null ? null : subjectAt(screen.id, screen.params)
  useEffect(() => showsScreen(about), [about])
  useEffect(() => {
    if (away) pattern.leave()
  }, [away, pattern])
  const snapshot = useTakePattern(pattern)
  const isInFront = useInFront()
  const [, step] = useState(0)
  const { said } = takeItemView(snapshot, [], () => true, pattern.options)
  const ended = said?.kind === "ended" ? said.ended : null
  const saying = ended ?? snapshot.setAside
  const isUnheard = ended?.ending === "kept" && ended.unheard
  useEffect(() => {
    // The note is kept whatever they do next, so this steps aside for it: what
    // it lies over is in reach again at the next tap.
    if (!isUnheard || !isInFront) return
    const aside = ({ target }: MouseEvent): void => {
      if (!(target instanceof Element)) return
      if (target.closest("[data-notice]")) return
      // A stop a moment late, which starts nothing, is no step away from it.
      if (target.closest("[data-speak]") && isLateStop()) return
      close(ended)
      step((n) => n + 1)
    }
    document.addEventListener("click", aside, true)
    return (): void => document.removeEventListener("click", aside, true)
  }, [isUnheard, isInFront, close, ended, isLateStop])
  if (!isInFront || saying === null || isClosed(saying)) return null
  const onDismiss = (): void => close(saying)
  if (ended?.ending === "kept")
    return (
      <Notice
        key={ended.seq}
        dismissible
        onDismiss={onDismiss}
        passing={!ended.unheard}
        action={
          // Where the menu is, which stops it again, and there is room: one
          // said with none would be lost as it ended.
          ended.unheard && !away && noRoom === null
            ? {
                label: SPEAK_WORDS.again,
                onClick: () => tap(ended.answers, ended.id ?? undefined),
              }
            : undefined
        }
      >
        {isTimeUp() && `${TIME_UP} `}
        {ended.unheard
          ? SPEAK_TAKE_WORDS.ended.unheard
          : SPEAK_TAKE_WORDS.ended.kept}
      </Notice>
    )
  return (
    <TakeNotices
      view={{ said }}
      words={SPEAK_TAKE_WORDS}
      fullPage="sendHome"
      onDismiss={onDismiss}
    />
  )
}

/** How long before its time is up a note's tab counts down instead. */
const COUNTDOWN_MS = 15_000

/** What the tab shows while a note is under way. */
function shows(take: TakePatternSnapshot["take"]): string {
  if (take.kind === "keeping") return SPEAK_WORDS.keeping
  if (take.kind !== "recording") return formatTimecode(0)
  const left = take.capMs - take.elapsedMs
  return left <= COUNTDOWN_MS
    ? SPEAK_WORDS.left(Math.max(0, Math.ceil(left / 1_000)))
    : formatTimecode(take.elapsedMs)
}

/** What a tap on it does, for a screen reader. */
const labelOf = (take: TakePatternSnapshot["take"]): string =>
  take.kind === "idle"
    ? SPEAK_WORDS.start
    : take.kind === "keeping"
      ? SPEAK_WORDS.keepingLabel
      : SPEAK_WORDS.stop

export const SpeakTab = ({
  className,
}: {
  /** A tab's look, which the menu gives each of its tabs. */
  className: (isOn: boolean) => string
}): JSX.Element | null => {
  const speak = phoneSpeak()
  const { take } = useTakePattern(speak.pattern)
  const { noRoom } = useSyncExternalStore(speak.subscribe, speak.getSnapshot)
  // Said only once asked: a full phone is no news to one who isn't speaking.
  const [asked, setAsked] = useState(false)
  const at = useScreen()
  const isOn = take.kind !== "idle"
  const subject = at === null ? null : subjectAt(at.id, at.params)
  if (at === null || subject === null) return null
  return (
    <>
      <button
        type="button"
        data-speak=""
        aria-label={labelOf(take)}
        className={cn(className(isOn), "tabular-nums")}
        onClick={() => {
          const isRefused = !isOn && noRoom !== null
          setAsked(isRefused)
          if (isRefused) return
          speak.tap(subjectAt(at.id, at.params, speakAbout()) ?? subject)
        }}
      >
        <span className="flex h-7 w-12 items-center justify-center rounded-full">
          {isOn ? (
            <Square
              aria-hidden
              className="text-destructive size-5 fill-current"
            />
          ) : (
            <TalkGlyph aria-hidden className="size-5" />
          )}
        </span>
        {isOn ? shows(take) : SPEAK_WORDS.tab}
      </button>
      {asked && noRoom !== null && (
        <TakeNotices
          view={{ said: null }}
          full={SPEAK_WORDS.full}
          fullPage="sendHome"
        />
      )}
    </>
  )
}
