/**
 * Watch (STUDIO ST5): the review render played from its file, a note typed
 * or said at the moment on screen, what an episode's note is about (SH4),
 * each of Claude's changes asked once reached, and whose idea each scene is
 * (ST16), put right where it isn't.
 */
import type { JSX } from "react"
import { useEffect, useId, useMemo, useState } from "react"
import { Button, Notice } from "@some-ui/shared"
import type { Dispatch } from "@soundbites/components/studio/parts"
import { WORDS } from "@soundbites/components/studio/parts"
import type { Project } from "@soundbites/lib/project/model"
import { ideasAnswering } from "@soundbites/lib/studio/selectors"
import type { StudioState } from "@soundbites/lib/studio/state"
import type { OriginView } from "@soundbites/lib/studio/view"
import { originView } from "@soundbites/lib/studio/view"
import {
  askedAt,
  changesIn,
  ideaAsking,
  shotAt,
} from "@soundbites/lib/studio/watch"
import { Mic, Square } from "lucide-react"

type WatchScreen = Extract<StudioState["screen"], { kind: "watch" }>

/** The picked render, played from the file where it is: never copied in. */
const ReviewVideo = ({
  video,
  startMs,
  dispatch,
}: {
  video: Blob
  /** Where it starts playing once loaded: Watch's playhead then. */
  startMs: number
  dispatch: Dispatch
}): JSX.Element => {
  const url = useMemo(() => URL.createObjectURL(video), [video])
  useEffect(
    () => (): void => {
      URL.revokeObjectURL(url)
    },
    [url]
  )
  return (
    // eslint-disable-next-line jsx-a11y/media-has-caption -- the review render burns its subtitles into the picture (the captions burn-in); there is no separate track to give
    <video
      src={url}
      controls
      playsInline
      className="w-full rounded-2xl bg-black"
      onLoadedMetadata={(event) => {
        event.currentTarget.currentTime = startMs / 1_000
      }}
      onTimeUpdate={(event) =>
        dispatch({
          type: "playheadAt",
          ms: Math.round(event.currentTarget.currentTime * 1_000),
        })
      }
    />
  )
}

/**
 * Watch (STUDIO ST5): a review render, one button to note the moment on
 * screen, each of Claude's changes asked once the playhead reaches it, and
 * then whose idea the scene playing is, until the owner has said so.
 */
export const Watch = ({
  state,
  screen,
  project,
  dispatch,
}: {
  state: StudioState
  screen: WatchScreen
  project: Project
  dispatch: Dispatch
}): JSX.Element => {
  const noteId = useId()
  const [text, setText] = useState("")
  const words = WORDS.watch
  const { review, video } = screen
  const asked =
    review === null
      ? null
      : askedAt(changesIn(project, review), screen.atMs, screen.answered)
  const here = review === null ? null : shotAt(review, screen.atMs)
  const idea = ideaAsking(project, screen, ideasAnswering(state, project.id))
  // A note kept, waiting for what it is about (SH4).
  const answering = screen.asking !== null
  const scene =
    screen.origin !== null
      ? originView(project, screen.origin.shot)
      : here === null
        ? null
        : originView(project, here.shot)
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-2xl font-extrabold">{words.heading}</h2>
      {review === null || video === null ? (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">{words.open}</span>
          <input
            type="file"
            multiple
            accept="video/*,application/json,.json"
            onChange={(event) => {
              const files = [...(event.currentTarget.files ?? [])]
              if (files.length > 0) dispatch({ type: "reviewPicked", files })
            }}
          />
          <span className="text-muted-foreground">{words.openHint}</span>
        </label>
      ) : (
        <>
          <ReviewVideo
            video={video}
            startMs={screen.atMs}
            dispatch={dispatch}
          />
          {asked !== null && (
            <Notice>
              <div className="space-y-2">
                <p>{words.changed(asked.note.text)}</p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      dispatch({ type: "changeGood", note: asked.note.id })
                    }
                  >
                    {words.good}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      dispatch({ type: "changeNotYet", note: asked.note.id })
                    }
                  >
                    {words.notYet}
                  </Button>
                </div>
              </div>
            </Notice>
          )}
          {screen.asking !== null && (
            <NoteAbout text={screen.asking.text} dispatch={dispatch} />
          )}
          {screen.origin !== null && scene !== null ? (
            <IdeaFix
              fix={screen.origin}
              initialText={screen.origin.draft ?? ""}
              scene={scene}
              listen={screen.listen === "available"}
              speaking={screen.speaking}
              atMs={screen.atMs}
              dispatch={dispatch}
            />
          ) : (
            <>
              {scene !== null && asked === null && !answering && (
                <IdeaAsk
                  scene={scene}
                  asking={idea === scene.shot}
                  dispatch={dispatch}
                />
              )}
              <NoteHere
                text={text}
                setText={setText}
                noteId={noteId}
                canNote={here !== null && !answering}
                held={answering}
                atMs={screen.atMs}
                dispatch={dispatch}
              />
              {screen.listen === "available" && (
                <SpokenNote
                  speaking={screen.speaking}
                  atMs={screen.atMs}
                  canStart={here !== null && !answering}
                  dispatch={dispatch}
                />
              )}
            </>
          )}
        </>
      )}
      {/* In its place while a note waits for what it is about, which is
          answered first, never dropped (SH4). */}
      <Button
        variant="ghost"
        disabled={answering}
        onClick={() => dispatch({ type: "watchBack" })}
      >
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

