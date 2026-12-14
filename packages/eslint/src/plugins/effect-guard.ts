import { noLatestRefEffect } from "@eslint/rules/index.js"

/** `no-latest-ref-effect`: see the rule's header. */
const effectGuardPlugin = {
  meta: { name: "effect-guard" },
  rules: {
    "no-latest-ref-effect": noLatestRefEffect,
  },
}

export default effectGuardPlugin
