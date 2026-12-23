import type { Preset } from "@eslint/define-config.js"

export const primitiveOwners = {
  assertNever: [
    "packages/core-utils/src/lib/assert-never.ts",
    "extensions/common/src/utils/error.ts",
  ],
  isRecord: [
    "packages/core-utils/src/lib/is-record.ts",
    "extensions/common/src/utils/guards.ts",
  ],
  // A length as the `m:ss` a clock reads (#2112). `formatTime` is the name
  // each local copy took.
  formatTimecode: [
    "packages/core-utils/src/lib/date-utils.ts",
    "extensions/common/src/utils/timecode.ts",
  ],
  formatTime: [
    "packages/core-utils/src/lib/date-utils.ts",
    "extensions/common/src/utils/timecode.ts",
  ],
}

/**
 * The microphone's owner. `machinery` is the take the pattern is built on: a
 * screen that imports it runs a take beside the pattern's. `ports` maps a
 * factory a screen does wire to the one slot it is handed to.
 */
const microphoneOwner = {
  owner: "packages/voice-capture/",
  entry: "@some-ui/voice-capture",
  testing: "@some-ui/voice-capture/testing",
  machinery: [
    "takeRunner",
    "takeRecording",
    "stepTake",
    "openTake",
    "finishTake",
    "discardTake",
    "voiceNoteRuntime",
  ],
  ports: { micRecorder: "startRecording" },
}

/**
 * The opening clause of each sentence in the kit's ending table
 * (`TAKE_ENDING_WORDS`: `VOICE_NOTE_SAID`, `RECORDING_FAILURE_COPY` and
 * `unheard`). Its "Kept." is left out: a one-word lead would match every
 * screen's own "Kept 5 s." line. `tests/one-owner-microphone.lint.test.ts` reads the
 * kit's table and fails when the two part.
 */
/* oxlint-disable one-owner/no-local-take-words -- the rule's own list of the kit's lines, not a screen's copy */
export const takeEndingLeads = [
  "Too short to keep",
  "There's no room for another voice note",
  "Couldn't keep that one",
  "That ended before the microphone was listening",
  "Kept, but I didn't hear you",
  "The microphone is off for Some UI",
  "Another app is using the microphone",
  "Another screen is recording",
  "This phone is full, so nothing was recorded",
  "This phone's web view can't record audio",
  "The microphone didn't start",
]
/* oxlint-enable one-owner/no-local-take-words */

const SOURCES = "**/*.{js,mjs,cjs,jsx,ts,tsx,cts,mts}"
const TESTS = ["**/*.test.*", "**/__tests__/**"]
/**
 * Everything that runs only under a test runner, as `overrides-tests`
 * counts it: the e2e and ui-fit trees, specs and their fixtures.
 */
const TEST_CODE = [...TESTS, "**/*.spec.*", "**/tests/**"]

const oneOwnerConfig: Preset = [
  {
    files: [SOURCES],
    excludeFiles: TESTS,
    rules: {
      "one-owner/no-local-primitive": ["error", { owners: primitiveOwners }],
      "one-owner/no-local-take-words": [
        "error",
        { owner: microphoneOwner.owner, leads: takeEndingLeads },
      ],
      "one-owner/no-local-audio": ["error", { owner: microphoneOwner.owner }],
    },
  },
  {
    // Tests too: a test that opens the microphone, runs a take or writes a
    // recording by hand proves nothing about the phone's.
    files: [SOURCES],
    rules: {
      "one-owner/no-local-microphone": ["error", microphoneOwner],
      "one-owner/no-hand-written-microphone": [
        "error",
        {
          owner: microphoneOwner.owner,
          entry: microphoneOwner.entry,
          testing: microphoneOwner.testing,
        },
      ],
    },
  },
  {
    // The phone's own code records on the real microphone: the simulated
    // one, `/testing`, is for tests alone.
    files: [SOURCES],
    excludeFiles: TEST_CODE,
    rules: {
      "one-owner/no-local-microphone": [
        "error",
        { ...microphoneOwner, testingAllowed: false },
      ],
    },
  },
]

/**
 * Lets the files named run the take pattern's take half, `takeRecording`
 * (MIC7b, #2446): a runtime whose own machine embeds `stepTakePattern` runs
 * the pattern's take effects, as `takePattern` does inside the kit. Anywhere
 * else it is machinery like `takeRunner`, a take beside the pattern's, so a
 * workspace opts in by naming its runtime, where review sees it (Game
 * Week's `oxlint.config.ts`).
 */
export function patternEmbedder(files: ReadonlyArray<string>): Preset {
  const machinery = microphoneOwner.machinery.filter(
    (name) => name !== "takeRecording"
  )
  return [
    {
      files: [...files],
      // Source only: a test under a broad glob keeps the test blocks' rule.
      excludeFiles: TEST_CODE,
      rules: {
        "one-owner/no-local-microphone": [
          "error",
          { ...microphoneOwner, machinery, testingAllowed: false },
        ],
      },
    },
  ]
}

export default oneOwnerConfig
