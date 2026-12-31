/**
 * @vitest-environment jsdom
 *
 * Practice's menu (RR46, #4684): its one entry opens home's own Readings page,
 * and there is no menu while the phone can't know that page's address.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { PracticeMenu } from "@/components/practice-menu"

const phone = vi.hoisted((): { link: object } => ({ link: {} }))

vi.mock("@/lib/home-link", () => ({
  useHomeLink: (): object => ({ link: phone.link }),
}))

afterEach(cleanup)

it("opens home's Readings page in the browser, by either address a phone pairs with", () => {
  for (const base of [
    "https://file-host.home.example/api/v1",
    "https://www.home.example/api/file-host/api/v1",
  ]) {
    phone.link = { kind: "paired", base }
    render(<PracticeMenu />)
    fireEvent.keyDown(
      screen.getByRole("button", { name: "More in Practice" }),
      { key: "Enter" }
    )
    const entry = screen.getByRole("menuitem", { name: "Readings" })
    expect(entry.getAttribute("href")).toBe("https://www.home.example/readings")
    expect(entry.getAttribute("target")).toBe("_blank")
    cleanup()
  }
})

it("isn't there unpaired, while that is read, or paired past the web app", () => {
  for (const link of [
    { kind: "unpaired" },
    { kind: "reading" },
    { kind: "paired", base: "https://home.example/api/v1" },
  ]) {
    phone.link = link
    render(<PracticeMenu />)
    expect(screen.queryByRole("button")).toBeNull()
    cleanup()
  }
})
