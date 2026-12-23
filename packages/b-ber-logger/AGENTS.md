# AGENTS.md — b-ber-logger

## What This Is

`b-ber-logger` is the logging utility for the b-ber build pipeline. It exports
one `Logger` instance (`log`) that every other package imports instead of using
`console.log`. It records the warnings and errors it reports, emits every
message and the build's progress as events, and times the build's tasks. It
does not write: a **reporter** listens to the events and draws them (see
"Reporters" below). Each error it reports is also emitted as a `failure` event.

It does not exit the process and does not read the command line. Both belong to
`b-ber-cli` (see "Errors and exiting" and "Configuration" below).

## Key Files

| File            | Purpose                                                                    |
| --------------- | -------------------------------------------------------------------------- |
| `src/index.ts`  | Creates and default-exports the shared instance; its only export            |
| `src/Logger.ts` | The `Logger` class: recording, error reporting, events, the active reporter |
| `src/types.ts`  | `LEVEL`, the events (`LoggerEvents`), options and the reporter interface    |
| `src/format.ts` | The line format and colour every reporter shares, and the `--summary` lines |
| `src/reporters/LinesReporter.ts`   | A line per message: `--verbose`, `--log-level` ≥ 3, `--quiet`, and the default |
| `src/reporters/CompactReporter.ts` | `progress` (a redrawing line, a block for several targets) and `plain` (the same, for pipes and CI) |
| `src/Timer.ts`  | Measures task and run times, one per target. Emits nothing; `Logger` owns the events |

`index.ts` must keep a single default export: that is what makes the CommonJS
build `module.exports = log`, which every package's `import log from` relies
on. Types and helpers stay in `Logger.ts`.

## Errors and exiting

`log.error(...)` reports an error and **returns** it, typed `Error`. It does
not throw and does not exit: a logger logs. Reporting means recording it in
`log.errors`, printing it if the log level shows errors, and emitting it as a
`failure` event.

**Every call site stops itself**, because nothing else will:

```ts
if (!fs.existsSync(asset)) throw log.error('Image not found [%s]', asset)

try { … } catch (err) { throw log.error('Could not load theme [%s]', name) }

promise.catch((err) => {
  throw log.error(err)
})
```

A bare `.catch(log.error)` is a bug: it resolves the chain with `undefined`,
and whatever comes next (the next task, the next format) runs. A guard throws
rather than returns by default: many run inside markdown-it render callbacks,
and a throw is the only way out of those that reaches the build.

- An `Error` argument is returned as it is. Anything else becomes a
  `ReportedError` with the formatted message. One array argument reports each
  element as its own error and returns one error with all their messages.
- An error that has been reported already is returned without being printed,
  recorded or emitted again, so an error rethrown up several chains, each
  reporting it, prints once. `log.isReported(value)` tells whether the logger
  has reported an error.
- The log level decides only whether an error is **printed**. It is recorded
  and emitted at every level, `--quiet` included (issue 744).
- The event is `failure`, with the Error, never `error`: an EventEmitter throws
  an `error` event that nothing listens for.

Who exits: `b-ber-cli`. Its `src/lib/exit.ts` wraps every command handler, and
listens for uncaught exceptions and unhandled rejections; whatever reaches it is
printed if the logger has not printed it, followed by `log.printFailure(1)`, and
the process exits 1. It also listens for `failure` and sets `process.exitCode`
to 1, as a backstop for a site that reports and fails to stop; it does not exit
there. Anything else that drives the build (a test, a script) gets an exception
or a rejection from the site that threw, and decides for itself.

Do not catch what a site throws to carry on. If a failure should not stop the
build, it is a warning: use `log.warn`.

## Targets

Every event carries the target whose build emitted it (TASK-167), so that
targets built at once (TASK-166) can be told apart. The pipeline runs each
target's build in `log.withTarget(name, fn)`: b-ber-lib's `runBuild` does,
around creating the target's context and building it. The logger keeps the
target in its own `AsyncLocalStorage`, so every `log.*` call in that build's
async call tree is tagged, including library code and markdown-it callbacks
that never see the build's context, and callbacks of a child process the
build started. The logger still depends on nothing in b-ber.

- `message`, `begin`, `end` and `done` carry `target` in their payload;
  `failure` carries `{ target }` as its second argument. An event from
  outside any target's build (loading the project, preparing the build, a
  command that is not a build, the CLI's own `exit`) has no `target` key.
- `log.target` is the target of the code running, or `undefined`.
- Each target has its own `Timer`, started by `withTarget`. What runs
  outside any target uses the logger's own, which starts when the logger is
  created, as the one timer always did.
- **An error reported in a target's build is that target's failure.** The
  reporters rely on the rule above: every site that reports one stops.
- Something that escapes the build's async context loses the tag: a
  callback queued on a long-lived object created before `withTarget` (a
  shared pool, a watcher) runs in its creator's context. Two builds of the
  same target at once would share one tag and one timer.

The tag is metadata about where a message came from; nothing branches on it
except the reporters. It is not how a build finds its project, config or
target: those are passed explicitly, on the `BuildContext` (TASK-173).

## Configuration

`new Logger(options)` and `log.configure(options)` take
`{ logLevel, boringOutput, summary, reporter }`; `configure` changes only the
options it is given. The shared instance starts at the defaults (level 2,
colour, no summary, the `lines` reporter). `b-ber-cli` reads `--quiet`,
`--verbose`, `--debug`, `--log-level=N`, `--no-color` and `--summary`
(`src/lib/logger-options.ts`), chooses the reporter, and calls `log.configure`
before it runs a command, which is the first thing that logs.

