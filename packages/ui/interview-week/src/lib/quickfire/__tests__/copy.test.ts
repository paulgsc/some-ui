import { copyForChat } from "@interview-week/lib/quickfire/copy"
import type { QuickfireCard } from "@interview-week/lib/quickfire/set"
import { expect, it } from "vitest"

const CARD: QuickfireCard = {
  kind: "knowledge",
  id: "q1",
  subject: "rust",
  level: "everyday",
  question: "Which print does the compiler refuse?",
  code: { language: "rust", text: "let w = v;" },
  choices: [
    { id: "A", text: "Both" },
    { id: "B", text: "Neither" },
  ],
}

it("gives the chat the card, the pick and the reason", () => {
  expect(copyForChat({ card: CARD, picked: "B", said: "v is still there" }))
    .toBe(`# Quickfire: a question about Rust

Which print does the compiler refuse?

\`\`\`rust
let w = v;
\`\`\`

- A: Both
- B: Neither

I picked B: Neither

My reason, as I said it aloud:

\`\`\`text
v is still there
\`\`\`

Tell me whether B is right, and why each other choice is right or wrong. Then tell me what my reason got right and missed.
I haven't been told the answer, so say so if you aren't sure of it.
`)
})

it("leaves out a reason not said, and asks for a pick not made", () => {
  const picked = copyForChat({ card: CARD, picked: "A", said: null })
  expect(picked).toContain("I picked A: Both")
  expect(picked).not.toContain("My reason")
  const unpicked = copyForChat({ card: CARD, picked: null, said: null })
  expect(unpicked).toContain("I haven't picked yet")
  expect(unpicked).not.toContain("I picked")
})
