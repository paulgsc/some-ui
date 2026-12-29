/**
 * Rust's half of a proof: what a program is said to do, and what rustc and
 * its run did, in the shape home's rust-runner records (paulgsc/server
 * `crates/rust_rounds_wire`).
 */
import { z } from "zod"

import { SpanSchema } from "./span"

/** rustc's error code, like `E0277`; null for an error rustc gives no code. */
const ErrorCodeSchema = z
  .string()
  .regex(/^E\d{4}$/, "an error code looks like E0277")
  .nullable()

/** What a program's writer says rustc does with it. */
export const RustExpectSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.literal("compile-error"),
    code: ErrorCodeSchema,
  }),
  z.strictObject({ outcome: z.literal("prints"), stdout: z.string() }),
  z.strictObject({ outcome: z.literal("panics") }),
])
export type RustExpect = z.infer<typeof RustExpectSchema>

/**
 * One stretch rustc's JSON diagnostic points at (`file_name`, `line_start`,
 * …, camelCased), as home records it (paulgsc/server's
 * `rust_rounds_wire::Span`): columns in characters, the end exclusive. A
 * suggestion's span carries the text it would put there.
 */
const DiagnosticSpanSchema = z.strictObject({
  /** `main.rs` for the program's own, or a path in the toolchain's sources. */
  file: z.string(),
  lineStart: z.int().nonnegative(),
  lineEnd: z.int().nonnegative(),
  columnStart: z.int().nonnegative(),
  columnEnd: z.int().nonnegative(),
  isPrimary: z.boolean(),
  label: z.string().nullable(),
  suggestedReplacement: z.string().nullable(),
})
export type DiagnosticSpan = z.infer<typeof DiagnosticSpanSchema>

/** A `note:` or `help:` under a diagnostic, in rustc's order. */
const DiagnosticChildSchema = z.strictObject({
  level: z.string(),
  message: z.string(),
  spans: z.array(DiagnosticSpanSchema),
})
export type DiagnosticChild = z.infer<typeof DiagnosticChildSchema>

/**
 * One diagnostic rustc gave under `--error-format=json`, in its order, as
 * home records it (`rust_rounds_wire::Diagnostic`): its level (`error`,
 * `warning`, `failure-note`, …), its code (an `E` code or a lint's name),
 * message, spans and children, and `rendered`, the text rustc prints for it
 * without the flag.
 */
const DiagnosticSchema = z.strictObject({
  level: z.string(),
  code: z.string().nullable(),
  message: z.string(),
  spans: z.array(DiagnosticSpanSchema),
  children: z.array(DiagnosticChildSchema),
  rendered: z.string().nullable(),
})
export type Diagnostic = z.infer<typeof DiagnosticSchema>

/** The toolchain that recorded the run, like `1.97.0`. Messages change between versions. */
const ToolchainSchema = z.string().min(1)

/**
 * One recorded run of a program by rustc, as home records it (RR3,
 * paulgsc/server): the authority on what rustc did. Text is exactly as printed.
 *
 * - `compile-error`: rustc refused it; `stderr` is every diagnostic it
 *   printed, `code` the first error's code, `span` its primary span, and
 *   `diagnostics` every diagnostic as rustc's JSON gave it, in order (RR23).
 *   A run from a home older than RR23 has no `diagnostics`; the phone shows
 *   it as printed.
 * - `prints`: it compiled, ran and exited 0; `stdout` is what it printed.
 * - `panics`: it compiled and panicked (exit 101); `stderr` holds the panic.
 * - `stopped`: it compiled and the sandbox ended it, or it exited some other
 *   way: a time, memory or output limit, or another exit code (`exit`).
 *
 * A program that compiled also has `compileStderr`: what rustc printed while
 * compiling it, such as warnings, or nothing.
 */
export const RustcRunSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.literal("compile-error"),
    toolchain: ToolchainSchema,
    code: ErrorCodeSchema,
    stderr: z.string(),
    span: SpanSchema.nullable(),
    diagnostics: z.array(DiagnosticSchema).optional(),
  }),
  z.strictObject({
    outcome: z.literal("prints"),
    toolchain: ToolchainSchema,
    compileStderr: z.string(),
    stdout: z.string(),
  }),
  z.strictObject({
    outcome: z.literal("panics"),
    toolchain: ToolchainSchema,
    compileStderr: z.string(),
    stdout: z.string(),
    stderr: z.string(),
  }),
  z.strictObject({
    outcome: z.literal("stopped"),
    toolchain: ToolchainSchema,
    compileStderr: z.string(),
    why: z.enum(["time", "memory", "output", "exit"]),
    stdout: z.string(),
    stderr: z.string(),
  }),
])
export type RustcRun = z.infer<typeof RustcRunSchema>
