/**
 * @vitest-environment jsdom
 *
 * Remove on the kept list: where the shelf says a removal goes further than
 * this device (`removal`), it is asked first in those words, and only a yes
 * removes; where it doesn't, a tap removes, as before.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { KeptShelf } from "."
import type { ShelfPort } from "../../../lib/shelf"

const WORDS = {
  noun: "lesson",
  source: "a lesson you pasted",
  unreadable: "it no longer reads as a lesson",
  replayFrom: "Write your own drama",
}

const shelfOf = (removal?: ShelfPort["removal"]): ShelfPort => ({
  list: () =>
    Promise.resolve({
      items: [
        { key: "cafe", contentHash: "h", savedAt: "2026-12-23T09:00:00.000Z" },
      ],
      cap: 20,
    }),
  read: () => Promise.resolve({}),
  keep: () => Promise.reject(new Error("not here")),
  remove: vi.fn(() => Promise.resolve()),
  ...(removal === undefined ? {} : { removal }),
})

afterEach(cleanup)

it("asks before a removal that goes everywhere, and removes only on a yes", async () => {
  const shelf = shelfOf((key) => `${key} goes from every phone.`)
  render(<KeptShelf shelf={shelf} words={WORDS} />)
  fireEvent.click(await screen.findByRole("button", { name: "Remove cafe" }))
  expect(screen.getByText("cafe goes from every phone.")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Keep it" }))
  expect(shelf.remove).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Remove cafe" }))
  fireEvent.click(screen.getByRole("button", { name: "Remove it everywhere" }))
  expect(shelf.remove).toHaveBeenCalledWith("cafe", "h")
})

it("removes at a tap where it goes from here alone", async () => {
  const shelf = shelfOf(() => null)
  render(<KeptShelf shelf={shelf} words={WORDS} />)
  fireEvent.click(await screen.findByRole("button", { name: "Remove cafe" }))
  expect(shelf.remove).toHaveBeenCalledWith("cafe", "h")
})

it("removes only the row that was tapped, and says so where it changed while asking", async () => {
  let hash = "h"
  let changed = (): void => undefined
  const shelf: ShelfPort = {
    ...shelfOf((key) => `${key} goes from every phone.`),
    list: () =>
      Promise.resolve({
        items: [{ key: "cafe", contentHash: hash, savedAt: "2026-12-23" }],
        cap: 20,
      }),
    subscribe: (listener) => {
      changed = listener
      return (): void => undefined
    },
    remove: vi.fn(() =>
      Promise.reject(Object.assign(new Error("not it"), { reason: "changed" }))
    ),
  }
  render(<KeptShelf shelf={shelf} words={WORDS} />)
  fireEvent.click(await screen.findByRole("button", { name: "Remove cafe" }))
  // The other phone's item takes the name while the sheet is open.
  hash = "another"
  await act(async () => {
    changed()
    await Promise.resolve()
  })
  fireEvent.click(screen.getByRole("button", { name: "Remove it everywhere" }))
  expect(shelf.remove).toHaveBeenCalledWith("cafe", "h")
  expect(await screen.findByText(/cafe has changed since/)).toBeTruthy()
})

it("says how many more wait, and nothing where none do", async () => {
  const shelf = shelfOf()
  render(<KeptShelf shelf={shelf} words={WORDS} />)
  expect(await screen.findByText("1 / 20")).toBeTruthy()
  cleanup()
  const full: ShelfPort = {
    ...shelf,
    list: async () => ({ ...(await shelf.list()), waiting: 3 }),
  }
  render(<KeptShelf shelf={full} words={WORDS} />)
  expect(await screen.findByText("1 / 20, 3 more waiting")).toBeTruthy()
  cleanup()
  // Listed past what it holds at most, they wait all the same.
  const over: ShelfPort = {
    ...full,
    list: () =>
      Promise.resolve({
        items: Array.from({ length: 38 }, (_, i) => ({
          key: `k${String(i)}`,
          contentHash: "h",
          savedAt: "2026-12-23T09:00:00.000Z",
        })),
        cap: 20,
        waiting: 2,
      }),
  }
  render(<KeptShelf shelf={over} words={WORDS} />)
  expect(await screen.findByText("20 / 20, 20 more waiting")).toBeTruthy()
})
