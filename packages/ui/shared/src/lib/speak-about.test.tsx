/**
 * @vitest-environment jsdom
 *
 * What is open in front, as a note said there is told it (SAB1): the
 * innermost screen that says so, whichever says it first or says it anew.
 */
import type { JSX, ReactNode } from "react"
import { cleanup, render } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { speakAbout, useSpeakAbout } from "./speak-about"

afterEach(cleanup)

const Open = ({
  item,
  children,
}: {
  item: string | null
  children?: ReactNode
}): JSX.Element => {
  useSpeakAbout(item)
  return <>{children}</>
}

it("is a sheet drawn all along, as it opens beside its page", () => {
  const view = (sheet: string | null): JSX.Element => (
    <>
      <Open item={sheet} />
      <Open item="card" />
    </>
  )
  const { rerender } = render(view(null))
  expect(speakAbout()).toBe("card")
  rerender(view("sheet"))
  expect(speakAbout()).toBe("sheet")
  rerender(view(null))
  expect(speakAbout()).toBe("card")
})

it("is the innermost, mounted together, turned under it, and gone", () => {
  expect(speakAbout()).toBeNull()
  const view = (page: string, sheet: ReactNode): JSX.Element => (
    <Open item={page}>{sheet}</Open>
  )
  const { rerender } = render(view("card:1", <Open item="sheet" />))
  expect(speakAbout()).toBe("sheet")
  rerender(view("card:2", <Open item="sheet" />))
  expect(speakAbout()).toBe("sheet")
  rerender(view("card:2", <Open item={null} />))
  expect(speakAbout()).toBe("card:2")
  rerender(view("card:2", null))
  expect(speakAbout()).toBe("card:2")
  rerender(view("card:3", <Open item="sheet" />))
  expect(speakAbout()).toBe("sheet")
})
