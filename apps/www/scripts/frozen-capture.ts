#!/usr/bin/env node
// The frozen captures' command line (src/landing/frozen-capture.ts holds the
// rules). publish-capture.yml and fetch-site-media.sh call it, through
// verify-capture.sh for the archive checks. It runs on Node's own type
// stripping, with no install, so it imports by relative path only.
//
//   find <capture_id> [investigation]       the manifest's repo-relative path
//   field <manifest> <field>                id, releaseTag, archiveName,
//                                           archiveBytes, pinRepo, pinCommit
//   entries <manifest>                      "<name> <bytes>" per figure
//   verify-archive <manifest> <zip>         the archive's size and SHA-256
//   verify-entries <manifest> <listing> <dir>
//                                           the entry set and each figure
//   decide <manifest> <release.json|-> <tag-commit|->
//                                           create, unchanged, or a conflict
//   notes <manifest> <repo> <checkout-commit> <run-url>
//
// A check that fails prints each problem to stderr and exits 1.
import { createHash } from "node:crypto"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

// oxlint-disable-next-line no-restricted-imports
import {
  archiveName,
  CAPTURE_MANIFEST_SUFFIX,
  type CaptureFigure,
  type CaptureManifest,
  checkArchive,
  checkEntries,
  decidePublish,
  findCaptureManifest,
  parseCaptureManifest,
  parseRelease,
  pinOf,
  releaseNotes,
} from "../src/landing/frozen-capture.ts"

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, "../../..")
const manifestDir = resolve(here, "../src/landing/investigations")

const load = (file: string): CaptureManifest =>
  parseCaptureManifest(readFileSync(file, "utf8"))

const measure = (file: string): CaptureFigure => ({
  bytes: statSync(file).size,
  sha256: createHash("sha256").update(readFileSync(file)).digest("hex"),
})

function fail(problems: ReadonlyArray<string>): never {
  for (const problem of problems) console.error(`[frozen-capture] ${problem}`)
  process.exit(1)
}

function usage(): never {
  fail([
    "usage: frozen-capture.ts find|field|entries|verify-archive|verify-entries|decide|notes …",
  ])
}

const [command, ...args] = process.argv.slice(2)
const arg = (index: number): string => args[index] ?? usage()

try {
  run()
} catch (error) {
  fail([error instanceof Error ? error.message : String(error)])
}

function run(): void {
  switch (command) {
    case "find": {
      const manifests = readdirSync(manifestDir)
        .filter((name) => name.endsWith(CAPTURE_MANIFEST_SUFFIX))
        .map((name) => {
          const path = relative(repoRoot, join(manifestDir, name))
          return { path, manifest: load(join(manifestDir, name)) }
        })
      console.log(findCaptureManifest(manifests, arg(0), args[1] ?? ""))
      break
    }
    case "field": {
      const manifest = load(arg(0))
      const pin = pinOf(manifest)
      const fields: Record<string, string> = {
        id: manifest.id,
        releaseTag: manifest.releaseTag,
        archiveName: archiveName(manifest),
        archiveBytes: String(manifest.archive.bytes),
        pinRepo: pin.repo,
        pinCommit: pin.commit,
      }
      const value = Object.hasOwn(fields, arg(1)) ? fields[arg(1)] : null
      if (typeof value !== "string") fail([`no field ${arg(1)}`])
      console.log(value)
      break
    }
    case "entries": {
      for (const [name, { bytes }] of Object.entries(load(arg(0)).files)) {
        console.log(`${name} ${bytes}`)
      }
      break
    }
    case "verify-archive": {
      const problems = checkArchive(load(arg(0)), measure(arg(1)))
      if (problems.length > 0) fail(problems)
      break
    }
    case "verify-entries": {
      const manifest = load(arg(0))
      const listing = readFileSync(arg(1), "utf8")
        .split("\n")
        .filter((line) => line !== "")
      const measured = new Map<string, CaptureFigure>()
      for (const name of Object.keys(manifest.files)) {
        try {
          measured.set(name, measure(join(arg(2), name)))
        } catch {
          // Ignored: a figure that could not be read stays out of the map,
          // and checkEntries reports it as not read.
        }
      }
      const problems = checkEntries(manifest, listing, measured)
      if (problems.length > 0) fail(problems)
      break
    }
    case "decide": {
      const manifest = load(arg(0))
      const release =
        arg(1) === "-" ? null : parseRelease(readFileSync(arg(1), "utf8"))
      const decision = decidePublish(
        manifest,
        release,
        arg(2) === "-" ? null : arg(2)
      )
      if (decision.kind === "conflict") fail(decision.reasons)
      console.log(decision.kind)
      break
    }
    case "notes": {
      process.stdout.write(
        releaseNotes({
          manifest: load(arg(0)),
          manifestPath: relative(repoRoot, resolve(arg(0))),
          repo: arg(1),
          checkoutCommit: arg(2),
          runUrl: arg(3),
        })
      )
      break
    }
    default: {
      throw new Error(`unknown command ${String(command)}`)
    }
  }
}
