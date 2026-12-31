/**
 * The .github/ guards (CLAUDE.md "Workflow storage", and RS1/RS2 in
 * "Cross-repo coupling"), as pure functions over a file's text.
 * `scripts/check-workflows.ts` feeds them every workflow and composite action;
 * these cases pin the rules themselves.
 */

import { readFileSync } from "node:fs"
import {
  AMO_SIGN_FILE,
  changesetsCliMajor,
  checkRetentionTriggers,
  checkRs1,
  describeWorkflowViolation,
  findAmoViolations,
  findArtifactFamilyViolations,
  findBuildRecordViolations,
  findCacheActionViolations,
  findCacheViolations,
  findChangesetsPairingViolations,
  findDependentsFilterViolations,
  findIgnoredPnpmSettingViolations,
  findInlineInstallViolations,
  findPathsFilterViolations,
  findPrCommitHookViolations,
  findRetentionViolations,
  findRs2Violations,
  findUnrunUiFitSpecs,
  isGuardedWorkflowPath,
  literalKeyPrefix,
  producerNames,
  RETENTION_FILE,
  RS1_FILE,
  rs1Fingerprint,
  type WorkflowViolation,
} from "@eslint/workflow-guards.js"
import { describe, expect, it } from "vitest"

const F = ".github/workflows/x.yml"

function steps(...body: Array<string>): string {
  return ["jobs:", "  a:", "    steps:", ...body].join("\n")
}

describe("findRetentionViolations", () => {
  it("accepts retention-days: 1, whichever key the step starts with", () => {
    const text = steps(
      "      - name: Upload",
      "        uses: actions/upload-artifact@v7",
      "        with:",
      "          name: a",
      "          retention-days: 1",
      "      - uses: actions/upload-pages-artifact@v5",
      "        with:",
      "          retention-days: '1'",
      "      - uses: actions/upload-artifact@v4",
      "        with: { name: b }",
      "        # note",
      "      - uses: actions/upload-artifact@v4",
      "        with:",
      '          retention-days: "1" # same run only'
    )
    expect(findRetentionViolations(F, text)).toEqual([
      { kind: "retentionUnreadable", file: F, line: 12 },
    ])
  })

  it("reports a step with no retention-days at its item line, tag or not", () => {
    const text = steps(
      "      # Retention: tagged, but the period is still the repo default",
      "      - name: Upload",
      "        uses: actions/upload-artifact@v7",
      "        with:",
      "          name: a",
      "      - name: Next",
      "        run: echo",
      "        with:",
      "          retention-days: 1"
    )
    expect(findRetentionViolations(F, text)).toEqual([
      { kind: "retentionMissing", file: F, line: 5 },
    ])
  })

  it("requires a Retention: line directly above anything but 1", () => {
    const text = steps(
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: 90",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: 0",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: ${{ inputs.days }}"
    )
    expect(findRetentionViolations(F, text)).toEqual([
      { kind: "retentionUnstated", file: F, line: 4, value: "90" },
      { kind: "retentionNotDays", file: F, line: 7, value: "0" },
      {
        kind: "retentionNotDays",
        file: F,
        line: 10,
        value: "${{ inputs.days }}",
      },
    ])
  })

  it("does not let a Retention: line excuse a value that is not a number of days", () => {
    const text = steps(
      "      # Retention: tagged.",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: 0",
      "      # Retention: tagged.",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days:",
      "      # Retention: tagged.",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: ${{ inputs.days }}",
      "      # Retention: tagged.",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: 7d"
    )
    expect(
      findRetentionViolations(F, text).map((v) =>
        v.kind === "retentionNotDays" ? v.value : v.kind
      )
    ).toEqual(["0", "", "${{ inputs.days }}", "7d"])
  })

  it("accepts a Retention: line anywhere in the unbroken block above", () => {
    const text = steps(
      "      # Retention: 30 days, the store's review window.",
      "      # More words.",
      "      - name: Upload",
      "        uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: 30"
    )
    expect(findRetentionViolations(F, text)).toEqual([])
  })

  it("does not accept a Retention: line cut off by a blank or code line", () => {
    const text = steps(
      "      # Retention: 30 days.",
      "",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: 30",
      "      # Retention: 30 days.",
      "        run: echo",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: 30",
      "      # Retention:",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          retention-days: 30"
    )
    expect(
      findRetentionViolations(F, text).map(
        (v) => v.kind === "retentionUnstated" && v.line
      )
    ).toEqual([6, 11, 15])
  })

  it("reads the value only as a direct child of the step's block with: map", () => {
    const text = steps(
      "      - uses: actions/upload-artifact@v7",
      "        env:",
      "          retention-days: 1",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          name: a",
      "        env:",
      "          retention-days: 1",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          nested:",
      "            retention-days: 1",
      "      - uses: actions/upload-artifact@v7",
      "        retention-days: 1",
      "      - with: # inputs first",
      "          retention-days: 1",
      "        uses: actions/upload-artifact@v7"
    )
    expect(findRetentionViolations(F, text)).toEqual([
      { kind: "retentionMissing", file: F, line: 4 },
      { kind: "retentionMissing", file: F, line: 7 },
      { kind: "retentionMissing", file: F, line: 12 },
      { kind: "retentionMissing", file: F, line: 16 },
    ])
  })

  it("reports a flow-style with: or step as unreadable instead of guessing", () => {
    const text = steps(
      "      - uses: actions/upload-artifact@v7",
      "        with: { path: dist, retention-days: 1 }",
      "      - { uses: actions/upload-artifact@v7, with: { path: dist } }",
      "      # e.g. - { uses: actions/upload-artifact@v7 }",
      "      - run: echo actions/upload-artifact@v7"
    )
    expect(findRetentionViolations(F, text)).toEqual([
      { kind: "retentionUnreadable", file: F, line: 4 },
      { kind: "retentionUnreadable", file: F, line: 6 },
    ])
  })

  it("ignores download steps and other actions", () => {
    const text = steps(
      "      - uses: actions/download-artifact@v8",
      "      - uses: someone/upload-artifact@v1",
      "      - run: echo actions/upload-artifact@v7"
    )
    expect(findRetentionViolations(F, text)).toEqual([])
  })
})

