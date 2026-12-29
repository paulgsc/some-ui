/** What a process of a proof printed, and how much of it a run keeps. */

/** What one process printed and how it ended: `status` is null when it was stopped. */
export type Ended = {
  readonly status: number | null
  readonly stopped: "time" | "output" | null
  readonly stdout: string
  readonly stderr: string
}

/**
 * The most bytes a run keeps of what was printed: as many as home keeps of a
 * Rust program's (paulgsc/server `crates/rust_runner`), so a run stays a
 * small part of the file that carries it.
 */
export const PRINTED_MOST = 4 * 1024

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)

/** `text`'s first `PRINTED_MOST` bytes, never part of a character. */
export function kept(text: string): string {
  const bytes = bytesOf(text)
  if (bytes.length <= PRINTED_MOST) return text
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true })
  // Streaming, it holds back a character cut short rather than marking it.
  return decoder.decode(bytes.slice(0, PRINTED_MOST), { stream: true })
}

/** Whether a run keeps only part of `text`. */
export const isCut = (text: string): boolean =>
  bytesOf(text).length > PRINTED_MOST
