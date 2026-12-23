/**
 * My data's Korean word sets page (MY-DATA MD7, #2496): each word set this
 * phone keeps for Read aloud, newest first, with when it was added and first
 * opened, how many sentences it reads, and whether home has a copy yet. A
 * set is a cache (C2415, which moves C232): the oldest home has a copy of
 * leaves when a new one comes in at the cap, so nothing here changes one.
 * The page holds no touch code (GES5). The store is `lib/my-data`'s
 * `phoneWordSetsPage`; every word is `WORD_SETS`. Phone build only.
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import { Reading } from "@some-ui/shared"
import type { WordSetRow } from "@some-ui/topik"

import { phoneWordSetsPage } from "@/lib/my-data"
import { WORD_SETS } from "@/lib/my-data/words"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { MyDataHeading } from "@/components/settings/device-my-data-parts"

const WORDS = WORD_SETS

/** What a set's row says of home's copy; nothing once home has it. */
const AT_HOME: Readonly<Record<WordSetRow["atHome"], string | null>> = {
  held: null,
  notHeld: WORDS.notHome,
  unread: WORDS.checking,
}

const SetRow = ({ row }: { row: WordSetRow }): JSX.Element => (
  <li className="flex flex-col gap-1 p-3">
    <span className="text-sm font-medium break-words">{row.title}</span>
    <span className="text-muted-foreground text-xs">
      {[
        WORDS.added(row.addedAt),
        WORDS.opened(row.openedAt),
        WORDS.sentences(row.lines),
      ].join(" · ")}
    </span>
    {row.setAside ? (
      <span className="text-muted-foreground text-xs">{WORDS.setAside}</span>
    ) : null}
    {AT_HOME[row.atHome] === null ? null : (
      <span className="text-muted-foreground text-xs">
        {AT_HOME[row.atHome]}
      </span>
    )}
  </li>
)

/** My data's Korean word sets page, read on mount and on a drag down. */
export const DeviceMyDataWordSets = (): JSX.Element => {
  const page = phoneWordSetsPage()
  const state = useSyncExternalStore(page.subscribe, page.getSnapshot)
  useEffect(() => {
    page.open()
    return screenRefreshers.register({
      what: WORDS.pullWhat,
      checkAgain: page.checkAgain,
    })
  }, [page])
  return (
    <>
      <MyDataHeading title={WORDS.title} />
      {state.kind === "read" ? (
        <p className="text-muted-foreground text-sm">
          {WORDS.lead(state.list.limit)}
        </p>
      ) : null}
      {state.kind === "reading" ? <Reading>{WORDS.reading}</Reading> : null}
      {state.kind === "unread" ? (
        <p className="text-muted-foreground text-sm">{WORDS.unread}</p>
      ) : null}
      {state.kind === "read" ? (
        state.list.sets.length === 0 ? (
          <p className="text-muted-foreground text-sm">{WORDS.none}</p>
        ) : (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-medium">
              {WORDS.kept(state.list.sets.length, state.list.limit)}
            </h2>
            <ul className="bg-card divide-y rounded-xl border">
              {state.list.sets.map((row) => (
                <SetRow key={row.id} row={row} />
              ))}
            </ul>
          </section>
        )
      ) : null}
    </>
  )
}