describe("rs1Fingerprint", () => {
  const text = [
    "name: X",
    "# header",
    "on: push",
    "jobs:",
    "  a:",
    "    strategy:",
    "      matrix:",
    "        cmd:",
    "          - |",
    "            # data inside a sequence-item block scalar",
    "            echo hi",
    "    steps:",
    "      - run: |+",
    "          echo hi",
    "",
    "      # between steps",
    "      - run: echo",
  ].join("\n")

  // Every edit moves the pin, comment lines included: telling a comment from a
  // `#` line inside a scalar is YAML parsing, and each lexical attempt at it
  // missed one of the shapes below (#1604).
  it("moves on every edit, comments and whitespace included", () => {
    const fingerprint = rs1Fingerprint(text)
    for (const changed of [
      text.replace("# header", "# reworded header"),
      text.replace("      # between steps", "      # reworded"),
      text.replace("# data inside", "# changed data inside"),
      text.replace("echo hi\n\n", "echo hi\n"),
      text.replace("on: push", "on: push "),
      `${text}\n`,
      text.replace("run: echo", "run: gh pr merge"),
    ]) {
      expect(rs1Fingerprint(changed)).not.toBe(fingerprint)
    }
    expect(rs1Fingerprint(text)).toBe(fingerprint)
  })

  it("pins the real file, and fails when it is missing", () => {
    const real = readFileSync(
      new URL(`../../../${RS1_FILE}`, import.meta.url),
      "utf8"
    )
    expect(checkRs1(real)).toEqual([])
    expect(checkRs1(`${real}\n      - run: gh pr merge\n`)).toMatchObject([
      { kind: "rs1Changed", file: RS1_FILE },
    ])
    expect(checkRs1(null)).toEqual([
      { kind: "rs1Changed", file: RS1_FILE, actual: null },
    ])
  })
})

describe("findRs2Violations", () => {
  it("flags the snapshot branch anywhere but the RS1 file", () => {
    const text = "on: push\n# pushes bot/server-route-snapshot\n"
    expect(findRs2Violations(F, text)).toEqual([
      { kind: "rs2Named", file: F, line: 2 },
    ])
    expect(findRs2Violations(RS1_FILE, text)).toEqual([])
  })
})

