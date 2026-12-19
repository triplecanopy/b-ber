# TASK-170: Stop builds from writing to the source directory

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #833 — https://github.com/triplecanopy/b-ber/issues/833
**Scope:** b-ber-tasks, b-ber-lib, b-ber-cli, b-ber-testing

## Description

A 5.0 breaking change from [TASK-160](./TASK-160.md)'s Plan step 6.

Only `bber new` and the commands that exist to edit a project write to the
source directory. Today `bber build` writes to it in four places:

| Where | Today | After |
| ----- | ----- | ----- |
| `cover` | generates a cover into `_images/`, prunes old ones, rewrites `metadata.yml` | generated into `.work/` for that run; `metadata.yml` only read |
| `opf/Navigation.ts` | appends Markdown files missing from the navigation to it | warns, and points at `bber toc` (TASK-171) |
| `sass` | copies the theme's fonts and images into `_fonts/` and `_images/` | copies them straight into the build |
| `State` at import | creates `_media/` and the themes directory | a missing optional directory reads as empty |

## Subtasks

- [x] cover
- [x] Navigation: warn instead of appending
- [x] sass
- [x] No directories created on load
- [x] A boundary test that a build leaves the source tree byte-for-byte unchanged

## Notes

- Design: [TASK-160](./TASK-160.md), "A build never writes to the source tree".
- TASK-171 should land first, so the warning has a command to point at.

## Findings

### 2026-12-19: every write a build made, and what replaced it

Found by reading every `fs` write in b-ber-tasks, b-ber-lib and b-ber-cli
that a `bber build` reaches, and confirmed by hashing each GitLab project
before and after a build of each target (below). There were nine, not four:

| Where | Wrote to the project | Now |
| ----- | -------------------- | --- |
| b-ber-cli `build` → b-ber-lib `utils.ensure` | created `src` and its `_fonts`, `_images`, `_javascripts`, `_markdown`, `_media`, `_stylesheets`, the `themes` directory, an empty `toc.yml` and the scaffold's `_javascripts/application.js`, wherever they were missing | not called. A missing directory reads as empty; a missing `src` stops the build ("Project directory … does not exist", which `ensure` had made unreachable) |
| b-ber-lib `readAudioVideo` (`loadProject`) | created `_media` | no `_media` is no audio or video |
| b-ber-lib `readTheme` (`loadProject`) | created the `themes` directory | searched whether it exists or not |
| b-ber-lib `readBuildSettings`, `Spine` | (relied on `ensure`'s empty `toc.yml`) | a missing `toc.yml` reads as empty: the spine is every Markdown file, as before. A navigation file config.yml names still has to exist (TASK-172) |
| b-ber-tasks `cover` | drew a cover into `_images` where metadata.yml listed none, deleted the covers it had drawn there before, and rewrote metadata.yml to list it | drawn into the build's `OPS/images/`, and listed in that build's copy of the metadata (`metadataWithCover`), which the OPF, web, reader and the summary read. metadata.yml is only read |
| b-ber-tasks `copy` | created `_images`, `_fonts` and `_media` | skips a directory the project lacks. When the build drew its cover, it leaves out the `__bber_cover__*` files earlier versions drew into `_images`, which the deletion above used to keep out of the build |
| b-ber-tasks `sass` | copied the theme's `fonts/` and `images/` into `_fonts` and `_images`, for `copy` to take | copied into `OPS/fonts/` and `OPS/images/`, leaving out a file the project has under the same name, which `copy` copies next: the project's file still wins |
| b-ber-tasks `scripts` | (relied on `ensure`'s `application.js`) | uses the scaffold's `application.js` from b-ber-templates where the project has none; reads a missing `_javascripts` as empty |
| b-ber-tasks `render` | (relied on `ensure`'s `_markdown`) | a missing `_markdown` renders nothing |
| b-ber-tasks `opf/Navigation.ts` | appended the pages missing from the navigation file to it | warns, once, with the list, and points at `bber toc` (below) |

**`bber cover`** ran the build's cover step, so it lost its purpose; it now
runs `saveCover`: where metadata.yml lists no cover it draws one into
`_images`, removes the ones drawn there before, and lists it in metadata.yml,
as a build used to. Where one is listed it changes nothing (it used to write
`cover.xhtml` into `project-epub/`, which nothing read). It fails, writing
nothing, when there is no metadata.yml to list the cover in. The yawn-yaml
defect that corrupts a folded value in metadata.yml (pinned in
`cover.test.js`) now only reaches `bber cover`.

**What a build still writes outside its output directory**, both in the
project root, not the source directory, and both TASK-169's to move:

- the packaged file, `<identifier>.epub`/`.mobi`/`.pdf` and xml's
  `<uuid>.xml`, written to the working directory;
- `clean` deletes every `*.<target>` file in the directory above `dist`,
  whatever wrote it. 15 GitLab projects have such a file committed (14
  `<uuid>.xml`, one `.epub`), which a build of that target deletes.

**Decision: a generated cover is drawn into the build's own `OPS/images/`,
once per target, not into a `.work/` directory.** `.work/` arrives with
TASK-166's staging (and lives under `<dist>/` only after TASK-169). Until a
build has a working directory, its output tree is the only place that is
the build's own, and it is exactly where `copy` put the cover before, so the
output is unchanged. The cost: a project with no cover listed draws one in
every build of every target (pureimage, about 0.7s in a plain Node process),
where main drew it once and reused the copy it saved in the project. In a
fresh clone both sides draw one, and the corpus shows no difference in build
time.

**How TASK-166 lifts it into prepare.** `coverImage(ctx, dir)` reads only the
project (metadata.yml's terms, `src`, b-ber-lib's version) and writes only to
`dir`, so nothing in it depends on the target. TASK-166's prepare step:

1. calls `coverImage(ctx, <the run's .work/ directory>)` once, with any
   target's context (or a project-level one);
2. creates every target's context from `{ ...project, metadata:
   metadataWithCover(project.metadata, image) }`, so `targets.ts` no longer
   replaces `ctx.project` after the cover step;
3. passes the image to each target's `cover` step, which copies a generated
   image into `dist(ctx).images()` instead of drawing it, and writes
   `cover.xhtml` as it does now. `copy` keeps taking `{ cover }`.

The entry name stays random per run, as it was.

**The navigation warning**, for a book whose `toc.yml` leaves out two files:

```
warn  opf [_project/toc.yml] does not list 2 Markdown files, which this build puts at the end of the spine. Run `bber toc` to add them to [_project/toc.yml]:
        - extra
        - more
```

What is missing is `compareNavigation(entries, renderedPages(src)).missing`,
exactly what `bber toc` adds (TASK-171's follow-up). The pages the build
writes itself (`toc`, `cover`, `figures-titlepage`, `notes`, the figure
pages) are not in it, rather than warned about: they reach the spine
without being listed. Entries that name no page still fail the build, as
before, compared with the XHTML the build wrote. A missing `toc.yml` reads as
empty here too.

**The scaffold's `application.js`.** 10 GitLab projects have no
`_javascripts/application.js`, and nor does kitchen-sink: every build wrote
b-ber's into the project and shipped it. Reading `_javascripts` as empty
would drop it from their output (and `domReady`, which it defines). The
scripts step supplies it instead, so their output is unchanged. **For the
user:** keep this, or treat it as scaffolding that `bber new` writes and drop
it from builds in a later major.

**Kitchen-sink's `.gitignore`** still lists `_project/_javascripts/` and
`themes/`, which only builds created. Left in place so that checkouts holding
them from earlier builds stay clean; `source-unchanged.spec.ts` removes them
from its copy so they cannot hide a build creating them again.

### Verification

- **Unit tests**: each change has its own (`cover.test.js`, `copy.test.js`,
  `targets.test.js`, `opf.test.js`, `sass.test.js`, `scripts.test.js`,
  `render.test.js`, b-ber-lib's `build-context.test.js` and
  `spine.test.js`, b-ber-cli's `build.handler.test.js` and the cover
  command's). Each commit passes b-ber-lib's, b-ber-tasks' and b-ber-cli's
  suites on its own.
- **The boundary test**, b-ber-testing's `source-unchanged.spec.ts`: a build
  of each of the seven targets, in a fresh copy of kitchen-sink, leaves every
  directory and every file's bytes as they were, apart from its own output.
  It runs on the fixture as committed and on a bare one (no cover listed, no
  `toc.yml`). With `main`'s CLI (`BBER_BIN`) all 14 builds fail it; with this
  branch all pass.
- **Golden output** unchanged; the whole Playwright suite (`cli` and
  `chromium`) passes.
- **GitLab corpus**, 240 projects × 7 targets, each build in a fresh APFS
  clone, with `main` (`a28abd56`, in its own worktree) and with this branch.
  Each project was hashed (every file and directory, less `.git` and
  `node_modules`) before and after each build. Scripts in the session
  scratchpad (`t170/run-corpus.js`, `compare.js`, `summarize.js`), not
  committed. mobi and pdf fail at Calibre on both sides, so their OPS trees
  are what was compared.

  | | |
  | - | -: |
  | builds per side | 1,680 |
  | … that succeed | 911 on `main`, 910 here |
  | **builds that changed the project** | **0 here**; on `main` 1,666 (238 of the 240 projects for every target) |
  | output trees (`project-<target>/`, and xml's `<uuid>.xml`) that differ, normalized | **0** |
  | … before leaving out the manifest race | 118 OPFs, all of them the race |
  | builds whose exit code differs | 15, all epub, all EPUBCheck's OPF-049 from the race: 8 fail only here, 7 only on `main` |

  The race is TASK-173's follow-up: `Opf` walks the OPS directory while
  `Navigation` writes the empty `toc.ncx`/`toc.xhtml`, so the manifest
  sometimes leaves one out. It happens on both sides at the same rate.

  What `main`'s builds wrote to the projects, by project: the themes
  directory created in 229, `_media` in 206, `_fonts` in 132, `_images` in
  37, `_stylesheets` in 11, `_javascripts` and the scaffold's
  `application.js` in 10, `_markdown` in 1; `toc.yml` created in the 66
  that have none, and a navigation file appended to in 24; a cover drawn into `_images` and metadata.yml rewritten in 35, and
  earlier generated covers deleted from `_images` in 10. One build here
  removed a project-root file: stereomodernism's committed `<uuid>.xml`,
  which `clean` deletes before the xml build writes its own (above; TASK-169).

**What the corpus does not exercise.** The bundled themes' `fonts/` and
`images/` hold only a `.keep`, and the GitLab books' own themes are not
installed (they fall back to b-ber-theme-serif), so no build copies a theme
asset on either side. `sass.test.js` covers the copy, including a project
file winning over the theme's.

### Output changes

Every build's output is the same as `main`'s first build of the same
project. It differs from what `main` gave on a **later** build, where the
earlier build's writes fed back:

- **A project that lists no cover** gets a new randomly named cover in each
  build (it always did on a first build). On `main`, later builds reused the
  one the first saved, and listed in metadata.yml; that metadata.yml and
  `_images` change is gone, so the name is no longer stable across builds.
  35 GitLab projects draw one; 22 more list no cover and fail at the cover
  step on both sides (metadata.yml without a `description` or `publisher`,
  the pinned "never settles" defect).
- **A navigation file that leaves out pages.** On `main` the append put them
  in the file, so the next build's spine had them in the file's order, plus
  `toc` and `cover` at the end (the cover after the colophon), and
  `figures-titlepage` and `notes` listed. Now every build's spine is the
  first build's: the listed pages, then the missing Markdown files in glob
  order. In 22 GitLab projects a build now warns about missing Markdown
  files; `main` appended to a navigation file in 24, the other 2 only the
  generated pages (`toc`, `cover`, `notes`), which the warning leaves out.
- **Earlier generated covers in `_images`**: a build that draws its own leaves
  them out, as `main` did by deleting them. 9 GitLab projects have one with
  no cover listed.

### Release notes (5.0)

- **b-ber-cli, b-ber-tasks:** `bber build` writes nothing to the project's
  source directory. It no longer creates missing directories, `toc.yml` or
  `_javascripts/application.js`; a missing one reads as empty, and a project
  without `application.js` still builds with b-ber's.
- **b-ber-tasks:** where metadata.yml lists no cover, a build draws one for
  itself, into its own output, and no longer saves it into `_images` or adds
  it to metadata.yml. Run `bber cover` to keep one in the project.
- **b-ber-tasks:** a build no longer adds the pages a navigation file leaves
  out to it. It warns, lists them, and says to run `bber toc`, which adds
  them. Entries that name no page still fail the build.
- **b-ber-tasks:** the theme's fonts and images are copied into the build,
  not into the project's `_fonts` and `_images`. A file of the same name in
  the project still wins. `bber theme set` still copies them into the
  project.
- **b-ber-lib:** `loadProject` no longer creates `_media` or the themes
  directory, and a build reads a missing `toc.yml` as empty.
- **b-ber-tasks:** `cover` resolves to the build's `CoverImage`; new exports
  `coverImage`, `metadataWithCover`, `saveCover`, `isGeneratedCover`; `copy`
  takes `{ cover }`.

### Follow-ups

- **TASK-166**: lift `coverImage` into prepare, as described above.
- **TASK-169**: the packaged file in the project root, and `clean` deleting
  every `*.<target>` file there.
- For the user: whether builds should keep supplying the scaffold's
  `application.js` (above), and whether a generated cover should get a name
  derived from its content, so that it is stable from build to build now
  that it is not saved.
