/**
 * Each lane's sharing words (LA14, LA15), Settings' readout of what is kept
 * on home, the clear, and Korean's look at the routine's files: each state
 * reads as what is kept where and what waits, and none of them names the
 * machinery behind it.
 */
import { describe, expect, it } from "vitest"

import type { ClearEnd } from "@/lib/home-link/clear"
import type { KeptRun, KeptState } from "@/lib/home-link/kept-model"
import { INITIAL_KEPT } from "@/lib/home-link/kept-model"
import type { LetGoEnd } from "@/lib/home-link/study-let-go"
import type { LaneFacts } from "@/lib/home-link/words"
import * as words from "@/lib/home-link/words"
import { CLEAR, laneView, lastLook, LET_GO, WORDS } from "@/lib/home-link/words"
import { HOW_ORDER, MARK_WORDS, WHERE_ORDER } from "@/lib/sharing-marks"
import { REFUSAL_KINDS } from "@/lib/voice-home/model"

import { MACHINERY } from "./machinery"

const runs: Array<KeptState> = [
  INITIAL_KEPT,
  { ...INITIAL_KEPT, running: true },
  ...(
    [
      { kind: "synced", at: 1 },
      { kind: "unreachable", at: 1 },
      { kind: "stopped" },
      { kind: "busy" },
      { kind: "unpaired" },
      { kind: "forgotten" },
      { kind: "failed", why: "busy" },
      { kind: "failed", why: "full" },
      { kind: "failed", why: "refused" },
      { kind: "failed", why: "fault" },
      // An earlier build's run end for want of room (before VO3, #3975).
      { kind: "failed", why: "room" },
      { kind: "failed", why: "an entry: home answered 500" },
    ] satisfies Array<KeptRun>
  ).map((last) => ({ ...INITIAL_KEPT, last })),
]

const facts = (over: Partial<LaneFacts> = {}): LaneFacts => ({
  pairing: "unpaired",
  held: {},
  refused: {},
  waiting: 0,
  run: INITIAL_KEPT,
  hidden: 0,
  pulled: true,
  serves: null,
  away: null,
  blocked: null,
  ...over,
})

function every(): Array<LaneFacts> {
  const all: Array<LaneFacts> = []
  for (const pairing of ["reading", "unpaired", "paired"] as const) {
    for (const held of [{}, { sessions: 3, shelf: 1, jobs: 4 }]) {
      for (const run of runs) {
        all.push(
          facts({
            pairing,
            held,
            refused: { shelf: 2, aph: 1, jobs: 1 },
            waiting: 3,
            run,
            hidden: 1,
            pulled: false,
          })
        )
      }
    }
  }
  for (const serves of ["updating", "not-yet", "too-old"] as const) {
    all.push(facts({ pairing: "paired", waiting: 3, serves }))
  }
  all.push(
    facts({
      pairing: "paired",
      waiting: 3,
      run: { ...INITIAL_KEPT, last: { kind: "unreachable", at: 1 } },
      away: { since: Date.UTC(2026, 10, 12, 20), now: Date.UTC(2026, 10, 13) },
    })
  )
  return all
}

/** What a word-making function says of 2 and a host; nothing for one that takes more. */
function saidOf(fn: unknown): Array<string> {
  if (typeof fn !== "function") return []
  try {
    const said: unknown = fn(2, "home.example")
    return typeof said === "string" ? [said] : []
  } catch {
    return []
  }
}

/** Every string in `value`, and what each of its counting words says of 2. */
function stringsOf(value: unknown): Array<string> {
  if (typeof value === "string") return [value]
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap((v: unknown) =>
      typeof v === "function" ? saidOf(v) : stringsOf(v)
    )
  }
  return []
}

