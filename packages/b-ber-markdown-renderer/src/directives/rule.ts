// The directive block rule. It claims the lines that b-ber-parser-section
// claimed for b-ber-grammar-section, -pullquote, -dialogue, -gallery and
// -spread: a structural opener (`::: chapter:a`), a `pullquote`,
// `blockquote`, `dialogue`, `gallery` or `spread` opener, or an `exit`
// (registry.ts's families). Each token records which family claimed
// it, which decides how it renders.
//
// A block is a real open/close pair (TASK-190). The opener tokenizes the
// lines after it until markdown-it's tokenizer reaches the block's `exit`,
// and closes there; a block with no `exit` closes where its Markdown
// container ends (the file, a blockquote, a list item, a footnote). An
// `exit` closes the block it names and any blocks still open inside it
// (`crossed-exit`), and an `exit` that names no block open in its Markdown
// container closes nothing (TASK-161's "Blocks, nesting and `exit`"). So the
// tokens are balanced as the rule makes them, and the structure pass
// (structure.ts) only reads them.
//
// The exit is found by the tokenizer, not by scanning the text: a line that
// reads `::: exit:a` inside fenced code, an HTML block or a nested list is not
// an exit, and the tokenizer is what knows.
//
// Silent mode only answers whether the line is a directive line; nothing is
// recorded. That is what fixes the false `Duplicate [id]` after a paragraph.

import type MarkdownIt from 'markdown-it'
import {
  type BlockFamily,
  CLAIM_RE,
  DIALOGUE_CLAIM_RE,
  EXIT,
  type Family,
  GALLERY_CLAIM_RE,
  type InlineFamily,
  PULLQUOTE_CLAIM_RE,
  SPREAD_CLAIM_RE,
} from './registry'
import { markSpeakers } from './speakers'
import type { DirectiveEnv, DirectiveHost } from './types'

// A block's open and close
export const OPEN = 'directive_open'
export const CLOSE = 'directive_close'
// An `exit` that closes nothing. An exit that closes a block is that block's
// `directive_close`, which carries its line
export const EXIT_MARK = 'directive_exit'
// A claimed line that opens nothing: an opener or exit without an id
export const LINE_INVALID = 'directive_line'
// A single-line directive, with its caption if it has one
export const INLINE_TOKEN = 'directive_inline'

// How a block closed: at its own `exit`, at an outer block's `exit` that
// crossed it, or at the end of its Markdown container
export type ClosedBy = 'exit' | 'crossed-exit' | 'end'

// What a `directive_close` carries
export interface CloseMeta {
  family: BlockFamily
  closedBy: ClosedBy
}

// How a single-line directive's grammar claims its lines: b-ber-parser-figure
// asked the grammar's `validate`, which may throw. `line` is 1-based, and is
// the line markdown-it's block state is at, as that parser passed it. `env` is
// the render's
export interface InlineClaim {
  family: InlineFamily
  validate(params: string, line: number, env: DirectiveEnv): unknown
}

const COLON = 0x3a
const MIN_FENCE = 3

// Which family claims `params`, as the old plugins decided in turn
const claim = (
  params: string
): { family: BlockFamily; name: string; id: string | undefined } | null => {
  const section = params.trim().match(CLAIM_RE)
  if (section) {
    const [, name, id] = section
    return { family: 'section', name, id }
  }
  const pullquote = params.trim().match(PULLQUOTE_CLAIM_RE)
  if (pullquote) {
    const [, name, id] = pullquote
    return { family: 'pullquote', name, id }
  }
  for (const [family, re] of [
    ['dialogue', DIALOGUE_CLAIM_RE],
    ['gallery', GALLERY_CLAIM_RE],
    ['spread', SPREAD_CLAIM_RE],
  ] as const) {
    const match = params.trim().match(re)
    if (match) {
      const [, name, id] = match
      return { family, name, id }
    }
  }
  return null
}

// The tag each block family's old parser gave its tokens
const TAG: Record<BlockFamily, string> = {
  section: 'section',
  pullquote: 'section',
  dialogue: 'div',
  gallery: 'div',
  spread: 'div',
}

// Work a family's old parser did once a block's tokens were complete, which
// needs more than the parse has (b-ber-parser-gallery's items read the
// document's media files from the env)
export type AfterBlock = Partial<
  Record<Family, (state: MarkdownIt.StateBlock) => void>
>

// What a family test reads of a token, so that it takes b-ber-lib's token
// type as well as markdown-it's
export interface TokenLike {
  type: string
  meta?: unknown
}

