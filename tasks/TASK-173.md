# TASK-173: Delete State

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #836 — https://github.com/triplecanopy/b-ber/issues/836
**Scope:** b-ber-lib, b-ber-cli, b-ber-tasks, b-ber-templates, b-ber-markdown

## Description

The last step of [TASK-160](./TASK-160.md)'s plan.

When nothing imports `b-ber-lib/State`, delete it and the `AsyncLocalStorage`
shim. The CLI's dynamic import of `app.ts`, which only exists to delay
`State`'s import-time I/O, goes too. Together with [TASK-161](./TASK-161.md)'s package
consolidation (TASK-179) this is the 5.0 major.

## Subtasks

- [x] Nothing imports `State`
- [x] Delete `State` and the shim
- [x] Remove the CLI's dynamic import
- [x] Update the package AGENTS.md files that describe `State`

## Notes

- Depends on TASK-165 and TASK-177.

## Findings

### 2026-12-18: what replaced each read of `State`

Three commits, each green on its own: the templates and the library code the
build steps call, then the commands that are not builds, then the deletion.
No output changes (see "Verification" below).

**Library code a build step calls** now takes what it read as arguments,
which the step passes from its context:

| Code | Read from `State` | Now |
| ---- | ----------------- | --- |
| templates `Ncx.head`/`title`/`author`/`document` | `state.metadata` | a `metadata` argument (`ctx.project.metadata`) |
| templates `Toc.item(s)`, `Ncx.navPoint(s)`, through b-ber-lib's `getTitle` | `state.spine.frontMatter` | the spine, `getTitle(page, spine)` |
| templates `Opf/Spine.items` | `state.target.features.nonLinearSpine`, `state.build` | a `target` argument |
| templates figure `vimeo` | `state.target.features` | a `FigureContext` (`{ target, images }`), which every figure template takes; b-ber-markdown's `DocumentInput` is one, and `loi` builds one from the context |
| templates figure `unsupported` | `state.src.images()` | `FigureContext.images()` |
| templates `Project.configYAML` | `state.config` | a `base` config, the defaults unless given |
| b-ber-lib `generateWebpubManifest`, `getBookMetadata` | `state.spine.flattened`, `state.metadata` | `{ spine, metadata }`; `getBookMetadata(metadata, term)`. `reader` now takes `{ spine }` from the book's steps, as `web` already did |
| b-ber-lib `HtmlToXml` | `state.dist.images()`/`.media()` | `images`/`media` path functions (`dist(ctx)`'s) |

**The commands that are not builds** (`bber new`, `generate`, `check`,
`theme`) read the working directory's config.yml with
`resolveConfig(readConfig(process.cwd()))`, which is what `State` loaded
outside a build, and pass it on: `generate(metadata, { src })`,
`validate({ project, src, strict })`, `Theme.list(config)`,
`Theme.set(name, config, force)`. `init` reads it itself as the base of the
new project's config.yml and theme. Not `loadProject`: that also reads the
metadata, media and theme, logs the theme it loaded, and creates `_media` and
`themes/`, none of which these commands did.

**The CLI** imports `app.ts` statically and prints its own package version in
the usage text (`state.version` was b-ber-lib's; the workspace is versioned in
lockstep). `inBuildContext` and `serve` call the build directly.

**The shim.** `State.ts`, the `b-ber-lib/State` subpath (`State.js`,
`State.d.ts`, its `files` entries and every Jest mapping and stub), the
`AsyncLocalStorage`, `currentBuildContext` and `runInBuildContext` are gone.
`runBuild` calls `build(createBuildContext(project, target))`. `State`'s types
moved: `BuildSettings`, `FootnotesEntry`, `MediaEntry` to `Project.ts`,
`ThemeModule` to `themes.ts`; all four are still exported from the index.

**Unused code removed:** b-ber-lib's `utils.ensurePoster`,
`ensureSupportedClassNames`, `validatePosterImage`, `createUnsupportedInline`,
`renderPosterImage` and `renderCaption` (b-ber-markdown has its own since
TASK-177), and `BuildContext.sequence`, which nothing read. b-ber-cli's
`jest.setup.js`, which only created the `_project` that `State` needed to load.

**Tests.** The tasks' `createProject` helper builds a plain context object
instead of pointing `State` at the project and wrapping it (`contextOfState`),
and the tests set what a build reads through `project.ctx`. `state.test.js`
is deleted; `build-context.test.js` keeps the per-target config section
check and checks that importing b-ber-lib reads and writes nothing.

**Cycles** (`npm run check:circular`): 3 before, 1 after. The two through
`State` (BuildContext → Project → State, Project → State) are gone; the
type-only one in b-ber-markdown (`directives/types.ts` ↔ `directives/rule.ts`)
remains.

### Verification

- `npm run build`, `npm run typecheck`, `npm test` (174 suites, 2069 tests),
  `check:targets` green; each of the first two commits builds, typechecks
  and tests green on its own.
- **kitchen-sink**, all seven targets, built with this branch and with `main`
  (TZ=UTC): the same exit codes, and the same files once timestamps, random
  ids, hashes and the order of async walks are normalized, as the golden
  test normalizes them. Two differences remained, and both also appear
  between two builds with `main`: the order of the lines a build appends to
  toc.yml (concurrent appends, carried into the next target's spine when the
  targets build in one checkout), and the manifest race below.
- **GitLab corpus**, 240 projects × 7 targets, plus `bber check`, each target
  in a fresh copy of the project, with this branch and with `main`. mobi and
  pdf fail at the last step on both sides (no Calibre on this machine), so
  their OPS trees are what was compared. Every build output and every
  normalized log is identical, except:
  - the manifest race: 84 of 1,185 OPFs on this branch and 89 on `main` lack
    `toc.ncx` or `toc.xhtml`. It accounts for all 149 differing OPFs and for
    all 25 epub builds that failed on one side only (EPUBCheck's OPF-049),
    11 here and 14 on `main`. Rebuilding two of them six times each failed
    1/6 and 0/6 here, 0/6 and 2/6 on `main`;
  - log lines in the order of a directory walk (zip's file list, `copy`'s
    large-file warnings, EPUBCheck's messages);
  - the require stack Node prints for a missing theme, which on `main` lists
    `State.js` and the dynamically imported app chunk.

  `bber check`: 238 pass and 2 fail on both sides, with identical output.

### 5.0 release notes

- **b-ber-lib:** `State` and the `@canopycanopycanopy/b-ber-lib/State` subpath
  are removed. A build's project, target and config are its `BuildContext`
  (`loadProject`, `createBuildContext`). `currentBuildContext` and
  `runInBuildContext` are removed with it.
- **b-ber-lib:** `utils.getTitle`, `utils.getBookMetadata` and
  `utils.generateWebpubManifest` take the spine and metadata they read;
  `HtmlToXml` takes the paths of the build's images and media; `Theme.list`
  and `Theme.set` take the project's config. `utils.ensurePoster`,
  `ensureSupportedClassNames`, `validatePosterImage`,
  `createUnsupportedInline`, `renderPosterImage` and `renderCaption` are
  removed.
- **b-ber-templates:** the Ncx, Toc, OPF spine and figure templates and
  `Project.configYAML` take what they read from the build as arguments.
- **b-ber-tasks:** `generate` and `validate` take the project's source
  directory, and `reader` the book's spine.

### Follow-ups

- `bber new` starts the new project's config.yml, and its theme, from the
  config.yml of the directory it runs in, if there is one: that is what
  `State` gave it, kept as it was. It should probably start from the defaults.
- `bber check <project>` takes the source directory from the working
  directory's config.yml, not the checked project's, as it always has.
- The OPF manifest sometimes leaves out `toc.ncx` (and could leave out
  `toc.xhtml`): `Opf` walks the OPS directory (`ManifestAndMetadata.init`) at
  the same time as `Navigation.init` writes the empty navigation documents.
  Seen building kitchen-sink twice with `main`'s CLI, and it could make the
  golden test's epub snapshot flaky.
- `Navigation.compareXhtmlWithYaml` appends the files a navigation leaves out
  with concurrent `fs.appendFile`s, so their order in toc.yml varies from
  run to run, and with it the spine of the next build. TASK-170 replaces the
  append.
- The logger's `done` event still calls the summary's data `state`.
