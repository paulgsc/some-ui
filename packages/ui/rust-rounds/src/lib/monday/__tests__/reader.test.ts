/**
 * A week's readings (RR39, #4153). The family: the week before or from
 * `READINGS_FROM`; a passage that is in the linked section, in another part
 * of the page, changed, cut short or empty; a page that answers, doesn't, or
 * lacks the anchor; and a chapter Drive holds, lacks, or a run told to go
 * without it.
 */
import type { ReadingValues } from "@rust-rounds/lib/formats/reading"
import { ReadingValuesSchema } from "@rust-rounds/lib/formats/reading"
import { READINGS_FROM } from "@rust-rounds/lib/formats/week-id"
import type { Library, TicketReadings } from "@rust-rounds/lib/monday/reader"
import {
  passageProblem,
  readerNeeds,
  readingsOf,
} from "@rust-rounds/lib/monday/reader"
import { describe, expect, it } from "vitest"

const PAGE = "https://doc.rust-lang.org/reference/types/closure.html"

/** The shape mdBook and rustdoc give a page. */
const HTML = `<h1 class="menu">The book</h1><main><h1 id="closures">Closures</h1>
<p>A closure expression produces a closure value with a unique, anonymous type that cannot be written out.</p>
<h2 id="capture-modes"><a class="header" href="#capture-modes">Capture modes</a></h2>
<div class="rule" id="r-one"><a class="rule-link" href="#r-one"><span>[type<wbr>.one]</span></a></div>
<p>A <em>capture mode</em> determines how a <a href="x">place expression</a> from the environment is borrowed or moved into the closure.</p>
<div class="rule" id="r-two"><a class="rule-link" href="#r-two"><span>[type<wbr>.two]</span></a></div>
<p>The mode isn’t affected by the code surrounding the closure, such as <code>Vec&lt;T&gt;</code>.</p>
<pre><code><span class="boring">fn main() {
</span>let c = || s.push(&quot;x&quot;);
<span class="boring">}
</span></code></pre>
<ol>
<li>Immutable borrow, captured as a shared reference<sup class="footnote-reference"><a href="#f">1</a></sup>.</li><li>Move, captured by moving the value into the closure.</li>
</ol>
<h3 id="copy-values">Copy values</h3>
<p>Values that implement Copy that are moved into the closure are therefore captured with the immutable mode.</p></main>`

const PASSAGE = `A capture mode determines how a place expression from the environment is borrowed or moved into the closure.

The mode isn't affected by the code surrounding the closure, such as \`Vec<T>\`.

\`\`\`rust
let c = || s.push("x");
\`\`\``

const at = (passage: string, anchor = "#capture-modes"): string | null =>
  passageProblem(passage, `${PAGE}${anchor}`, { kind: "page", html: HTML })

