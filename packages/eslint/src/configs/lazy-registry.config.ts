import type { Preset } from "@eslint/define-config.js"

const lazyRegistryConfig: Preset = [
  {
    // Every file of whoever extends this - which is `appsRecommended`, and
    // only that. A path glob can't do the scoping here: each workspace runs
    // Oxlint from its own directory, so `apps/**` matches nothing when the
    // base path already *is* `apps/www`. Who extends the preset is the
    // scope.
    files: ["**/*.{ts,tsx}"],
    rules: {
      "lazy-registry/no-eager-registry-import": [
        "error",
        {
          // Every package behind a key in `componentRegistry`.
          packages: [
            "@some-ui/honeycomb",
            "@some-ui/leetype",
            "@some-ui/topik",
          ],
        },
      ],
    },
  },
]

export default lazyRegistryConfig
