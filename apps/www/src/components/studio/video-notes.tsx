/**
 * Notes on a video file (the `file` case of episode feedback): pick an MP4
 * from the phone, watch it full screen and zoomed, and on a pause speak a
 * note through the take pattern (`TakeList`), tagged if you like. The strip
 * along the timeline shows the notes so far by kind; the list below them
 * downloads them all as one zip. Reads `lib/episode-feedback/video-notes`'
 * snapshot and steps feedback's draft; every word is its table's. Phone
 * build only (`build.paths.ts`).
 */
import type { JSX, MouseEvent } from "react"
import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { assertNever, cn, formatTimecode, listed } from "@some-ui/core-utils"
import type { Refusal } from "@some-ui/shared"
import {
  Button,
  Notice,
  RefusalNotice,
  TakeList,
  useTakePattern,
} from "@some-ui/shared"

import type { Category, Draft } from "@/lib/episode-feedback"
import {
  CATEGORIES,
  CATEGORY_WORDS,
  CLOSED,
  step as draftStep,
  momentOf,
} from "@/lib/episode-feedback"
import type {
  FileNote,
  Sending,
  StripKind,
  VideoNotes,
} from "@/lib/episode-feedback/video-notes"
import {
  fileNoteLine,
  fullest,
  playVideo,
  strip,
  STRIP_KIND_WORDS,
  STRIP_KINDS,
  VIDEO_NOTES_WORDS,
  videoNotes,
  videoNoteTakes,
  waiting,
} from "@/lib/episode-feedback/video-notes"
import type { PinchZoom } from "@/lib/pinch-zoom"
import { createPinchZoom, transformOf } from "@/lib/pinch-zoom"

const WORDS = VIDEO_NOTES_WORDS

/** Each kind's colour on the strip and its legend, by the theme's tokens. */
const KIND_COLOUR: Record<StripKind, string> = {
  nextFill: "bg-chart-1",
  template: "bg-chart-4",
  defect: "bg-destructive",
  untagged: "bg-muted-foreground/60",
}

/** The tags a pause offers first; the rest wait behind "More tags". */
const FIRST_TAGS: ReadonlyArray<Category> = [
  "unsupported",
  "pacing",
  "hardToRead",
  "voice",
]

/** How far "Back 5 seconds" goes. */
const BACK_S = 5

const Legend = (): JSX.Element => (
  <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
    {STRIP_KINDS.map((kind) => (
      <li key={kind} className="flex items-center gap-1">
        <span className={cn("size-2.5 rounded-sm", KIND_COLOUR[kind])} />
        {STRIP_KIND_WORDS[kind]}
      </li>
    ))}
  </ul>
)

/** The notes binned along the video, each bar stacked by kind. */
const Strip = ({
  notes,
  durationMs,
  onSeek,
}: {
  notes: ReadonlyArray<FileNote>
  durationMs: number
  onSeek: (ms: number) => void
}): JSX.Element => {
  const bins = strip(notes, durationMs)
  const top = fullest(bins)
  return (
    <div
      className="flex h-10 items-end gap-0.5"
      role="group"
      aria-label={WORDS.strip}
    >
      {bins.map((bin, i) =>
        bin.firstAtMs === null ? (
          <span key={i} className="h-full min-w-0 flex-1" />
        ) : (
          <button
            key={i}
            type="button"
            className="flex h-full min-w-0 flex-1 flex-col-reverse"
            aria-label={WORDS.bar(bin.count, bin.firstAtMs)}
            onClick={() => onSeek(bin.firstAtMs ?? 0)}
          >
            {STRIP_KINDS.filter((kind) => bin.kinds[kind] > 0).map((kind) => (
              <span
                key={kind}
                className={cn("w-full", KIND_COLOUR[kind])}
                style={{ height: `${(bin.kinds[kind] / top) * 100}%` }}
              />
            ))}
          </button>
        )
      )}
    </div>
  )
}

/** A file input dressed as a button. */
const PickButton = ({
  label,
  onPick,
  variant = "default",
}: {
  label: string
  onPick: (file: File) => void
  variant?: "default" | "outline"
}): JSX.Element => {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        size="sm"
        variant={variant}
        onClick={() => input.current?.click()}
      >
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept="video/mp4,video/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          // The same file picked again still says so.
          event.target.value = ""
          if (file !== undefined) onPick(file)
        }}
      />
    </>
  )
}

/** A video's notes full: its key is their download, which comes first (KEY1). */
const refusedFor = (said: string, notes: VideoNotes): Refusal => ({
  said,
  wayOut: {
    kind: "act",
    label: WORDS.refused.download,
    run: notes.download,
  },
})

