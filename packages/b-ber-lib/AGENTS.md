# AGENTS.md — b-ber-lib

## What This Is

`b-ber-lib` is the shared utility library used across the b-ber build pipeline. It provides the central `State` singleton (project configuration, spine, metadata, build-specific path helpers), config.yml's schema (`ConfigSchema`: the keys, their defaults and checks, and the layering) and the migration of its old keys (`ConfigMigration`), `Spine`/`SpineItem` (ordered content navigation from `toc.yml`), `Theme` (SCSS theme resolution and loading), and a set of lower-level helpers for URL normalisation, HTML serialisation, YAML I/O, EPUB manifest properties, and Calibre ebook conversion. Virtually every other b-ber package depends on this package.

## Key Files

| File                            | Purpose                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `src/State.ts`                  | Central build state singleton; holds config, spine, metadata, figures, footnotes, path helpers |
| `src/Project.ts`                | Reads a project explicitly: `loadProject`, the loaders `State` shares, and `readConfig`/`parseConfig`, which migrate, check and report a config file |
| `src/Target.ts`                 | The seven targets: each one's `features`, which render code branches on, and the figure template table it uses |
| `src/BuildContext.ts`           | One build of one target (`createBuildContext`, `runBuild`), held in an `AsyncLocalStorage` while it runs |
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

- `State` is a singleton exported as `export default new State()`. Do not instantiate it elsewhere; import the instance.
- **`State` reads nothing when it is imported** (TASK-163). Each part of the
  project (config, metadata, media, audio/video, builds, theme) loads from the
  working directory the first time one of its fields is read, and only that
  part, after the config. Code that reads `state.config` at import therefore
  loads only `config.yml`.
- **During `bber build`, `State` is a shim over a `BuildContext`.** The CLI
  reads the project once with `loadProject` (flags applied first) and runs
  each target in its own context. While one runs, `State`'s per-build fields
  (`build`, `config`, `hash`, `sequence`, `builds`, and `metadata`, `media`,
  `theme`, `video`, `audio`) read and write the context instead of the
  instance, so targets stay apart. `reset()` in a context re-resolves the
  target's config and never changes the target. Outside a context `State`
  behaves as it always has. `state.target` is the current `Target`, and
  `state.build` its name. New code should take the context
  (`currentBuildContext()`, or passed in) rather than read `State`; the shim
  goes when nothing imports `State` (TASK-173).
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
  it with `targetURL(url, dist, target)`, `<url>/<dist>-<target>`, using that
  target's own `dist`, unless a layer sets it. Code reads the resolved
  `ctx.config.reader.url`, never `url` joined by hand. TASK-169's
  `<dist>/<target>/` layout changes `targetURL`, and nothing else.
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
