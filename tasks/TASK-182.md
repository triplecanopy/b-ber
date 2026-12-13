# TASK-182: Derive every target's public URL from one url key

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #846 — https://github.com/triplecanopy/b-ber/issues/846
**Scope:** b-ber-tasks, b-ber-lib

## Description

From [TASK-162](./TASK-162.md): four URL keys become one.

`base_url`, `reader_url`, `remote_url` and `base_path` are hard to tell apart,
and two of them disagree in a way that breaks the reader (audit bug 5).
Under TASK-169's layout, `dist/` is published as a whole and each target lives
at `dist/<target>/`. So a target's URL defaults to `<url>/<target>/`, and
`<target>.url` overrides it, for example for a reader hosted elsewhere.
`serve` keeps overriding the URLs with its own, as today.

This fixes:
- **Bug 5:** the reader builds `books.json` from `remote_url` but its book URL
  from `reader_url`. It fetches `books.json` from the wrong place unless the
  two are equal, and falls back to `__SERVER_DATA__`.
- **Bug 6:** the dist directory's name leaks into public URLs. The webpub
  manifest's self link is `<remote_url>/<distDir>/manifest.json`.

## Subtasks

- [x] `url` and per-target URL derivation in the resolved config (under
      today's `<dist>-<target>/` layout; see Findings)
- [x] web, reader and the webpub manifests read the derived URLs
- [x] The reader's check that its URL is absolute `http` in production stays
- [x] Golden snapshot regenerated: not needed, the kitchen-sink fixture's
      output does not change (it sets both target URLs)

## Notes

- Depends on TASK-180 and TASK-169 (the layout the URLs assume). 5.0.
- Whether reader-react should keep both `books.json` and `__SERVER_DATA__` is
  a separate reader question ([TASK-162](./TASK-162.md) decision 11).

## Findings

### 2026-12-13: done for 4.x, under today's layout

TASK-169 has not started, and this had to ship in 4.x: #875 (TASK-181)
dropped `remote_url`, and each webpub manifest has since been based on its
own target's URL. 231 of the GitLab projects leave `base_url` unset, so
their **web** manifest moved from their S3 `remote_url` to `web.url`'s
localhost default. So this does the part that works with each target in
`<dist>-<target>/`, and leaves the layout change to TASK-169.

**What `remote_url` was.** Read from `fa43a7b6` (the parent of #875) and
the GitLab projects: the URL that the project root's output directories
are served from, the public side of `bucket_url`. `bber deploy` uploads
`project-reader/*` and `project-web/*` from the project root to
`bucket_url`, and `reader_url` is `<remote_url>/project-reader` in 261 of
the 266 projects that set `remote_url`. The old web manifest's links came
out at `<remote_url>/project-web/…` because `resolveIntersectingUrl`
joined `remote_url` onto the file's absolute path at the project's
directory name, which matched the S3 key.

**What it is now.**
- `url` (top level only): where the project is published. Default
  `http://localhost:4000/`, `remote_url`'s, not TASK-162's `/` (decision
  9), so a project that sets nothing gets the old target URLs.
- `web.url` and `reader.url` have no default of their own. `resolveConfig`
  fills each one no layer sets with `targetURL(url, dist, target)`:
  `<url>/<dist>-<target>`, from that target's own `dist` (a `<target>:`
  section may change it). A relative `dist` is kept as a path, `./out/`
  as `out`; one outside the project, absolute or with `..`, can only give
  its last name. A section's `url` overrides. `serve` still sets both.
- `bber new` writes `url` and leaves the two target URLs out, so they
  follow it.

**Migration** (`ConfigMigration.ts`):

| Old | What happens |
| --- | ------------ |
| `remote_url` | `url`, with a warning. Silent at `http://localhost:4000/`. A `url` already set wins |
| `reader_url`, `base_url` equal to what `url` gives (trailing slash aside) | dropped, "is the URL `url` gives `reader.url` (…). Remove it" |
| the same at b-ber's old default | dropped. Silent when `url` gives the same; otherwise "is b-ber's old default, and is ignored: `web.url` follows `url` (…)" |
| anything else | `reader.url`, `web.url`, as before |

The old default is dropped rather than kept because scaffolded projects
pinned it: kept, it would pin localhost into a project published on S3,
which is the bug this fixes. The comparison uses the same file's
`url`/`remote_url` and `dist`.

**Also fixed:** `books.json` lost a relative `reader.url`'s leading slash
(`Url.trimSlashes`), as it did `remote_url`'s. No GitLab project has a
relative reader URL, so nothing changes there.

### 2026-12-13: the GitLab differential against `fa43a7b6`

Every GitLab project with a `_project/_markdown` that parses (265), built
for `web` and `reader` with `bber build <target> --no-compile`, in APFS
clones, once with `fa43a7b6` (in its own worktree) and once with this
branch. Scripts in the session scratchpad (`run.js`, `compare2.js`,
`fields.js`), not committed. Each clone keeps the project's directory
name, which the old `resolveIntersectingUrl` depended on.

| | web | reader |
| - | --: | --: |
| built on both sides | 198 | 231 |
| failed on both (the projects' own errors: no cover, an unknown theme, …) | 66 | 33 |
| failed only on `fa43a7b6` | 1 | 1 |
| failed only on this branch | 0 | 0 |

The one is `tc-bber-theme`, which #875 made build (TASK-181).

The comparison is of URLs, not bytes: random ids, cover names, file order
in the manifests and the reader app's bundle differ between any two runs.
For each output file, every absolute URL that names a file of the build is
reduced to the part before that file's path, and the sets are compared.
The fields the reader and readers of the manifests use were compared
exactly.

| Field | Same as `fa43a7b6` | Different |
| ----- | -----------------: | --------: |
| web manifest, self link and links | 189 | 9 |
| reader manifest, self link | 231 | 0 |
| reader manifest, links | 199 | 32 |
| reader `index.html`: `bookURL`, manifest `<link>`, asset URLs | 230 | 1 |
| reader `projectURL`, `books.json` `url` and `cover` | 0 | 231 |
| web pages, scripts and search index | 27 | 171 |

Every difference, by cause:

**Kept from #875 (TASK-181), on purpose:**
- `books.json` and `projectURL`, 230 projects:
  `https://s3.amazonaws.com/b-ber-projects-production/a-heavy-nonpresence/epub/5d92…`
  → `…/a-heavy-nonpresence/project-reader/epub/5d92…`. Audit bug 5: the
  reader looks for `api/books.json` under `projectURL`, where the build
  writes it.
- reader manifest links, 32 projects whose `remote_url` and directory name
  have nothing in common: `http://localhost:4000/<the build machine's path>/b-ber-draggable/project-reader/epub/…`
  → `http://localhost:4000/project-reader/epub/…`.
  Audit bug 6.
- web manifest, the 9 projects that set `base_url`: it is based on
  `web.url`. 6 set `/` (`all-directives-final` and its three copies under
  `b-ber-test-*`, `calebwaldorf/inline-figure-bug`, `gallery-example`):
  `<remote_url>/project-web/text/…` → `/text/…`. 3 set an S3 URL with the
  project's name twice (`b-ber-threems-test-one`, `-two`,
  `bber-threems-becca-test`), and get that URL.

**This task's output changes:**
1. **The web build's links follow `url`** in the 170 projects that leave
   `base_url` unset (or at its default) and set an S3 `remote_url`: the
   table of contents, prev/next, index, the search worker and the search
   index. `http://localhost:4000/project-web/text/…` →
   `https://s3.amazonaws.com/b-ber-projects-production/a-heavy-nonpresence/project-web/text/…`.
   This is what makes one URL per target possible: on `fa43a7b6` these
   projects' web pages used the localhost default while their manifest
   used `remote_url`, so no one URL could keep both. The deployed pages
   linked to localhost, which works for nobody else. It is a correction,
   but it is the largest change, and a judgment call (below).
2. **`lorem-ipsum-gravida/media`** sets `base_url` at the old localhost
   default and an S3 `remote_url`: the same as 1, with the "old default"
   warning.
3. **`bber-test-project-4`** (a 2018 test) sets a `remote_url` that is a
   book's reader URL (`…/bber-test-project-4/project-reader/epub/bber-test-project-4`)
   and no `reader_url`. Its reader URLs were the localhost default and are
   now `<remote_url>/project-reader`, which exists nowhere, nor did the
   localhost one once deployed. Four more projects set `remote_url` like
   this (`a-test-bber-project`, `bber-project-test-3`,
   `xxxxxeeeeeeeennnnnnnccccc`) or to `http://localhost:3000`
   (`tc-bber-theme`); the first three fail to build on both sides, and
   `tc-bber-theme`'s URLs become `http://localhost:3000/project-<target>`.

Nothing else differs. In particular the 189 web manifests are `fa43a7b6`'s
again, and every reader manifest's self link is.

**Warnings**, counted over the web builds' logs: 244 "`remote_url` is now
`url`", 239 "`reader_url` is the URL `url` gives `reader.url`", 10
"`base_url` is now `web.url`", 1 "`base_url` is the URL `url` gives", 1
"`base_url` is b-ber's old default".

**Kitchen-sink.** It sets `base_url: /` and
`reader_url: http://localhost:4000/kitchen-sink-reader`, which differ from
what `url` gives (`…/_builds-web`, `…/_builds-reader`), so both stay, and
the golden test passes unchanged. The content server's
`/kitchen-sink-reader/` mapping is untouched. The full e2e suite passes
(cli and chromium: 52 passed, 6 skipped, each a `test.skip` in the specs).

### Decisions to confirm

1. **The web build's links follow `url`** (output change 1). The
   alternative, keeping the localhost default for web pages, means two
   URLs for one target again.
2. **`url` defaults to `http://localhost:4000/`** in 4.x, not `/`.
3. **Old-default `base_url`/`reader_url` are dropped**, so they follow
   `url`, rather than kept as written.
4. **`resolveIntersectingUrl` is kept**, unused: it is exported from
   b-ber-lib's utils, and removing it is an API change for 5.0.
5. **The five projects with a `remote_url` that is not a deploy root** get
   URLs under it, as above, with no special case.

### Left for TASK-169 (5.0)

- `targetURL` becomes `<url>/<target>`, when the output moves to
  `<dist>/<target>/`. Nothing else reads the layout.
- `url`'s default becomes `/` (TASK-162 decision 9). The reader's
  production check for an absolute `http` URL stays.
- The migration's "the URL `url` gives" test is made against today's
  derivation. Once the layout moves, a `reader_url` of
  `<remote_url>/project-reader` no longer equals the derived URL and would
  be kept, pointing at the old directory. TASK-169 should drop
  `<remote_url>/<dist>-<target>` as well, with the layout warning.
- `deploy` still uploads `project-reader/*` and `project-web/*` from the
  project root and ignores `dist` (audit bug 7).
- Remove `resolveIntersectingUrl`.
