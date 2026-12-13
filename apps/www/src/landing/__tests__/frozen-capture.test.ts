import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { crc32 } from "node:zlib"

import {
  type CaptureManifest,
  checkArchive,
  checkEntries,
  decidePublish,
  type ExistingRelease,
  findCaptureManifest,
  parseCaptureManifest,
  releaseNotes,
} from "@/landing/frozen-capture"
import { describe, expect, it } from "vitest"

const sha = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex")

const COMMIT = "8c70737cbdabc6d8b177e6d3d46fe6cd16f11030"
const one = Buffer.from("first figure")
const two = Buffer.from("second figure, a little longer")

/** A stored (uncompressed) ZIP of the given entries, in order. */
function zip(entries: ReadonlyArray<[string, Uint8Array]>): Buffer {
  const locals: Array<Buffer> = []
  const centrals: Array<Buffer> = []
  let offset = 0
  for (const [name, data] of entries) {
    const file = Buffer.from(name)
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(file.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(file.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, file, Buffer.from(data))
    centrals.push(central, file)
    offset += local.length + file.length + data.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

const goodArchive = zip([
  ["a.png", one],
  ["b.png", two],
])

const manifest: CaptureManifest = {
  id: "2026-12-13-8c70737",
  date: "2026-12-13",
  pin: `paulgsc/some-ui@${COMMIT}`,
  releaseTag: "demo-evidence-2026-12-13-8c70737",
  files: {
    "a.png": { sha256: sha(one), bytes: one.length },
    "b.png": { sha256: sha(two), bytes: two.length },
  },
  archive: { sha256: sha(goodArchive), bytes: goodArchive.length },
}

describe("a capture manifest", () => {
  it("reads the Page Filter manifest as it is tracked", () => {
    const text = readFileSync(
      fileURLToPath(
        new URL("../investigations/page-filter-capture.json", import.meta.url)
      ),
      "utf8"
    )
    expect(parseCaptureManifest(text).releaseTag).toBe(
      "page-filter-evidence-2026-12-13-8c70737"
    )
  })

  it("refuses a figure name unzip would read as a pattern or a path", () => {
    for (const name of ["*.png", "dir/a.png", "../a.png", "a[1].png"]) {
      const text = JSON.stringify({
        ...manifest,
        files: { [name]: manifest.files["a.png"] },
      })
      expect(() => parseCaptureManifest(text)).toThrow(/plain file name/)
    }
  })

  it("is found by its id, and an id two investigations share needs one named", () => {
    const entries = [
      { path: "x/page-filter-capture.json", manifest },
      { path: "x/cores-capture.json", manifest },
    ]
    expect(() => findCaptureManifest(entries, manifest.id)).toThrow(
      /name the investigation/
    )
    expect(findCaptureManifest(entries, manifest.id, "cores")).toBe(
      "x/cores-capture.json"
    )
    expect(() => findCaptureManifest(entries, "2020-01-01-0000000")).toThrow(
      /no capture manifest/
    )
  })
})

describe("checking an archive", () => {
  const measured = new Map([
    ["a.png", { sha256: sha(one), bytes: one.length }],
    ["b.png", { sha256: sha(two), bytes: two.length }],
  ])

  it("passes the archive and the entries the manifest names", () => {
    expect(checkArchive(manifest, manifest.archive)).toEqual([])
    expect(checkEntries(manifest, ["a.png", "b.png"], measured)).toEqual([])
  })

  it("fails an archive of another size or hash", () => {
    expect(
      checkArchive(manifest, { ...manifest.archive, sha256: "0".repeat(64) })
    ).toHaveLength(1)
    expect(
      checkArchive(manifest, { ...manifest.archive, bytes: 1 })
    ).toHaveLength(1)
  })

  it("fails a changed, missing, extra or repeated entry", () => {
    const changed = new Map(measured).set("b.png", {
      sha256: sha(one),
      bytes: one.length,
    })
    expect(checkEntries(manifest, ["a.png", "b.png"], changed)).toHaveLength(2)
    expect(checkEntries(manifest, ["a.png"], measured)).toEqual([
      "b.png: in the manifest, not in the archive",
    ])
    expect(
      checkEntries(manifest, ["a.png", "b.png", "c.png"], measured)
    ).toEqual(["c.png: in the archive, not in the manifest"])
    expect(
      checkEntries(manifest, ["a.png", "a.png", "b.png"], measured)
    ).toEqual(["a.png: listed twice in the archive"])
  })
})

// The shell path publish-capture.yml and fetch-site-media.sh run, end to end
// on real archives: unzip streams each named entry, node judges it.
describe("verify-capture.sh", () => {
  const script = fileURLToPath(
    new URL("../../../scripts/verify-capture.sh", import.meta.url)
  )
  const run = (
    archive: Buffer,
    files = manifest.files
  ): ReturnType<typeof spawnSync> => {
    const dir = mkdtempSync(join(tmpdir(), "frozen-capture-"))
    const archiveSha = sha(archive)
    writeFileSync(
      join(dir, "manifest.json"),
      JSON.stringify({
        ...manifest,
        files,
        archive: { sha256: archiveSha, bytes: archive.length },
      })
    )
    writeFileSync(join(dir, "capture.zip"), archive)
    return spawnSync(
      "bash",
      [script, "manifest.json", "capture.zip", "figures"],
      { cwd: dir, encoding: "utf8" }
    )
  }

  it("passes an archive that matches", () => {
    expect(run(goodArchive).status).toBe(0)
  })

  it("fails an archive whose bytes are not the manifest's", () => {
    const dir = mkdtempSync(join(tmpdir(), "frozen-capture-"))
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest))
    writeFileSync(join(dir, "capture.zip"), zip([["a.png", one]]))
    const result = spawnSync(
      "bash",
      [script, "manifest.json", "capture.zip", "figures"],
      { cwd: dir, encoding: "utf8" }
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("the archive:")
  })

  it("fails an entry whose bytes differ", () => {
    const result = run(
      zip([
        ["a.png", one],
        ["b.png", Buffer.concat([two, Buffer.from("!")])],
      ])
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("b.png:")
  })

  it("fails an archive with an entry the manifest does not name", () => {
    const result = run(
      zip([
        ["a.png", one],
        ["b.png", two],
        ["../escape.sh", Buffer.from("echo hi")],
      ])
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(
      "../escape.sh: in the archive, not in the manifest"
    )
  })
})

describe("deciding whether to publish", () => {
  const asset = {
    name: `${manifest.releaseTag}.zip`,
    size: manifest.archive.bytes,
    digest: `sha256:${manifest.archive.sha256}`,
  }
  const release: ExistingRelease = {
    targetCommitish: COMMIT,
    draft: false,
    prerelease: false,
    assets: [asset],
  }

  it("creates a release the tag does not have", () => {
    expect(decidePublish(manifest, null, null)).toEqual({ kind: "create" })
  })

  it("changes nothing when the release holds the same archive", () => {
    expect(decidePublish(manifest, release, COMMIT)).toEqual({
      kind: "unchanged",
    })
  })

  it("fails when the release holds a different archive", () => {
    const other = {
      ...release,
      assets: [{ ...asset, digest: `sha256:${"0".repeat(64)}` }],
    }
    expect(decidePublish(manifest, other, COMMIT).kind).toBe("conflict")
    expect(
      decidePublish(manifest, { ...release, assets: [] }, COMMIT).kind
    ).toBe("conflict")
    expect(
      decidePublish(
        manifest,
        { ...release, assets: [asset, { ...asset, name: "extra.zip" }] },
        COMMIT
      ).kind
    ).toBe("conflict")
  })

  it("fails a draft, a prerelease, or an asset with no digest", () => {
    for (const other of [
      { ...release, draft: true },
      { ...release, prerelease: true },
      { ...release, assets: [{ ...asset, digest: null }] },
    ]) {
      expect(decidePublish(manifest, other, COMMIT).kind).toBe("conflict")
    }
  })

  it("fails when the tag or release names another commit", () => {
    expect(decidePublish(manifest, null, "f".repeat(40)).kind).toBe("conflict")
    expect(
      decidePublish(manifest, { ...release, targetCommitish: "main" }, null)
        .kind
    ).toBe("conflict")
  })
})

describe("the release notes", () => {
  it("say where it came from, what was checked, and that it is evidence", () => {
    const notes = releaseNotes({
      manifest,
      manifestPath: "apps/www/src/landing/investigations/demo-capture.json",
      repo: "paulgsc/some-ui",
      checkoutCommit: "c0bdff7",
      runUrl: "https://github.com/paulgsc/some-ui/actions/runs/1",
    })
    expect(notes).toContain("https://github.com/paulgsc/some-ui/actions/runs/1")
    expect(notes).toContain(
      "https://github.com/paulgsc/some-ui/blob/c0bdff7/apps/www/src/landing/investigations/demo-capture.json"
    )
    expect(notes).toContain(manifest.archive.sha256)
    expect(notes).toContain(`${manifest.archive.bytes} bytes`)
    expect(notes).toContain("evidence, not a software release")
  })
})
