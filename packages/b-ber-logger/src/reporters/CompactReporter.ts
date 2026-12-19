import { performance } from 'node:perf_hooks'
import util from 'node:util'
import {
  composeMessage,
  Formatter,
  formatDuration,
  type Style,
  targetCell,
} from '../format'
import {
  type BuildPlan,
  type DoneEvent,
  LEVEL,
  type LoggerEvents,
  type LogMessage,
  type Reporter,
  type ReporterSource,
  type Tagged,
} from '../types'

type Output = Pick<NodeJS.WriteStream, 'write'> & { columns?: number }
type Write = NodeJS.WriteStream['write']

// The braille "dots" spinner, and the frame rate cli-spinners gives it
const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
const SPINNER_INTERVAL_MS = 80

// Return to the start of the line and clear it
const CLEAR_LINE = '\r\x1b[2K'

// Return to the start of the line, go up `n` lines, and clear from there to
// the end of the screen: erases a block of n + 1 lines with the cursor on its
// last
const clearLines = (n: number): string => `\r\x1b[${n}A\x1b[J`

// Width to assume when the stream does not report one
const DEFAULT_COLUMNS = 80

interface GroupedWarning {
  args: unknown[]
  count: number
  // The targets that raised it, in a build of several
  targets: Set<string>
}

// Where one target of the build is
interface TargetProgress {
  name: string
  // How many steps its build runs, from the plan
  steps: number
  // The step running, and its number
  index: number
  task: string | null
  status: 'pending' | 'running' | 'done' | 'failed'
  start: number
  end: number
}

// A line, as the parts it is made of and each part's style: `fit` drops
// parts from the end to fit the terminal
interface Parts {
  text: string[]
  styles: (Style | undefined)[]
}

// The default output of `bber build`, after the package managers': while the
// build runs, one line that redraws (`⠹ [7/12] render`); when it ends, its
// warnings, each distinct one once with a count, and a line with the result.
// Errors and notices are printed as they happen.
//
// A build of several targets redraws a block instead, a line per target that
// has started (`⠹ epub    [7/12] render`, `✓ web     1.2s`). Errors and
// notices are printed above it with the target that raised them, and a
// warning several targets raise is printed once, with its count and those
// targets. A build of one target prints exactly what it did before targets
// were tagged (TASK-167).
//
// `live: false` is the `plain` reporter, for a stream that is not a terminal
// (a pipe, a CI log). It prints the same, minus the redrawing line or block,
// and never moves the cursor: each target's result line is printed as the
// target finishes.
//
// A command that is not a build (`bber new`, `bber serve`) registers no
// sequence, and gets its messages as they happen, as `lines` prints them.
export class CompactReporter implements Reporter {
  private format: Formatter

  private plan: BuildPlan[] | null = null
  // Each target of the plan, in its order
  private targets = new Map<string, TargetProgress>()
  // The width of the target column, in a build of several
  private width = 0
  // The width of the widest step counter, `[12/13]`, so that the block's
  // steps line up
  private counterWidth = 0
  private runStart = 0

  // A rebuild that registered no sequence (`bber serve`)
  private rebuildTask: string | null = null
  private rebuildStart = 0

  // The warnings held back until the build ends, by their plain message
  private warnings = new Map<string, GroupedWarning>()
  private warningCount = 0

  // How many lines of the redrawing line or block are on the screen
  private drawnLines = 0
  private frame = 0
  private spinner: NodeJS.Timeout | null = null

  // While the line is drawn, the streams' own `write`s, which the reporter
  // replaces (see `capture`), and whether what was last written through them
  // ended mid-line
  private originalWrites = new Map<Output, Write>()
  private midLine = false

  // `streams` are the ones `capture` watches while the line is drawn:
  // stdout and stderr, unless a test gives others
  constructor(
    private source: ReporterSource,
    private live: boolean,
    private output: Output = process.stdout,
    private streams: Output[] = [process.stdout, process.stderr]
  ) {
    this.format = new Formatter(source)
    this.listen('on')
  }

  detach(): void {
    this.listen('off')
    this.stopSpinner()
    this.clear()
    this.release()
  }

  private listen(method: 'on' | 'off'): void {
    const { source } = this
    source[method]('message', this.onMessage)
    source[method]('sequence', this.onSequence)
    source[method]('begin', this.onBegin)
    source[method]('done', this.onDone)
    source[method]('failure', this.onFailure)
    source[method]('exit', this.onExit)
  }

  private get level(): number {
    return this.source.logLevel
  }

  private get building(): boolean {
    return this.plan !== null
  }

  // Whether the build, running or just ended, has several targets
  private get multiFormat(): boolean {
    return this.targets.size > 1
  }

