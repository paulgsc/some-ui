/**
 * The session's screens (#2235): a walk through every screen choosing Skip
 * and Next only, the worked example's rustc results shown as printed, a
 * voice note tapped on and off, heard, redone and let go on the take
 * pattern's parts, and the tutor's page. Every control a screen
 * offers is enabled: nothing waits on a choice. The microphone is the
 * simulated one every screen's tests share, on faked timers.
 */

import { RustRounds } from "@rust-rounds/components/rust-rounds"
import { testPorts } from "@rust-rounds/lib/play/__tests__/ports"
import { NOTHING_HELD, NOTHING_ON_HOME } from "@rust-rounds/lib/play/held"
import type { Played } from "@rust-rounds/lib/play/played"
import {
  NOTHING_PLAYED,
  READING_HOME,
  UNHEARD,
  withElsewhere,
} from "@rust-rounds/lib/play/played"
import { keptRounds } from "@rust-rounds/lib/play/store"
import { runHeading, WORDS } from "@rust-rounds/lib/play/words"
import { INDEXING_01, INDEXING_01_RUNS } from "@rust-rounds/lib/worked-example"
import { inMemoryStorage, PLACE_WORDS } from "@some-ui/core-utils"
import { TAKE_WORDS } from "@some-ui/voice-capture"
import { SPEAKING, takeButton as take } from "@some-ui/voice-capture/testing"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole("button", { name }))
}

const settle = async (ms = 0): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

function expectNothingDisabled(): void {
  for (const button of screen.getAllByRole("button")) {
    expect(button).toBeEnabled()
  }
}