/** The pause's note: what was said, its tags, and keeping it. */
const PauseNote = ({
  draft,
  notes,
  recording,
  onDraft,
  onKeep,
}: {
  draft: Extract<Draft, { kind: "open" }>
  notes: VideoNotes
  /** A take under way: the note waits for it. */
  recording: boolean
  onDraft: (event: Parameters<typeof draftStep>[1]) => void
  onKeep: () => void
}): JSX.Element => {
  const desk = videoNoteTakes()
  const { takes, full } = useSyncExternalStore(desk.subscribe, desk.getSnapshot)
  const [all, setAll] = useState(false)
  const line = fileNoteLine(draft.id)
  // A take under way when the note closes is kept; one playing stops.
  useEffect(
    () => (): void => {
      if (desk.pattern.getSnapshot().answers === line) desk.pattern.leave()
    },
    [desk, line]
  )
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">{WORDS.at(draft.atMs)}</p>
      <TakeList
        fullPage="phoneStorage"
        pattern={desk.pattern}
        answers={line}
        takes={takes}
        label={WORDS.speak}
        full={full ? refusedFor(WORDS.refused.takesFull, notes) : undefined}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm">{WORDS.tags}</legend>
        <div className="flex flex-wrap gap-2">
          {(all ? CATEGORIES : FIRST_TAGS).map((category) => {
            const on = draft.picked.includes(category)
            return (
              <Button
                key={category}
                size="sm"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                onClick={() => onDraft({ type: "toggled", category })}
              >
                {CATEGORY_WORDS[category]}
              </Button>
            )
          })}
          <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>
            {all ? WORDS.fewerTags : WORDS.moreTags}
          </Button>
        </div>
      </fieldset>
      {draft.refused === "full" ? (
        <RefusalNotice
          tone="danger"
          dismissible={false}
          refusal={refusedFor(WORDS.refused.full, notes)}
        />
      ) : draft.refused !== null ? (
        <Notice key={draft.refused} tone="danger">
          {WORDS.refused[draft.refused]}
        </Notice>
      ) : null}
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={!notes.keepable(draft) || recording}
          onClick={onKeep}
        >
          {WORDS.keep}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onDraft({ type: "cancelled" })}
        >
          {WORDS.cancel}
        </Button>
      </div>
    </div>
  )
}

const MenuItem = ({
  label,
  onChoose,
}: {
  label: string
  onChoose: () => void
}): JSX.Element => (
  <button
    type="button"
    role="menuitem"
    className="hover:bg-accent px-4 py-2 text-left text-sm"
    onClick={onChoose}
  >
    {label}
  </button>
)

/** Where a long press opened the menu, in the stage's own pixels. */
type MenuAt = { readonly x: number; readonly y: number }

