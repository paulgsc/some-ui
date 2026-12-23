import { defineNodeTest } from "@some-ui/vite-config/vitest"
import { mergeConfig } from "vitest/config"

/**
 * VP1: a test here is judged by what it asserts, not by how busy its machine
 * is. It began with video-palette's encodes (#3222); two more files then
 * crossed vitest's 5 s default on a loaded runner.
 *
 * - **Claim:** every test in this package has at least 60 s, whether or not
 *   it names a limit, and no hung process holds video-palette's encodes.
 * - **Family:** the machine (idle, or a CI runner running every package's
 *   tests at once); the test (one that runs ffmpeg, a browser or neither;
 *   with a limit of its own or none); and, for video-palette, a process that
 *   never returns, each accent and each alignment to the chroma grid.
 * - **Proof:** `testTimeout` below, which vitest gives every test that names
 *   no limit (a test names its own only to have longer), and
 *   `PROCESS_TIMEOUT_MS` in video-palette.test.ts, which kills a hung one.
 * - **Tolerance:** a test slower than its limit, or a process of
 *   video-palette's past 5 s, fails; a hook keeps its own limit.
 */
const TEST_TIMEOUT_MS = 60_000

export default mergeConfig(
  defineNodeTest({
    // tsconfig.json's `@video-render/*` path, for the tests under
    // src/__tests__/ (a parent-relative `../` import is lint-banned).
    alias: { "@video-render": new URL("./src", import.meta.url).pathname },
  }),
  { test: { testTimeout: TEST_TIMEOUT_MS } }
)
