// A frozen capture: an investigation's figures, reviewed once and kept as
// exact bytes in a GitHub release, never regenerated. Each investigation
// that freezes one keeps a manifest beside its write-up,
// `investigations/<investigation>-capture.json`, naming the capture's id,
// the commit it was taken at, its release tag, and every figure's and the
// archive's byte count and SHA-256.
//
// This module is the one reader of those manifests for the two places that
// handle the archive: publish-capture.yml, which checks it and publishes it
// as the release, and fetch-site-media.sh, which downloads it for the Pages
// build. Both run it through scripts/frozen-capture.ts on Node's own type
// stripping, so it imports nothing.

export type CaptureFigure = { sha256: string; bytes: number }

export type CaptureManifest = {
  id: string
  date: string
  /** `owner/repo@<40-hex commit>`: the commit the figures were taken at. */
  pin: string
  releaseTag: string
  files: Record<string, CaptureFigure>
  archive: CaptureFigure
}

export const CAPTURE_MANIFEST_SUFFIX = "-capture.json"

const SHA256 = /^[0-9a-f]{64}$/
const PIN = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)@([0-9a-f]{40})$/
// A figure's name is one plain file name: no folder, and none of the
// characters unzip reads as a wildcard, so `unzip -p archive <name>` can
// only ever stream the entry of that exact name.
const FIGURE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const SLUG = /^[a-z0-9][a-z0-9._-]*$/

// oxlint-disable-next-line one-owner/no-local-primitive -- this file runs on Node's type stripping (scripts/frozen-capture.ts), which resolves no @some-ui/core-utils
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

function figure(value: unknown, where: string): CaptureFigure {
  if (
    !isRecord(value) ||
    typeof value.sha256 !== "string" ||
    !SHA256.test(value.sha256) ||
    typeof value.bytes !== "number" ||
    !Number.isSafeInteger(value.bytes) ||
    value.bytes <= 0
  ) {
    throw new Error(`${where} needs a positive byte count and a SHA-256`)
  }
  return { sha256: value.sha256, bytes: value.bytes }
}

/** Reads a manifest, refusing any field the archive checks would trust. */
export function parseCaptureManifest(text: string): CaptureManifest {
  const raw: unknown = JSON.parse(text)
  if (!isRecord(raw)) throw new Error("the manifest is not an object")
  const { id, date, pin, releaseTag, files, archive } = raw
  if (typeof id !== "string" || !SLUG.test(id)) {
    throw new Error("the capture's id must be a lower-case slug")
  }
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("the capture's date must be YYYY-MM-DD")
  }
  if (typeof pin !== "string" || !PIN.test(pin)) {
    throw new Error("the pin must be owner/repo@<40-hex commit>")
  }
  if (
    typeof releaseTag !== "string" ||
    !SLUG.test(releaseTag) ||
    !releaseTag.endsWith(id)
  ) {
    throw new Error("the release tag must be a slug ending in the capture's id")
  }
  if (!isRecord(files)) {
    throw new Error("the capture lists no files")
  }
  const figures: Record<string, CaptureFigure> = {}
  for (const [name, value] of Object.entries(files)) {
    if (!FIGURE_NAME.test(name)) {
      throw new Error(`figure ${JSON.stringify(name)} is not a plain file name`)
    }
    figures[name] = figure(value, `figure ${name}`)
  }
  if (Object.keys(figures).length === 0) {
    throw new Error("the capture lists no files")
  }
  return {
    id,
    date,
    pin,
    releaseTag,
    files: figures,
    archive: figure(archive, "the archive"),
  }
}

export function pinOf(manifest: CaptureManifest): {
  repo: string
  commit: string
} {
  const match = PIN.exec(manifest.pin)
  return { repo: match?.[1] ?? "", commit: match?.[2] ?? "" }
}

/** The release asset's name, which the fetcher downloads by. */
export const archiveName = (manifest: CaptureManifest): string =>
  `${manifest.releaseTag}.zip`

