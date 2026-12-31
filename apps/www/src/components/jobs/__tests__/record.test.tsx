/**
 * @vitest-environment jsdom
 */

import type { KeyedStorage } from "@some-ui/core-utils"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { Answer, JobEvent, PickRef } from "@/lib/jobs/model"

/** Where the record on show is kept. */
let kept: KeyedStorage

afterEach(() => {
  cleanup()
  vi.resetModules()
})

/** Record, holding one pick taken and sent, with `outcomes` heard since. */
async function showRecord(
  outcomes: ReadonlyArray<"screen" | "rejected">,
  result: "submitted" | "gave-up" | "closed" | null = "submitted"
): Promise<void> {
  vi.doMock("@/lib/jobs", async () => {
    const { createJobsRuntime } = await import("@/lib/jobs/runtime")
    const { ports } = await import("@/lib/jobs/__tests__/fixture")
    // Promise RC1. Claim: this file passes on any wall-clock date. Family:
    // the wall clock. Proof: `now` and `dayOf` are the same pinned day, so
    // the real clock never enters.
    const given = ports({
      now: () => new Date("2026-10-30T16:00:00Z"),
      dayOf: () => "2026-10-30",
    })
    kept = given.storage
    const runtime = createJobsRuntime(given)
    return { phoneJobs: (): typeof runtime => runtime }
  })
  const { phoneJobs } = await import("@/lib/jobs")
  const { digest } = await import("@/lib/jobs/__tests__/fixture")
  const jobs = phoneJobs()
  const d = digest("2026-10-27")
  jobs.keeping.fetched([d])
  const [pick] = d.picks
  const ref: PickRef = {
    day: d.day,
    pickId: pick.id,
    fingerprint: pick.fingerprint,
  }
  jobs.record({ type: "taken", ...ref })
  if (result !== null)
    jobs.record({
      type: "debrief",
      ...ref,
      minutes: 20,
      friction: 2,
      chips: [],
      what: "",
      voice: [],
      result,
    })
  for (const event of outcomes) jobs.addOutcome(pick.fingerprint, event)
  const { JobsRecord } = await import("@/components/jobs/record")
  render(<JobsRecord />)
}

const button = (name: string): HTMLElement | null =>
  screen.queryByRole("button", { name })

/** Opens the whole record, rejections included, which the list leaves out until asked (C1896). */
const showEvery = (): void => {
  act(() => {
    fireEvent.click(screen.getByRole("button", { name: "Show every outcome" }))
  })
}

