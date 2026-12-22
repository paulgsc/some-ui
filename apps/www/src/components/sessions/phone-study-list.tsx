/**
 * The phone's study list (Practice's Study tab, `lib/wings`): every study
 * session as `@some-ui/shared`'s `Collection` of the kind
 * `lib/study-list` declares (EDGES, #3981). A tap on a session opens its
 * page; its reflections are read here; what is done less often (Duplicate,
 * "Let it go") is under its More, one session at a time. The desktop's list,
 * with its own multi-select, stays the route's.
 *
 * "Let it go" is picked here, inline, so no other build ships the Android
 * app's (`./device-let-go`, LA8): there it keeps a home copy first. A phone
 * build with no device backend (the ui-fit phone harness) deletes, after a
 * confirm that says it can't be brought back.
 *
 * Every word is `lib/study-list/words`'.
 */
import type { JSX, ReactNode } from "react"
import { useState } from "react"
import { findActivity, summarizeConfig } from "@some-ui/activity-catalog"
import type { Intent } from "@some-ui/intent-kit"
import { matchIntent } from "@some-ui/intent-kit"
import type { ActEdge, PreviewEdge } from "@some-ui/shared"
import {
  Badge,
  Button,
  Collection,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  toggled,
  useConfirmSheet,
} from "@some-ui/shared"
import { Link } from "@tanstack/react-router"
import { Copy, Plus, Trash2 } from "lucide-react"

import { useIntent } from "@/lib/intent"
import { IntentFailure } from "@/lib/intent/render"
import type { Reflection } from "@/lib/session-reflection"
import {
  READ_HERE,
  readHere,
  reflectionLine,
} from "@/lib/session-reflection/read-here"
import { useReflections } from "@/lib/session-reflection/use-reflections"
import type { StudyPage } from "@/lib/study-list"
import { badgeVariantFor, STUDY_SESSIONS, targetOf } from "@/lib/study-list"
import { STATUS_LABEL, STUDY_LIST } from "@/lib/study-list/words"
import type { SessionRecord } from "@/lib/tenant"
import { useDeleteSession, useDuplicateSession } from "@/lib/tenant"
import { HandOffStrip } from "@/components/reflection/hand-off-strip"
import { SessionReflectionsRow } from "@/components/reflection/session-reflections-row"
import type { LetGoControl } from "@/components/sessions/device-let-go"
import { useHomeLetGo } from "@/components/sessions/device-let-go"

const WORDS = STUDY_LIST

/**
 * Each activity's config (summarizeConfig), so two drafts of one activity
 * are told apart, with its name too once there are two. A retired activity
 * has nothing left to summarize.
 */
function configsOf(session: SessionRecord): string {
  return session.activities
    .flatMap((sessionActivity) => {
      const activity = findActivity(sessionActivity.activityId)
      if (!activity) return []
      const summary = summarizeConfig(activity, sessionActivity.config)
      return [
        session.activities.length > 1
          ? `${activity.name} · ${summary}`
          : summary,
      ]
    })
    .join(", ")
}

