/**
 * KEY1: a refusal says what is full and carries its key, as a button where
 * there is one to press, and says where or why where there is none.
 */
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { ROOM_PAGE_WORDS, toPage } from "../../../lib/refusal"
import { RefusalNotice, RoomPagesProvider } from "./index"

describe("RefusalNotice", () => {
  it("opens the page that makes room through the host", () => {
    const open = vi.fn()
    render(
      <RoomPagesProvider open={open}>
        <RefusalNotice
          refusal={toPage("Twenty reflections kept.", "reflections")}
        />
      </RoomPagesProvider>
    )
    expect(screen.getByRole("status")).toHaveTextContent(
      "Twenty reflections kept."
    )
    fireEvent.click(
      screen.getByRole("button", { name: ROOM_PAGE_WORDS.reflections.label })
    )
    expect(open).toHaveBeenCalledWith("reflections")
  })

  it("names where the page is under a host that opens none", () => {
    render(
      <RefusalNotice refusal={toPage("This phone is full.", "phoneStorage")} />
    )
    expect(screen.getByRole("status")).toHaveTextContent(
      ROOM_PAGE_WORDS.phoneStorage.where
    )
    expect(
      screen.queryByRole("button", { name: ROOM_PAGE_WORDS.phoneStorage.label })
    ).toBeNull()
  })

  it("runs a step taken right there", () => {
    const run = vi.fn()
    render(
      <RefusalNotice
        refusal={{
          said: "No room for more notes.",
          wayOut: { kind: "act", label: "Download them", run },
        }}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: "Download them" }))
    expect(run).toHaveBeenCalledOnce()
  })

  it("says why when nothing lifts it", () => {
    render(
      <RefusalNotice
        refusal={{
          said: "Clock keeps no more.",
          wayOut: { kind: "none", why: "Nothing kept here goes." },
        }}
      />
    )
    expect(screen.getByRole("status")).toHaveTextContent(
      "Nothing kept here goes."
    )
  })
})
