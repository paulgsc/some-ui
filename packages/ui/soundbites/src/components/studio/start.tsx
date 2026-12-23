/**
 * Start (STUDIO ST4): where things stand and the sittings to open, the loop
 * as steps on a first visit, the other videos and shows on the phone, the
 * primer to open, and when a take home holds leaves the phone (HF11).
 */
import type { JSX, ReactNode } from "react"
import { Button, CardLink, CardLinkBody, Notice } from "@some-ui/shared"
import { FilePick } from "@soundbites/components/file-pick"
import type {
  Dispatch,
  StudioProps,
  StudioShare,
} from "@soundbites/components/studio/parts"
import { shareFor, WORDS } from "@soundbites/components/studio/parts"
import { anyOnHome, LET_GO_CHOICES } from "@soundbites/lib/project/let-go"
import type { Project } from "@soundbites/lib/project/model"
import type { StudioIntent } from "@soundbites/lib/studio/events"
import { isSettled, unpicked } from "@soundbites/lib/studio/selectors"
import type { StudioState } from "@soundbites/lib/studio/state"
import {
  othersOnPhone,
  showsOnPhone,
  startView,
  hasTakeToShare,
  waitingView,
} from "@soundbites/lib/studio/view"
import type { SittingKind } from "@soundbites/lib/studio/words"
import { SITTING_KINDS } from "@soundbites/lib/studio/words"

/** What tapping each open sitting on Start asks for. */
const CHOSEN = {
  record: "recordChosen",
  watch: "watchChosen",
  shape: "shapeChosen",
  finish: "finishChosen",
} as const satisfies Record<
  SittingKind,
  Extract<StudioIntent["type"], `${string}Chosen`>
>

/** The loop as steps, for a first visit. */
const Steps = ({
  newIdea,
  ideas,
}: {
  newIdea: ReactNode
  ideas: ReactNode
}): JSX.Element => {
  const { steps } = WORDS.start
  const step = (
    n: number,
    title: string,
    line: string,
    body?: ReactNode
  ): JSX.Element => (
    <li className="flex flex-col gap-2">
      <span className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
        {WORDS.start.stepOf(n)}
      </span>
      <span className="block text-base font-extrabold">{title}</span>
      <span className="text-muted-foreground block text-sm">{line}</span>
      {body}
    </li>
  )
  return (
    <ol className="flex flex-col gap-4">
      {step(1, steps.idea.title, steps.idea.line, newIdea)}
      {step(2, steps.scenes.title, steps.scenes.line, ideas)}
      {step(
        3,
        steps.sittings.title,
        steps.sittings.line,
        <ul className="flex flex-wrap gap-2" aria-label={steps.sittings.title}>
          {SITTING_KINDS.map((kind) => (
            <li
              key={kind}
              className="border-border/60 rounded-full border px-3 py-1 text-xs font-bold opacity-60"
            >
              {WORDS.start.sittings[kind]}
            </li>
          ))}
        </ul>
      )}
    </ol>
  )
}

/**
 * When a take home holds leaves the phone (HF11): the owner's one choice,
 * offered once home holds a take and changeable after, and under "until
 * Drive has it too" each take of this video home holds, with its "Drive has
 * it".
 */
