/**
 * Settings › Permissions' table against the manifest and policy.json (#3908),
 * as a pure function. `scripts/check-phone-permissions.ts` runs it.
 */
import type { TableRow } from "@eslint/phone-permissions.js"
import {
  findPhonePermissionDrift,
  manifestPermissions,
  pluginAliases,
} from "@eslint/phone-permissions.js"
import { describe, expect, it } from "vitest"

const MANIFEST = `<manifest>
  <!-- <uses-permission android:name="android.permission.IN_A_COMMENT" /> -->
  <uses-permission android:name="android.permission.RECORD_AUDIO" />
  <uses-permission android:name="android.permission.USE_BIOMETRIC" tools:node="remove" />
</manifest>`

const TABLE: ReadonlyArray<TableRow> = [
  {
    id: "microphone",
    android: "android.permission.RECORD_AUDIO",
    declaredBy: "app",
    ask: "microphone",
  },
  {
    id: "wake",
    android: "android.permission.WAKE_LOCK",
    declaredBy: "dependency",
    ask: null,
  },
]

const answered = { reason: "why", dataSafety: "None" }
const POLICY = {
  $comment: "a note",
  "android.permission.RECORD_AUDIO": answered,
  "android.permission.WAKE_LOCK": answered,
}

const drift = (
  over: Partial<Parameters<typeof findPhonePermissionDrift>[0]>
): ReadonlyArray<string> =>
  findPhonePermissionDrift({
    table: TABLE,
    policy: POLICY,
    manifest: manifestPermissions(MANIFEST),
    form: { collected: [{ type: "Audio", what: "takes" }] },
    aliases: new Set(["microphone"]),
    ...over,
  })

describe("manifestPermissions", () => {
  it("skips nested-looking and unclosed comments", () => {
    const xml = [
      '<!-- <!-- <uses-permission android:name="a.NESTED" /> -->',
      '<uses-permission android:name="a.KEPT" />',
      '<!-- <uses-permission android:name="a.UNCLOSED" />',
    ].join("\n")
    expect(manifestPermissions(xml)).toEqual([
      { name: "a.KEPT", removed: false },
    ])
  })

  it("reads each line, which are removed, and skips comments", () => {
    expect(manifestPermissions(MANIFEST)).toEqual([
      { name: "android.permission.RECORD_AUDIO", removed: false },
      { name: "android.permission.USE_BIOMETRIC", removed: true },
    ])
  })
})

describe("pluginAliases", () => {
  it("reads the aliases both declared and mapped, skipping comments", () => {
    const java = [
      'static final String MICROPHONE = "microphone";',
      'final static String NEARBY = "nearby";',
      'static final String UNMAPPED = "unmapped";',
      "// @Permission(alias = PermissionsPlugin.GONE, strings = {})",
      "@Permission(alias = PermissionsPlugin.MICROPHONE, strings = {})",
      "@Permission(alias = NEARBY, strings = {})",
      "@Permission(alias = UNMAPPED, strings = {})",
      "MANIFEST_NAMES.put(MICROPHONE, Manifest.permission.RECORD_AUDIO);",
      "MANIFEST_NAMES.put(NEARBY, Manifest.permission.BLUETOOTH_CONNECT);",
    ].join("\n")
    expect([...pluginAliases(java)].sort()).toEqual(["microphone", "nearby"])
  })
})

describe("findPhonePermissionDrift", () => {
  it("passes when the three agree", () => {
    expect(drift({})).toEqual([])
  })

  it("fails a policy entry with no row, and a row with no entry", () => {
    expect(
      drift({ policy: { ...POLICY, "android.permission.INTERNET": answered } })
    ).toEqual([expect.stringMatching(/INTERNET is in policy.json/)])
    expect(
      drift({ policy: { "android.permission.RECORD_AUDIO": answered } })
    ).toEqual([expect.stringMatching(/wake .*not in policy.json/)])
  })

  it("reads an ${applicationId} key as a permission", () => {
    const key = "${applicationId}.DYNAMIC"
    expect(drift({ policy: { ...POLICY, [key]: answered } })).toEqual([
      expect.stringMatching(/DYNAMIC is in policy.json/),
    ])
  })

  it("fails an entry with no Data safety answer", () => {
    expect(
      drift({
        policy: {
          ...POLICY,
          "android.permission.WAKE_LOCK": { reason: "why" },
        },
      })
    ).toEqual([expect.stringMatching(/WAKE_LOCK has no "dataSafety"/)])
  })

  it("holds the app's own rows to the source manifest, both ways", () => {
    expect(
      drift({ manifest: manifestPermissions("<manifest></manifest>") })
    ).toEqual([expect.stringMatching(/AndroidManifest.xml doesn't/)])
    const extra = MANIFEST.replace(
      "</manifest>",
      '<uses-permission android:name="android.permission.CAMERA" /></manifest>'
    )
    expect(drift({ manifest: manifestPermissions(extra) })).toEqual([
      expect.stringMatching(
        /declares android.permission.CAMERA, which has no row/
      ),
    ])
    const own = MANIFEST.replace(
      "</manifest>",
      '<uses-permission android:name="android.permission.WAKE_LOCK" /></manifest>'
    )
    expect(drift({ manifest: manifestPermissions(own) })).toEqual([
      expect.stringMatching(/say "app"/),
    ])
  })

  it("fails a question the plugin can't ask, and a missing form", () => {
    expect(drift({ aliases: new Set() })).toEqual([
      expect.stringMatching(/asks with "microphone"/),
    ])
    expect(drift({ form: undefined })).toEqual([
      expect.stringMatching(/no "dataSafetyForm"/),
    ])
    expect(drift({ form: { collected: [{ type: "Audio" }] } })).toEqual([
      expect.stringMatching(/needs a "type" and a "what"/),
    ])
  })

  it("fails a row the manifest removes", () => {
    expect(
      drift({
        table: [
          ...TABLE,
          {
            id: "finger",
            android: "android.permission.USE_BIOMETRIC",
            declaredBy: "dependency",
            ask: null,
          },
        ],
        policy: { ...POLICY, "android.permission.USE_BIOMETRIC": answered },
      })
    ).toEqual([expect.stringMatching(/removed in AndroidManifest.xml/)])
  })
})
