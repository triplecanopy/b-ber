# TASK-169: Move every target's output under <dist>/<target>/

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #832 — https://github.com/triplecanopy/b-ber/issues/832
**Scope:** b-ber-tasks, b-ber-cli

## Description

A 5.0 breaking change from [TASK-160](./TASK-160.md)'s Plan step 6.

Today each target writes `<dist>-<target>/` beside `dist`, and the packaged
files (`<identifier>.epub`/`.mobi`/`.pdf`, `<uuid>.xml`) land in the project
root, where `clean` deletes `*.<target>`. After this:

```
<dist>/
  epub/<identifier>.epub     mobi/…   pdf/…   xml/<uuid>.xml
  web/…   reader/…   sample/…
  .work/<target>-<hash>/     intermediates and staging
```

A target owns exactly `<dist>/<target>/`. `clean` removes that directory, and
nothing outside `dist` is touched. For epub, mobi and pdf the unpacked tree is
an intermediate, kept only when `--no-compile` asks for it.

## Subtasks

- [x] Each target builds in `.work/` and renames its deliverable into `<dist>/<target>/`
- [x] Packaged files written inside the target's directory
- [x] `clean` removes `<dist>/<target>/` only
- [x] `deploy` and `serve` follow the new paths (`deploy` hardcodes `project-reader/*` and `project-web/*` today)
- [x] Golden snapshot regenerated; release notes for the moved output
- [x] TASK-182's leftovers: `targetURL` → `<url>/<target>`, `url` defaults to
      `/`, `dist` to `dist` (TASK-162), the migration drops a
      `<url>/<dist>-<target>` URL, `resolveIntersectingUrl` removed

## Notes

- Design: [TASK-160](./TASK-160.md), "Output layout".
- The `dist` default becomes `dist` ([TASK-162](./TASK-162.md); the schema
  is TASK-180). Every GitLab project sets `dist: project` explicitly, so
  their output moves to `project/<target>/`.
- TASK-182 derives the targets' public URLs from this layout.
- Depends on TASK-166. Breaking, so it ships in a major release. It merges
  when ready: there is no hold (AGENTS.md, "Versioning", decided 2026-12-13).

## Findings

### 2026-12-28: decisions (the user, before implementation)

1. **epub, mobi and pdf publish their packaged file alone.** The tree it is
   made from is an intermediate, as TASK-160 drew it: `<dist>/epub/` holds
   `<identifier>.epub`, or with `--no-compile` the tree instead. sample, web
   and reader are their trees, and xml keeps its tree beside its document,
   whose images it names by path.
2. **`bber deploy` uploads `<dist>/<target>/` to `<bucket>/<target>/`**, and
   the derived URLs are `<url>/<target>`. A book deployed before 5.0 lands at
   new S3 keys on its next deploy (`…/<slug>/reader/` rather than
   `…/<slug>/project-reader/`). The old objects stay; nothing links to them.

### 2026-12-28: what changed

**b-ber-lib**
- `outputDirectory(dist, target)`: `<dist>/<target>`. `readBuildSettings`
  builds there; staged, its tree is `<dist>/.work/<target>-<run>/<target>/`
  with the packaged file beside it, and `staging.dist` and `staging.packages`
  are both `<dist>/<target>`. Unstaged, the packaged file goes in
  `<dist>/<target>` too (`bber xml`, `bber opf`, `bber cover`); nothing builds
  epub unstaged, which would zip a directory into itself.
