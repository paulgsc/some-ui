import type { Preset } from "@eslint/define-config.js"

const fitsTheBoxConfig: Preset = [
  {
    files: ["**/*.{ts,tsx,jsx}"],
    rules: {
      // The structural half (#899): a flexible child that cannot shrink below
      // its content raises every ancestor's floor. It reads a flex
      // parent/child relationship, not a single class.

      "fits-the-box/no-unshrinkable-flex-child": "warn",
      "fits-the-box/no-greedy-overflow": [
        "warn",
        {
          // Surfaces whose entire purpose is a long scrollable region. Kept
          // as an explicit list so adding one is a decision someone makes on
          // the record, not a class name that slipped through.
          allowInFiles: [
            // Primitives whose scroll *is* the primitive: a scroll area.
            "scroll-area",
            "sidebar",
            // Surfaces whose length belongs to the author, not the layout.
            "code-display",
            "chat",
            "resume",
          ],
        },
      ],
    },
  },
]

export default fitsTheBoxConfig
