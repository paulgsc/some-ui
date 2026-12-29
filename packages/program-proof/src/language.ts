/**
 * The languages a program can be written in and proved in (RR41,
 * paulgsc/some-ui#4475), as a closed set: every table over `Language` is
 * total, so the next one is a new member here and the compiler lists what it
 * owes (its facts, its `expect` and run in `./proof`, its prover in
 * `./prove`).
 */
import { z } from "zod"

const LANGUAGES = ["rust", "typescript"] as const

export const LanguageSchema = z.enum(LANGUAGES)
export type Language = z.infer<typeof LanguageSchema>

type LanguageFacts = {
  /** As a reader knows it. */
  readonly name: string
  /** The compiler that proves a program, as its own output names it. */
  readonly compiler: string
  /** The file a program is compiled as, which the compiler's messages name. */
  readonly file: string
}

export const LANGUAGE_FACTS: Readonly<Record<Language, LanguageFacts>> = {
  rust: { name: "Rust", compiler: "rustc", file: "main.rs" },
  typescript: { name: "TypeScript", compiler: "tsc", file: "main.ts" },
}
