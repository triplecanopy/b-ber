// The parse: markdown-it's options and every rule that parses a document, in
// the order the build has always registered them. The build's renderer
// (./index.ts) and the parse entry (./parse.ts) both set their instance up
// here, so the two cannot disagree about a document (#797); only the
// renderer adds the render half.
//
// Nothing here loads a grammar's render, the XHTML builder, the tree render,
// b-ber-templates or highlight.js (TASK-179). The single-line directives are
// claimed by their grammars' claim modules, and the gallery items, the front
// matter and the footnotes are parsed by code that renders nothing of its
// own. The footnote rule's notes are handed to `footnotes`, which in the build
// renders the notes page.

import type { DocumentEnv, MarkdownToken } from '@canopycanopycanopy/b-ber-lib'
import type MarkdownIt from 'markdown-it'
import markdownItFrontmatter from 'markdown-it-front-matter'
import { blockSpan, type InlineClaim } from './directives/rule'
import { directiveRules } from './directives/rules'
import type { DirectiveHost } from './directives/types'
import type { RenderEnv } from './env'
import { validate as audioVideo } from './grammars/audio-video/claim'
import markdownItFrontmatterPlugin from './grammars/frontmatter'
import { validate as iframe } from './grammars/iframe/claim'
import { validate as figure } from './grammars/image/claim'
import { validate as logo } from './grammars/logo/claim'
import { validate as vimeo } from './grammars/vimeo/claim'
import markdownItFootnote from './parsers/footnotes'
import { markGalleryItems } from './parsers/gallery'

// markdown-it's options for every instance. The renderer adds `highlight`,
// which only its fence rule calls
export const markdownItOptions = {
  html: true,
  xhtmlOut: true,
  breaks: false,
  linkify: false,
}

// The single-line directives, in the order their plugins were registered
export const inlineClaims: readonly InlineClaim[] = [
  { family: 'figure', validate: figure },
  { family: 'audio-video', validate: audioVideo },
  { family: 'vimeo', validate: vimeo },
  { family: 'iframe', validate: iframe },
  { family: 'logo', validate: logo },
]

export interface ParseOptions {
  // What the parse does with the problems the build stops at (see
  // `MarkdownRenderer`'s constructor)
  host: DirectiveHost
  // Called once a document's footnotes are parsed, with their tokens and the
  // env. The build renders the notes page from them
  footnotes: (tokens: MarkdownToken[], env: DocumentEnv) => void
}

export function useParse(
  md: MarkdownIt.MarkdownIt,
  { host, footnotes }: ParseOptions
): void {
  // b-ber-parser-gallery marked gallery items once a gallery's or a
  // spread's tokens were complete, inside every gallery
  const galleryItems = (state: MarkdownIt.StateBlock) => {
    const { isOpen, isClose } = blockSpan('gallery')
    markGalleryItems(md, state.tokens, isOpen, isClose, state.env as RenderEnv)
  }

  // The directive rule takes every directive over from its parser
  // (TASK-174 and TASK-175), at the place in the rule order the first of
  // them had
  directiveRules(md, {
    host,
    afterBlock: { gallery: galleryItems, spread: galleryItems },
    inline: inlineClaims,
  })

  // markdown-it-front-matter calls back with the front matter alone, from
  // inside its block rule. Its rule is wrapped so that the callback is given
  // the env of the parse it is in; nothing is kept once the rule returns
  const frontMatter = markdownItFrontmatterPlugin()
  let parsing: RenderEnv | undefined
  markdownItFrontmatter(
    {
      block: {
        ruler: {
          before: (beforeName, ruleName, rule, options) =>
            md.block.ruler.before(
              beforeName,
              ruleName,
              (state, startLine, endLine, silent) => {
                const outer = parsing
                parsing = state.env as RenderEnv
                try {
                  return rule(state, startLine, endLine, silent)
                } finally {
                  parsing = outer
                }
              },
              options
            ),
        },
      },
    } as MarkdownIt.MarkdownIt,
    (meta) => frontMatter(meta, parsing as RenderEnv)
  )

  md.use(markdownItFootnote, footnotes)
}