  // The target an event is about. An untagged one is the first target that
  // has not finished, as when targets ran one after another and nothing
  // tagged their events (and as `bber serve`, a test or a script still may)
  private targetOf(target: string | undefined): TargetProgress | undefined {
    if (target !== undefined) return this.targets.get(target)
    for (const progress of this.targets.values())
      if (progress.status === 'pending' || progress.status === 'running')
        return progress
    return undefined
  }

  private get finished(): boolean {
    for (const { status } of this.targets.values())
      if (status === 'pending' || status === 'running') return false
    return true
  }

  // The target's cell between the label and the message, in a build of
  // several targets
  private column(target: string | undefined): string | undefined {
    return this.building && this.multiFormat
      ? targetCell(target, this.width)
      : undefined
  }

  // Output

  // The reporter's own writes, past `capture`
  private write(text: string): void {
    const write = this.originalWrites.get(this.output) ?? this.output.write
    write.call(this.output, text)
  }

  // A line that stays, printed above the redrawing ones
  private print(text: string | undefined): void {
    if (text === undefined || this.level < LEVEL.error) return
    this.clear()
    // Finish a line that something else left open
    if (this.midLine) this.write('\n')
    this.midLine = false
    this.write(`${text}\n`)
    this.draw()
  }

  // What erases what is drawn: one line, or the block
  private erase(): string {
    return this.drawnLines > 1 ? clearLines(this.drawnLines - 1) : CLEAR_LINE
  }

  private clear(): void {
    if (this.drawnLines === 0) return
    this.write(this.erase())
    this.drawnLines = 0
  }

