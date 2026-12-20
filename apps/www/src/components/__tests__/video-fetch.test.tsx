/**
 * @vitest-environment jsdom
 *
 * A video coming to the phone says how far it has got over the screen, with
 * Not now that stops it (WT1, #3972's row 14); otherwise Watch, and why the
 * last one failed.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { VIDEOS_WORDS as WORDS } from "@/lib/call-videos/words"
import { VideoFetch } from "@/components/video-fetch"

afterEach(() => {
  cleanup()
})

describe("VideoFetch", () => {
  it("says how far it has got, with Not now that stops it", () => {
    const onStop = vi.fn()
    render(
      <VideoFetch
        fetch={{ kind: "fetching", done: 50, total: 100 }}
        bytes={100}
        onWatch={vi.fn()}
        onStop={onStop}
      />
    )
    expect(screen.getByRole("status").textContent).toContain(
      WORDS.bringing(50, 100)
    )
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(onStop).toHaveBeenCalledOnce()
  })

  it("names which video, where several can come at once", () => {
    render(
      <VideoFetch
        fetch={{ kind: "fetching", done: 1, total: 4 }}
        bytes={4}
        onWatch={vi.fn()}
        onStop={vi.fn()}
        name="The call, 30 October"
      />
    )
    expect(screen.getByRole("status").textContent).toContain(
      "The call, 30 October: bringing it to the phone, 25%"
    )
  })

  it("offers Watch once stopped, with no wait said", () => {
    const onWatch = vi.fn()
    render(
      <VideoFetch
        fetch={undefined}
        bytes={100}
        onWatch={onWatch}
        onStop={vi.fn()}
      />
    )
    expect(screen.queryByRole("status")).toBeNull()
    fireEvent.click(
      screen.getByRole("button", { name: new RegExp(WORDS.watch) })
    )
    expect(onWatch).toHaveBeenCalledOnce()
  })
})
