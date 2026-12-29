import { StrictMode } from "react"
import { TAKE_ENDING_WORDS } from "@some-ui/voice-capture"
import { SPEAKING } from "@some-ui/voice-capture/testing"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { ShopScreen } from "@topik/components/topik/handheld/shop"
import { lensTakes } from "@topik/lib/topik/adapter/lens-takes/__tests__/takes"
import type { ShopPort } from "@topik/lib/topik/shop/runtime"
import { SHOP_WORDS } from "@topik/lib/topik/shop/words"
import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const type = (words: string): void => {
  fireEvent.change(screen.getByRole("textbox", { name: SHOP_WORDS.field }), {
    target: { value: words },
  })
  fireEvent.click(screen.getByRole("button", { name: SHOP_WORDS.find }))
}

describe("the shop", () => {
  it("shows the phrases a hunch finds, with their parts, and keeps a basket", async () => {
    const port: ShopPort = {
      hear: () => Promise.resolve({ kind: "held" }),
      lookUp: () =>
        Promise.resolve({ kind: "hit", phrases: ["ph.where-is-my-phone"] }),
      keep: () => true,
    }
    render(<ShopScreen port={port} onBack={() => undefined} />)
    type("where's my phone")
    expect(await screen.findByText(SHOP_WORDS.found)).toBeTruthy()
    expect(screen.getByText("내 폰 어디 있지?")).toBeTruthy()
    expect(screen.getByText(SHOP_WORDS.builtFrom)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: SHOP_WORDS.pick }))
    expect(screen.getByText(SHOP_WORDS.basket)).toBeTruthy()
    expect(
      screen.getByRole("button", { name: SHOP_WORDS.putBack })
    ).toBeTruthy()
  })

  it("says a hunch home didn't answer is kept on this phone, and offers to try again", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const kept: Array<string> = []
    const port: ShopPort = {
      hear: () => Promise.resolve({ kind: "held" }),
      lookUp: () => Promise.reject(new Error("offline")),
      keep: (words) => {
        kept.push(words)
        return true
      },
    }
    const { container } = render(
      <ShopScreen port={port} onBack={() => undefined} />
    )
    type("I need a plumber")
    const said = await screen.findByText(SHOP_WORDS.unreached)
    expect(kept).toEqual(["I need a plumber"])
    // Said over the screen, with its Try again, never in its layout (HS1).
    const notice = said.closest<HTMLElement>("[data-notice]")
    if (notice === null) throw new Error("not said as a notice")
    expect(container.contains(notice)).toBe(false)
    expect(
      within(notice).getByRole("button", {
        name: SHOP_WORDS.retry,
      })
    ).toBeTruthy()
  })

  it("leaves words this phone couldn't keep in the field when its notice is closed", async () => {
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const port: ShopPort = {
      hear: () => Promise.resolve({ kind: "held" }),
      lookUp: () => Promise.reject(new Error("offline")),
      keep: () => false,
    }
    render(<ShopScreen port={port} onBack={() => undefined} />)
    type("I need a plumber")
    expect(await screen.findByText(SHOP_WORDS.unkept)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(screen.queryByText(SHOP_WORDS.unkept)).toBeNull()
    expect(
      screen.getByRole<HTMLInputElement>("textbox", { name: SHOP_WORDS.field })
        .value
    ).toBe("I need a plumber")
  })

  it("answers under StrictMode, which shows the screen twice", async () => {
    const port: ShopPort = {
      hear: () => Promise.resolve({ kind: "held" }),
      lookUp: () => Promise.resolve({ kind: "kept" }),
      keep: () => true,
    }
    render(
      <StrictMode>
        <ShopScreen port={port} onBack={() => undefined} />
      </StrictMode>
    )
    type("I need a plumber")
    expect(await screen.findByText(SHOP_WORDS.kept)).toBeTruthy()
  })

  it.each([
    ["in recording, while it shows, says so", "recorder", false],
    ["refused while it shows leaves that to the app's notice", "store", false],
    ["once it had gone leaves that to the app's notice (VC6)", "store", true],
  ])("a hunch lost %s", async (_, by, isLeft) => {
    vi.useFakeTimers()
    vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined)
    const takes = lensTakes()
    const port: ShopPort = {
      hear: () => Promise.resolve({ kind: "held" }),
      lookUp: () => Promise.resolve({ kind: "kept" }),
      keep: () => true,
      takes,
    }
    render(<ShopScreen port={port} onBack={() => undefined} />)
    if (by === "store") takes.keeping("failed")
    else takes.mic.script({ ...SPEAKING, finish: { kind: "fail", ms: 0 } })
    await act(async () => {
      takes.pattern.tap("a hunch")
      await vi.advanceTimersByTimeAsync(3_000)
      if (isLeft) takes.pattern.leave()
      else takes.pattern.tap("a hunch")
      await vi.advanceTimersByTimeAsync(1_000)
    })
    expect(takes.pattern.getSnapshot().ended?.ending).toBe("failed")
    expect(screen.queryAllByText(TAKE_ENDING_WORDS.failed)).toHaveLength(
      by === "store" ? 0 : 1
    )
    vi.useRealTimers()
  })

  it("offers to say it where the port keeps takes, and only there", () => {
    const port: ShopPort = {
      hear: () => Promise.resolve({ kind: "held" }),
      lookUp: () => Promise.resolve({ kind: "kept" }),
      keep: () => true,
    }
    const { unmount } = render(
      <ShopScreen port={port} onBack={() => undefined} />
    )
    expect(screen.queryByRole("button", { name: SHOP_WORDS.say })).toBeNull()
    unmount()
    render(
      <ShopScreen
        port={{ ...port, takes: lensTakes() }}
        onBack={() => undefined}
      />
    )
    expect(screen.getByRole("button", { name: SHOP_WORDS.say })).toBeTruthy()
  })
})
