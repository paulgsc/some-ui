/**
 * @vitest-environment jsdom
 *
 * Video notes' download says its wait with a way out (WT1, C2459), and a let
 * go in the screen's words: nothing went, or the zip may have gone.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { VIDEO_NOTES_WORDS as WORDS } from "@/lib/episode-feedback/video-notes"
import { SHARE_WAIT_WORDS } from "@/lib/share-intent"
import { SendingNotice } from "@/components/studio/video-notes-sending"

afterEach(() => {
  cleanup()
})

describe("SendingNotice", () => {
  it("says the zip is being made, with Not now that lets the download go", () => {
    const letGo = vi.fn()
    render(
      <SendingNotice
        sending={{ kind: "making", sheetOpened: false, behind: false }}
        letGo={letGo}
      />
    )
    expect(screen.getByRole("status").textContent).toContain(
      WORDS.sending.making
    )
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(letGo).toHaveBeenCalledOnce()
  })

  it("says it waits for an earlier share sheet to close, when it does (SHR1)", () => {
    render(
      <SendingNotice
        sending={{ kind: "making", sheetOpened: false, behind: true }}
        letGo={vi.fn()}
      />
    )
    expect(screen.getByRole("status").textContent).toContain(
      SHARE_WAIT_WORDS.behind
    )
  })

  it("says a let go in the screen's words, by whether the sheet had opened", () => {
    const { rerender } = render(
      <SendingNotice
        sending={{ kind: "letGo", mayHaveGone: false }}
        letGo={vi.fn()}
      />
    )
    expect(screen.getByText(WORDS.sending.letGo)).toBeTruthy()
    rerender(
      <SendingNotice
        sending={{ kind: "letGo", mayHaveGone: true }}
        letGo={vi.fn()}
      />
    )
    expect(screen.getByText(WORDS.sending.mayHaveGone)).toBeTruthy()
  })
})
