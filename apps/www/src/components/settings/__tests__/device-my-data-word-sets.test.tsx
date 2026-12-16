/**
 * @vitest-environment jsdom
 *
 * My data's Korean word sets page (MD7, #2496) as the phone draws it, over
 * the phone's real store: each set with when it was added and first opened,
 * newest first, and which home has no copy of yet. Nothing on it changes a
 * set (C2415).
 */
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { WORD_SETS } from "@/lib/my-data/words"
import { DeviceMyDataWordSets } from "@/components/settings/device-my-data-word-sets"

const set = (
  id: string,
  openedAt: string | null,
  more: Readonly<Record<string, string>> = {}
): Record<string, unknown> => ({
  deck: {
    schemaVersion: 1,
    id,
    title: `Set ${id}`,
    words: [{ id: "juda", lemma: "주다", gloss: "give" }],
    lines: [
      {
        id: "give",
        level: 1,
        korean: "주세요.",
        english: "Please give it to me.",
        words: [{ wordId: "juda", surface: "주세요", stemEnd: 1 }],
      },
    ],
  },
  addedAt: "2026-10-01T00:00:00.000Z",
  openedAt,
  ...more,
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe("My data's Korean word sets page", () => {
  it("lists each set newest first, and says home has no copy yet", async () => {
    localStorage.setItem(
      "topik:read-aloud-sets",
      JSON.stringify([
        set("a", "2026-10-02T00:00:00.000Z"),
        set("b", null, { addedAt: "2026-10-03T00:00:00.000Z" }),
      ])
    )
    render(<DeviceMyDataWordSets />)
    expect(await screen.findByText(WORD_SETS.kept(2, 50))).toBeTruthy()
    expect(screen.getByText(WORD_SETS.lead(50))).toBeTruthy()
    const titles = screen
      .getAllByRole("listitem")
      .map((item) => item.firstChild?.textContent)
    expect(titles).toEqual(["Set b", "Set a"])
    expect(screen.getAllByText(WORD_SETS.notHome)).toHaveLength(2)
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("says there are none yet when the phone keeps none", async () => {
    render(<DeviceMyDataWordSets />)
    expect(await screen.findByText(WORD_SETS.none)).toBeTruthy()
    expect(screen.queryByRole("listitem")).toBeNull()
  })
})