// AMO1: every path to addons.mozilla.org waits on the owner's approval. The
// family is every way a workflow could reach a submission: another file naming
// the credentials or `web-ext sign`, a dump of every secret, and inside the
// sign workflow a job that reaches a secret without needing the approval,
// whether the approval job is missing, aimed at another environment, or not
// needed at all.
describe("findAmoViolations", () => {
  const approve = [
    "  approve:",
    "    uses: ./.github/workflows/_environment-approval.yml",
    "    with:",
    "      environment: amo-release",
    "    permissions:",
    "      actions: read",
  ]
  const sign = (needs: string): Array<string> => [
    "  sign:",
    ...(needs === "" ? [] : [`    needs: ${needs}`]),
    "    runs-on: ubuntu-latest",
    "    steps:",
    '      - run: web-ext sign --api-key "${{ secrets.AMO_JWT_ISSUER }}"',
  ]
  const workflow = (...jobs: Array<Array<string>>): string =>
    ["on:", "  workflow_call:", "jobs:", ...jobs.flat()].join("\n")
  const unapproved = (text: string): Array<string> =>
    findAmoViolations(AMO_SIGN_FILE, text).map((v) =>
      v.kind === "amoUnapproved" ? v.job : v.kind
    )

  it("accepts the sign workflow as it is", () => {
    const text = readFileSync(
      new URL(`../../../${AMO_SIGN_FILE}`, import.meta.url),
      "utf8"
    )
    expect(findAmoViolations(AMO_SIGN_FILE, text)).toEqual([])
  })

  it("accepts a sign job that needs the approval, in every needs form", () => {
    for (const needs of [
      "approve",
      "[approve]",
      "[build, approve]",
      '"approve"',
    ]) {
      expect(unapproved(workflow(approve, sign(needs)))).toEqual([])
    }
    const block = workflow(approve, [
      "  sign:",
      "    needs:",
      "      - build",
      "      - approve",
      "    steps:",
      "      - run: echo ${{ secrets.AMO_JWT_SECRET }}",
    ])
    expect(unapproved(block)).toEqual([])
  })

  it("fails a sign job that does not need the approval", () => {
    expect(unapproved(workflow(approve, sign("")))).toEqual(["sign"])
    expect(unapproved(workflow(approve, sign("build")))).toEqual(["sign"])
  })

  it("fails when the approval job is gone or aimed elsewhere", () => {
    expect(unapproved(workflow(sign("approve")))).toEqual(["sign"])
    const elsewhere = approve.map((l) =>
      l.replace("amo-release", "pages-release")
    )
    expect(unapproved(workflow(elsewhere, sign("approve")))).toEqual(["sign"])
    const commented = approve.map((l) =>
      l.includes("environment:") ? "      # environment: amo-release" : l
    )
    expect(unapproved(workflow(commented, sign("approve")))).toEqual(["sign"])
  })

  it("fails a sign job with an if of its own, which a refusal may not stop", () => {
    for (const key of ["if", '"if"', "if "]) {
      const job = sign("approve")
      job.splice(2, 0, `    ${key}: always()`)
      expect(unapproved(workflow(approve, job))).toEqual(["sign"])
    }
    // A step's own `if:` runs only inside a job that was approved.
    expect(
      unapproved(
        workflow(approve, [...sign("approve"), "        if: always()"])
      )
    ).toEqual([])
  })

  it("fails a secret named outside a job, where every job reads it", () => {
    const env = ["env:", "  KEY: ${{ secrets.AMO_JWT_ISSUER }}"]
    const resubmit = ["  resubmit:", "    steps:", "      - run: pnpm sign"]
    const text = workflow(approve, sign("approve"), resubmit)
    for (const hoisted of [
      [...env, text].join("\n"),
      [text, "# a note", ...env].join("\n"),
    ]) {
      expect(unapproved(hoisted)).toEqual(["amoHoisted"])
    }
    // The secrets a caller must hand over are only names.
    const declared =
      "    secrets:\n      AMO_JWT_ISSUER:\n        required: true"
    expect(unapproved(text.replace("jobs:", `${declared}\njobs:`))).toEqual([])
  })

  it("fails jobs in a shape it can't read, rather than pass them", () => {
    const four = workflow(sign("")).replaceAll(/^ {2}(?=\S| )/gm, "    ")
    const quoted = workflow(approve, ['  "sign":', ...sign("").slice(1)])
    const flow = "jobs: { sign: { steps: [{ run: web-ext sign }] } }"
    for (const text of [four, quoted, flow, ""]) {
      expect(unapproved(text)).toEqual(["amoUnreadable"])
    }
  })

  it("fails a job that passes every secret on without the approval", () => {
    const inherit = [
      "  other:",
      "    uses: ./.github/workflows/x.yml",
      "    secrets: inherit",
    ]
    expect(unapproved(workflow(approve, sign("approve"), inherit))).toEqual([
      "other",
    ])
  })

  it("fails the credentials, web-ext sign or every secret in any other file", () => {
    for (const line of [
      "        run: echo ${{ secrets.AMO_JWT_ISSUER }}",
      "        AMO_UPLOAD_KEY: x",
      "        run: npx web-ext sign --channel listed",
      "        run: web-ext \\",
      "        run: echo '${{ toJSON(secrets) }}'",
      "        run: echo '${{ toJson( secrets ) }}'",
    ]) {
      expect(findAmoViolations(F, steps(line))).toEqual([
        { kind: "amoOutsideSign", file: F, line: 4 },
      ])
    }
    expect(findAmoViolations(F, steps("        run: web-ext lint"))).toEqual([])
  })
})

describe("findArtifactFamilyViolations", () => {
  it("accepts a declared name kept for its family's TTL", () => {
    const text = steps(
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          name: some-ui-apk-${{ github.sha }}",
      "          retention-days: 30"
    )
    expect(findArtifactFamilyViolations(F, text, ["Mobile APK"])).toEqual([])
  })

  it("reads upload-pages-artifact's default name", () => {
    const text = steps(
      "      - uses: actions/upload-pages-artifact@v5",
      "        with:",
      "          retention-days: 1"
    )
    expect(findArtifactFamilyViolations(F, text, ["Pages"])).toEqual([])
  })

  it("reports an undeclared name and a TTL that disagrees with its family", () => {
    const text = steps(
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          name: mystery",
      "          retention-days: 1",
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          name: some-ui-apk-${{ github.sha }}",
      "          retention-days: 7"
    )
    expect(findArtifactFamilyViolations(F, text, ["Mobile APK"])).toEqual([
      { kind: "artifactUndeclared", file: F, line: 4, name: "mystery" },
      {
        kind: "artifactTtl",
        file: F,
        line: 8,
        name: "some-ui-apk-${{ github.sha }}",
        value: "7",
        ttlDays: 30,
      },
    ])
  })

  it("reports a declared name uploaded by a workflow its family does not list", () => {
    const text = steps(
      "      - uses: actions/upload-artifact@v7",
      "        with:",
      "          name: workspace-dist",
      "          retention-days: 1"
    )
    expect(findArtifactFamilyViolations(F, text, ["Pages"])).toEqual([
      {
        kind: "artifactProducer",
        file: F,
        line: 4,
        name: "workspace-dist",
        workflow: "Pages",
      },
    ])
  })
})

