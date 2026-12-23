/**
 * A node's edges (EDGES, #3981): what a screen that shows a record lets the
 * person reach from it, as a type the compiler checks. The owner,
 * 2026-12-15: "Don't destroy the edges: from any node a screen shows, I
 * should be able to go along any relational edge to any other node."
 *
 * Each edge is one member of `Edge<P>`, where `P` names the pages a host
 * opens, so a package names a page without knowing the host's routes:
 *
 * - `open`: its own page;
 * - `act`: what can be done to this one record, right there;
 * - `preview`: play it or read it here, without leaving;
 * - `up`: what it belongs to (its scene, its wing), opened;
 * - `across`: what it is related to (its recordings, a twin), opened.
 *
 * What can be done to many records at once is not an edge of one record: a
 * kind declares it once, as a `ManyAct` of its collection (`../collection`).
 *
 * `NoEdge` is an edge a node lacks, with why, so its absence is said rather
 * than left as dead text. Its cases so far: a refusal's way out
 * (`../refusal`'s `WayOut`, #3977) is an `open` or `act` edge or none; a
 * Limits row's `opens` (www's `lib/limits`, #3976) is an open edge or none.
 */

/** Its own page, which the host opens. */
export type OpenEdge<P extends string> = {
  readonly kind: "open"
  readonly page: P
}

/** A step taken on this one record, right there. */
export type ActEdge = {
  readonly kind: "act"
  readonly label: string
  readonly run: () => void
  /** Its label naming the record, for a screen reader, where a list holds many. */
  readonly named?: string
  /** A step that leads to losing something (the delete path's "Delete…"). */
  readonly danger?: boolean
}

/**
 * Play it or read it here, without leaving: `showing` while it plays or is
 * open, `busy` while what it shows is being fetched.
 */
export type PreviewEdge = {
  readonly kind: "preview"
  /** Whether it plays (a recording) or opens to read (a text), here. */
  readonly how: "play" | "read"
  /** What the control does now, in the person's terms ("Play …", "Stop …"). */
  readonly label: string
  readonly showing: boolean
  readonly busy: boolean
  readonly toggle: () => void
  /**
   * Ends it, and does nothing once it has ended: what a collection calls when
   * the row its control is on leaves the screen while it shows. Absent where
   * the host ends it itself (Takes' runtimes).
   */
  readonly close?: () => void
}

/** What it belongs to, opened. */
export type UpEdge<P extends string> = {
  readonly kind: "up"
  readonly label: string
  readonly page: P
}

/** What it is related to, opened. */
export type AcrossEdge<P extends string> = {
  readonly kind: "across"
  readonly label: string
  readonly page: P
}

export type Edge<P extends string> =
  | OpenEdge<P>
  | ActEdge
  | PreviewEdge
  | UpEdge<P>
  | AcrossEdge<P>

/** An edge a node lacks, and why, said where the edge would be. */
export type NoEdge<W> = { readonly kind: "none"; readonly why: W }
