/**
 * The phone's study list (Practice's Study tab, `lib/wings`): every study
 * session as `@some-ui/shared`'s `Collection` of the kind
 * `lib/study-list` declares (EDGES, #3981). A tap on a session opens its
 * page; its reflections are read here, in a sheet; what is done less often
 * (Duplicate, "Let it go") is under its More, one session at a time, each
 * session with its own control (`SessionActs`), as each row had. The
 * desktop's list, with its own multi-select, stays the route's.
 *
 * "Let it go" is picked here, inline, so no other build ships the Android
 * app's (`./device-let-go`, LA23): there it keeps a home copy first. A phone
 * build with no device backend (the ui-fit phone harness) deletes, after a
 * confirm that says it can't be brought back.
 *
 * Every word is `lib/study-list/words`' and `lib/session-reflection/read-here`'s.
 */
import type { JSX, ReactNode } from "react"
import { useState } from "react"
import { isIntentWorking, waiting } from "@some-ui/intent-kit"
import type { ActEdge, PreviewEdge } from "@some-ui/shared"
import {
  Badge,
  Button,
  Collection,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  useConfirmSheet,
  WaitingNotice,
} from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { Copy, Plus, Trash2 } from "lucide-react"

import { useAsyncIntent, useIntent } from "@/lib/intent"
import { failureOf } from "@/lib/intent/render"
import type { Reflection } from "@/lib/session-reflection"
import {
  READ_HERE,
  readHere,
  reflectionLine,
} from "@/lib/session-reflection/read-here"
import {
  useReflections,
  useReflectionsFromHome,
} from "@/lib/session-reflection/use-reflections"
import type { StudyPage } from "@/lib/study-list"
import {
  activityTags,
  badgeVariantFor,
  studySessions,
  targetOf,
} from "@/lib/study-list"
import { STATUS_LABEL, STUDY_LIST } from "@/lib/study-list/words"
import type { StudySessions } from "@/lib/study-sessions"
import { useStudyAgain } from "@/lib/study-sessions"
import { OLDER } from "@/lib/study-sessions/words"
import type { SessionRecord } from "@/lib/tenant"
import { useDeleteSession } from "@/lib/tenant"
import { ReflectionsElsewhere } from "@/components/reflection/elsewhere"
import { HandOffStrip } from "@/components/reflection/hand-off-strip"
import { ReflectionSheet } from "@/components/reflection/reflection-sheet"
import { SessionReflectionsRow } from "@/components/reflection/session-reflections-row"
import type { LetGoControl } from "@/components/sessions/device-let-go"
import { useHomeLetGo } from "@/components/sessions/device-let-go"

const WORDS = STUDY_LIST

/** Each activity's config, with its name too once there are two. */
function configsOf(session: SessionRecord): string {
  return activityTags(session)
    .map((tag) =>
      session.activities.length > 1
        ? `${tag.name} · ${tag.summary}`
        : tag.summary
    )
    .join(", ")
}

/** A session's page, through the router's own link. */
const StudyLink = ({
  page,
  className,
  children,
}: {
  page: StudyPage
  className?: string
  children: ReactNode
}): JSX.Element => {
  const target = targetOf(page)
  return target.to === "edit" ? (
    <Link to="/sessions/new" search={{ edit: target.id }} className={className}>
      {children}
    </Link>
  ) : (
    <Link
      to="/sessions/$sessionId"
      params={{ sessionId: target.id }}
      className={className}
    >
      {children}
    </Link>
  )
}

/** A session's words, drawn inside its card link. */
function sessionBody(session: SessionRecord): JSX.Element {
  return (
    <span className="flex w-full min-w-0 flex-col gap-0.5">
      {/* The name wraps, and the badge under it when it must: a card beside
          the row's More is narrow on a phone. */}
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 font-semibold break-words">
          {session.name}
        </span>
        {session.status !== "draft" && (
          <Badge variant={badgeVariantFor(session.status)}>
            {STATUS_LABEL[session.status]}
          </Badge>
        )}
      </span>
      <span className="text-muted-foreground line-clamp-2 text-sm">
        {configsOf(session)}
      </span>
      <SessionReflectionsRow
        sessionId={session.id}
        finished={session.status === "completed"}
      />
    </span>
  )
}

/** A session's reflections, read here: each as it was said, oldest first. */
const ReadHere = ({
  reflections,
}: {
  reflections: ReadonlyArray<Reflection>
}): JSX.Element => (
  <ul className="flex flex-col gap-2 text-sm">
    {reflections.map((reflection) => (
      <li key={reflection.id} className="break-words">
        {reflectionLine(reflection)}
      </li>
    ))}
  </ul>
)

/**
 * "Let it go" in a phone build with no device backend (the ui-fit phone
 * harness, `build:fit-phone`), where sessions are not this phone's own
 * record: today's delete, after a confirm that says it can't be brought back.
 */
function usePlainLetGo(session: SessionRecord): LetGoControl {
  const { ask, sheet } = useConfirmSheet()
  const deleteIntent = useIntent(useDeleteSession(), {
    presentation: "interactive",
  })
  return {
    ask: (): void => {
      ask({
        title: WORDS.plain.title,
        description: WORDS.plain.question(session.name),
        confirm: WORDS.plain.confirm,
        onConfirm: () => deleteIntent.start(session.id),
      })
    },
    lines: failureOf(deleteIntent.state),
    sheet,
  }
}

/** The Android app keeps a home copy first; picked inline, so no other build ships it. */
const useLetGo: (session: SessionRecord, isAtHome: boolean) => LetGoControl =
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? useHomeLetGo : usePlainLetGo

