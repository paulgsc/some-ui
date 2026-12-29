/**
 * What a small program does, proved by its language's own compiler (RR41,
 * paulgsc/some-ui#4475), for whoever writes programs and shows what they did:
 * Rust Rounds' weeks and Quickfire's cards (#4469). This entry is plain data
 * and schemas, so the phone reads it; a routine proves a program through
 * `@some-ui/program-proof/node`.
 */
export type { Language } from "./language"
export { LANGUAGE_FACTS, LanguageSchema } from "./language"
export type { Expects, ProgramExpect, ProgramRun, Runs } from "./proof"
export { expectMatches } from "./proof"
export type {
  Diagnostic,
  DiagnosticChild,
  DiagnosticSpan,
  RustcRun,
  RustExpect,
} from "./rust"
export { RustcRunSchema, RustExpectSchema } from "./rust"
export type {
  TscDiagnostic,
  TscPlace,
  TypeScriptExpect,
  TypeScriptRun,
} from "./typescript"
export {
  TSC_FLAGS,
  TSC_MAJOR,
  TypeScriptExpectSchema,
  TypeScriptRunSchema,
} from "./typescript"
