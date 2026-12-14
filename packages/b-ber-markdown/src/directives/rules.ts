// The parse half of the directive grammar: the block rule, the structure
// pass and the tree. It imports nothing that renders, so the parse entry
// (`src/parse.ts`) registers it without the render half; `directives` in
// ./index.ts registers it with the tree render (TASK-179).

import type MarkdownIt from 'markdown-it'
import { type AfterBlock, createRule, type InlineClaim } from './rule'
import { structure } from './structure'
import { liftTree } from './tree'
import type { DirectiveEnv, DirectiveHost } from './types'

export interface DirectiveRuleOptions {
  host?: DirectiveHost
  afterBlock?: AfterBlock
  // How each single-line directive's grammar claims a line, in the order
  // their plugins were registered. Without them those lines are text, as they
  // are without the plugins
  inline?: readonly InlineClaim[]
}

// The spec's behaviour: nothing is thrown, and nothing is shared outside the
// parse
export const pureHost: DirectiveHost = {
  opened: () => {},
  missingId: () => {},
}

export function directiveRules(
  md: MarkdownIt.MarkdownIt,
  options: DirectiveRuleOptions = {}
): void {
  const { host = pureHost, afterBlock = {}, inline = [] } = options

  md.block.ruler.before(
    'fence',
    'directive',
    createRule(host, afterBlock, inline),
    {
      alt: ['paragraph', 'reference', 'blockquote'],
    }
  )
  md.core.ruler.after('block', 'directive_structure', structure)
  md.core.ruler.push('directive_tree', (state) => {
    const env = state.env as DirectiveEnv | undefined
    if (env) env.tree = liftTree(state.tokens)
  })
}