export const isFamily =
  (type: string, family: Family) =>
  (token: TokenLike): boolean =>
    token.type === type &&
    (token.meta as { family?: Family } | null)?.family === family

// Where a block of `family` is, for the passes that mark lines inside one
// (speaker lines, gallery items) while the parse is still running: from its
// open token to its close. The passes keep one flag, so a block of the same
// family nested in another ends the outer one's span too, as it always has.
//
// The tests are called in token order, `isOpen` before `isClose` for each
// token, as both passes call them
export function blockSpan(family: Family): {
  isOpen: (token: TokenLike) => boolean
  isClose: (token: TokenLike) => boolean
} {
  return { isOpen: isFamily(OPEN, family), isClose: isFamily(CLOSE, family) }
}

// A block whose opener is tokenizing its lines
interface OpenBlock {
  id: string
  // `state.level` inside the block. An exit tokenized at this level is
  // directly inside the block, not in a list or a blockquote inside it
  level: number
  // The end of the range the opener tokenizes, which every block nested
  // directly in it tokenizes to as well
  endLine: number
  // Set when an exit closes the block: the exit's line, and how
  closed?: {
    line: number
    by: Exclude<ClosedBy, 'end'>
    markup: string
    info: string
  }
}

// The blocks being tokenized, innermost last, for each parse. Nested
// renders (a caption) parse with a state of their own
const openBlocks = new WeakMap<MarkdownIt.StateBlock, OpenBlock[]>()

// The blocks an exit tokenized now can close, innermost first: the innermost
// open block if the exit is directly inside it, then each block that directly
// holds the one before. A list item or a blockquote in between is a Markdown
// container of its own, whose exits close only the blocks opened inside it
const closable = (
  blocks: OpenBlock[],
  level: number,
  endLine: number
): OpenBlock[] => {
  const out: OpenBlock[] = []
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i]
    if (block.level !== level - out.length || block.endLine !== endLine) break
    out.push(block)
  }
  return out
}

// `media` lines, as grammar-media's pre-pass matched them
const MEDIA_RE = /^media(?:-inline)?$/

const CAPTION_MARKER_LENGTH = 2

// b-ber-parser-figure's caption scan. A caption is the lines from the next
// line starting `::` to the line after it starting `::`, both at the
// container's column 0; a line starting with one `:` is skipped over, and any
// other line ends the search. A `:::` line is never part of a caption: the
// old scan took it as one, so consecutive single-line directives swallowed
// each other (TASK-161 bug 11). Returns the caption's source and the line
// after the closing `::`
function scanCaption(
  state: MarkdownIt.StateBlock,
  startLine: number,
  endLine: number
): { caption: string | undefined; mapEnd: number; next: number } {
  const { src } = state
  let nextLine = startLine
  let captionStart: number | undefined
  let captionEnd: number | undefined
  let captionEndMark: number | undefined

  for (;;) {
    nextLine += 1
    if (nextLine >= endLine) break
    // The line's first character, ignoring the container's indentation
    // (bMarks, not bMarks + tShift)
    if (src[state.bMarks[nextLine]].charCodeAt(0) !== COLON) break

    const at = state.bMarks[nextLine]
    if (src.charCodeAt(at + 2) === COLON) break
    if (src.charCodeAt(at) === COLON && src.charCodeAt(at + 1) === COLON) {
      if (captionStart === undefined) {
        captionStart = at + CAPTION_MARKER_LENGTH
      } else {
        captionEnd = at
        captionEndMark = at
        break
      }
    }
  }

  if (captionStart && captionEnd) {
    return {
      caption: src.slice(captionStart, captionEnd),
      mapEnd: nextLine,
      next: state.bMarks.indexOf(captionEndMark as number) + 1,
    }
  }
  return { caption: undefined, mapEnd: startLine + 1, next: startLine + 1 }
}

