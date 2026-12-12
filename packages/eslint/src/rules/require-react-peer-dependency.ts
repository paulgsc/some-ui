import { namesIn, nearestManifest } from "./nearest-manifest.js"
import type { Rule } from "./rule-api.js"

// ESTree JSX nodes aren't in rule-api.ts's Node union; narrowed by `.type`.

/* oxlint-disable typescript/no-explicit-any -- ESTree JSX shapes not modeled by rule-api.ts's Node union, see comment above */

/**
 * A workspace that builds with the shared `@some-ui/vite-config` has react and
 * react-dom force-externalized (they're never bundled). For that externalized
 * reference to survive as a clean ESM `import ... from "react"` — rather than a
 * runtime `require("react")` that throws in the browser — the package MUST
 * declare react/react-dom in `peerDependencies`, so the bundler treats them as
 * consumer-provided peers. Every React library in the repo does this; the ones
 * that forgot only fail at runtime in a consuming app, never at build time.
 */
type PkgInfo = {
  /** Builds with the shared react-externalizing vite config. */
  isViteConfigLib: boolean
  peerDeps: Set<string>
  name: string
}

function resolvePkgInfo(fromFile: string): PkgInfo | null {
  const manifest = nearestManifest(fromFile)
  if (manifest === null) return null
  const name = manifest.fields.name
  return {
    isViteConfigLib: namesIn(manifest, "devDependencies").has(
      "@some-ui/vite-config"
    ),
    peerDeps: namesIn(manifest, "peerDependencies"),
    name: typeof name === "string" ? name : manifest.dir,
  }
}

function isReactDomSource(value: string): boolean {
  return value === "react-dom" || value.startsWith("react-dom/")
}

function isReactSource(value: string): boolean {
  // react/jsx-runtime etc. still imply the react peer; react-dom is handled
  // separately so its own peer entry gets checked.
  return (
    (value === "react" || value.startsWith("react/")) &&
    !isReactDomSource(value)
  )
}

export const requireReactPeerDependency: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require react/react-dom in peerDependencies for packages that build with the shared @some-ui/vite-config, which externalizes them. A React library must declare the peer contract so the consuming app supplies a single react instance (and pnpm can flag version drift) rather than leaving the requirement implicit.",
    },
    schema: [],
    messages: {
      missingReactPeer:
        '{{name}} uses React but does not list "react" in peerDependencies. Libraries built with the shared @some-ui/vite-config externalize react — declare it as a peer so the consuming app provides a single react instance. Add "react" to peerDependencies.',
      missingReactDomPeer:
        '{{name}} imports react-dom but does not list "react-dom" in peerDependencies. Libraries built with the shared @some-ui/vite-config externalize react-dom — declare it as a peer so the consuming app provides it. Add "react-dom" to peerDependencies.',
    },
  },
  create(context) {
    let reactNode: any = null
    let reactDomNode: any = null

    const noteReact = (node: any): void => {
      if (!reactNode) reactNode = node
    }
    const noteReactDom = (node: any): void => {
      if (!reactDomNode) reactDomNode = node
    }

    return {
      ImportDeclaration(node): void {
        const value = node.source.value
        if (typeof value !== "string") return
        if (isReactDomSource(value)) noteReactDom(node)
        else if (isReactSource(value)) noteReact(node)
      },
      // JSX compiles to react/jsx-runtime under the automatic runtime, so a
      // component can use React with no `import ... from "react"` at all —
      // catch that too, otherwise the most common case slips through.
      JSXElement(node: any): void {
        noteReact(node)
      },
      JSXFragment(node: any): void {
        noteReact(node)
      },
      "Program:exit"(): void {
        if (!reactNode && !reactDomNode) return

        const info = resolvePkgInfo(context.filename)
        // Only packages built with the shared react-externalizing vite config
        // need the peer entries. Apps (e.g. www) bundle react as a direct
        // dependency and have no @some-ui/vite-config — skip them.
        if (!info?.isViteConfigLib) return

        if (reactNode && !info.peerDeps.has("react")) {
          context.report({
            node: reactNode,
            messageId: "missingReactPeer",
            data: { name: info.name },
          })
        }
        if (reactDomNode && !info.peerDeps.has("react-dom")) {
          context.report({
            node: reactDomNode,
            messageId: "missingReactDomPeer",
            data: { name: info.name },
          })
        }
      },
    }
  },
}
