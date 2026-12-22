/** @vitest-environment node */
import { frameAt, prepare } from "@burn-ins/lib/burn-in"
import { ITEM, valueProblem } from "@burn-ins/lib/cards"
import { LANDSCAPE, PORTRAIT, type FrameSize } from "@burn-ins/lib/geometry"
import { SAMPLES, STILL_SAMPLE_MS } from "@burn-ins/lib/samples"
import type { TerminalFrame } from "@burn-ins/lib/terminal"
import {
  logLineProblem,
  MOST_LINES,
  MOST_LOG_LINES,
  TYPING,
} from "@burn-ins/lib/terminal"
import { describe, expect, it } from "vitest"
import { z } from "zod"

/** A card's params with the stamp the renderer gives every card. */
const stamped = (params: object): object => ({
  stamp: { sources: ["paulgsc/dotfiles@91cb11b"], date: "2026-11-13" },
  ...params,
})

const terminal = (
  params: object,
  frame: FrameSize = LANDSCAPE,
  design = "terminal-v1"
): ReturnType<typeof prepare> =>
  prepare({ kind: "terminal", design, params: stamped(params) }, frame)

const at = (
  params: object,
  t: number,
  design = "terminal-v1"
): TerminalFrame => {
  const p = terminal(params, LANDSCAPE, design)
  if (!p.ok) throw new Error(p.problems.join("; "))
  const f = frameAt(p.value, t)
  if (f.kind !== "terminal") throw new Error(f.kind)
  return f.frame
}

/** Vlog 0's "where values live" card. */
const WHERE_VALUES_LIVE = {
  kicker: "TERMINAL · WHERE VALUES LIVE",
  title: "Each value has one home, and the card shows none",
  bar: "deploy/",
  lines: [
    { keyword: "deploy/", comment: "  # one tree per machine", badge: "main" },
    {
      keyword: "  secrets.yaml",
      comment: "  # sops, ENC[…] only",
      badge: "main",
    },
    { text: "  DATABASE_URL=ENC[AES256_GCM,data:…]", badge: "main" },
    { text: "  API_TOKEN=<from the vault>", badge: "pr" },
    { prompt: "$", keyword: "sops edit deploy/secrets.yaml", badge: "you" },
  ],
}

