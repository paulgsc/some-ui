/**
 * Finish (STUDIO ST7): ready for YouTube or the one thing missing, then the
 * upload copy (SH5), the link it went up at, and home making it (ST33).
 */
import type { JSX } from "react"
import { useId, useState } from "react"
import { Button, Notice } from "@some-ui/shared"
import type { Dispatch, StudioCopy } from "@soundbites/components/studio/parts"
import { WORDS } from "@soundbites/components/studio/parts"
import { finishOf } from "@soundbites/lib/project/finish"
import type { Project } from "@soundbites/lib/project/model"
import { finishHome } from "@soundbites/lib/studio/home-videos"
import type { StudioState } from "@soundbites/lib/studio/state"

/**
 * An episode's upload copy, as its show filled it from the week (SH5): the
 * title and the description, each as text to select and, where this build
 * can copy, a button that copies it. Uploading stays the owner's, by hand.
 */
const UploadCopy = ({
  upload,
  copy,
}: {
  upload: { readonly title: string; readonly description: string }
  copy: StudioCopy | undefined
}): JSX.Element => {
  const words = WORDS.finish.upload
  const parts = [
    { what: words.title, text: upload.title },
    { what: words.description, text: upload.description },
  ]
  return (
    <section aria-label={words.heading} className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-sm font-semibold">
        {words.heading}
      </h3>
      {parts.map((part) => (
        <div
          key={part.what}
          className="bg-muted/40 flex flex-col gap-1 rounded-xl px-3 py-2"
        >
          <span className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground text-xs">{part.what}</span>
            {copy?.({ text: part.text, what: part.what.toLowerCase() })}
          </span>
          <p className="text-sm break-words whitespace-pre-line select-text">
            {part.text}
          </p>
        </div>
      ))}
      <p className="text-muted-foreground text-sm">{words.line}</p>
    </section>
  )
}

/**
 * An episode made on home (ST33): once it is ready, the offer to have home
 * make it; once kept for home, where it stands. Drive isn't read yet (ST31),
 * and the part says so rather than claim the show's brand and music are there.
 */
const MadeOnHome = ({
  state,
  project,
  dispatch,
}: {
  state: StudioState
  project: Project
  dispatch: Dispatch
}): JSX.Element | null => {
  const home = finishHome(project, state.videos)
  if (home === null) return null
  const words = WORDS.finish.toHome
  return (
    <section aria-label={words.heading} className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-sm font-semibold">
        {words.heading}
      </h3>
      <p className="text-sm">{words.offer}</p>
      <Button
        size="lg"
        variant="outline"
        disabled={home.kind !== "offer"}
        onClick={() => dispatch({ type: "homeAsked" })}
      >
        {words.button}
      </Button>
      <p className="text-muted-foreground text-sm">{words.drive}</p>
      {home.kind === "standing" && <Notice>{home.line}</Notice>}
    </section>
  )
}

/**
 * Finish (STUDIO ST7): ready for YouTube, or the one thing missing with a
 * button straight to it; once ready, the upload copy, the link it went up
 * at, and home making it (ST33). What Finish checks is the mechanics, and
 * it says so (decision 10).
 */
export const Finish = ({
  state,
  project,
  dispatch,
  copy,
}: {
  state: StudioState
  project: Project
  dispatch: Dispatch
  copy: StudioCopy | undefined
}): JSX.Element => {
  const linkId = useId()
  const [link, setLink] = useState("")
  const finish = finishOf(project)
  const words = WORDS.finish
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-2xl font-extrabold">{words.heading}</h2>
      <p className="text-muted-foreground text-sm">{WORDS.judges}</p>
      {finish.kind === "note" && (
        <>
          <p className="text-sm">{words.note(finish.note.text)}</p>
          <Button size="lg" onClick={() => dispatch({ type: "finishGo" })}>
            {words.goNote}
          </Button>
        </>
      )}
      {finish.kind === "take" && (
        <>
          <p className="text-sm">{words.take(finish.n)}</p>
          <Button size="lg" onClick={() => dispatch({ type: "finishGo" })}>
            {words.goTake(finish.n)}
          </Button>
        </>
      )}
      {finish.kind === "unsaid" && <p className="text-sm">{words.unsaid}</p>}
      {finish.kind === "idea" && (
        <>
          <p className="text-sm">{words.idea(finish.count)}</p>
          <Button size="lg" onClick={() => dispatch({ type: "finishGo" })}>
            {words.goIdea(finish.n)}
          </Button>
        </>
      )}
      {finish.kind === "unmarked" && (
        <>
          <p className="text-sm">{words.unmarked}</p>
          <Button size="lg" onClick={() => dispatch({ type: "readyMarked" })}>
            {words.mark}
          </Button>
        </>
      )}
      {finish.kind === "ready" && (
        <>
          <p className="text-base font-extrabold">{words.ready}</p>
          {project.episode?.upload === undefined ? (
            <p className="text-muted-foreground text-sm">{words.uploadCopy}</p>
          ) : (
            <UploadCopy upload={project.episode.upload} copy={copy} />
          )}
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              dispatch({ type: "linkPasted", text: link })
            }}
          >
            <label htmlFor={linkId} className="text-sm font-semibold">
              {words.linkLabel}
            </label>
            <input
              id={linkId}
              type="url"
              inputMode="url"
              value={link}
              onChange={(event) => setLink(event.currentTarget.value)}
              className="border-input bg-background focus-visible:ring-ring rounded-xl border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none"
            />
            <Button type="submit" disabled={link.trim() === ""}>
              {words.keepLink}
            </Button>
          </form>
        </>
      )}
      {finish.kind === "released" && (
        <>
          <p className="text-sm">{words.releasedLine}</p>
          <a
            href={finish.url}
            target="_blank"
            rel="noreferrer"
            className="text-brand text-sm font-semibold underline"
          >
            {words.watchIt}
          </a>
        </>
      )}
      <MadeOnHome state={state} project={project} dispatch={dispatch} />
      <Button variant="ghost" onClick={() => dispatch({ type: "finishBack" })}>
        {words.back}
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
    </div>
  )
}