  // Output the reporter does not write still reaches the terminal: a child
  // process's piped through (`zip` and EPUBCheck, by epub-zipper), a library's
  // console.log. Written while the line is drawn it would land on the end of
  // it, and the next redraw would erase it. So while the line is up, every
  // other write to stdout or stderr clears it first, and it is drawn again
  // once that output has ended its line
  private capture(): void {
    if (this.originalWrites.size > 0) return
    for (const stream of this.streams) {
      const original = stream.write
      this.originalWrites.set(stream, original)
      stream.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
        this.clear()
        const result = (original as (...a: unknown[]) => boolean).call(
          stream,
          chunk,
          ...rest
        )
        const text =
          typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString()
        if (text.length > 0) this.midLine = !text.endsWith('\n')
        this.draw()
        return result
      }) as Write
    }
  }

  private release(): void {
    for (const [stream, original] of this.originalWrites)
      stream.write = original
    this.originalWrites.clear()
  }

  // The redrawing line, `⠹ [7/12] render`, or with several targets the block,
  // a line for each that has started
  private draw(): void {
    if (!this.live || !this.building) return
    if (this.level < LEVEL.error || this.midLine) return

    const lines: string[] = []
    if (this.multiFormat) {
      for (const progress of this.targets.values()) {
        if (progress.status === 'pending') continue
        lines.push(
          this.fit(
            progress.status === 'running'
              ? this.stepParts(progress)
              : this.resultParts(progress)
          )
        )
      }
    } else {
      const [progress] = this.targets.values()
      if (progress?.status === 'running') {
        lines.push(this.fit(this.stepParts(progress)))
      }
    }
    if (lines.length === 0) return

    this.capture()
    this.write(`${this.erase()}${lines.join('\n')}`)
    this.drawnLines = lines.length
  }

  // A running target's line: `⠹ [7/12] render`, and with several targets
  // its name after the spinner
  private stepParts(progress: TargetProgress): Parts {
    const total = String(progress.steps)
    const index = String(progress.index).padStart(total.length)
    const counter = `[${index}/${total}]`

    const parts: Parts = {
      text: [SPINNER[this.frame % SPINNER.length]],
      styles: ['green'],
    }
    if (this.multiFormat) {
      parts.text.push(this.nameCell(progress))
      parts.styles.push(undefined)
      parts.text.push(counter.padEnd(this.counterWidth))
    } else {
      parts.text.push(counter)
    }
    parts.styles.push('dim')
    parts.text.push(progress.task ?? '')
    parts.styles.push(undefined)
    return parts
  }

  // A finished target's line, in a build of several: `✓ web     1.2s`,
  // `✗ epub    failed at epub (12/12) after 2.3s`, `- mobi    not built`
  private resultParts(progress: TargetProgress): Parts {
    const name = this.nameCell(progress)
    const time = formatDuration(progress.end - progress.start)

    switch (progress.status) {
      case 'done':
        return { text: ['✓', name, time], styles: ['green', undefined, 'dim'] }
      case 'failed': {
        const at = progress.task
          ? ` at ${progress.task} (${progress.index}/${progress.steps})`
          : ''
        return {
          text: ['✗', name, `failed${at} after ${time}`],
          styles: ['red', undefined, undefined],
        }
      }
      default:
        return { text: ['-', name, 'not built'], styles: ['dim', 'dim', 'dim'] }
    }
  }

  // The target's name and the gutter after it, less the space the parts are
  // joined with
  private nameCell({ name }: TargetProgress): string {
    return targetCell(name, this.width).slice(0, -1)
  }

  // The parts, styled, leaving out from the end what does not fit in the
  // terminal: a line wider than the terminal wraps, and `\r` then returns
  // only to the start of its last row, so the next redraw would leave the
  // rest behind. The first two parts always stay
  private fit({ text, styles }: Parts): string {
    const columns = this.output.columns || DEFAULT_COLUMNS
    const parts = [...text]
    while (parts.length > 2 && parts.join(' ').length >= columns) parts.pop()
    return this.styled({ text: parts, styles })
  }

  private styled({ text, styles }: Parts): string {
    const { decorate } = this.format
    return text
      .map((part, i) => {
        const style = styles[i]
        return style ? decorate(part, style) : part
      })
      .join(' ')
  }

  private startSpinner(): void {
    if (!this.live || this.spinner) return
    this.spinner = setInterval(() => {
      this.frame += 1
      if (this.drawnLines > 0) this.draw()
    }, SPINNER_INTERVAL_MS)
    // Never what keeps the process alive
    this.spinner.unref()
  }

  private stopSpinner(): void {
    if (this.spinner) clearInterval(this.spinner)
    this.spinner = null
  }

  // Events

  private onMessage = ({ kind, args, stack, target }: LogMessage): void => {
    const { format, level } = this
    const column = this.column(target)

    switch (kind) {
      case 'warn':
        if (this.building) {
          this.holdWarning(args, target)
          return
        }
        if (level >= LEVEL.warn)
          this.print(format.line('warn', format.compose(args), column))
        return
      case 'error':
        this.print(format.line('error', format.compose(args), column))
        if (level >= LEVEL.verbose) this.print(format.stackFrames(stack))
        return
      case 'notice':
        this.print(format.line('info', format.compose(args), column))
        return
      case 'info':
        if (level >= LEVEL.verbose)
          this.print(format.line('info', format.compose(args), column))
        return
      default:
        this.print(format.inspect(args[0]))
    }
  }

  private holdWarning(args: unknown[], target: string | undefined): void {
    this.warningCount += 1
    const key = composeMessage(args)
    let held = this.warnings.get(key)
    if (!held) {
      held = { args, count: 0, targets: new Set() }
      this.warnings.set(key, held)
    }
    held.count += 1
    if (target !== undefined) held.targets.add(target)
  }

  private onSequence = (plan: BuildPlan[]): void => {
    this.plan = plan
    this.targets = new Map(
      plan.map(({ name, tasks }) => [
        name,
        {
          name,
          steps: tasks.length,
          index: 0,
          task: null,
          status: 'pending',
          start: 0,
          end: 0,
        },
      ])
    )
    this.width = Math.max(...plan.map(({ name }) => name.length))
    this.counterWidth = Math.max(
      ...plan.map(({ tasks }) => 2 * String(tasks.length).length + 3)
    )
    this.runStart = performance.now()
  }

  private onBegin = ({ task, target }: LoggerEvents['begin'][0]): void => {
    if (!this.building) {
      if (this.rebuildTask === null) this.rebuildStart = performance.now()
      this.rebuildTask = util.format(task)
      return
    }

    const progress = this.targetOf(target)
    if (!progress) return
    if (progress.status === 'done' || progress.status === 'failed') return
    if (progress.status === 'pending') {
      progress.status = 'running'
      progress.start = performance.now()
    }
    progress.index += 1
    progress.task = util.format(task)
    this.startSpinner()
    this.draw()
  }

  private onDone = (data: DoneEvent): void => {
    const now = performance.now()

    // Not a `bber build`: `bber serve` rebuilds this way
    if (!this.building) {
      this.rebuildTask = null
      const name = (data.state as { build?: string })?.build ?? 'project'
      this.result(true, `Built ${name}`, now - this.rebuildStart)
      this.printSummary(data)
      return
    }

    const progress = this.targetOf(data.target)
    if (!progress) return
    if (progress.status === 'done' || progress.status === 'failed') return
    if (progress.status === 'pending') progress.start = now
    progress.status = 'done'
    progress.end = now

    if (this.multiFormat) {
      if (this.live) this.draw()
      else this.print(this.styled(this.resultParts(progress)))
      this.printSummary(data, this.column(progress.name))
    }

    // A failed target ends the build with the CLI's `exit`
    if (!this.finished) return
    if ([...this.targets.values()].some((t) => t.status === 'failed')) return

    const { size } = this.targets
    const what = size > 1 ? `${size} formats` : progress.name
    this.finish(true, `Built ${what}`, now - this.runStart)
    if (!this.multiFormat) this.printSummary(data)
  }

  // An error reported in a target's build is that target's failure: every
  // site that reports one stops (b-ber-logger's AGENTS.md). With one target,
  // `exit` says where the build stopped, as it always has
  private onFailure = (_error: Error, { target }: Tagged): void => {
    if (!this.multiFormat || target === undefined) return
    const progress = this.targets.get(target)
    if (progress?.status !== 'running' && progress?.status !== 'pending') return
    const now = performance.now()
    // Before its first step: creating its context, say
    if (progress.status === 'pending') progress.start = now
    this.fail(progress, now)
  }

  private fail(progress: TargetProgress, now: number): void {
    progress.status = 'failed'
    progress.end = now
    if (this.live) this.draw()
    else this.print(this.styled(this.resultParts(progress)))
  }

  // The CLI is exiting after a failure
  private onExit = ({ code }: { code: number }): void => {
    if (!this.building) {
      this.stopSpinner()
      this.print(this.format.line('error', `exited with code ${code}`))
      return
    }

    const now = performance.now()
    if (this.multiFormat) {
      // What was still running stopped here
      for (const progress of this.targets.values())
        if (progress.status === 'running') this.fail(progress, now)
      this.finishFailed(now)
      return
    }

    // Where it stopped: `render (7/12)`
    const [progress] = this.targets.values()
    let text = 'Build failed'
    if (progress?.task) {
      text += ` at ${progress.task} (${progress.index}/${progress.steps})`
    }
    this.finish(false, text, now - this.runStart, 'after')
  }

  // Ends the build's output: the held warnings, then its result. In a build
  // of several targets on a terminal, the block becomes a line per target
  // above the warnings
  private finish(ok: boolean, text: string, ms: number, when = 'in'): void {
    this.end()
    if (this.live && this.multiFormat) this.printResults('done')
    this.printWarnings()
    this.result(ok, text, ms, when)
    this.warnings.clear()
    this.warningCount = 0
  }

  // `✗ 1 of 4 formats failed (epub) after 2.3s`, after the warnings, the
  // failed targets' lines, and those that never started
  private finishFailed(now: number): void {
    this.end()
    const targets = [...this.targets.values()]
    const failed = targets.filter((t) => t.status === 'failed')

    if (this.live) this.printResults('done')
    this.printWarnings()
    if (this.live) this.printResults('failed')
    this.printResults('pending')

    const names = failed.map((t) => t.name).join(', ')
    const text = `${failed.length} of ${targets.length} formats failed (${names})`
    this.result(false, text, now - this.runStart, 'after')
    this.warnings.clear()
    this.warningCount = 0
  }

  // The build is over: nothing redraws from here
  private end(): void {
    this.plan = null
    this.stopSpinner()
    this.clear()
    this.release()
  }

  private printResults(status: TargetProgress['status']): void {
    for (const progress of this.targets.values())
      if (progress.status === status)
        this.print(this.styled(this.resultParts(progress)))
  }

  private printWarnings(): void {
    if (this.level < LEVEL.warn) return
    const { format } = this
    const order = [...this.targets.keys()]
    for (const { args, count, targets } of this.warnings.values()) {
      const [first, ...rest] = format
        .line('warn', format.compose(args))
        .split('\n')
      // On the first line, where a multi-line warning would bury it
      const notes: string[] = []
      if (count > 1) notes.push(`×${count}`)
      if (this.multiFormat && targets.size > 0) {
        const names = order.filter((name) => targets.has(name))
        notes.push(`(${names.join(', ')})`)
      }
      const suffix = notes.length
        ? ` ${format.decorate(notes.join(' '), 'dim')}`
        : ''
      this.print([`${first}${suffix}`, ...rest].join('\n'))
    }
  }

  // `✓ Built web in 4.2s · 2 warnings`, or `✗ Build failed at … after 1.5s`
  private result(ok: boolean, text: string, ms: number, when = 'in'): void {
    const { decorate } = this.format
    const glyph = ok ? decorate('✓', 'green') : decorate('✗', 'red')
    let line = `${glyph} ${text} ${when} ${formatDuration(ms)}`

    if (this.warningCount > 0 && this.level >= LEVEL.warn) {
      const noun = this.warningCount > 1 ? 'warnings' : 'warning'
      line += decorate(` · ${this.warningCount} ${noun}`, 'yellow')
    }
    this.print(line)
  }

  private printSummary(data: DoneEvent, column?: string): void {
    if (!this.source.summary) return
    for (const line of this.format.summary(data, column)) this.print(line)
  }
}
