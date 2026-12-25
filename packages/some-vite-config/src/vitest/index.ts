import react from "@vitejs/plugin-react"
import type { ViteUserConfig } from "vitest/config"

/**
 * Shared vitest presets for the workspaces whose test config was a copy of
 * one of two shapes. Each returns a plain config object; a workspace that
 * needs anything else keeps its own `defineConfig` instead of growing an
 * option here.
 *
 * Paths are resolved by the caller (`path.resolve(import.meta.dirname, ...)`)
 * because they are relative to the workspace, not to this package.
 */
type TestPresetOptions = {
  /** `resolve.alias`, mirroring the workspace's tsconfig `paths`. */
  alias?: Record<string, string>
  /** Defaults to every `*.test.ts(x)` under the workspace. */
  include?: Array<string>
  /** Set only where the workspace asked for it; vitest's default is `false`. */
  passWithNoTests?: boolean
}

/**
 * How long a test that names no limit has.
 *
 * VP1: a test here is judged by what it asserts, not by how busy its machine
 * is. It began in `packages/video-render` with video-palette's encodes
 * (#3222), and widened as one file after another crossed vitest's 5 s default
 * on a loaded runner, until every workspace on these presets had it (#4200),
 * then each with a config of its own (#4217).
 *
 * - **Claim:** in every workspace with a vitest config, a test that names no
 *   limit has 60 s, or the limit that config names; and no hung process
 *   holds video-palette's encodes.
 * - **Family:** the machine (idle, or a CI runner running every package's
 *   tests at once); the workspace (each on `defineNodeTest`, each on
 *   `defineDomTest`, each on a config of its own); the test (one that runs
 *   git, a shell, ffmpeg or a browser, one that renders, or neither; one that
 *   once named a limit and now names none); and, for
 *   video-palette, a process that never returns, each accent and each
 *   alignment to the chroma grid.
 * - **Proof:** `testTimeout` in both presets and in each config of its own
 *   (`__tests__/presets.test.ts` reads every one there is; it runs on `main`
 *   after any change, and on a pull request only where that touches this
 *   package or what it depends on), which vitest gives
 *   every test that names no limit, and `PROCESS_TIMEOUT_MS` in video-render's
 *   video-palette.test.ts, which kills a hung one.
 * - **Tolerance:** a test slower than its limit, or a process of
 *   video-palette's past 5 s, fails; a hook, and a test or file that names a
 *   limit, keep their own, so a limit written to raise the old default now
 *   lowers this one (#4002); a real hang takes a minute to fail.
 *   `packages/eslint` and `packages/some-styles` name 30 s.
 */
export const TEST_TIMEOUT_MS = 60_000

const DEFAULT_INCLUDE = ["**/*.test.{ts,tsx}"]

/** Pure logic: the node environment, with vitest's globals. */
export function defineNodeTest({
  alias,
  include = DEFAULT_INCLUDE,
  passWithNoTests,
}: TestPresetOptions = {}): ViteUserConfig {
  return {
    ...(alias === undefined ? {} : { resolve: { alias } }),
    test: {
      environment: "node",
      globals: true,
      testTimeout: TEST_TIMEOUT_MS,
      include,
      ...(passWithNoTests === undefined ? {} : { passWithNoTests }),
    },
  }
}

type DomTestPresetOptions = TestPresetOptions & {
  /**
   * Usually `["./vitest.setup.ts"]`, which imports the shared
   * `@some-ui/vite-config/vitest/setup` (src/vitest/vitest.setup.ts).
   */
  setupFiles?: Array<string>
}

/** React components and hooks: jsdom, the React plugin, vitest's globals. */
export function defineDomTest({
  alias,
  include = DEFAULT_INCLUDE,
  passWithNoTests,
  setupFiles,
}: DomTestPresetOptions = {}): ViteUserConfig {
  return {
    plugins: [react()],
    test: {
      environment: "jsdom",
      globals: true,
      testTimeout: TEST_TIMEOUT_MS,
      ...(setupFiles === undefined ? {} : { setupFiles }),
      include,
      ...(passWithNoTests === undefined ? {} : { passWithNoTests }),
    },
    ...(alias === undefined ? {} : { resolve: { alias } }),
  }
}
