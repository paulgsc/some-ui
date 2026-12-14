/** Wires the same gesture and settle loop to both landing decks. */
import type { Deck, PagerState, Turn } from "@some-ui/shared"
import { createPager, offsetOf } from "@some-ui/shared"

import type { DeckEvent, DeckView } from "./deck.ts"
import { restAt, step, viewOf } from "./deck.ts"

const ROUND: Deck = {
  orientation: "horizontal",
  canPrev: true,
  canNext: true,
  held: false,
}

type DeckOptions = {
  readonly count: number
  readonly from?: number
  readonly keyTargets?: ReadonlyArray<HTMLElement>
  readonly draw: (view: DeckView, atRest: boolean) => void
  readonly landed: (at: number) => void
}

type DeckController = {
  readonly goTo: (at: number) => void
  readonly dispose: (settle?: boolean) => void
}

export function mountDeckController(
  surface: HTMLElement,
  options: DeckOptions
): DeckController {
  const view = surface.ownerDocument.defaultView
  if (view === null) return { goTo: () => undefined, dispose: () => undefined }
  const motion = view.matchMedia("(prefers-reduced-motion: reduce)")
  const { count, draw, landed } = options
  const keyTargets = [surface, ...(options.keyTargets ?? [])]
  let state = restAt(Math.max(0, Math.min(options.from ?? 0, count - 1)))
  let frame = 0
  const now = (): number => view.performance.now()
  const render = (at: number): void =>
    draw(viewOf(state, count, at), state.kind === "rest")
  const run = (event: DeckEvent): void => {
    const [next, effects] = step(state, event, count, !motion.matches)
    state = next
    render(event.type === "frame" ? event.now : now())
    for (const effect of effects) landed(effect.at)
    if (state.kind === "settle" && frame === 0)
      frame = view.requestAnimationFrame((at) => {
        frame = 0
        run({ type: "frame", now: at })
      })
  }
  const turn = (to: Turn): void => run({ type: "turn", to, now: now() })
  const pager = createPager({ deck: () => ROUND, page: turn })
  let was: PagerState["kind"] = "idle"
  const unsubscribe = pager.subscribe(() => {
    const current = pager.getState()
    if (current.kind === "tracking" && was !== "tracking")
      run({ type: "touch" })
    if (current.kind === "dragging")
      run({
        type: "drag",
        progress: offsetOf(current, ROUND) / (surface.clientWidth || 1),
      })
    if (current.kind === "idle" || current.kind === "passed")
      run({ type: "release", now: now() })
    was = current.kind
  })
  const motionChanged = (): void => {
    if (!motion.matches) return
    if (state.kind === "drag") {
      state = restAt(state.at)
      render(now())
    } else run({ type: "touch" })
  }
  const key = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
    event.preventDefault()
    turn(event.key === "ArrowRight" ? "next" : "prev")
  }
  const touchAction = surface.style.touchAction
  const detach = pager.attach(surface, "horizontal")
  surface.style.touchAction = "pan-y pinch-zoom"
  motion.addEventListener("change", motionChanged)
  for (const target of keyTargets) target.addEventListener("keydown", key)
  render(now())
  return {
    goTo: (at) => run({ type: "goto", at }),
    dispose: (settle = false): void => {
      if (settle) run({ type: "touch" })
      unsubscribe()
      detach()
      motion.removeEventListener("change", motionChanged)
      for (const target of keyTargets)
        target.removeEventListener("keydown", key)
      view.cancelAnimationFrame(frame)
      surface.style.touchAction = touchAction
    },
  }
}
