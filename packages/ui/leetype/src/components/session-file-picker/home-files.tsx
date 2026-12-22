import type { FC, JSX } from "react"
import type { HomeSessionFile } from "@leetype/lib/leetype/home-files"
import {
  HOME_FILE_KIND,
  notOnPhone,
  placeOf,
} from "@leetype/lib/leetype/home-files"
import type { KeepsReport } from "@leetype/lib/leetype/home-files/keeps"
import { HOME_FILES_WORDS } from "@leetype/lib/leetype/home-files/words"
import type {
  HeldSessionFile,
  HomeKeeping,
  HomeList,
  SessionFilePickRuntime,
} from "@leetype/lib/leetype/session-file-pick"
import { waiting } from "@some-ui/intent-kit"
import {
  Button,
  Collection,
  Notice,
  RefusalNotice,
  WaitingNotice,
} from "@some-ui/shared"

import { Findings } from "./findings"

const WORDS = HOME_FILES_WORDS

/** One of home's files: what it is, and where it comes in its thread. */
const fileWords = (file: HomeSessionFile): JSX.Element => {
  const place = placeOf(file)
  return (
    <span className="flex flex-col">
      <span className="text-pretty text-sm font-medium">{file.title}</span>
      <span className="text-pretty text-xs text-muted-foreground">
        {file.oneLine}
      </span>
      {place !== null && (
        <span className="text-xs text-muted-foreground">
          {WORDS.place(place.thread, place.nth)}
        </span>
      )}
    </span>
  )
}

/** What the keeps from home came to. */
const Report: FC<KeepsReport> = ({ kept, left, full, noted }) => (
  <>
    {full !== null && <RefusalNotice tone="danger" refusal={full} />}
    <Notice tone={left.length === 0 ? "neutral" : "danger"} dismissible>
      {[...new Set([...kept, ...left])].map((line) => (
        <p key={line} className="text-pretty">
          {line}
        </p>
      ))}
      {noted.map(({ name, title, findings }) => (
        <Findings key={name} title={title} findings={findings} />
      ))}
    </Notice>
  </>
)

/**
 * "From home": the session files the paired home holds that this phone
 * doesn't, asked for by a tap and kept here one at a time or many at once.
 * Kept, a file moves up to the card's list and plays offline.
 */
export const HomeFiles: FC<{
  runtime: SessionFilePickRuntime
  home: HomeList
  keeping: HomeKeeping
  held: ReadonlyArray<HeldSessionFile>
}> = ({ runtime, home, keeping, held }) => {
  const files = home.kind === "unasked" ? null : home.files
  return (
    <section aria-label={WORDS.heading} className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{WORDS.heading}</h3>
      <Button
        variant="outline"
        size="sm"
        className="self-start"
        onClick={runtime.look}
      >
        {files === null ? WORDS.look : WORDS.lookAgain}
      </Button>
      <WaitingNotice
        waiting={
          home.kind === "asking"
            ? waiting(WORDS.looking, runtime.letGoLook)
            : null
        }
      />
      <WaitingNotice
        waiting={
          keeping.getting.length > 0
            ? waiting(
                WORDS.getting(keeping.getting.map((file) => file.title)),
                runtime.letGoKeeping
              )
            : null
        }
      />
      {keeping.report !== null && (
        <Report key={keeping.report.seq} {...keeping.report} />
      )}
      {home.kind === "unlisted" && (
        <Notice tone="warning" dismissible>
          {WORDS.notListed[home.why]}
        </Notice>
      )}
      {files !== null && (
        <Collection
          kind={HOME_FILE_KIND}
          records={notOnPhone(files, held)}
          body={fileWords}
          actsOf={(file) => [
            {
              kind: "act",
              label: WORDS.keep,
              named: WORDS.keepNamed(file.title),
              run: () => runtime.keepFromHome(file),
            },
          ]}
          runs={{ keep: runtime.keepManyFromHome }}
          empty={files.length === 0 ? WORDS.none : WORDS.allHere}
        />
      )}
    </section>
  )
}
