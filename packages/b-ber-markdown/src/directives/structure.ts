// The structure pass: a core rule that runs straight after the block parse.
//
// It reads every directive line in the document, from three places:
// - the tokens of the lines the directive rule claimed;
// - the lines a single-line directive took as its caption;
// - the lines markdown-it left as paragraph text.
//
// It reports what it finds to `env.diagnostics`, and gives each directive
// its node. The blocks are already paired: the directive rule closes each
// one where TASK-161's "Blocks, nesting and `exit`" closes it, and its
// `directive_close` says how (`closedBy`) and carries the `exit` line. An
// `exit` that closes nothing is a `directive_exit` of its own. So this pass
// reports the nesting it reads from the tokens, and moves, adds and retypes
// none of them. Until TASK-190 it rewrote the rule's tokens into pairs.

import type MarkdownIt from 'markdown-it'
import { checkLine, type LineSource, label } from './diagnostics'
import { INLINE, OWNED, STRUCTURAL } from './registry'
import {
  CLOSE,
  type CloseMeta,
  EXIT_MARK,
  INLINE_TOKEN,
  LINE_INVALID,
  OPEN,
} from './rule'
import { type DirectiveLine, fenceOffset, readDirectiveLine } from './syntax'
import type { Diagnostic, DirectiveEnv, DirectiveNode } from './types'

export type { ClosedBy } from './rule'

const kindOf = (token: MarkdownIt.Token | null): string => {
  if (!token) return 'the file'
  const line = token.map ? ` at line ${token.map[0] + 1}` : ''
  const type = token.type.replace(/_open$/, '')
  const names: Record<string, string> = {
    list_item: 'list item',
    blockquote: 'blockquote',
    footnote_reference: 'footnote',
  }
  return `the ${names[type] ?? type}${line}`
}

const lineStarts = (src: string): number[] => {
  const starts = [0]
  for (let i = src.indexOf('\n'); i !== -1; i = src.indexOf('\n', i + 1))
    starts.push(i + 1)
  return starts
}

// The list `a`, `b` and `c`, as messages write it
const list = (names: string[]): string =>
  names.length === 1
    ? names[0]
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

// A token the pass has seen open and not yet closed: a block, with its line,
// or a Markdown container (`line` null)
interface Open {
  token: MarkdownIt.Token
  line: DirectiveLine | null
}