describe("the terminal card", () => {
  it("draws vlog 0's card from its params alone, a line at a time", () => {
    expect(at(WHERE_VALUES_LIVE, ITEM.leadMs - 1).rows).toEqual([])
    const all = at(WHERE_VALUES_LIVE, 60_000).rows
    expect(all.map((r) => r.spans.map((s) => s.text).join(""))).toEqual([
      "deploy/  # one tree per machine",
      "  secrets.yaml  # sops, ENC[…] only",
      "  DATABASE_URL=ENC[AES256_GCM,data:…]",
      "  API_TOKEN=<from the vault>",
      "$ sops edit deploy/secrets.yaml",
    ])
    expect(all.every((r) => r.opacity === 1 && r.badge?.open === null)).toBe(
      true
    )
  })

  it("spells out each new state's badge on its first line only, moving that line's text aside", () => {
    // The fourth line's ◧ is held open; the first line's ■ closed long ago.
    const t = ITEM.leadMs + 3 * ITEM.gapMs + 1300
    const [first, second, , fourth] = at(WHERE_VALUES_LIVE, t).rows
    expect(first?.badge?.open).toBeNull()
    expect(second?.badge?.open).toBeNull()
    expect(fourth?.badge?.open?.amount).toBe(1)
    expect(fourth?.x).toBeGreaterThan(first?.x ?? Infinity)
    const seen = at({ ...WHERE_VALUES_LIVE, badgesSeen: ["pr"] }, t).rows[3]
    expect(seen?.badge?.open).toBeNull()
    expect(seen?.x).toBe(first?.x)
  })

  it.each([
    ["  GITHUB_TOKEN=ghp_abc123", "GITHUB_TOKEN"],
    ["export db_pass=hunter2", "db_pass"],
    ['env "KEY=value" run', "KEY"],
    ['export API_KEY="sk-live-abc"', "API_KEY"],
    ["export API_KEY='sk-live-abc'", "API_KEY"],
    ["export TOKEN=`cat f`", "TOKEN"],
    ["TOKEN=<x>sk-live-abc", "TOKEN"],
    ["TOKEN=ENC[x]plain", "TOKEN"],
    ["A=<x>,B=secret", "A"],
    ['KEY=""sk-live-abc', "KEY"],
    ["KEY=''sk-live-abc", "KEY"],
    ['KEY="<x>"sk-live', "KEY"],
    ['KEY="…"hunter2', "KEY"],
  ])("refuses a line that gives a value: %s", (text, name) => {
    const p = terminal({ title: "Values", lines: [{ text }] })
    expect(p.ok ? [] : p.problems).toEqual([
      `the terminal burn-in (terminal-v1): line 1 gives ${name} a value; a card shows a placeholder, never a value`,
    ])
  })

  it("spells out the badge of the line that appears first, whatever the order they're listed in", () => {
    const lines = [
      { text: "later", badge: "pr", atMs: 3000 },
      { text: "first", badge: "pr", atMs: 0 },
    ]
    const f = at({ title: "Order", lines }, 3500)
    expect(f.rows.map((r) => r.badge?.open === null)).toEqual([true, true])
    expect(
      at({ title: "Order", lines }, 500).rows[1]?.badge?.open
    ).not.toBeNull()
  })

  it("never reads a placeholder across two lines", () => {
    expect(valueProblem("KEY=<x\nB=sk-live-abc>")).toBe("KEY")
    const p = terminal({
      kicker: "KEY=<x",
      title: "B=sk-live-abc>",
      lines: [{ text: "x" }],
    })
    expect(p.ok).toBe(false)
  })

  it.each([
    ['export KEY="', 'sk-live-abc"'],
    ["export KEY='", "sk-live-abc'"],
    ["export KEY=", "sk-live-abc"],
  ])(
    "refuses a value that opens in the kicker and closes in the title: %s",
    (k, title) => {
      const p = terminal({ kicker: k, title, lines: [{ text: "x" }] })
      expect(p.ok).toBe(false)
    }
  )

  it.each([
    ["SET KEY=<token>", "Rotate it weekly"],
    ["SET KEY=ENC[x]", "then deploy"],
    ["SET KEY=", "<token>"],
  ])("lets a placeholder in the kicker sit over any title: %s", (k, title) => {
    expect(terminal({ kicker: k, title, lines: [{ text: "x" }] }).ok).toBe(true)
  })

  it("refuses a heading that gives a value", () => {
    const p = terminal({
      title: "Set API_KEY=sk-live-abc",
      lines: [{ text: "x" }],
    })
    expect(p.ok ? [] : p.problems).toEqual([
      "the terminal burn-in (terminal-v1): the heading gives API_KEY a value; a card shows a placeholder, never a value",
    ])
  })

  it.each([
    "KEY=",
    "KEY=…",
    "KEY=<placeholder>",
    'KEY=""',
    'KEY="<placeholder>"',
    "KEY=<a> && OTHER=…",
    "KEY=<from the vault, path=prod>",
    "KEY=ENC[AES256_GCM,data:…]",
    "--retries=3",
    "a == b",
  ])("lets a placeholder or no assignment through: %s", (text) => {
    expect(valueProblem(text)).toBeNull()
  })

  it("refuses, naming it, a line too long for the window, a character its type lacks, and more lines than fit", () => {
    const long = "x".repeat(60)
    const p = terminal(
      {
        title: "Too much",
        lines: [
          { text: "ok" },
          { text: long },
          { text: "Grafana → UPGRADES" },
          ...Array.from({ length: 9 }, () => ({ text: "ok" })),
        ],
      },
      PORTRAIT
    )
    expect(p.ok ? [] : p.problems).toEqual([
      "the terminal burn-in (terminal-v1): line 2 doesn't fit the window",
      `the terminal burn-in (terminal-v1): line 3 has "→", which the card's type can't draw`,
    ])
    const crowded = terminal({
      title: "Crowded",
      lines: Array.from({ length: 8 }, () => ({ text: "ok" })),
    })
    expect(crowded.ok ? [] : crowded.problems).toEqual([
      "the terminal burn-in (terminal-v1): 8 lines don't fit the window",
    ])
  })

  describe("terminal-v2, which types its commands (#3476)", () => {
    const lead = ITEM.leadMs + TYPING.leadMs
    /** When a command of `n` characters, appearing at `at`, lets the next line come. */
    const free = (at: number, n: number): number =>
      at + TYPING.leadMs + n * TYPING.charMs + TYPING.afterMs
    /** The diagnosis essay's first look: a command, what it prints, then the next. */
    const LOGS = {
      kicker: "TERMINAL · ON HOME",
      title: "What the render worker said",
      bar: "home",
      lines: [
        { prompt: "$", keyword: "docker logs", text: " render", badge: "main" },
        {
          text: "render: waits for room on home",
          badge: "you",
          atMs: free(ITEM.leadMs, 18),
        },
        {
          prompt: "$",
          keyword: "ls",
          text: " /essays",
          comment: "  # given?",
          atMs: free(ITEM.leadMs, 18) + ITEM.gapMs,
        },
      ],
    }
    const v2 = (t: number): TerminalFrame => at(LOGS, t, "terminal-v2")
    const said = (f: TerminalFrame): ReadonlyArray<string> =>
      f.rows.map((r) => r.spans.map((s) => s.text).join(""))

    it("shows the prompt first, then types the command a character at a time behind a cursor", () => {
      expect(said(v2(ITEM.leadMs))).toEqual(["$ "])
      expect(said(v2(lead))).toEqual(["$ d"])
      expect(said(v2(lead + 5 * TYPING.charMs))).toEqual(["$ docker"])
      expect(v2(lead + 5 * TYPING.charMs).rows[0]?.cursor).not.toBeNull()
      const typed = lead + 18 * TYPING.charMs
      expect(said(v2(typed))).toEqual(["$ docker logs render"])
      expect(v2(typed).rows[0]?.cursor).toBeNull()
    })

    it("shows each line at the time v1 gives it, and a comment once its command is typed", () => {
      for (const t of [0, 800, 1500, 2600, 3600, 5000, 60_000])
        expect(
          v2(t).rows.map((r) => [r.line, r.y, r.opacity, r.badge])
        ).toEqual(
          at(LOGS, t).rows.map((r) => [r.line, r.y, r.opacity, r.badge])
        )
      expect(said(v2(60_000))).toEqual([
        "$ docker logs render",
        "render: waits for room on home",
        "$ ls /essays  # given?",
      ])
      expect(v2(60_000).rows.every((r) => r.cursor === null)).toBe(true)
    })

    it("refuses a line that would appear while a command is still typing, naming when it may", () => {
      const early = terminal(
        {
          title: "Too soon",
          lines: [
            { prompt: "$", keyword: "docker logs", text: " render" },
            { text: "render: waits for room on home" },
          ],
        },
        LANDSCAPE,
        "terminal-v2"
      )
      expect(early.ok ? [] : early.problems).toEqual([
        `the terminal burn-in (terminal-v2): line 2 appears while line 1 is still typing: give it an atMs of ${free(ITEM.leadMs, 18)} or later`,
      ])
      // v1 draws the same card.
      expect(
        terminal(
          {
            title: "Too soon",
            lines: [
              { prompt: "$", keyword: "docker logs", text: " render" },
              { text: "render: waits for room on home" },
            ],
          },
          LANDSCAPE
        ).ok
      ).toBe(true)
    })

    it("types nothing on a card with no prompt, which draws as v1 draws it", () => {
      const plain = {
        ...WHERE_VALUES_LIVE,
        lines: WHERE_VALUES_LIVE.lines.filter((l) => !("prompt" in l)),
      }
      for (const t of [0, 900, 2000, 3500, 60_000])
        expect(at(plain, t, "terminal-v2")).toEqual(at(plain, t, "terminal-v1"))
    })

    it("draws the same frame for the same card at the same moment, pinned", () => {
      const f = v2(lead + 5 * TYPING.charMs)
      expect(f.rows).toEqual([
        {
          line: 0,
          x: f.rows[0]?.x,
          y: f.rows[0]?.y,
          spans: [
            { text: "$ ", colour: expect.any(String), part: "prompt" },
            { text: "docker", colour: expect.any(String), part: "keyword" },
          ],
          opacity: 1,
          badge: expect.anything(),
          cursor: {
            x: (f.rows[0]?.x ?? 0) + 8 * 28 * 0.6,
            y: expect.any(Number),
            width: 28 * 0.6,
            height: 28 * 1.15,
          },
        },
      ])
      expect(JSON.stringify(v2(2345))).toBe(
        JSON.stringify(at(structuredClone(LOGS), 2345, "terminal-v2"))
      )
    })

    it("shows the sample whole, typed, within the preview's length, under both designs", () => {
      const sample = z
        .object({ lines: z.array(z.unknown()) })
        .passthrough()
        .parse(SAMPLES.terminal)
      for (const design of ["terminal-v1", "terminal-v2"]) {
        const end = at(sample, STILL_SAMPLE_MS - 1, design)
        expect(end.rows, design).toHaveLength(sample.lines.length)
        expect(end.rows.every((r) => r.cursor === null)).toBe(true)
      }
    })

    it("refuses what v1 refuses", () => {
      const p = terminal(
        {
          title: "Too wide",
          lines: [{ prompt: "$", keyword: "x".repeat(200) }],
        },
        LANDSCAPE,
        "terminal-v2"
      )
      expect(p.ok ? [] : p.problems).toEqual([
        "the terminal burn-in (terminal-v2): line 1 doesn't fit the window",
      ])
    })
  })
})

