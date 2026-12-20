import { readWhileShown } from "@voice-capture/lib/page"
import { simulatedPage } from "@voice-capture/lib/pattern-testing"
import { describe, expect, it, vi } from "vitest"

/** A read the test answers when it says. */
function pending(): {
  read: Promise<string>
  answer: (value: string) => void
  fail: () => void
} {
  let answer: (value: string) => void = () => undefined
  let fail: () => void = () => undefined
  const read = new Promise<string>((resolve, reject) => {
    answer = resolve
    fail = (): void => reject(new Error("unread"))
  })
  return { read, answer, fail }
}

describe("readWhileShown (VC4)", () => {
  it("leaves once when the page is hidden before the read answers, and watches no more", async () => {
    const page = simulatedPage()
    const left = vi.fn()
    const { read, answer } = pending()
    void readWhileShown(read, left, page.watch)
    expect(page.watchers()).toBe(1)
    page.hide()
    expect(left).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(left).toHaveBeenCalledTimes(1)
    expect(page.watchers()).toBe(0)
    page.show()
    page.hide()
    answer("audio")
    await read
    await Promise.resolve()
    expect(left).toHaveBeenCalledTimes(1)
  })

  it("leaves nothing once the read answered, or failed, before the page was hidden", async () => {
    for (const settle of ["answer", "fail"] as const) {
      const page = simulatedPage()
      const left = vi.fn()
      const { read, answer, fail } = pending()
      const watched = readWhileShown(read, left, page.watch)
      if (settle === "answer") answer("audio")
      else fail()
      await watched.catch(() => undefined)
      expect(page.watchers()).toBe(0)
      page.hide()
      await Promise.resolve()
      expect(left).not.toHaveBeenCalled()
    }
  })

  it("leaves nothing when an answered read is followed by a hidden page", async () => {
    const page = simulatedPage()
    const left = vi.fn()
    const read = Promise.resolve("audio")
    void readWhileShown(read, left, page.watch)
    await read
    page.hide()
    await Promise.resolve()
    expect(left).not.toHaveBeenCalled()
  })

  it("leaves once, and watches no more, when the page was already hidden as the read began", async () => {
    const page = simulatedPage(true)
    const left = vi.fn()
    const { read, answer } = pending()
    void readWhileShown(read, left, page.watch)
    expect(left).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(left).toHaveBeenCalledTimes(1)
    expect(page.watchers()).toBe(0)
    answer("audio")
    await read
    expect(left).toHaveBeenCalledTimes(1)
  })

  it("leaves nothing when the read answers and the page hides in the same tick", async () => {
    const page = simulatedPage()
    const left = vi.fn()
    const { read, answer } = pending()
    void readWhileShown(read, left, page.watch)
    answer("audio")
    page.hide()
    await read
    await Promise.resolve()
    expect(left).not.toHaveBeenCalled()
    expect(page.watchers()).toBe(0)
  })

  it("hands back the read itself", async () => {
    const read = Promise.resolve("audio")
    expect(readWhileShown(read, () => undefined, simulatedPage().watch)).toBe(
      read
    )
    await read
  })
})
