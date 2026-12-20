/**
 * How the phone's code card reads a ticket's real code (RR32, #4054): by
 * its file's kind, Rust or TypeScript as both repos hold them, C or C++
 * where a file is one, and TypeScript's grammar for anything else (it reads
 * JSON, JavaScript and most config plainly enough).
 */
import type { CodeLanguage } from "@some-ui/shared"

const BY_EXTENSION: ReadonlyMap<string, CodeLanguage> = new Map<
  string,
  CodeLanguage
>([
  ["rs", "rust"],
  ["c", "c"],
  ["h", "c"],
  ["cc", "cpp"],
  ["cpp", "cpp"],
  ["hpp", "cpp"],
])

/** The grammar the code card reads the file at `path` with. */
export function codeLanguageOf(path: string): CodeLanguage {
  const name = path.slice(path.lastIndexOf("/") + 1)
  const dot = name.lastIndexOf(".")
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : ""
  return BY_EXTENSION.get(extension) ?? "typescript"
}
