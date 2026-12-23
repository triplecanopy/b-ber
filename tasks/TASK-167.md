# TASK-167: Tag logger events with the target and report one line per target

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #830 — https://github.com/triplecanopy/b-ber/issues/830
**Scope:** b-ber-logger

## Description

The logger side of [TASK-160](./TASK-160.md)'s Plan step 4.

Today the logger's events carry no target, it has one `Timer`, and
`CompactReporter` tracks a single `currentBuild`. After this:

- **Events carry the target.** The pipeline gives the logger a way to look up
  the current target (`ctx.log`, and during the shim a provider that reads the
  `AsyncLocalStorage` store). The logger keeps no dependency on b-ber-lib.
- **One timer per target.**
- **`progress`** draws one redrawing line per target. Errors and notices print
  above the block, tagged with the target. A warning that several targets
  raise prints once, with its count and the targets. With one target, the
  output is exactly today's.
- **`plain`** prints each target's result line as it finishes, never redrawing.
- **`lines`** gains a target column after the label, only when more than one
  target is building.

## Subtasks

- [x] Target on every event; a provider the pipeline installs
- [x] A timer per target
- [x] `progress`: the multi-target block, and warnings de-duplicated across targets
- [x] `plain` and `lines` as above
- [x] Single-target output unchanged (tests pin it)

## Notes

- Design: [TASK-160](./TASK-160.md), "Concurrency, failures and the logger", which has the
  layouts.
- Read `packages/b-ber-logger/AGENTS.md` first: the reporter captures stdout
  and stderr while its line is drawn.
