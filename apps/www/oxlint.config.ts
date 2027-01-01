import {
  appsRecommended,
  compiledPackageStyleImportBanPattern,
  defineConfig,
  exhaustiveSwitchConfig,
  intentGuardConfig,
  keptRecordConfig,
  ownerGuardConfig,
  parentRelativeImportPattern,
  queryGuardConfig,
} from "@some-ui/eslint-kit"

// `appsRecommended`, not the default export: this is a deployable host with
// an entry chunk (see the preset's doc comment).
//
// The opt-in guards, on because this workspace has what they guard:
// intentGuardConfig the intent boundary (`src/lib/intent/`; an effect from a
// JSX handler must go through `useIntent`/`useAsyncIntent`), queryGuardConfig
// the query hooks (`src/lib/tenant/`; no silently-defaulted `data`), and
// ownerGuardConfig state seeded from a prop or the clock (frozen at mount),
// and keptRecordConfig the page's storage (KR1; its exemptions are below).
// exhaustiveSwitchConfig is the intent boundary's type-aware half: a `switch`
// over a union missing a case fails even with a `default`.
//
// LA1 (docs/learner-data-authority.md): the network globals are restricted in
// `src/` so no request leaves the app unseen, whoever it is for: a third
// party's address needs only a `fetch`. The files that may use them
// are the ones that ARE the choke point (below); everything else asks one of
// them. A package under `packages/` that makes its own requests (speech, ws,
// fetch-kit corpus reads) is outside this rule, and the doc says so.
const NETWORK_GUARD =
  "The web reaches home through createFileHostTransport (lib/file-host-config/client.ts), the phone through lib/home-link, and nothing else makes a request of its own. See docs/learner-data-authority.md, LA1."

// LA24: what the owner said of a session goes past home (the share sheet, Drive
// behind it, the clipboard, a download, a link, a third party's request, the
// Jobs mailbox) only in the ways docs/learner-data-authority.md lists. These
// lists hold it: what holds or shows a reflection, what those may import from
// `@/`, and the only other modules that may import them. They are no limit on
// sending to home: a module that does so is added here for what else it might
// open. `lib/agent-export` is the export's share.
const REFLECTION_MODULES = [
  "src/lib/session-reflection/**",
  "src/lib/reflection-voice/**",
  "src/components/reflection/**",
]
// Each is `@/<entry>` and what sits under it, or with `$` that module alone.
const REFLECTION_MAY_IMPORT = [
  "lib/session-reflection",
  "lib/reflection-voice",
  "lib/bounded-list",
  // C2928: names a set of answers' session for home; it sends nothing.
  "lib/session-match$",
  // KS1: a spoken one is read from beside its audio too; it sends nothing.
  "lib/held-list$",
  "lib/clock",
  "lib/format",
  "lib/intent",
  // MIC2: Let go owes a spoken reflection's set-aside mark, its id and when,
  // in the voice lane's record (LA13); it sends nothing itself.
  "lib/voice-marks$",
  // SWP1: notes on this phone the ids of recordings being let go; it sends
  // nothing.
  "lib/sound-let-go$",
  // AUL1: lets a recording's audio leave this phone on home's word; it sends
  // nothing.
  "lib/audio-leaves$",
  "components/reflection",
  "components/player/toggle-chips$",
]

/**
 * A gitignore-style group allowing `entries` and banning the rest of `@/`:
 * Oxlint's regex has no lookahead (Rust's), so the allowlist is negated
 * patterns, `!@/lib/clock` and `!@/lib/clock/**` for `lib/clock`.
 */
const allowOnly = (entries: ReadonlyArray<string>): Array<string> => [
  "@/**",
  ...entries.flatMap((entry) =>
    entry.endsWith("$")
      ? [`!@/${entry.slice(0, -1)}`]
      : [`!@/${entry}`, `!@/${entry}/**`]
  ),
]
const REFLECTION_IMPORTERS = [
  "src/lib/agent-export/**",
  // LA13: the voice lane copies spoken reflections for home.
  "src/lib/home-link/voice.ts",
  "src/lib/home-link/voice-candidates.ts",
  "src/lib/home-link/voice-held.ts",
  "src/lib/home-link/voice-let-go.ts",
  "src/lib/home-link/voice-out.ts",
  "src/lib/home-link/voice-watch.ts",
  // The drain sends the written ones home and lets go of those past the offline
  // set home holds (LA23); the Practice lane follows the store.
  "src/lib/home-link/reflections.ts",
  // HS5: the written ones home holds from every phone, read back beside them.
  "src/lib/home-link/reflections-copy.ts",
  "src/lib/home-link/going.ts",
  "src/lib/home-link/practice.ts",
  // C2928: the drain sends the one-tap answers with what is noted around a
  // session, by a route home hands nothing on from; and, as a session leaves,
  // the copy's receipt names it on them, sending nothing.
  "src/lib/home-link/session-notes.ts",
  "src/lib/tenant/copy-receipt.ts",
  // Practice's footnote says the offline set in the strip's own words.
  "src/lib/home-link/words.ts",
  // The limits page counts the kept reflections and their audio's bytes,
  // through `import()`, and sends nothing (C2193).
  "src/lib/limits/index.ts",
  "src/main.tsx",
  "src/components/player/completion-summary.tsx",
  "src/components/player/live-player.tsx",
  "src/components/player/session-chrome.tsx",
  "src/routes/_dashboard/sessions/index.tsx",
  // The phone's study list (EDGES): the strip and each session's line, as the
  // route draws them on the desktop, and its reflections read here; it sends
  // nothing.
  "src/components/sessions/phone-study-list.tsx",
  // The study export's button (LA24): it opens `lib/agent-export`'s share.
  "src/components/settings/device-share-with-agent.tsx",
]
const TESTS = ["src/**/__tests__/**", "src/**/*.test.{ts,tsx}"]