const investigationOf = (manifestFile: string): string =>
  manifestFile.slice(
    manifestFile.lastIndexOf("/") + 1,
    -CAPTURE_MANIFEST_SUFFIX.length
  )

/** The one manifest for a capture id, optionally within one investigation.
 * Two investigations can freeze on the same day at the same commit, so an
 * id that more than one manifest holds needs the investigation named. */
export function findCaptureManifest(
  manifests: ReadonlyArray<{ path: string; manifest: CaptureManifest }>,
  captureId: string,
  investigation = ""
): string {
  const matches = manifests.filter(
    ({ path, manifest }) =>
      manifest.id === captureId &&
      (investigation === "" || investigationOf(path) === investigation)
  )
  if (matches.length === 0) {
    const within = investigation === "" ? "" : ` for ${investigation}`
    throw new Error(`no capture manifest holds ${captureId}${within}`)
  }
  const [only, ...others] = matches
  if (others.length > 0) {
    throw new Error(
      `${captureId} is in ${matches.map(({ path }) => path).join(", ")}; name the investigation`
    )
  }
  return only.path
}

/** What differs between a measured file and what the manifest expects. */
function compare(
  label: string,
  expected: CaptureFigure,
  measured: CaptureFigure
): Array<string> {
  const problems: Array<string> = []
  if (measured.bytes !== expected.bytes) {
    problems.push(
      `${label}: ${measured.bytes} bytes, expected ${expected.bytes}`
    )
  }
  if (measured.sha256 !== expected.sha256) {
    problems.push(
      `${label}: SHA-256 ${measured.sha256}, expected ${expected.sha256}`
    )
  }
  return problems
}

export function checkArchive(
  manifest: CaptureManifest,
  measured: CaptureFigure
): Array<string> {
  return compare("the archive", manifest.archive, measured)
}

/** The archive must hold exactly the manifest's figures, each with its
 * exact bytes. `listing` is every entry name the archive declares (as
 * `zipinfo -1` prints it); `measured` holds each named figure as streamed,
 * capped at its expected size plus one byte. */
export function checkEntries(
  manifest: CaptureManifest,
  listing: ReadonlyArray<string>,
  measured: ReadonlyMap<string, CaptureFigure>
): Array<string> {
  const problems: Array<string> = []
  const seen = new Set<string>()
  for (const entry of listing) {
    if (seen.has(entry)) problems.push(`${entry}: listed twice in the archive`)
    seen.add(entry)
    if (!Object.hasOwn(manifest.files, entry)) {
      problems.push(`${entry}: in the archive, not in the manifest`)
    }
  }
  for (const [name, expected] of Object.entries(manifest.files)) {
    if (!seen.has(name)) {
      problems.push(`${name}: in the manifest, not in the archive`)
      continue
    }
    const got = measured.get(name)
    if (got === undefined) problems.push(`${name}: not read from the archive`)
    else problems.push(...compare(name, expected, got))
  }
  return problems
}

/** A release as GitHub reports it, reduced to what publishing checks. */
export type ExistingRelease = {
  targetCommitish: string
  draft: boolean
  prerelease: boolean
  assets: ReadonlyArray<{ name: string; size: number; digest: string | null }>
}

/** Reads GitHub's release JSON (GET /releases/tags/<tag>). */
export function parseRelease(text: string): ExistingRelease {
  const raw: unknown = JSON.parse(text)
  if (
    !isRecord(raw) ||
    typeof raw.target_commitish !== "string" ||
    typeof raw.draft !== "boolean" ||
    typeof raw.prerelease !== "boolean" ||
    !Array.isArray(raw.assets)
  ) {
    throw new Error("the release JSON is not GitHub's shape")
  }
  const assets = raw.assets.map((asset: unknown) => {
    if (
      !isRecord(asset) ||
      typeof asset.name !== "string" ||
      typeof asset.size !== "number"
    ) {
      throw new Error("a release asset is not GitHub's shape")
    }
    const digest = typeof asset.digest === "string" ? asset.digest : null
    return { name: asset.name, size: asset.size, digest }
  })
  return {
    targetCommitish: raw.target_commitish,
    draft: raw.draft,
    prerelease: raw.prerelease,
    assets,
  }
}

