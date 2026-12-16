/**
 * A node's edges (EDGES, #3981): what a screen that shows a record lets the
 * person reach from it, as a type the compiler checks. The owner,
 * 2026-12-15: "Don't destroy the edges: from any node a screen shows, I
 * should be able to go along any relational edge to any other node."
 *
 * Two edges are declared so far, each grown by its first case:
 *
 * - `open`: the page that shows it, one of `P`, which the host opens, so a
 *   package names the page without knowing the host's routes;
 * - `act`: what can be done to it, right there.
 *
 * #3981 adds the rest (preview, up and across, many-ready acts) as members of
 * this union, and a refusal's key (`../refusal`) is one of these edges.
 */
export type Edge<P extends string> =
  | { readonly kind: "open"; readonly page: P }
  | {
      readonly kind: "act"
      readonly label: string
      readonly run: () => void
    }
