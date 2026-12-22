import { describe, expect, it } from "vitest"

import {
  CAPTURE_TIMING,
  captureLines,
  captureTime,
} from "@video-render/capture"

/** A logcat-shaped capture, synthetic: two of the app's lines among others. */
const LOGCAT = [
  "12-22 07:41:12.000 D Bluetooth: scan",
  "12-22 07:41:12.500 I SomeUI: device storage: opened",
  "  a continuation line with no time",
  "12-22 07:41:14.000 W SomeUI: foreign-failure [car-bluetooth] refused",
].join("\n")

describe("a capture as a live log's lines", () => {
  it("reads a line's time, with or without a logcat date, and none from a line without one", () => {
    expect(captureTime("07:41:12.250 hello")).toBe(
      ((7 * 60 + 41) * 60 + 12) * 1000 + 250
    )
    expect(captureTime("12-22 07:41:12.250 I x")).toBe(
      captureTime("07:41:12.250 x")
    )
    expect(captureTime("  no time here")).toBeNull()
  })

  it("times each line from the first, after the command, a line without a time a beat after the one above, the kept tag in the key colour", () => {
    const r = captureLines(`${LOGCAT}\n`, {
      command: "adb logcat -s SomeUI",
      keep: "SomeUI",
    })
    if (!r.ok) throw new Error(r.problems.join("; "))
    const start = CAPTURE_TIMING.commandMs + CAPTURE_TIMING.firstLineMs
    const beat = CAPTURE_TIMING.stepMs
    expect(r.lines).toEqual([
      {
        prompt: "$",
        keyword: "adb logcat -s SomeUI",
        atMs: CAPTURE_TIMING.commandMs,
      },
      { comment: "12-22 07:41:12.000 D Bluetooth: scan", atMs: start },
      {
        keyword: "12-22 07:41:12.500 I SomeUI: device storage: opened",
        atMs: start + 500,
      },
      {
        comment: "  a continuation line with no time",
        atMs: start + 500 + beat,
      },
      {
        keyword:
          "12-22 07:41:14.000 W SomeUI: foreign-failure [car-bluetooth] refused",
        atMs: start + 2000,
      },
    ])
  })

  it("takes a range of lines, plays it faster, and shows every line as text when nothing is kept", () => {
    const r = captureLines(LOGCAT, { from: 2, to: 4, speed: 2 })
    if (!r.ok) throw new Error(r.problems.join("; "))
    expect(r.lines.map((l) => [Object.keys(l)[0], l.atMs])).toEqual([
      ["text", CAPTURE_TIMING.commandMs],
      ["text", CAPTURE_TIMING.commandMs + CAPTURE_TIMING.stepMs],
      ["text", CAPTURE_TIMING.commandMs + 750],
    ])
  })

  it("refuses a range outside the capture, and a time that runs back", () => {
    expect(captureLines(LOGCAT, { from: 3, to: 9 })).toEqual({
      ok: false,
      problems: ["lines 3 to 9 aren't in a capture of 4 lines"],
    })
    expect(captureLines("07:00:02.000 b\n07:00:01.000 a")).toEqual({
      ok: false,
      problems: ["line 2 is timed before the line above it"],
    })
  })

  it("leaves out blank lines, naming each kept line by its number in the capture, drops a \\r and shows a tab as spaces", () => {
    const r = captureLines("07:00:00.000 a\r\n\r\n07:00:01.000 b\tc\r\n\n\n", {
      command: "run",
    })
    if (!r.ok) throw new Error(r.problems.join("; "))
    expect(
      r.lines.map((l) =>
        "text" in l ? l.text : "keyword" in l ? l.keyword : ""
      )
    ).toEqual(["run", "07:00:00.000 a", "07:00:01.000 b    c"])
    expect(r.numbers).toEqual([null, 1, 3])
    expect(captureLines("\n  \n")).toEqual({
      ok: false,
      problems: ["lines 1 to 1 are blank: there is nothing to show"],
    })
    // A blank line at the end is still a line of the capture, by its number.
    expect(captureLines("07:00:00.000 a\nb\n\n\n", { to: 3 }).ok).toBe(true)
    // A file's final newline ends its last line; it adds none.
    expect(captureLines("a\nb\n", { to: 3 })).toEqual({
      ok: false,
      problems: ["lines up to 3 aren't in a capture of 2 lines"],
    })
  })

  it("runs on past midnight, and shows lines printed together a beat apart", () => {
    const r = captureLines(
      "23:59:59.900 a\n00:00:00.100 b\n00:00:00.100 c\n00:00:00.100 d"
    )
    if (!r.ok) throw new Error(r.problems.join("; "))
    const start = CAPTURE_TIMING.commandMs
    expect(r.lines.map((l) => l.atMs)).toEqual([
      start,
      start + 200,
      start + 200 + CAPTURE_TIMING.stepMs,
      start + 200 + 2 * CAPTURE_TIMING.stepMs,
    ])
  })

  it("names a range outside the capture as the author wrote it, and asks for a speed above 0", () => {
    const two = "07:00:00.000 a\n07:00:01.000 b"
    expect(captureLines(two, { from: 5 })).toEqual({
      ok: false,
      problems: ["lines from 5 on aren't in a capture of 2 lines"],
    })
    expect(captureLines(two, { to: 9 })).toEqual({
      ok: false,
      problems: ["lines up to 9 aren't in a capture of 2 lines"],
    })
    expect(captureLines(two, { from: 2, to: 1 })).toEqual({
      ok: false,
      problems: ["lines 2 to 1 run backwards: `from` comes first"],
    })
    expect(captureLines("a", { to: 2 })).toEqual({
      ok: false,
      problems: ["lines up to 2 aren't in a capture of 1 line"],
    })
    expect(captureLines(two, { speed: 0 })).toEqual({
      ok: false,
      problems: ["speed must be more than 0"],
    })
  })
})
