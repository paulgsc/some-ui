/**
 * TypeScript's half of a proof: what a program is said to do, and what the
 * pinned `tsc` and then node did with it (`./prove`).
 */
import { z } from "zod"

import { SpanSchema } from "./span"

/** tsc's error code, like `TS2322`. Every error it gives has one. */
const TscCodeSchema = z
  .string()
  .regex(/^TS\d{4,5}$/, "a tsc error code looks like TS2322")

/** What a program's writer says tsc, and node after it, do with it. */
export const TypeScriptExpectSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.literal("compile-error"),
    /** The first error's. */
    code: TscCodeSchema,
  }),
  z.strictObject({ outcome: z.literal("prints"), stdout: z.string() }),
  z.strictObject({ outcome: z.literal("throws") }),
])
export type TypeScriptExpect = z.infer<typeof TypeScriptExpectSchema>

/** A place tsc names: a file, and the stretch of it underlined. */
const TscPlaceSchema = z.strictObject({
  /** `main.ts` for the program's own, or one of tsc's `lib.*.d.ts`. */
  file: z.string().min(1),
  span: SpanSchema,
})
export type TscPlace = z.infer<typeof TscPlaceSchema>

/** One error in tsc's own words and order. */
const TscDiagnosticSchema = z.strictObject({
  code: TscCodeSchema,
  /** Every line of it, the narrower reasons indented under it as tsc has them. */
  message: z.string().min(1),
  /** Null for an error about no place in a file. */
  at: TscPlaceSchema.nullable(),
  /** The places tsc adds to explain it, each with what it says there. */
  related: z.array(
    z.strictObject({ message: z.string().min(1), at: TscPlaceSchema })
  ),
})
export type TscDiagnostic = z.infer<typeof TscDiagnosticSchema>

const ran = {
  language: z.literal("typescript"),
  /** tsc's version, like `7.0.2`. */
  toolchain: z.string().min(1),
  /** node's version, like `22.24.0`. */
  node: z.string().min(1),
}

/**
 * One run of a TypeScript program: the authority on what tsc and node did.
 *
 * - `compile-error`: tsc refused it, so it was not run; `stderr` is what tsc
 *   printed (its first `PRINTED_MOST` bytes), `code` the first error's, and
 *   `diagnostics` each error that starts within it.
 * - `prints`: tsc took it, and it ended by itself; `stdout` is what it printed.
 * - `throws`: tsc took it, and an error nothing caught ended it; `stderr`
 *   holds that error.
 * - `stopped`: its time, its memory or too much output ended it, or it ended
 *   some other way (`exit`): an exit of its own, a tsc that ended with no
 *   error it could name, or syntax this node can't run. It says nothing of
 *   whether the program is right, so no `expect` matches it.
 */
export const TypeScriptRunSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    ...ran,
    outcome: z.literal("compile-error"),
    code: TscCodeSchema,
    stderr: z.string(),
    diagnostics: z.array(TscDiagnosticSchema).min(1),
  }),
  z.strictObject({
    ...ran,
    outcome: z.literal("prints"),
    stdout: z.string(),
  }),
  z.strictObject({
    ...ran,
    outcome: z.literal("throws"),
    stdout: z.string(),
    stderr: z.string(),
  }),
  z.strictObject({
    ...ran,
    outcome: z.literal("stopped"),
    why: z.enum(["time", "memory", "output", "exit"]),
    stdout: z.string(),
    stderr: z.string(),
  }),
])
export type TypeScriptRun = z.infer<typeof TypeScriptRunSchema>

/**
 * The pinned tsc's major version (`pnpm-workspace.yaml`), for a command a
 * person runs elsewhere; `tsc-printout.test` holds it to what is installed.
 */
export const TSC_MAJOR = "7"

/**
 * How tsc is run on a program, after the file: the rules this repository's
 * own packages are compiled under (`packages/tsconfig/base.json`), as a
 * module on its own, refusing the TypeScript syntax that erasing the types
 * leaves nothing of to run (`enum`). It takes newer JavaScript than the node
 * at hand may run (`using`, decorators): such a program is `stopped`.
 */
export const TSC_FLAGS = [
  // A tsconfig.json in a folder above says nothing of the program.
  "--ignoreConfig",
  "--noEmit",
  "--strict",
  "--noImplicitReturns",
  "--noUncheckedIndexedAccess",
  "--allowUnreachableCode",
  "false",
  "--allowUnusedLabels",
  "false",
  "--erasableSyntaxOnly",
  "--moduleDetection",
  "force",
  "--module",
  "esnext",
  "--moduleResolution",
  "bundler",
  "--target",
  "esnext",
  "--lib",
  "DOM,ESNext",
] as const
