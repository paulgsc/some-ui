/**
 * Done for now (STUDIO ST4): how the sitting went, what got in the way, and
 * then whether it is saved and where the next one opens.
 */
import type { JSX } from "react"
import { useId, useState } from "react"
import { Button, Notice } from "@some-ui/shared"
import type { Dispatch, StudioShare } from "@soundbites/components/studio/parts"
import { shareFor, WORDS } from "@soundbites/components/studio/parts"
import type { Project } from "@soundbites/lib/project/model"
import type { StudioState } from "@soundbites/lib/studio/state"
import { opensOn } from "@soundbites/lib/studio/view"
import type { Snag, Went } from "@soundbites/lib/studio/words"

const SNAGS: ReadonlyArray<Snag> = ["mic", "words", "interrupted", "screen"]
const WENT: ReadonlyArray<Went> = ["smooth", "snags", "rough"]

export const Done = ({
  state,
  project,
  dispatch,
  share,
}: {
  state: StudioState
  project: Project | null
  dispatch: Dispatch
  share: StudioShare | undefined
}): JSX.Element | null => {
  const [said, setSaid] = useState("")
  const sayId = useId()
  const { screen } = state
  if (screen.kind !== "done") return null
  if (screen.step === "how")
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-extrabold">{WORDS.done.how}</h2>
        <div className="flex flex-col gap-2">
          {WENT.map((went) => (
            <Button
              key={went}
              variant="outline"
              size="lg"
              onClick={() => dispatch({ type: "wentChosen", went })}
            >
              {WORDS.done.went[went]}
            </Button>
          ))}
        </div>
        {state.notice !== "" && (
          <Notice
            key={state.notice}
            onDismiss={() =>
              dispatch({ type: "noticeDismissed", what: "notice" })
            }
          >
            {state.notice}
          </Notice>
        )}
      </section>
    )
  if (screen.step === "what")
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-extrabold">{WORDS.done.what}</h2>
        <div className="grid grid-cols-2 gap-2">
          {SNAGS.map((snag) => (
            <Button
              key={snag}
              variant="outline"
              className="h-auto min-h-10 whitespace-normal"
              onClick={() =>
                dispatch({ type: "snagTold", text: WORDS.done.snags[snag] })
              }
            >
              {WORDS.done.snags[snag]}
            </Button>
          ))}
        </div>
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            dispatch({ type: "snagTold", text: said })
          }}
        >
          <label htmlFor={sayId} className="text-sm font-semibold">
            {WORDS.done.sayIt}
          </label>
          <input
            id={sayId}
            value={said}
            onChange={(event) => setSaid(event.currentTarget.value)}
            className="border-input bg-background focus-visible:ring-ring rounded-xl border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={said.trim() === ""}
          >
            {WORDS.done.tell}
          </Button>
        </form>
      </section>
    )
  const where = project === null ? null : opensOn(project, screen.shot)
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-extrabold">
        {state.closed === "saving" ? WORDS.done.saving : WORDS.done.saved}
      </h2>
      <p className="text-muted-foreground text-sm">
        {state.closed === "failed" ? WORDS.done.notSaved : where}
      </p>
      {share !== undefined && project !== null && (
        <div className="border-border/60 space-y-2 rounded-2xl border p-3">
          <p className="text-muted-foreground text-sm">
            {WORDS.done.shareLine}
          </p>
          {shareFor(share, project, dispatch)}
        </div>
      )}
      <Button
        variant="outline"
        onClick={() => dispatch({ type: "notYetPressed" })}
      >
        {WORDS.done.notYet}
      </Button>
      {state.notice !== "" && (
        <Notice
          key={state.notice}
          onDismiss={() =>
            dispatch({ type: "noticeDismissed", what: "notice" })
          }
        >
          {state.notice}
        </Notice>
      )}
    </section>
  )
}
