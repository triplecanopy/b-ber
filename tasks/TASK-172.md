# TASK-172: Fold the <target>.yml navigation files into config.yml

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #835 — https://github.com/triplecanopy/b-ber/issues/835
**Scope:** b-ber-lib

## Description

A 5.0 change from [TASK-160](./TASK-160.md)'s Plan step 6, with the key from [TASK-162](./TASK-162.md).

The `<target>.yml` override files become a `navigation` key in the target's
section (`reader: { navigation: reader.yml }`), defaulting to `toc.yml`.
That removes a lookup by filename convention.

**This needs a migration.** 128 GitLab projects have `<target>.yml` files, and
in 71 of them at least one really differs from `toc.yml`. For one major
release, an existing `<target>.yml` with no `navigation` key is still read,
with a warning naming the line to add.

## Subtasks

- [x] Read `navigation` from the resolved config
- [x] The migration fallback and its warning, with tests
- [x] Update the `bber new` template and the docs

## Notes

- Design: [TASK-160](./TASK-160.md), "What a target exposes to a project"; key and migration
  rules in [TASK-162](./TASK-162.md).
- Depends on TASK-163 and TASK-180, [TASK-162](./TASK-162.md)'s schema.

## Findings

### 2026-12-18: the key, the fallback, and what reads them

**The key.** `navigation` is a shared key (`ConfigSchema.ts`), default
`toc.yml`, a path relative to `src`. Set at the top level it names the file
for every target, in a `<target>:` section for that target
(`reader: { navigation: reader.yml }`), and `--navigation` on the command
line. Code reads the resolved `ctx.config.navigation`:

| Where | Before | Now |
| ----- | ------ | --- |
| b-ber-lib `Project.ts` `readBuildSettings` (the spine) | `<src>/<target>.yml` if it exists, else `toc.yml` | `<src>/<config.navigation>`. A file that does not exist stops that target's build, naming the file and the key |
| b-ber-lib `State.ts` `loadBuildSettings` (State's own builds, outside a context) | the same lookup | config.yml's, resolved for the target, quietly. `this.config` is resolved for no target, so it only has the top level's |
| b-ber-tasks `opf/Navigation.ts` (compare, and append missing documents) | the same lookup, again | `ctx.config.navigation`: it appends to the file the spine was read from |
| b-ber-tasks `generate` | `toc.yml`, then every `<target>.yml` that exists | see below |

`utils/index.ts`'s `ensure` still creates `toc.yml` when it is missing: it is
the default file, and what `bber new` scaffolds. It does not create a file
config.yml names (a missing named file is an error, not an empty
navigation). `Spine.ts` takes the path it is given and needed no change.

**The fallback, for one major release** (`migrateNavigation` in
`ConfigMigration.ts`, the IO in `Project.ts` `readNavigation`, called by
`loadProject`). For each target with a `<src>/<target>.yml`:

1. a `navigation` in the target's section, in config.yml or the overrides:
   that file, and `<target>.yml` is not looked at;
2. else a top-level `navigation` (config.yml or `--navigation`): that file
   for every target. If it is not `<target>.yml`, a warning says the file is
   no longer read. No existing project has the key, so this only fires once
   an author adds it, and the warning keeps that from being a silent change;
3. else the file is still read: `loadProject` writes
   `<target>: { navigation: <target>.yml }` into `Project.config`, as the
   author should, and warns.

The warnings (one per file, per `loadProject`, so once per `bber build`):

- differs from `toc.yml`: `` `_project/reader.yml` is read for reader because of its name, which b-ber will stop doing. Add `navigation: reader.yml` to the `reader:` section of config.yml ``
- parses to the same as `toc.yml`: `` `_project/web.yml` is the same as `toc.yml`, which web reads without it. Remove it ``
- not named by a top-level key: `` `_project/reader.yml` is not read: `navigation` names "toc.yml" for every target. To build reader from it, add `navigation: reader.yml` to the `reader:` section of config.yml; otherwise remove it ``

**Decision: a copy of `toc.yml` is still read, and the warning says "Remove
it".** Reading `toc.yml` instead would give the same spine, but the opf step
appends missing documents to the file it read, so the append would move from
`<target>.yml` to `toc.yml` and the two files would drift from where they are
today. Keeping the file keeps the files on disk as they were; removing it is
the author's step, and gives the same build. "The same" is YAML-equal
(byte-identical, or parsing to equal values): 9 GitLab files are, 4 of
them (one project's) only as YAML. A file that does not parse counts as different.

**Decision: `bber generate` appends to every file a target reads, once
each**: the top-level file (the one a target with no file of its own reads)
first, then each target's own, as config.yml and the fallback name them. For
every existing project that is what it did: `toc.yml` and each
`<target>.yml`. It differs only for a config that names files, which is new.
The duplicate check reads the top-level file, as it read `toc.yml`. It now
waits for every append, which was #805's second half; the first half (the
check never matching) is untouched.

**`bber new`** writes `navigation: toc.yml`: its config.yml is the defaults,
so the new key arrived with the schema. TASK-162 listed the navigation among
what a new project's config should show.

**The fixture.** Kitchen-sink keeps its `epub.yml`, `reader.yml` and
`web.yml` and its old-style config.yml, so its builds now print the three
warnings (two "Add", one "Remove", for `web.yml`). Its output does not change
and the golden test passed unchanged. Moving it to the new keys is TASK-184's
fixture work.

### 2026-12-18: the GitLab differential against `main` (`4747527c`)

All 264 GitLab projects with a `config.yml` (240 at the top level, 24 one
level down), each built for all seven targets in turn with `bber build
<target> --no-compile`, in APFS clones, once with `main` in its own worktree
and once with this branch. Scripts in the session scratchpad (`t172/scripts`:
`run.js`, `fields.js`, `compare2.js`), not committed. A second run of `main`
measured the noise floor.

| | |
| - | -: |
| builds that succeeded on both | 1,463 |
| failed on both (the projects' own errors: no cover, unknown themes, …) | 385 |
| succeeded on one side only | 0 |

Compared: each OPF's spine (in order), manifest and guide; each NCX's
navPoints (order, label, target) and depth; every `href` of every XHTML and
HTML page in order (the table of contents, prev/next); the web and reader
`manifest.json` reading order, resources and links; the web search index.
Normalized: random ids (`_<16 hex>`, footnote suffixes), 32/40-hex hashes,
cover names, timestamps, readdir order where order means nothing. A check
that the comparison sees a change: one project rebuilt with
`reader: { navigation: toc.yml }` differs in its reader OPF, NCX and nav.

| | `main` vs this branch | `main` vs `main` |
| - | -: | -: |
| navigation-derived fields that differ | **0** | 0 |
| navigation YAML files whose content differs | **0** | 0 |
| ... whose lines differ only in order | 32 (21 projects) | 31 (21 projects) |

The order-only differences are the opf step's appends, which are concurrent
`appendFile`s and land in any order; `main` does it to itself.

**Output changes: none.** Every build reads the same navigation file it did
and appends to the same one.

**Warnings**, counted from the first build of each fresh clone (epub):

| | Files | Projects |
| - | -: | -: |
| "is read … because of its name" (differs from `toc.yml`) | 438 | 125 |
| "is the same as `toc.yml` … Remove it" | 9 | 4 |
| either | 447 | 128 |
| "is not read" | 0 | 0 |

3 projects get only "Remove it". Of the 125, 54 have **no `toc.yml` at all**
and a `<target>.yml` for each target (37 of them have no `xml.yml`): an
older `bber new`. TASK-162's "71 differ" counts the other 71 (62 `reader.yml`,
17 `mobi.yml`, 12 `epub.yml`, 2 each of `pdf`/`web`/`sample`/`xml`), and the
survey here agrees. The 54 warn about up to seven files each, on every build,
and their `xml` builds read the empty `toc.yml` that `ensure` creates, as on
`main`.

**Found on the way** (on `main` too, not changed here):

- **The OPF manifest drops `toc.xhtml` about 7% of the time.** In both `main`
  runs and this branch, 12-24 of each target's ~200 OPFs list `toc.ncx` but
  not `toc.xhtml`, which is on disk. It looks like a race between
  `createEmptyNavDocuments` and the manifest's directory read. An EPUB without
  its nav document in the manifest is invalid.
- The opf step's appends to the navigation file are unordered (above).