## Reporters

The logger records and emits; a reporter draws. Each message is a `message`
event carrying the caller's arguments, so the reporter decides the colour, and
`registerSequence(plan)` emits `sequence` with the formats a `bber build` runs
and each one's tasks. Messages are recorded at every level: the reporter
decides what the level shows.

| Reporter   | The CLI uses it for | Output |
| ---------- | ------------------- | ------ |
| `progress` | a terminal, level ≤ 2 | one redrawing line (`⠹ [7/12] render`); errors and notices above it as they happen; warnings held until the build ends, each distinct one printed once with a count (`×11`); then `✓ Built web in 4.2s · 2 warnings` or `✗ Build failed at render (7/12) after 1.5s` |
| `plain`    | not a terminal (a pipe, CI, `TERM=dumb`), level ≤ 2 | what `progress` prints, without the redrawing line; never moves the cursor |
| `lines`    | `--log-level` ≥ 3, `--verbose`, `--debug`, `--quiet`; and anything that is not the CLI | a line per message, and from level 3 a line per finished task |

A command that registers no sequence (`bber new`, `bber serve`) gets its
messages as they happen. **A build of one target prints exactly what it did
before events carried targets**; `__tests__/single-target.test.js` pins
every write of each reporter, tagged and untagged.

A build of several targets (a sequence of more than one) puts the target
after the label of every message, in a column as wide as the longest name,
blank for a message from outside any target (`info          Preparing to run
36 tasks`):

```
progress, while it runs: a line per target that has started, redrawn
  error epub    Image not found [cover.jpg]
  ⠹ epub    [12/12] epub
  ⠼ mobi    [ 7/13] render
  ✓ web     1.2s
  ✗ reader  failed at render (7/12) after 0.9s

progress, when it ends: the finished targets, the held warnings (each once,
with its count and the targets that raised it), the failed targets, those
never built, and the result
  ✓ web     1.2s
  warn  [epub:subchapter] is deprecated ×48 (epub, mobi, web, reader)
  ✗ epub    failed at epub (12/12) after 2.3s
  - pdf     not built
  ✗ 1 of 5 formats failed (epub) after 2.4s · 48 warnings

plain: each target's ✓ or ✗ line as it finishes, then the warnings, the
targets never built and the result

lines (from --log-level 3): the column, as long as targets are building
  info  epub    sass done (177.002ms)
  warn  web     render [epub:subchapter] is [deprecated]
```

A target has failed when an error is reported in its build (see "Targets"),
or when the CLI exits while it is running. Once a target has failed, the
build ends at the CLI's `exit`, not when the last target finishes, so that
`progress` and `plain` print the result once every target has run. A
`done` or `begin` without a target, from something that drives the logger
without `withTarget`, is the first target in the plan that has not finished,
as when targets ran one after another.

While `progress` has its line (or block) drawn, it replaces
`process.stdout.write` and `process.stderr.write`, so that output it does not write (a child process
piped through, as epub-zipper does with `zip` and EPUBCheck) is printed above
the line instead of on the end of it. It puts them back when the build ends.
Anything that can go through the logger should: dart-sass and Calibre are
routed through `log.warn`/`log.info` for this reason. The spinner turns on an
unref'd timer, which never keeps the process alive. A block of several lines
is erased by returning to its first line and clearing to the end of the
screen (`\r ESC[nA ESC[J`); each of its lines is cut to the terminal's width,
so that none wraps and throws the count off.

## Levels and output

| Level | Name    | Shows                                                       |
| ----- | ------- | ----------------------------------------------------------- |
| 0     | quiet   | nothing                                                     |
| 1     | error   | errors, and notices (`log.notice`, "Build succeeded")       |
| 2     | warn    | warnings (the default)                                      |
| 3     | info    | a line per finished task, and a timestamp on every line     |
| 4     | verbose | `log.info`, and the stack trace of each warning and error   |
| 5     | debug   | the stack trace of each `log.info` line                     |

Every line is `[timestamp] label message`, the timestamp from level 3. The
labels are lowercase `error`, `warn` and `info`, as npm (from 10.6) and bun
print theirs (notices and info share `info`: they differ in when they are
shown, not in what they mean). They are padded to one width and differ in the
word itself, so the output reads without colour. In a message, `{N}` is
formatted as a byte count and `[text]` is highlighted; without colour the
brackets stay. Colour is off with `boringOutput`, and whenever chalk finds that
stdout cannot show it.

`log.debug` and `log.trace` are no-ops. `log.inspect` prints any value in full.

## Dev Commands

```bash
npm test      # jest
npm run build # compile src/ → dist/ with tsdown (CJS)
```

## Code Standards

This package follows the monorepo-wide standards in the root AGENTS.md.
Additional standards for this package:

- The singleton is intentional: `log` is one shared instance across the whole
  build. Packages import it; only tests construct a `Logger`.
- The logging methods (`error`, `warn`, `notice`, `info`, …) are
  arrow-function properties, so that callers can pass them unbound
  (`.then(log.notice)`). Everything else is an ordinary method.
- `log.error` never throws or exits. Do not add a "log and throw" variant: the
  `throw` belongs at the call site, where it is visible and TypeScript can see
  the code path end.
- `Logger` never writes. Output belongs to a reporter, and each reporter
  writes through its own `write`.
- No external logging library: the format and the events are the point.
