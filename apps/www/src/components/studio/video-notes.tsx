/**
 * Notes on a file (the `file` case of episode feedback): pick a video or an
 * audio file from the phone, watch a video full screen and zoomed or listen
 * to audio, and on a pause speak a note through the take pattern
 * (`TakeList`), tagged if you like. The strip
 * along the timeline shows the notes so far by kind; the list below them
 * downloads them all as one zip. Reads `lib/episode-feedback/video-notes`'
 * snapshot, and moves the file only through `held-player`, which holds the
 * moment while a note is open (NM1); every word is its table's. Phone
 * build only (`build.paths.ts`).
 */
import type { JSX, MouseEvent } from "react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { cn, formatTimecode, listed } from "@some-ui/core-utils"
import type { Refusal } from "@some-ui/shared"
import {
  Button,
  Notice,
  RefusalNotice,
  TakeList,
  useTakePattern,
} from "@some-ui/shared"
import { onPageVisibility } from "@some-ui/voice-capture"

import type { Category, Draft, HeldPlayer } from "@/lib/episode-feedback"
import {
  CATEGORIES,
  CATEGORY_WORDS,
  createHeldPlayer,
  isHeld,
  momentOf,
} from "@/lib/episode-feedback"
import type {
  FileNote,
  MediaFile,
  MediaKind,
  StripKind,
  VideoNotes,
} from "@/lib/episode-feedback/video-notes"
import {
  fileNoteLine,
  fullest,
  playMedia,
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
import { SendingNotice } from "@/components/studio/video-notes-sending"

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

/** The notes binned along the file, each bar stacked by kind. */
const Strip = ({
  notes,
  kind,
  durationMs,
  held,
  onSeek,
}: {
  notes: ReadonlyArray<FileNote>
  kind: MediaKind
  durationMs: number
  /** A note is open, so nothing moves the file (NM1). */
  held: boolean
  onSeek: (ms: number) => void
}): JSX.Element => {
  const bins = strip(notes, durationMs)
  const top = fullest(bins)
  return (
    <div
      className="flex h-10 items-end gap-0.5"
      role="group"
      aria-label={WORDS.strip(kind)}
    >
      {bins.map((bin, i) =>
        bin.firstAtMs === null ? (
          <span key={i} className="h-full min-w-0 flex-1" />
        ) : (
          <button
            key={i}
            type="button"
            className="flex h-full min-w-0 flex-1 flex-col-reverse disabled:opacity-40"
            disabled={held}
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
        accept="video/*,audio/*"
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

/** A file's notes full: its key is their download, which comes first (KEY1). */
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
  kind,
  notes,
  recording,
  onDraft,
  onKeep,
}: {
  draft: Extract<Draft, { kind: "open" }>
  kind: MediaKind
  notes: VideoNotes
  /** A take under way: the note waits for it. */
  recording: boolean
  onDraft: HeldPlayer["note"]
  onKeep: () => void
}): JSX.Element => {
  const desk = videoNoteTakes()
  const { takes, noRoom } = useSyncExternalStore(
    desk.subscribe,
    desk.getSnapshot
  )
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
      <div className="flex flex-wrap items-baseline gap-x-2">
        <p className="text-sm font-medium">{WORDS.at(draft.atMs)}</p>
        <p className="text-muted-foreground text-xs">{WORDS.held(kind)}</p>
      </div>
      <TakeList
        fullPage="phoneStorage"
        pattern={desk.pattern}
        answers={line}
        takes={takes}
        label={WORDS.speak}
        full={
          noRoom === null
            ? undefined
            : refusedFor(WORDS.refused.takesFull(kind), notes)
        }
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
          refusal={refusedFor(WORDS.refused.full(kind), notes)}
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
  file,
  notes,
  kept,
  zoom,
}: {
  src: string
  file: MediaFile
  notes: VideoNotes
  kept: ReadonlyArray<FileNote>
  zoom: PinchZoom
}): JSX.Element => {
  const { kind } = file
  /** The `<video>` or `<audio>`: either plays the same way. */
  const media = useRef<HTMLMediaElement | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  // What moves the file, and holds it while a note is open (NM1).
  const [player] = useState(() =>
    createHeldPlayer({ onPause: true, newId: () => crypto.randomUUID() })
  )
  const at = useSyncExternalStore(player.subscribe, player.getSnapshot)
  const { draft, playing, atMs } = at
  const held = isHeld(at)
  const [durationMs, setDurationMs] = useState(0)
  const [full, setFull] = useState(false)
  const [menuAt, setMenuAt] = useState<MenuAt>({ x: 0, y: 0 })
  const [keptAt, setKeptAt] = useState<number | null>(null)
  const [cantPlay, setCantPlay] = useState(false)
  const scale = useSyncExternalStore(zoom.subscribe, zoom.getSnapshot)
  const recording =
    useTakePattern(videoNoteTakes().pattern).take.kind !== "idle"
  // Neither kind plays on behind a hidden page (VC4): it pauses there, and
  // the pause opens a note at that moment, as any pause does.
  useEffect(
    () =>
      onPageVisibility((hidden) => {
        if (hidden) player.pause()
      }),
    [player]
  )
  useEffect(() => {
    // Audio has no picture to pinch: its stage is never attached.
    const surface = stage.current
    return surface === null ? undefined : zoom.attach(surface)
  }, [zoom])

  /**
   * Before the file moves on: an open note with something said or picked is
   * kept, and an empty one closes. False while that can't be done (a take
   * under way, or the phone refused the note, which then says why), so the
   * file stays where the note is.
   */
  const settle = (): boolean => {
    if (draft.kind !== "open") return true
    if (recording) return false
    if (!notes.keepable(draft)) {
      player.note({ type: "cancelled" })
      return true
    }
    return keep()
  }
  /** Keeps the open note; says whether it was kept, the refusal said if not. */
  const keep = (): boolean => {
    if (draft.kind !== "open") return false
    const came = notes.keep(draft)
    if (came === null) return false
    player.note({ type: "kept", came })
    if (came === "kept") setKeptAt(draft.atMs)
    return came === "kept"
  }
  const toggle = (): void => {
    const element = media.current
    if (element === null) return
    if (!element.paused) player.pause()
    else if (settle()) playMedia(element, () => setCantPlay(true))
  }
  const onContextMenu = (event: MouseEvent<HTMLButtonElement>): void => {
    event.preventDefault()
    // Everything in audio's menu moves the note, so a held one has none.
    if (draft.kind === "open" && kind === "audio") return
    const box = event.currentTarget.getBoundingClientRect()
    setMenuAt({ x: event.clientX - box.left, y: event.clientY - box.top })
    player.openMenu()
  }
  /** The element, held for the player's actions; one callback per mount. */
  const bindMedia = useCallback(
    (element: HTMLMediaElement | null): void => {
      media.current = element
      player.attach(element)
    },
    [player]
  )
  /** What the `<video>` and the `<audio>` both say to the player. */
  const heard = {
    ref: bindMedia,
    src,
    onLoadedMetadata: (event: { currentTarget: HTMLMediaElement }): void =>
      setDurationMs(momentOf(event.currentTarget.duration)),
  }
  /**
   * A tap plays or pauses; a long press opens the menu. With `children` they
   * name it; with none (a video's picture), its label does.
   */
  const tapSurface = (
    className: string,
    children?: JSX.Element
  ): JSX.Element => (
    <button
      type="button"
      className={className}
      aria-label={
        children === undefined
          ? playing
            ? WORDS.pause
            : WORDS.play
          : undefined
      }
      onClick={() => {
        if (at.menu !== null) player.closeMenu()
        else toggle()
      }}
      onContextMenu={onContextMenu}
    >
      {children}
    </button>
  )
  const pauseNote =
    !playing && draft.kind === "open" && at.menu === null ? (
      <>
        <PauseNote
          draft={draft}
          kind={kind}
          notes={notes}
          recording={recording}
          onDraft={player.note}
          onKeep={keep}
        />
        <Button
          size="sm"
          variant="outline"
          className="mt-3"
          disabled={recording}
          onClick={toggle}
        >
          {WORDS.goOn(kind)}
        </Button>
      </>
    ) : null

  return (
    <div
      className={cn(
        "flex flex-col",
        kind === "video" ? "bg-black text-white" : "bg-card rounded-lg border",
        full ? "fixed inset-0 z-50" : "rounded-lg"
      )}
    >
      {cantPlay && (
        <Notice tone="danger" onDismiss={() => setCantPlay(false)}>
          {WORDS.cantPlay(kind)}
        </Notice>
      )}
      {keptAt !== null && (
        <Notice key={keptAt} passing onDismiss={() => setKeptAt(null)}>
          {WORDS.keptAt(keptAt)}
        </Notice>
      )}
      <div
        className={cn(
          "relative",
          kind === "audio" ? "h-20" : full ? "min-h-0 flex-1" : "aspect-video"
        )}
      >
        {kind === "video" ? (
          /* Only the picture is pinched: the menu and the note sit beside it. */
          <div
            ref={stage}
            data-claims-pointer="both"
            className="absolute inset-0 overflow-hidden"
            style={{ touchAction: "none" }}
          >
            {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- Captions: burned into every essay this plays. */}
            <video
              {...heard}
              className="size-full object-contain"
              style={{ transform: transformOf(scale) }}
            />
            {tapSurface("absolute inset-0")}
          </div>
        ) : (
          <>
            {/* oxlint-disable-next-line jsx-a11y/media-has-caption, one-owner/no-local-audio -- Captions: audio's words are in the script it was read from. VC4: the owner's file, not a take, played as the video beside it is, and paused when the page is hidden (above). */}
            <audio {...heard} />
            {/* No picture: whether it plays, the file's name, and the position below carry it. */}
            {tapSurface(
              "absolute inset-0 flex items-center gap-3 px-4 text-left text-sm",
              <>
                <span className="shrink-0 font-semibold">
                  {playing ? WORDS.pause : WORDS.play}
                </span>
                <span className="min-w-0 truncate">{file.name}</span>
              </>
            )}
          </>
        )}
        {at.menu !== null && (
          <div
            role="menu"
            className="bg-popover text-popover-foreground absolute z-10 flex min-w-48 flex-col rounded-md py-1 shadow-lg"
            /* Kept inside a stage that turned or shrank since the press. */
            style={{
              left: `clamp(0px, ${menuAt.x}px, max(0px, 100% - 12rem))`,
              top: `clamp(0px, ${menuAt.y}px, max(0px, 100% - 8rem))`,
            }}
          >
            {draft.kind === "closed" && (
              <>
                <MenuItem
                  label={WORDS.menu.noteHere}
                  onChoose={player.noteHere}
                />
                <MenuItem label={WORDS.menu.back} onChoose={player.back} />
              </>
            )}
            {kind === "video" && (
              <MenuItem
                label={WORDS.menu.resetZoom}
                onChoose={() => {
                  player.closeMenu()
                  zoom.reset()
                }}
              />
            )}
          </div>
        )}
        {kind === "video" && pauseNote !== null && (
          <div
            data-scroll-intent
            className={
              /* scroll-intent: a held phone's landscape is shorter than the note and its tags. */ "bg-background/95 text-foreground absolute inset-x-0 bottom-0 max-h-full overflow-auto p-3"
            }
          >
            {pauseNote}
          </div>
        )}
      </div>
      {/* Audio's note covers no picture: it sits under the file. */}
      {kind === "audio" && pauseNote !== null && (
        <div className="border-t p-3">{pauseNote}</div>
      )}
      <div className="flex flex-col gap-1 px-3 pt-2 pb-3">
        <Strip
          notes={kept}
          kind={kind}
          durationMs={durationMs}
          held={held}
          onSeek={player.goTo}
        />
        {kept.length > 0 && <Legend />}
        <input
          type="range"
          min={0}
          max={Math.max(durationMs, 1)}
          value={atMs}
          disabled={held}
          aria-label={WORDS.at(atMs)}
          onChange={(event) => player.goTo(Number(event.target.value))}
        />
        {/* On one line where there is room: held sideways, the note needs the height. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <div className="flex min-w-0 flex-1 basis-80 items-center gap-2">
            <Button size="sm" variant="ghost" onClick={toggle}>
              {playing ? WORDS.pause : WORDS.play}
            </Button>
            <span className="min-w-0 flex-1 text-xs tabular-nums">
              {formatTimecode(atMs)} / {formatTimecode(durationMs)}
            </span>
            {kind === "video" && (
              <>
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
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setFull(!full)}
                >
                  {full ? WORDS.leaveFullScreen : WORDS.fullScreen}
                </Button>
              </>
            )}
          </div>
          {/* Its place is kept while a note is open, so a pause moves nothing below. */}
          <Button
            size="sm"
            variant="outline"
            className={cn("text-foreground", held && "invisible")}
            onClick={player.noteHere}
          >
            {WORDS.menu.noteHere}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** The notes on this file, by moment, and the download of them all. */
const NoteList = ({
  notes,
  kind,
  kept,
  waitingNow,
}: {
  notes: VideoNotes
  kind: MediaKind
  kept: ReadonlyArray<FileNote>
  waitingNow: number
}): JSX.Element => {
  const desk = videoNoteTakes()
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">{WORDS.list.count(kept.length, kind)}</h2>
      <p className="text-muted-foreground text-sm">
        {kept.length === 0
          ? WORDS.list.empty(kind)
          : WORDS.list.waiting(waitingNow)}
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
          <p className="text-muted-foreground text-sm">
            {WORDS.restartLine(kind)}
          </p>
          <Button size="sm" variant="outline" onClick={notes.restart}>
            {WORDS.restart(kind)}
          </Button>
        </>
      )}
    </section>
  )
}

/** The replacement asked about: download first, let go, or stay. */
const Replacing = ({
  notes,
  loaded,
  asked,
  count,
  waitingNow,
}: {
  notes: VideoNotes
  /** What the file loaded now is, whose notes would go. */
  loaded: MediaKind
  /** What the file picked is. */
  asked: MediaKind
  count: number
  waitingNow: number
}): JSX.Element => (
  <section className="flex flex-col gap-2 rounded-lg border p-3">
    <h2 className="font-medium">{WORDS.replace.title(asked)}</h2>
    <p className="text-sm">{WORDS.replace.body(count, waitingNow, loaded)}</p>
    <Button size="sm" onClick={notes.downloadThenReplace}>
      {WORDS.replace.downloadFirst(waitingNow)}
    </Button>
    <Button size="sm" variant="outline" onClick={notes.replace}>
      {WORDS.replace.letGo}
    </Button>
    <Button size="sm" variant="ghost" onClick={notes.stay}>
      {WORDS.replace.stay(loaded)}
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
  /** What the file loaded is; null while none is. */
  const loaded = working.kind === "working" ? working.file.kind : null
  // Nothing loaded yet says nothing of a kind; a video, as before #4125.
  const kind = loaded ?? "video"
  const waitingNow = working.kind === "working" ? waiting(working).length : 0
  return (
    <div className="flex flex-col gap-3">
      <SendingNotice sending={sending} letGo={notes.letGoDownload} />
      {refused !== null && (
        <Notice tone="danger">{WORDS.notSaved[refused](loaded)}</Notice>
      )}
      {state.asking !== null && (
        <Replacing
          notes={notes}
          loaded={kind}
          asked={state.asking.kind}
          count={kept.length}
          waitingNow={waitingNow}
        />
      )}
      {src !== null && state.open && working.kind === "working" ? (
        <Player
          key={src}
          src={src}
          file={working.file}
          notes={notes}
          kept={kept}
          zoom={zoom}
        />
      ) : (
        <p className="text-muted-foreground text-sm">
          {working.kind === "working"
            ? WORDS.pickAgain(
                working.file.name,
                working.notes.length,
                working.file.kind
              )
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
        <NoteList
          notes={notes}
          kind={kind}
          kept={kept}
          waitingNow={waitingNow}
        />
      )}
      <p className="text-muted-foreground text-xs">{WORDS.kept}</p>
    </div>
  )
}