/**
 * One session's own acts, as its row had them: its menu, Duplicate, "Let it
 * go" and what each says over the list. Mounted once its menu is first
 * opened, and kept while the session is listed, so a let-go under way on one
 * session never holds up another's.
 */
const SessionActs = ({
  session,
  isAtHome,
  mayLetGo,
  open,
  onClose,
}: {
  session: SessionRecord
  /** Whether home alone has it, and this phone only lists it. */
  isAtHome: boolean
  /** False for another phone's, on this one only as home's: there is nothing here to let go. */
  mayLetGo: boolean
  open: boolean
  onClose: () => void
}): JSX.Element => {
  const letGo = useLetGo(session, isAtHome)
  // While a copy is under way, Duplicate is gray and the wait is said, with
  // its way out: Stop waiting drops the wait and its late result, and
  // Duplicate offers itself again. The copy still shows in the list if it
  // is made, as the wait says: the mutation reads the list again on success,
  // whoever still waits on it.
  const copy = useStudyAgain()
  const duplicate = useAsyncIntent(
    (from: SessionRecord) => copy.mutateAsync(from),
    { presentation: "interactive" }
  )
  const duplicating = isIntentWorking(duplicate.state)
  return (
    <>
      <WaitingNotice
        waiting={
          duplicating
            ? waiting(WORDS.duplicating(session.name), duplicate.letGo)
            : null
        }
        letGoLabel={WORDS.stopWaiting}
      />
      {letGo.lines}
      {failureOf(duplicate.state)}
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
      >
        <SheetContent side="bottom" className="rounded-t-3xl px-3 pt-6 pb-6">
          <SheetHeader className="px-3 text-left">
            <SheetTitle>{session.name}</SheetTitle>
          </SheetHeader>
          <div className="mt-3 flex flex-col">
            <Button
              variant="ghost"
              className="h-12 justify-start gap-3 text-base"
              disabled={duplicating}
              onClick={() => {
                onClose()
                if (!duplicating) duplicate.start(session)
              }}
            >
              <Copy className="size-5" aria-hidden />
              {WORDS.duplicate}
            </Button>
            {mayLetGo && (
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive h-12 justify-start gap-3 text-base"
                onClick={() => {
                  onClose()
                  letGo.ask()
                }}
              >
                <Trash2 className="size-5" aria-hidden />
                {WORDS.letGo}
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>
      {letGo.sheet}
    </>
  )
}

export const PhoneStudyList = ({
  sessions,
  fromHome,
  left,
  missing,
  past,
  initialFilter,
}: StudySessions & {
  /** The filter a link opens it under (My data's Written reflections). */
  initialFilter?: "written"
}): JSX.Element => {
  useReflectionsFromHome()
  const { read: reflections } = useReflections()
  // The session whose reflections are open here, if any.
  const [reading, setReading] = useState<string | null>(null)
  // Each session whose menu was opened, by id, and the one open now.
  const [acted, setActed] = useState<ReadonlySet<string>>(new Set())
  const [menu, setMenu] = useState<string | null>(null)

  const preview = (session: SessionRecord): PreviewEdge | null => {
    if (readHere(session.id, reflections).length === 0) return null
    const showing = reading === session.id
    return {
      kind: "preview",
      how: "read",
      label: showing
        ? READ_HERE.close(session.name)
        : READ_HERE.read(session.name),
      showing,
      busy: false,
      toggle: () => setReading(showing ? null : session.id),
    }
  }
  const actsOf = (session: SessionRecord): ReadonlyArray<ActEdge> => [
    {
      kind: "act",
      label: WORDS.more,
      named: WORDS.moreFor(session.name),
      run: (): void => {
        setActed((now) => new Set(now).add(session.id))
        setMenu(session.id)
      },
    },
  ]
  const read = sessions.find((session) => session.id === reading) ?? null
  const written = new Set(
    sessions.flatMap(({ id }) =>
      readHere(id, reflections).some((r) => r.body.kind === "text") ? [id] : []
    )
  )

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{WORDS.title}</h1>
        <Button asChild className="h-11 rounded-2xl px-4">
          <Link to="/sessions/new">
            <Plus className="mr-1 size-4" />
            {WORDS.new}
          </Link>
        </Button>
      </div>
      <HandOffStrip sessions={sessions} />
      <Collection
        kind={studySessions(written)}
        initialFilter={initialFilter}
        records={sessions}
        body={sessionBody}
        preview={preview}
        actsOf={actsOf}
        runs={{}}
        empty={WORDS.empty}
        Link={StudyLink}
      />
      {/* Under the list, so what home's answer brings moves no session (HS1). */}
      {past && <p className="text-muted-foreground text-sm">{OLDER.past}</p>}
      {missing.size > 0 && !past && (
        <p className="text-muted-foreground text-sm">{OLDER.missing}</p>
      )}
      <ReflectionsElsewhere sessions={sessions} />
      {sessions
        .filter((session) => acted.has(session.id))
        .map((session) => (
          <SessionActs
            key={session.id}
            session={session}
            isAtHome={fromHome.has(session.id)}
            mayLetGo={!fromHome.has(session.id) || left.has(session.id)}
            open={menu === session.id}
            onClose={() => setMenu(null)}
          />
        ))}
      <ReflectionSheet
        open={read !== null}
        onOpenChange={(next) => {
          if (!next) setReading(null)
        }}
        title={READ_HERE.title}
        description={read?.name ?? ""}
      >
        <ReadHere
          reflections={read === null ? [] : readHere(read.id, reflections)}
        />
      </ReflectionSheet>
    </div>
  )
}