export function structure(state: MarkdownIt.StateCore): void {
  const { src, tokens } = state
  const env = (state.env ?? {}) as DirectiveEnv
  const file = env.file ?? ''
  const starts = lineStarts(src)
  const lineEnd = (line: number): number =>
    line + 1 < starts.length ? starts[line + 1] - 1 : src.length

  const found: Diagnostic[] = []
  const report = (d: Diagnostic) => found.push(d)

  // Diagnostics already reported for a span, so a line read twice (the exit
  // of a crossed block and of the block it names) is reported once
  const reported = new Set<number>()
  const read = (
    fenceStart: number,
    line: number,
    source: LineSource
  ): DirectiveLine | null => {
    const directive = readDirectiveLine(src, fenceStart, lineEnd(line))
    if (!directive || reported.has(fenceStart)) return directive
    reported.add(fenceStart)
    for (const d of checkLine(src, directive, file, source)) report(d)
    return directive
  }

  // The line a rule token was claimed from: its fence, after the
  // container's indentation, is the line's end less what the rule captured
  const readToken = (token: MarkdownIt.Token): DirectiveLine | null => {
    if (!token.map) return null
    const line = token.map[0]
    return read(
      lineEnd(line) - token.info.length - token.markup.length,
      line,
      'directive'
    )
  }

  // The first opener of each block id, and each single-line directive's id
  const blockIds = new Map<string, DirectiveLine>()
  const inlineIds = new Map<string, DirectiveLine>()

  const stack: Open[] = []
  // The innermost open block, or the innermost Markdown container
  const innermost = (block: boolean): Open | undefined => {
    for (let i = stack.length - 1; i >= 0; i--)
      if ((stack[i].line !== null) === block) return stack[i]
    return undefined
  }
  // Blocks closed by an `exit` that named a block outside them, innermost
  // first, until the named block's own close
  let crossed: DirectiveLine[] = []

  const openBlock = (line: DirectiveLine, token: MarkdownIt.Token): void => {
    const first = blockIds.get(line.id)
    if (first && STRUCTURAL.has(line.name) && line.idSpan) {
      report({
        code: 'duplicate-id',
        severity: 'error',
        message: `The id \`${line.id}\` is already used`,
        file,
        span: line.idSpan,
        notes: [
          {
            message: `\`${label(first)}\` uses it first`,
            span: first.idSpan ?? first.span,
          },
        ],
      })
    }
    if (!first) blockIds.set(line.id, line)

    if (!OWNED.has(line.name)) return
    const attrs: Record<string, string> = {}
    for (const a of line.attributes) attrs[a.key] = a.value
    const node: DirectiveNode = {
      type: 'directive',
      name: line.name,
      id: line.id,
      inline: false,
      attrs,
      position: line.span,
      children: [],
      info: token.info,
      line: token.map ? token.map[0] : 0,
    }
    token.meta = { ...token.meta, directive: node }
  }

  const closeBlock = (token: MarkdownIt.Token, open: Open): void => {
    const { closedBy } = token.meta as unknown as CloseMeta
    const { line } = open
    if (!line) return
    // The same node on both tokens of the pair
    token.meta = {
      ...token.meta,
      directive: (open.token.meta as { directive?: DirectiveNode }).directive,
    }

    if (closedBy === 'end') {
      // The Markdown container the block was open in
      const container = innermost(false)?.token ?? null
      report({
        code: 'unclosed-block',
        severity: 'warning',
        message: `\`${label(line)}\` is never closed; it ends at the end of ${kindOf(container)}`,
        file,
        span: line.span,
        notes: [{ message: `Add \`::: exit:${line.id}\`` }],
      })
      return
    }

    const exit = readToken(token)
    if (closedBy === 'crossed-exit') {
      crossed.push(line)
      return
    }
    if (crossed.length && exit) {
      const inner = crossed.reverse()
      const names = inner.map((b) => `\`${label(b)}\``)
      report({
        code: 'crossed-exit',
        severity: 'warning',
        message: `\`${label(exit)}\` also closes ${list(names)}, which ${
          inner.length === 1 ? 'is' : 'are'
        } still open inside \`${label(line)}\``,
        file,
        span: exit.span,
        notes: inner.map((b) => ({
          message: `\`${label(b)}\` opens here; add \`::: exit:${b.id}\``,
          span: b.span,
        })),
      })
    }
    crossed = []
  }

  const unmatchedNote = (id: string) => {
    const inline = inlineIds.get(id)
    if (inline) {
      return {
        message: `\`${label(inline)}\` is a single-line directive and has no exit`,
        span: inline.span,
      }
    }
    const open = innermost(true)?.line
    if (open)
      return { message: `\`${label(open)}\` is open here`, span: open.span }
    return { message: 'No block is open' }
  }

  const unmatchedExit = (token: MarkdownIt.Token): void => {
    const line = readToken(token)
    if (!line?.id) return
    report({
      code: 'unmatched-exit',
      severity: 'warning',
      message: `\`${label(line)}\` matches no open block`,
      file,
      span: line.span,
      notes: [unmatchedNote(line.id)],
    })
  }

  // Lines markdown-it left as text, in a paragraph or a setext heading
  const visitText = (inline: MarkdownIt.Token): void => {
    if (!inline.map) return
    const [first] = inline.map
    inline.content.split('\n').forEach((text, k) => {
      const offset = fenceOffset(text)
      if (offset === -1) return
      const line = first + k
      const raw = src.slice(starts[line], lineEnd(line)).trimEnd()
      const rest = text.slice(offset).trimEnd()
      read(starts[line] + raw.length - rest.length, line, 'text')
    })
  }

  const noteInline = (line: DirectiveLine | null): void => {
    if (line?.id && INLINE.has(line.name) && !inlineIds.has(line.id))
      inlineIds.set(line.id, line)
  }

  // Lines a single-line directive took as its caption. The caption scan
  // stops at a `:::` line, so none is a directive line today
  const visitCaption = (token: MarkdownIt.Token): void => {
    const { caption } = token.meta as { caption?: string }
    if (typeof caption !== 'string' || !token.map) return
    for (let line = token.map[0] + 1; line <= token.map[1]; line++) {
      const text = src.slice(starts[line], lineEnd(line))
      const offset = fenceOffset(text)
      if (offset === -1) continue
      noteInline(read(starts[line] + offset, line, 'directive'))
    }
  }

  // A single-line directive's own line. It becomes a node when the line is
  // one by the spec: the old grammars also claim lines that are not
  // (`::: junk figure:f`, TASK-161 bug 12). The rule claims every block
  // opener and `exit` with an id before asking the single-line grammars, so
  // this line is neither
  const visitInline = (token: MarkdownIt.Token): void => {
    const directive = readToken(token)
    noteInline(directive)
    if (directive?.id && INLINE.has(directive.name)) {
      const attrs: Record<string, string> = {}
      for (const a of directive.attributes) attrs[a.key] = a.value
      const { caption } = token.meta as { caption?: string }
      const node: DirectiveNode = {
        type: 'directive',
        name: directive.name,
        id: directive.id,
        inline: true,
        attrs,
        position: directive.span,
        children: [],
        info: token.info,
        line: token.map ? token.map[0] : 0,
        ...(caption === undefined ? {} : { caption }),
      }
      token.meta = { ...token.meta, directive: node }
    }
    visitCaption(token)
  }

  tokens.forEach((token, i) => {
    if (token.type === OPEN) {
      // The rule claimed the line as a block opener with an id, so it reads
      // as one
      const line = readToken(token) as DirectiveLine
      openBlock(line, token)
      stack.push({ token, line })
      return
    }
    if (token.nesting === 1) {
      stack.push({ token, line: null })
      return
    }
    if (token.type === CLOSE) {
      closeBlock(token, stack.pop() as Open)
      return
    }
    if (token.nesting === -1) {
      stack.pop()
      return
    }
    if (token.type === EXIT_MARK) {
      unmatchedExit(token)
      return
    }
    if (token.type === INLINE_TOKEN) {
      visitInline(token)
      return
    }
    if (token.type === LINE_INVALID) {
      readToken(token)
      return
    }
    if (token.type === 'inline' && i > 0) {
      const parent = tokens[i - 1]
      if (
        parent.type === 'paragraph_open' ||
        (parent.type === 'heading_open' && /^[-=]/.test(parent.markup))
      )
        visitText(token)
    }
  })

  // Source order, so that one run reads like the file
  found.sort((a, b) => a.span.start - b.span.start)
  env.diagnostics ??= []
  env.diagnostics.push(...found)
}