export const createRule =
  (
    host: DirectiveHost,
    afterBlock: AfterBlock = {},
    inline: readonly InlineClaim[] = []
  ) =>
  (
    state: MarkdownIt.StateBlock,
    startLine: number,
    endLine: number,
    silent: boolean
  ): boolean => {
    const start = state.bMarks[startLine] + state.tShift[startLine]
    const max = state.eMarks[startLine]
    const { src } = state

    if (src.charCodeAt(start) !== COLON) return false

    let pos = start + 1
    while (pos < max && src.charCodeAt(pos) === COLON) pos++
    if (pos - start < MIN_FENCE) return false

    const markup = src.slice(start, pos)
    const params = src.slice(pos, max)
    const env = state.env as DirectiveEnv
    const claimed = claim(params)

    // What `media` and `media-inline` become, and its caption, depend on the
    // target, and are resolved when they render. A caption written under the
    // line is taken here, as for any single-line directive, with its source:
    // books write one for the targets whose media.yml entry has none
    const [mediaType, mediaId] = params.trim().split(':')
    if (!claimed && MEDIA_RE.test(mediaType)) {
      if (silent) return true
      const { caption, mapEnd, next } = scanCaption(state, startLine, endLine)
      const token = state.push(INLINE_TOKEN, 'div', 0)
      token.meta = {
        family: 'media',
        mediaType,
        mediaId,
        caption,
        // The caption's lines as written, from its `::` to the closing one
        ...(caption === undefined
          ? {}
          : {
              captionSource: src.slice(
                state.bMarks[startLine + 1],
                state.eMarks[mapEnd]
              ),
            }),
      }
      token.markup = markup
      token.info = params
      token.block = true
      token.map = [startLine, mapEnd]
      state.line = next
      return true
    }

    if (!claimed) {
      const single = inline.find((c) => c.validate(params, state.line + 1, env))
      if (!single) return false
      if (silent) return true

      const { caption, mapEnd, next } = scanCaption(state, startLine, endLine)
      const token = state.push(INLINE_TOKEN, 'div', 0)
      token.meta = { family: single.family, caption }
      token.markup = markup
      token.info = params
      token.block = true
      token.map = [startLine, mapEnd]
      state.line = next
      return true
    }

    const { family, name, id } = claimed
    const lineNumber = startLine + 1

    if (id === undefined) {
      // Today this throws, even from silent mode. Answering yes here lets the
      // non-silent call that follows report it at the same line
      if (silent) return true
      host.missingId(name, lineNumber, env)
      const token = state.push(LINE_INVALID, '', 0)
      token.meta = { family }
      token.markup = markup
      token.info = params
      token.block = true
      token.map = [startLine, startLine + 1]
      state.line = startLine + 1
      return true
    }

    if (silent) return true

    const blocks = openBlocks.get(state) ?? []
    openBlocks.set(state, blocks)

    if (name === EXIT) {
      const candidates = closable(blocks, state.level, endLine)
      const k = candidates.findIndex((b) => b.id === id)
      if (k === -1) {
        // It closes nothing, and renders nothing. The structure pass reports
        // it
        const token = state.push(EXIT_MARK, '', 0)
        token.meta = { family }
        token.markup = markup
        token.info = params
        token.block = true
        token.map = [startLine, startLine + 1]
        state.line = startLine + 1
        return true
      }
      candidates.slice(0, k + 1).forEach((block, i) => {
        block.closed = {
          line: startLine,
          by: i === k ? 'exit' : 'crossed-exit',
          markup,
          info: params,
        }
      })
      // Ends the tokenizer's loop for the innermost block. Its opener
      // continues after this line
      state.line = endLine
      return true
    }

    host.opened(id, name, lineNumber, env)

    const oldParent = state.parentType
    const oldLineMax = state.lineMax
    // markdown-it's own container rule sets these; nothing in markdown-it
    // reads 'container', but plugins may
    state.parentType = 'container' as typeof state.parentType
    state.lineMax = endLine

    const open = state.push(OPEN, TAG[family], 1)
    open.meta = { family }
    open.markup = markup
    open.info = params
    open.block = true

    const block: OpenBlock = { id, level: state.level, endLine }
    blocks.push(block)
    state.md.block.tokenize(state, startLine + 1, endLine)
    blocks.pop()

    // Without an exit, the tokenizer stops where the enclosing container
    // ends: at the end of the range, or, in a list item or a footnote, where
    // the indentation drops. When the opener is the range's last line the
    // tokenizer does not move
    const { closed } = block
    const end = closed ? closed.line + 1 : Math.max(state.line, startLine + 1)
    open.map = [startLine, end]

    const close = state.push(CLOSE, TAG[family], -1)
    close.meta = {
      family,
      closedBy: closed?.by ?? 'end',
    } satisfies CloseMeta
    close.block = true
    if (closed) {
      close.markup = closed.markup
      close.info = closed.info
      close.map = [closed.line, closed.line + 1]
    }

    state.parentType = oldParent
    state.lineMax = oldLineMax
    // An exit that crossed this block closes the block it named as well,
    // whose tokenizer loop is the one this rule was called from
    state.line = blocks.at(-1)?.closed ? endLine : end

    if (family === 'dialogue') {
      const { isOpen, isClose } = blockSpan('dialogue')
      markSpeakers(state.tokens, isOpen, isClose)
    }
    afterBlock[family]?.(state)
    return true
  }