describe("producerNames", () => {
  it("names a workflow by its own name and a reusable one or an action by its callers'", () => {
    const texts = new Map([
      [
        ".github/workflows/a.yml",
        "name: A\non: push\njobs:\n  x:\n    uses: ./.github/workflows/_r.yml",
      ],
      [
        ".github/workflows/b.yml",
        "name: B\non: push\njobs:\n  y:\n    steps:\n      - uses: ./.github/actions/act",
      ],
      [
        ".github/workflows/_r.yml",
        "name: R\non:\n  workflow_call:\njobs:\n  z:\n    steps:\n      - uses: ./.github/actions/act",
      ],
      [
        ".github/actions/act/action.yml",
        "name: Act\nruns:\n  using: composite",
      ],
    ])
    expect(producerNames(texts)).toEqual(
      new Map([
        [".github/workflows/a.yml", ["A"]],
        [".github/workflows/b.yml", ["B"]],
        [".github/workflows/_r.yml", ["A"]],
        [".github/actions/act/action.yml", ["A", "B"]],
      ])
    )
  })

  it("reads triggers from on:, in block or flow form, and names a file by its path without name:", () => {
    const texts = new Map([
      [
        ".github/workflows/both.yml",
        "name: Both\non:\n  workflow_dispatch:\n  workflow_call:\n    inputs:\n      push:\n        type: string",
      ],
      [".github/workflows/flow.yml", "name: Flow\non: [workflow_call]"],
      [
        ".github/workflows/caller.yml",
        "name: Caller\non: push\njobs:\n  a:\n    uses: ./.github/workflows/flow.yml\n  b:\n    uses: ./.github/workflows/both.yml\n  c:\n    steps:\n      - uses: ./.github/actions/act/",
      ],
      [".github/workflows/nameless.yml", "on:\n  push:"],
      [".github/workflows/listed.yml", "name: Listed\non:\n  - push"],
      [".github/actions/act/action.yaml", "runs:\n  using: composite"],
    ])
    const names = producerNames(texts)
    expect(names.get(".github/workflows/both.yml")).toEqual(["Both", "Caller"])
    expect(names.get(".github/workflows/flow.yml")).toEqual(["Caller"])
    expect(names.get(".github/workflows/nameless.yml")).toEqual([
      ".github/workflows/nameless.yml",
    ])
    expect(names.get(".github/actions/act/action.yaml")).toEqual(["Caller"])
    expect(names.get(".github/workflows/listed.yml")).toEqual(["Listed"])
  })
})

describe("findCacheViolations", () => {
  it("accepts a key under a declared prefix, for restore and save too", () => {
    const text = steps(
      "      - uses: actions/cache@v6",
      "        with:",
      "          key: cargo-registry-${{ runner.os }}-${{ hashFiles('Cargo.lock') }}",
      "      - uses: actions/cache/restore@v6",
      "        with:",
      "          key: cargo-target-${{ runner.os }}-x"
    )
    expect(findCacheViolations(F, text)).toEqual([])
  })

  it("reports a key no family declares", () => {
    const text = steps(
      "      - uses: actions/cache/save@v6",
      "        with:",
      "          key: turbo-${{ github.sha }}"
    )
    expect(findCacheViolations(F, text)).toEqual([
      {
        kind: "cacheUndeclared",
        file: F,
        line: 4,
        key: "turbo-${{ github.sha }}",
      },
    ])
  })
})

describe("findCacheActionViolations (CRL1)", () => {
  it.each([
    [
      "- uses: DeterminateSystems/magic-nix-cache-action@84c0677 # v15",
      "DeterminateSystems/magic-nix-cache-action",
    ],
    ["  uses: 'Swatinem/rust-cache@v2'", "Swatinem/rust-cache"],
    [
      "- { uses: mozilla-actions/sccache-action@v1 }",
      "mozilla-actions/sccache-action",
    ],
    ["- {name: Nix, uses: a/Cache@v1}", "a/Cache"],
    ['- "uses": "a/b/cache@v1"', "a/b/cache"],
    ["- uses : a/b-cache@v1", "a/b-cache"],
    ["- [{uses: actions/checkout@v7}, {uses: a/b-cache@v1}]", "a/b-cache"],
    ["- { uses: actions/checkout@v7, x: { uses: a/b-cache@v1 } }", "a/b-cache"],
    ["steps: [{uses: a/b-cache@v1}]", "a/b-cache"],
    ["jobs: {a: {steps: [{uses: a/b-cache@v1}]}}", "a/b-cache"],
    ['- {"uses":"a/b-cache@v1"}', "a/b-cache"],
    ["- &s {uses: a/b-cache@v1}", "a/b-cache"],
    ["- uses:", ""],
    ["- uses: >-", ">-"],
    ["- uses: &x a/b-cache@v1", "&x"],
  ])("reports %s", (line, action) => {
    expect(findCacheActionViolations(F, steps(`      ${line}`))).toEqual([
      { kind: "cacheAction", file: F, line: 4, action },
    ])
  })

  it.each([
    "- uses: actions/cache@55cc834 # v6.1.0",
    "- uses: actions/cache/restore@v6",
    "- uses: ./.github/actions/cargo-cache",
    "- uses: actions/checkout@v7 # no cache",
    "# - uses: DeterminateSystems/magic-nix-cache-action@v15",
    "- run: echo 'uses: a/b-cache@v1'",
    "- { uses: actions/checkout@v7, with: { path: cache } }",
    "- uses: docker://alpine:3",
  ])("accepts %s", (line) => {
    expect(findCacheActionViolations(F, steps(`      ${line}`))).toEqual([])
  })
})

describe("findIgnoredPnpmSettingViolations (PNV1)", () => {
  it.each([
    '- run: echo "npm_config_store_dir=/x" >> "$GITHUB_ENV"',
    "- env: { npm_config_store_dir: /x }",
    "  NPM_CONFIG_REGISTRY: https://example.com",
    "- run: npm_config_store_dir=/x pnpm install",
  ])("reports %s", (line) => {
    expect(findIgnoredPnpmSettingViolations(F, steps(`      ${line}`))).toEqual(
      [{ kind: "ignoredPnpmSetting", file: F, line: 4 }]
    )
  })

  it.each([
    "- run: pnpm_config_store_dir=/x pnpm install",
    "- run: pnpm install # not npm_config_store_dir",
  ])("accepts %s", (line) => {
    expect(findIgnoredPnpmSettingViolations(F, steps(`      ${line}`))).toEqual(
      []
    )
  })
})