export type PublishDecision =
  | { kind: "create" }
  | { kind: "unchanged" }
  | { kind: "conflict"; reasons: Array<string> }

/** Whether to publish. A release already holding exactly this archive is
 * success with nothing to do; anything else under the tag is a conflict for
 * a person, never something this overwrites. `tagCommit` is the commit the
 * tag already names, if the tag exists. */
export function decidePublish(
  manifest: CaptureManifest,
  release: ExistingRelease | null,
  tagCommit: string | null
): PublishDecision {
  const { commit } = pinOf(manifest)
  const reasons: Array<string> = []
  if (tagCommit !== null && tagCommit !== commit) {
    reasons.push(`tag ${manifest.releaseTag} names ${tagCommit}, not ${commit}`)
  }
  if (release === null) {
    return reasons.length === 0
      ? { kind: "create" }
      : { kind: "conflict", reasons }
  }
  if (release.draft) reasons.push("the release is a draft")
  if (release.prerelease) reasons.push("the release is a prerelease")
  if (tagCommit === null && release.targetCommitish !== commit) {
    reasons.push(
      `the release targets ${release.targetCommitish}, not ${commit}`
    )
  }
  const name = archiveName(manifest)
  for (const asset of release.assets) {
    if (asset.name !== name) {
      reasons.push(`the release holds ${asset.name}, which is not the archive`)
      continue
    }
    if (asset.size !== manifest.archive.bytes) {
      reasons.push(
        `${name} on the release is ${asset.size} bytes, expected ${manifest.archive.bytes}`
      )
    } else if (asset.digest !== `sha256:${manifest.archive.sha256}`) {
      reasons.push(
        `${name} on the release has digest ${asset.digest ?? "(none)"}, expected sha256:${manifest.archive.sha256}`
      )
    }
  }
  if (!release.assets.some((asset) => asset.name === name)) {
    reasons.push(`the release does not hold ${name}`)
  }
  return reasons.length === 0
    ? { kind: "unchanged" }
    : { kind: "conflict", reasons }
}

/** The release's notes: where it came from and what was checked. */
export function releaseNotes(input: {
  manifest: CaptureManifest
  manifestPath: string
  repo: string
  checkoutCommit: string
  runUrl: string
}): string {
  const { manifest, manifestPath, repo, checkoutCommit, runUrl } = input
  const { repo: pinRepo, commit } = pinOf(manifest)
  const figures = Object.entries(manifest.files)
    .map(
      ([name, { bytes, sha256 }]) =>
        `| \`${name}\` | ${bytes} | \`${sha256}\` |`
    )
    .join("\n")
  return [
    `Frozen evidence for the ${investigationOf(manifestPath)} investigation, capture ${manifest.id} (${manifest.date}).`,
    "",
    "This is evidence, not a software release: the exact figures a write-up on the public site cites, kept so the page shows the bytes that were reviewed. Nothing here is installed or run.",
    "",
    `- Published by workflow run ${runUrl}`,
    `- Manifest: [\`${manifestPath}\`](https://github.com/${repo}/blob/${checkoutCommit}/${manifestPath}) at ${checkoutCommit}`,
    `- Captured at ${pinRepo}@${commit}, which this tag names`,
    `- \`${archiveName(manifest)}\`: ${manifest.archive.bytes} bytes, SHA-256 \`${manifest.archive.sha256}\`, checked before upload`,
    "",
    "Every entry was checked against the manifest, and the archive holds no other:",
    "",
    "| Figure | Bytes | SHA-256 |",
    "| --- | --- | --- |",
    figures,
    "",
  ].join("\n")
}
