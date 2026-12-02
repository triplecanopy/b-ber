# TASK-180: Declare config.yml in one schema and resolve it into typed config

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #844 — https://github.com/triplecanopy/b-ber/issues/844
**Scope:** b-ber-lib, b-ber-cli, b-ber-tasks

## Description

From [TASK-162](./TASK-162.md): "one schema that produces the TypeScript type, the defaults,
validation with clear messages, and the CLI flags".

Today config is declared in four places that disagree: `Config.ts`'s interface
and defaults, `Yaml.ts`'s schema (which is never applied to `config.yml`), and
the CLI's `withConfigOptions` and `blacklistedConfigOptions`. Some keys the code
reads are declared nowhere. After this, one schema declares the decided key set:

```yaml
src: _project
dist: project            # becomes dist with TASK-169's output layout
theme: b-ber-theme-serif
url: /
noindex: false
navigation: toc.yml
footnotes: { numbering: document }
reader: { layout: columns, downloads: [], controls: { … } }
pdf: { calibre: { … } }
deploy: { bucket: s3://… }
```

Keys are **shared** (top level, or any `<target>:` section), **target-only**
(`reader.*`, `pdf.calibre`) or the one non-target group, `deploy:`. Every
read goes through the resolved, typed config that TASK-163's layering
produces, under the new names.

## Subtasks

- [x] The schema, and the TypeScript type, defaults and CLI flags generated from it; delete the other three declarations
- [x] Validation with messages: unknown key (the GitLab projects have `baseurl` and `web_url`), wrong type, a target-only key at the top level or in the wrong section (naming where it belongs)
- [x] Merge layers without lodash `defaultsDeep`, which merges arrays by index and pads a short list with the defaults (audit bug 3)
- [x] Read options inside the task, not at import, so every layer reaches them (bug 4)
- [x] Declare `--no-compile`, which warns "Invalid configuration option [compile]" on every use today (bug 9)
- [x] Consumers read the renamed keys: `noindex`, which stops writing a robots meta into EPUB pages (bug 8, an output change); `reader.layout`/`downloads`/`controls`, mapped back to reader-react's `uiOptions` prop; `pdf.calibre`, with the whitelist re-keyed; `deploy.bucket`; `footnotes.numbering`
- [x] `--summary` prints the resolved config

## Notes

- Key set and per-key reasons: [TASK-162](./TASK-162.md), "Proposed key set" (decided 2026-11-25).
- Depends on TASK-163 (`loadProject` and the layering). Ships in the same
  release as TASK-181, so existing projects keep working.
- Audit bugs 1 and 7 are fixed elsewhere: TASK-163 (flags applied too late)
  and TASK-169 (`deploy` ignores `dist`).

## Findings

### 2026-11-30: how it was done

Done together with TASK-181 and TASK-183, on one branch, in this order:
the schema, the migration of the renamed keys, the switch of every reader
to the new keys, then each output change and each removal in a commit of
its own.

**The schema's form.** `b-ber-lib/src/ConfigSchema.ts`, hand-written, with
no new dependency. A schema library (zod and the like) would have been a new
runtime dependency of every b-ber package, and what the config needs is
small: six kinds of value (string, boolean, one-of, a list whose items are
checked, a map of scalars for Calibre, a group) and three placements. The
fields are plain objects built by four helpers, and one declaration gives:

- **the type:** `Config` (resolved, for one target) and `ConfigFile` (what a
  file may hold, every key optional, sections included), inferred with a
  conditional type (`ValueOf`), so a new field needs no hand-written type;
- **the defaults:** `configDefaults()`, a fresh object each call;
- **the checks and their messages:** `checkConfig(raw)` returns what is
  valid and a list of issues;
- **the CLI flags:** `configFlags()`, every field with a `describe`, named by
  its path (`--reader.url`), which yargs 13 parses into `{ reader: { url } }`.

The placements:

| Placement | Keys | Where they may be |
| --------- | ---- | ----------------- |
| project | `src`, `theme` | the top level only: the project is read once for every target |
| shared | `dist`, `noindex`, `footnotes.numbering` | the top level, or any `<target>:` section |
| target-only | `reader.url`, `reader.layout`, `reader.downloads`, `reader.controls`, `web.url`, `pdf.calibre` | their target's section |
| command | `deploy.bucket` | `deploy:` |

`url` (the root the target URLs derive from) and `navigation` are **not** in
the schema yet: `url` with its derivation is TASK-182's, and `navigation`,
with the `<target>.yml` fallback, is TASK-172's. Declaring either before
something reads it would accept a key that does nothing. Until TASK-182,
`web.url` and `reader.url` are target-only keys with the old defaults
(`http://localhost:4000/project-web`, `…/project-reader`).

**What a check says.** Every config file is migrated (TASK-181), then
checked: config.yml, a `--config` file and the command line's flags. Each
message names the file and the key's path.

