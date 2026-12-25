import type { JSX } from "react"
import { useState } from "react"
import { cn } from "@some-ui/core-utils"
import { Button, Notice, useConfirmSheet } from "@some-ui/shared"
import { X } from "lucide-react"

import type { Reflection } from "@/lib/session-reflection"
import { reflectionLine } from "@/lib/session-reflection/read-here"

import { letGo } from "./let-go"

/** What the phone says when it wouldn't store a change to the reflections. */
export const NOT_STORED = "The phone wouldn't store that. Try again."

/** A typed line or the one-tap answers. */
export type Written = Reflection & {
  body: Exclude<Reflection["body"], { kind: "voice" }>
}

/**
 * Written reflections as rows, each with when it was said and its let go,
 * which asks first, since it cannot be brought back here. One home holds
 * stays on home, whichever phone wrote it.
 */
export const WrittenRows = ({
  rows,
  when,
  whole = false,
}: {
  rows: ReadonlyArray<Written>
  /** What leads the row, and the row as its let go names it: "the one at 2:10". */
  when: (row: Written) => { readonly mark: string; readonly named: string }
  /** Each line in full, where the list is there to be read. */
  whole?: boolean
}): JSX.Element => {
  const { ask, sheet } = useConfirmSheet()
  const [refused, setRefused] = useState(false)
  const go = (id: string): void => setRefused(!letGo([id]))

  // The phone asks in a sheet; the desktop web keeps the browser's dialog
  // (CLAUDE.md, "The phone and the desktop web are separate surfaces").
  const confirmLetGo = (id: string, named: string): void => {
    if (import.meta.env.VITE_DEVICE_BACKEND !== "true") {
      if (confirm(`Let go of ${named}? It can't be brought back.`)) {
        go(id)
      }
      return
    }
    ask({
      title: "Let this one go?",
      description: `This phone lets go of ${named}, and it can't be brought back here. One home already has stays on home.`,
      confirm: "Let it go",
      onConfirm: () => go(id),
    })
  }

  return (
    <>
      <ul className="flex flex-col gap-1">
        {rows.map((reflection) => {
          const { mark, named } = when(reflection)
          return (
            <li
              key={reflection.id}
              className={cn(
                "bg-muted/60 flex gap-2 rounded-md py-1 pr-1 pl-2.5 text-sm",
                whole ? "items-start" : "items-center"
              )}
            >
              <span
                className={cn(
                  "text-muted-foreground w-12 shrink-0 font-mono text-xs",
                  whole && "pt-2"
                )}
              >
                {mark}
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1",
                  whole ? "py-1.5 break-words" : "truncate"
                )}
              >
                {reflectionLine(reflection)}
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8 shrink-0"
                aria-label={`Let go of ${named}`}
                onClick={() => confirmLetGo(reflection.id, named)}
              >
                <X className="size-3.5" aria-hidden />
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
    </>
  )
}
