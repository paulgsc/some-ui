import type { JSX } from "react"
import { useState } from "react"
import { dayOf, dayWords } from "@some-ui/core-utils"
import { CardLink, CardLinkBody } from "@some-ui/shared"

import { useMinuteClock } from "@/lib/clock"
import type { Reflection } from "@/lib/session-reflection"
import { ELSEWHERE, elsewhere } from "@/lib/session-reflection/read-here"
import { useReflections } from "@/lib/session-reflection/use-reflections"

import { ReflectionSheet } from "./reflection-sheet"
import { WrittenRows } from "./written-rows"

/** When `reflection` was said, as its row says it and as its let go names it. */
function whenSaid(reflection: Reflection): { mark: string; named: string } {
  const at = new Date(reflection.createdAt)
  const mark = at.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  })
  const time = at.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
  return { mark, named: `the one from ${mark} at ${time}` }
}

/**
 * The written reflections on a session this phone doesn't have (HS5): typed
 * on another phone, or on a session since let go here. They are read in one
 * place of their own, the newest first, so none is out of reach for want of
 * a session to be read under. Absent with none.
 */
export const ReflectionsElsewhere = ({
  sessions,
}: {
  /** The sessions listed on this phone. */
  sessions: ReadonlyArray<{ readonly id: string }>
}): JSX.Element | null => {
  const [open, setOpen] = useState(false)
  const { read } = useReflections()
  const now = useMinuteClock()
  const rows = elsewhere(read, new Set(sessions.map((s) => s.id)))
  const newest = rows.at(0)
  if (newest === undefined) return null
  return (
    <>
      <CardLink asChild className="min-h-14 px-4 py-3">
        <button type="button" onClick={() => setOpen(true)}>
          <CardLinkBody className="gap-0.5">
            <span className="text-sm font-semibold">{ELSEWHERE.title}</span>
            <span className="text-muted-foreground text-xs">
              {ELSEWHERE.newest(dayWords(newest.createdAt, dayOf(now)))}
            </span>
          </CardLinkBody>
        </button>
      </CardLink>
      <ReflectionSheet
        open={open}
        onOpenChange={setOpen}
        title={ELSEWHERE.title}
        description={ELSEWHERE.why}
      >
        <WrittenRows rows={rows} whole when={whenSaid} />
      </ReflectionSheet>
    </>
  )
}