describe("literalKeyPrefix", () => {
  it("reads the text before a key's first expression", () => {
    expect(
      literalKeyPrefix("pnpm-${{ runner.os }}-${{ hashFiles('x') }}")
    ).toBe("pnpm-")
    expect(literalKeyPrefix("static")).toBe("static")
  })
})

describe("findDependentsFilterViolations (EXB1)", () => {
  it.each([
    "--filter '...{./extensions/*}' \\",
    '--filter "...{./${EXTENSION_PATH}}" --concurrency=100%',
    "--filter=...{./extensions/a}",
    "--filter '...^{./extensions/*}'",
    "--filter=..../extensions/*",
    "-F '...{./extensions/a}'",
    "'...{./extensions/a}'",
  ])("reports %s", (filter) => {
    const text = steps("      - run: |", `          pnpm build ${filter}`)
    expect(findDependentsFilterViolations(F, text)).toEqual([
      { kind: "dependentsFilter", file: F, line: 5 },
    ])
  })

  it.each([
    "--filter '{./extensions/*}^...'",
    "--filter=...[HEAD^1]",
    "--filter='www^...'",
    "--filter=www...",
    "--filter='!./extensions/**'",
    "--filter='...{./packages/*}[HEAD^1]'",
    "--filter=www # not '...{./extensions/*}'",
  ])("accepts %s", (filter) => {
    const text = steps(`      - run: pnpm build ${filter}`)
    expect(findDependentsFilterViolations(F, text)).toEqual([])
  })

  it("reads no comment", () => {
    const text = steps("      # --filter '...{./extensions/*}'")
    expect(findDependentsFilterViolations(F, text)).toEqual([])
  })
})

describe("findInlineInstallViolations", () => {
  it("reports an inline install, on its run line or inside a run block", () => {
    const text = steps(
      "      - run: pnpm install --frozen-lockfile",
      "      - name: Install",
      "        run: |",
      "          nix develop .#ci --command pnpm --filter . install \\",
      "            --no-lockfile"
    )
    expect(findInlineInstallViolations(F, text)).toEqual([
      { kind: "inlineInstall", file: F, line: 4 },
      { kind: "inlineInstall", file: F, line: 7 },
    ])
  })

  it("accepts one with a Why not node-ci-setup line above its step, and skips actions", () => {
    const text = steps(
      "      # Why not node-ci-setup: it needs one package.",
      "      - name: Install",
      "        run: pnpm install --filter x"
    )
    expect(findInlineInstallViolations(F, text)).toEqual([])
    expect(
      findInlineInstallViolations(
        ".github/actions/node-ci-setup/action.yml",
        steps("      - run: pnpm install")
      )
    ).toEqual([])
  })
})

describe("findBuildRecordViolations", () => {
  it("requires a build-push step to turn off its build record", () => {
    const off = steps(
      "      - uses: docker/build-push-action@v7",
      "        env:",
      "          DOCKER_BUILD_RECORD_UPLOAD: false",
      "        with:",
      "          push: true"
    )
    const on = steps(
      "      - uses: docker/build-push-action@v7",
      "        with:",
      "          push: true"
    )
    const misplaced = steps(
      "      - uses: docker/build-push-action@v7",
      "        with:",
      "          DOCKER_BUILD_RECORD_UPLOAD: false"
    )
    expect(findBuildRecordViolations(F, off)).toEqual([])
    for (const text of [on, misplaced]) {
      expect(findBuildRecordViolations(F, text)).toEqual([
        { kind: "buildRecord", file: F, line: 4 },
      ])
    }
  })
})

// WR1 (#2601): a PR commit outside `nix develop` runs with the hooks off.
describe("findPrCommitHookViolations", () => {
  it("requires a create-pull-request step to turn the git hooks off", () => {
    const off = steps(
      "      - uses: peter-evans/create-pull-request@v8",
      "        env:",
      '          HUSKY: "0"',
      "        with:",
      "          branch: b"
    )
    const on = steps(
      "      - uses: peter-evans/create-pull-request@v8",
      "        with:",
      "          branch: b"
    )
    const misplaced = steps(
      "      - uses: peter-evans/create-pull-request@v8",
      "        with:",
      '          HUSKY: "0"'
    )
    const notOff = steps(
      "      - uses: peter-evans/create-pull-request@v8",
      "        env:",
      '          HUSKY: "1"'
    )
    // A flow-style step can't be read, so it fails rather than passing.
    const flow = steps(
      '      - { uses: peter-evans/create-pull-request@v8, env: { HUSKY: "0" } }'
    )
    expect(findPrCommitHookViolations(F, off)).toEqual([])
    for (const text of [on, misplaced, notOff, flow]) {
      expect(findPrCommitHookViolations(F, text)).toEqual([
        { kind: "prCommitHooks", file: F, line: 4 },
      ])
    }
  })
})

