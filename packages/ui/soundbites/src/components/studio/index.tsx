/**
 * Studio on the phone: a video made in sittings, each screen one task
 * (STUDIO ST4). Start says where things stand and offers the sittings;
 * Record shows one scene at a time, its point in large type, and one button
 * to say it, turned by Previous and Keep and next or by a swipe (the shared
 * pager, GES5); Done for now asks how the sitting went and says where the next
 * one opens.
 *
 * Only renders and forwards taps: what happens and in what order is
 * `lib/studio/machine.ts`; the microphone, the store, `Audio` and the picked
 * file are `lib/studio/runtime.ts`; every word is `lib/studio/words.ts`
 * (docs/monorepo-boundaries.md, "Inside a React package").
 *
 * This file holds the runtime's mount and the one dispatch from screen to
 * component: an exhaustive switch over `StudioScreen` (`lib/studio/state.ts`),
 * so a screen added there fails to compile until it is drawn here. Each
 * screen is its own file beside this one; what two or more share is
 * `parts.tsx`.
 */
import type { JSX } from "react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { assertNever } from "@some-ui/core-utils"
import { Notice, Reading } from "@some-ui/shared"
import { Done } from "@soundbites/components/studio/done"
import { Finish } from "@soundbites/components/studio/finish"
import { History } from "@soundbites/components/studio/history"
import type { StudioProps } from "@soundbites/components/studio/parts"
import { WORDS } from "@soundbites/components/studio/parts"
import { Record } from "@soundbites/components/studio/record"
import { Shape } from "@soundbites/components/studio/shape"
import { Show } from "@soundbites/components/studio/show"
import { Start } from "@soundbites/components/studio/start"
import { TimeSpent } from "@soundbites/components/studio/time-spent"
import { Watch } from "@soundbites/components/studio/watch"
import { phoneStudioPorts } from "@soundbites/lib/phone"
import { createStudio } from "@soundbites/lib/studio/runtime"
import { projectOf } from "@soundbites/lib/studio/selectors"
import { recordView } from "@soundbites/lib/studio/view"

export type {
  StudioCopy,
  StudioProps,
  StudioShare,
} from "@soundbites/components/studio/parts"

export const Studio = ({
  ports,
  share,
  copy,
  newIdea,
  ideas,
  initialProject,
  initialScene,
}: StudioProps): JSX.Element => {
  /* oxlint-disable owner-guard/no-mount-snapshot -- the runtime is created once per mount, as the soundbites page's is */
  const [runtime] = useState(() =>
    createStudio(
      { ...phoneStudioPorts(), ...ports },
      initialProject === undefined
        ? null
        : { video: initialProject, scene: initialScene }
    )
  )
  /* oxlint-enable owner-guard/no-mount-snapshot */
  useEffect(() => runtime.attach(), [runtime])
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  const { dispatch } = runtime
  const { shelf, screen } = state

  if (shelf.kind === "reading") return <Reading>{WORDS.reading}</Reading>
  if (shelf.kind === "unreadable")
    return (
      <Notice
        tone="danger"
        action={{
          label: WORDS.readAgain,
          onClick: () => dispatch({ type: "retryRead" }),
        }}
      >
        {WORDS.unreadable}
      </Notice>
    )
  const project = projectOf(state)
  // Start is also where a screen lands whose video is not on the phone.
  const start = (
    <Start
      state={state}
      project={project}
      dispatch={dispatch}
      share={share}
      newIdea={newIdea}
      ideas={ideas}
    />
  )
  switch (screen.kind) {
    case "start": {
      return start
    }
    case "record": {
      const view = project === null ? null : recordView(project, screen.shot)
      if (view === null) return start
      return <Record state={state} view={view} dispatch={dispatch} />
    }
    case "done": {
      return (
        <Done
          state={state}
          project={project}
          dispatch={dispatch}
          share={share}
        />
      )
    }
    case "shape": {
      if (project === null) return start
      return <Shape screen={screen} project={project} dispatch={dispatch} />
    }
    case "history": {
      if (project === null) return start
      return <History project={project} dispatch={dispatch} />
    }
    case "time": {
      if (project === null) return start
      return (
        <TimeSpent log={screen.log} project={project} dispatch={dispatch} />
      )
    }
    case "watch": {
      if (project === null) return start
      return (
        <Watch
          state={state}
          screen={screen}
          project={project}
          dispatch={dispatch}
        />
      )
    }
    case "finish": {
      if (project === null) return start
      return (
        <Finish
          state={state}
          project={project}
          dispatch={dispatch}
          copy={copy}
        />
      )
    }
    case "show": {
      return <Show state={state} show={screen.show} dispatch={dispatch} />
    }
    default: {
      return assertNever(screen)
    }
  }
}