const Player = ({
  src,
  notes,
  kept,
  zoom,
}: {
  src: string
  notes: VideoNotes
  kept: ReadonlyArray<FileNote>
  zoom: PinchZoom
}): JSX.Element => {
  const video = useRef<HTMLVideoElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [draft, dispatch] = useReducer(draftStep, CLOSED)
  const [playing, setPlaying] = useState(false)
  const [atMs, setAtMs] = useState(0)
  const [durationMs, setDurationMs] = useState(0)
  const [full, setFull] = useState(false)
  const [menu, setMenu] = useState<MenuAt | null>(null)
  const [keptAt, setKeptAt] = useState<number | null>(null)
  const [cantPlay, setCantPlay] = useState(false)
  const scale = useSyncExternalStore(zoom.subscribe, zoom.getSnapshot)
  const recording =
    useTakePattern(videoNoteTakes().pattern).take.kind !== "idle"
  useEffect(() => {
    const surface = stage.current
    return surface === null ? undefined : zoom.attach(surface)
  }, [zoom])

  const now = (): number => momentOf(video.current?.currentTime ?? 0)
  const openNote = (): void =>
    dispatch({ type: "opened", id: crypto.randomUUID(), atMs: now() })
  /**
   * Before the video moves on: an open note with something said or picked is
   * kept, and an empty one closes. False while that can't be done (a take
   * under way, or the phone refused the note, which then says why), so the
   * video stays where the note is.
   */
  const settle = (): boolean => {
    if (draft.kind !== "open") return true
    if (recording) return false
    if (!notes.keepable(draft)) {
      dispatch({ type: "cancelled" })
      return true
    }
    return keep()
  }
  /** Keeps the open note; says whether it was kept, the refusal said if not. */
  const keep = (): boolean => {
    if (draft.kind !== "open") return false
    const came = notes.keep(draft)
    if (came === null) return false
    dispatch({ type: "kept", came })
    if (came === "kept") setKeptAt(draft.atMs)
    return came === "kept"
  }
  /** Goes to `ms`, paused there with a note open at it. */
  const seek = (ms: number): void => {
    const element = video.current
    if (element === null || !settle()) return
    element.currentTime = ms / 1000
    element.pause()
    setAtMs(ms)
    dispatch({ type: "opened", id: crypto.randomUUID(), atMs: ms })
  }
  const toggle = (): void => {
    const element = video.current
    if (element === null) return
    if (!element.paused) element.pause()
    else if (settle()) playVideo(element, () => setCantPlay(true))
  }
  const onContextMenu = (event: MouseEvent<HTMLButtonElement>): void => {
    event.preventDefault()
    video.current?.pause()
    const box = event.currentTarget.getBoundingClientRect()
    setMenu({ x: event.clientX - box.left, y: event.clientY - box.top })
  }

  return (
    <div
      className={cn(
        "flex flex-col bg-black text-white",
        full ? "fixed inset-0 z-50" : "rounded-lg"
      )}
    >
      {cantPlay && (
        <Notice tone="danger" onDismiss={() => setCantPlay(false)}>
          {WORDS.cantPlay}
        </Notice>
      )}
      {keptAt !== null && (
        <Notice key={keptAt} onDismiss={() => setKeptAt(null)}>
          {WORDS.keptAt(keptAt)}
        </Notice>
      )}
      <div className={cn("relative", full ? "min-h-0 flex-1" : "aspect-video")}>
        {/* Only the picture is pinched: the menu and the note sit beside it. */}
        <div
          ref={stage}
          data-claims-pointer="both"
          className="absolute inset-0 overflow-hidden"
          style={{ touchAction: "none" }}
        >
          {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- Captions: burned into every essay this plays. */}
          <video
            ref={video}
            src={src}
            className="size-full object-contain"
            style={{ transform: transformOf(scale) }}
            onPlay={() => {
              setPlaying(true)
              setMenu(null)
            }}
            onPause={() => {
              setPlaying(false)
              openNote()
            }}
            onTimeUpdate={(event) =>
              setAtMs(momentOf(event.currentTarget.currentTime))
            }
            onLoadedMetadata={(event) =>
              setDurationMs(momentOf(event.currentTarget.duration))
            }
          />
          {/* A tap plays or pauses; a long press opens the menu. */}
          <button
            type="button"
            className="absolute inset-0"
            aria-label={playing ? WORDS.pause : WORDS.play}
            onClick={() => {
              if (menu !== null) setMenu(null)
              else toggle()
            }}
            onContextMenu={onContextMenu}
          />
        </div>
        {menu !== null && (
          <div
            role="menu"
            className="bg-popover text-popover-foreground absolute z-10 flex min-w-48 flex-col rounded-md py-1 shadow-lg"
            style={{ left: menu.x, top: menu.y }}
          >
            <MenuItem
              label={WORDS.menu.noteHere}
              onChoose={() => {
                setMenu(null)
                openNote()
              }}
            />
            <MenuItem
              label={WORDS.menu.back}
              onChoose={() => {
                setMenu(null)
                seek(Math.max(0, now() - BACK_S * 1000))
              }}
            />
            <MenuItem
              label={WORDS.menu.resetZoom}
              onChoose={() => {
                setMenu(null)
                zoom.reset()
              }}
            />
          </div>
        )}
        {!playing && draft.kind === "open" && menu === null && (
          <div
            data-scroll-intent
            className={
              /* scroll-intent: a held phone's landscape is shorter than the note and its tags. */ "bg-background/95 text-foreground absolute inset-x-0 bottom-0 max-h-full overflow-auto p-3"
            }
          >
            <PauseNote
              draft={draft}
              notes={notes}
              recording={recording}
              onDraft={dispatch}
              onKeep={keep}
            />
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              disabled={recording}
              onClick={toggle}
            >
              {WORDS.watch}
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1 px-3 pt-2 pb-3">
        <Strip notes={kept} durationMs={durationMs} onSeek={seek} />
        {kept.length > 0 && <Legend />}
        <input
          type="range"
          min={0}
          max={Math.max(durationMs, 1)}
          value={atMs}
          aria-label={WORDS.at(atMs)}
          onChange={(event) => seek(Number(event.target.value))}
        />
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={toggle}>
            {playing ? WORDS.pause : WORDS.play}
          </Button>
          <span className="min-w-0 flex-1 text-xs tabular-nums">
            {formatTimecode(atMs)} / {formatTimecode(durationMs)}
          </span>
          <Button
            size="sm"
            variant="ghost"
            aria-label={WORDS.zoomIn}
            onClick={() => zoom.step(0.5)}
          >
            +
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={WORDS.zoomOut}
            onClick={() => zoom.step(-0.5)}
          >
            −
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setFull(!full)}>
            {full ? WORDS.leaveFullScreen : WORDS.fullScreen}
          </Button>
        </div>
      </div>
    </div>
  )
}

const SendingNotice = ({
  sending,
}: {
  sending: Sending
}): JSX.Element | null => {
  switch (sending.kind) {
    case "idle": {
      return null
    }
    case "making": {
      return <Notice>{WORDS.sending.making}</Notice>
    }
    case "sent": {
      return <Notice>{WORDS.sending.sent(sending.count, sending.left)}</Notice>
    }
    case "cancelled": {
      return <Notice>{WORDS.sending.cancelled}</Notice>
    }
    case "failed": {
      return (
        <Notice tone="danger">{WORDS.sending.failed(sending.summary)}</Notice>
      )
    }
    default: {
      return assertNever(sending)
    }
  }
}

/** The notes on this video, by moment, and the download of them all. */
const NoteList = ({
  notes,
  kept,
  waitingNow,
}: {
  notes: VideoNotes
  kept: ReadonlyArray<FileNote>
  waitingNow: number
}): JSX.Element => {
  const desk = videoNoteTakes()
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">{WORDS.list.count(kept.length)}</h2>
      <p className="text-muted-foreground text-sm">
        {kept.length === 0 ? WORDS.list.empty : WORDS.list.waiting(waitingNow)}
      </p>
      <ul className="flex flex-col gap-2">
        {kept.map((note) => (
          <li
            key={note.id}
            className="bg-card flex items-center gap-3 rounded-2xl border px-4 py-3"
          >
            <span className="font-semibold tabular-nums">
              {formatTimecode(note.atMs)}
            </span>
            <span className="min-w-0 flex-1 text-sm">
              {listed(note.tags.map((tag) => CATEGORY_WORDS[tag]))}
            </span>
            {note.take !== null && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (note.take !== null) desk.pattern.play(note.take)
                }}
              >
                {WORDS.list.said}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {kept.length > 0 && (
        <Button size="sm" onClick={notes.download}>
          {WORDS.download(kept.length)}
        </Button>
      )}
      {kept.length > 0 && waitingNow === 0 && (
        <>
          <p className="text-muted-foreground text-sm">{WORDS.restartLine}</p>
          <Button size="sm" variant="outline" onClick={notes.restart}>
            {WORDS.restart}
          </Button>
        </>
      )}
    </section>
  )
}

/** The replacement asked about: download first, let go, or stay. */
const Replacing = ({
  notes,
  count,
  waitingNow,
}: {
  notes: VideoNotes
  count: number
  waitingNow: number
}): JSX.Element => (
  <section className="flex flex-col gap-2 rounded-lg border p-3">
    <h2 className="font-medium">{WORDS.replace.title}</h2>
    <p className="text-sm">{WORDS.replace.body(count, waitingNow)}</p>
    <Button size="sm" onClick={notes.downloadThenReplace}>
      {WORDS.replace.downloadFirst(waitingNow)}
    </Button>
    <Button size="sm" variant="outline" onClick={notes.replace}>
      {WORDS.replace.letGo}
    </Button>
    <Button size="sm" variant="ghost" onClick={notes.stay}>
      {WORDS.replace.stay}
    </Button>
  </section>
)

/** The screen: the picker, the player, the notes and the download. */
export const VideoNotesScreen = ({
  notes: given,
}: {
  notes?: VideoNotes
}): JSX.Element => {
  const notes = given ?? videoNotes()
  const { state, src, sending, refused } = useSyncExternalStore(
    notes.subscribe,
    notes.getSnapshot
  )
  const zoom = useMemo(() => createPinchZoom(), [])
  useEffect(
    () => (): void => {
      notes.close()
      videoNoteTakes().pattern.stopPlaying()
    },
    [notes]
  )
  const { working } = state
  const kept = working.kind === "working" ? working.notes : []
  const waitingNow = working.kind === "working" ? waiting(working).length : 0
  return (
    <div className="flex flex-col gap-3">
      <SendingNotice sending={sending} />
      {refused !== null && (
        <Notice tone="danger">{WORDS.notSaved[refused]}</Notice>
      )}
      {state.asking !== null && (
        <Replacing notes={notes} count={kept.length} waitingNow={waitingNow} />
      )}
      {src !== null && state.open ? (
        <Player key={src} src={src} notes={notes} kept={kept} zoom={zoom} />
      ) : (
        <p className="text-muted-foreground text-sm">
          {working.kind === "working"
            ? WORDS.pickAgain(working.video.name, working.notes.length)
            : WORDS.none}
        </p>
      )}
      <div>
        <PickButton
          label={working.kind === "working" ? WORDS.pickOther : WORDS.pick}
          variant={src === null ? "default" : "outline"}
          onPick={notes.pick}
        />
      </div>
      {working.kind === "working" && (
        <NoteList notes={notes} kept={kept} waitingNow={waitingNow} />
      )}
      <p className="text-muted-foreground text-xs">{WORDS.kept}</p>
    </div>
  )
}