describe("changesetsCliMajor", () => {
  it("reads the major of a plain @changesets/cli range, and nothing else", () => {
    const root = (range: unknown, field = "devDependencies"): string =>
      JSON.stringify({ [field]: { "@changesets/cli": range } })
    expect(changesetsCliMajor(root("^3.0.3"))).toBe(3)
    expect(changesetsCliMajor(root("2.31.1"))).toBe(2)
    expect(changesetsCliMajor(root("~3.1.0", "dependencies"))).toBe(3)
    expect(changesetsCliMajor(root("workspace:^3.0.0"))).toBe(3)
    for (const unreadable of [
      root(">=2 <4"),
      root("latest"),
      root(3),
      JSON.stringify({ devDependencies: {} }),
      "not json",
    ]) {
      expect(changesetsCliMajor(unreadable)).toBeNull()
    }
  })
})

describe("findChangesetsPairingViolations", () => {
  const step = (ref: string, action = "changesets/action"): string =>
    steps(
      "      - name: Create Release PR or Publish",
      `        uses: ${action}@${ref}`,
      "        with:",
      "          publish-script: x"
    )
  const violation = (
    ref: string,
    cliMajor: number | null,
    expected: number | null,
    line = 5
  ): WorkflowViolation => ({
    kind: "changesetsPairing",
    file: F,
    line,
    ref,
    cliMajor,
    expected,
  })

  it("pins the action major the table pairs with the CLI's", () => {
    expect(findChangesetsPairingViolations(F, step("v2.1.2"), 3)).toEqual([])
    expect(findChangesetsPairingViolations(F, step("v1.9.0"), 2)).toEqual([])
    expect(findChangesetsPairingViolations(F, step("v1.9.0"), 3)).toEqual([
      violation("v1.9.0", 3, 2),
    ])
    expect(findChangesetsPairingViolations(F, step("v2"), 2)).toEqual([
      violation("v2", 2, 1),
    ])
    // A sub-action pairs the same way.
    const sub = step("v1.9.0", "changesets/action/publish")
    expect(findChangesetsPairingViolations(F, sub, 3)).toEqual([
      violation("v1.9.0", 3, 2),
    ])
  })

  it("reads a commit pin's version from the comment beside it (C953)", () => {
    const sha = "e4f2a1b9c0d3e5f6a7b8c9d0e1f2a3b4c5d6e7f8"
    expect(
      findChangesetsPairingViolations(F, step(`${sha} # v2.1.2`), 3)
    ).toEqual([])
    expect(
      findChangesetsPairingViolations(F, step(`${sha} # v1.9.0`), 3)
    ).toEqual([violation(sha, 3, 2)])
  })

  it("fails a CLI major with no known pair", () => {
    expect(findChangesetsPairingViolations(F, step("v3.0.0"), 4)).toEqual([
      violation("v3.0.0", 4, null),
    ])
  })

  it("fails a ref, a CLI range or a step shape it cannot read", () => {
    for (const ref of ["main", "e4f2a1b9c0d3e5f6a7b8c9d0e1f2a3b4c5d6e7f8"]) {
      expect(findChangesetsPairingViolations(F, step(ref), 3)).toEqual([
        violation(ref, 3, 2),
      ])
    }
    expect(findChangesetsPairingViolations(F, step("v2.1.2"), null)).toEqual([
      violation("v2.1.2", null, null),
    ])
    const flow = steps("      - { uses: changesets/action@v2.1.2 }")
    expect(findChangesetsPairingViolations(F, flow, 3)).toEqual([
      violation("v2.1.2", 3, 2, 4),
    ])
    const comment = steps("      # uses: changesets/action@v1.9.0")
    expect(findChangesetsPairingViolations(F, comment, 3)).toEqual([])
  })
})

describe("checkRetentionTriggers", () => {
  const names = new Set([
    "Site Assets",
    "Mobile APK",
    "Pages",
    "Extension CI",
    "Extension Release",
    "Sign Firefox Extension (Manual)",
    "WASM Release",
    "Android Compat",
    "Snips Capture",
    "Public Pages Capture",
    "APK Walk Probe",
  ])

  it("reads only the workflow_run list, and asks for each kept family's workflow", () => {
    const text = [
      "on:",
      "  workflow_run:",
      "    workflows:",
      "      - Mobile APK",
      '      - "Extension Release"',
      "      - Snips Capture",
      "      - Public Pages Capture",
      "      - Site Assets",
      "    types: [completed]",
      "  pull_request:",
      "    paths:",
      "      - Sign Firefox Extension (Manual)",
    ].join("\n")
    expect(checkRetentionTriggers(text, names)).toEqual([
      {
        kind: "retentionTrigger",
        file: RETENTION_FILE,
        workflow: "Sign Firefox Extension (Manual)",
      },
    ])
  })

  it("names a family's workflow that no workflow is called", () => {
    const renamed = new Set([...names].filter((n) => n !== "WASM Release"))
    expect(checkRetentionTriggers(null, renamed)).toContainEqual({
      kind: "familyWorkflowUnknown",
      file: RETENTION_FILE,
      workflow: "WASM Release",
    })
  })
})

