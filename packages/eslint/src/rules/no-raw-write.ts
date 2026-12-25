import type { Rule } from "./rule-api.js"

/**
 * KR2's guard (`packages/core-utils/src/lib/storage.ts`): a store writes the
 * page's storage through core-utils, which makes room before a write is
 * refused, so no other code calls a storage's `setItem`.
 */
export const noRawWrite: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbid calling a storage's setItem: write through core-utils' writeKept, writeRecord or writeText, which let caches go before a write is refused (KR2)",
    },
    schema: [],
    messages: {
      rawWrite:
        "Write through writeKept, writeRecord or writeText from @some-ui/core-utils: they make room before a write is refused, and say whether it landed.",
    },
  },
  create(context) {
    return {
      CallExpression(node): void {
        const { callee } = node
        if (callee.type !== "MemberExpression") return
        const { property } = callee
        const named =
          (property.type === "Identifier" &&
            !callee.computed &&
            property.name === "setItem") ||
          (property.type === "Literal" && property.value === "setItem")
        if (!named) return
        context.report({ node: callee, messageId: "rawWrite" })
      },
    }
  },
}
