/** @vitest-environment node */
import type { Playback, Player } from "@some-ui/voice-capture"
import { simulatedPage } from "@some-ui/voice-capture/testing"
import type { ReconcileHome } from "@soundbites/lib/reconcile/runtime"
import { createReconcile } from "@soundbites/lib/reconcile/runtime"
import { describe, expect, it, vi } from "vitest"

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

describe("Needs your attention's runtime", () => {
  it("plays nothing on return when the page was hidden while a take's audio was read (VC4, #3283)", async () => {
    let answer: (audio: Blob | null) => void = () => undefined
    const home: ReconcileHome = {
      takes: () =>
        Promise.resolve({ kind: "read", page: { takes: [], total: 0 } }),
      audio: () =>
        new Promise<Blob | null>((resolve) => {
          answer = resolve
        }),
      act: () => new Promise(() => undefined),
      hearAgain: () => new Promise(() => undefined),
    }
    const play = vi.fn((): Playback => ({
      stop: vi.fn(),
      ended: new Promise(() => undefined),
    }))
    const player: Player = { play }
    const shown = simulatedPage()
    const reconcile = createReconcile({ home, player, page: shown.watch })
    const detach = reconcile.attach()
    await settle()
    reconcile.dispatch({ type: "play", id: "a" })
    expect(reconcile.getSnapshot().playback).toMatchObject({ id: "a" })
    expect(shown.watchers()).toBe(1)
    shown.hide()
    shown.show()
    await settle()
    answer(new Blob(["take"]))
    await settle()
    expect(play).not.toHaveBeenCalled()
    expect(reconcile.getSnapshot().playback).toEqual({ kind: "quiet" })
    expect(shown.watchers()).toBe(0)
    detach()
  })
})
