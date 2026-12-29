# AGENTS.md — b-ber-lib

## What This Is

`b-ber-lib` is the shared utility library used across the b-ber build pipeline. It provides the build's context (`loadProject` reads a project once, `createBuildContext` makes one build of one target from it), config.yml's schema (`ConfigSchema`: the keys, their defaults and checks, and the layering) and the migration of its old keys (`ConfigMigration`), `Spine`/`SpineItem` (ordered content navigation from `toc.yml`), `Theme` (SCSS theme resolution and loading), and a set of lower-level helpers for URL normalisation, HTML serialisation, YAML I/O, EPUB manifest properties, and Calibre ebook conversion. Virtually every other b-ber package depends on this package.

## Key Files

| File                            | Purpose                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `src/Project.ts`                | Reads a project explicitly: `loadProject`, its loaders, and `readConfig`/`parseConfig`, which migrate, check and report a config file |
| `src/Target.ts`                 | The seven targets: each one's `features`, which render code branches on, and the figure template table it uses |
| `src/BuildContext.ts`           | One build of one target (`createBuildContext`, staged when given a run), passed to every task. `runBuild` builds the targets at once, up to `concurrency`, each in `log.withTarget`, which tags what it logs (TASK-167); a failure stops none of the others, and the run rejects with the first once all have finished (TASK-166) |
| `src/ConfigSchema.ts`           | The one declaration of config.yml: the `Config` type, defaults, checks, layering (`resolveConfig`, `mergeConfig`) and the CLI's flags |
| `src/ConfigMigration.ts`        | `migrateConfig`: maps config.yml's old keys to the new ones, with a warning each; `migrateNavigation`: the `<target>.yml` files |
| `src/Spine.ts`                  | Reads a target's navigation file (`toc.yml` by default); builds nested + flattened page-flow   |
| `src/SpineItem.ts`              | Data model for a single spine entry                                                            |
| `src/YamlAdaptor.ts`            | Reads and writes YAML with js-yaml 5, configured to match js-yaml 3's results (see below)      |
| `src/Yaml.ts`                   | Reads `config.yml`, `metadata.yml`, `media.yml` with yawn-yaml, which preserves comments. config.yml is checked by `ConfigSchema`, not here |
| `src/Theme.ts`                  | Resolves and loads built-in or user-defined SCSS themes                                        |
| `src/Template.ts`               | Wraps rendered body content in the XHTML page template                                         |
| `src/Html.ts`                   | HTML serialisation helpers                                                                     |
| `src/HtmlToXml.ts`              | Converts HTML to valid XHTML                                                                   |
| `src/Url.ts`                    | URL normalisation utilities                                                                    |
| `src/ManifestItemProperties.ts` | Derives EPUB manifest `properties` attributes from content                                     |
| `src/GuideItem.ts`              | Represents an EPUB guide reference entry                                                       |
| `src/EbookConvert.ts`           | Shell wrapper for the Calibre `ebook-convert` binary                                           |
| `src/utils/`                    | Miscellaneous low-level helpers                                                                |
| `src/index.ts`                  | Named re-exports of all public classes and modules                                             |

## Dev Commands

```bash
npm test      # jest
npm run build # compile src/ → dist/ with tsdown (CJS)
```

## Code Standards

This package follows the monorepo-wide standards in the root AGENTS.md.
Additional standards for this package:

- **There is no global build state** (TASK-173). `State`, the singleton
  every package read, was deleted in 5.0. A build's project, target, config
  and collections are its `BuildContext`, which the CLI makes with
  `loadProject` and `createBuildContext` and passes to every task. Library
  code takes what it reads as arguments: the context, the parts of it it
  needs (`ctx.target`, `ctx.project.metadata`, the spine), or markdown-it's
  `env` for a render (TASK-177). Nothing here reads the project, or the
  working directory, when it is imported; `build-context.test.js` checks
  that. Do not add module-level state a build writes to.
- **Every target owns `<dist>/<target>/`** (TASK-169, `outputDirectory`), its
  packaged file included. Until 5.0 the output was `<dist>-<target>/`, beside
  `dist`, and the packaged file was in the working directory.
- **A build in a run is staged** (TASK-166). `createBuildContext(project,
  target, { run })` points the build's `settings.dist` at
  `<dist>/.work/<target>-<run>/<target>`, and `settings.packages`, where the
  packaged file is written, at the staging directory beside it;
  `settings.staging.dist` (and `.packages`) is `<dist>/<target>`, where they
  go once the build succeeds. Without `run`, `dist` and `packages` are both
  `<dist>/<target>`. b-ber-tasks' `publish` does the moving.