describe("each lane's sharing words", () => {
  it("never name the machinery", () => {
    const said = Object.values(WORDS).flatMap((lane) =>
      every().flatMap((f) => {
        const view = laneView(lane, f)
        return [
          view.word,
          view.line,
          ...view.rows.flatMap((row) => [row.label, row.value, ...row.more]),
          ...view.notes,
        ]
      })
    )
    // The sharing marks' words live outside the link (`lib/sharing-marks`).
    const fixed = [
      ...[...Object.values(words), MARK_WORDS].flatMap(stringsOf),
      ...[1, 2].flatMap((gone) => words.unsentLines({ gone })),
    ]

    const named = [...said, ...fixed].filter((text) => MACHINERY.test(text))
    expect(fixed.length).toBeGreaterThan(30)
    expect(named).toEqual([])
    // The pattern is not vacuous: each of these must match.
    for (const old of [
      "Last sync: 10:42",
      "home answered 429",
      "Reads from home.lan",
      "Until home.lan answers, this shows only what this phone hasn't sent.",
    ]) {
      expect(MACHINERY.test(old)).toBe(true)
    }
  })

  it("says phone only until paired, and that nothing waits for a pairing", () => {
    const view = laneView(WORDS.practice, facts({ waiting: 2 }))
    expect(view).toMatchObject({ where: "phone", how: null })
    expect(view.line).toContain("Pair this phone with home")
    expect(view.rows.map((row) => row.value)).toEqual([
      "Only on this phone",
      "Only on this phone",
      "Only on this phone",
      "Only on this phone",
      "Only on this phone",
      "Only on this phone",
    ])
  })

  it("says of no row where its records are, held before or not, while the pairing is read (PO1)", () => {
    for (const lane of Object.values(WORDS))
      for (const held of [{}, { sessions: 3, jobs: 4, voice: 2 }]) {
        const view = laneView(lane, facts({ pairing: "reading", held }))
        expect(view.where).toBe("checking")
        for (const row of view.rows)
          expect(row).toMatchObject({ value: "Checking", on: "unread" })
      }
  })

  it("says partly on home once sent and not paired now", () => {
    const view = laneView(
      WORDS.practice,
      facts({ held: { sessions: 3, shelf: 0 } })
    )
    expect(view).toMatchObject({ where: "partly", how: null })
    expect(view.rows[0]).toMatchObject({
      value: "3 on home",
      on: "home",
      more: ["New ones stay on this phone."],
    })
  })

  it("never says a part of what home has is all of it, or that none is there", () => {
    const say = (
      pairing: LaneFacts["pairing"],
      quickfirePicks: number
    ): ReadonlyArray<string | undefined> => {
      const view = laneView(
        WORDS.quickfire,
        facts({ pairing, held: { quickfirePicks } })
      )
      return [view.where, view.word, view.rows[0]?.value]
    }
    expect(say("unpaired", 7)).toEqual([
      "partly",
      "Partly on home",
      "Some on home",
    ])
    expect(say("unpaired", 0)).toEqual([
      "phone",
      "Not paired",
      "New ones stay here",
    ])
    expect(say("paired", 7)[2]).toBe("Kept on home")
    expect(say("paired", 0)[2]).toBe("Kept on home")
  })

  it("is all clear only with nothing waiting and nothing refused (WOR1)", () => {
    const synced = { ...INITIAL_KEPT, last: { kind: "synced", at: 1 } } as const
    for (const lane of Object.values(WORDS)) {
      const [{ kind }] = lane.rows
      for (const waiting of [0, 1]) {
        for (const refused of [0, 1]) {
          const view = laneView(
            lane,
            facts({
              pairing: "paired",
              run: synced,
              waiting,
              refused: { [kind]: refused },
            })
          )
          expect(view.how === "current").toBe(waiting + refused === 0)
        }
      }
    }
  })

  it("says how much is on home, and what home didn't take, when nothing waits", () => {
    const view = laneView(
      WORDS.practice,
      facts({
        pairing: "paired",
        held: { sessions: 3, shelf: 1, reflections: 4, prompts: 2 },
        refused: { shelf: 2 },
        run: { ...INITIAL_KEPT, last: { kind: "synced", at: 1 } },
      })
    )
    expect(view).toMatchObject({
      where: "kept",
      how: "refused",
      word: "Not all taken",
      line: "Kept on home, but home didn't take 2.",
    })
    expect(view.rows.map((row) => row.value)).toEqual([
      "3 on home",
      "1 on home",
      "4 on home",
      "2 on home",
      // Not counted: the notes around sessions, some of which leave this phone
      // once home holds them, and the shop's hunches.
      "Kept on home",
      "Kept on home",
    ])
    expect(view.rows[1]?.more).toEqual(["Home didn't take 2."])
  })

  it("says kept on home, with nothing to tell, before the first send", () => {
    const view = laneView(
      WORDS.jobs,
      facts({ pairing: "paired", held: { jobs: 0 } })
    )
    expect(view).toMatchObject({
      where: "kept",
      how: null,
      word: "Kept on home",
    })
    expect(view.rows[0]).toMatchObject({
      value: "None on home yet",
      on: "none",
    })
  })

  it("says a fault on this phone as the phone's, not home's", () => {
    const fault = facts({
      pairing: "paired",
      run: { ...INITIAL_KEPT, last: { kind: "failed", why: "fault" } },
    })
    expect(laneView(WORDS.jobs, fault)).toMatchObject({
      where: "kept",
      how: "fault",
      word: "Didn't go",
    })
    expect(laneView(WORDS.jobs, fault).line).toMatch(
      /^Something on this phone went wrong\./
    )
  })

  it("says a voice note this phone failed to copy as the phone's, with what waits (LA14)", () => {
    const ran = (why: string, waiting: number): LaneFacts =>
      facts({
        pairing: "paired",
        waiting,
        run: { ...INITIAL_KEPT, last: { kind: "failed", why } },
      })
    expect(laneView(WORDS.voice, ran("fault", 1)).line).toBe(
      "Something on this phone went wrong. 1 voice note, idea, episode note or video waits on this phone and goes next time."
    )
    expect(
      laneView(WORDS.voice, facts({ pairing: "paired", waiting: 1 })).line
    ).toBe(
      "1 voice note, idea, episode note or video waits on this phone. It goes to home while the app is open."
    )
  })

  it("says home was busy, with what waits, for every lane", () => {
    const busy = facts({
      pairing: "paired",
      waiting: 2,
      run: { ...INITIAL_KEPT, last: { kind: "failed", why: "busy" } },
    })
    expect(laneView(WORDS.practice, busy)).toMatchObject({
      where: "kept",
      how: "busy",
      word: "Home busy",
      line: "Home is busy right now. 2 items wait on this phone and go next time.",
    })
    expect(laneView(WORDS.aph, busy).line).toBe(
      "Home is busy right now. 2 changes wait on this phone and go next time."
    )
  })

  it("says home doesn't work with this version over a send that didn't go, after pairing again, and only while paired (#2843)", () => {
    const failed = {
      ...INITIAL_KEPT,
      last: { kind: "failed", why: "fault" },
    } as const
    const cases = [
      ["updating", "Home is updating to work with this version of the app."],
      ["not-yet", "Home can't work with this version of the app yet."],
      ["too-old", "This app is older than home. Install the newest version."],
    ] as const
    for (const [serves, line] of cases) {
      expect(
        laneView(
          WORDS.practice,
          facts({ pairing: "paired", serves, run: failed })
        )
      ).toMatchObject({ where: "kept", how: serves, line })
      expect(
        laneView(
          WORDS.practice,
          facts({
            pairing: "paired",
            serves,
            run: { ...INITIAL_KEPT, last: { kind: "unreachable", at: 1 } },
          })
        ).how
      ).toBe(serves)
      expect(
        laneView(
          WORDS.practice,
          facts({
            pairing: "paired",
            serves,
            run: { ...INITIAL_KEPT, last: { kind: "forgotten" } },
          })
        ).how
      ).toBe("forgotten")
      expect(
        laneView(WORDS.practice, facts({ pairing: "unpaired", serves })).how
      ).toBeNull()
    }
    expect(
      laneView(
        WORDS.practice,
        facts({ pairing: "paired", serves: "fits", run: failed })
      ).how
    ).toBe("fault")
  })

  it("says what aph holds aside, and what it shows before home answers", () => {
    const view = laneView(
      WORDS.aph,
      facts({ pairing: "paired", hidden: 2, pulled: false })
    )
    expect(view.notes).toEqual([
      "2 changes on this phone clash with home's record and aren't shown.",
      "Until home answers, this shows only what this phone hasn't sent yet.",
    ])
  })
})