- Lands with or before TASK-166.
- 2026-12-20: the user confirmed the logger's own `AsyncLocalStorage`
  (`log.withTarget`) over a `ctx.log` handle (Findings). Lands after
  TASK-195 (#768): this branch made the OPF manifest race fail the golden
  test 3 times in 6.

## Findings

### 2026-12-19: how events carry the target

**The logger owns a small `AsyncLocalStorage`, and the pipeline enters it.**
`log.withTarget(name, fn)` runs a target's build with the target in the
store; every `message`, `begin`, `end` and `done` event emitted from that
build's async call tree carries `target`, and `failure` carries `{ target }`
as a second argument. `log.target` reads it. b-ber-lib's `runBuild` wraps
each target, creating its context included:

```ts
log.withTarget(target, async () => {
  await build(createBuildContext(project, target))
})
```

Outside any `withTarget` (loading the project, preparing the build, `bber
check`, `bber toc`, `bber serve`'s rebuilds, the CLI's `exit`) events have no
`target` key, exactly as before. The logger imports only `node:async_hooks`;
it still depends on nothing in b-ber.

The alternative was a per-build handle, `ctx.log`, that tags what goes
through it. Weighed:

- **Coverage.** A handle tags only the calls that use it. About 300 `log.*`
  calls sit in code that never sees the context: markdown-it render
  callbacks, b-ber-markdown's directives, b-ber-lib's utilities, the
  templates, dart-sass's and Calibre's routed output. In a concurrent build
  every one of them would be unattributable; the warnings de-duplicated
  across targets could not say which targets raised them. Converting them
  means threading `ctx` (or a logger) into every function that logs, a large
  change with no other payoff. The store tags them all with no conversion.
- **Correctness under concurrency.** The store follows each build's promise
  chain, timers, and the callbacks of the child processes it spawns, so two
  builds awaiting at once tag their own events (tested with real
  interleaving: two simulated builds and an untagged message, awaiting
  `setTimeout` turns in parallel).
- **What TASK-173 removed.** `State`'s `AsyncLocalStorage` made the build's
  *data* ambient; that is why it went. This one holds a label on log events
  that only the reporters read. Nothing branches on it, and the project,
  config and target still travel explicitly on `BuildContext`.
- **The cost.** It is implicit. A callback queued on a long-lived object
  created before `withTarget` (a shared pool, a watcher) runs in its
  creator's context and loses the tag; such a message prints in the blank
  column, never under the wrong target.

**A target's failure** is the first error reported in its build: every site
that reports an error stops (b-ber-logger's AGENTS.md), so no pipeline event
is needed. A target still running when the CLI exits has failed there too.

**One timer per target**: `withTarget` starts a fresh `Timer` for the target;
`start`, `stop` and `done` use the current target's. Untagged events use the
logger's own, which starts with the logger, as the single timer always did.

### What TASK-166 has to do

- Keep each target's build inside `log.withTarget` when `runBuild` fans out.
  With a concurrency limit, enter `withTarget` *inside* the queued function
  (`limit(() => log.withTarget(t, ...))`), so the store is the target's.
- Run prepare (cover generation) outside any `withTarget`: its messages then
  print untagged, in the blank column, as TASK-160 specifies.
- When every target has settled and one has failed, reject with an error the
  logger has already reported (the first failure), not a fresh
  `AggregateError`: the CLI's `exitWithFailure` calls `log.error` on what
  reaches it, and an unreported error would print once more, untagged, above
  the result. The reporters print the result at `exit`, after every target
  has run (`progress` and `plain` wait for `exit` once a target has failed).
- Nothing else to convert: untagged `log.*` calls inside a build do not
  exist under this design, because the store tags them all. `step(ctx, …)`
  needs no change; its `ctx` argument is not what tags the events.
- De-duplicate targets named twice on the command line (`bber build epub
  epub`): two concurrent builds of one target would share a tag and a timer.
- Logger's `task`, `taskWarnings` and `taskErrors` are process-wide and
  would mix targets. Nothing outside the logger's own tests reads them.

### The reporters, as implemented

A build of one target prints exactly what it did before;
`packages/b-ber-logger/__tests__/single-target.test.js` pins every write of
each reporter (success, failure, a `bber serve` rebuild, a non-build command,
log levels 1, 3 and 4, `--summary`; durations and timestamps normalized),
committed before the change, and checks that tagging the events changes
nothing.

A build of several targets puts the target after the label of each message,
padded to the longest name plus a two-space gutter; a message from outside
any target has a blank cell. Each layout below is real output from the
kitchen-sink fixture with this branch (`bber build web reader`, and
`bber build web epub reader` with an image removed), or from the reporter
tests where the fixture cannot produce it yet.

`progress`, while it runs: a line per target that has started, redrawn
together, with errors and notices above it. A block is erased with
`\r ESC[nA ESC[J`, and each line is cut to the terminal's width so that none
wraps. Targets still build one at a time until TASK-166, so this is from the
reporter tests, which interleave the events of several targets:

```
error epub    Image not found [a.jpg]
⠹ epub    [2/3]   render
⠹ reader  [ 1/12] t
✓ web     5ms
```

`progress` and `plain` at the end: the targets that succeeded (`progress`;
`plain` printed each as it finished), the held warnings, each once with its
count and the targets that raised it, the failed targets (`progress`; `plain`
printed each as it failed), the targets never built, the result:

```
✓ web     226ms
✓ reader  114ms
warn  sass Deprecated mixin `break`. Use the `break-at` mixin ×2 (web, reader)
warn  render [epub:subchapter] is [deprecated]. substituting with [chapter] ×22 (web, reader)
warn  opf [notes] was not declared in the TOC. Adding [notes] to [web.yml] (web)
✓ Built 2 formats in 349ms · 26 warnings
```

```
error web     Image not found [_project/_images/placeholder-landscape.png]
warn  sass Deprecated mixin `break`. Use the `break-at` mixin (web)
warn  render [epub:subchapter] is [deprecated]. substituting with [chapter] (web)
✗ web     failed at render (7/12) after 196ms
- epub    not built
- reader  not built
✗ 1 of 3 formats failed (web) after 204ms · 2 warnings
```

`lines` (`--log-level` 3 and up), while more than one target is building:

```
[timestamp] info          Preparing to run 36 tasks
[timestamp] info  epub    clean done (4.210ms)
[timestamp] warn  epub    sass Deprecated mixin `break`. Use the `break-at` mixin
[timestamp] error epub    Process exited with code 1
[timestamp] error         exited with code 1
```

Where this differs from TASK-160's sketch: the result line is
`✗ 1 of 3 formats failed (epub) after 2.4s · 12 warnings`, with the time and
warning count every result line has; targets that never started get a
`- <target>  not built` line, which today's serial runs produce (a failure
still stops the run until TASK-166); and `--summary` prints each target's
summary in its column.

### Verification

- Logger tests: the pinned single-target snapshots (24) pass before and
  after, and the same 24 cases with tagged events give identical writes.
  New tests: tagging (untagged outside, tagged inside, real async
  interleaving, a timer per target), and each reporter's multi-target
  layout driven by interleaved events for several targets. b-ber-lib's
  `runBuild` test checks that each build runs with its target in the store.
- **kitchen-sink with the CLI, before (main) and after**, each in a fresh
  copy, `--no-color`, `TZ=UTC`, the TTY runs under `script` with 100
  columns. One target, identical once durations, timestamps and stack line
  numbers are normalized: `plain` (web, epub, a failing web), `progress`
  (web, epub, a failing web; compared as the rendered screen, since where
  zip's output chunks land among the spinner's redraws varies between two
  runs of the same build), `lines` (`--log-level 3`, web and failing web),
  `--verbose`, `--quiet`. Several targets (`epub web reader`, and a failing
  `web epub reader`): the layouts above replace `⠹ [7/12] epub render`,
  `✓ epub 1.2s` and `✗ Build failed at epub › epub (12/12)`. kitchen-sink's
  epub fails EPUBCheck on main and on this branch alike (the iframe
  figure), so a several-target build including epub ends in a failure on
  both.


### Release notes

- **b-ber-logger:** every event a target's build emits carries the target
  (`target` on `message`, `begin`, `end` and `done`; `{ target }` as the
  second argument of `failure`). `log.withTarget(name, fn)` runs a build
  tagged; `log.target` reads the current target. Each target has its own
  timer.
- **b-ber-logger:** `bber build` of several formats prints a line per target:
  `progress` redraws a block, `plain` prints each target's result as it
  finishes, `lines` adds a target column after the label. A warning several
  targets raise prints once with its count and the targets. A build of one
  format prints what it did before.
- **b-ber-lib:** `runBuild` runs each target's build in `log.withTarget`.

### Follow-ups

- Output a child process writes straight to stdout (zip's file list,
  EPUBCheck's report, through epub-zipper) is not logger output, so it
  carries no target and prints above the block as it comes. With targets
  building at once, two targets' EPUBCheck reports could interleave.
  Routing it through `log.info`/`log.warn`, as dart-sass and Calibre are,
  would tag it.
- Logger's `task`, `taskWarnings` and `taskErrors` mix targets under
  concurrency; nothing outside the logger's tests reads them. Remove them, or
  make them per target.
- The `done` event still calls the summary's data `state` (TASK-173's
  follow-up).