const LetGoCard = ({
  state,
  project,
  dispatch,
}: {
  state: StudioState
  project: Project | null
  dispatch: Dispatch
}): JSX.Element | null => {
  const projects = state.shelf.kind === "read" ? state.shelf.projects : []
  if (state.letGo === null && !anyOnHome(projects)) return null
  // With no choice made, a take leaves once home has it (#4276). One that
  // can't be read is neither: none leaves until the owner chooses (#4304).
  const chosen = state.letGo === "unread" ? null : (state.letGo ?? "home")
  const takes =
    state.letGo === "drive" && project !== null
      ? waitingView(project, state.homeHas)
      : []
  return (
    <section
      aria-label={WORDS.letGo.heading}
      className="border-border/60 space-y-2.5 rounded-2xl border p-3 text-sm"
    >
      <h3 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
        {WORDS.letGo.heading}
      </h3>
      {/* The same whatever is chosen, so a choice moves none of them; what
          the choice does is said below them (HS1). */}
      <p>{WORDS.letGo.intro}</p>
      <div className="flex flex-col gap-2">
        {LET_GO_CHOICES.map((letGo) => (
          <Button
            key={letGo}
            size="sm"
            className="h-auto min-h-9 whitespace-normal"
            variant={chosen === letGo ? "default" : "outline"}
            aria-pressed={chosen === letGo}
            onClick={() => dispatch({ type: "letGoChosen", letGo })}
          >
            {WORDS.letGo.choices[letGo]}
          </Button>
        ))}
      </div>
      <p>{chosen === null ? WORDS.letGo.unread : WORDS.letGo.says[chosen]}</p>
      <p className="text-muted-foreground text-xs">{WORDS.letGo.change}</p>
      {project !== null && takes.length > 0 && (
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs font-bold">
            {WORDS.letGo.waiting(takes.length)}
          </p>
          <ul className="flex flex-col gap-2">
            {takes.map((take) => (
              <li
                key={take.id}
                className="border-border/60 flex items-center gap-3 rounded-xl border px-3 py-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">
                    {WORDS.letGo.take(take.scene, take.durationMs)}
                  </span>
                  {take.shared && (
                    <span className="text-muted-foreground block text-xs">
                      {WORDS.letGo.shared}
                    </span>
                  )}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  aria-label={WORDS.letGo.driveHasItFor(
                    take.scene,
                    take.durationMs
                  )}
                  onClick={() =>
                    dispatch({
                      type: "driveHasIt",
                      project: project.id,
                      take: take.id,
                    })
                  }
                >
                  {WORDS.letGo.driveHasIt}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

export const Start = ({
  state,
  project,
  dispatch,
  share,
  newIdea,
  ideas,
}: {
  state: StudioState
  project: Project | null
  dispatch: Dispatch
  share: StudioShare | undefined
  newIdea: StudioProps["newIdea"]
  ideas: StudioProps["ideas"]
}): JSX.Element => {
  const view = project === null ? null : startView(project)
  const held = state.shelf.kind === "read" ? state.shelf.projects : []
  const others = othersOnPhone(held, state.current)
  const shows = showsOnPhone(held)
  const lost = unpicked(state)
  return (
    <div className="flex flex-col gap-3">
      <header className="space-y-1">
        {!lost && (
          <p className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
            {WORDS.start.eyebrow}
          </p>
        )}
        <h2 className="text-xl font-extrabold text-balance">
          {view?.title ?? (lost ? WORDS.start.notFound : WORDS.start.empty)}
        </h2>
        <p className="text-muted-foreground text-sm">
          {view?.standing ??
            (lost && held.length > 0
              ? WORDS.start.notFoundLine
              : WORDS.start.emptyLine)}
        </p>
      </header>
      {view === null && held.length === 0 && (
        <Steps newIdea={newIdea?.big} ideas={ideas?.step} />
      )}
      {view?.made != null && (
        <section className="bg-muted/40 space-y-2 rounded-2xl p-3">
          <h3 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
            {WORDS.show.made}
          </h3>
          <ul className="flex flex-col gap-2">
            {view.made.map((row) => (
              <li key={row.name}>
                <span className="block text-sm font-bold">{row.name}</span>
                <span className="text-muted-foreground block text-xs">
                  {row.line}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view?.made != null && (
        <h3 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
          {WORDS.show.yours}
        </h3>
      )}
      {view !== null && (
        <ul className="flex flex-col gap-2">
          {view.sittings.map((row) => (
            <li key={row.kind}>
              {row.open ? (
                <CardLink asChild>
                  <button
                    type="button"
                    onClick={() =>
                      dispatch({
                        type: CHOSEN[row.kind],
                      })
                    }
                  >
                    <CardLinkBody className="gap-0">
                      <span className="text-base font-extrabold">
                        {WORDS.start.sittings[row.kind]}
                      </span>
                      <span className="text-muted-foreground text-sm">
                        {row.status}
                      </span>
                    </CardLinkBody>
                    {row.startHere && (
                      <span className="bg-brand text-brand-foreground shrink-0 rounded-full px-2.5 py-1 text-xs font-bold">
                        {WORDS.start.startHere}
                      </span>
                    )}
                  </button>
                </CardLink>
              ) : (
                <div className="border-border/60 rounded-2xl border px-4 py-2.5 opacity-70">
                  <span className="block text-sm font-bold">
                    {WORDS.start.sittings[row.kind]}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    {row.status}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {view !== null && (
        <nav className="flex gap-4 text-sm">
          <button
            type="button"
            className="text-muted-foreground underline"
            onClick={() => dispatch({ type: "historyChosen" })}
          >
            {WORDS.quiet.history}
          </button>
          <button
            type="button"
            className="text-muted-foreground underline"
            onClick={() => dispatch({ type: "timeChosen" })}
          >
            {WORDS.quiet.time}
          </button>
          {newIdea?.quiet}
          {ideas?.quiet}
        </nav>
      )}
      {lost && held.length > 0 && (
        <nav className="flex gap-4 text-sm">
          {newIdea?.quiet}
          {ideas?.quiet}
        </nav>
      )}
      {share !== undefined && project !== null && hasTakeToShare(project) && (
        <div className="border-border/60 space-y-2 rounded-2xl border p-3">
          <p className="text-muted-foreground text-sm">
            {WORDS.start.shareLine}
          </p>
          {shareFor(share, project, dispatch)}
        </div>
      )}
      <LetGoCard state={state} project={project} dispatch={dispatch} />
      {view?.made != null && (
        <p className="text-muted-foreground text-xs">{WORDS.show.footer}</p>
      )}
      {shows.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
            {WORDS.show.shows}
          </h3>
          <p className="text-muted-foreground text-xs">
            {WORDS.show.showsLine}
          </p>
          <ul className="flex flex-col gap-2">
            {shows.map((row) => (
              <li key={row.show}>
                <CardLink asChild>
                  <button
                    type="button"
                    onClick={() =>
                      dispatch({ type: "showChosen", show: row.show })
                    }
                  >
                    <CardLinkBody className="gap-0">
                      <span className="w-full truncate text-sm font-bold">
                        {row.show}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {row.line}
                      </span>
                    </CardLinkBody>
                    <span className="bg-muted shrink-0 rounded-full px-2.5 py-1 text-xs font-bold">
                      {row.standing}
                    </span>
                  </button>
                </CardLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      {others.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
            {shows.length > 0
              ? WORDS.show.own
              : lost
                ? WORDS.start.onThisPhone
                : WORDS.start.others}
          </h3>
          <ul className="flex flex-col gap-2">
            {others.map((other) => (
              <li
                key={other.id}
                className="border-border/60 flex items-center gap-3 rounded-2xl border px-3 py-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">
                    {other.title}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    {WORDS.start.onPhone(other.onPhone)}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`${WORDS.start.open}: ${other.title}`}
                  onClick={() =>
                    dispatch({ type: "projectOpened", project: other.id })
                  }
                >
                  {WORDS.start.open}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <FilePick
        label={project === null ? WORDS.start.openSent : WORDS.start.openNewer}
        hint={
          project === null
            ? WORDS.start.openSentHint
            : WORDS.start.openNewerHint
        }
        problem={state.primerProblem}
        disabled={!isSettled(state.activity)}
        onPick={(file) => dispatch({ type: "primerPicked", file })}
        onDismiss={() => dispatch({ type: "noticeDismissed", what: "problem" })}
      />
      {state.choosing !== null && project !== null && (
        <div
          role="group"
          aria-label={WORDS.start.which(startView(project).title)}
          className="border-border/60 space-y-2.5 rounded-2xl border p-3 text-sm"
        >
          <p>{WORDS.start.which(startView(project).title)}</p>
          <div className="flex flex-col gap-2">
            <Button
              size="sm"
              onClick={() => dispatch({ type: "versionChosen", as: "next" })}
            >
              {WORDS.start.nextVersion(startView(project).title)}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => dispatch({ type: "versionChosen", as: "new" })}
            >
              {WORDS.start.newVideo}
            </Button>
            <Button
              size="sm"
              variant="link"
              onClick={() => dispatch({ type: "versionChosen", as: "cancel" })}
            >
              {WORDS.start.cancel}
            </Button>
          </div>
        </div>
      )}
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