describe("findPathsFilterViolations (CD1)", () => {
  const step = (withLines: string): string =>
    [
      "jobs:",
      "  detect:",
      "    steps:",
      "      - name: Filter paths",
      "        uses: dorny/paths-filter@ceb8a2b8f2d89434be7ff52d3de7ec3738c5cc9d # v4.0.3",
      "        with:",
      withLines,
    ].join("\n")

  it("fails a leading `!` under the default quantifier", () => {
    const text = step(
      [
        "          filters: |",
        "            rust:",
        "              - 'crates/**'",
        "              - '!**/*.md'",
        "            node:",
        '              - added|modified: "!docs/**"',
      ].join("\n")
    )
    expect(findPathsFilterViolations(F, text)).toEqual([
      { kind: "pathsFilterNegation", file: F, line: 10, pattern: "!**/*.md" },
      { kind: "pathsFilterNegation", file: F, line: 12, pattern: "!docs/**" },
    ])
  })

  it("fails it under an explicit `some` too", () => {
    const text = step(
      [
        "          predicate-quantifier: 'some'",
        "          filters: |",
        "            rust:",
        "              - '!**/*.md'",
      ].join("\n")
    )
    expect(findPathsFilterViolations(F, text)).toHaveLength(1)
  })

  it("passes a positive extglob, and a `!` under another quantifier", () => {
    expect(
      findPathsFilterViolations(
        F,
        step(
          [
            "          filters: |",
            "            rust:",
            "              - 'crates/**/!(*.md)'",
          ].join("\n")
        )
      )
    ).toEqual([])
    expect(
      findPathsFilterViolations(
        F,
        step(
          [
            "          predicate-quantifier: some-with-excludes",
            "          filters: |",
            "            rust:",
            "              - 'crates/**'",
            "              - '!**/*.md'",
          ].join("\n")
        )
      )
    ).toEqual([])
  })

  it("fails a negation in a flow list, and a quantifier it cannot read", () => {
    expect(
      findPathsFilterViolations(
        F,
        step(
          [
            "          filters: |",
            "            rust: ['crates/**', '!**/*.md']",
          ].join("\n")
        )
      )
    ).toEqual([
      { kind: "pathsFilterNegation", file: F, line: 8, pattern: "!**/*.md" },
    ])
    expect(
      findPathsFilterViolations(
        F,
        step(
          [
            "          predicate-quantifier: ${{ inputs.q }}",
            "          filters: |",
            "            rust:",
            "              - '!**/*.md'",
          ].join("\n")
        )
      )
    ).toEqual([{ kind: "pathsFilterUnreadable", file: F, line: 4 }])
  })

  it("fails a step it cannot read", () => {
    expect(
      findPathsFilterViolations(
        F,
        step("          filters: .github/filters.yml")
      )
    ).toEqual([{ kind: "pathsFilterUnreadable", file: F, line: 4 }])
    expect(
      findPathsFilterViolations(
        F,
        "    steps:\n      - {uses: dorny/paths-filter@abc, with: {filters: x}}"
      )
    ).toEqual([{ kind: "pathsFilterUnreadable", file: F, line: 2 }])
  })
})

describe("isGuardedWorkflowPath", () => {
  it("covers workflows and composite actions only", () => {
    expect(isGuardedWorkflowPath(".github/workflows/a.yml")).toBe(true)
    expect(isGuardedWorkflowPath(".github/workflows/a.yaml")).toBe(true)
    expect(isGuardedWorkflowPath(".github/actions/x/action.yml")).toBe(true)
    expect(isGuardedWorkflowPath(".github/actions/x/detect.sh")).toBe(false)
    expect(isGuardedWorkflowPath(".github/workflows/sub/a.yml")).toBe(false)
    expect(isGuardedWorkflowPath(".github/dependabot.yml")).toBe(false)
  })
})

describe("describeWorkflowViolation", () => {
  it("names the file, the line and the fix for each kind", () => {
    const cases: Array<[WorkflowViolation, string]> = [
      [{ kind: "retentionMissing", file: F, line: 3 }, `${F}:3`],
      [
        { kind: "retentionUnstated", file: F, line: 4, value: "90" },
        "Retention:",
      ],
      [{ kind: "retentionUnreadable", file: F, line: 7 }, "block mapping"],
      [
        { kind: "retentionNotDays", file: F, line: 6, value: "0" },
        "not a literal number of days",
      ],
      [{ kind: "rs1Changed", file: RS1_FILE, actual: "abc" }, "abc"],
      [{ kind: "rs1Changed", file: RS1_FILE, actual: null }, "missing"],
      [{ kind: "rs2Named", file: F, line: 5 }, "RS2"],
      [
        { kind: "pathsFilterNegation", file: F, line: 9, pattern: "!**/*.md" },
        "!(*.md)",
      ],
      [{ kind: "pathsFilterUnreadable", file: F, line: 8 }, "filters: |"],
      [
        { kind: "artifactUndeclared", file: F, line: 2, name: "x" },
        "ARTIFACT_FAMILIES",
      ],
      [
        {
          kind: "artifactTtl",
          file: F,
          line: 2,
          name: "x",
          value: "2",
          ttlDays: 1,
        },
        "says 1",
      ],
      [
        { kind: "cacheUndeclared", file: F, line: 2, key: "k" },
        "CACHE_FAMILIES",
      ],
      [
        { kind: "retentionTrigger", file: RETENTION_FILE, workflow: "W" },
        "workflow_run",
      ],
      [{ kind: "buildRecord", file: F, line: 2 }, "DOCKER_BUILD_RECORD_UPLOAD"],
      [{ kind: "prCommitHooks", file: F, line: 2 }, 'HUSKY: "0"'],
      [
        {
          kind: "changesetsPairing",
          file: F,
          line: 2,
          ref: "v1.9.0",
          cliMajor: 3,
          expected: 2,
        },
        "pairs with changesets/action v2",
      ],
      [
        {
          kind: "changesetsPairing",
          file: F,
          line: 2,
          ref: "v3.0.0",
          cliMajor: 4,
          expected: null,
        },
        "CHANGESETS_ACTION_MAJOR",
      ],
      [
        {
          kind: "changesetsPairing",
          file: F,
          line: 2,
          ref: "v2.1.2",
          cliMajor: null,
          expected: null,
        },
        "can't be checked",
      ],
      [{ kind: "inlineInstall", file: F, line: 2 }, "Why not node-ci-setup:"],
      [
        {
          kind: "artifactProducer",
          file: F,
          line: 2,
          name: "x",
          workflow: "W",
        },
        "does not list",
      ],
      [
        { kind: "familyWorkflowUnknown", file: RETENTION_FILE, workflow: "W" },
        "no workflow has that",
      ],
      [{ kind: "amoOutsideSign", file: F, line: 2 }, "AMO1"],
      [{ kind: "amoUnapproved", file: F, line: 2, job: "sign" }, "AMO1"],
      [{ kind: "amoUnreadable", file: F, line: 2 }, "AMO1"],
      [{ kind: "amoHoisted", file: F, line: 2 }, "AMO1"],
    ]
    for (const [violation, expected] of cases) {
      expect(describeWorkflowViolation(violation)).toContain(expected)
    }
  })
})

