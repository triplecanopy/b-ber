# TASK-171: Add a bber toc command to update the navigation files

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #834 — https://github.com/triplecanopy/b-ber/issues/834
**Scope:** b-ber-cli, b-ber-tasks, b-ber-lib

## Description

From [TASK-160](./TASK-160.md): the explicit replacement for the build's automatic append to
`toc.yml`, which was always error-prone.

`bber toc` adds the Markdown files missing from the project's navigation
files, and reports entries that have no file. It doesn't delete them, because
nested structures can't be rewritten safely. `--dry-run` lists the changes
without writing them. `bber generate` already appends to `toc.yml` and the
overrides, so the two share the writer.

## Subtasks

- [x] The command, with `--dry-run`
- [x] Share the writer with `bber generate`
- [x] Writes to whichever navigation files apply: `<target>.yml` today, the configured `navigation` files after TASK-172
- [x] Tests on a temp project: missing files added, nested structure kept, nothing deleted
- [x] The build's append: one write per file, in a stable order (found in TASK-172 and TASK-173)

## Notes

- Design: [TASK-160](./TASK-160.md), "A build never writes to the source tree".
- Independent of the rest of the plan. The description said it could ship in
  a 4.x minor; that is moot, the next release is 5.0.0 (AGENTS.md,
  "Versioning").

## Findings

### 2026-12-18: the command

`bber toc [--dry-run]`, plus the config flags and `--config` that `bber
build` takes, so that `--navigation` names the same file for both. For each
navigation file a build reads, it appends the pages it leaves out and lists
the entries that name no page:

```
info  toc added 3 to [_project/toc.yml] (read by epub, mobi, pdf, web, sample, xml):
      - 7
      - a
      - b
warn  toc [_project/toc.yml] lists pages with no Markdown file. Remove them by hand:
      - gone
info  toc [_project/reader.yml] (read by reader) lists every Markdown file
error toc 1 navigation entry has no Markdown file
```

With `--dry-run` it says "would add" and writes nothing. It reads every file
before it writes any, so a file it can't read (not a list, a `section:` with
nothing under it) stops it with nothing written.

