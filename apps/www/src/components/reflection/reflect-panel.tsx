import type { JSX, SubmitEvent } from "react"
import { useState } from "react"
import { formatTimecode } from "@some-ui/core-utils"
import { Button, Input, Notice } from "@some-ui/shared"

import { useMinuteClock } from "@/lib/clock"
import type { KeepResult, Reflection } from "@/lib/session-reflection"
import {
  answersOf,
  inOrder,
  QUESTIONS,
  REFLECTION_TEXT_MAX,
  reflections,
  staleCount,
} from "@/lib/session-reflection"
import {
  useReflections,
  useReflectionsFromHome,
} from "@/lib/session-reflection/use-reflections"
import { ToggleChips } from "@/components/player/toggle-chips"

import { DeviceReflectionVoice } from "./device-reflection-voice"
import type { Written } from "./written-rows"
import { NOT_STORED, WrittenRows } from "./written-rows"

const REFUSED: Record<Exclude<KeepResult, "kept">, string> = {
  failed: NOT_STORED,
}

/** What the count says beside it: where reflections are kept. */
function where(): string {
  return import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? "written ones go to home while paired"
    : "kept in this browser"
}

const isWritten = (reflection: Reflection): reflection is Written =>
  reflection.body.kind !== "voice"

/**
 * Reflecting on one session, at any moment of it or after: say it (phone),
 * type it, or tap how it is going. The spoken ones are the take pattern's
 * rows (`DeviceReflectionVoice`); the written ones are listed below
 * (`WrittenRows`), those another phone sent home among them.
 */
export const ReflectPanel = ({
  sessionId,
  atMs,
}: {
  sessionId: string
  /** How far into the session now, or null after it ended. */
  atMs: number | null
}): JSX.Element => {
  useReflectionsFromHome()
  const { kept, read } = useReflections()
  const now = useMinuteClock().getTime()
  const [text, setText] = useState("")
  const [refused, setRefused] = useState<string | null>(null)

  // A spoken one is the take pattern's row, above.
  const own = inOrder(
    read.filter((r): r is Written => r.sessionId === sessionId && isWritten(r))
  )
  const answers = answersOf(kept, sessionId)?.answers ?? {}
  const stale = staleCount(kept, now)

  const said = (result: KeepResult): boolean => {
    setRefused(result === "kept" ? null : REFUSED[result])
    return result === "kept"
  }

  const keepText = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const line = text.trim()
    if (line === "") return
    const result = reflections.keep({
      id: crypto.randomUUID(),
      sessionId,
      createdAt: new Date().toISOString(),
      atMs,
      body: { kind: "text", text: line },
    })
    if (said(result)) setText("")
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm">
        {kept.length} kept
        {stale > 0 ? ` · ${stale} stale` : ""} · {where()}
      </p>

      {import.meta.env.VITE_DEVICE_BACKEND === "true" && (
        <DeviceReflectionVoice
          key={sessionId}
          sessionId={sessionId}
          atMs={atMs}
        />
      )}
      <form onSubmit={keepText} className="flex gap-2">
        <Input
          aria-label="Type a reflection"
          placeholder={
            import.meta.env.VITE_DEVICE_BACKEND === "true"
              ? "or type a line..."
              : "What's on your mind?"
          }
          value={text}
          maxLength={REFLECTION_TEXT_MAX}
          onChange={(event) => setText(event.target.value)}
          className="h-11"
        />
        <Button
          type="submit"
          variant="outline"
          className="h-11"
          disabled={text.trim() === ""}
        >
          Keep
        </Button>
      </form>

      <div className="flex flex-col gap-2">
        {QUESTIONS.map((question) => (
          <div
            key={question.key}
            role="group"
            aria-label={question.label}
            className="flex items-center gap-2"
          >
            <span className="text-muted-foreground w-16 shrink-0 text-sm">
              {question.label}
            </span>
            <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
              <ToggleChips
                options={question.options}
                value={answers[question.key]}
                onChange={(next) =>
                  said(
                    reflections.setAnswers(
                      sessionId,
                      { ...answers, [question.key]: next ?? undefined },
                      atMs
                    )
                  )
                }
              />
            </div>
          </div>
        ))}
      </div>

      {refused !== null && (
        <Notice tone="danger" onDismiss={() => setRefused(null)}>
          {refused}
        </Notice>
      )}

      {own.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t pt-3">
          <p className="text-sm font-medium">This session · {own.length}</p>
          <WrittenRows
            rows={own}
            when={({ atMs: said }) => {
              const timecode = said === null ? null : formatTimecode(said)
              return {
                mark: timecode ?? "after",
                named: `the one at ${timecode ?? "the end"}`,
              }
            }}
          />
        </div>
      )}
    </div>
  )
}
