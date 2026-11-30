# TASK-183: Remove the dropped config keys and the code behind them

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #847 — https://github.com/triplecanopy/b-ber/issues/847
**Scope:** b-ber-tasks, b-ber-lib

## Description

From [TASK-162](./TASK-162.md): the keys that were decided removed, and what reads them.
The GitLab survey found that each is dead, inert, scaffolded, or used in one
place that has a replacement:

- `remote_javascripts`, `remote_stylesheets`: broken since they were added
  (#803), and no project sets them. Removing them settles #803;
- `ibooks_specified_fonts`: the OPF always writes `ibooks:specified-fonts`
  `true`. 212 of 263 projects already set it;
- `autoprefixer_options`: sass uses the project's browserslist config
  (`.browserslistrc` or `package.json`), with b-ber's default list when there
  is none. `flexbox: no-2009` stays internal;
- `themes_directory`: fixed at `themes/`;
- `ignore`, `uglify_options`, `env`, `cache`, `base_path`, `builds`: dead or
  inert.

## Subtasks

- [x] Remove the remote asset handling from `inject` (its pinned defect test goes with it)
- [x] OPF: always write `ibooks:specified-fonts` `true` (an output change for projects that set `false`)
- [x] sass: read browserslist; drop the options key
- [x] Themes directory fixed at `themes/`
- [x] Remove the rest
- [x] Golden snapshot regenerated if anything changes

## Notes

- Ships with TASK-181, so a project that sets one of these keys gets the
  migration's warning rather than silence.
- The PR that removes the remote assets closes #803.

## Findings

### 2026-11-30: how it was done

One commit per removal, each with its row of TASK-181's migration, so a
project that sets the key gets a warning rather than silence:

| Removed | What replaces it | Output |
| ------- | ---------------- | ------ |
| `remote_javascripts`, `remote_stylesheets` | nothing: inject links the build's own assets only. The defect test that pinned #803's broken links goes with the code | none; no GitLab project sets them |
| `ibooks_specified_fonts` | the OPF always writes `ibooks:specified-fonts` `true` | the OPF of every target, for a project that set `false` (kitchen-sink did: 4 golden files) |
| `autoprefixer_options` | sass reads the project's browserslist config (`.browserslistrc`, or `browserslist` in package.json, looked up from the working directory with `browserslist.loadConfig`), and b-ber's list when there is none; `flexbox: 'no-2009'` stays b-ber's | none in the golden test; see the differential |
| `themes_directory` | `themes/`, a constant in b-ber-lib's `themes.ts` that `readTheme` and `bber theme list` read | `tc-bber-theme`, whose theme is in `./my-themes`, until it renames the directory |
| `cache`, `base_path` | nothing. reader-react never read either from `__SERVER_DATA__` | reader `index.html` loses `"basePath":"/"` and `"cache":true` (1 golden file) |
| `env`, `builds`, `ignore`, `uglify_options` | nothing: `NODE_ENV`; `bber deploy <targets…>`; nothing; b-ber's own uglify options | none |

**browserslist** becomes a direct dependency of b-ber-tasks, `^4.29.6`, the
version autoprefixer already installs, so the lockfile gains no package.
Reading the project's config needs its `loadConfig`; autoprefixer would have
found the config itself, but not told b-ber whether there was one, and b-ber's
list has to apply when there is none.

`state.env`'s setter, which wrote the dead `config.env`, is gone; the getter
reads `NODE_ENV` as before. With every removed key gone, the schema needs no
unchecked kind of value.

**Left in reader-react:** its public `index.d.ts` still lists `basePath`.
Whether the reader keeps `books.json` and `__SERVER_DATA__` at all is
TASK-186's.
