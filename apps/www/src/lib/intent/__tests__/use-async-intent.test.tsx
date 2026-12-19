/**
 * @vitest-environment jsdom
 */

import type { Intent } from "@some-ui/intent-kit"
import { matchIntent } from "@some-ui/intent-kit"
import { act, renderHook, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { useReportShownFailure } from "@/lib/intent/report"
import { useAsyncIntent } from "@/lib/intent/use-async-intent"

vi.mock(import("@/lib/intent/report"), async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    useReportShownFailure: vi.fn(actual.useReportShownFailure),
  }
})

/** Reads the current state through the sealed accessor, the same way a
 * real consumer would - never `.state.status` directly. */
function summarize<T>(state: Intent<T>): string {
  return matchIntent(state, {
    idle: () => "idle",
    working: () => "working",
    succeeded: (value) => `succeeded:${JSON.stringify(value)}`,
    failed: (error) => `failed:${error.kind}`,
  })
}

describe("useAsyncIntent", () => {
  it("starts idle, and the sequence idle -> working -> succeeded matches the wrapped promise", async () => {
    let resolveFn: ((value: string) => void) | undefined
    const fn = vi.fn(
      (input: string) =>
        new Promise<string>((resolve) => {
          resolveFn = (): void => {
            resolve(`done:${input}`)
          }
        })
    )

    const { result } = renderHook(() =>
      useAsyncIntent(fn, { presentation: "interactive" })
    )

    expect(summarize(result.current.state)).toBe("idle")

    act(() => {
      result.current.start("a")
    })

    await waitFor(() => {
      expect(summarize(result.current.state)).toBe("working")
    })

    act(() => {
      resolveFn?.("a")
    })

    await waitFor(() => {
      expect(summarize(result.current.state)).toBe('succeeded:"done:a"')
    })

    expect(fn.mock.calls).toHaveLength(1)
    expect(fn.mock.calls[0]?.[0]).toBe("a")
  })

  it("maps a rejected promise to a failed intent carrying a working retry", async () => {
    const fn = vi
      .fn<(input: string) => Promise<string>>()
      .mockRejectedValue(new Error("boom"))

    const { result } = renderHook(() =>
      useAsyncIntent(fn, { presentation: "interactive" })
    )

    act(() => {
      result.current.start("a")
    })

    await waitFor(() => {
      expect(summarize(result.current.state)).toBe("failed:unknown")
    })

    fn.mockClear()
    fn.mockResolvedValueOnce("recovered")

    matchIntent(result.current.state, {
      idle: () => undefined,
      working: () => undefined,
      succeeded: () => undefined,
      failed: (_error, retry) => {
        act(() => {
          retry()
        })
      },
    })

    // retry() re-ran with the original variables ("a"), not something
    // re-derived or lost.
    await waitFor(() => {
      expect(fn.mock.calls).toHaveLength(1)
    })
    expect(fn.mock.calls[0]?.[0]).toBe("a")
    await waitFor(() => {
      expect(summarize(result.current.state)).toBe('succeeded:"recovered"')
    })
  })

  it("never rejects even when fn never throws - a resolving fn that returns void still reaches succeeded", async () => {
    // As in study-nudge-section.tsx, every branch resolves, so `failed` is
    // only a backstop.
    // oxlint-disable-next-line typescript/require-await -- fn's contract is Promise<void>; async is the plainest way to satisfy it for a stub with nothing to actually await.
    const fn = vi.fn(async (_enabled: boolean) => undefined)

    const { result } = renderHook(() =>
      useAsyncIntent(fn, { presentation: "interactive" })
    )

    act(() => {
      result.current.start(true)
    })

    await waitFor(() => {
      expect(summarize(result.current.state)).toBe("succeeded:undefined")
    })
  })

  it("thundering-herd guard: two start() calls in the same burst dispatch only once", async () => {
    // oxlint-disable-next-line typescript/require-await -- fn's contract is Promise<string>; async is the plainest way to satisfy it for a stub with nothing to actually await.
    const fn = vi.fn(async (input: string) => `done:${input}`)

    const { result } = renderHook(() =>
      useAsyncIntent(fn, { presentation: "interactive" })
    )

    // A fast double-click: this primitive keeps its own guard, separate
    // from `useIntent`'s.
    act(() => {
      result.current.start("a")
      result.current.start("a")
    })

    await waitFor(() => {
      expect(summarize(result.current.state)).toBe('succeeded:"done:a"')
    })

    expect(fn.mock.calls).toHaveLength(1)
  })

  it("thundering-herd guard: retry() during an in-flight retry does not double-dispatch", async () => {
    let resolveFn: ((value: string) => void) | undefined
    const fn = vi
      .fn<(input: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockImplementation(
        (input: string) =>
          new Promise<string>((resolve) => {
            resolveFn = (): void => {
              resolve(`done:${input}`)
            }
          })
      )

    const { result } = renderHook(() =>
      useAsyncIntent(fn, { presentation: "interactive" })
    )

    act(() => {
      result.current.start("a")
    })
    await waitFor(() => {
      expect(summarize(result.current.state)).toBe("failed:unknown")
    })

    matchIntent(result.current.state, {
      idle: () => undefined,
      working: () => undefined,
      succeeded: () => undefined,
      failed: (_error, retry) => {
        act(() => {
          retry()
          retry()
        })
      },
    })

    await waitFor(() => {
      expect(summarize(result.current.state)).toBe("working")
    })

    act(() => {
      resolveFn?.("a")
    })
    await waitFor(() => {
      expect(summarize(result.current.state)).toBe('succeeded:"done:a"')
    })

    // One dispatch from start(), exactly one from the retry burst.
    expect(fn.mock.calls).toHaveLength(2)
  })

  it("reset() returns a succeeded intent to idle", async () => {
    // oxlint-disable-next-line typescript/require-await -- fn's contract is Promise<string>; async is the plainest way to satisfy it for a stub with nothing to actually await.
    const fn = vi.fn(async (_input: string) => "done")

    const { result } = renderHook(() =>
      useAsyncIntent(fn, { presentation: "interactive" })
    )

    act(() => {
      result.current.start("x")
    })
    await waitFor(() => {
      expect(summarize(result.current.state)).toBe('succeeded:"done"')
    })

    act(() => {
      result.current.reset()
    })
    await waitFor(() => {
      expect(summarize(result.current.state)).toBe("idle")
    })
  })

  it("start() always reads the latest closure, not the one captured on the first render", async () => {
    // `fn` must not be captured once (study-nudge-section.tsx's changing
    // `onChange`/`preferences`): the ref is kept current by an effect.
    let latest = "first"
    // oxlint-disable-next-line typescript/require-await -- fn's contract is Promise<string>; async is the plainest way to satisfy it for a stub with nothing to actually await.
    const fn = vi.fn(async (_variables: undefined) => latest)

    const { result, rerender } = renderHook(() =>
      useAsyncIntent(fn, { presentation: "interactive" })
    )

    latest = "second"
    rerender()

    act(() => {
      result.current.start(undefined)
    })

    await waitFor(() => {
      expect(summarize(result.current.state)).toBe('succeeded:"second"')
    })
  })

  describe("letGo (C2456)", () => {
    /** A call held open until the test settles it, and the signal it got. */
    function held(): {
      fn: (input: string, signal: AbortSignal) => Promise<string>
      signals: Array<AbortSignal>
      settle: Array<{
        ok: (value: string) => void
        fail: (error: unknown) => void
      }>
    } {
      const signals: Array<AbortSignal> = []
      const settle: Array<{
        ok: (value: string) => void
        fail: (error: unknown) => void
      }> = []
      return {
        signals,
        settle,
        fn: (_input, signal) =>
          new Promise<string>((ok, fail) => {
            signals.push(signal)
            settle.push({ ok, fail })
          }),
      }
    }

    it("aborts the call's signal and returns to idle at once", () => {
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.start("a")
      })
      expect(summarize(result.current.state)).toBe("working")
      expect(call.signals[0]?.aborted).toBe(false)
      act(() => {
        result.current.letGo()
      })
      expect(summarize(result.current.state)).toBe("idle")
      expect(call.signals[0]?.aborted).toBe(true)
    })

    it("drops a success that lands after letting go", async () => {
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.start("a")
      })
      act(() => {
        result.current.letGo()
      })
      await act(async () => {
        call.settle[0]?.ok("late")
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe("idle")
    })

    it("never shows or reports a failure that lands after letting go", async () => {
      vi.mocked(useReportShownFailure).mockClear()
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.start("a")
      })
      act(() => {
        result.current.letGo()
      })
      await act(async () => {
        call.settle[0]?.fail(new Error("late"))
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe("idle")
      expect(
        vi
          .mocked(useReportShownFailure)
          .mock.calls.some(([failure]) => failure !== null)
      ).toBe(false)
    })

    it("lets a new tap start at once, and the abandoned call's late result never lands over it", async () => {
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.start("a")
      })
      act(() => {
        result.current.letGo()
      })
      act(() => {
        result.current.start("b")
      })
      expect(call.settle).toHaveLength(2)
      await act(async () => {
        call.settle[0]?.fail(new Error("late"))
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe("working")
      await act(async () => {
        call.settle[1]?.ok("b")
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe('succeeded:"b"')
    })

    it("does nothing when nothing is under way", async () => {
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.letGo()
      })
      expect(summarize(result.current.state)).toBe("idle")
      act(() => {
        result.current.start("a")
      })
      await act(async () => {
        call.settle[0]?.ok("a")
        await Promise.resolve()
      })
      act(() => {
        result.current.letGo()
      })
      expect(summarize(result.current.state)).toBe('succeeded:"a"')
    })
  })

  describe("reset (IR2, #4041)", () => {
    /** A call held open until the test settles it, and the signal it got. */
    function held(): {
      fn: (input: string, signal: AbortSignal) => Promise<string>
      signals: Array<AbortSignal>
      settle: Array<{
        ok: (value: string) => void
        fail: (error: unknown) => void
      }>
    } {
      const signals: Array<AbortSignal> = []
      const settle: Array<{
        ok: (value: string) => void
        fail: (error: unknown) => void
      }> = []
      return {
        signals,
        settle,
        fn: (_input, signal) =>
          new Promise<string>((ok, fail) => {
            signals.push(signal)
            settle.push({ ok, fail })
          }),
      }
    }

    it("mid-call: back to idle, the call's signal aborted, and its late success dropped", async () => {
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.start("a")
      })
      act(() => {
        result.current.reset()
      })
      expect(summarize(result.current.state)).toBe("idle")
      expect(call.signals[0]?.aborted).toBe(true)
      await act(async () => {
        call.settle[0]?.ok("late")
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe("idle")
    })

    it("mid-call: a late failure is never shown or reported", async () => {
      vi.mocked(useReportShownFailure).mockClear()
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.start("a")
      })
      act(() => {
        result.current.reset()
      })
      await act(async () => {
        call.settle[0]?.fail(new Error("late"))
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe("idle")
      expect(
        vi
          .mocked(useReportShownFailure)
          .mock.calls.some(([failure]) => failure !== null)
      ).toBe(false)
    })

    it("mid-call, then a new start: the old result never lands over the new call, nor frees its guard", async () => {
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.start("a")
      })
      act(() => {
        result.current.reset()
      })
      act(() => {
        result.current.start("b")
      })
      await act(async () => {
        call.settle[0]?.ok("old")
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe("working")
      // The guard still holds the new call: a second tap starts nothing.
      act(() => {
        result.current.start("c")
      })
      expect(call.settle).toHaveLength(2)
      await act(async () => {
        call.settle[1]?.ok("b")
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe('succeeded:"b"')
    })

    it("after the call settled: only back to idle, and a later call is untouched", async () => {
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.start("a")
      })
      await act(async () => {
        call.settle[0]?.ok("a")
        await Promise.resolve()
      })
      act(() => {
        result.current.reset()
      })
      expect(summarize(result.current.state)).toBe("idle")
      expect(call.signals[0]?.aborted).toBe(false)
      act(() => {
        result.current.start("b")
      })
      await act(async () => {
        call.settle[1]?.ok("b")
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe('succeeded:"b"')
    })

    it("ends the call once whatever mix of reset and letGo, twice included, and a later call is untouched", async () => {
      const mixes: ReadonlyArray<ReadonlyArray<"reset" | "letGo">> = [
        ["reset", "reset"],
        ["letGo", "letGo"],
        ["letGo", "reset"],
        ["reset", "letGo"],
      ]
      for (const mix of mixes) {
        const call = held()
        const { result, unmount } = renderHook(() =>
          useAsyncIntent(call.fn, { presentation: "interactive" })
        )
        act(() => {
          result.current.start("a")
        })
        for (const end of mix) {
          act(() => {
            result.current[end]()
          })
          // Whichever came first ended the call on its own.
          expect(call.signals[0]?.aborted).toBe(true)
        }
        expect(summarize(result.current.state)).toBe("idle")
        expect(call.signals[0]?.aborted).toBe(true)
        act(() => {
          result.current.start("b")
        })
        await act(async () => {
          call.settle[0]?.ok("old")
          await Promise.resolve()
        })
        expect(summarize(result.current.state)).toBe("working")
        await act(async () => {
          call.settle[1]?.ok("b")
          await Promise.resolve()
        })
        expect(summarize(result.current.state)).toBe('succeeded:"b"')
        unmount()
      }
    })

    it("mid-retry: the retried call is ended as a first one is", async () => {
      const call = held()
      const { result } = renderHook(() =>
        useAsyncIntent(call.fn, { presentation: "interactive" })
      )
      act(() => {
        result.current.start("a")
      })
      await act(async () => {
        call.settle[0]?.fail(new Error("first"))
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe("failed:unknown")
      act(() => {
        matchIntent(result.current.state, {
          idle: () => undefined,
          working: () => undefined,
          succeeded: () => undefined,
          failed: (_error, retry) => {
            retry()
          },
        })
      })
      expect(summarize(result.current.state)).toBe("working")
      act(() => {
        result.current.reset()
      })
      expect(call.signals[1]?.aborted).toBe(true)
      await act(async () => {
        call.settle[1]?.fail(new Error("late"))
        await Promise.resolve()
      })
      expect(summarize(result.current.state)).toBe("idle")
    })
  })
})
