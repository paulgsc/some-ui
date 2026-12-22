import type { ChangeEvent, FC } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import type { HomeSessionFiles } from "@leetype/lib/leetype/home-files"
import type {
  OpenedSessionFile,
  PickState,
  SessionFileStore,
} from "@leetype/lib/leetype/session-file-pick"
import { SessionFilePickRuntime } from "@leetype/lib/leetype/session-file-pick"
import { assertNever, cn } from "@some-ui/core-utils"
import { waiting } from "@some-ui/intent-kit"
import { Button, Notice, RefusalNotice, WaitingNotice } from "@some-ui/shared"
import { FolderOpen } from "lucide-react"

import { Findings } from "./findings"
import { HomeFiles } from "./home-files"

type SessionFilePickerProps = {
  /** Fixed for the card's life: the runtime is made once per mount. */
  store: SessionFileStore
  /** Where the file waits, as the host words it ("In Drive, look in …"). */
  hint?: string
  /**
   * The store holds samples a viewer plays and nothing else: no picking,
   * and the list says what it is.
   */
  samples?: boolean
  /**
   * The paired home's session files; absent when the phone isn't paired.
   * Fixed for the card's life, as `store` is: a host keys the card by its
   * `key`.
   */
  home?: HomeSessionFiles
  /** A held file the learner chose to play. */
  onPlay: (opened: OpenedSessionFile) => void
  className?: string
}

/** What the card says while a picked file is read. */
const READING = "Reading the file…"

function statusOf(pick: PickState): string | null {
  switch (pick.kind) {
    case "idle": {
      return null
    }
    case "reading": {
      // Said by its own notice, with its way out.
      return null
    }
    case "keeping": {
      return `Keeping ${pick.name}…`
    }
    case "opening": {
      return `Opening ${pick.name}…`
    }
    case "refused": {
      return pick.reason
    }
    case "full": {
      // Said by its own notice, with its key.
      return null
    }
    case "kept": {
      return pick.already
        ? `${pick.title} is already on this phone.`
        : `Kept ${pick.title} on this phone.`
    }
    default: {
      return assertNever(pick)
    }
  }
}

/**
 * "Add a session from storage": the system picker, where Android lists
 * Drive beside the phone's own files, then what the phone holds, each one
 * a way to play it. A refusal says why; the content lint's findings fold
 * under a kept file.
 */
export const SessionFilePicker: FC<SessionFilePickerProps> = ({
  store,
  hint,
  samples = false,
  home,
  onPlay,
  className,
}) => {
  const [runtime] = useState(
    () => new SessionFilePickRuntime(store, undefined, undefined, home)
  )
  const {
    held,
    pick,
    home: listed,
    keeping,
  } = useSyncExternalStore(
    runtime.subscribe,
    runtime.getSnapshot,
    runtime.getSnapshot
  )
  useEffect(() => {
    runtime.start()
    return runtime.cancel
  }, [runtime])

  const onPick = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    // Cleared, so picking the same file again still reads it.
    event.target.value = ""
    if (file) runtime.pick(file)
  }
  const status = statusOf(pick)
  // A refusal or a file kept stays until put away; progress goes by itself.
  const settled =
    pick.kind === "refused" || pick.kind === "full" || pick.kind === "kept"
  const card =
    // scroll-intent: reading-page: the held list and a file's findings can
    // outgrow a phone held sideways; the card scrolls inside the box it is
    // given.
    "flex flex-col gap-2 overflow-y-auto px-4 py-3"

  return (
    <section
      aria-label="Session files"
      data-scroll-intent="reading-page"
      className={cn(card, className)}
    >
      {samples ? (
        <p className="text-pretty text-sm text-muted-foreground">
          A sample session to try. What you do in it lasts until you reload this
          page.
        </p>
      ) : (
        <>
          <Button asChild variant="outline" size="sm" className="self-start">
            <label className="cursor-pointer">
              <FolderOpen aria-hidden />
              Add a session from storage
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={onPick}
              />
            </label>
          </Button>
          {hint !== undefined && (
            <span className="text-xs text-muted-foreground">{hint}</span>
          )}
        </>
      )}
      {held.kind === "ready" && held.files.length > 0 && (
        <ul
          aria-label={samples ? "Sample sessions" : "On this phone"}
          className="flex flex-col gap-1"
        >
          {held.files.map((file) => (
            <li key={file.name}>
              <Button
                variant="ghost"
                className="h-auto w-full flex-col items-start whitespace-normal py-2 text-left"
                onClick={(): void => runtime.open(file.name, onPlay)}
              >
                <span className="text-pretty text-sm font-medium">
                  Play {file.title}
                </span>
                <span className="text-pretty text-xs font-normal text-muted-foreground">
                  {file.oneLine}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {/* Until the phone's own list is read, which of home's it lacks isn't known. */}
      {home !== undefined && held.kind === "ready" && (
        <HomeFiles
          runtime={runtime}
          home={listed}
          keeping={keeping}
          held={held.files}
        />
      )}
      <WaitingNotice
        waiting={
          pick.kind === "reading" ? waiting(READING, runtime.letGoPick) : null
        }
      />
      {pick.kind === "full" && (
        <RefusalNotice tone="danger" refusal={pick.refusal} />
      )}
      {status !== null && (
        <Notice
          key={status}
          tone={pick.kind === "refused" ? "danger" : "neutral"}
          dismissible={settled}
        >
          <p className="text-pretty">{status}</p>
          {pick.kind === "kept" && (
            <Findings title={pick.title} findings={pick.findings} />
          )}
        </Notice>
      )}
      {held.kind === "failed" && (
        <Notice tone="danger" dismissible>
          {held.summary}
        </Notice>
      )}
    </section>
  )
}
