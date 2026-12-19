/**
 * Every word the car's Bluetooth shows (#3907): Settings' choice, and what a
 * failed look at the phone's Bluetooth says. Pure, and the one place these
 * words live, so they say what is kept where and never the machinery behind
 * it (`__tests__/words.test.ts`). Asking for "Nearby devices" is said as
 * Settings › Permissions says it, since it goes through the same path.
 */
import { PERMISSIONS_WORDS, waitWords } from "@/lib/phone-permissions/words"

export const CAR_LINK_WORDS = {
  title: "My car’s Bluetooth",
  about:
    "While the Bluetooth you choose is connected, Clock knows you’re in your car. When you were in it is kept on this phone and on home.",
  choose: "Choose",
  change: "Change",
  stop: "Stop sensing my car",
  cancel: PERMISSIONS_WORDS.notNow,
  noneChosen: "Clock doesn’t sense your car.",
  chosen: (name: string): string =>
    `Clock knows you’re in your car while ${name} is connected.`,
  pickTitle: "Which is your car’s?",
  pickAbout:
    "The Bluetooth devices this phone is paired with. Choose the one that connects when you start your car.",
  noPaired:
    "This phone isn’t paired with any Bluetooth device. Pair your car’s in Android’s Bluetooth settings, then choose it here.",
  denied:
    "Android isn’t letting the app see your Bluetooth devices. Choose again and allow “Nearby devices”.",
  blocked:
    "“Nearby devices” is off for this app. Turn it on in Settings › Permissions, then choose again.",
  noBluetooth: "This phone has no Bluetooth.",
  bluetoothOff: "Bluetooth is off. Turn it on, then choose again.",
  late: "The phone didn’t answer. Try again.",
  asking: waitWords({ id: "nearby", on: "ask" }),
  listing: "Looking for the Bluetooth devices this phone is paired with…",
  reading: "Looking at which Bluetooth is your car’s…",
  saving: "Keeping your choice…",
  cantAsk: "This version of the app can’t choose your car’s Bluetooth.",
  unasked:
    "Android didn’t answer about “Nearby devices”. Choose again, or turn it on in Settings › Permissions.",
  failed: "That didn’t work. Try again.",
  unnamed: "A device with no name",
} as const
