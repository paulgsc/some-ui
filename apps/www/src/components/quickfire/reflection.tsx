/**
 * The page after a round's last card (paulgsc/some-ui#4697): the owner says
 * what the cards showed them and may ask for a reading, then reads what home
 * heard and what came of it.
 */
import type { JSX } from "react"
import { useEffect } from "react"

import { useMinuteClock } from "@/lib/clock"
import type { QuickfireTakes } from "@/lib/quickfire"
import { reflectionRef } from "@/lib/quickfire/reflection"
import type { Quickfire, QuickfireSnapshot } from "@/lib/quickfire/runtime"
import { QUICKFIRE_WORDS as WORDS } from "@/lib/quickfire/words"

import { askable, HomeSays, Reason, useHearing, useReason } from "./spoken"

/** Asks home what came of `take`; the runtime says how often. */
function useCame(quickfire: Quickfire, take: string | undefined): void {
  const minute = useMinuteClock().getTime()
  useEffect(() => {
    if (take !== undefined) quickfire.askCame(take)
  }, [quickfire, take, minute])
}

export const Reflection = ({
  set,
  snapshot,
  quickfire,
  takes,
}: {
  set: string
  snapshot: QuickfireSnapshot
  quickfire: Quickfire
  takes: QuickfireTakes
}): JSX.Element => {
  const line = reflectionRef(set)
  const view = useReason(takes, line)
  const said = askable(view)
  useHearing(quickfire, said)
  useCame(quickfire, said)
  return (
    <article className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-bold text-balance">{WORDS.reflect}</h2>
        <p className="text-muted-foreground text-sm">{WORDS.reflectLine}</p>
      </header>
      <Reason
        line={line}
        title={WORDS.reflectSay}
        takes={takes}
        view={view}
        // Said for no pick: it is about the whole round.
        onSay={(supersedes) => takes.say(line, supersedes, null)}
        saidFor={null}
      />
      {said !== undefined && (
        <>
          <HomeSays
            title={WORDS.heard}
            words={WORDS.heardWords(snapshot.heard.get(said))}
          />
          <HomeSays
            title={WORDS.came}
            words={WORDS.cameWords(snapshot.came.get(said))}
          />
        </>
      )}
    </article>
  )
}
