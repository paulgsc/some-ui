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
  /**
   * The second hearing, window by window: in every `windowMs` of a cut where
   * the first hearing heard unmuted words, the second must hear at least
   * `share` as many there, or that stretch went unheard.
   */
  secondHearing: { windowMs: 10_000, share: 0.5 },
  /**
   * Where the picture changes, read a frame too: ffmpeg's scene score above
   * `threshold`, at most `mostPerSecond` such frames a second (a scroll or a
   * flash between the once-a-second samples).
   */
  sceneChange: { threshold: 0.002, mostPerSecond: 3 },
  /** A word OCR reads taller than this share of the frame is a picture region (a blurred phone), never legible text; only the recheck may forgive one, below glyph confidence and mostly inside the phone or under the covers (C2423). */
  tallestWordShare: 0.5,
  /** The most of the frame a setup's webcam box may take: painted out of scene scoring, a bigger one would switch it off. */
  webcamMostShare: 0.25,
  /** The share of a box that must lie inside another for it to count as mostly inside. */
  mostlyShare: 0.5,
  /** Below this confidence a record or doubtful word wholly under a cover is the cover's pixels read as glyphs (C2423). */
  glyphConfidence: 30,
  /** How alike (a share of letters in order) a doubtful reread word must be to a clear word the first read saw beside a cover to be forgiven (C2423). */
  alikeShare: 0.6,
  /** The oldest Tesseract whose `thresholding_method=2` (Sauvola) runs; an older one ignores it. */
  tesseractLeast: [5, 3],
  /** Below this confidence (0 to 100) a word OCR read is doubtful, and blurred. */
  minConfidence: 60,
  /** A doubtful word needs this many letters or digits to count: a lone mark is noise. */
  doubtfulLetters: 2,
  /**
   * A run of this many digits or more, spaced or not, is a number to blur
   * whole, unless it is a date: six, so a sign-in code ("482 913") is one.
   */
  digitsLeast: 6,
  /** How far apart, in heights of its text, two of OCR's lines on one row may be and still be one line. */
  rowGapHeights: 4,
  /**
   * Where a known line is looked for around its anchor (a reply is played
   * after it is written, a dictated prompt said before it is sent), how much
   * of it must be heard to be placed, and the fewest words a line needs to
   * be told apart ("Yes." could be anyone's).
   */
  knownLines: {
    beforeMs: 120_000,
    afterMs: 240_000,
    heardShare: 0.6,
    fewestWords: 3,
  },
} as const
