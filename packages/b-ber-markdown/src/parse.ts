// The parse without the render: what `bber check` runs (b-ber-validator).
// Published as the package's `/parse` subpath, the one entry point a checker
// imports.
//
// It is the build's own parse: the same markdown-it options and every rule
// that parses, registered in the same order by the same code (./parser.ts),
// so the two cannot disagree about a document (#797). Two things differ. The
// build's host throws on a duplicate or missing id, as the build always has;
// this one leaves both as diagnostics, so that one run reports every problem
// in a file. And the build renders a document's notes page as its footnotes
// are parsed; this parse does not.
//
// It loads none of the render half: no grammar's render, no XHTML builder or
// tree render, no b-ber-templates, no highlight.js (TASK-179). b-ber-lib is
// loaded, for the attribute helpers, the front matter's guide items and the
// env's defaults; until TASK-173 deletes `State`, b-ber-lib's one bundle
// still brings it in.

import path from 'node:path'
import MarkdownIt from 'markdown-it'
import { pureHost } from './directives/rules'
import type { Diagnostic, TreeRoot } from './directives/types'
import { withDefaults } from './env'
import { markdownItOptions, useParse } from './parser'

export { type Location, locate } from './directives/diagnostics'
export type {
  Diagnostic,
  DiagnosticCode,
  DiagnosticNote,
  Severity,
  Span,
  TreeRoot,
} from './directives/types'

export interface ParsedDocument {
  // In source order
  diagnostics: Diagnostic[]
  tree: TreeRoot
}

// Made on first use: a markdown-it instance with every rule is not free
let parser: MarkdownIt.MarkdownIt | undefined

const createParser = (): MarkdownIt.MarkdownIt => {
  const md = new MarkdownIt(markdownItOptions)
  useParse(md, { host: pureHost, footnotes: () => {} })
  return md
}

// Parses `source` as the build parses it. `file` is the name the diagnostics
// carry, as the build names them: `_markdown/<name>.md`. The parse is the same
// for every target (`media` is resolved when it renders), so none is given.
//
// It throws where the build's parse throws for a reason other than the
// directive structure: a single-line directive's grammar on a line it cannot
// use (`figure` without a `source`), and front matter with a `type` and no
// `title` (#735)
export function parse(source: string, file: string): ParsedDocument {
  parser ??= createParser()
  const env = withDefaults(path.basename(file, '.md'), { file })
  parser.parse(source, env)
  return {
    diagnostics: env.diagnostics ?? [],
    tree: env.tree ?? { type: 'root', children: [] },
  }
}
