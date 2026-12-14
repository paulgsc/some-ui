import {
  noHandWrittenMicrophone,
  noLocalAudio,
  noLocalMicrophone,
  noLocalPrimitive,
  noLocalTakeWords,
} from "@eslint/rules/index.js"

/**
 * One owner per small primitive (#2112). Extensions are bundled on their own,
 * so `@some-extension/common` is theirs. A copy that has to stay carries a
 * disable that says why.
 *
 * The microphone has one owner too, `@some-ui/voice-capture` (MIC7, #2377).
 * Outside it these flag the ways in ordinary code takes: opening the
 * microphone or running a take of its own (`no-local-microphone`), a
 * microphone written by hand in a test (`no-hand-written-microphone`), and a
 * screen's own copy of how a take ended (`no-local-take-words`), and audio
 * played other than through the kit's player, which stops it when the page
 * is hidden (`no-local-audio`, VC4). Code written
 * to get past them (`Reflect.get`, an aliased namespace or `vi`) is not.
 */
const oneOwnerPlugin = {
  meta: { name: "one-owner" },
  rules: {
    "no-local-primitive": noLocalPrimitive,
    "no-local-microphone": noLocalMicrophone,
    "no-hand-written-microphone": noHandWrittenMicrophone,
    "no-local-take-words": noLocalTakeWords,
    "no-local-audio": noLocalAudio,
  },
}

export default oneOwnerPlugin