/** For an act whose sheet has closed, so its failure carries its own retry. */
function failureOf<T>(state: Intent<T>): JSX.Element | null {
  return matchIntent(state, {
    idle: () => null,
    working: () => null,
    succeeded: () => null,
    failed: (error, retry) => <IntentFailure error={error} onRetry={retry} />,
  })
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

const SessionBody = ({
  session,
  reading,
}: {
  session: SessionRecord
  reading: ReadonlyArray<Reflection> | null
}): JSX.Element => (
  <span className="flex w-full min-w-0 flex-col gap-0.5">
    <span className="flex items-center gap-2">
      <span className="truncate font-semibold">{session.name}</span>
      {session.status !== "draft" && (
        <Badge variant={badgeVariantFor(session.status)}>
          {STATUS_LABEL[session.status]}
        </Badge>
      )}
    </span>
    <span className="text-muted-foreground truncate text-sm">
      {configsOf(session)}
    </span>
    <SessionReflectionsRow
      sessionId={session.id}
      finished={session.status === "completed"}
    />
    {reading === null ? null : (
      <span className="mt-1 flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground text-xs font-medium">
          {READ_HERE.title}
        </span>
        {reading.map((reflection) => (
          <span key={reflection.id} className="break-words">
            {reflectionLine(reflection)}
          </span>
        ))}
      </span>
    )}
  </span>
)

/** Each session's words, with its reflections where they are open here. */
function bodyOf(
  open: ReadonlySet<string>,
  kept: ReadonlyArray<Reflection>
): (session: SessionRecord) => JSX.Element {
  return (session: SessionRecord): JSX.Element => (
    <SessionBody
      session={session}
      reading={open.has(session.id) ? readHere(session.id, kept) : null}
    />
  )
}

/**
 * "Let it go" in a phone build with no device backend (the ui-fit phone
 * harness, `build:fit-phone`), where sessions are not this phone's own
 * record: today's delete, after a confirm that says it can't be brought back.
 */
function usePlainLetGo(): LetGoControl {
  const { ask, sheet } = useConfirmSheet()
  const deleteIntent = useIntent(useDeleteSession(), {
    presentation: "interactive",
  })
  return {
    ask: (session): void => {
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
const useLetGo: () => LetGoControl =
  import.meta.env.VITE_DEVICE_BACKEND === "true" ? useHomeLetGo : usePlainLetGo

export const PhoneStudyList = ({
  sessions,
}: {
  sessions: ReadonlyArray<SessionRecord>
}): JSX.Element => {
  const { kept } = useReflections()
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  // The session the menu is for: kept once it closes, so its title stays
  // through the sheet's way out.
  const [menu, setMenu] = useState<{
    session: SessionRecord
    open: boolean
  } | null>(null)
  const letGo = useLetGo()
  const duplicate = useIntent(useDuplicateSession(), {
    presentation: "interactive",
  })

  const preview = (session: SessionRecord): PreviewEdge | null => {
    if (readHere(session.id, kept).length === 0) return null
    const showing = open.has(session.id)
    return {
      kind: "preview",
      how: "read",
      label: showing
        ? READ_HERE.close(session.name)
        : READ_HERE.read(session.name),
      showing,
      busy: false,
      toggle: () => setOpen((now) => toggled(now, session.id)),
    }
  }
  const actsOf = (session: SessionRecord): ReadonlyArray<ActEdge> => [
    {
      kind: "act",
      label: WORDS.more,
      named: WORDS.moreFor(session.name),
      run: () => setMenu({ session, open: true }),
    },
  ]
  const close = (): void =>
    setMenu((now) => (now === null ? null : { ...now, open: false }))
  const subject = menu?.session ?? null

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
      <HandOffStrip />
      <Collection
        kind={STUDY_SESSIONS}
        records={sessions}
        body={bodyOf(open, kept)}
        preview={preview}
        actsOf={actsOf}
        runs={{}}
        empty={WORDS.empty}
        Link={StudyLink}
      />
      {letGo.lines}
      {failureOf(duplicate.state)}
      <Sheet
        open={menu?.open ?? false}
        onOpenChange={(next) => {
          if (!next) close()
        }}
      >
        <SheetContent side="bottom" className="rounded-t-3xl px-3 pt-6 pb-6">
          <SheetHeader className="px-3 text-left">
            <SheetTitle>{subject?.name}</SheetTitle>
          </SheetHeader>
          {subject === null ? null : (
            <div className="mt-3 flex flex-col">
              <Button
                variant="ghost"
                className="h-12 justify-start gap-3 text-base"
                onClick={() => {
                  close()
                  duplicate.start(subject.id)
                }}
              >
                <Copy className="size-5" aria-hidden />
                {WORDS.duplicate}
              </Button>
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive h-12 justify-start gap-3 text-base"
                onClick={() => {
                  close()
                  letGo.ask(subject)
                }}
              >
                <Trash2 className="size-5" aria-hidden />
                {WORDS.letGo}
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
      {letGo.sheet}
    </div>
  )
}