// A4 (packages/some-vite-config/AUDIENCES.md): the web surface's door hands
// out its gated workspaces only through its index, so nothing reaches below
// it. The door's own files are held to it too; none imports another through `@/`.
const DOOR_PATTERN = {
  regex: "^@/lib/web-surface/",
  message:
    "Import the web surface through its door, `@/lib/web-surface`, never below it: the index keeps each gated workspace behind its guard. See packages/some-vite-config/AUDIENCES.md, A4.",
}

const REFLECTION_GUARD =
  "A module that reads a reflection could hand it past home (a share, the clipboard, a download, a link, the Jobs mailbox). If this one opens none of those, or only a way LA24 lists, add it to the list in oxlint.config.ts with what it does. Sending one home is free. See docs/learner-data-authority.md, LA24."

export default defineConfig(
  appsRecommended,
  exhaustiveSwitchConfig,
  intentGuardConfig,
  queryGuardConfig,
  ownerGuardConfig,
  keptRecordConfig.map((block) =>
    block.ignorePatterns !== undefined
      ? block
      : {
          ...block,
          files: ["src/**/*.{ts,tsx}"],
          excludeFiles: [
            ...(block.excludeFiles ?? []),
            "src/lib/tenant/storage.ts",
            "src/lib/demo/viewer-storage.ts",
            "src/test-support/**",
          ],
        }
  ),
  [
    {
      files: ["src/**/*.{ts,tsx}"],
      rules: {
        "no-restricted-globals": [
          "error",
          ...["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map(
            (name) => ({ name, message: NETWORK_GUARD })
          ),
        ],
        "no-restricted-properties": [
          "error",
          ...["window", "globalThis", "self"].flatMap((object) =>
            ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"].map(
              (property) => ({ object, property, message: NETWORK_GUARD })
            )
          ),
          {
            object: "navigator",
            property: "sendBeacon",
            message: NETWORK_GUARD,
          },
        ],
      },
    },
    {
      // The files that are the choke point: the account/ceremony transport,
      // the Android build's wrapper that answers `file_host` routes from the
      // device's own database, and the socket to home. Tests stub the
      // network on purpose.
      files: [
        "src/lib/file-host-config/client.ts",
        "src/lib/device-backend/interceptor/index.ts",
        // LA21: the one module that opens a WebSocket to home.
        "src/lib/home-link/live-socket.ts",
        "src/test-support/**",
        "src/**/__tests__/**",
        "src/**/*.test.{ts,tsx}",
      ],
      rules: {
        "no-restricted-globals": "off",
        "no-restricted-properties": "off",
      },
    },

    {
      // MDX is a Node build step and never part of a browser bundle.
      files: ["scripts/render-investigations.tsx"],
      rules: { "deps/no-extraneous-dependencies": "off" },
    },

    // LA24 (docs/learner-data-authority.md): who may read a reflection. Both
    // blocks are allowlists, and restate base.config.ts's patterns, which a
    // block setting this rule would otherwise replace.
    {
      files: REFLECTION_MODULES,
      excludeFiles: TESTS,
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              parentRelativeImportPattern,
              compiledPackageStyleImportBanPattern,
              DOOR_PATTERN,
              {
                group: allowOnly(REFLECTION_MAY_IMPORT),
                message: REFLECTION_GUARD,
              },
              {
                group: [
                  "@some-ui/fetch-kit",
                  "@some-ui/fetch-kit/**",
                  "@capacitor/**",
                ],
                message: REFLECTION_GUARD,
              },
            ],
          },
        ],
      },
    },
    {
      files: ["src/**/*.{ts,tsx}"],
      excludeFiles: [...REFLECTION_MODULES, ...REFLECTION_IMPORTERS, ...TESTS],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              parentRelativeImportPattern,
              compiledPackageStyleImportBanPattern,
              DOOR_PATTERN,
              {
                // `reflection-voice/budget` is a size, which the storage
                // budget reserves; it holds no reflection.
                group: [
                  "@/lib/session-reflection",
                  "@/lib/session-reflection/**",
                  "@/lib/agent-export",
                  "@/lib/agent-export/**",
                  "@/lib/reflection-voice",
                  "@/lib/reflection-voice/**",
                  "!@/lib/reflection-voice/budget",
                  "@/components/reflection",
                  "@/components/reflection/**",
                ],
                message: REFLECTION_GUARD,
              },
            ],
          },
        ],
      },
    },

    {
      // A4 for what both LA24 blocks leave out, restating the preset's patterns.
      files: [...REFLECTION_IMPORTERS, ...TESTS],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              parentRelativeImportPattern,
              compiledPackageStyleImportBanPattern,
              DOOR_PATTERN,
            ],
          },
        ],
      },
    },
  ]
)