/**
 * A log in the shape a capture gives the recorder: the command, then lines
 * every 400 ms, every third one the app's own (in the key colour), the
 * rest muted, one long enough to wrap.
 */
const capture = (n: number): object => ({
  kicker: "LIVE LOG",
  title: "What the app wrote down",
  bar: "choose.log",
  lines: [
    { prompt: "$", keyword: "adb logcat -s SomeUI", atMs: 0 },
    ...Array.from({ length: n - 1 }, (_, i) =>
      i === 4
        ? {
            keyword: `07:41:${String(10 + i)}.200 I SomeUI: ${"a long line that runs past the window's edge ".repeat(4)}`,
            atMs: 400 * (i + 1),
          }
        : i % 3 === 0
          ? {
              keyword: `07:41:${String(10 + i)}.200 I SomeUI: device storage opened`,
              atMs: 400 * (i + 1),
            }
          : {
              comment: `07:41:${String(10 + i)}.200 D Bluetooth: scan ${String(i)}`,
              atMs: 400 * (i + 1),
            }
    ),
  ],
})

describe("the live log (terminal-v3)", () => {
  it("shows each line at its time, and wraps a long one onto the rows under it, cut nowhere and inside the window", () => {
    const f = at(capture(8), 400 * 5 + 100, "terminal-v3")
    expect(new Set(f.rows.map((r) => r.line))).toEqual(
      new Set([0, 1, 2, 3, 4, 5])
    )
    const long = f.rows.filter((r) => r.line === 5)
    expect(long.map((r) => r.wrap)).toEqual(long.map((_, i) => i))
    expect(long.length).toBeGreaterThan(1)
    const text = long.flatMap((r) => r.spans.map((s) => s.text)).join("")
    expect(text).toMatch(
      /^07:41:14\.200 I SomeUI: (a long line that runs past the window's edge ){4}$/
    )
    // Rows are in order, one pitch apart, and none reaches past the window.
    const ys = f.rows.map((r) => r.y)
    expect(ys).toEqual([...ys].sort((a, b) => a - b))
    // The window is the card's body, inside the frame's margins.
    const right = Math.max(...f.card.panels.map((b) => b.box.x + b.box.width))
    for (const r of f.rows) {
      const chars = r.spans.reduce((n, s) => n + [...s.text].length, 0)
      expect(r.x + chars * (r.sizePx ?? 0) * 0.6).toBeLessThanOrEqual(right)
    }
  })

  it("keeps the newest rows once the window is full, the oldest scrolled off the top", () => {
    const early = at(capture(MOST_LOG_LINES), 2000, "terminal-v3")
    const late = at(
      capture(MOST_LOG_LINES),
      400 * MOST_LOG_LINES + 1000,
      "terminal-v3"
    )
    expect(late.rows[0]?.y).toBe(early.rows[0]?.y)
    expect(late.rows.at(-1)?.line).toBe(MOST_LOG_LINES - 1)
    expect(late.rows.some((r) => r.line === 0)).toBe(false)
    expect(late.rows.length).toBeGreaterThan(early.rows.length)
  })

  it("refuses a capture that prints a value, naming the line, and holds v1 and v2 to a window's lines", () => {
    const leaky = {
      title: "Leaky",
      lines: [{ prompt: "$", keyword: "env" }, { text: "API_TOKEN=abc123" }],
    }
    const p = terminal(leaky, LANDSCAPE, "terminal-v3")
    expect(p.ok ? [] : p.problems.join(" ")).toMatch(/line 2 .*API_TOKEN/)
    const v1 = terminal(capture(MOST_LINES + 1))
    expect(v1.ok ? [] : v1.problems).toEqual([
      `the terminal burn-in (terminal-v1): terminal-v1 holds at most ${MOST_LINES} lines: draw a log in terminal-v3`,
    ])
    expect(
      terminal(capture(MOST_LOG_LINES + 1), LANDSCAPE, "terminal-v3").ok
    ).toBe(false)
  })

  it("shows rows in the order of their times, and refuses lines that appear at once in more rows than the window holds", () => {
    const backwards = {
      title: "Backwards",
      lines: [
        { text: "first listed", atMs: 2000 },
        { text: "second listed", atMs: 1000 },
      ],
    }
    const f = at(backwards, 3000, "terminal-v3")
    expect(f.rows.map((r) => r.spans[0]?.text)).toEqual([
      "second listed",
      "first listed",
    ])
    const burst = {
      title: "Burst",
      lines: Array.from({ length: 40 }, (_, i) => ({
        text: `line ${String(i)}`,
        atMs: 1000,
      })),
    }
    const p = terminal(burst, LANDSCAPE, "terminal-v3")
    expect(p.ok ? [] : p.problems.join(" ")).toMatch(
      /lines 1 to 40 appear at once in 40 rows, more than the window's \d+: give them times apart/
    )
  })

  it("checks a capture's line from its parts as the window shows them, the prompt and a space first", () => {
    expect(
      logLineProblem("the command", {
        prompt: "$",
        keyword: "FOO=bar adb logcat",
      })
    ).toMatch(/^the command gives FOO a value/)
    expect(
      logLineProblem("line 3", { comment: "07:00:00.000 D scan done" })
    ).toBeNull()
  })

  it("refuses a log that scrolls a badge away before it has spelled itself out, and keeps one that waits", () => {
    const dense = (gapMs: number): object => ({
      title: "Dense",
      lines: [
        { text: "first", badge: "gap", atMs: 1000 },
        ...Array.from({ length: 40 }, (_, i) => ({
          text: `line ${String(i)}`,
          atMs: 1000 + gapMs * (i + 1),
        })),
      ],
    })
    const fast = terminal(dense(60), LANDSCAPE, "terminal-v3")
    expect(fast.ok ? [] : fast.problems.join(" ")).toMatch(
      /line 1's badge scrolls away before it has spelled itself out/
    )
    expect(terminal(dense(400), LANDSCAPE, "terminal-v3").ok).toBe(true)
  })
})
