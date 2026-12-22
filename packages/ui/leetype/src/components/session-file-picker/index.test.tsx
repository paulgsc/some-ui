import { SessionFilePicker } from "@leetype/components/session-file-picker"
import type { SessionFileStore } from "@leetype/lib/leetype/session-file-pick"
import { AB_FIXTURES } from "@leetype/lib/leetype/session-file/__tests__/fixtures"
import { SessionFileSchema } from "@leetype/types/session-file"
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const RAW = SessionFileSchema.parse(AB_FIXTURES[1]?.raw)
const VALID = JSON.stringify(AB_FIXTURES[1]?.raw)

/** What the picker hands over; jsdom's `File` cannot be read as text. */
function pick(input: HTMLElement, name: string, text: string): void {
  const file = {
    name,
    size: text.length,
    text: (): Promise<string> => Promise.resolve(text),
  }
  fireEvent.change(input, { target: { files: [file] } })
}

describe("SessionFilePicker", () => {
  it("keeps a picked session file, says where to look, and plays what the phone holds", async () => {
    const onPlay = vi.fn()
    const keep = vi.fn<SessionFileStore["keep"]>(() => Promise.resolve("kept"))
    const list = vi
      .fn<SessionFileStore["list"]>()
      .mockResolvedValueOnce([])
      .mockResolvedValue([
        {
          name: "t1-01",
          title: RAW.title,
          oneLine: RAW.oneLine,
          pickedAt: "2026-10-18T21:00:00.000Z",
        },
      ])
    render(
      <SessionFilePicker
        store={{ list, keep, read: () => Promise.resolve(VALID) }}
        hint="In Drive, look in LeetType › sessions"
        onPlay={onPlay}
      />
    )
    expect(
      screen.getByText("In Drive, look in LeetType › sessions")
    ).toBeTruthy()

    pick(
      screen.getByLabelText("Add a session from storage"),
      "t1-01.json",
      VALID
    )

    expect(
      await screen.findByText(`Kept ${RAW.title} on this phone.`)
    ).toBeTruthy()
    fireEvent.click(
      await screen.findByRole("button", {
        name: new RegExp(`Play ${RAW.title}`),
      })
    )
    await vi.waitFor(() => {
      expect(onPlay).toHaveBeenCalledWith({ name: "t1-01", file: RAW })
    })
  })

  it("says it is reading the file, with Not now that keeps nothing", async () => {
    const keep = vi.fn<SessionFileStore["keep"]>(() => Promise.resolve("kept"))
    render(
      <SessionFilePicker
        store={{
          list: () => Promise.resolve([]),
          keep,
          read: () => Promise.resolve(VALID),
        }}
        onPlay={vi.fn()}
      />
    )
    let finish: (text: string) => void = () => undefined
    fireEvent.change(screen.getByLabelText("Add a session from storage"), {
      target: {
        files: [
          {
            name: "t1-01.json",
            size: VALID.length,
            text: (): Promise<string> =>
              new Promise((resolve) => {
                finish = resolve
              }),
          },
        ],
      },
    })
    expect(screen.getByRole("status")).toHaveTextContent("Reading the file…")
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(screen.queryByText("Reading the file…")).toBeNull()
    finish(VALID)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(keep).not.toHaveBeenCalled()
  })

  it("refuses a file that isn't a session file, saying why", async () => {
    const keep = vi.fn<SessionFileStore["keep"]>()
    render(
      <SessionFilePicker
        store={{
          list: () => Promise.resolve([]),
          keep,
          read: () => Promise.resolve(null),
        }}
        onPlay={vi.fn()}
      />
    )
    pick(
      screen.getByLabelText("Add a session from storage"),
      "notes.json",
      "{}"
    )

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toMatch(/^notes isn't a session file\. /)
    expect(keep).not.toHaveBeenCalled()
  })

  it("offers a viewer's samples to play and no way to pick, saying how long they last", async () => {
    const onPlay = vi.fn()
    render(
      <SessionFilePicker
        store={{
          list: () =>
            Promise.resolve([
              {
                name: "t1-01",
                title: RAW.title,
                oneLine: RAW.oneLine,
                pickedAt: "2026-10-01T09:00:00.000Z",
              },
            ]),
          keep: vi.fn<SessionFileStore["keep"]>(),
          read: () => Promise.resolve(VALID),
        }}
        samples
        onPlay={onPlay}
      />
    )
    expect(screen.queryByLabelText("Add a session from storage")).toBeNull()
    expect(screen.getByText(/lasts until you reload this page/)).toBeTruthy()
    expect(
      await screen.findByRole("list", { name: "Sample sessions" })
    ).toBeTruthy()
  })

  it("lists what home has at a tap, and keeps the ones chosen", async () => {
    const files = ["t1-01", "t1-02", "t1-03"].map((name) => ({
      name: `${name}.json`,
      title: `Title ${name}`,
      oneLine: "One line.",
      keptAt: "2026-12-01T00:00:00.000Z",
    }))
    const held = [
      {
        name: "t1-01",
        title: "Title t1-01",
        oneLine: "One line.",
        pickedAt: "2026-10-01T09:00:00.000Z",
      },
    ]
    const list = vi.fn(() =>
      Promise.resolve({ kind: "read" as const, value: files })
    )
    render(
      <SessionFilePicker
        store={{
          list: () => Promise.resolve([...held]),
          keep: (file): Promise<"kept"> => {
            held.push({ ...file, pickedAt: "2026-12-02T09:00:00.000Z" })
            return Promise.resolve("kept")
          },
          read: () => Promise.resolve(VALID),
        }}
        home={{
          key: "pairing-1",
          list,
          read: () => Promise.resolve({ kind: "read", value: VALID }),
        }}
        onPlay={vi.fn()}
      />
    )
    const look = await screen.findByRole("button", {
      name: "See what home has",
    })
    expect(list).not.toHaveBeenCalled()
    fireEvent.click(look)

    // The one on this phone already isn't offered again.
    await screen.findByRole("button", {
      name: "Keep Title t1-02 on this phone",
    })
    expect(
      screen.queryByRole("button", { name: "Keep Title t1-01 on this phone" })
    ).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Select" }))
    fireEvent.click(screen.getByRole("button", { name: "Select all" }))
    fireEvent.click(screen.getByRole("button", { name: /^Keep on this phone/ }))
    expect(
      await screen.findByText(
        "Kept 2 sessions on this phone. They play offline."
      )
    ).toBeTruthy()
    expect(
      await screen.findByText("Every session home listed is on this phone.")
    ).toBeTruthy()
  })
})
