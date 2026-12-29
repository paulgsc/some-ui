import type { ComponentProps } from "react"
import type { EngagementEvent } from "@some-ui/engagement"
import { createVisit } from "@some-ui/engagement"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { LessonItem } from "@topik/lib/topik/core/lesson-feed"
import {
  HOME_NAMES_NEWEST,
  LESSON_FEED_WORDS,
} from "@topik/lib/topik/core/lesson-feed"
import { afterEach, describe, expect, it, vi } from "vitest"

import { MaterialList } from "."

const noop = (): void => undefined

const scene = (n: number, level: number | undefined): LessonItem => ({
  key: `scene/${n}`,
  kind: "scene",
  name: `Scene ${n}`,
  level,
  genre: undefined,
  premise: undefined,
  opened: false,
  sessions: [],
})

const list = (
  props: Partial<ComponentProps<typeof MaterialList>>
): ComponentProps<typeof MaterialList> => ({
  level: 1,
  onLevel: noop,
  dramas: [],
  onPlay: noop,
  onSeed: noop,
  loading: false,
  error: null,
  onReload: noop,
  onOpenRoutine: noop,
  ...props,
})

const shown = (): Array<string> =>
  screen
    .queryAllByRole("listitem")
    .map(
      (card) =>
        card.querySelector('[data-slot="feed-title"]')?.textContent ?? ""
    )

afterEach(cleanup)

describe("MaterialList's level filter", () => {
  it("shows every level again once its row is gone, unleveled ones included", () => {
    const { rerender } = render(
      <MaterialList
        {...list({ fromRoutine: [scene(1, 1), scene(2, 2), scene(3, 1)] })}
      />
    )
    fireEvent.click(screen.getByRole("radio", { name: "TOPIK 2" }))
    expect(shown()).toEqual(["Scene 2"])

    // A new answer holds one level and a scene with none: no row to undo it.
    rerender(
      <MaterialList
        {...list({ fromRoutine: [scene(2, 2), scene(4, undefined)] })}
      />
    )
    expect(screen.queryByRole("radiogroup")).toBeNull()
    expect(shown()).toEqual(["Scene 2", "Scene 4"])
  })

  it("offers no level only a section that isn't shown holds", () => {
    render(
      <MaterialList
        {...list({
          fromRoutine: [scene(1, 2)],
          // Without read-aloud, "Ready for you" isn't shown.
          readySets: [{ id: "a", title: "a", words: 1, lines: 1, level: 3 }],
        })}
      />
    )
    expect(screen.queryByRole("radiogroup")).toBeNull()
  })
})

describe("a list as long as home names (#2123)", () => {
  const lessons = (n: number): Array<LessonItem> =>
    Array.from({ length: n }, (_, i) => scene(i + 1, i === 0 ? 1 : 2))
  const said = (): string =>
    document.querySelector('[data-slot="routine-search-status"]')
      ?.textContent ?? ""

  it("says the older ones aren't on it, a level picked or a search under way too, and a shorter one says nothing", () => {
    const { rerender } = render(
      <MaterialList {...list({ fromRoutine: lessons(HOME_NAMES_NEWEST) })} />
    )
    expect(said()).toContain(LESSON_FEED_WORDS.newest)
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "nothing like it" },
    })
    expect(said()).toBe(
      `${LESSON_FEED_WORDS.none("nothing like it")} ${LESSON_FEED_WORDS.newest}`
    )
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } })
    fireEvent.click(screen.getByRole("radio", { name: "TOPIK 1" }))
    expect(said()).toBe(LESSON_FEED_WORDS.newest)
    rerender(
      <MaterialList
        {...list({ fromRoutine: lessons(HOME_NAMES_NEWEST - 1) })}
      />
    )
    expect(said()).not.toContain(LESSON_FEED_WORDS.newest)
  })
})

describe("what MaterialList offers on the lesson's visit (ENG3)", () => {
  it("offers the cards it shows, a level picked included, and nothing it hides", () => {
    const read = (n: number, level: number): LessonItem => ({
      ...scene(n, level),
      sessions: [
        { practice: "read-aloud", id: `set-${n}`, size: "", opened: false },
      ],
    })
    const sent: Array<EngagementEvent> = []
    const visit = createVisit(undefined, (event) => sent.push(event))
    render(
      <MaterialList
        {...list({
          fromRoutine: [read(1, 1), read(2, 1), read(3, 1), read(4, 2)],
          visit,
        })}
      />
    )
    const offered = (): Array<EngagementEvent> =>
      sent.filter((event) => event.kind === "offered")
    expect(offered()).toHaveLength(3)
    // Level 2 shows the fourth card, which is offered then and not before.
    fireEvent.click(screen.getByRole("radio", { name: "TOPIK 2" }))
    expect(offered()).toHaveLength(4)
    visit.end("moved-on")
    expect(sent.filter((event) => event.kind === "passed-over")).toHaveLength(4)
  })
})

describe("opening a scene from storage (WT1, #3972 row 16)", () => {
  it("doesn't bring an earlier pick's note back after Not now, until a new one comes", () => {
    const said = { tone: "done" as const, text: "Added 12 words." }
    const props = list({ onReadAloud: noop, onSetText: vi.fn(), setNote: said })
    const { rerender } = render(<MaterialList {...props} />)
    expect(screen.getByText("Added 12 words.")).toBeVisible()
    fireEvent.change(screen.getByLabelText("Open new words from storage"), {
      target: {
        files: [
          {
            name: "set.json",
            size: 2,
            text: (): Promise<string> => new Promise(() => undefined),
          },
        ],
      },
    })
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(screen.queryByText("Added 12 words.")).toBeNull()
    rerender(
      <MaterialList
        {...props}
        setNote={{ tone: "done", text: "Added 3 words." }}
      />
    )
    expect(screen.getByText("Added 3 words.")).toBeVisible()
    // A new pick's note shows even when it says what the hidden one said.
    rerender(
      <MaterialList
        {...props}
        setNote={{ tone: "done", text: "Added 12 words." }}
      />
    )
    expect(screen.getByText("Added 12 words.")).toBeVisible()
  })

  it("says it is opening, with Not now, and a let-go read lands nowhere", async () => {
    let finish: (text: string) => void = noop
    const onSceneText = vi.fn()
    render(<MaterialList {...list({ onSceneText })} />)
    fireEvent.change(screen.getByLabelText("Open a scene from storage"), {
      target: {
        files: [
          {
            name: "scene.json",
            size: 2,
            text: (): Promise<string> =>
              new Promise((resolve) => {
                finish = resolve
              }),
          },
        ],
      },
    })
    expect(screen.getByRole("status")).toHaveTextContent("Opening…")
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(screen.queryByText("Opening…")).toBeNull()
    finish("{}")
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onSceneText).not.toHaveBeenCalled()
    expect(screen.queryByRole("status")).toBeNull()
  })
})
