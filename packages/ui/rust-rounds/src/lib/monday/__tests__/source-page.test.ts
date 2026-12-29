/**
 * A passage copied from a source's page (RR39, C2751). The family: where the
 * link opens (a heading, a rule's label, an encoded anchor, no anchor, one
 * that isn't there), what the page holds between the two ends (paragraphs,
 * lists, snippets, notes, powers, the page's own marks, what is never drawn), and ends that name
 * nothing, or more than one place.
 */
import type { PassageBlock } from "@rust-rounds/lib/formats/chapter"
import type { Copied, Span } from "@rust-rounds/lib/monday/source-page"
import { copyPassage } from "@rust-rounds/lib/monday/source-page"
import { describe, expect, it } from "vitest"

/** The shapes mdBook and rustdoc give a page. */
const HTML = `<h1 class="menu-title">The book</h1><main>
<h1 id="closures"><a class="header" href="#closures">Closures</a></h1>
<p>A closure expression produces a <em>closure value</em>.</p>
<h2 id="modes"><a class="header" href="#modes">Capture modes</a></h2>
<div class="rule" id="r-one"><a class="rule-link" href="#r-one">[type<wbr>.one]</a><div class="test-link">Tests</div></div>
<div class="tests-popup popup-hidden">Tests with this rule: <ul><li>tests/ui/x.rs</li></ul></div>
<p>The modes, <code>Vec&lt;T&gt;</code>
included, aren’t “magic”<sup id="fnref1"><a href="#fn1">1</a></sup>:</p><ol>
<li>Immutable borrow, up to 2<sup>29</sup>.</li><li><p>Move.</p><ul><li>By value &lt;always&gt;.</li></ul></li>
</ol><!-- a note to editors -->
<pre><code><span class="boring">fn main() {
</span>let c = || s.push("x"); // one
c();
<span class="boring">}
</span></code></pre>
<p><img alt="A stack and a heap" src="x.svg"></p><div class="grammar-hidden"><p>ClosureExpression</p></div>
<table><tr><td>Mode</td><td></td><td>−(2<sup>n − 1</sup>)</td></tr></table>
Loose words, <a href="x">linked</a>.
<blockquote><p>A note.</p></blockquote>
<section id="method.push"><span class="rightside">1.0.0</span><h4 class="code-header">pub fn push()</h4></section>
<p>Appends an element.</p>
<p>Appends another.</p>
<h3 id="empty">Empty</h3>
<h3 id="impl-Send-for-Arc%3CT%3E">impl Send</h3>
<p>It is Send.</p></main>`

const copy = (anchor: string, span: Span): Copied => {
  const doc = document.implementation.createHTMLDocument()
  doc.documentElement.innerHTML = HTML
  return copyPassage(doc, `https://doc.rust-lang.org/x.html${anchor}`, span)
}
/** A paragraph as the phone draws it. */
const text = (words: string, depth = 0): PassageBlock => ({
  kind: "text",
  text: words,
  depth,
})
const why = (copied: Copied): string => (copied.ok ? "" : copied.why)

describe("a passage of the TypeScript Handbook", () => {
  it("keeps its code's lines and an error's words, without the page's marks", () => {
    const doc = document.implementation.createHTMLDocument()
    doc.body.innerHTML = `<main><h2 id="never">never</h2><p>It narrows to <code>never</code>:</p>
<pre class="shiki twoslash"><div class="language-id">ts</div><div class="code-container"><code><div class="line"><span>switch</span> (s) {</div><div class="line">&nbsp;</div><div class="line">  const x: <data-lsp lsp="type never">never</data-lsp> = s;</div><div class="meta-line"><span class="popover-prefix">      </span><span class="popover">const x: never</span></div><span class="error"><span>Type 'A' is not assignable to type 'never'.</span><span class="code">2322</span></span><span class="error-behind">Type 'A' is not assignable to type 'never'.</span><div class="line">}</div></code><a class="playground-link" href="x">Try</a></div></pre></main>`
    const copied = copyPassage(doc, "https://x/#never", {
      from: "It narrows",
      to: "= s; const x: never Type 'A' is not assignable to type 'never'. }",
    })
    expect(copied).toEqual({
      ok: true,
      passage: [
        { kind: "text", text: "It narrows to `never`:", depth: 0 },
        {
          kind: "code",
          code: "switch (s) {\n\n  const x: never = s;\n      const x: never\nType 'A' is not assignable to type 'never'.\n}",
          depth: 0,
        },
      ],
    })
  })
})

