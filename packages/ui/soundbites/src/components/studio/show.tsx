/**
 * A show (SHOW SH3): its version, its episodes on this phone, and the
 * changes proposed to it.
 */
import type { JSX } from "react"
import { Button, CardLink } from "@some-ui/shared"
import type { Dispatch } from "@soundbites/components/studio/parts"
import { WORDS } from "@soundbites/components/studio/parts"
import type { StudioState } from "@soundbites/lib/studio/state"
import { showView } from "@soundbites/lib/studio/view"

/** A show (SHOW SH3): its version, and its episodes on this phone. */
export const Show = ({
  state,
  show,
  dispatch,
}: {
  state: StudioState
  show: string
  dispatch: Dispatch
}): JSX.Element | null => {
  const view = showView(
    state.shelf.kind === "read" ? state.shelf.projects : [],
    show
  )
  if (view === null) return null
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="ghost"
        className="self-start"
        onClick={() => dispatch({ type: "quietBack" })}
      >
        {WORDS.show.back}
      </Button>
      <header className="space-y-1">
        <h2 className="text-2xl font-extrabold">{view.show}</h2>
        <p className="text-muted-foreground text-sm">{WORDS.show.intro}</p>
      </header>
      <div className="border-border/60 rounded-2xl border px-4 py-2.5">
        <span className="block text-sm font-bold">{view.version}</span>
        <span className="text-muted-foreground block text-xs">
          {view.plans}
        </span>
      </div>
      <h3 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
        {WORDS.show.episodes}
      </h3>
      <ul className="flex flex-col gap-2">
        {view.episodes.map((episode) => (
          <li key={episode.id}>
            <CardLink asChild>
              <button
                type="button"
                onClick={() =>
                  dispatch({ type: "projectOpened", project: episode.id })
                }
              >
                <span className="min-w-0 flex-1 text-sm font-bold">
                  {episode.period}
                </span>
                <span className="bg-muted shrink-0 rounded-full px-2.5 py-1 text-xs font-bold">
                  {episode.standing}
                </span>
              </button>
            </CardLink>
          </li>
        ))}
      </ul>
      {view.proposed.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
            {WORDS.show.proposed}
          </h3>
          <ul className="flex flex-col gap-2">
            {view.proposed.map((change) => (
              <li
                key={change.id}
                className="border-border/60 rounded-2xl border px-3 py-2"
              >
                <span className="block text-sm">{change.text}</span>
                <span className="text-muted-foreground block text-xs">
                  {change.from}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-muted-foreground text-xs">{WORDS.show.pinned}</p>
    </div>
  )
}
