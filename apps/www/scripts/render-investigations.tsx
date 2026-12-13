import { readFile } from "node:fs/promises"
import { createElement, isValidElement } from "react"
import type { ReactElement, ReactNode } from "react"
import * as jsx from "react/jsx-runtime"
import {
  PAGE_FILTER_CAPTURE,
  PAGE_FILTER_CAPTURE_DIR,
  pageFilterFigureKey,
} from "@/landing/frozen-evidence"
import { investigationMediaUrl } from "@/landing/investigation-comic"
import type { InvestigationId } from "@/landing/investigation-comic"
import { SITE_BASE, SITE_URL } from "@/landing/output"
import type { SitePage } from "@/landing/output"
import { escapeHtml as e } from "@/landing/render"
import { investigationThemeCss } from "@/landing/themes"
import type { LandingTheme } from "@/landing/themes"
import { LANDING_WORDS } from "@/landing/words"
import { evaluate } from "@mdx-js/mdx"
import { renderToStaticMarkup } from "react-dom/server"
import remarkGfm from "remark-gfm"

const FIGURES: Readonly<Record<InvestigationId, ReadonlyArray<string>>> = {
  "page-filter": [
    pageFilterFigureKey("pf-01-navigation-flash.png"),
    pageFilterFigureKey("pf-02-hovercard-flash.png"),
    pageFilterFigureKey("pf-03-filmstrip.png"),
    pageFilterFigureKey("pf-04-actions-log-main-thread.png"),
    "stills/page-filter.png",
  ],
  cores: ["stills/cores.png"],
}
const SOURCES: Readonly<Record<InvestigationId, URL>> = {
  "page-filter": new URL(
    "../src/landing/investigations/page-filter.mdx",
    import.meta.url
  ),
  cores: new URL("../src/landing/investigations/cores.mdx", import.meta.url),
}
export const investigationFigureKeys = Object.values(FIGURES).flat()

type SourceNode = {
  readonly type: string
  readonly name?: string
  readonly url?: string
  readonly children?: ReadonlyArray<SourceNode>
  readonly attributes?: ReadonlyArray<{
    readonly type: string
    readonly name?: string
    readonly value?: unknown
  }>
}

function validate(node: SourceNode): void {
  const { type, name, url } = node
  if (type === "mdxJsxFlowElement") {
    const attrs = node.attributes ?? []
    const figure =
      name === "Figure" &&
      attrs.length === 3 &&
      ["alt", "src", "caption"].every((prop) =>
        attrs.some(
          (attr) =>
            attr.name === prop &&
            attr.type === "mdxJsxAttribute" &&
            typeof attr.value === "string"
        )
      )
    const callout =
      (name === "Measured" || name === "Hypothesis") && attrs.length === 0
    if (!figure && !callout)
      throw new Error("Unexpected investigation component or attribute")
  } else if (
    type.startsWith("mdx") ||
    type === "html" ||
    type === "image" ||
    type === "imageReference"
  ) {
    throw new Error(`Unexpected investigation content: ${type}`)
  }
  if (
    (type === "link" || type === "definition") &&
    !(url?.startsWith("https://") || url?.startsWith("#"))
  )
    throw new Error("Investigation links must be HTTPS or an in-page anchor")
  node.children?.forEach(validate)
}

const restrictSource = (): typeof validate => validate

function headingText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(headingText).join("")
  return isValidElement<{ readonly children?: ReactNode }>(node)
    ? headingText(node.props.children)
    : ""
}

