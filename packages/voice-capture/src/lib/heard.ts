/**
 * What home said of a voice note's words, once asked
 * (paulgsc/server `GET /voice-notes/:id/heard`, read by apps/www
 * `lib/home-link/heard`): Studio's idea answers (MIC10) and Rust Rounds'
 * week (RR13) read it alike.
 *
 * HA1 (#3172): every way home gives no reading is one member of `NotHeard`;
 * `askHeard` and `askDay` (apps/www `lib/home-link`) end each as itself, and
 * Studio's idea screen says each. Each read of a note (its words here,
 * Clock's day, the shared wait's `Reading` in `lib/home-hearing`) is its own
 * `heard` plus this tail; the readers that don't yet say `unpaired` and
 * `unreadable` as themselves are HA1's Tolerance (#4068).
 */

/** Why home gave no reading of a note, once asked. */
export type NotHeard =
  /** Home holds the take and hasn't heard it yet. */
  | { readonly kind: "notYet" }
  /**
   * Home doesn't know the take's words: it doesn't hold it yet, or (when
   * the phone has read back that it does) it can't give words back.
   */
  | { readonly kind: "notHeld" }
  /** The link was busy with another run: nothing was asked. */
  | { readonly kind: "busy" }
  /** This phone isn't paired with home: nothing was asked. */
  | { readonly kind: "unpaired" }
  /** Home answered, in a shape this phone can't read. */
  | { readonly kind: "unreadable" }
  /** Home couldn't be asked, or didn't answer. */
  | { readonly kind: "unreachable" }

export type HeardAnswer =
  /** Home heard it: its words, empty when it heard none. */
  { readonly kind: "heard"; readonly text: string } | NotHeard