/** On an episode (SHOW SH4): what the note just said or typed is about. */
const NoteAbout = ({
  text,
  dispatch,
}: {
  text: string
  dispatch: Dispatch
}): JSX.Element => {
  const words = WORDS.watch.about
  return (
    <Notice>
      <section role="group" aria-label={words.question} className="space-y-2">
        <p className="font-bold">{words.question}</p>
        <blockquote className="text-muted-foreground border-l-2 pl-2">
          {text}
        </blockquote>
        {(["take", "show"] as const).map((about) => (
          <button
            key={about}
            type="button"
            onClick={() => dispatch({ type: "aboutChosen", about })}
            className="border-border/60 focus-visible:ring-ring flex w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left focus-visible:ring-2 focus-visible:outline-none"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">{words[about]}</span>
              <span className="text-muted-foreground block text-xs">
                {about === "take" ? words.takeLine : words.showLine}
              </span>
            </span>
          </button>
        ))}
      </section>
    </Notice>
  )
}

/** Watch's one main button: a typed note, pinned to the moment on screen. */
const NoteHere = ({
  text,
  setText,
  noteId,
  canNote,
  held,
  atMs,
  dispatch,
}: {
  text: string
  setText: (text: string) => void
  noteId: string
  canNote: boolean
  /** A note kept waits for its answer: nothing more is typed until then. */
  held: boolean
  atMs: number
  dispatch: Dispatch
}): JSX.Element => {
  const words = WORDS.watch
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        dispatch({ type: "notedHere", text })
        setText("")
      }}
    >
      <label htmlFor={noteId} className="text-sm font-semibold">
        {words.noteLabel}
      </label>
      <input
        id={noteId}
        value={text}
        disabled={held}
        onChange={(event) => setText(event.currentTarget.value)}
        className="border-input bg-background focus-visible:ring-ring rounded-xl border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
      />
      <Button type="submit" size="lg" disabled={text.trim() === "" || !canNote}>
        {words.noteHere(atMs)}
      </Button>
    </form>
  )
}

/**
 * Whose idea the scene playing is (ST5, ST16): asked once, That's right or
 * Not quite, until the owner has said it of the scene as it stands; then
 * said, quietly, as the scene plays.
 */
const IdeaAsk = ({
  scene,
  asking,
  dispatch,
}: {
  scene: OriginView
  asking: boolean
  dispatch: Dispatch
}): JSX.Element | null => {
  const words = WORDS.origin
  if (!asking)
    return scene.confirmed ? (
      <Notice>{words.said(scene.n, scene.whose)}</Notice>
    ) : null
  return (
    <Notice>
      <div className="space-y-2">
        <p className="font-semibold">{words.question(scene.n)}</p>
        <p>{words.proposed(scene.whose)}</p>
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => dispatch({ type: "ideaRight", shot: scene.shot })}
          >
            {words.right}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => dispatch({ type: "ideaNotQuite", shot: scene.shot })}
          >
            {words.notQuite}
          </Button>
        </div>
      </div>
    </Notice>
  )
}

type OriginFix = NonNullable<WatchScreen["origin"]>

/**
 * Putting a scene's idea right (ST5): whose it is, then, for yours, where
 * your own words are: the scene's take, or words typed or said now, kept as
 * your note. The video credits you with an idea only where they show it.
 */