export async function renderInvestigations(
  available: (key: string) => boolean,
  themes: ReadonlyArray<LandingTheme>
): Promise<ReadonlyArray<SitePage>> {
  return Promise.all(
    LANDING_WORDS.gaps.map(async (gap): Promise<SitePage> => {
      const source = await readFile(SOURCES[gap.id], "utf8")
      const meta = /^export const meta = \{\n([\s\S]*?)\n\}\n/u.exec(source)
      if (meta === null || !meta[1].includes(`id: "${gap.id}"`))
        throw new Error("Missing investigation metadata")
      const captured = /captured: "(\d{4}-\d{2}-\d{2})"/u.exec(meta[1])?.[1]
      const pins = [
        ...meta[1].matchAll(/"(paulgsc\/(?:some-ui|server)@[a-f0-9]{40})"/gu),
      ].map((match) => match[1])
      if (!captured || pins.length === 0)
        throw new Error("Missing investigation capture date or source pins")
      const id = /captureId: "([a-z0-9-]+)"/u.exec(meta[1])?.[1]
      const frozen =
        id === PAGE_FILTER_CAPTURE.id &&
        captured === PAGE_FILTER_CAPTURE.date &&
        pins.includes(PAGE_FILTER_CAPTURE.pin)
      const headings: Array<readonly [string, string]> = []
      const Figure = ({
        src,
        alt,
        caption,
      }: {
        readonly src: string
        readonly alt: string
        readonly caption: string
      }): ReactElement => {
        if (!FIGURES[gap.id].includes(src))
          throw new Error(`Unexpected investigation media key: ${src}`)
        const url = investigationMediaUrl(src)
        return (
          <figure>
            {available(src) &&
            (!src.startsWith(PAGE_FILTER_CAPTURE_DIR) || frozen) ? (
              <a href={url}>
                <img src={url} alt={alt} loading="lazy" />
              </a>
            ) : (
              <p>
                {src.startsWith(PAGE_FILTER_CAPTURE_DIR)
                  ? "The original December 13 capture is not available in this deploy."
                  : "This figure was not built for this deploy."}
              </p>
            )}
            <figcaption>{caption}</figcaption>
          </figure>
        )
      }
      const Measured = ({
        children,
      }: {
        readonly children: ReactNode
      }): ReactElement => (
        <aside className="callout measured">
          <strong>Measured</strong>
          {children}
        </aside>
      )
      const Hypothesis = ({
        children,
      }: {
        readonly children: ReactNode
      }): ReactElement => (
        <aside className="callout hypothesis">
          <strong>Hypothesis, not measured</strong>
          {children}
        </aside>
      )
      const heading = ({
        children,
      }: {
        readonly children: ReactNode
      }): ReactElement => {
        const label = headingText(children)
        const slug = `section-${String(headings.length + 1)}-${label
          .toLowerCase()
          .replace(/[^a-z0-9]+/gu, "-")
          .replace(/^-|-$/gu, "")}`
        headings.push([slug, label])
        return (
          <h2 id={slug}>
            <a href={`#${slug}`}>{children}</a>
          </h2>
        )
      }
      const table = ({
        children,
      }: {
        readonly children: ReactNode
      }): ReactElement => (
        <div className="investigation-table">
          <table>{children}</table>
        </div>
      )
      const mod = await evaluate(source.slice(meta[0].length), {
        ...jsx,
        remarkPlugins: [remarkGfm, restrictSource],
      })
      const article = renderToStaticMarkup(
        createElement(mod.default, {
          components: {
            Figure,
            Measured,
            Hypothesis,
            h1: (): null => null,
            h2: heading,
            table,
          },
        })
      )
      const links = `<ol>${headings.map(([slug, label]) => `<li><a href="#${e(slug)}">${e(label)}</a></li>`).join("")}</ol>`
      const title = e(gap.title)
      return {
        file: `${gap.writeup}index.html`,
        template: "page",
        head: `<title>${title}</title><meta name="description" content="${e(gap.summary)}"><link rel="canonical" href="${SITE_URL}${gap.writeup}"><style>${investigationThemeCss(themes)}</style>`,
        body: `<div class="investigation-doc">
        <header><a href="${SITE_BASE}#investigations">← All investigations</a><p>Paul Gathondu · ${e(LANDING_WORDS.role)}</p></header>
        <main><nav class="investigation-toc" aria-label="On this page"><strong>On this page</strong>${links}</nav>
          <article><p class="investigation-pin">Open investigation · technical write-up</p><h1>${title}</h1>
          <p class="investigation-pin">Captured ${e(captured)} · pinned to ${pins.map((pin) => `<code>${e(pin)}</code>`).join(", ")}</p>
          <details class="investigation-mobile-toc"><summary>On this page</summary>${links}</details>${article}</article></main>
        <footer>${e(LANDING_WORDS.footerKeeps)}</footer>
      </div>`,
      }
    })
  )
}
