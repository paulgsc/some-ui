/**
 * The livestream source's policy (#3969), in one place: every bound the
 * scan, the redaction, the runner and the known lines read. Policy, moved
 * with the story (C771); a bound that loosens what is redacted is a change
 * the owner's checklist must still hold against (LSR1–LSR5,
 * `docs/conversation-essays.md`).
 */

export const STREAM_POLICY = {
  /** The longest gap between two read samples of a cut. */
  sampleEveryMs: 1000,
  /** Where the second read of a cut samples, as a share of `sampleEveryMs`: halfway between the first read's. */
  recheckPhase: 0.5,
  /** Grown around a find's box on every side, in pixels. */
  padPx: 12,
  /** Heard around a muted word, before and after: Whisper's word times drift. */
  mutePadMs: 400,
  /** Words heard either side of a cut, read with it, so a number its edge splits is found whole. */
  contextMs: 5000,
  /** The longest cut that leaves, as the owner set an essay's length (#3969). */
  mostCutMs: 600_000,
  /** How often the index reads a frame, unless told otherwise, and the least it may be told. */
  indexEverySeconds: { default: 10, least: 1 },
  /** The Whisper models: the first hearing's, and the second's, a different one so the two don't share a blind spot. */
  models: { first: "small.en", second: "base.en" },
  /** The least share of the first hearing's unmuted words the second must hear of a cut: fewer is a deaf hearing. */
  secondHeardShare: 0.5,
  /** Below this confidence a record or doubtful word under a cover is the cover's pixels read as glyphs (C2422). */
  glyphConfidence: 30,
  /** How alike (a share of letters in order) a doubtful reread word must be to a word the first read saw there to be forgiven (C2422). */
  alikeShare: 0.6,
  /** The oldest Tesseract whose `thresholding_method=2` (Sauvola) runs; an older one ignores it. */
  tesseractLeast: [5, 3],
  /** Below this confidence (0 to 100) a word OCR read is doubtful, and blurred. */
  minConfidence: 60,
  /** A doubtful word needs this many letters or digits to count: a lone mark is noise. */
  doubtfulLetters: 2,
  /** A run of this many digits or more is a number to blur whole, unless it is a date. */
  digitsLeast: 7,
  /** How far apart, in heights of its text, two of OCR's lines on one row may be and still be one line. */
  rowGapHeights: 4,
} as const
