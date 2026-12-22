/** @vitest-environment node */
import type { Playback, Player } from "@some-ui/voice-capture"
import { simulatedPage } from "@some-ui/voice-capture/testing"
import type { ActAnswer, AttentionTake } from "@soundbites/lib/reconcile/model"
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

  describe("Keep on many (C2654)", () => {
    const take = (id: string): AttentionTake => ({
      id,
      of: "rust-round",
      ref: "w46:QM-311",
      recordedAt: "2026-11-10T09:00:00.000Z",
      heard: null,
      verdict: {
        kind: "nothing_said",
        reasons: [],
        rule: "heard-1",
        language: null,
      },
      hearAgain: null,
    })
    const quiet: Player = {
      play: () => ({ stop: vi.fn(), ended: new Promise(() => undefined) }),
    }
    const homeOf = (
      act: ReconcileHome["act"],
      hearAgain: ReconcileHome["hearAgain"] = () => new Promise(() => undefined)
    ): ReconcileHome => ({
      takes: () =>
        Promise.resolve({
          kind: "read",
          page: { takes: [take("a"), take("b"), take("c")], total: 3 },
        }),
      audio: () => Promise.resolve(null),
      act,
      hearAgain,
    })

    it("counts by home's answers, and stops at the first home doesn't take", async () => {
      const answers: Record<string, ActAnswer> = {
        a: "kept",
        b: "notTaken",
        c: "kept",
      }
      const asked: Array<string> = []
      const reconcile = createReconcile({
        home: homeOf((id) => {
          asked.push(id)
          return Promise.resolve(answers[id] ?? "kept")
        }),
        player: quiet,
      })
      const detach = reconcile.attach()
      await settle()
      await expect(
        reconcile.keepMany(["a", "b", "c"], () => true)
      ).resolves.toBe(1)
      expect(asked).toEqual(["a", "b"])
      // What home didn't take is said; the take stays.
      expect(reconcile.getSnapshot().said).toEqual({
        kind: "notTaken",
        id: "b",
      })
      detach()
    })

    it("asks nothing, and fails, while another act or ask is out", async () => {
      const act = vi.fn(() => new Promise<ActAnswer>(() => undefined))
      const reconcile = createReconcile({ home: homeOf(act), player: quiet })
      const detach = reconcile.attach()
      await settle()
      reconcile.dispatch({ type: "act", id: "a", act: "again" })
      await expect(reconcile.keepMany(["b"], () => true)).rejects.toThrow()
      expect(act).toHaveBeenCalledTimes(1)
      detach()
      const asking = createReconcile({
        home: {
          ...homeOf(act),
          takes: () =>
            Promise.resolve({
              kind: "read",
              page: {
                takes: [
                  {
                    ...take("a"),
                    hearAgain: { open: true, hearing: false, askAgainAt: null },
                  },
                  take("b"),
                ],
                total: 2,
              },
            }),
        },
        player: quiet,
      })
      const off = asking.attach()
      await settle()
      asking.dispatch({ type: "hearAgain", id: "a" })
      expect(asking.getSnapshot().hearAgain.asking).toBe("a")
      await expect(asking.keepMany(["b"], () => true)).rejects.toThrow()
      expect(act).toHaveBeenCalledTimes(1)
      off()
    })

    it("ends after the take in hand once it is stopped, counting it", async () => {
      const asked: Array<string> = []
      let goes = true
      const reconcile = createReconcile({
        home: homeOf((id) => {
          asked.push(id)
          goes = false
          return Promise.resolve<ActAnswer>("kept")
        }),
        player: quiet,
      })
      const detach = reconcile.attach()
      await settle()
      await expect(reconcile.keepMany(["a", "b"], () => goes)).resolves.toBe(1)
      expect(asked).toEqual(["a"])
      detach()
    })

    it("ends, not fails, when home refuses the take in hand after a stop, and the page says why", async () => {
      let goes = true
      const reconcile = createReconcile({
        home: homeOf(() => {
          goes = false
          return Promise.resolve<ActAnswer>("notTaken")
        }),
        player: quiet,
      })
      const detach = reconcile.attach()
      await settle()
      await expect(reconcile.keepMany(["a", "b"], () => goes)).resolves.toBe(0)
      expect(reconcile.getSnapshot().said).toEqual({
        kind: "notTaken",
        id: "a",
      })
      detach()
    })

    it("fails when home keeps none, and the page says why", async () => {
      const reconcile = createReconcile({
        home: homeOf(() => Promise.resolve<ActAnswer>("busy")),
        player: quiet,
      })
      const detach = reconcile.attach()
      await settle()
      await expect(reconcile.keepMany(["a", "b"], () => true)).rejects.toThrow()
      expect(reconcile.getSnapshot().said).toEqual({ kind: "busy", id: "a" })
      detach()
    })

    it("ends once the screen is left while an answer is out", async () => {
      const reconcile = createReconcile({
        home: homeOf(() => new Promise<ActAnswer>(() => undefined)),
        player: quiet,
      })
      const detach = reconcile.attach()
      await settle()
      const run = reconcile.keepMany(["a", "b"], () => true)
      await settle()
      detach()
      await expect(run).resolves.toBe(0)
    })
  })
})