describe("a passage copied from its source", () => {
  it("is everything between its ends, in order, without the page's own marks", () => {
    const whole = {
      ok: true,
      passage: [
        text("The modes, `Vec<T>` included, aren’t “magic”:"),
        { ...text("Immutable borrow, up to 2^29."), kind: "item", mark: "1." },
        { ...text("Move."), kind: "item", mark: "2." },
        { ...text("By value <always>.", 1), kind: "item", mark: "•" },
        {
          kind: "code",
          code: 'let c = || s.push("x"); // one\nc();',
          depth: 0,
        },
        text("(A picture: A stack and a heap)"),
        text("Mode · (blank) · −(2^(n − 1))"),
        text("Loose words, linked."),
        text("A note.", 1),
      ],
    }
    const span = { from: "The modes, `Vec<T>` included, aren't", to: "A note." }
    expect(copy("#modes", span)).toEqual(whole)
    expect(copy("#r-one", span)).toEqual(whole)
  })

  it("holds no word a browser never draws, and every one it does", () => {
    const doc = document.implementation.createHTMLDocument()
    doc.body.innerHTML = `<main><p>Refs <svg><title>unseen</title><desc>unseen</desc><metadata>unseen</metadata></svg><math><semantics><mi>x</mi><annotation>unseen</annotation><annotation-xml>unseen</annotation-xml></semantics></math> <audio>unseen</audio><canvas>unseen</canvas><datalist>unseen</datalist><iframe>unseen</iframe><meter>unseen</meter><noembed>unseen</noembed><noframes>unseen</noframes><noscript>unseen</noscript><progress>unseen</progress><ruby>hold<rp>unseen</rp></ruby><script>unseen</script><style>unseen</style><template>unseen</template><title>unseen</title><video>unseen</video> <object>values</object>.</p></main>`
    expect(copyPassage(doc, "https://x/", { from: "Refs", to: "." })).toEqual({
      ok: true,
      passage: [text("Refs x hold values.")],
    })
  })

  it("holds none of a table's row either", () => {
    const doc = document.implementation.createHTMLDocument()
    doc.body.innerHTML =
      "<main><table><tr><td>One</td><script>unseen</script><template>unseen</template><td>two</td></tr></table></main>"
    expect(copyPassage(doc, "https://x/", { from: "One", to: "two" })).toEqual({
      ok: true,
      passage: [text("One · two")],
    })
  })

  it("takes a block whole, wherever in it its ends are", () => {
    expect(why(copy("#modes", { from: "By value", to: "A note." }))).toMatch(
      /inside the one that starts "Move\. By value <always>\."/
    )
    expect(copy("#modes", { from: "Mode", to: "−(2n − 1)" }).ok).toBe(true)
    expect(copy("#modes", { from: "Immutable", to: "229." })).toEqual({
      ok: true,
      passage: [
        { ...text("Immutable borrow, up to 2^29."), kind: "item", mark: "1." },
      ],
    })
  })

  it("is found under a method, an encoded anchor, and a link with none", () => {
    expect(
      copy("#method.push", { from: "Appends an element", to: "element." }).ok
    ).toBe(true)
    expect(
      copy("#impl-Send-for-Arc%3CT%3E", { from: "It is", to: "Send." }).ok
    ).toBe(true)
    expect(copy("", { from: "A closure", to: "closure value." })).toEqual({
      ok: true,
      passage: [text("A closure expression produces a closure value.")],
    })
  })

  it("is refused past its own heading, or under an anchor the page hasn't", () => {
    expect(why(copy("", { from: "The modes", to: "A note." }))).toMatch(
      /starts with "The modes"/
    )
    expect(why(copy("#modes", { from: "The modes", to: "element." }))).toMatch(
      /ends with "element\."/
    )
    expect(why(copy("#nowhere", { from: "x", to: "x" }))).toMatch(/no #nowhere/)
    expect(why(copy("#50%", { from: "x", to: "x" }))).toMatch(/no #50%/)
  })

  it("is refused under a heading with nothing under it", () => {
    expect(why(copy("#empty", { from: "It is", to: "Send." }))).toMatch(
      /starts with "It is"/
    )
  })

  it("is refused when an end names more than one place, or none", () => {
    expect(why(copy("#modes", { from: "The modes", to: "." }))).toMatch(
      /places from there on end with "\."/
    )
    expect(
      why(copy("#method.push", { from: "Appends", to: "element." }))
    ).toMatch(/2 places there start with/)
    expect(why(copy("#modes", { from: "``", to: "A note." }))).toMatch(
      /starts with/
    )
  })
})