describe("the clear's words", () => {
  it("says each end in the person's terms", () => {
    const ends: Array<ClearEnd> = [
      { kind: "cleared", freed: 2, kept: 0 },
      { kind: "cleared", freed: 1, kept: 1 },
      { kind: "cleared", freed: 0, kept: 2 },
      { kind: "nothing" },
      { kind: "unreachable" },
      { kind: "forgotten" },
      { kind: "busy" },
      { kind: "stopped" },
      { kind: "not-cleared", error: new Error("locked") },
    ]
    const lines = ends.map((end) => CLEAR.ended(end, "home.example"))
    expect(new Set(lines).size).toBe(lines.length)
    expect(lines[1]).toBe(
      "Cleared 1 finished session from this phone. 1 stays here: home.example doesn't hold it as it is yet."
    )
    expect(lines[2]).toBe(
      "Nothing left this phone. 2 stay here: home.example doesn't hold them as they are yet."
    )
    // The sweep above can't call `ended` with an end: it says these here.
    expect(lines.filter((line) => MACHINERY.test(line))).toEqual([])
  })
})

describe("the study list's Let it go", () => {
  it("says each end in the person's terms, and what the confirm promises", () => {
    const ends: Array<LetGoEnd> = [
      { kind: "kept-home" },
      { kind: "deleted" },
      { kind: "missing" },
      { kind: "off-list" },
      { kind: "not-held" },
      { kind: "changed" },
      { kind: "unreachable" },
      { kind: "forgotten" },
      { kind: "busy" },
      { kind: "phone-busy" },
      { kind: "stopped" },
      { kind: "refused", error: new Error("500") },
      { kind: "unpaired" },
      { kind: "unreadable" },
      { kind: "not-let-go", held: true, error: new Error("locked") },
      { kind: "not-let-go", held: false, error: new Error("locked") },
      { kind: "still-listed" },
    ]
    const lines = ends.map((end) => LET_GO.ended(end, "home.example"))
    expect(new Set(lines).size).toBe(lines.length)
    expect(lines[0]).toBe("Gone from this phone. home.example keeps it.")
    // Whose busy it is: home's answer, or this phone's own sending.
    expect(lines[8]).toBe(
      "home.example is busy just now. Try again in a minute; it stays on this phone."
    )
    expect(lines[9]).toBe(
      "This phone is busy sending to home.example. Try again in a minute; it stays on this phone."
    )
    expect(lines[13]).toBe(
      "This phone couldn't read its pairing with home just now, so it stays here. Try again."
    )
    // One home alone had: said as of its last answer, since it isn't asked.
    expect(lines[3]).toBe(
      "Off this phone's list. Nothing was deleted on home.example, which had it when it last answered."
    )
    expect(LET_GO.offList("Evening reading", "home.example")).toBe(
      '"Evening reading" leaves this phone\'s list. Nothing is deleted on home.example, which had it when it last answered.'
    )
    // Every end but those that left says the session is still here.
    expect(
      lines
        .filter((_, i) => i > 3)
        .every((line) => /stays|still here/.test(line))
    ).toBe(true)
    const asked = [
      LET_GO.question("Evening reading", "home", "home.example"),
      LET_GO.question("Evening reading", "phone-only", "home"),
    ]
    expect(asked).toEqual([
      '"Evening reading" leaves this phone, and home.example keeps it. If home.example can\'t, it stays here.',
      '"Evening reading" leaves this phone, and can\'t be brought back.',
    ])
    // The phone-full offer asks the same let-go in its own words (PF1); the
    // host, "home" while the pairing is unsure, never opens a sentence.
    const offered = [
      LET_GO.room.question(
        "Evening reading",
        "9/1/2026",
        "home",
        "home.example"
      ),
      LET_GO.room.question("Evening reading", "9/1/2026", "home", "home"),
      LET_GO.room.question("Evening reading", "9/1/2026", "phone-only", "home"),
    ]
    expect(offered).toEqual([
      "Remove “Evening reading” (finished 9/1/2026) to make room? It leaves this phone, and home.example keeps it. If home.example can't, it stays here.",
      "Remove “Evening reading” (finished 9/1/2026) to make room? It leaves this phone, and home keeps it. If home can't, it stays here.",
      "Remove “Evening reading” (finished 9/1/2026) to make room? It leaves this phone, and can't be brought back.",
    ])
    expect(offered.filter((line) => /(^|[.?!] )home/.test(line))).toEqual([])
    expect(
      [
        ...lines,
        ...asked,
        ...offered,
        LET_GO.working("home.example"),
        LET_GO.room.working,
      ].filter((line) => MACHINERY.test(line))
    ).toEqual([])
  })
})

