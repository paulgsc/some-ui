/** An APK exercise using the audited, invented drama from the TOPIK prompt. */
import { readFileSync } from "node:fs"
import { z } from "zod"

import type { Walk } from "./run"

const sample = z.object({ schema: z.literal("some-ui.stub-sample/snips/1") })
const reply = `textarea[aria-label="Your model's reply"]`

function walk(): Walk {
  const prompt = readFileSync(
    new URL(
      "../../../ui/topik/src/lib/topik/generation/tree-prompt.md",
      import.meta.url
    ),
    "utf8"
  )
  const example = prompt.split("## Worked example").at(1)
  const tree = example?.match(/```json\n([\s\S]*?)\n```/)?.[1]
  if (tree === undefined)
    throw new Error("The TOPIK prompt needs its sample drama")
  return {
    app: "hangul-topik",
    stage: {
      kind: "apk",
      pkg: "dev.paulgsc.someui",
      path: "/practice",
      home: "https://10.0.2.2:8787",
    },
    steps: [
      {
        label: "Practice opens",
        action: { kind: "open" },
        until: 'button:text-is("Next lesson")',
        holdMs: 2000,
      },
      {
        label: "Korean materials",
        action: { kind: "tap", target: 'button:text-is("Next lesson")' },
        until: 'button:has-text("Write your own drama")',
        holdMs: 1800,
      },
      {
        label: "Open the sample editor",
        action: {
          kind: "tap",
          target: 'button:has-text("Write your own drama")',
        },
        until: reply,
        holdMs: 1800,
      },
      {
        label: "Paste the sample drama",
        action: { kind: "fill", target: reply, text: tree },
        holdMs: 1000,
      },
      {
        label: "Read the sample reply",
        action: { kind: "tap", target: 'button:text-is("Read the reply")' },
        until: 'button:text-is("Start")',
        holdMs: 1500,
      },
      {
        label: "A Korean story opens",
        action: { kind: "tap", target: 'button:text-is("Start")' },
        until: '[data-slot="drama-narration"]',
        holdMs: 3000,
      },
      {
        label: "Read the Korean line",
        action: { kind: "tap", target: 'button:text-is("Next")' },
        until: '[data-slot="drama-line"]',
        holdMs: 2500,
      },
      {
        label: "Choosing a polite Korean reply",
        action: { kind: "tap", target: 'button:text-is("Next")' },
        until: '[role="group"][aria-label="Choose"]',
        holdMs: 2800,
      },
      {
        label: "Seeing the consequence",
        action: { kind: "tap", target: 'button:has-text("네, 감사합니다.")' },
        until: '[data-slot="drama-chosen"]',
        holdMs: 3200,
      },
    ],
  }
}

export const hangulTopik = { sample, walk }
