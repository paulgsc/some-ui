/**
 * What is said aloud in Quickfire, on the take pattern: a card's reason, or
 * the reflection after a round (paulgsc/some-ui#4697), with what home says of
 * it.
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import { TakeItem, useTakePattern } from "@some-ui/shared"
import { takeItemView } from "@some-ui/voice-capture"

import { useMinuteClock } from "@/lib/clock"
import type { QuickfireTakes } from "@/lib/quickfire"
import type { Quickfire } from "@/lib/quickfire/runtime"
import { QUICKFIRE_WORDS as WORDS } from "@/lib/quickfire/words"

type TakeItemView = ReturnType<typeof takeItemView>

/** How what is said for `line` looks now, and the take that stands on it. */
export function useReason(takes: QuickfireTakes, line: string): TakeItemView {
  const taken = useTakePattern(takes.pattern)
  const kept = useSyncExternalStore(takes.subscribe, takes.getSnapshot)
  return takeItemView(taken, kept.takes, line, takes.pattern.options)
}

/** The take home can be asked about: one it deleted is held nowhere, so there is nothing to ask. */
export function askable(view: TakeItemView): string | undefined {
  const said = view.current.at(0)?.take
  return said?.deleted === undefined ? said?.id : undefined
}

/** Asks home what it heard in `take`, again each minute while it has yet to. */
export function useHearing(
  quickfire: Quickfire,
  take: string | undefined
): void {
  const minute = useMinuteClock().getTime()
  useEffect(() => {
    if (take !== undefined) quickfire.hear(take)
  }, [quickfire, take, minute])
}

/** What is said on the page on screen, on the take pattern. */
export const Reason = ({
  line,
  title,
  takes,
  view,
  onSay,
  saidFor,
}: {
  line: string
  /** Its heading, and its button's name. */
  title: string
  takes: QuickfireTakes
  view: TakeItemView
  /** Starts a reason, in place of the take named, or stops the one under way. */
  onSay: (supersedes: string | null) => void
  /** The letter the reason shown was said for; null when nothing tells. */
  saidFor: string | null
}): JSX.Element => {
  const { pattern } = takes
  const kept = useSyncExternalStore(takes.subscribe, takes.getSnapshot)
  // The card left, or the page: a take under way stops and is kept.
  useEffect(() => (): void => pattern.leave(), [pattern, line])
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <TakeItem
        view={view}
        label={title}
        fullPage="sendHome"
        full={kept.noRoom === null ? undefined : WORDS.noRoom[kept.noRoom]}
        onTap={() => onSay(view.supersedes)}
        onPlay={pattern.play}
        onRedo={onSay}
      />
      {saidFor !== null && (
        <p className="text-muted-foreground text-sm">
          {WORDS.saidFor(saidFor)}
        </p>
      )}
    </section>
  )
}

/** What home says of a take: as tall before the words come as after, so Prev and Next stay put (HS1). */
export const HomeSays = ({
  title,
  words,
}: {
  title: string
  words: string
}): JSX.Element => (
  <section className="flex flex-col gap-1">
    <h3 className="text-sm font-semibold">{title}</h3>
    <p
      data-scroll-intent
      className={
        // scroll-intent: a minute's words in a box of one height
        "text-muted-foreground h-20 overflow-y-auto text-sm [overflow-wrap:anywhere]"
      }
    >
      {words}
    </p>
  </section>
)