describe("the routine's files in Korean", () => {
  it("says every look in the person's terms", () => {
    const looks = [
      lastLook(null),
      ...(["read", "busy", "unreachable", "forgotten", "failed"] as const).map(
        (kind) => lastLook({ kind, at: 1 }, () => "18 Oct, 10:42")
      ),
    ]
    expect(new Set(looks).size).toBe(looks.length)
    expect(lastLook({ kind: "read", at: 1 }, () => "18 Oct, 10:42")).toBe(
      "Last looked at home 18 Oct, 10:42."
    )
  })

  it("gives every state of the mark its own pair of marks, and every mark a state", () => {
    const last = (run: KeptRun): KeptState => ({ ...INITIAL_KEPT, last: run })
    const kept = (run: KeptState, waiting = 0): LaneFacts =>
      facts({ pairing: "paired", waiting, run })
    // One of each branch `laneView` can take.
    const states: ReadonlyArray<LaneFacts> = [
      facts({ pairing: "reading" }),
      facts(),
      facts({ held: { aph: 3 } }),
      kept(INITIAL_KEPT),
      kept(last({ kind: "synced", at: 1 })),
      kept(INITIAL_KEPT, 2),
      kept({ ...INITIAL_KEPT, running: true }),
      kept(last({ kind: "busy" })),
      kept(last({ kind: "forgotten" })),
      kept(last({ kind: "unreachable", at: 1 })),
      kept(last({ kind: "unpaired" })),
      kept(last({ kind: "failed", why: "busy" })),
      kept(last({ kind: "failed", why: "full" })),
      kept(last({ kind: "failed", why: "refused" })),
      kept(last({ kind: "failed", why: "fault" })),
      facts({
        pairing: "paired",
        run: last({ kind: "unreachable", at: 1 }),
        blocked: "name",
      }),
      kept(last({ kind: "failed", why: "an entry" })),
      facts({ pairing: "paired", serves: "updating" }),
      facts({ pairing: "paired", serves: "not-yet" }),
      facts({ pairing: "paired", serves: "too-old" }),
    ]
    const views = states.map((f) => laneView(WORDS.aph, f))
    const marks = views.map((v) => `${v.where} ${v.how ?? "-"}`)
    expect(new Set(marks).size).toBe(states.length)
    expect(new Set(views.map((v) => v.line)).size).toBe(states.length)
    expect(new Set(views.map((v) => v.where))).toEqual(new Set(WHERE_ORDER))
    expect(new Set(views.flatMap((v) => v.how ?? []))).toEqual(
      new Set(HOW_ORDER)
    )
  })

  it("says up to date only once home has answered, whatever the lane and however its last run ended (UTD1)", () => {
    const ends = {
      synced: [{ kind: "synced", at: 1 }],
      forgotten: [{ kind: "forgotten" }],
      failed: [
        "busy",
        "full",
        "name-taken",
        "refused",
        "fault",
        "an entry",
      ].map((why) => ({ kind: "failed", why })),
      unreachable: [{ kind: "unreachable", at: 1 }],
      stopped: [{ kind: "stopped" }],
      busy: [{ kind: "busy" }],
      unpaired: [{ kind: "unpaired" }],
    } satisfies {
      [K in KeptRun["kind"]]: ReadonlyArray<Extract<KeptRun, { kind: K }>>
    }
    for (const lane of Object.values(WORDS))
      for (const run of [null, ...Object.values(ends).flat()])
        for (const waiting of [0, 2])
          for (const refused of [0, 1]) {
            const view = laneView(
              lane,
              facts({
                pairing: "paired",
                waiting,
                refused: { [lane.rows[0].kind]: refused },
                run: { ...INITIAL_KEPT, last: run },
              })
            )
            const isKnown =
              run?.kind === "synced" && waiting === 0 && refused === 0
            expect(view.how === "current").toBe(isKnown)
            expect(view.line.includes("Up to date")).toBe(isKnown)
          }
  })

  it("says a lane turned away for another's run waits its turn, and one cut off isn't finished", () => {
    const line = (kind: "busy" | "stopped"): string =>
      laneView(
        WORDS.jobs,
        facts({
          pairing: "paired",
          run: { ...INITIAL_KEPT, last: { kind } },
        })
      ).line
    expect(line("busy")).toMatch(/^Waiting its turn\./)
    expect(line("stopped")).toMatch(/^Stopped before home had answered\./)
  })

  it("says a record on a phone that isn't paired now, never up to date", () => {
    const view = laneView(
      WORDS.jobs,
      facts({
        pairing: "paired",
        waiting: 1,
        run: { ...INITIAL_KEPT, last: { kind: "unpaired" } },
      })
    )
    expect(view).toMatchObject({ how: "unpaired", word: "Not paired" })
    expect(view.line).toBe(
      "This phone isn't paired with home now. Pair it in Settings. 1 item waits on this phone and goes next time."
    )
  })
})