describe("Record's application cards", () => {
  it("badges a reply from a board's message notice with the board, and keeps it once answered (C2235)", async () => {
    await showRecord([])
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const { BOARD_NOTICE_NOTES } = await import("@some-ui/job-desk")
    const [pick] = digest("2026-10-27").picks
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            id: "mail-n1",
            at: "2026-10-30T15:00:00Z",
            type: "outcome",
            fingerprint: pick.fingerprint,
            event: "reply",
            on: "2026-10-30",
            note: BOARD_NOTICE_NOTES.indeed ?? "",
            source: "mail",
          },
        ],
        false,
        0
      )
    })
    expect(screen.getAllByText("Indeed")).toHaveLength(2)
    expect(
      screen.getByText(
        "A message on Indeed. Open it there: what it says isn’t known here."
      )
    ).toBeTruthy()
    act(() => {
      phoneJobs().answerOutcome("mail-n1")
    })
    // Answered, the reply no longer waits, and its chip still says the board.
    expect(screen.getAllByText("Indeed")).toHaveLength(1)
  })

  it("leads back to each request I answered, the same whatever became of its job (#4642, C1896)", async () => {
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
    vi.doMock("@tanstack/react-router", () => ({
      Link: ({
        children,
        params,
        "aria-describedby": describedBy,
      }: {
        children: React.ReactNode
        params?: { outcomeId?: string }
        "aria-describedby"?: string
      }): React.JSX.Element => (
        <a href={`#${params?.outcomeId ?? ""}`} aria-describedby={describedBy}>
          {children}
        </a>
      ),
    }))
    try {
      await showRecord([])
      const { phoneJobs } = await import("@/lib/jobs")
      const { digest } = await import("@/lib/jobs/__tests__/fixture")
      const [pick] = digest("2026-10-27").picks
      const hear = (...events: ReadonlyArray<JobEvent>): void =>
        act(() => {
          phoneJobs().keeping.merged(events, false, 0)
        })
      const mailed = { note: "", source: "mail", on: "2026-10-29" } as const
      const interview = (n: number): JobEvent => ({
        ...mailed,
        id: `mail-${String(n)}`,
        at: `2026-10-29T1${String(n)}:00:00Z`,
        type: "outcome",
        fingerprint: pick.fingerprint,
        event: "interview",
      })
      const list = (): HTMLElement | null =>
        screen.queryByRole("region", { name: "Requests you answered" })
      const back = (): ReadonlyArray<string | null> =>
        screen
          .queryAllByRole("link", { name: "Open it" })
          .map((link) => link.getAttribute("href"))
      hear(...[1, 2, 3, 4, 5].map(interview), {
        ...mailed,
        id: "mail-6",
        at: "2026-10-29T18:00:00Z",
        type: "mail-waiting",
        company: "Stonebridge Services",
        event: "reply",
      })
      expect(list()).toBeNull()
      const answer = (n: number, a: Answer): void =>
        act(() => {
          phoneJobs().answerOutcome(`mail-${String(n)}`, a)
        })
      const no = { answer: "no-go", reason: "timing" } as const
      for (const n of [1, 2, 3, 4]) answer(n, no)
      answer(5, { answer: "done" })
      answer(6, no)
      // What I answer while Record is open moves no card under it (HS1).
      expect(list()).toBeNull()
      const { JobsRecord } = await import("@/components/jobs/record")
      const open = (): void => {
        cleanup()
        render(<JobsRecord />)
      }
      open()
      expect(back()).toHaveLength(5)
      expect(list()?.textContent).toContain(
        "Stonebridge ServicesA reply, asked Oct 29. Closed by you: the timing."
      )
      expect(list()?.textContent).toContain(
        "An interview, asked Oct 29. You said it’s done."
      )
      fireEvent.click(screen.getByRole("button", { name: "Show older ones" }))
      expect(back()).toHaveLength(6)
      expect(
        screen.queryByRole("button", { name: "Show older ones" })
      ).toBeNull()
      // Its job turned down leaves the cards, and nothing here.
      open()
      const before = list()?.textContent
      hear({
        ...mailed,
        id: "mail-7",
        at: "2026-10-30T10:00:00Z",
        on: "2026-10-30",
        type: "outcome",
        fingerprint: pick.fingerprint,
        event: "rejected",
      })
      open()
      expect(screen.queryByText(pick.posting.title)).toBeNull()
      expect(list()?.textContent).toBe(before)
      const [link] = screen.getAllByRole("link", { name: "Open it" })
      expect(
        document.getElementById(link.getAttribute("aria-describedby") ?? "")
          ?.textContent
      ).toContain("asked Oct 29")
    } finally {
      vi.doUnmock("@/lib/build-profile")
      vi.doUnmock("@tanstack/react-router")
    }
  })

  it("keeps on its card the way to a call I said is done before its day (JT9)", async () => {
    vi.doMock("@/lib/build-profile", () => ({
      hasAudience: (): boolean => true,
    }))
    vi.doMock("@tanstack/react-router", () => ({
      Link: ({
        children,
        params,
      }: {
        children: React.ReactNode
        params?: { outcomeId?: string }
      }): React.JSX.Element => (
        <a href={`#${params?.outcomeId ?? ""}`}>{children}</a>
      ),
    }))
    try {
      await showRecord(["screen"])
      const { phoneJobs } = await import("@/lib/jobs")
      const { sampleBrief } = await import("@some-ui/job-desk/sample")
      const { log } = phoneJobs().getSnapshot().state
      const asked = log.find((e) => e.type === "outcome")
      if (asked === undefined) throw new Error("no ask")
      const name = `job-brief-${asked.id}.json`
      const file = {
        ...sampleBrief(),
        outcomeId: asked.id,
        fingerprint: asked.fingerprint,
      }
      const links = (): number =>
        [...document.querySelectorAll("a")].filter(
          (a) => a.closest("li") && a.hash === `#${asked.id}`
        ).length
      const say = (day: string): void =>
        act(() => {
          phoneJobs().keeping.merged(
            [
              {
                id: `booking-${asked.id}-${day}`,
                at: `2026-10-30T17:00:00Z`,
                type: "step-booking",
                outcomeId: asked.id,
                source: "mail",
                says: "booked",
                appointment: {
                  at: { day, time: null, until: null, zone: null },
                  mode: "video",
                  join: null,
                  place: null,
                },
              },
            ],
            false,
            0
          )
        })
      act(() => {
        phoneJobs().keeping.briefsFetched([{ name, file }], name, [])
        phoneJobs().answerOutcome(asked.id, { answer: "done" })
      })
      expect(links()).toBe(0)
      // The card reads the wall clock, so the day is some days after it.
      say(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10))
      expect(links()).toBe(1)
    } finally {
      vi.doUnmock("@/lib/build-profile")
      vi.doUnmock("@tanstack/react-router")
    }
  })

  it("says the newest day they said it goes on, where nothing that comes after moves it (#4607, C1896)", async () => {
    await showRecord([])
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const { waitingAsks } = await import("@/lib/jobs/course")
    const [pick] = digest("2026-10-27").picks
    const news = (on: string, fingerprint = pick.fingerprint): JobEvent => ({
      id: `mail-${on}`,
      at: `${on}T17:00:00Z`,
      type: "going-on",
      fingerprint,
      on,
      source: "mail",
    })
    const outcome = (event: "rejected" | "reply", on: string): JobEvent => ({
      id: `mail-${event}`,
      at: `${on}T17:00:00Z`,
      type: "outcome",
      fingerprint: pick.fingerprint,
      event,
      on,
      note: "",
      source: "mail",
    })
    const hear = (...events: ReadonlyArray<JobEvent>): void =>
      act(() => {
        phoneJobs().keeping.merged(events, false, 0)
      })
    const page = (): string => document.body.textContent
    const before = page()
    // The newer one reaches the phone first, and one is another job's.
    hear(news("2026-10-29"), news("2026-10-28"), news("2026-10-30", "a|b|c"))
    const says = "They said they’re going ahead, Oct 29"
    // It adds its line and changes nothing else: no badge, count or button.
    expect(page().replace(says, "")).toBe(before)
    expect(waitingAsks(phoneJobs().getSnapshot().state)).toEqual([])
    // Rejected, then heard from again: the list shows the card, and names no rejection.
    hear(outcome("reply", "2026-10-30"))
    const heard = page()
    hear(outcome("rejected", "2026-10-29"))
    expect(page()).toBe(heard)
    expect(heard).toContain(says)
  })

  it("says it of one known only from its email, over what I recorded, ended or not (#4607)", async () => {
    await showRecord([])
    const { phoneJobs } = await import("@/lib/jobs")
    const mailed = { fingerprint: "a|b|c", source: "mail" } as const
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            ...mailed,
            id: "mail-1",
            at: "2026-10-20T17:00:00Z",
            type: "applied",
            company: "Stonebridge Services",
            title: "Night Clerk",
            location: "Remote",
            board: "indeed",
            on: "2026-10-20",
            note: "",
          },
          // Sent in the evening here, the next day in UTC.
          {
            ...mailed,
            id: "mail-2",
            at: "2026-10-23T03:00:00Z",
            type: "going-on",
            on: "2026-10-22",
          },
        ],
        false,
        0
      )
    })
    const card = (): string =>
      screen.getByText("Night Clerk").closest("li")?.textContent ?? ""
    const says = "They said they’re going ahead, Oct 22"
    expect(card()).toContain(says)
    act(() => {
      phoneJobs().addOutcome("a|b|c", "no-reply-30d")
    })
    expect(card()).toMatch(new RegExp(`${says}.*No reply.*Nothing more to`))
  })

  it("never says one they go ahead with was never sent (#4607)", async () => {
    await showRecord([], "gave-up")
    const { phoneJobs } = await import("@/lib/jobs")
    const { digest } = await import("@/lib/jobs/__tests__/fixture")
    const never = "Never sent, so nothing to wait for."
    expect(document.body.textContent).toContain(never)
    const [{ fingerprint }] = digest("2026-10-27").picks
    act(() => {
      phoneJobs().keeping.merged(
        [
          {
            id: "mail-1",
            at: "2026-10-29T17:00:00Z",
            type: "going-on",
            fingerprint,
            on: "2026-10-29",
            source: "mail",
          },
        ],
        false,
        0
      )
    })
    expect(document.body.textContent).toContain("going ahead, Oct 29")
    expect(document.body.textContent).not.toContain(never)
  })

  it("says the record is incomplete while the phone lacks some of home's (JR1)", async () => {
    await showRecord([])
    const { phoneJobs } = await import("@/lib/jobs")
    const LACKS = /what you see here is incomplete/
    const WAITS = /doesn’t reach the morning run until it can be read/
    act(() => {
      phoneJobs().keeping.merged([], true, 2)
    })
    expect(screen.getByText(LACKS)).toBeTruthy()
    expect(screen.getByText(WAITS)).toBeTruthy()
    // What this phone couldn't keep is said before it.
    const write = vi.spyOn(kept, "setItem").mockImplementation(() => {
      throw new Error("full")
    })
    act(() => {
      phoneJobs().addOutcome("a|b|c", "screen")
    })
    write.mockRestore()
    const { problem } = phoneJobs().getSnapshot()
    expect(problem).not.toBeNull()
    expect(screen.getByText(problem ?? "")).toBeTruthy()
    expect(screen.queryByText(LACKS)).toBeNull()
    act(() => phoneJobs().dismissProblem())
    // Once it has read it all, a later read that lacks some holds nothing back.
    act(() => {
      phoneJobs().keeping.merged([], true, 0)
    })
    expect(screen.queryByText(LACKS)).toBeNull()
    act(() => {
      phoneJobs().keeping.merged([], false, 1)
    })
    expect(screen.getByText(LACKS)).toBeTruthy()
    expect(screen.queryByText(WAITS)).toBeNull()
  })

  it.each([null, "gave-up"] as const)(
    "shows what they ask of a job I haven't said I sent (%s), and never calls it closed over it (JT3)",
    async (result) => {
      await showRecord(["screen"], result)
      expect(screen.getByText(/A next step waits on you\./)).toBeTruthy()
      const card = (): string =>
        screen.getByText(/Software Engineer/).closest("li")?.className ?? ""
      const said = (): ReadonlyArray<unknown> => [
        screen.queryByText(/Never sent|to hear|Sent /),
        // Set back only once nothing of it waits.
        card().includes("border-dashed"),
      ]
      expect(said()).toEqual([null, false])
      const { phoneJobs } = await import("@/lib/jobs")
      act(() => {
        const id = phoneJobs().getSnapshot().state.log.at(-1)?.id ?? ""
        phoneJobs().answerOutcome(id, { answer: "done" })
      })
      expect(said()).toEqual([null, result !== null])
    }
  )

  // Promise JT8. Claim: in the list as it opens, the card of an application I
  // said I never sent reads the same once it is turned down, but for a request
  // still open, which that ends (C1896, C3078). Family: why it was never sent;
  // what was recorded of it before, a request with its brief among them; how
  // that was answered. Proof: every one of them, rendered before and after.
  const NEVER = "Never sent, so nothing to wait for."
  const BEFORE = [
    null,
    "viewed",
    "reply",
    "screen",
    "interview",
    "offer",
    "no-reply-30d",
  ] as const
  it.each(
    (["gave-up", "closed"] as const).flatMap((result) =>
      BEFORE.flatMap((before) =>
        (["done", "scheduled"] as const).map(
          (answer) => [result, before, answer] as const
        )
      )
    )
  )(
    "reads the same of one never sent (%s, %s, %s) once it is turned down (JT8)",
    async (result, before, answer) => {
      await showRecord([], result)
      const { phoneJobs } = await import("@/lib/jobs")
      const { digest } = await import("@/lib/jobs/__tests__/fixture")
      const { sampleBrief } = await import("@some-ui/job-desk/sample")
      const [{ fingerprint }] = digest("2026-10-27").picks
      act(() => {
        if (before === null) return
        phoneJobs().addOutcome(fingerprint, before)
        const id = phoneJobs().getSnapshot().state.log.at(-1)?.id ?? ""
        const name = `job-brief-${id}.json`
        const file = { ...sampleBrief(), outcomeId: id, fingerprint }
        phoneJobs().keeping.briefsFetched([{ name, file }], name, [])
        phoneJobs().answerOutcome(id, { answer })
      })
      const card = (): string | undefined =>
        screen.getByText(/Software Engineer/).closest("li")?.outerHTML
      // The links to what I go through with; this build draws none (`BriefLink`).
      const { goingBriefs } = await import("@/lib/jobs/briefs")
      const { isYours } = await import("@/lib/jobs/course")
      const links = (): ReadonlyArray<string> => {
        const { state } = phoneJobs().getSnapshot()
        return goingBriefs(
          state,
          state.log.map((e) => e.id),
          "2026-12-29"
        )
      }
      const [said, led] = [card(), links()]
      expect(said?.includes(NEVER)).toBe(before === null)
      expect(led).toHaveLength(
        before !== null && isYours(before) && answer === "scheduled" ? 1 : 0
      )
      act(() => {
        phoneJobs().addOutcome(fingerprint, "rejected")
      })
      expect(card()).toBe(said)
      expect(links()).toEqual(led)
      // Asked for, it shows, and nothing says it was never sent.
      showEvery()
      expect(card()).toContain("Rejected")
      expect(card()).not.toContain(NEVER)
    }
  )

  it("while waiting, offers only the outcomes still ahead", async () => {
    await showRecord(["screen"])
    // No deck yet: one kind can't be told, so none is named (JOBMAIL-ACT).
    expect(screen.getByText(/A next step waits on you\./)).toBeTruthy()
    expect(button("Interview")).toBeTruthy()
    expect(button("Screen")).toBeNull()
    // Recording a rejection by hand takes "Show every outcome" (C1896).
    expect(button("Rejected")).toBeNull()
  })

  it("once rejected, offers nothing until I say I heard something since", async () => {
    await showRecord(["screen", "rejected"])
    showEvery()
    expect(screen.getByText("Nothing more to wait for.")).toBeTruthy()
    expect(screen.queryByRole("group", { name: "What happened since" })).toBe(
      null
    )
    act(() => {
      fireEvent.click(
        screen.getByRole("button", { name: "Heard something since?" })
      )
    })
    expect(button("Interview")).toBeTruthy()
    expect(button("Rejected")).toBeNull()
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Interview" }))
    })
    expect(screen.getByText(/An interview waits on you\./)).toBeTruthy()
    expect(button("Heard something since?")).toBeNull()
  })

  it("takes back a rejection said by mistake, and the card waits again", async () => {
    await showRecord(["screen", "rejected"])
    showEvery()
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Rejected Oct 30" }))
    })
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Take it back" }))
    })
    expect(screen.queryByRole("button", { name: "Rejected Oct 30" })).toBeNull()
    expect(screen.getByRole("button", { name: "Screen Oct 30" })).toBeTruthy()
  })

  it("filters by how they stand, says when nothing matches, and pivots into a table", async () => {
    await showRecord(["rejected"])
    const card = (): HTMLElement | null =>
      screen.queryByText("Nothing more to wait for.")
    const chip = (name: RegExp): HTMLElement =>
      screen.getByRole("button", { name })
    expect(chip(/^Waiting 0$/).hasAttribute("disabled")).toBe(true)
    showEvery()
    act(() => {
      fireEvent.click(chip(/^Rejected 1$/))
    })
    expect(chip(/^Rejected 1$/).getAttribute("aria-pressed")).toBe("true")
    expect(card()).toBeTruthy()
    act(() => {
      fireEvent.change(screen.getByRole("searchbox"), {
        target: { value: "no such company" },
      })
    })
    expect(card()).toBeNull()
    expect(screen.getByText("No application matches.")).toBeTruthy()
    act(() => {
      fireEvent.change(screen.getByRole("searchbox"), {
        target: { value: "" },
      })
    })
    act(() => {
      fireEvent.click(
        screen.getByRole("button", { name: "Week of Oct 26: Rejected 1" })
      )
    })
    expect(screen.getByText("Week of Oct 26: Rejected 1")).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Show as table" }))
    })
    expect(
      screen.getByRole("rowheader", { name: "Week of Oct 26" })
    ).toBeTruthy()
  })

  it("keeps a rejection out of sight until I ask for every outcome", async () => {
    await showRecord(["screen", "rejected"])
    expect(screen.queryByText("Nothing more to wait for.")).toBeNull()
    expect(screen.queryByRole("button", { name: /^Rejected/ })).toBeNull()
    expect(screen.queryByText(/Rejected/)).toBeNull()
    expect(screen.getByRole("button", { name: /^All 0$/ })).toBeTruthy()
    showEvery()
    expect(screen.getByRole("button", { name: /^Rejected 1$/ })).toBeTruthy()
    act(() => {
      fireEvent.click(
        screen.getByRole("button", { name: "Show only what’s ahead" })
      )
    })
    expect(screen.queryByText(/Rejected/)).toBeNull()
  })

  it("names no rejection on a card the list shows, once something came after it", async () => {
    await showRecord(["screen", "rejected"])
    showEvery()
    act(() => {
      fireEvent.click(
        screen.getByRole("button", { name: "Heard something since?" })
      )
    })
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Interview" }))
    })
    expect(screen.getByRole("button", { name: "Rejected Oct 30" })).toBeTruthy()
    act(() => {
      fireEvent.click(
        screen.getByRole("button", { name: "Show only what’s ahead" })
      )
    })
    expect(screen.getByText(/An interview waits on you\./)).toBeTruthy()
    expect(screen.queryByText(/Rejected/)).toBeNull()
  })

  it("says nothing is open when every application ended in a rejection", async () => {
    await showRecord(["rejected"])
    expect(screen.getByText("Nothing is open right now.")).toBeTruthy()
  })
})
