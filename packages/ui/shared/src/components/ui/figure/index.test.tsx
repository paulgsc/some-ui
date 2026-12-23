/**
 * What `FigureCard` owns (C2779): a figure that opens something is one link
 * holding its number, and one that doesn't is plain, with why.
 */
import type { ReactNode } from "react"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { FigureCard } from "."

const Link = ({
  page,
  children,
  ...rest
}: {
  page: string
  className?: string
  children: ReactNode
}): React.JSX.Element => (
  <a href={`/${page}`} {...rest}>
    {children}
  </a>
)

describe("FigureCard", () => {
  it("is one link holding its number, what it counts and its bar", () => {
    render(
      <FigureCard
        Link={Link}
        share={0.5}
        figure={{
          value: "46.9 MB",
          label: "kept on home",
          line: "79 recordings",
          opens: { kind: "open", page: "home" },
        }}
      />
    )
    const link = screen.getByRole("link", { name: /kept on home/ })
    expect(link.getAttribute("href")).toBe("/home")
    expect(link.textContent).toContain("46.9 MB")
    expect(link.textContent).toContain("79 recordings")
    expect(link.querySelector("[style]")?.getAttribute("style")).toContain(
      "50%"
    )
  })

  it("is plain with why where it opens nothing, or the build has no page", () => {
    const figure = {
      value: "0",
      label: "Going home",
      opens: { kind: "none", why: "Nothing waits." },
    } as const
    const { rerender } = render(
      <FigureCard look="tile" Link={Link} figure={figure} />
    )
    expect(screen.queryByRole("link")).toBeNull()
    expect(screen.getByText("Nothing waits.")).toBeTruthy()
    rerender(
      <FigureCard
        Link={undefined}
        figure={{ ...figure, opens: { kind: "open", page: "home" } }}
      />
    )
    expect(screen.queryByRole("link")).toBeNull()
    expect(screen.getByText("Going home")).toBeTruthy()
  })
})
