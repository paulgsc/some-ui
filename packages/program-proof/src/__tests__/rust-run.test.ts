import { PRINTED_MOST } from "@program-proof/printed"
import { recorded, toolchainOf } from "@program-proof/rust-run"
import type { Ran } from "@program-proof/rust-run"
import { describe, expect, it } from "vitest"

const ENDED = { status: 0, stopped: null, stdout: "", stderr: "" } as const
const ran = (
  run: Partial<NonNullable<Ran["run"]>> | null,
  compile: Partial<Ran["compile"]> = {}
): ReturnType<typeof recorded> =>
  recorded({
    toolchain: "1.97.0",
    compile: { ...ENDED, ...compile },
    run: run && { ...ENDED, ...run },
  })

describe("recorded", () => {
  it("reads a compile error's first code, or none", () => {
    const stderr =
      "warning: unused\nerror[E0507]: cannot move out of index\nerror[E0382]: later\n"
    expect(ran(null, { status: 1, stderr })).toMatchObject({
      outcome: "compile-error",
      code: "E0507",
      span: null,
    })
    expect(
      ran(null, {
        status: 1,
        stderr: "error: expected `;`, found `}`\n --> main.rs:2:14\n",
      })
    ).toMatchObject({ outcome: "compile-error", code: null })
  })

  it("never blames the program for a rustc or a linker that fell over", () => {
    for (const [compile, why] of [
      [{ status: null, stopped: "time" }, "time"],
      [{ status: null, stopped: "output" }, "output"],
      [{ status: 137 }, "exit"],
      [
        {
          status: 1,
          stderr:
            "warning: unused variable: `x`\n --> main.rs:1:17\n\nerror: linker `cc` not found\n  |\n  = note: No such file or directory\n\nerror: aborting due to 1 previous error; 1 warning emitted\n",
        },
        "exit",
      ],
      [{ status: 101, stderr: "error: the compiler panicked" }, "exit"],
      [
        {
          status: 1,
          stderr: "error: linking with `cc` failed: exit status: 1",
        },
        "exit",
      ],
    ] as const)
      expect(ran(null, compile)).toMatchObject({ outcome: "stopped", why })
  })

  it("reads a run's end as home does", () => {
    expect(ran({ stdout: "out\n" })).toMatchObject({
      outcome: "prints",
      stdout: "out\n",
    })
    expect(ran({ status: 101 })).toMatchObject({ outcome: "panics" })
    for (const [run, why] of [
      [{ status: null, stopped: "time" }, "time"],
      [{ stdout: "x".repeat(PRINTED_MOST + 1) }, "output"],
      [{ status: 101, stderr: "x".repeat(PRINTED_MOST + 1) }, "output"],
      [{ status: 3 }, "exit"],
    ] as const)
      expect(ran(run)).toMatchObject({ outcome: "stopped", why })
  })

  it("names the toolchain by its version", () => {
    expect(toolchainOf("rustc 1.97.0 (2d8144b78 2026-07-07)\n")).toBe("1.97.0")
  })
})