- **`runBuild` runs targets at once** (TASK-166). By default every target,
  up to `os.availableParallelism()`; `concurrency: 1` one after another. A
  target named twice is built once. Every target that starts runs to the end,
  and the run rejects with the first failure, in the order they happened,
  which the build reported already. Nothing a build writes may be shared
  with another target's: see b-ber-tasks' AGENTS.md.
- **Reading a project writes nothing to it** (TASK-170). `loadProject` and
  `createBuildContext` read a missing optional directory or file as empty: no
  `_media` is no audio or video, the themes directory is searched whether or
  not it exists, and a missing `toc.yml` makes the spine every Markdown file.
  A navigation file config.yml names has to exist. `utils.ensure`, which
  creates the source directories, is for the commands that edit a project
  (`bber new`, `generate`, `theme`), never a build.
- A command that is not a build (`bber new`, `generate`, `check`, `theme`)
  reads the working directory's config.yml with
  `resolveConfig(readConfig(process.cwd()))` and passes it on.
- **config.yml is declared once, in `ConfigSchema.ts`** (TASK-180). A new key
  is a field there, and nothing else: the `Config` type, its default, its
  check and, if it has a description, its CLI flag (`--reader.url`) all come
  from it. Each key is project-wide (top level only), shared (top level or
  any `<target>:` section), target-only (in its target's section) or
  `deploy:`'s. Code reads the resolved, typed config (`ctx.config.reader.url`),
  never the raw file.
- **Every config file is migrated, then checked** (`parseConfig`): config.yml,
  a `--config` file and the command line's flags. `migrateConfig` maps the
  old snake_case keys to the new ones, with one warning each, and says
  nothing for a key at its old default. An unknown or misplaced key is a
  warning and is ignored; a value of the wrong kind stops the build. Keep a
  renamed key's migration for at least one major release.
- **Config resolves in layers:** defaults ← `config.yml` ← its `<target>:`
  section ← `--config` ← CLI flags, and their `<target>:` section
  (`resolveConfig`). `mergeConfig` merges objects key by key and replaces
  arrays; do not use lodash `merge` or `defaultsDeep` for config, which merge
  arrays by index. `Project.config` is the checked file, without defaults.
- **One `url`, and the target URLs derived from it** (TASK-182). `url` is
  where the project's output is published, the public URL of what `bber
  deploy` uploads (`remote_url` before). A target URL field marked `derived`
  (`web.url`, `reader.url`) has no default of its own: `resolveConfig` fills
  it with `targetURL(url, target)`, `<url>/<target>`, unless a layer sets it:
  `bber deploy` uploads `<dist>/<target>/` to `<bucket>/<target>/` (TASK-169).
  `url` defaults to `/`. Code reads the resolved `ctx.config.reader.url`, never
  `url` joined by hand. Until 5.0 it was `<url>/<dist>-<target>`; the
  migration drops a `base_url` or `reader_url` that names that directory,
  with a warning.
- **Each target's navigation file is its `navigation` key** (TASK-172), a
  shared key defaulting to `toc.yml`: `reader: { navigation: reader.yml }`.
  Code reads the resolved `ctx.config.navigation`, relative to `src`, never a
  file found by its name. Until 6.0 a `<target>.yml` that no layer names for
  its target is still read: `loadProject` (`readNavigation`) writes it into
  that target's section of `Project.config`, with a warning naming the line
  to add, or saying to remove it when it lists what `toc.yml` does. A
  top-level `navigation` names the file for every target, so a `<target>.yml`
  it does not name is no longer read, with a warning saying so.
- All file system operations use `fs-extra` rather than the native `fs` module.
- Read and write YAML through `YamlAdaptor`, never `js-yaml` directly. Its
  schema and quoting rule keep js-yaml 3's results (dates, YAML 1.1 numbers,
  `<<` merges, the exact text of a rewritten `config.yml`), and
  `__tests__/yaml-adaptor.test.js` pins them. A js-yaml upgrade must pass that
  file unchanged (TASK-140).
- `Yaml.ts` uses `yawn-yaml` 1.8, which brings its own js-yaml 4 and calls its
  default `load`. It is a separate dependency path from `YamlAdaptor`, and the
  two disagree on YAML 1.1 numbers: yawn-yaml reads an unquoted `0123` as 123,
  `1_000` and `1:23` as strings, where `YamlAdaptor` keeps js-yaml 3's 83, 1000
  and 83 (TASK-149). Import it as `yawn-yaml`: 1.8 removed the `yawn-yaml/cjs`
  path that 1.5 had.
