/**
 * The Dashboards page's cards (DASH, #4562): the dashboards home's Grafana
 * serves, in the order someone asks "is anything wrong?", and where that
 * Grafana is.
 *
 * Each `uid` is fixed in paulgsc/server's `infra/grafana/dashboards/*.jsonnet`.
 * Promise ER3 in the assurance ledger names each one there, so a server pull
 * request that renames or removes a carded dashboard fails until the card and
 * its proof are gone from here (`./index.test.ts` holds the two lists equal).
 */

type HomeDashboard = {
  /** Grafana's fixed id for it, the last part of its address. */
  readonly uid: string
  readonly name: string
  /** One line: what it answers. */
  readonly answers: string
}

type DashboardGroup = {
  readonly title: string
  readonly dashboards: ReadonlyArray<HomeDashboard>
}

export const DASHBOARD_GROUPS: ReadonlyArray<DashboardGroup> = [
  {
    title: "Is anything wrong?",
    dashboards: [
      {
        uid: "pipelines",
        name: "What's broken",
        answers:
          "Is any alert on now, how much of the last 30 days was one on, and which step of the weekly call or report is failing?",
      },
      {
        uid: "file-host-dashboard",
        name: "Home's server",
        answers: "Is home answering, how fast, and with how many errors?",
      },
      {
        uid: "who-dunnit-forensic",
        name: "What's slowing home",
        answers:
          "Is it the processor, the memory or the disk, and what is using it?",
      },
      {
        uid: "storage",
        name: "Space and backups",
        answers:
          "What home keeps, when its disk would fill, and whether the backups keep up.",
      },
      {
        uid: "upgrades",
        name: "Nightly upgrade",
        answers: "Did last night's upgrade work, and what did it print?",
      },
    ],
  },
  {
    title: "One job at a time",
    dashboards: [
      {
        uid: "call",
        name: "Weekly call and essays",
        answers: "Is each week kept, and made into its video?",
      },
      {
        uid: "mailbox",
        name: "Jobs mailbox",
        answers: "Is home picking up each day's job picks?",
      },
      {
        uid: "transcribe",
        name: "Voice notes",
        answers: "Is home hearing the voice notes the phone sends?",
      },
      {
        uid: "game-feed",
        name: "Game feed",
        answers: "Is home following the week's games?",
      },
      {
        uid: "outbound",
        name: "Calls to the outside",
        answers:
          "What home asks other services for, how often, and how it went.",
      },
    ],
  },
  {
    title: "Less often",
    dashboards: [
      {
        uid: "node-system-dashboard",
        name: "The machine in detail",
        answers:
          "Processor, memory, disk, network and temperature, a chart for each.",
      },
      {
        uid: "cache-monitoring-dashboard",
        name: "Cache",
        answers: "How often home already had the answer it was asked for.",
      },
    ],
  },
]

export const DASHBOARDS_WORDS = {
  title: "Dashboards",
  intro:
    "Tap a card to open its Grafana dashboard. They open on the home network only, and Grafana asks for its own sign-in the first time, and again after some days away.",
  unknown:
    "These cards don't open from here, because this page can't tell where Grafana is. Open this page at home's own address on the home network.",
} as const

/**
 * Home's Grafana, from the origin this page is served at: home's proxy serves
 * the web app and Grafana as `www.` and `grafana.` of one name. `null`
 * anywhere else (a laptop on localhost, the capture build), where its address
 * can't be known.
 */
export function grafanaBeside(origin: string): string | null {
  const home = /^https:\/\/www\.([^/:]+)$/.exec(origin)?.[1]
  return home === undefined ? null : `https://grafana.${home}`
}