const IdeaFix = ({
  fix,
  initialText,
  scene,
  listen,
  speaking,
  atMs,
  dispatch,
}: {
  fix: OriginFix
  /** The words of this correction not kept last time, read once. */
  initialText: string
  scene: OriginView
  listen: boolean
  speaking: WatchScreen["speaking"]
  atMs: number
  dispatch: Dispatch
}): JSX.Element => {
  const wordsId = useId()
  // An edit buffer for this correction alone: it mounts with it.
  const [text, setText] = useState(initialText)
  const words = WORDS.origin
  const back = (
    <Button variant="ghost" onClick={() => dispatch({ type: "ideaBack" })}>
      {words.back}
    </Button>
  )
  if (fix.step === "who")
    return (
      <div className="border-brand flex flex-col gap-2 rounded-2xl border-2 p-3">
        <p className="font-semibold">{words.who}</p>
        <Button
          size="lg"
          onClick={() => dispatch({ type: "ideaWho", who: "you" })}
        >
          {scene.idea.origin === "you" ? words.mineElse : words.mine}
        </Button>
        <Button
          variant="outline"
          onClick={() => dispatch({ type: "ideaWho", who: "agent" })}
        >
          {words.claudes}
        </Button>
        {back}
      </div>
    )
  const take = scene.take
  return (
    <div className="border-brand flex flex-col gap-2 rounded-2xl border-2 p-3">
      <p className="font-semibold">{words.where}</p>
      <p className="text-muted-foreground text-sm">{words.whereHint}</p>
      {take !== null && (
        <Button
          size="lg"
          disabled={speaking !== null}
          onClick={() => dispatch({ type: "ideaInTake" })}
        >
          {words.inTake}
        </Button>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          dispatch({ type: "ideaInWords", text })
        }}
      >
        <label htmlFor={wordsId} className="text-sm font-semibold">
          {words.wordsLabel}
        </label>
        <input
          id={wordsId}
          value={text}
          disabled={speaking !== null}
          onChange={(event) => setText(event.currentTarget.value)}
          className="border-input bg-background focus-visible:ring-ring rounded-xl border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
        />
        <Button
          type="submit"
          variant={take === null ? "default" : "outline"}
          disabled={text.trim() === "" || speaking !== null}
        >
          {words.keepWords}
        </Button>
      </form>
      {listen && (
        <SpokenNote
          speaking={speaking}
          atMs={atMs}
          canStart
          dispatch={dispatch}
          start={words.say}
          keep={words.keepWords}
        />
      )}
      {back}
    </div>
  )
}

/**
 * A note said instead of typed (STUDIO ST5): the words as they are heard,
 * then kept as a note at the moment it was begun, said again, or let go.
 */
const SpokenNote = ({
  speaking,
  atMs,
  canStart,
  dispatch,
  start,
  keep,
}: {
  speaking: WatchScreen["speaking"]
  atMs: number
  canStart: boolean
  dispatch: Dispatch
  /** What its buttons say, when the words are for a scene's idea. */
  start?: string
  keep?: string
}): JSX.Element => {
  const words = WORDS.watch
  const listening = speaking?.phase === "listening"
  // One button in one place: Say, then Done talking while listening, held
  // while the words are finished and looked over.
  return (
    <>
      {listening ? (
        <Button size="lg" onClick={() => dispatch({ type: "speakStopped" })}>
          <Square aria-hidden />
          {words.stop}
        </Button>
      ) : (
        <Button
          variant="outline"
          size="lg"
          disabled={!canStart || speaking !== null}
          onClick={() => dispatch({ type: "speakPressed" })}
        >
          <Mic aria-hidden />
          {start ?? words.say(atMs)}
        </Button>
      )}
      {speaking !== null && speaking.phase !== "heard" && (
        <Notice>
          {speaking.words === "" ? (
            <span className="text-muted-foreground">
              {speaking.phase === "finishing"
                ? words.finishing
                : speaking.ready
                  ? words.listening
                  : words.gettingReady}
            </span>
          ) : (
            <>
              <p>{speaking.words}</p>
              {speaking.phase === "finishing" && (
                <p className="text-muted-foreground">{words.finishing}</p>
              )}
            </>
          )}
        </Notice>
      )}
      {speaking?.phase === "heard" && (
        <Notice>
          <div className="flex flex-col gap-2">
            <p>{speaking.words}</p>
            <Button onClick={() => dispatch({ type: "spokenKept" })}>
              {keep ?? words.keepSaid(speaking.atMs)}
            </Button>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => dispatch({ type: "spokenAgain" })}
              >
                {words.again}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => dispatch({ type: "spokenDropped" })}
              >
                {words.drop}
              </Button>
            </div>
          </div>
        </Notice>
      )}
    </>
  )
}
