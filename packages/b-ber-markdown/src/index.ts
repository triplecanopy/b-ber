import {
  type DocumentEnv,
  type DocumentInput,
  type DocumentResult,
  nestedEnv,
} from '@canopycanopycanopy/b-ber-lib'
import hljs from 'highlight.js'
import MarkdownIt from 'markdown-it'
import type { Diagnostic, DirectiveHost } from './directives'
import { treeRender } from './directives/render'
import { emptyResult, type RenderEnv, withDefaults } from './env'
import markdownItAudioVideo from './grammars/audio-video'
import markdownItDialogue from './grammars/dialogue'
import markdownItFootnotePlugin from './grammars/footnotes'
import markdownItGallery from './grammars/gallery'
import markdownItIframe from './grammars/iframe'
import markdownItImage from './grammars/image'
import markdownItLogo from './grammars/logo'
import { resolve as resolveMedia } from './grammars/media'
import markdownItPullquote from './grammars/pullquote'
import markdownItSection from './grammars/section'
import markdownItSpread from './grammars/spread'
import markdownItVimeo from './grammars/vimeo'
import { legacyHost } from './legacy-host'
import { inlineClaims, markdownItOptions, useParse } from './parser'

export { createFootnoteNumbering, type RenderEnv } from './env'

const LINE_BREAK = '\n'
const SPACE = ' '

// A document's XHTML, and everything rendering it collected for the build
export interface RenderedDocument extends DocumentResult {
  html: string
  diagnostics: Diagnostic[]
}

// Each single-line directive's grammar, by the family its claim names
const INLINE_GRAMMARS = {
  figure: markdownItImage,
  'audio-video': markdownItAudioVideo,
  vimeo: markdownItVimeo,
  iframe: markdownItIframe,
  logo: markdownItLogo,
}

export class MarkdownRenderer {
  markdownIt: MarkdownIt.MarkdownIt

  // What the parse does with the problems the build stops at. The build's
  // host (`legacyHost`) throws them, as the build always has; the parse
  // entry (`src/parse.ts`) passes `pureHost`, which leaves them as
  // diagnostics
  constructor(host: DirectiveHost = legacyHost()) {
    // Instance of MarkdownIt class
    this.markdownIt = new MarkdownIt({
      ...markdownItOptions,

      // Syntax highlighting using highlight.js
      highlight: (str: string, lang: string): string => {
        if (lang && hljs.getLanguage(lang)) {
          try {
            return hljs.highlight(str, { language: lang }).value
          } catch (_) {
            // noop
          }
        }

        return ''
      },
    })

    // A caption is rendered with the env of a nested render, which shares the
    // document and what it collects
    const reference = {
      instance: {
        renderInline: (src: string, env: DocumentEnv) =>
          this.markdownIt.renderInline(src, nestedEnv(env)),
      },
    }

    // The parse, as the parse entry has it, with the notes page rendered from
    // each document's footnotes (./parser.ts)
    useParse(this.markdownIt, {
      host,
      footnotes: markdownItFootnotePlugin(this),
    })

    // Each single-line directive renders with its grammar, claimed as the
    // parse claims it
    const inline = inlineClaims.map((claim) => ({
      ...claim,
      render: INLINE_GRAMMARS[claim.family].renderer(reference).render,
    }))

    const section = markdownItSection.renderer()
    const pullquote = markdownItPullquote.renderer(reference)

    // Every directive renders with its grammar, from the tree
    treeRender(this.markdownIt, {
      blocks: {
        section: section.render,
        pullquote: pullquote.render,
        dialogue: markdownItDialogue.renderer({}).render,
        gallery: markdownItGallery.renderer({}).render,
        spread: markdownItSpread.renderer().render,
      },
      inline,
      // A `media` line is resolved for the target being built when it
      // renders. It used to be spliced into the Markdown before the parse
      media: (type, id, env: RenderEnv) =>
        resolveMedia({
          type,
          id,
          build: env.document.target.name,
          media: env.document.media,
        }),
      nested: (env: RenderEnv) => nestedEnv(env),
    })
  }

  template(meta: string, fileName: string): string {
    const str = meta
      .split(LINE_BREAK)
      .map((value) => `${SPACE.repeat(2)}${value}`)
      .join(LINE_BREAK)

    return `-${LINE_BREAK}${SPACE.repeat(2)}fileName: ${fileName}${LINE_BREAK}${str}${LINE_BREAK}`
  }

  // Transforms a markdown file to XHTML. What the grammars collect is added
  // to `env.result`, and problems with the directives to `env.diagnostics`;
  // what the build throws and prints is unchanged. A document the env does
  // not give is taken from `defaultDocument`
  render(
    fileName: string,
    data: string,
    env: Partial<RenderEnv> & { document?: Partial<DocumentInput> } = {}
  ): string {
    return this.markdownIt.render(data, withDefaults(fileName, env))
  }

  // Parses a markdown file as `render` does, without rendering it, and
  // returns the env: the diagnostics, the tree, and what the parse collected
  parse(
    fileName: string,
    data: string,
    env: Partial<RenderEnv> & { document?: Partial<DocumentInput> } = {}
  ): RenderEnv {
    const parsed = withDefaults(fileName, env)
    this.markdownIt.parse(data, parsed)
    return parsed
  }

  // Renders one document of a build, and returns its XHTML with what it
  // collected: figures, footnotes, guide items, front matter, remote assets
  // and diagnostics. Nothing is kept between documents but what `document`
  // carries, the book's footnote numbering
  renderDocument(document: DocumentInput, source: string): RenderedDocument {
    const env: RenderEnv = {
      document,
      result: emptyResult(),
      diagnostics: [],
    }
    const html = this.render(document.fileName, source, env)
    return { html, ...env.result, diagnostics: env.diagnostics ?? [] }
  }
}

const markdownRenderer = new MarkdownRenderer()
export default markdownRenderer
