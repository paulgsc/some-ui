// Settings › Permissions' table agrees with the manifest and the Play
// review's record (#3908, C2251), as a pure function.
// `scripts/check-phone-permissions.ts` runs it.
//
// The chain: the table (apps/www/src/lib/phone-permissions/table.ts) names
// exactly policy.json's "permissions"; its rows the app declares itself are
// exactly the source AndroidManifest.xml's uses-permission lines (less those
// it removes with tools:node="remove"); and every policy.json entry records
// its Data safety answer. The Play review (apps/mobile/review) holds
// policy.json to the built APK's merged manifest, which no PR builds, so the
// three agree only together.

/** A table row as the check reads it. */
export type TableRow = {
  readonly id: string
  readonly android: string | null
  /** The plugin alias a prompt row asks with; null for an install row. */
  readonly ask: string | null
  /** "app", or the dependency whose manifest brings it. */
  readonly declaredBy: "app" | "dependency" | null
}

/** policy.json's "permissions": entries, and a `$comment` string. */
export type PolicyPermissions = Readonly<Record<string, unknown>>

export type ManifestPermission = {
  readonly name: string
  readonly removed: boolean
}

/** The `<uses-permission>` lines of a manifest, in order. */
export function manifestPermissions(
  xml: string
): ReadonlyArray<ManifestPermission> {
  const withoutComments = xml.replace(/<!--[\s\S]*?-->/g, "")
  const tags = withoutComments.match(/<uses-permission(?:-sdk-23)?\b[^>]*>/g)
  return (tags ?? []).flatMap((tag) => {
    const name = /android:name\s*=\s*"([^"]+)"/.exec(tag)?.[1]
    if (name === undefined) return []
    return [{ name, removed: /tools:node\s*=\s*"remove"/.test(tag) }]
  })
}

/** The aliases `@Permission(alias = PermissionsPlugin.X, …)` declares. */
export function pluginAliases(java: string): ReadonlySet<string> {
  const constants = new Map<string, string>()
  for (const match of java.matchAll(
    /static final String (\w+) = "([^"]+)";/g
  )) {
    const [, name, value] = match
    if (name !== undefined && value !== undefined) constants.set(name, value)
  }
  const aliases = new Set<string>()
  for (const match of java.matchAll(/alias = PermissionsPlugin\.(\w+)/g)) {
    const value = match[1] === undefined ? undefined : constants.get(match[1])
    if (value !== undefined) aliases.add(value)
  }
  return aliases
}

/** policy.json's `dataSafetyForm` has answers, each with a type and what. */
function formProblems(form: unknown): ReadonlyArray<string> {
  const collected =
    typeof form === "object" && form !== null
      ? Reflect.get(form, "collected")
      : undefined
  if (!Array.isArray(collected) || collected.length === 0) {
    return [
      'policy.json has no "dataSafetyForm" with "collected" answers: what Play\'s Data safety form records, by data type.',
    ]
  }
  return collected.flatMap((answer: unknown, index) => {
    const has = (key: string): boolean =>
      typeof answer === "object" &&
      answer !== null &&
      isAnswer(Reflect.get(answer, key))
    return has("type") && has("what")
      ? []
      : [
          `policy.json's dataSafetyForm answer ${index + 1} needs a "type" and a "what".`,
        ]
  })
}

const isAnswer = (value: unknown): boolean =>
  typeof value === "string" && value.trim().length > 0

export function findPhonePermissionDrift(input: {
  readonly table: ReadonlyArray<TableRow>
  readonly policy: PolicyPermissions
  readonly manifest: ReadonlyArray<ManifestPermission>
  /** policy.json's `dataSafetyForm`. */
  readonly form: unknown
  /** What `pluginAliases` reads from PermissionsPlugin.java. */
  readonly aliases: ReadonlySet<string>
}): ReadonlyArray<string> {
  const problems: Array<string> = [...formProblems(input.form)]
  const declared = input.table.filter(
    (row): row is TableRow & { android: string } => row.android !== null
  )
  const inTable = new Map(declared.map((row) => [row.android, row]))
  // `$comment` keys are notes; `${applicationId}.…` is a permission.
  const inPolicy = Object.keys(input.policy).filter(
    (k) => !k.startsWith("$") || k.startsWith("${")
  )
  const kept = new Set(
    input.manifest.filter((p) => !p.removed).map((p) => p.name)
  )
  const removed = new Set(
    input.manifest.filter((p) => p.removed).map((p) => p.name)
  )

  for (const name of inPolicy) {
    if (!inTable.has(name)) {
      problems.push(
        `${name} is in policy.json "permissions" but has no row in the phone's permissions table.`
      )
    }
    const entry = input.policy[name]
    const answer =
      typeof entry === "object" && entry !== null
        ? Reflect.get(entry, "dataSafety")
        : undefined
    if (!isAnswer(answer)) {
      problems.push(
        `policy.json's ${name} has no "dataSafety": say what Play's Data safety form records for it, or that it collects nothing.`
      )
    }
  }
  for (const row of declared) {
    if (row.ask !== null && !input.aliases.has(row.ask)) {
      problems.push(
        `The table's ${row.id} asks with "${row.ask}", which PermissionsPlugin.java declares no alias for.`
      )
    }
    if (!inPolicy.includes(row.android)) {
      problems.push(
        `The table's ${row.id} (${row.android}) is not in policy.json "permissions".`
      )
    }
    if (removed.has(row.android)) {
      problems.push(
        `The table's ${row.id} (${row.android}) is removed in AndroidManifest.xml, so the app can't hold it.`
      )
    }
    if (row.declaredBy === "app" && !kept.has(row.android)) {
      problems.push(
        `The table says the app declares ${row.android} (${row.id}), but AndroidManifest.xml doesn't.`
      )
    }
    if (row.declaredBy === "dependency" && kept.has(row.android)) {
      problems.push(
        `AndroidManifest.xml declares ${row.android}, but the table says a dependency brings it (${row.id}): say "app".`
      )
    }
  }
  for (const name of kept) {
    if (!inTable.has(name)) {
      problems.push(
        `AndroidManifest.xml declares ${name}, which has no row in the phone's permissions table.`
      )
    }
  }
  return problems
}