describe("away from home (AW1)", () => {
  const unreachable: KeptState = {
    ...INITIAL_KEPT,
    last: { kind: "unreachable", at: 1 },
  }

  it("says since when, in place of no answer, with what waits", () => {
    const since = Date.UTC(2026, 10, 13, 19, 57)
    const view = laneView(
      WORDS.practice,
      facts({
        pairing: "paired",
        waiting: 2,
        run: unreachable,
        away: { since, now: since + 60_000 },
      })
    )
    expect(view.word).toBe("Away")
    expect(view.line).toMatch(/^Away from home since .+\. /)
    expect(view.line).toContain("wait on this phone and go next time.")
  })

  it("says home didn't answer when the phone is not away", () => {
    expect(
      laneView(WORDS.practice, facts({ pairing: "paired", run: unreachable }))
        .word
    ).toBe("No answer")
  })
})

describe("a request that couldn't reach home, though home may be there (NA1)", () => {
  it("is never said as away, even within the hold, and says which it was in the person's terms", () => {
    const blocked = (reason: "name" | "trust" | "door" | "held"): LaneFacts =>
      facts({
        pairing: "paired",
        waiting: 2,
        // A run that met it, or one the link held back for it since.
        run: { ...INITIAL_KEPT, last: { kind: "unreachable", at: 2 } },
        blocked: reason,
        away: { since: 1, now: 2 },
      })
    const views = (["name", "trust", "door", "held"] as const).map((reason) =>
      laneView(WORDS.aph, blocked(reason))
    )
    for (const view of views) {
      expect(view.how).toBe("blocked")
      expect(view.line).not.toMatch(/away/i)
      expect(view.line).not.toMatch(MACHINERY)
      expect(view.line).toMatch(/on this phone and go next time/)
    }
    expect(views[0]?.line).toMatch(
      /couldn't look up home's name on this network/
    )
    // Only what the phone knows (#3411): its lookup failed, not why.
    expect(views[0]?.line).not.toMatch(/router|blocking/i)
    expect(views[1]?.line).toMatch(/doesn't trust home's certificate/)
    expect(views[2]?.line).toMatch(/home itself isn't answering/)
    // NA2 (#3411): the phone's own settings for the app, named as the
    // person finds them, with no word of how the phone routes it.
    expect(views[3]?.line).toMatch(/isn't letting this app go online/)
    expect(views[3]?.line).toMatch(/mobile data, Wi-Fi, battery/)
    expect(views[3]?.line).not.toMatch(/network|route|uid|blocked/i)
    // Once nothing is blocked, the same run is away again.
    expect(
      laneView(WORDS.aph, {
        ...blocked("name"),
        blocked: null,
      }).line
    ).toMatch(/^Away from home since/)
  })
})

describe("the voice notes home didn't take (GWB23)", () => {
  const note = {
    id: "n1",
    of: "game" as const,
    ref: "401772981",
    at: "2026-12-07T21:04:00.000Z",
    contentType: "audio/webm",
  }

  it("says what each is, when it was recorded, and why in the person's terms", () => {
    const lines = [
      ...REFUSAL_KINDS.map((because) =>
        words.refusedLine({ id: "n1", why: "x", because, note })
      ),
      words.refusedLine({ id: "n2", why: "home answered 422" }),
    ]
    expect(lines[0]).toMatch(
      /^A game bite recorded .+: its copy for home wasn't on this phone\.$/u
    )
    // A time that doesn't read is left unsaid.
    expect(
      words.refusedLine({
        id: "n3",
        why: "x",
        because: "fields",
        note: { ...note, at: "later" },
      })
    ).toBe("A game bite: home couldn't read what it's about.")
    expect(lines.at(-1)).toBe("A voice note: home didn't take it.")
    // What home couldn't read is named, in words, each once (#4250).
    const refusedFor = (why: string): string =>
      words.refusedWhy({ id: "n4", why, because: "fields" })
    expect(refusedFor("seq not an offer's number: a whole number from 0")).toBe(
      "home couldn't read the number of the offer that was on screen."
    )
    expect(refusedFor("unit not known; unitSide not a team's code")).toBe(
      "home couldn't read which unit it's about or which team it's about."
    )
    expect(refusedFor("newer not a thing this build knows")).toBe(
      "home couldn't read what it's about."
    )
    // Every field a note says of itself that home checks (paulgsc/server, `voice_repo::describe`).
    for (const field of "of ref at contentType how scenario seq strip context watching started offset mode catalog unit unitSide tz".split(
      " "
    )) {
      const said = refusedFor(`${field} x`)
      expect([field, said]).not.toEqual([
        field,
        "home couldn't read what it's about.",
      ])
      expect(MACHINERY.test(said)).toBe(false)
    }
    // Home's own words never reach a row.
    expect(lines.filter((line) => MACHINERY.test(line))).toEqual([])
    expect(lines.some((line) => line.includes("422"))).toBe(false)
  })
})
