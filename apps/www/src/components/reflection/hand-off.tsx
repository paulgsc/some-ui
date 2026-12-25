import type { JSX } from "react"
import { useState } from "react"
import { counted } from "@some-ui/core-utils"
import { Badge, Button, Notice, useConfirmSheet } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { Trash2 } from "lucide-react"

import { useMinuteClock } from "@/lib/clock"
import {
  bySession,
  describeAge,
  inView,
  reflections as store,
} from "@/lib/session-reflection"
import type { Reflection } from "@/lib/session-reflection"
import { useReflections } from "@/lib/session-reflection/use-reflections"

import { letGo } from "./let-go"
import { NOT_STORED } from "./written-rows"

/** Spoken ones recorded again or set aside: kept, each holding a slot. */
const outOfView = (reflections: ReadonlyArray<Reflection>): number =>
  reflections.filter((r) => !inView(r)).length

/** "2 reflections, 1 set aside": every one holds a slot, so all are counted. */
function counts(reflections: ReadonlyArray<Reflection>): string {
  const aside = outOfView(reflections)
  return `${counted(reflections.length, "reflection")}${aside === 0 ? "" : `, ${String(aside)} set aside`}`
}

/** Said where quick answers go too, on a phone that has a home, or had one. */
const HOME_KEEPS = "Home keeps your quick answers."

/** What Let go reads of a study session: its name, and its page. */
export type NamedSession = { readonly id: string; readonly name: string }

/**
 * Every session holding reflections, the longest-waiting first, its name
 * opening it, each to share (on the phone) or let go: what makes room once
 * all the slots are taken.
 */
export const HandOff = ({
  sessions,
}: {
  /** The study list's sessions, which name each group. */
  sessions: ReadonlyArray<NamedSession>
}): JSX.Element | null => {
  const { kept } = useReflections()
  const now = useMinuteClock().getTime()
  const { ask, sheet } = useConfirmSheet()
  const [refused, setRefused] = useState(false)
  const go = (ids: ReadonlyArray<string>): void => setRefused(!letGo(ids))
  const groups = bySession(kept, now)
  // A refusal leaves its group here to be said over: only the id to remember
  // could be refused with it gone, and the removal just freed its room.
  if (groups.length === 0) return null

  // The phone asks in a sheet; the desktop web keeps the browser's dialog
  // (CLAUDE.md, "The phone and the desktop web are separate surfaces").
  const confirmLetGo = (
    name: string,
    reflections: ReadonlyArray<Reflection>
  ): void => {
    const ids = reflections.map((r) => r.id)
    const aside = outOfView(reflections)
    // Spoken ones recorded again or set aside go too: the sheet says so.
    const including =
      aside === 0
        ? ""
        : `, including ${String(aside)} set aside or recorded again`
    const what = `${counted(ids.length, "reflection")}${including} from "${name}"`
    if (import.meta.env.VITE_DEVICE_BACKEND !== "true") {
      if (
        confirm(
          `Let go of ${what}? They won't be shared, and can't be brought back.`
        )
      )
        go(ids)
      return
    }
    const kept =
      store.homeKeepsAnswers() &&
      reflections.some(({ body }) => body.kind === "answers")
        ? ` ${HOME_KEEPS}`
        : ""
    ask({
      title: `Let go of ${counted(ids.length, "reflection")}?`,
      description: `From "${name}"${including}. They won't be shared, and can't be brought back.${kept}`,
      confirm: "Let go",
      onConfirm: () => go(ids),
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-sm">Oldest first</p>
      <ul className="flex flex-col gap-2">
        {groups.map((group) => {
          const session = sessions.find((s) => s.id === group.sessionId)
          const name = session?.name ?? "A deleted session"
          return (
            <li
              key={group.sessionId}
              className="flex items-center gap-2 rounded-lg border px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                {session === undefined ? (
                  <p className="truncate text-sm font-medium">{name}</p>
                ) : (
                  <Link
                    to="/sessions/$sessionId"
                    params={{ sessionId: session.id }}
                    className="flex min-h-11 items-center text-sm font-medium underline underline-offset-2"
                  >
                    <span className="truncate">{name}</span>
                  </Link>
                )}
                <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  {counts(group.reflections)} · {describeAge(group.oldestMs)}{" "}
                  old
                  {group.stale && <Badge variant="secondary">stale</Badge>}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-destructive hover:text-destructive"
                aria-label={`Let go of the reflections from "${name}"`}
                onClick={() => confirmLetGo(name, group.reflections)}
              >
                <Trash2 className="mr-1.5 size-3.5" aria-hidden />
                Let go
              </Button>
            </li>
          )
        })}
      </ul>
      {refused && (
        <Notice tone="danger" onDismiss={() => setRefused(false)}>
          {NOT_STORED}
        </Notice>
      )}
      {sheet}
    </div>
  )
}
