/**
 * @vitest-environment jsdom
 *
 * C2459: a share let go of says the files may have gone only once its sheet
 * had opened, and a sheet a let-go run opens late never speaks for a newer
 * run.
 */
import { act, render, renderHook, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { MACHINERY, strings } from "@/lib/home-link/__tests__/machinery"
import type { ShareWait } from "@/lib/share-files"
import { SHARE_WAIT_WORDS, useShareIntent } from "@/lib/share-intent"

/** A share held open, and the waits its runs were handed. */
function held(): {
  share: (_: undefined, wait: ShareWait) => Promise<string>
  waits: Array<ShareWait>
} {
  const waits: Array<ShareWait> = []
  return {
    waits,
    share: (_, wait): Promise<string> => {
      waits.push(wait)
      return new Promise<string>(() => undefined)
    },
  }
}

const saysMayHaveGone = (said: React.ReactNode): boolean => {
  if (said === null) return false
  const { unmount } = render(<>{said}</>)
  const found = screen.queryByText(SHARE_WAIT_WORDS.mayHaveGone) !== null
  unmount()
  return found
}

describe("SHARE_WAIT_WORDS", () => {
  it("says the wait in the person's terms", () => {
    for (const words of strings(SHARE_WAIT_WORDS)) {
      expect(words).not.toMatch(MACHINERY)
    }
  })
})

describe("useShareIntent", () => {
  it("let go before the sheet opened: back to idle, aborted, and nothing said", () => {
    const run = held()
    const { result } = renderHook(() => useShareIntent(run.share))
    act(() => {
      result.current.start(undefined)
    })
    act(() => {
      result.current.letGo()
    })
    expect(result.current.state.status).toBe("idle")
    expect(run.waits[0]?.signal.aborted).toBe(true)
    expect(saysMayHaveGone(result.current.said)).toBe(false)
  })

  it("says it waits for an earlier sheet to close while behind one, then its own words once its sheet opens (SHR1)", () => {
    const run = held()
    const { result } = renderHook(() => useShareIntent(run.share))
    act(() => {
      result.current.start(undefined)
    })
    expect(result.current.waitingSaid("Sharing...")).toBe("Sharing...")
    act(() => {
      run.waits[0]?.onBehind?.()
    })
    expect(result.current.waitingSaid("Sharing...")).toBe(
      SHARE_WAIT_WORDS.behind
    )
    act(() => {
      run.waits[0]?.onSheet()
    })
    expect(result.current.waitingSaid("Sharing...")).toBe("Sharing...")
  })

  it("let go once the sheet opened: says the files may have gone, until the next share", () => {
    const run = held()
    const { result } = renderHook(() => useShareIntent(run.share))
    act(() => {
      result.current.start(undefined)
    })
    act(() => {
      run.waits[0]?.onSheet()
    })
    act(() => {
      result.current.letGo()
    })
    expect(saysMayHaveGone(result.current.said)).toBe(true)
    act(() => {
      result.current.start(undefined)
    })
    expect(saysMayHaveGone(result.current.said)).toBe(false)
  })

  it("a sheet an abandoned run opens late never speaks for the newer run", () => {
    const run = held()
    const { result } = renderHook(() => useShareIntent(run.share))
    act(() => {
      result.current.start(undefined)
    })
    act(() => {
      result.current.letGo()
    })
    act(() => {
      result.current.start(undefined)
    })
    act(() => {
      run.waits[0]?.onSheet()
    })
    act(() => {
      result.current.letGo()
    })
    expect(saysMayHaveGone(result.current.said)).toBe(false)
  })
})
