/**
 * WF1: a browser asks home for a newer page each time one is opened. A page
 * served with no word on it is kept as long as the browser guesses, so the
 * owner went on seeing a version two releases old. `expires -1` says
 * `no-cache`; an `add_header` would say it too, and drop the server's security
 * headers from every page.
 */

import { describe, expect, it } from "vitest"

import type { Block } from "@/lib/nginx-conf"
import {
  describeBlock,
  parseNginx,
  readRepoFile,
  serversOf,
} from "@/lib/nginx-conf"

const HTTPS_CONF = "apps/www/nginx.https.conf"
const PAGE_LOCATION = "location /"

function stalePageProblems(file: string, root: Block): Array<string> {
  const servers = serversOf(root)
  if (servers.length === 0) return [`${file}: no server block to check`]
  return servers.flatMap((server) => {
    const page = server.children.find((child) => child.head === PAGE_LOCATION)
    const where = `${file}: \`${PAGE_LOCATION}\` in ${describeBlock(server)}`
    if (page === undefined) return [`${where} is missing: no page is served.`]
    const expires = page.directives.filter((d) => d.startsWith("expires "))
    return [
      ...(expires.length === 1 && expires[0] === "expires -1"
        ? []
        : [
            `${where} must say \`expires -1;\`, once, or a browser keeps an old page after a release.`,
          ]),
      ...(page.directives.some((d) => d.startsWith("add_header "))
        ? [
            `${where} has an \`add_header\`, which drops the security headers from every page.`,
          ]
        : []),
    ]
  })
}

describe("a release is seen on the next visit (WF1)", () => {
  it("has a browser ask for a newer page each time it opens one", () => {
    const conf = parseNginx(readRepoFile(HTTPS_CONF), HTTPS_CONF)
    expect(stalePageProblems(HTTPS_CONF, conf)).toEqual([])
  })

  it("flags a page a browser may keep, and one that loses its headers", () => {
    const problems = (page: string): number =>
      stalePageProblems("f", parseNginx(`server { ${page} }`, "f")).length
    expect(problems("location / { expires -1; }")).toBe(0)
    expect(problems("location / { try_files $uri /index.html; }")).toBe(1)
    expect(problems("location / { expires 1y; }")).toBe(1)
    expect(problems("location / { expires -1; add_header A b; }")).toBe(1)
    expect(problems("location /api/ { expires -1; }")).toBe(1)
    expect(stalePageProblems("f", parseNginx("", "f"))).toHaveLength(1)
  })
})
