/**
 * The steps of the routine under way, on Now (#3938, C2186): each done,
 * under way, to do, or marked with no time (C2187), and a step Clock points
 * out (C2205) said so. A step still to do, or marked, opens its three
 * answers in place: doing it now, done with no time, or skipped. It draws;
 * the screen keeps what is answered.
 */
import type { JSX } from "react"
import { useState } from "react"
import { cn } from "@some-ui/core-utils"
import { Button } from "@some-ui/shared"

import type { ModeTree, Task } from "@/lib/clock/modes"
import type { NowFace } from "@/lib/clock/now-face"
import { CLOCK_WORDS } from "@/lib/clock/words"

import { ModeGlyph } from "./glyphs"

const W = CLOCK_WORDS.now

type Run = NonNullable<NowFace["routine"]>

/** What a step's answer is. */
export type StepAnswer = "now" | "done" | "skipped"

export const Steps = ({
  modes,
  run,
  onAnswer,
}: {
  modes: ModeTree
  run: Run
  onAnswer: (task: Task, answer: StepAnswer) => void
}): JSX.Element => {
  const [open, setOpen] = useState<Task | null>(null)
  return (
    <section
      aria-label={W.steps(CLOCK_WORDS.dial.mode(run.routine, modes))}
      className="flex flex-col gap-1"
    >
      <h3 className="text-muted-foreground text-xs tracking-wide uppercase">
        {W.steps(CLOCK_WORDS.dial.mode(run.routine, modes))}
      </h3>
      <ul className="flex flex-col gap-1">
        {run.steps.map((st) => {
          const name = CLOCK_WORDS.dial.mode(st.task, modes)
          const answerable =
            st.state === "ahead" ||
            st.state === "ticked" ||
            st.state === "skipped"
          const said = `${name} · ${W.stepState[st.state]}${
            st.pointed === true ? ` · ${W.pointed}` : ""
          }`
          return (
            <li key={st.task} className="flex flex-col gap-1">
              {answerable ? (
                <button
                  type="button"
                  aria-expanded={open === st.task}
                  onClick={() => setOpen(open === st.task ? null : st.task)}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-xl border px-3 text-left text-sm",
                    st.pointed === true && "border-foreground"
                  )}
                >
                  <span aria-hidden className="contents">
                    <ModeGlyph
                      mode={st.task}
                      modes={modes}
                      className="size-5 shrink-0"
                    />
                  </span>
                  <span className="min-w-0 flex-1">{said}</span>
                </button>
              ) : (
                <div className="flex min-h-11 items-center gap-2 px-3 text-sm">
                  <span aria-hidden className="contents">
                    <ModeGlyph
                      mode={st.task}
                      modes={modes}
                      className="size-5 shrink-0"
                    />
                  </span>
                  <span className="min-w-0 flex-1">{said}</span>
                </div>
              )}
              {open === st.task && (
                <div className="flex gap-2 pl-3">
                  {(
                    [
                      ["now", W.doingNow],
                      ["done", W.doneNoTime],
                      ["skipped", W.skipStep],
                    ] as const
                  ).map(([answer, words]) => (
                    <Button
                      key={answer}
                      variant="outline"
                      className="h-11 min-w-0 flex-1 px-2 text-xs"
                      onClick={() => {
                        setOpen(null)
                        onAnswer(st.task, answer)
                      }}
                    >
                      {words}
                    </Button>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