describe("Rust Rounds on the phone", () => {
  it("walks the menu, every card of the worked example and the tutor's page with Next alone, rustc's result on each card from the start", () => {
    const ports = testPorts()
    render(<RustRounds ports={ports} />)

    // The menu: one tap into cards.
    expect(screen.getByText(WORDS.menuHeading)).toBeInTheDocument()
    // The worked example is the first round, not news from a tutor.
    expect(screen.queryByText(WORDS.newFromTutor("indexing", 4))).toBeNull()
    expectNothingDisabled()
    press(WORDS.start)

    for (const card of INDEXING_01.cards) {
      // The program, rustc's result and the question, with nothing to pick.
      expect(
        screen.getByRole("figure", { name: WORDS.program })
      ).toBeInTheDocument()
      if (card.kind !== "refine") {
        expect(screen.getByText(card.ask)).toBeInTheDocument()
      }
      if (card.kind === "variant") {
        expect(
          screen.getByText(WORDS.oneLineChanged(card.hunk.line))
        ).toBeInTheDocument()
      }
      // rustc's recorded result, as printed, and Next.
      const run = INDEXING_01_RUNS[card.id]!
      const printed =
        run.outcome === "compile-error"
          ? run.stderr
          : run.outcome === "panics"
            ? run.stderr
            : run.stdout
      expect(
        screen.getByText(
          (_, element) =>
            element?.tagName === "PRE" && element.textContent === printed
        )
      ).toBeInTheDocument()
      expectNothingDisabled()
      press(WORDS.next)
    }

    // No last card: Next came back round to the first.
    expect(screen.getByText(WORDS.cardTitle("indexing", 1))).toBeInTheDocument()

    // The menu, then the tutor's page, then back to the cards.
    press(WORDS.menu)
    expect(
      screen.getByRole("button", { name: WORDS.continueAt("indexing", 1) })
    ).toBeInTheDocument()
    press(WORDS.tutor)
    expect(
      screen.getByRole("button", { name: WORDS.copyForTutor })
    ).toBeInTheDocument()
    expectNothingDisabled()
    press(WORDS.backToCards)
    expect(screen.getByText(WORDS.cardTitle("indexing", 1))).toBeInTheDocument()
  })

  it("marks rustc's span on the program from the start", () => {
    render(<RustRounds ports={testPorts()} />)
    press(WORDS.start)
    expect(
      screen
        .getByRole("figure", { name: WORDS.program })
        .querySelector("mark[data-code-span]")
    ).toHaveTextContent("r")
  })

  it("says a take too short to keep, in the pattern's words", async () => {
    const ports = testPorts()
    ports.notes.mic.script({ ...SPEAKING, open: { kind: "cue" } })
    render(<RustRounds ports={ports} />)
    press(WORDS.start)
    press(TAKE_WORDS.buttonLabel.ready)
    expect(take()).toHaveTextContent(TAKE_WORDS.button.opening)
    await act(async () => {
      ports.notes.mic.answer("open")
      await vi.advanceTimersByTimeAsync(400)
    })
    // Tap to stop, with the time against the cap.
    expect(take()).toHaveTextContent("0:00 / 1:00")
    press(TAKE_WORDS.buttonLabel.recording)
    await settle()
    expect(screen.getByText(TAKE_WORDS.ended.short)).toBeInTheDocument()
  })

  it("says a take tapped off before the microphone was listening (VC2)", async () => {
    const ports = testPorts()
    ports.notes.mic.script({ ...SPEAKING, open: { kind: "cue" } })
    render(<RustRounds ports={ports} />)
    press(WORDS.start)
    press(TAKE_WORDS.buttonLabel.ready)
    press(TAKE_WORDS.buttonLabel.opening)
    await settle()
    expect(screen.getByText(TAKE_WORDS.ended.early)).toBeInTheDocument()
    // Nothing was kept, so the card still offers to talk.
    expect(take()).toHaveAccessibleName(TAKE_WORDS.buttonLabel.ready)
  })

  it("keeps a note, says where, plays it, redoes it and lets it go (D2, D3)", async () => {
    const ports = testPorts()
    render(<RustRounds ports={ports} />)
    press(WORDS.start)
    press(TAKE_WORDS.buttonLabel.ready)
    await settle(3_000)
    press(TAKE_WORDS.buttonLabel.recording)
    await settle()
    expect(screen.getByText(TAKE_WORDS.ended.kept)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(PLACE_WORDS.phone))).toBeInTheDocument()
    press(TAKE_WORDS.rowLabel(TAKE_WORDS.play, 3_000))
    await settle()
    expect(ports.notes.player.playing()).toBe(1)
    press(TAKE_WORDS.rowLabel(TAKE_WORDS.stop, 3_000))
    expect(ports.notes.player.playing()).toBe(0)

    // Redo: the new take is the card's; the first stays on the phone.
    press(TAKE_WORDS.rowLabel(TAKE_WORDS.redo, 3_000))
    await settle(5_000)
    press(TAKE_WORDS.buttonLabel.recording)
    await settle()
    expect(
      screen.getByRole("button", {
        name: TAKE_WORDS.rowLabel(TAKE_WORDS.play, 5_000),
      })
    ).toBeInTheDocument()
    expect(ports.notes.store.getSnapshot()).toHaveLength(2)

    press(TAKE_WORDS.rowLabel(TAKE_WORDS.letGo, 5_000))
    expect(screen.getByText(TAKE_WORDS.setAside.phone)).toBeInTheDocument()
    expect(take()).toHaveAccessibleName(TAKE_WORDS.buttonLabel.ready)
    expect(ports.notes.store.getSnapshot()).toHaveLength(2)
  })

  it("says so on a card with no run of its program on the phone", () => {
    const storage = inMemoryStorage()
    keptRounds(storage).hold({
      rounds: [{ ...INDEXING_01, id: "borrowing-01", concept: "borrowing" }],
      runs: {},
      notes: [],
      notesMissing: false,
      home: NOTHING_ON_HOME,
    })
    render(<RustRounds ports={testPorts(storage)} />)
    press("borrowing")
    expect(screen.getByText(WORDS.noRun)).toBeInTheDocument()
  })

  it("says what saying a note would do where there is no microphone, and carries on", () => {
    const ports = { ...testPorts(), notes: null }
    render(<RustRounds ports={ports} />)
    press(WORDS.start)
    expect(screen.getByText(WORDS.noMicrophone)).toBeInTheDocument()
    // The take button is withdrawn, not offered to fail.
    expect(
      screen.queryByRole("button", { name: TAKE_WORDS.buttonLabel.ready })
    ).toBeNull()
    expectNothingDisabled()
    expect(
      screen.getByText(runHeading(INDEXING_01_RUNS.a!))
    ).toBeInTheDocument()
    press(WORDS.next)
    expect(screen.getByText(WORDS.cardTitle("indexing", 2))).toBeInTheDocument()
  })

  it("takes a tutor's reply, and says what to send back for one it can't", () => {
    render(<RustRounds ports={testPorts()} />)
    press(WORDS.tutor)
    const reply = screen.getByLabelText(WORDS.replyLabel)
    fireEvent.change(reply, { target: { value: '{"cards": []}' } })
    press(WORDS.takeReply)
    expect(screen.getByText(WORDS.replyRefused)).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: WORDS.copyFix })
    ).toBeInTheDocument()

    const round = { ...INDEXING_01, id: "indexing-02" }
    fireEvent.change(reply, {
      target: { value: `\`\`\`json\n${JSON.stringify(round)}\n\`\`\`` },
    })
    press(WORDS.takeReply)
    expect(
      screen.getByText(WORDS.replyTaken("indexing", 4))
    ).toBeInTheDocument()
  })

  it.each([
    ["unheard", UNHEARD],
    [
      "no-room",
      { ...UNHEARD, missing: { cards: "no-room", names: "no-room" } },
    ],
  ] as const)(
    "says it can't tell what is new, and names nothing as new: %s",
    (why, played) => {
      const ports = testPorts()
      const round = { ...INDEXING_01, id: "indexing-02" }
      ports.store.hold({ ...NOTHING_HELD, rounds: [round] })
      render(
        <RustRounds
          ports={{
            ...ports,
            playedAtHome: {
              getSnapshot: (): Played => played,
              subscribe: () => (): void => undefined,
            },
          }}
        />
      )
      expect(screen.getByText(WORDS.newNotKnown[why])).toBeInTheDocument()
      expect(screen.queryByText(/^New from the tutor/)).toBeNull()
      press(WORDS.start)
      expect(screen.getByText(WORDS.playedNotKnown)).toBeInTheDocument()
    }
  )

  it("says on the tutor's page when what was played is not all in the copy", () => {
    const show = (played: Played): void => {
      const ports = testPorts()
      render(
        <RustRounds
          ports={{
            ...ports,
            playedAtHome: {
              getSnapshot: (): Played => played,
              subscribe: () => (): void => undefined,
            },
          }}
        />
      )
      press(WORDS.tutor)
    }
    const { some, unknown } = WORDS.copyLeavesOut
    show({ ...NOTHING_PLAYED, notes: new Set(["note-far"]) })
    expect(screen.getByText(some)).toBeInTheDocument()
    cleanup()
    show(UNHEARD)
    expect(screen.getByText(unknown)).toBeInTheDocument()
    cleanup()
    show(withElsewhere(NOTHING_PLAYED))
    expect(screen.getByText(some)).toBeInTheDocument()
    cleanup()
    show(NOTHING_PLAYED)
    expect(screen.queryByText(some)).toBeNull()
    expect(screen.queryByText(unknown)).toBeNull()
  })

  it("says nothing of what is new until the phone knows whether it has a home, then says it untouched", () => {
    const ports = testPorts()
    const round = { ...INDEXING_01, id: "indexing-02" }
    ports.store.hold({ ...NOTHING_HELD, rounds: [round] })
    let played = READING_HOME
    const heard = new Set<() => void>()
    render(
      <RustRounds
        ports={{
          ...ports,
          playedAtHome: {
            getSnapshot: (): Played => played,
            subscribe: (listener) => {
              heard.add(listener)
              return (): void => void heard.delete(listener)
            },
          },
        }}
      />
    )
    expect(screen.queryByText(/^New from the tutor/)).toBeNull()
    expect(screen.queryByText(WORDS.newNotKnown.unheard)).toBeNull()
    played = NOTHING_PLAYED
    act(() => {
      for (const listener of heard) listener()
    })
    expect(screen.getByText(/^New from the tutor/)).toBeInTheDocument()
  })

  it("says what the paste step's note would do where there is no microphone, and Back still logs the paste", () => {
    const ports = { ...testPorts(), notes: null }
    render(<RustRounds ports={ports} />)
    press(WORDS.start)
    press(WORDS.pasteError)
    expect(screen.getByText(WORDS.noMicrophone)).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: TAKE_WORDS.buttonLabel.ready })
    ).toBeNull()
    fireEvent.change(screen.getByLabelText(WORDS.deskLabel), {
      target: { value: "error[E0277]" },
    })
    expectNothingDisabled()
    press(WORDS.deskBack)
    expect(screen.getByText(WORDS.cardTitle("indexing", 1))).toBeInTheDocument()
    const [session] = keptRounds(ports.storage).open().log.sessions
    expect(session?.fromMyDesk).toEqual([
      expect.objectContaining({ pasted: "error[E0277]", note: null }),
    ])
  })

  it("pastes an error from any card, with nothing on the step waiting, and goes back to the card (RR4c)", async () => {
    const ports = testPorts()
    ports.notes.mic.script({
      ...SPEAKING,
      finish: { kind: "after", ms: 1_000 },
    })
    render(<RustRounds ports={ports} />)
    press(WORDS.start)
    press(WORDS.pasteError)
    expect(screen.getByText(WORDS.deskHeading)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(WORDS.deskLabel), {
      target: { value: "error[E0277]" },
    })
    fireEvent.click(take())
    await settle(2_000)
    fireEvent.click(take())
    expect(screen.getByLabelText(WORDS.deskLabel)).toBeEnabled()
    expect(screen.getByRole("button", { name: WORDS.deskBack })).toBeEnabled()
    press(WORDS.deskBack)
    expect(screen.getByText(WORDS.cardTitle("indexing", 1))).toBeInTheDocument()
  })

  it("marks a concept whose round was built from a pasted error as yours", () => {
    const storage = inMemoryStorage()
    keptRounds(storage).hold({
      rounds: [
        {
          ...INDEXING_01,
          id: "borrowing-01",
          concept: "borrowing",
          fromMyDesk: ["2026-11-02T19:04:11.000Z"],
        },
      ],
      runs: {},
      notes: [],
      notesMissing: false,
      home: NOTHING_ON_HOME,
    })
    render(<RustRounds ports={testPorts(storage)} />)
    expect(
      screen.getByRole("button", { name: `borrowing · ${WORDS.yourError}` })
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "indexing" })).toBeInTheDocument()
  })
})
