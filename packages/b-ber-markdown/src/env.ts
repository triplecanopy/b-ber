// The env of a render or a parse, and what it is taken to be when it is
// given less. Shared by the renderer (./index.ts) and the parse entry
// (./parse.ts), so both fill in the same defaults.

import path from 'node:path'
import {
  type DocumentEnv,
  type DocumentInput,
  type DocumentResult,
  type FootnoteNumbering,
  getTarget,
} from '@canopycanopycanopy/b-ber-lib'
import type { DirectiveEnv } from './directives/types'
import { Counter } from './parsers/footnotes'

// The env of one render: the directive rule's diagnostics and tree, and the
// document the grammars read and write (b-ber-lib's `DocumentEnv`)
export type RenderEnv = DirectiveEnv & DocumentEnv

// The book's footnote numbering, which the build makes once and passes to
// every document it renders (see b-ber-lib's `FootnoteNumbering`)
export const createFootnoteNumbering = (): FootnoteNumbering => new Counter()

export const emptyResult = (): DocumentResult => ({
  figures: [],
  footnotes: [],
  guide: [],
  frontMatter: [],
  remoteAssets: [],
})

// What a document is taken to be when its render is given less, as in tests:
// an epub of `_project` with no media, the first document of its book
const defaultDocument = (fileName: string): DocumentInput => ({
  fileName,
  title: fileName,
  target: getTarget('epub'),
  images: (name) => path.join('_project', '_images', name),
  audio: [],
  video: [],
  media: {},
  groupFootnotes: true,
  figuresBefore: 0,
  footnotesBefore: 0,
  footnotes: createFootnoteNumbering(),
})

// The env of a render or a parse, with what it does not give taken from
// `defaultDocument`
export const withDefaults = (
  fileName: string,
  env: Partial<RenderEnv> & { document?: Partial<DocumentInput> }
): RenderEnv => {
  env.document = { ...defaultDocument(fileName), ...env.document }
  env.result ??= emptyResult()
  env.diagnostics ??= []
  env.file ??= `_markdown/${fileName}.md`
  return env as RenderEnv
}