describe("a passage held to its source", () => {
  it("is found across the page's markup, its rule labels and a snippet's hidden lines", () => {
    expect(at(PASSAGE)).toBeNull()
    expect(at(PASSAGE, "#r-one")).toBeNull()
  })

  it("may keep a list's marks", () => {
    expect(
      at(
        "1. Immutable borrow, captured as a shared reference.\n2. Move, captured by moving the value into the closure."
      )
    ).toBeNull()
  })

  it("is the page's own opening when its link has no anchor", () => {
    const opening =
      "A closure expression produces a closure value with a unique, anonymous type that cannot be written out."
    expect(at(opening, "")).toBeNull()
    expect(at(PASSAGE, "")).toMatch(/isn't in the section/)
  })

  it("is found under an anchor rustdoc encodes, and refused under one that can't be read", () => {
    const page = {
      kind: "page",
      html: `<h3 id="impl-Send-for-Arc%3CT%3E">impl</h3><p>${PASSAGE}</p>`,
    } as const
    const url = "https://doc.rust-lang.org/std/sync/struct.Arc.html"
    expect(
      passageProblem(
        PASSAGE.replace(/```.*/g, ""),
        `${url}#impl-Send-for-Arc%3CT%3E`,
        {
          ...page,
          html: page.html.replace(/```.*/g, "").replace("<T>", "&lt;T&gt;"),
        }
      )
    ).toBeNull()
    expect(passageProblem(PASSAGE, `${url}#50%`, page)).toMatch(/has no #50%/)
  })

  it.each([
    [
      "its start inside a word",
      "mutable borrow, captured as a shared reference. Move, captured by moving the value into the closure.",
    ],
    ["a word changed", PASSAGE.replace("borrowed", "copied")],
    ["words left out", PASSAGE.replace("from the environment ", "")],
    [
      "words of the next section",
      "Values that implement Copy that are moved into the closure are therefore captured with the immutable mode.",
    ],
    [
      "words of the section before",
      "A closure expression produces a closure value with a unique, anonymous type that cannot be written out.",
    ],
  ])("is refused with %s", (_, passage) => {
    expect(at(passage)).toMatch(/isn't in the section/)
  })

  it("is refused with words of its own on a fence's line", () => {
    for (const line of [
      "```A closure always moves everything.```",
      "```Note``` closures are always Send.",
    ])
      expect(at(`${PASSAGE}\n${line}`)).toMatch(/fence that isn't alone/)
  })

  it("is refused when it is too short to say where it came from", () => {
    expect(at("the closure")).toMatch(/is 2 words/)
  })

  it("is refused when its page doesn't answer, or has no such heading", () => {
    expect(at(PASSAGE, "#nowhere")).toMatch(/has no #nowhere/)
    expect(
      passageProblem(PASSAGE, PAGE, {
        kind: "no-answer",
        why: "it answered 404",
      })
    ).toMatch(/doesn't answer: it answered 404/)
  })
})

const reading: ReadingValues = ReadingValuesSchema.parse({
  for: { kind: "fork", fork: 1 },
  source: "rust-reference",
  what: "How a closure takes what it uses",
  part: "Capture modes, its first two rules",
  why: "The thread's closure has to take the audio some way.",
  url: `${PAGE}#capture-modes`,
  passage: PASSAGE,
  plain: "The compiler picks the gentlest way that still works.",
})

const ticket = (readings?: Array<ReadingValues>): TicketReadings => ({
  id: "RR-101",
  title: "Hear a take",
  readings,
})

const library = (onDrive: Library["onDrive"]): Library => ({
  page: (url) =>
    url === PAGE
      ? { kind: "page", html: HTML }
      : { kind: "no-answer", why: "it answered 404" },
  onDrive,
})

const CHAPTER = "https://drive.google.com/file/d/abc/view"

describe("a ticket's readings", () => {
  it("open their chapter, found on Drive by its own words, with the minutes counted", () => {
    const problems: Array<string> = []
    const [chapter] = readerNeeds([ticket([reading])], READINGS_FROM).chapters
    expect(chapter?.name).toBe(
      "2027-w02-rr-101-1-how-a-closure-takes-what-it-uses.md"
    )
    expect(chapter?.text).toContain('> let c = || s.push("x");')
    expect(chapter?.text).toContain("under [MIT or Apache-2.0]")
    const { passage: _passage, plain: _plain, ...rest } = reading
    expect(
      readingsOf(
        ticket([reading]),
        READINGS_FROM,
        library(({ text }) =>
          text === chapter?.text
            ? { kind: "held", url: CHAPTER }
            : { kind: "missing" }
        ),
        problems
      )
    ).toEqual([{ ...rest, minutes: 1, chapter: CHAPTER }])
    expect(problems).toEqual([])
  })

  it("name the chapter to put on Drive", () => {
    const missing: Array<string> = []
    readingsOf(
      ticket([reading]),
      READINGS_FROM,
      library(() => ({ kind: "missing" })),
      missing
    )
    expect(missing).toEqual([
      expect.stringContaining(
        "put reader/2027-w02-rr-101-1-how-a-closure-takes-what-it-uses.md there"
      ),
    ])
  })

  it("are refused when the chapter is longer than a sitting", () => {
    const problems: Array<string> = []
    readingsOf(
      ticket([{ ...reading, plain: "word ".repeat(1200) }]),
      READINGS_FROM,
      library(() => ({ kind: "without" })),
      problems
    )
    expect(problems).toEqual([expect.stringMatching(/takes 7 minutes/)])
  })

  it("start with READINGS_FROM: none before it, at least one from it", () => {
    const before: Array<string> = []
    const lib = library(() => ({ kind: "without" }))
    expect(
      readingsOf(ticket([reading]), "2027-w01", lib, before)
    ).toBeUndefined()
    expect(before).toEqual([expect.stringMatching(/leave them out/)])
    const quiet: Array<string> = []
    readingsOf(ticket(), "2027-w01", lib, quiet)
    expect(quiet).toEqual([])
    const from: Array<string> = []
    readingsOf(ticket(), READINGS_FROM, lib, from)
    expect(from).toEqual([expect.stringMatching(/points at no reading/)])
  })

  it("come only from the source they name", () => {
    expect(
      ReadingValuesSchema.safeParse({ ...reading, source: "rustonomicon" })
        .success
    ).toBe(false)
    const paper = (url: string): boolean =>
      ReadingValuesSchema.safeParse({
        ...reading,
        source: "ownership-paper",
        url,
      }).success
    expect(paper("https://arxiv.org/abs/2309.04134")).toBe(true)
    expect(paper("https://arxiv.org/abs/2309.04134/../1706.03762")).toBe(false)
    expect(paper("https://arxiv.org/abs/2309.041349")).toBe(false)
  })
})