**Which files.** Each target's resolved `navigation` (TASK-172), once each,
in target order, with the targets that read it: config.yml, its `<target>:`
sections and the command line's overrides, with a `<target>.yml` still read
by its name through `readNavigation`, so the fallback's warnings print as
they do for a build. That is b-ber-tasks' `navigationFiles`, which `bber
generate` now uses too. A missing `toc.yml` is created, as a build's
`ensure` creates it; a missing file config.yml names is reported and not
created (a build stops on it).

**Decision: exit 1 when an entry names no page, or a named file is missing,
with or without `--dry-run`.** A build fails on both (the opf step's "must
be removed manually"; TASK-172's missing-file error), and only the author can
fix them, so a CI step running `bber toc --dry-run` catches what would break
the build. Pages it would add do not fail it: that is what the command is
for, and a build adds them too until TASK-170. A `--check` that also fails on
those is a possible follow-up if CI wants "the navigation is complete".

### What "missing" means

The build (`opf/Navigation.ts`, `compareXhtmlWithYaml`) compares the XHTML
in the target's `OPS/` with the flattened navigation (every entry at every
depth of `section`, by name). The XHTML is:

| Page | Made by | Build appends it | `bber toc` adds it |
| ---- | ------- | ---------------- | ------------------ |
| each file in `_markdown` | render | yes | yes |
| `toc` | opf | yes | no |
| `cover` | cover (targets with a cover page) | yes | no |
| `figures-titlepage` | loi, when there are figures | yes | no |
| `notes` | footnotes, when there are notes (with `linear: false`, `in_toc: false`) | yes | no |
| `figure<id>`, `figure-<id>` | loi, one per figure | no (left out by name) | no |

**render renders every file in `_markdown`**, whatever its extension, and
names the page after the file less a `.md`. The spine (`Spine.create`) only
adds the `.md` files. So `bber toc`'s pages are b-ber-lib's `renderedPages`:
the `.md` files in glob order (the order the spine adds them), then any
other non-dot file, by name. Two GitLab books have a page with no extension
in `_markdown` (`on-monument-avenue`, `i29-pires`), both listed.

**Decision: `bber toc` adds Markdown pages only, not the four pages b-ber
generates.** It can't know whether a book has figures or notes without
rendering it, and the build's append of `toc` and `cover` is the error-prone
part: it puts them at the *end* of the file, so the next build's spine has
the cover after the colophon. The build adds `figures-titlepage` and `notes`
to the spine itself, so leaving them out of the file loses nothing. On the
GitLab corpus the build appended `toc` to 23 files and `cover` to 24 (21
projects each), `figures-titlepage` to 15 (8) and `notes` to 13 (9); 23
projects in all.

For the same reason, an entry is not reported as having no page when it names
one of these: `toc`, `cover`, `notes`, or anything starting with `figure` (a
figure's page is `figure<id>` or `figure-<id>`, from its directive's id). The
build would report a stale one (e.g. `figures-titlepage` in a book with no
figures; one GitLab project); `bber toc` can't tell it from a real one.

### The shared comparison and writer

- **b-ber-lib** (`Spine.ts`): `flattenNavigation(entries)` and
  `compareNavigation(entries, pages) → { missing, redundant }`, which
  `Spine.create`, the opf step and `bber toc` all use; `markdownPages(src)`
  (the spine's `.md` files) and `renderedPages(src)` (render's). The spine's
  `flattenYAML` method calls `flattenNavigation`.
- **b-ber-tasks** `src/toc/write.ts`: `appendToNavigation(file, additions)`,
  the one way anything adds to a navigation file: `bber generate`, `bber toc`
  and the opf step.
- **b-ber-tasks** `src/toc/index.ts`: `navigationFiles(config, overrides)` and
  the `toc` task. The CLI's `toc` command reads config.yml and calls them.

**The build's append, changed in two ways** (intended output changes):

1. **Order.** It ran one `fs.appendFile` per page, concurrently, so the order
   varied from run to run, and the next build's spine with it (TASK-172 and
   TASK-173 measured 31-32 files differing only in order between two runs of
   `main`). It is one write per file now, in the order this build's spine
   holds the pages, which is where it put the ones the file left out, so the
   next build reads the same order. Pages the spine does not hold (`toc`,
   `cover`) follow, in the order glob finds them. `bber toc` uses the same
   order for the Markdown pages.
2. **Quoting.** A name YAML would read as something else is single-quoted.
   Pages named `1.md`…`6.md` were appended as `- 1`, the number 1, which
   matches no file name: every build appended them again, and the next one
   failed on the entries with no file. The GitLab books that have such pages
   quote them by hand (`- '1'`).

The build still appends, with the same warning, and still fails on entries
with no file after it has appended; that is TASK-170's to change. The append
now completes before the failure is thrown (it raced it).

### GitLab corpus (2026-12-18)

All 264 projects with a `config.yml`, read-only; each in its own APFS clone
under the session scratchpad (`t171/`: `build-appends.js`, `toc-appends.js`,
`compare.js`, `compare-head.js`). Not committed.

**`bber toc` against what `main` (`212bd7b6`) appends.** One clone per
project built for all seven targets in turn (`bber build <target>
--no-compile`) with `main`; another clone run through `bber toc --dry-run`,
`bber toc`, `bber toc --dry-run` with this branch. The text each appended to
each navigation file, compared as sets of names:

| | |
| - | -: |
| projects | 264 |
| … where every Markdown page a build appended, `bber toc` added too | **264** |
| … where they agree exactly (Markdown pages) | 235 |
| … where `bber toc` adds more | 29 |
| entries `bber toc` adds | 893, to 88 files in 53 projects |
| entries `main`'s builds append | 619, 75 of them the generated pages above |
| `--dry-run` wrote a file | 0 |
| the second `--dry-run` found something to add | 0 |

The 29 are all projects whose every build fails before the opf step (21 at
cover, 8 at sass), so no build appended anything; `bber toc` adds the 349
pages they leave out. Before the quoting fix, two projects (`into-weird-weather`,
`pina-colada`, pages `1`-`6`) had something to add on every run.

**Exit codes**: 256 projects exit 0, 8 exit 1:

- 4 where a build fails on the same entries ("must be removed manually"):
  `alles`, `alles-december`, `gallery-example`, `i26-p-o-c-variable`;
- 2 whose builds fail earlier, at cover or sass: `aconite-my-roots-p-o-c`,
  `b-ber-test-1`;
- `b-ber-template-new`, whose config.yml has unfilled `%PLACEHOLDER%`s and
  doesn't parse (its builds fail on it too);
- `on-monument-avenue-deprecated`, whose `toc.yml` has an empty `- section:`.
  Its builds fail with `Cannot read properties of null (reading 'reduce')`
  from the spine; `bber toc` now says which file has the `section`.

One project's build fails on an entry `bber toc` does not report:
`b-ber-testing/soundcloud-directive`'s `reader.yml` lists
`figures-titlepage`, and the reader build has no figures page.

**This branch's builds against `main`'s**, the same seven builds per project
in a third clone:

| | |
| - | -: |
| builds (264 × 7) whose exit code differs | 0 |
| navigation files appended to | 92, the same on both |
| … whose appended names differ, as sets | 0 |
| … in order only | 32 (22 projects) |
| … where the Markdown pages are not in the order `bber toc` adds them | 0 |

Those 22 projects built a second time with this branch: all 43 files they
append to came out byte-identical. The order-only differences are `main`'s
concurrent appends; `pina-colada`'s also differ in quoting (`- '1'`).

Every check and e2e test passes with the golden output unchanged:
kitchen-sink lists all its pages, so no build appends to it.

### Release notes (5.0)

- **b-ber-cli:** `bber toc [--dry-run]` adds the Markdown files missing from
  every navigation file a build reads, and lists the entries that name no
  file, which it never removes. It exits 1 when there are any.
- **b-ber-tasks:** a build that adds missing pages to a navigation file adds
  them in reading order, in one write, and quotes a name YAML would misread
  (`- '1'`). The order used to vary from build to build.
- **b-ber-lib:** `flattenNavigation`, `compareNavigation`, `markdownPages` and
  `renderedPages` are exported. **b-ber-tasks:** `toc` and `navigationFiles`.

### Follow-ups

- **TASK-170** can warn with `compareNavigation(entries,
  renderedPages(src)).missing`, which is exactly what `bber toc` adds, and
  point at `bber toc`. It should drop the generated pages rather than warn
  about them: `figures-titlepage` and `notes` reach the spine anyway, and
  `toc` and `cover` only ever landed at the end of the file. The failure on
  entries with no file stays.
- The spine adds only `.md` files from `_markdown`; render renders every
  file there. A page with no extension that the navigation leaves out is
  rendered but not in the spine.
- An unquoted number in a navigation file (`- 5`) never matches `5.md`:
  `flattenNavigation` keeps the number. Coercing it to a string would change
  which builds fail.
- `bber toc --check`, to fail CI when pages are missing too (above).