- `dist` defaults to `dist`, `url` to `/` (TASK-162's decisions 8 and 9).
  `targetURL(url, target)` is `<url>/<target>`: `dist` no longer enters it, a
  target section's `dist` included.
- The migration of `base_url` and `reader_url`, in order: the URL `url` gives
  now → dropped, "Remove it"; the pre-5.0 derived URL,
  `<url>/<dist>-<target>` from the file's own `dist` (or the target
  section's), → dropped, "is where the `<target>` build was published before
  5.0 … its output is now in `<dist>/<target>/`, published at …"; b-ber's old
  localhost default → dropped with its warning, which every scaffolded
  project now gets, because `url` no longer gives that URL; anything else →
  `web.url`/`reader.url`. A `remote_url` at the old default is still dropped
  silently, so its `url` is `/`.
- `resolveIntersectingUrl` is removed (TASK-182 left it for 5.0).

**b-ber-tasks**
- `publish(ctx, { intermediateTree })` removes `<dist>/<target>` and puts the
  staged output there: the tree, unless it is intermediate and the build
  packaged it, then the packaged file. `settle` passes the same option, so an
  epub that EPUBCheck rejects is published as the `.epub` alone. The targets
  declare `intermediateTree` in `src/targets.ts` (epub, mobi, pdf).
- `clean` removes the target's directory and nothing beside it.
  `removeOutput`, with its `*.<target>` sweep of the directory above, is gone.
- The run warns once per requested target that still has a pre-5.0
  `<dist>-<target>/`, naming where the output is now, and leaves it alone.
  It still removes `.work` and `<dist>` when they are empty (a run whose
  targets all failed before writing anything).
- `bber deploy` runs one `aws s3 cp` per build, one after another, from each
  build's own `dist` (its section may set one) to `<bucket>/<target>`; epub,
  mobi, pdf and xml upload only their packaged file. It uploaded from the
  project's root, whatever `dist` said, before.
- `bber serve` serves `<dist>/<target>`: it already followed
  `readBuildSettings`.
- `bber new`'s `.gitignore` ignores `/<dist>/`, from the new project's
  config, instead of `/project*` and the root-level `*.epub`, `*.mobi`,
  `*.pdf`, `*.xml`.

### 2026-12-28: verification

Unit: `npm test` (2257 tests), typecheck. New or rewritten: `publish.test.js`
(an epub published alone, its tree with `--no-compile`, xml's tree and
document together, other targets' output untouched), `run.test.js` (the
output under `dist`, the pre-5.0 warning, an empty `dist` removed after a
failed run), `targets.test.js` (`intermediateTree` per target),
`deploy.test.js` (per-build uploads from each build's `dist`),
`config-schema.test.js` and `config-migration.test.js` (the URLs and the
pre-5.0 rule), `build-context.test.js`, and the templates' gitignore.

e2e (`nice -n 19`): 74 passed, 6 skipped (the `test.skip`s TASK-131 owns).
`bber-build-epub.spec.ts` checks `_builds/epub/` holds the `.epub` alone,
the tree with `--no-compile`, and reads the epub's structure from the
unzipped `.epub` (the system `unzip`: Node has no zip reader).

**Golden snapshot.** Regenerated from an empty `__golden__/`. epub is now
compared from its unzipped `.epub`, and is **byte-identical** to the tree
snapshot it had. web, reader and sample are unchanged. xml's document moved
from `xml/_root/` into `xml/` (`FILES.txt`'s one changed line), and its only
change is its 31 image paths, `{fixture}/_builds-xml/OPS/images/…` →
`{fixture}/_builds/xml/OPS/images/…`. The fixture's URLs do not move: it sets
`base_url: /` and an explicit `reader_url`, and its `remote_url` is the old
default.

### Risks the tests do not cover

- **Deployed books move.** 261 of the 266 GitLab projects that set `remote_url` set `reader_url:
  <remote_url>/project-reader`, which the migration now drops, so its next
  build points `books.json` and the manifest at `<remote_url>/reader`, and its
  next `bber deploy` uploads there. A build that is deployed without being
  rebuilt (or rebuilt by 4.x) still names `project-reader`. Links to the old
  S3 paths work only until someone deletes those objects.
- **A `<target>:` section's `dist`** puts that target's output in its own
  `dist`, and deploy uploads it from there. No fixture or GitLab project has
  one (TASK-162's survey).
- **An absolute `dist`** still breaks the reader build, before and after.

### Release notes (5.0)

- **b-ber-cli, b-ber-tasks:** every format's output is in
  `<dist>/<format>/`: `dist/epub/<identifier>.epub`, `dist/reader/`,
  `dist/web/`, `dist/xml/` (its tree and `<identifier>.xml`), and so on. It
  was `<dist>-<format>/`, with the `.epub`, `.mobi`, `.pdf` and `.xml` in the
  project root. A build writes and removes nothing outside `<dist>`, and
  warns about a `<dist>-<format>/` from before 5.0, which it leaves.
- **b-ber-tasks:** epub, mobi and pdf leave only the packaged file; their
  unpacked tree is kept only with `--no-compile`, in its place.
- **b-ber-lib:** `dist` defaults to `dist` (was `project`), and `url` to `/`
  (was `http://localhost:4000/`). `web.url` and `reader.url` default to
  `<url>/web` and `<url>/reader` (were `<url>/<dist>-web`, `-reader`).
  `targetURL(url, target)` drops its `dist` argument. `outputDirectory` is
  new. `resolveIntersectingUrl` is removed.
- **config.yml:** a `base_url` or `reader_url` that is the pre-5.0 URL of
  `<dist>-web`/`<dist>-reader` is dropped with a warning, so the target follows
  `url`. One at b-ber's old localhost default now warns too.
- **b-ber-tasks:** `bber deploy` uploads `<dist>/<format>/` to
  `<bucket>/<format>/`, from each format's own `dist`. A published book moves
  from `<bucket>/project-reader/` to `<bucket>/reader/` on its next deploy.
- **b-ber-templates:** `bber new`'s `.gitignore` ignores `/<dist>/`.
