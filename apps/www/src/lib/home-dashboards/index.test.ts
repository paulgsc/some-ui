import { LEDGER } from "@some-ui/assurance"
import { describe, expect, it } from "vitest"

import { DASHBOARD_GROUPS, grafanaBeside } from "@/lib/home-dashboards"

describe("home's dashboards", () => {
  it("ER3: has a card for exactly the dashboards the server is held to keep", () => {
    const held = LEDGER.families
      .flatMap((family) => family.objectives)
      .find((objective) => objective.id === "ER3")
      ?.proof?.flatMap(
        (proof) =>
          /^server:infra\/grafana\/dashboards\/[\w-]+\.jsonnet#uid: '([\w-]+)'$/.exec(
            proof
          )?.[1] ?? []
      )
    const carded = DASHBOARD_GROUPS.flatMap((group) =>
      group.dashboards.map((dashboard) => dashboard.uid)
    )
    expect(held?.sort()).toEqual(carded.sort())
  })

  it("finds Grafana beside the web app, and nowhere else", () => {
    expect(grafanaBeside("https://www.home.example")).toBe(
      "https://grafana.home.example"
    )
    for (const elsewhere of [
      "http://localhost:5173",
      "https://home.example",
      "http://www.home.example",
      "https://www.home.example:8443",
    ]) {
      expect(grafanaBeside(elsewhere)).toBeNull()
    }
  })
})
