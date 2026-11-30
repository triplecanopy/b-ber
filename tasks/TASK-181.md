# TASK-181: Migrate old config.yml keys when the file is read

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #845 — https://github.com/triplecanopy/b-ber/issues/845
**Scope:** b-ber-lib

## Description

From [TASK-162](./TASK-162.md): existing projects keep working. Old keys are read and mapped
to the new ones when `config.yml` is loaded, with one warning per old key
naming its replacement. The mapping stays for at least one major release.

The mappings, from [TASK-162](./TASK-162.md)'s key set:

| Old | New, or what happens |
| --- | -------------------- |
| `base_url`, `reader_url` | `web.url`, `reader.url` |
| `remote_url` | dropped in favour of `reader.url`; if the two differ, warn and use `reader_url` |
| `private` | `noindex` |
| `layout`, `downloads` | `reader.layout`, `reader.downloads` |
| `ui_options` | `reader.controls` (flat booleans) |
| `group_footnotes: false` | `footnotes.numbering: book` |
| `pdf_options` | `pdf.calibre`, keys camelCased |
| `bucket_url` | `deploy.bucket` |
| `ibooks_specified_fonts: false` | warn: the OPF now always writes `true` |
| `themes_directory` other than `./themes` | warn: rename the directory to `themes/` (`tc-bber-theme` does this) |
| `autoprefixer_options` | warn: use a browserslist config (no GitLab project has a custom list) |
| `env`, `cache`, `base_path`, `builds`, `ignore`, `uglify_options`, `remote_javascripts`, `remote_stylesheets` | removed: one grouped warning naming them |

Every scaffolded project pins every default, so a naive migration would warn
about up to 18 keys per project. A key whose value is the old default is
dropped silently.

## Subtasks

- [x] The mapping, with a test for every row
- [x] Silent for a key set to its old default; one grouped warning for removed keys
- [x] Run it over the GitLab projects (`gitlab-projects/_survey/`): every `config.yml` migrates without an error, and the warnings match an expected list
- [ ] Optional: `bber config migrate`, which writes the new form back. Not required. Not done: each warning already names the line to write

## Notes

- The `<target>.yml` fallback is TASK-172's, not this task's.
- Ships in the same release as TASK-180.

## Findings

### 2026-11-30: how it was done

`b-ber-lib/src/ConfigMigration.ts`, `migrateConfig(raw)`, run on every
config file before TASK-180's check: config.yml, a `--config` file, and the
command line's flags, so `--base_url` still works. It returns the new form
and its warnings; `parseConfig` prints each one with the file's name.

| Old | What happens | Silent when |
| --- | ------------ | ----------- |
| `base_url`, `reader_url` | `web.url`, `reader.url` | at the old defaults |
| `remote_url` | dropped: the reader uses `reader.url` for it, naming that URL, or saying they were the same | `http://localhost:4000/` |
| `private` | `noindex` | `false` |
| `layout`, `downloads` | `reader.layout`, `reader.downloads` | `columns`, `[]` |
| `ui_options` | `reader.controls`, flat, keeping the buttons turned off. Keys other than `navigation` are named as ignored. `header_icons.downloads: false` with downloads listed empties `reader.downloads`, which is what readers saw | every button on |
| `group_footnotes` | `false` → `footnotes: { numbering: book }` | `true` |
| `pdf_options` | `pdf.calibre`, the names camelCased (`paper_size` → `paperSize`) | `{}` |
| `bucket_url` | `deploy.bucket` | never |
| `ibooks_specified_fonts` | dropped: the OPF always writes `true` | `true` |
| `themes_directory` | dropped: rename the directory to `themes/` | `./themes`, `themes`, `themes/` |
| `autoprefixer_options` | dropped: the browserslist config | the old default |
| `remote_javascripts`, `remote_stylesheets`, `cache`, `base_path`, `env`, `builds`, `ignore`, `uglify_options` | dropped, with **one** warning naming all of them | `[]`; `true`; `/`; `development`; `[]`; `[]`; `{}` |

A renamed key whose new key is also set keeps the new one, and says the old
one is ignored. `private` and `group_footnotes` are migrated inside a
`<target>:` section too, named by their path (`epub.private`).

The rows for the keys TASK-183 removes landed in its commits, each with its
removal, so that no warning said something the build did not yet do.

**Not done:** `bber config migrate`. Every warning names the line to write
(`` Replace it with `reader.url: "…"` ``), which covers most of it.

