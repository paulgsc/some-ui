import type { Rule } from "./rule-api.js"

/**
 * ESLint's core `no-restricted-syntax`, which Oxlint does not carry (C2191):
 * each option is an ESLint selector, alone or with the message to report.
 * Oxlint's JS plugins take a selector as a visitor key, so the rule is that
 * map. Options are positional, as the core rule's are, and a later override
 * replaces the whole list.
 */
type Restriction = string | { selector: string; message?: string }

export const restrictedSyntax: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow the syntax a selector names (ESLint's no-restricted-syntax)",
    },
    schema: {
      type: "array",
      items: {
        oneOf: [
          { type: "string" },
          {
            type: "object",
            properties: {
              selector: { type: "string" },
              message: { type: "string" },
            },
            required: ["selector"],
            additionalProperties: false,
          },
        ],
      },
      uniqueItems: true,
    },
    messages: {
      restrictedSyntax: "{{message}}",
    },
  },
  create(context) {
    const handlers: Record<string, (node: Rule.Node) => void> = {}
    const options: ReadonlyArray<Restriction> = context.options
    for (const option of options) {
      const selector = typeof option === "string" ? option : option.selector
      const message =
        typeof option === "string" || option.message === undefined
          ? `Using '${selector}' is not allowed.`
          : option.message
      const earlier = handlers[selector]
      handlers[selector] = (node): void => {
        earlier?.(node)
        context.report({
          node,
          messageId: "restrictedSyntax",
          data: { message },
        })
      }
    }
    return handlers
  },
}