describe("findUnrunUiFitSpecs (UF1)", () => {
  const specs = [
    "apps/www/tests/ui-fit/a-fit.spec.ts",
    "apps/www/tests/ui-fit/b-fit.spec.ts",
    "apps/www/tests/ui-fit/harness.ts",
  ]
  /** A workflow with the ui-fit step running `inStep`, and `elsewhere` after it. */
  const runner = (inStep: string, elsewhere = ""): string =>
    [
      "jobs:",
      "  e2e:",
      "    steps:",
      "      - name: E2E — fits (tests/ui-fit/b-fit.spec.ts in the name)",
      "        if: true",
      "        run: |",
      "          pnpm --filter www build:fit-phone",
      `          pnpm test:e2e ${inStep}`,
      "          # tests/ui-fit/b-fit.spec.ts is left out",
      "      - name: CSP",
      `        run: pnpm test:e2e ${elsewhere}`,
    ].join("\n")

  it("flags a spec the ui-fit step names nowhere, and passes one it runs", () => {
    expect(
      findUnrunUiFitSpecs(specs, runner("tests/ui-fit/a-fit.spec.ts"))
    ).toEqual([
      { kind: "uiFitUnrun", file: "apps/www/tests/ui-fit/b-fit.spec.ts" },
    ])
    expect(
      findUnrunUiFitSpecs(
        specs,
        runner("tests/ui-fit/a-fit.spec.ts tests/ui-fit/b-fit.spec.ts")
      )
    ).toEqual([])
  })

  it("never counts a spec named in a comment, the step's name or another step", () => {
    expect(
      findUnrunUiFitSpecs(
        specs,
        runner(
          "tests/ui-fit/a-fit.spec.ts # tests/ui-fit/b-fit.spec.ts",
          "tests/ui-fit/b-fit.spec.ts"
        )
      )
    ).toEqual([
      { kind: "uiFitUnrun", file: "apps/www/tests/ui-fit/b-fit.spec.ts" },
    ])
  })

  it("never counts a step that names the build anywhere but its run, a multi-line name, or env", () => {
    const decoy = [
      "jobs:",
      "  e2e:",
      "    steps:",
      "      - name: Skip build:fit here",
      "        run: pnpm test tests/ui-fit/b-fit.spec.ts",
      "      - name: >-",
      "          tests/ui-fit/b-fit.spec.ts",
      "        env:",
      "          SPEC: tests/ui-fit/b-fit.spec.ts",
      "        run: |",
      "          pnpm --filter www build:fit",
      "          pnpm test:e2e tests/ui-fit/a-fit.spec.ts",
    ].join("\n")
    expect(findUnrunUiFitSpecs(specs, decoy)).toEqual([
      { kind: "uiFitUnrun", file: "apps/www/tests/ui-fit/b-fit.spec.ts" },
    ])
  })

  it("reads only a step's own run, under steps:, continued lines and quoted hashes included", () => {
    const yaml = [
      "jobs:",
      "  e2e:",
      "    strategy:",
      "      matrix:",
      "        include:",
      "          - name: m",
      "            run: pnpm build:fit tests/ui-fit/b-fit.spec.ts",
      "    steps:",
      "      - run: pnpm build:fit",
      "        with:",
      "          run: tests/ui-fit/b-fit.spec.ts",
      "      -",
      "        run: pnpm x tests/ui-fit/b-fit.spec.ts",
      "      - name: fit",
      "        run: pnpm --filter www build:fit &&",
      '          playwright test --grep "a #1" tests/ui-fit/a-fit.spec.ts',
    ].join("\n")
    expect(findUnrunUiFitSpecs(specs, yaml)).toEqual([
      { kind: "uiFitUnrun", file: "apps/www/tests/ui-fit/b-fit.spec.ts" },
    ])
  })

  it("never counts a longer name as the spec it begins with", () => {
    expect(
      findUnrunUiFitSpecs(
        ["apps/www/tests/ui-fit/a-fit.spec.ts"],
        runner(
          "tests/ui-fit/a-fit.spec.tsx tests/ui-fit/a-fit.spec.ts-old xtests/ui-fit/a-fit.spec.ts tests/ui-fit/a-fit.spec.ts/x"
        )
      )
    ).toHaveLength(1)
  })

  it("flags every spec when no step builds the fixtures, or the runner is gone", () => {
    expect(findUnrunUiFitSpecs(specs, "jobs: {}\n")).toHaveLength(2)
    expect(findUnrunUiFitSpecs(specs, null)).toHaveLength(2)
  })
})