**Golden output.** The kitchen-sink fixture keeps its old keys (TASK-184
converts it), so the golden test builds through the migration. Two intended
changes, each in its own commit with the snapshot regenerated:

| Commit | Golden files |
| ------ | ------------ |
| drop `remote_url` for `reader.url` | `reader/api/books.json` (`url`, `cover`), `reader/index.html` (`projectURL`), and every link in `reader/manifest.json` and `web/manifest.json`: `http://localhost:4000/kitchen-sink-reader/…` where it was `http://localhost:4000/…` |
| base each webpub manifest on its own target's URL | the reader manifest's links lose `{fixture}/_builds-reader/` (the build machine's path); the web manifest's are `web.url`'s, `/` in the fixture |

### 2026-11-30: run over the GitLab projects

Every `config.yml` the survey finds, 264, read with yawn-yaml as
`readConfig` does, migrated and checked with the built b-ber-lib (scratch
script, not committed). The projects were only read.

- **Every file migrates without an error.** One does not parse, as on
  `main`: `b-ber-template-new` (bad indentation at line 8, known since
  TASK-162).
- **No check errors**: no value of the wrong kind in any project.
- **Every project gets at least one warning**: every one sets
  `remote_url`, `bucket_url` or another key a scaffold pinned at a value that
  is not the default.

The expected list, every warning, with values masked and its count:

| Count | Warning |
| ----: | ------- |
| 242 | `` `remote_url` is dropped: the reader uses `reader.url` (…) for what it did. Remove it `` |
| 238 | `` `bucket_url` is now `deploy.bucket`. Replace it with `deploy.bucket: …` `` |
| 237 | `` `reader_url` is now `reader.url`. Replace it with `reader.url: …` `` |
| 191 | `` `autoprefixer_options` is no longer used: the stylesheets are prefixed for the browsers in the project's browserslist config (…), or b-ber's when there is none. Remove it `` |
| 179 | `` `base_path` is no longer used, and is ignored. Remove it `` |
| 164 | `` `downloads` is now `reader.downloads`. Replace it with `reader.downloads: …` `` |
| 142 | `` `ui_options` is now `reader.controls`. Replace it with `reader.controls: …` `` |
| 71 | `` `ui_options` is now `reader.controls`. `ui_options.autoprefixer_options`, `ui_options.browsers`, `ui_options.flexbox` are not reader controls, and are ignored. Replace it with … `` |
| 51 | `` `ibooks_specified_fonts` is no longer used: the OPF always writes `ibooks:specified-fonts` as true, so Apple Books keeps the theme's fonts. Remove it `` |
| 47 | `` `base_path`, `builds` are no longer used, and are ignored. Remove them `` |
| 8 | `` `base_url` is now `web.url`. Replace it with `web.url: …` `` |
| 6 | `` `layout` is now `reader.layout`. Replace it with `reader.layout: …` `` |
| 6 | `` `cache`, `base_path` are no longer used, and are ignored. Remove them `` |
| 5 | `` `group_footnotes` is now `footnotes`. Replace it with `footnotes: {"numbering":"book"}` ``: the five published books TASK-162 names |
| 3 | `` `builds` is no longer used, and is ignored. Remove it `` |
| 3 | `` `base_path`, `env` are no longer used, and are ignored. Remove them `` |
| 2 | `` `ui_options` is now `reader.controls`. `header_icons.downloads: false` hid the downloads, so `reader.downloads` is now empty. … ``: `announcing-triple-canopys-new-website` and `b-ber-testing/video-spread-autoplay` |
| 1 | `` `cache`, `base_path`, `ignore` are no longer used, and are ignored. Remove them `` (`a-heavy-nonpresence`) |
| 1 | `` `cache`, `base_path`, `builds` are no longer used, and are ignored. Remove them `` |
| 1 | `` `pdf_options` is now `pdf.calibre`. … `` (`b-ber-testing/b-ber-pdf-options-test`) |
| 1 | `` `themes_directory` is no longer used: a project's themes are in `themes/`. Rename "./my-themes" to `themes`, and remove the key `` (`tc-bber-theme`) |
| 1 | `` `baseurl` is not a config key. It is ignored `` (`tc-bber-theme`) |
| 1 | `` `web_url` is not a config key. It is ignored `` (`editorial-projects/b-ber-cache-test-3`) |

Things the survey had not found: 71 projects, not 68, have autoprefixer's
options indented into `ui_options` by mistake; one project nested under
`b-ber-testing/` sets `pdf_options`, so "no GitLab project sets
`pdf_options`" (TASK-165) held only for the top-level projects; and two
projects, not one, hide the downloads button.

### 2026-11-30: the build differential, TASK-180 to TASK-183 together

TASK-165's real-CLI harness, extended (scratch, not committed): every
GitLab project with a `_markdown` (239) built for all seven targets with
`bber build <target> --no-compile`, in APFS clones, once with `origin/main`
(`b86a26b8`, built in a separate worktree) and once with this branch: 1,673
builds a run. Each build records its exit code, its log, and a hash of
every file in the project afterwards, normalized as before. This run also
hashes each file a second time with the **intended** changes normalized
away, in both runs, so that what is left over is unintended:

- the robots meta in the epub, mobi, pdf, sample and xml pages;
- `ibooks:specified-fonts` `false` → `true`;
- reader `index.html`: `basePath`, `cache` and `projectURL`, and `uiOptions`
  compared as the five controls;
- `api/books.json`: `url` and `cover`, and `ui_options` as the controls;
- `manifest.json`: each link's URL up to the target's directory.

Every target builds in turn in the same clone, so a snapshot holds the
earlier targets' directories too; the normalization goes by the file's
directory, not the build. Logs differ in every build, by the migration's
warnings, and were not compared.

**Baseline noise.** Three baseline runs differ from each other only in the
navigation files the build appends to (`_project/*.yml`, 18–19 projects),
the race TASK-165 recorded.

**Results** (the final head against two baseline runs):

| | Builds |
| - | -----: |
| identical, every file | 229 |
| differing only in the intended changes | 1,401 |
| differing otherwise | 43, all below |

What is left over, each explained:

| Projects | What | Why |
| -------- | ---- | --- |
| 18 | `_project/toc.yml` and the `<target>.yml` files | the baseline noise above |
| `tc-bber-theme` | every target **failed** on `main` and **builds** now: exit 1 → 0, and all its output is new | its theme was in `./my-themes` (`themes_directory`), and failed to compile ("Can't find stylesheet to import"). Its directory isn't read now, so b-ber warns that it cannot find `tc-theme-crimson` and builds with b-ber-theme-serif. The migration tells it to rename the directory |
| `announcing-triple-canopys-new-website` | reader `index.html` and `api/books.json` list no downloads | it hid the downloads button and listed two downloads; the migration empties `reader.downloads`, so readers still see no downloads |
| `all-directives-final`, `gallery-example` | `project-web/manifest.json`: links are `/…` | they set `base_url: /`; the web manifest is now based on `web.url` |

**The intended changes, in the GitLab projects:**
- **No robots meta** in the books' pages: 206 projects' epub, mobi, pdf,
  sample and xml pages.
- **`ibooks:specified-fonts` `true`**: the OPF of 18 projects, every target.
- **reader `index.html`**: in every reader build, `__SERVER_DATA__` loses
  `basePath` and `cache`, and `projectURL` is `reader.url` instead of
  `remote_url`, the URL the reader looks for `api/books.json` under, where
  the build writes it. `uiOptions` is written from the controls: the 71
  projects with autoprefixer's options in `ui_options` lose those keys, and
  key order follows the controls.
- **`api/books.json`**: the book's `url` and `cover` are under `reader.url`
  (`…/<project>/project-reader/epub/<id>`), where `remote_url` gave
  `…/<project>/epub/<id>`, a directory the build does not write.
- **`manifest.json`**: links are the target's URL and the file's path. For
  the reader, `reader.url`, which gives the links `main` gave in the S3
  projects, and a self link without the output directory twice. For web,
  `web.url`: most projects leave it at its default,
  `http://localhost:4000/project-web`, where `main` used their S3
  `remote_url`. The web build's other links already used `web.url`.
- **CSS: no change in any project.** Reading the browserslist config instead
  of `autoprefixer_options` changed no stylesheet, including the six
  projects whose `overrideBrowserslist` the old merge padded.

**A bug the first run caught.** Dropping `remote_url` for `reader.url` as
is, the manifests' base, broke the reader's self link
(`…/project-reader/project-reader/manifest.json`) and pointed every web
manifest link into the reader's directory, in 174 projects. The manifests
now take the target's own URL (the commit "base each webpub
manifest on its own target's URL"), which is also TASK-162's audit bug 6,
in part. A second run found file names with spaces unescaped
(`2c copy.png`), which `URL` used to escape; they are escaped again.