| Found | Level | Message |
| ----- | ----- | ------- |
| a key no field declares | warning, key ignored | `` `baseurl` is not a config key. It is ignored `` |
| a target-only key elsewhere | warning, ignored | `` `controls` belongs in the `reader:` section. It is ignored `` |
| a project key in a section | warning, ignored | `` `epub.src` applies to the whole project; set it at the top level. It is ignored `` |
| a value of the wrong kind | error, the build stops | `` `reader.layout` must be one of columns, scroll; it is "column" `` |
| an empty value (`key:`) | nothing: the same as leaving it out | |

Unknown and misplaced keys only warn because the old code ignored them; the
build carries on as it did. A wrong value fails because the old code used it
and did something unpredictable. No GitLab project has one (TASK-181).

**Layering** (`resolveConfig(file, target, overrides)`): defaults ←
config.yml's shared and project keys ← its `<target>:` section's shared keys
← the overrides, and their section for the target. Each target's own keys
come from its section whichever target is building, so `ctx.config.reader.url`
is there for any task that needs it. `mergeConfig` moved into
`ConfigSchema.ts`; it merges objects key by key, replaces arrays, and now
clones what it takes, so a build cannot change a layer. `Project.config` is
the checked file without the defaults; `State.config` outside a build is the
file resolved with no target.

**Deleted:** `Config.ts`, `Yaml.ts`'s `config` interface (never applied),
the CLI's `withConfigOptions` and `blacklistedConfigOptions`, and the jest
mappings of `b-ber-lib/Config`.

**The CLI.** `withConfigFlags` declares the schema's flags; `configOverrides`
parses the `--config` file and the flags, migrates and checks each, merges
them (flags win), and announces each value applied once
(`Applying configuration option [reader.layout]:[scroll]`). Flags are checked
against the schema, not against config.yml, so `--deploy.bucket` (the old
`--bucket_url`) is accepted for a project that does not set it, which
settles #742. An old flag (`--base_url`) is migrated like an old key.
`--no-compile` is `build`'s own option and no longer warns (bug 9).
`bber new` checks its flags the same way, and writes the new keys.

**Consumers:**
- `noindex`: a new target feature, `webPages` (web, reader), decides
  whether inject writes a robots meta. `Xhtml.head(noindex?)` takes it as an
  argument rather than reading State, and writes no line at all without it
  (bug 8);
- `reader.layout`, `reader.downloads`, `reader.controls`: the reader build
  writes the controls as reader-react's `uiOptions` prop in its old nesting,
  with `header_icons.downloads` always `true` (the button hides itself when
  there are no downloads). reader-react is unchanged;
- `pdf.calibre`: the whitelist is camelCase. The flag name is worked out
  by hand rather than with lodash's `kebabCase`, which split at digits:
  `sr1_search` became `--sr-1-search`, not Calibre's `--sr1-search` (also
  `level1_toc`). No GitLab project set those;
- `deploy.bucket`: deploy reads the checked, migrated config, not the raw
  file with `YamlAdaptor`;
- `footnotes.numbering`: render passes `groupFootnotes` as `numbering ===
  'document'`.

**Bug 4** was already fixed by TASK-165: sass and scripts read their options
from the context when they run. After TASK-183 neither reads config at all.

**`--summary`** printed only the config's strings. b-ber-logger now prints
every resolved value, booleans and lists included (a list as JSON).

### 2026-11-30: output changes

Each in its own commit, with the golden snapshot regenerated:

| Change | Golden files |
| ------ | ------------ |
| no robots meta in the books' pages (epub, mobi, pdf, sample, xml) | 84 pages of epub, sample and xml lose `<meta name="robots" content="index,follow"/>`, nothing else |

The switch to the new keys changed no golden file. Its other effects on real
projects, and those of TASK-181 and TASK-183, are in TASK-181's
differential run.

**Verification, at every commit:** `npm run build`, `npm run typecheck`,
`npm test` and the golden test. `npm test` went from 171 suites and 2,014
tests to 173 and 2,088 (the schema's and the migration's own files, and the
tests the consumers and the CLI gained). `npm run check:circular` reports
the same two cycles as on `main`.

### 2026-11-30: left for later tasks

- **TASK-182:** a top-level `url` and the per-target URLs derived from it.
  Until then `web.url` and `reader.url` are target-only keys with the old
  localhost defaults, and the web manifest of a project that leaves
  `web.url` at its default links to localhost, as the web build's other
  links always have. b-ber-lib's `resolveIntersectingUrl` is no longer
  used. A relative `reader.url` gives `books.json` a URL with no leading
  slash (`Url.trimSlashes`), as `remote_url` did.
- **TASK-184:** `bber new` still writes every default, now under the new
  keys (`reader:`, `web:`, `pdf:`, `deploy: {}`); its `--src`/`--theme`
  defects remain. The kitchen-sink fixture keeps the old keys on purpose
  until then: the golden test builds through the migration.
- **TASK-172:** `navigation` is not declared yet.
- **TASK-185:** `migrateConfig`'s shape (rows, silent defaults, one grouped
  warning) fits `metadata.yml` and the navigation files too; a
  `bber config migrate` would rewrite all three.
