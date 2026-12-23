# TASK-166: Build targets concurrently with staging and rename

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #829 — https://github.com/triplecanopy/b-ber/issues/829
**Scope:** b-ber-tasks, b-ber-cli, b-ber-parser-footnotes

## Description

Plan step 4 of [TASK-160](./TASK-160.md): prepare once, then fan out.

- **Default concurrency:** every requested target at once, capped at
  `os.availableParallelism()`. `--concurrency=N` is a CLI flag only, not a
  config key; `--concurrency=1` runs one at a time.
- **A failing target doesn't stop the others.** Each started target runs to
  the end, each result is reported, and the exit code is 1 if any failed.
- **Staging:** each target builds in a staging directory and is renamed into
  place on success, on today's paths. The move under `<dist>/<target>/` is
  TASK-169, in 5.0.
- **Prepare:** cover generation runs once, before the fan-out.

**Prerequisite: the footnote `Counter`.** `parser-footnotes` keeps one
module-level counter. Under `group_footnotes: false` it numbers notes across
the whole book, and concurrent targets advance it for each other (the spike:
notes `10, 11` instead of `4, 5`). Five published books in the GitLab group
set `false`, so the counter moves onto the context before targets run
concurrently.

## Subtasks

- [x] Move the footnote `Counter` onto the build context, one per target (TASK-177 already made it one per render task, which is one per target's build; see Findings)
- [x] Give the kitchen-sink fixture footnotes in several documents, under `book` numbering. It has one footnote today, so nothing would catch the leak
- [x] A concurrency test modelled on the spike: render every target at once, compare each with its serial output (normalising random footnote ids), with a no-shim negative control that must fail
- [x] Prepare (cover generation) and fan-out under `--concurrency`, with the failure policy above
- [x] Staging and rename on today's paths
- [x] Fan out only targets whose tasks have all migrated (TASK-165): every task has, so there is no guard

## Notes

- Design: [TASK-160](./TASK-160.md), "Running a build: plan, prepare, fan out" and
  "Concurrency, failures and the logger"; Findings, "spike" and "where a
  build's time goes".
- Depends on TASK-165. The logger side is TASK-167.

## Findings

### 2026-12-23: how a run goes now

`buildTargets` (b-ber-tasks' `src/run.ts`) runs `bber build`, and each
`bber serve` rebuild:

1. **Prepare, once, outside every target's log tag.** `coverImage` runs once
   with a project-level context (`ProjectContext`: `{ project, config }`).
   metadata.yml's cover is used as it is; otherwise one is drawn into
   `<dist>/.work/prepare-<run>/`. The targets build
   `{ ...project, metadata: metadataWithCover(project.metadata, image) }`, so
   `targets.ts` no longer replaces `ctx.project` after the cover step. Each
   target's build is `build(ctx, shared)`; its `cover` step copies a
   generated image into `dist(ctx).images()` and writes `cover.xhtml`, as
   TASK-170's notes laid out. The step names are unchanged, so are the
   logger's progress counts.
2. **Fan out.** b-ber-lib's `runBuild(project, targets, build, { concurrency,
   run })`: `concurrency` workers sharing one queue, so targets start in the
   order given. Each queued function enters `log.withTarget` and creates its
   context inside it (TASK-167). A target named twice is built once
   (`runBuild` and the CLI both de-duplicate; the CLI's list is what the
   logger is given).
3. **Finish.** The prepare directory is removed, then `.work` and `<dist>` if
   they are empty.

**`--concurrency=N`** is a `bber build` flag, not a config key: kept out of the
overrides like `--no-compile`, and a usage error unless it is a whole number of
1 or more (`positiveConcurrency`). Without it every requested target builds at
once, capped at `os.availableParallelism()`. `--concurrency=1` builds one after
another, through the same staging and failure policy.

**The failure policy, as implemented.** A failing target stops none of the
others, at any concurrency: every target that starts runs to its end, and the
logger reports each result as it happens (TASK-167's layouts). Once all have
finished, `runBuild` rejects with the **first failure in the order they
happened**, not a new `AggregateError`. The build reported it already (`throw
log.error(err)` in `build`), so the CLI's `exitWithFailure` prints nothing more
and exits 1. A run in which every target builds resolves, and exits 0. A
failure in prepare (a cover that metadata.yml lists and `_images` lacks) fails
the run before any target starts; before, it failed each target at its cover
step.

### 2026-12-23: staging

A build in a run is staged (`createBuildContext(project, target, { run })`).
It writes into `<dist>/.work/<target>-<run>/`: its tree under the name it will
have (`…/epub-1a2b3c4d/<dist>-epub/`), and its packaged file beside it
(`settings.packages`). Every packager now writes there, not to
`process.cwd()`. `<run>` is 8 hex characters, new each run.

- **On success**, `publish` (`src/publish.ts`) first does to the real output
  what `clean` did before staging, using `clean`'s own `removeOutput`: it
  removes `<dist>-<target>` and every `*.<target>` file beside it. Then it
  renames the tree into place, moves the packaged file into the working
  directory, and removes any staging directories earlier failed builds of
  the target kept.
- **On failure**, `settle` leaves the previous output where it was. What the
  build wrote stays in its staging directory, and a notice names it: `pdf
  failed; what it built is in [_builds/.work/pdf-…], and its previous output
  is unchanged`. So a failure can still be looked at, as the partial
  `<dist>-<target>` could be before. A build that failed before writing
  anything leaves nothing.
- **Unless the build wrote its packaged file.** epub-zipper zips the epub
  and then runs EPUBCheck, and a failed `bber build epub` has always left
  that epub and its tree in place. Kitchen-sink's epub fails this way
  (TASK-056), and the golden test and `bber-build-epub.spec.ts` read that
  output. So a build that fails with its packaged file already in its
  staging directory is published, then reported as failed (exit 1). The
  rule is "the deliverable exists", not "the failing step was EPUBCheck". In
  practice only EPUBCheck triggers it: zip, Calibre and the xml writer
  produce their file last.
- **`clean`** still runs first in every build. In a staged build there is
  nothing for it to remove yet; it now creates the directory the tree goes
  in.

**Why `<dist>/.work/`**: TASK-160 puts intermediates and staging there, so
TASK-169 changes only where `publish` moves things to. It sits under the
project root, on the same file system as today's `<dist>-<target>`, so the
move is a rename. Its paths stay relative when `dist` is, which the reader
task needs: it joins its paths onto the working directory. Until TASK-169
nothing else lives in `<dist>/`, so a run removes it when it is empty.
Kitchen-sink's `.gitignore` lists `_builds/` for a kept staging directory.

**What a target wrote outside its own output, and what changed:**

| What | Under concurrency, staged | Now |
| ---- | ------------------------- | --- |
| The packaged file (`<identifier>.epub`, `.mobi`, `.pdf`, xml's `<identifier>.xml`), written to the working directory | no collision between targets (each has its own extension), but it was written in place, so a failed build had already replaced it | written into the staging directory, and moved into place on success |
| `clean` deleting `*.<target>` in the project root | no collision; but a failed build had already deleted the last good file | done at publish, on success only |
| epub-zipper's `rm <output>/*.epub` | its output is now the staging directory | removes nothing outside the build |
| xml's document naming the images by absolute path (`file://…/_builds-xml/OPS/images/…`) | a staged build named the staging directory. The golden snapshot caught it | it names where they will be, `published(ctx)` |
| `bber serve`'s rebuild | it rebuilt in place, so the server served a half-built tree during each rebuild | a run of its own (`buildTargets` with `configure`, which sets the server's URLs), staged, so the last good build stays served during a rebuild and after a failed one |
| Calibre's and EPUBCheck's temporary files | their own temp directories; input and output paths are per target | unchanged |

**Fan out only migrated targets.** TASK-165 migrated every task, and nothing in
b-ber-tasks keeps module-level mutable state, so every target fans out. There
is no guard to add.

### 2026-12-23: shared state, checked

**The footnote counter is already per target**, since TASK-177. b-ber-tasks'
`render` makes one (`createFootnoteNumbering()`) before its loop and passes it
in each document's env, and each target's build runs `render` once. It stays
there rather than on `BuildContext`, for two reasons. b-ber-lib cannot make
b-ber-markdown's `Counter`, because b-ber-markdown depends on b-ber-lib. And a
context field would outlive the one step that reads it. The comments that said
"TASK-166 moves it onto the build context" now say where it is, and that the
concurrency test below pins it.

**Every module-level binding** in b-ber-markdown, b-ber-lib, b-ber-templates,
b-ber-tasks and b-ber-cli was checked: top-level `let`/`var`, module-level
objects, arrays, Maps and Sets, class statics, `process.chdir`, writes to
`process.env`, and caches.

| Where | What | Verdict |
| ----- | ---- | ------- |
| b-ber-markdown `parse.ts` `parser` | the `/parse` entry's markdown-it, made once | constant once made |
| b-ber-markdown `index.ts` `markdownRenderer` | the singleton renderer | holds only markdown-it and the grammars; each render's state is in its env |
| b-ber-markdown `directives/rule.ts` `openBlocks` | a WeakMap keyed by markdown-it's `StateBlock` | per parse, and the parse is synchronous |
| b-ber-markdown `parser.ts`, the front-matter wrapper's `parsing` | the env of the parse in progress | set and cleared within one synchronous rule call (safe, by TASK-160's rule) |
| b-ber-lib `themes.ts` `cache` | the built-in themes | constant once read |
| b-ber-lib `readTheme`'s `module.paths.push` | module search paths | once per `loadProject`, which a run calls once |
| b-ber-lib, b-ber-templates, b-ber-tasks: `Set`s, tables, regexes, the targets' features | read-only data | safe |
| b-ber-tasks `web/worker.js`'s `var`s | browser code, shipped in the web build | never run by the build |
| b-ber-tasks `init`'s `process.chdir` | `bber new` | not a build |
| b-ber-cli `process.env.NODE_ENV` | set once, before the run | the same for every target |
| epub-zipper (a dependency) | a singleton whose `options` live across `await`s | only epub uses it, once per run |
| b-ber-logger `task`, `taskWarnings`, `taskErrors` | process-wide counters | reporting only; nothing outside the logger's tests reads them (TASK-167's follow-up) |

Nothing else outlives one call. None of these needed a fix. The xml image
paths and the packaged files (table above) did, but they were shared paths,
not module state.

### 2026-12-23: verification

On 2026-12-23 the user decided that agents run no builds of the GitLab
projects. So the planned differential was stopped and its clones deleted,
and tests in the repo cover what it would have checked (below). One baseline
pass of `main` had finished before that: 240 projects × 7 targets, each
target built alone, five projects at a time, unthrottled, in 6.3 minutes.
Nothing was compared against it.

**The concurrency test** (`b-ber-tasks/__tests__/concurrency.test.js`) is
modelled on TASK-160's spike. It renders the kitchen-sink fixture's Markdown
for all seven targets twice: one target at a time, each in its own context,
then all seven at once in one process. For each target it compares every
XHTML page and everything `render` returns (figures, footnotes, guide, remote
assets), with footnote ids normalised.

- **At once is the same as alone, for all seven.** The renders interleaved 62
  times: another target's document rendered between two of one target's. The
  targets' outputs differ from each other, so the match means something.
  Every target numbers its notes `1`, `2, 3` and `4, 5` across the three
  chapters.
- **Negative control:** one counter shared by every render and reset when a
  render starts, the way the old module-level `Counter` behaved. One target
  at a time, it gives the same output. At once, the test catches it in every
  target: chapter two's notes come out as `6, 7` (epub) or `12, 13` (mobi),
  and chapter three's run up to `28, 29`.

**Unit tests**, new or changed:

- b-ber-lib, `build-context.test.js`:
  - staged contexts;
  - `runBuild` builds every target at once by default, at most
    `concurrency` at a time, one after another with 1, and no more than
    `availableParallelism` without a limit;
  - a target named twice is built once;
  - every target builds when one fails, and the run rejects with the first
    failure in time, not in target order.
- b-ber-tasks:
  - `publish.test.js`: the moves; `clean`'s `*.<target>`; stale staging
    removed; a failure keeping the previous output; a packaged file
    published after a failure; an early failure leaving nothing.
  - `run.test.js`: prepare runs once and untagged; every target is staged
    under one run and published; concurrency; a failing target stops none of
    the others and keeps its previous output; cleanup; `configure`; a
    failing prepare builds nothing.
  - `targets.test.js`: publish runs before `done`; settle runs on failure,
    but not after a failed publish; the build's own error is kept when
    settling fails too.
  - `cover.test.js` (prepared once, copied by each build), `clean.test.js`,
    `serve.test.js` (each rebuild staged).
- b-ber-cli, `build.handler.test.js`: `--concurrency` and its check,
  de-duplication, every format built when one fails.

**The kitchen-sink fixture** now numbers its footnotes across the book
(`footnotes: numbering: book` in config.yml), with notes in chapters one, two
and three. **The golden snapshot was regenerated in the same commit, and
only the new fixture content changed in it.** In each of epub, web, reader,
sample and xml:

- chapters two and three gained their paragraph and two noterefs (`2, 3` and
  `4, 5`);
- `notes.xhtml` gained those chapters' lists (`start="2"`, `start="4"`);
- the source line numbers in the two chapters' `START:` comments moved down
  by three.

Web's `search-index.json` gained the new text, and xml's document gained all
of the above. No file was added or removed: every `FILES.txt` is unchanged.
The first regeneration also showed xml's document naming the staging
directory in its image paths, the bug in the table above. It was fixed before
the snapshot was committed.

**End to end** (b-ber-testing):

- `golden.spec.ts` now also builds its five formats **in one run, at once and
  with `--concurrency=1`**, and compares each with the snapshot of the format
  built alone. Both pass. epub fails EPUBCheck there and the others still
  build (`✗ 1 of 5 formats failed (epub)`), and no `_builds/` is left
  behind.
- `concurrent-targets.spec.ts`, skipped where Calibre is installed. `bber
  build pdf web sample` without Calibre:
  - exits 1, and reports `✗ pdf`, `✓ web`, `✓ sample` and `1 of 3 formats
    failed (pdf)`;
  - web and sample build and replace their earlier output;
  - pdf's earlier tree and `.pdf` are left untouched, and its staging
    directory is kept and named in the log.

  The next good pdf build (`--no-compile`) removes that directory and leaves
  no `_builds/`. And `bber build web web` builds web once, with the
  single-format result line.
- `source-unchanged.spec.ts` counts a failed build's staging directory as the
  build's own output. All 14 builds leave the project unchanged.

**Timings** (kitchen-sink, all seven targets, three runs each, fresh copies,
throttled at `nice -n 19 taskpolicy -b` as the user asked): `--concurrency=1`
took 17.1, 17.3 and 17.4s; the default took 17.0, 16.9 and 18.5s. Throttled,
there is no difference. epub is the critical path: EPUBCheck's JVM took 11.3s
of the 15.3s serial run, and about 15s when the others ran beside it. Run
alone, the other six together take about 4s, and on background-QoS cores
competing with the JVM their overlap gains nothing. One unthrottled run of
all seven at once, before the throttle, took 3.8s. TASK-160 measured epub
alone at 2.4s and every other target at about 0.55s, so serial would be
about 6s, but it was not timed here. **An unthrottled comparison is needed
for a real number.** (The throttled test runs: the cli Playwright project
took 4.5 minutes, the whole suite 4.4 to 5 minutes.)

### Decisions for the user

- **A build that fails after it has written its packaged file is
  published.** Today only an epub that EPUBCheck rejects does this. The
  strict reading of "a failed target leaves the previous output in place"
  would discard it, which would change what every such book's `bber build
  epub` leaves (kitchen-sink's included, TASK-056); the golden and epub e2e
  tests read that output. The alternative is to keep it in the staging
  directory, as other failures are.
- **A failed build's staging directory is kept** in `<dist>/.work/` until the
  next good build of that target. Removing it at once would lose what
  `<dist>-<target>` used to show after a failure, such as mobi's and pdf's
  OPS trees where Calibre is missing.
- **An empty `<dist>/` is removed at the end of a run**, whoever made it.
  Until TASK-169 nothing else lives there.

### Release notes (5.0)

- **b-ber-cli, b-ber-tasks:** `bber build` builds the formats named, or all
  of them, at once, up to the number of CPUs. `--concurrency=N` limits that;
  `--concurrency=1` builds one after another.
- **b-ber-cli:** a failing format no longer stops the others. Every format is
  built and reported, and `bber build` exits 1 if any failed. A format named
  twice builds once.
- **b-ber-tasks:** each format builds in `<dist>/.work/<format>-<run>/` and is
  moved into place when it succeeds. A failed build leaves the previous
  output (`<dist>-<format>/` and the packaged file) where it was, and keeps
  what it built in `<dist>/.work/` until the next good build. An epub that
  EPUBCheck rejects is still put in place, as before.
- **b-ber-tasks:** a generated cover is drawn once per run, not once per
  format. `build(ctx, shared)` takes what the run prepared; `cover(ctx,
  image)` takes the prepared image. New exports: `buildTargets`, `prepare`,
  `prepareDirectory`, `runId`, `publish`, `settle`.
- **b-ber-tasks:** `bber serve` keeps serving the last good build while it
  rebuilds, and after a rebuild fails.
- **b-ber-lib:** `runBuild` takes `{ concurrency, run }` and builds the
  targets at once. `createBuildContext` takes `{ run }`, which stages the
  build. `BuildSettings` gains `packages` and `staging`. New exports:
  `randomHash`, `stagingDirectory`, `workDirectory`, `WORK_DIRECTORY`.

### Notes for TASK-169

- To move the output under `<dist>/<target>/`, only `publish` (where the tree
  and the packaged file go) and b-ber-lib's `readBuildSettings`
  (`staging.dist`, `staging.packages`) change. The staging layout,
  `workDirectory` and `stagingDirectory` are already the ones TASK-160
  draws.
- `publish` removes the old output with `clean`'s `removeOutput`, which
  deletes every `*.<target>` file beside it. Under the new layout that
  becomes "remove `<dist>/<target>/`", and the project root is no longer
  touched. The packaged file already has a directory of its own
  (`settings.packages`), so moving it into `<dist>/<target>/` means changing
  one path.
- `published(ctx)` gives the final paths for output that names its own files
  (xml's images), and changes with the layout.
- The run's cleanup removes an empty `<dist>/`. Drop that once `<dist>/`
  holds the outputs.
- serve's `baseDir` is the unstaged context's `distDir`, the final path, so
  it follows `readBuildSettings`.

### Notes for TASK-168 (parse once)

- The parse belongs in `prepare` (`src/run.ts`): it runs once, outside every
  target's log tag, and what it returns reaches each target's build as
  `SharedArtifacts`, beside `cover`. The trees have to be read-only, since
  every target's build reads them at once.
- The footnote numbering has to stay per target and per render, because the
  render advances it across the book. The concurrency test's negative
  control shows the mistake to avoid. Share the parse, and keep making the
  numbering in `render`.
- Once the parse is shared, the concurrency test's "at once" half should
  render from the shared trees, so that it still proves nothing writes to
  shared data.

### Risks the tests do not cover

- **An uncaught exception in one target ends the whole run.** The CLI exits
  on `uncaughtException`. So sass's compile error, thrown from its callback
  (#773), or the cover's "never settles" defect (pinned in `cover.test.js`)
  stops every target still building, and leaves `.work/` behind. Before,
  they stopped the run too, but no other target was running at the time.
- **Child processes' output interleaves with other targets'.** zip's file
  list and EPUBCheck's report go straight to stdout (TASK-167's follow-up).
  Only epub produces them, so it is one stream, but it now lands among other
  targets' lines.
- **Two runs building the same target of one project at once** (two `bber
  build`s, or `bber build` beside `bber serve`) stage separately, but race on
  the final rename, and a successful one removes the other's kept staging
  directory. That was not supported before either.
- **An absolute `dist`** breaks the reader build, before and after, because
  the reader joins its paths onto the working directory. Staging keeps the
  paths relative when `dist` is relative.
- **A `dist` set in one target's section** is staged under that target's own
  `dist`, but no fixture or test has such a section. TASK-162's survey found
  none in the GitLab group.
- **The GitLab differential was not run** (above). Books with features the
  fixture lacks, including the five published books that number footnotes
  across the book, were not built with this branch.
