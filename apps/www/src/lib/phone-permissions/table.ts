/**
 * Every permission the Android app can hold, one
 * row each (#3908, C2251): the family Settings › Permissions shows, and the
 * one the manifest and the Play review's record must agree with.
 *
 * `pnpm check:phone-permissions` (`packages/eslint/src/phone-permissions.ts`)
 * fails when a name here is missing from `apps/mobile/review/policy.json`'s
 * "permissions" or the reverse, and when a row the app declares itself is
 * missing from `apps/mobile/android/.../AndroidManifest.xml` or the reverse.
 * The Play review (`apps/mobile/review`) holds policy.json to the merged
 * manifest of the built APK, so the three agree.
 *
 * Pure data with no imports: the check script loads it under Node's type
 * stripping. What each row is for, in the person's words, is `./words`.
 *
 * A new row is a member of one kind, never a kind of its own:
 *
 * - `install`: granted when the app is installed; nothing to turn on.
 * - `prompt`: Android asks the person, the first time the app wants it. Turned
 *   on by asking (`ask`, an alias `PermissionsPlugin.java` declares); once
 *   Android won't ask, by `screen`.
 * - `special`: a special access Android never asks about, turned on only in
 *   its own `screen` (usage access, C2256). Read by `special`, which
 *   `PermissionsPlugin.java` checks.
 *
 * A kind joins the union with its first row and the code that uses it.
 */

/** Android's screens the app opens, each straight to this app's own. */
export type PhoneScreen =
  /** The app's page in Android's settings (its Permissions are one tap in). */
  | "app-details"
  /** The app's notification settings. */
  | "app-notifications"
  /** Android's list of apps with usage access, at this app where it can be. */
  | "usage-access"

/** What `PermissionsPlugin.java` can ask for, each its own alias there. */
export type PhoneAsk = "microphone" | "notifications" | "nearby"

/** A special access `PermissionsPlugin.java` can read. */
export type PhoneSpecial = "usage"

/** Who puts the permission in the manifest. */
type DeclaredBy =
  /** `apps/mobile/android/app/src/main/AndroidManifest.xml` itself. */
  | "app"
  /** A dependency's manifest, merged into the build (named for the reader). */
  | { readonly dependency: string }

type Declared = {
  /** Android's name, as policy.json spells it. */
  readonly android: string
  readonly declaredBy: DeclaredBy
}

export type PhonePermission =
  | (Declared & { readonly kind: "install" })
  | (Declared & {
      readonly kind: "prompt"
      readonly ask: PhoneAsk
      /** Where to turn it on once Android won't ask again. */
      readonly screen: PhoneScreen
    })
  | (Declared & {
      readonly kind: "special"
      readonly special: PhoneSpecial
      /** The only place it is turned on. */
      readonly screen: PhoneScreen
    })

export const PHONE_PERMISSIONS = {
  microphone: {
    kind: "prompt",
    android: "android.permission.RECORD_AUDIO",
    declaredBy: "app",
    ask: "microphone",
    screen: "app-details",
  },
  notifications: {
    kind: "prompt",
    android: "android.permission.POST_NOTIFICATIONS",
    declaredBy: { dependency: "@capacitor/local-notifications" },
    ask: "notifications",
    screen: "app-notifications",
  },
  nearby: {
    kind: "prompt",
    android: "android.permission.BLUETOOTH_CONNECT",
    declaredBy: "app",
    ask: "nearby",
    screen: "app-details",
  },
  usage: {
    kind: "special",
    android: "android.permission.PACKAGE_USAGE_STATS",
    declaredBy: "app",
    special: "usage",
    screen: "usage-access",
  },
  bluetooth: {
    kind: "install",
    android: "android.permission.BLUETOOTH",
    declaredBy: "app",
  },
  internet: {
    kind: "install",
    android: "android.permission.INTERNET",
    declaredBy: "app",
  },
  "network-state": {
    kind: "install",
    android: "android.permission.ACCESS_NETWORK_STATE",
    declaredBy: "app",
  },
  "audio-routing": {
    kind: "install",
    android: "android.permission.MODIFY_AUDIO_SETTINGS",
    declaredBy: "app",
  },
  "after-restart": {
    kind: "install",
    android: "android.permission.RECEIVE_BOOT_COMPLETED",
    declaredBy: { dependency: "@capacitor/local-notifications" },
  },
  "while-asleep": {
    kind: "install",
    android: "android.permission.WAKE_LOCK",
    declaredBy: { dependency: "@capacitor/local-notifications" },
  },
  "push-delivery": {
    kind: "install",
    android: "com.google.android.c2dm.permission.RECEIVE",
    declaredBy: { dependency: "@capacitor/push-notifications" },
  },
  "private-receivers": {
    kind: "install",
    android: "${applicationId}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
    declaredBy: { dependency: "androidx.core" },
  },
} as const satisfies Readonly<Record<string, PhonePermission>>

export type PhonePermissionId = keyof typeof PHONE_PERMISSIONS

const isId = (key: string): key is PhonePermissionId => key in PHONE_PERMISSIONS

/** The rows, in the order the page shows them. */
export const PHONE_PERMISSION_IDS: ReadonlyArray<PhonePermissionId> =
  Object.keys(PHONE_PERMISSIONS).filter(isId)
