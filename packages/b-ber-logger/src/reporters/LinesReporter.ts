import { Formatter, targetCell } from '../format'
import {
  type BuildPlan,
  type DoneEvent,
  LEVEL,
  type LoggerEvents,
  type LogMessage,
  type Reporter,
  type ReporterSource,
} from '../types'

type Output = Pick<NodeJS.WriteStream, 'write'>

// A line per message, as the logger has always printed: `[timestamp] b-ber
// LABEL message`. From log level 3 a line per finished task, and from 4 stack
// traces. The CLI uses it for `--verbose`, `--debug` and `--log-level` 3 and
// up; it is also the default, for anything that drives a build without the
// CLI (a test, a script).
//
// While a build of several targets runs, every line has a target column
// after the label (`info  epub    sass done (177ms)`), blank for what is
// logged outside any target's build. A build of one target has none
export class LinesReporter implements Reporter {
  private format: Formatter

  // The targets of a build of several that have not finished, in the order
  // of the plan, and the width of the column their names go in
  private pending: string[] = []
  private width = 0

  constructor(
    private source: ReporterSource,
    private output: Output = process.stdout
  ) {
    this.format = new Formatter(source)
    this.listen('on')
  }

  detach(): void {
    this.listen('off')
  }

  private listen(method: 'on' | 'off'): void {
    const { source } = this
    source[method]('message', this.onMessage)
    source[method]('sequence', this.onSequence)
    source[method]('end', this.onEnd)
    source[method]('done', this.onDone)
    source[method]('exit', this.onExit)
  }

  private get level(): number {
    return this.source.logLevel
  }

  private write(text: string | undefined): void {
    if (text !== undefined) this.output.write(`${text}\n`)
  }

  // The target's cell, while a build of several targets runs
  private column(target: string | undefined): string | undefined {
    return this.width > 0 ? targetCell(target, this.width) : undefined
  }

  private onMessage = ({ kind, args, stack, target }: LogMessage): void => {
    const { format, level } = this
    const column = this.column(target)

    switch (kind) {
      case 'error':
      case 'warn':
        if (level < LEVEL[kind]) return
        this.write(format.line(kind, format.compose(args), column))
        if (level >= LEVEL.verbose) this.write(format.stackFrames(stack))
        return
      case 'notice':
        if (level >= LEVEL.error)
          this.write(format.line('info', format.compose(args), column))
        return
      case 'info':
        if (level < LEVEL.verbose) return
        this.write(format.line('info', format.compose(args), column))
        if (level >= LEVEL.debug) this.write(format.stackFrames(stack))
        return
      default:
        this.write(format.inspect(args[0]))
    }
  }

  private onSequence = (plan: BuildPlan[]): void => {
    const several = plan.length > 1
    this.pending = several ? plan.map(({ name }) => name) : []
    this.width = several ? Math.max(...this.pending.map((n) => n.length)) : 0

    if (this.level < LEVEL.error) return
    const count = plan.reduce((n, build) => n + build.tasks.length, 0)
    const noun = count > 1 ? 'tasks' : 'task'
    this.write(
      this.format.line(
        'info',
        `Preparing to run ${count} ${noun}`,
        this.column(undefined)
      )
    )
  }

  private onEnd = ({
    task,
    taskTime,
    target,
  }: LoggerEvents['end'][0]): void => {
    if (this.level < LEVEL.info) return
    const { format } = this
    this.write(
      format.line(
        'info',
        `${format.decorate(task)} done (${taskTime.totalMs})`,
        this.column(target)
      )
    )
  }

  private onDone = (data: DoneEvent): void => {
    const column = this.column(data.target)
    this.finished(data.target)

    if (this.level < LEVEL.error) return
    const { format } = this
    this.write(
      format.line('info', format.decorate('Build succeeded', 'green'), column)
    )
    if (this.source.summary)
      for (const line of format.summary(data, column)) this.write(line)
  }

  // The column goes once every target has finished. An untagged `done` is
  // the next target's, as when targets ran one after another
  private finished(target: string | undefined): void {
    const index = target === undefined ? 0 : this.pending.indexOf(target)
    if (index >= 0) this.pending.splice(index, 1)
    if (this.pending.length === 0) this.width = 0
  }

  private onExit = ({ code }: { code: number }): void => {
    const column = this.column(undefined)
    this.pending = []
    this.width = 0

    if (this.level < LEVEL.error) return
    this.write(this.format.line('error', `exited with code ${code}`, column))
  }
}
