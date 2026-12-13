# TASK-179: Consolidate the directive packages into one

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #842 — https://github.com/triplecanopy/b-ber/issues/842
**Scope:** grammar packages, parser packages, b-ber-markdown-renderer, b-ber-shapes-directives

## Description

Plan step 6 of [TASK-161](./TASK-161.md), the 5.0 major together with TASK-173.

The grammar, parser, renderer and shape packages become one package (working
name `b-ber-markdown`): the 15 `grammar-*` packages (16 until TASK-145
retired `grammar-epigraph`), the 5 `parser-*`, `b-ber-markdown-renderer` and
`b-ber-shapes-directives`. The parse is importable without the render half
(for example a `/parse` subpath), because `b-ber-validator` depends on it
alone.

## Subtasks

- [x] The consolidated package, with a parse-only entry point:
      `@canopycanopycanopy/b-ber-markdown`, whose `/parse` loads no render
      code (Findings)
- [x] `b-ber-tasks` and `b-ber-validator` depend on it
- [ ] A final release of each old package that `npm deprecate`s it, pointing
      at the new one. At release time: the list and the command are in
      Findings ("Deprecation")
- [x] Update AGENTS.md's package inventory and the diagrams

## Notes

- Design: [TASK-161](./TASK-161.md), "Package consolidation".
- Depends on TASK-176, TASK-177 and TASK-178. It was held until 5.0 was the
  next release; on 2026-12-13 the user decided the next release is 5.0.0
  and that breaking work merges when ready (AGENTS.md, "Versioning").

## Findings

### 2026-12-13: what moved where

`b-ber-markdown-renderer` was renamed `b-ber-markdown`
(`@canopycanopycanopy/b-ber-markdown`, scope token `markdown`), and the other
21 packages moved into it with `git mv`, one directory each:

| Was | Is |
| --- | -- |
| `b-ber-markdown-renderer` | `packages/b-ber-markdown` itself (`src/index.ts`, `src/parse.ts`, `src/directives/`, `src/xhtml.ts`, `src/legacy-host.ts`) |
| `b-ber-grammar-<name>` (15) | `src/grammars/<name>/` |
| `b-ber-parser-<name>` (5) | `src/parsers/<name>/` |
| `b-ber-shapes-directives` | `src/shapes/` |

Tests moved the same way (`__tests__/grammars/<name>/`, …). In the moving
commit only module specifiers changed: each package name became a relative
path, and each test's relative path was rewritten for its new depth (a
script resolved every specifier against the file's old location and wrote it
relative to the new one). Biome then reordered the imports. The old
packages' scaffolding (package.json, tsconfig, tsdown and jest configs,
README, AGENTS.md, LICENSE, .npmrc) was deleted; their AGENTS.md notes on
individual modules are kept in the new package's AGENTS.md.

The package's manifest is the renderer's, renamed: version 4.0.3 (lerna's
fixed version; the release bumps it), `main`/`types` on `dist/index.*`,
`files` `dist`, `parse.js`, `parse.d.ts`, `publishConfig.access: public`,
no `exports` field, as before. Its dependencies are the union of the 22
packages' external ones (`fs-extra`, `highlight.js`, `lodash`, `markdown-it`,
`markdown-it-front-matter`, `mime-types`) and b-ber-lib, b-ber-logger and
b-ber-templates.

Outside the package: b-ber-tasks and b-ber-validator depend on
`@canopycanopycanopy/b-ber-markdown` (the validator still imports only
`/parse`); the root Jest config maps the new name to its source (and leaves
`/parse` to the built entry, as before); the root tsconfig, Biome's
excludes and CircleCI's staged build lost their `b-ber-shapes-directives`
entries; `check:targets` reads `b-ber-markdown` and `b-ber-templates`.
`scripts/ci-changes.js` needed no change: its rules match any package.
`package-lock.json` lost the 22 workspace entries.

### 2026-12-13: the parse entry loads no render code

TASK-178 left this to TASK-179: `/parse` built a whole `MarkdownRenderer`
with `pureHost` and called its `parse`, so it loaded every grammar's render,
the XHTML builder, b-ber-templates and highlight.js. Folding the packages
in made it possible to split the setup:

- **`src/parser.ts`** sets up the parse for both entries: markdown-it's
  options (`highlight` aside, which only the fence render rule calls), the
  directive rule with the single-line claims, gallery item marking, front
  matter and the footnote rules, in the build's order.
  `MarkdownRenderer`'s constructor calls `useParse` and then `treeRender`
  with every grammar's render; `parse.ts` calls `useParse` alone. So the
  build and `bber check` still parse with the same code, as TASK-178
  required, instead of a copy.
- **Each single-line grammar's `validate`** (figure, audio-video, vimeo,
  iframe, logo) moved to a `claim.ts` beside it; the grammar's `renderer`
  returns the same function.
- **The directive plugin** split into its rules (`directives/rules.ts`:
  rule, structure pass, tree) and its render (`treeRender` in
  `directives/render.ts`). `directives()` registers both, as before.
- **The env's defaults** (`withDefaults`, `createFootnoteNumbering`) moved
  to `src/env.ts`.

The one behaviour the split changes is internal to `/parse`: the build
renders a document's notes page from inside the footnote rule (the
`grammars/footnotes` callback); `/parse` passes a no-op, since rendering is
what it must not load. No GitLab project's `bber check` output changed
(below).

Checked three ways: `require.cache` after requiring the built
`packages/b-ber-markdown/parse.js` (and b-ber-validator's `dist/index.js`)
holds `parse.js` and two shared chunks (`rules-*`, `parser-*`), never
`index.js` or the `render-*` chunk, and no highlight.js or b-ber-templates;
the chunks' `require`s say the same; and
`__tests__/parse-entry.test.js` replaces every render module with one that
records being loaded, parses a document with a block, a figure, a gallery,
front matter and a footnote, and expects nothing recorded (it fails if
`parse.ts` imports `./index`).

**Still loaded: b-ber-lib's one bundle**, for the attribute helpers,
`GuideItem`, `YamlAdaptor`, `nestedEnv` and the default target. Any value
import from b-ber-lib loads all of it, `State` and `Target` included.
TASK-161's "no State" is met when TASK-173 deletes `State`; "no target
features" would need b-ber-lib subpath entries, or the parse's default
document to take no target.

### 2026-12-13: decisions to confirm

1. **The name.** TASK-161's working name, `b-ber-markdown`, kept; scope token
   `markdown`. Whether the name is free on npm was not checked (no registry
   commands were run).
2. **The old packages leave the workspace now**, as TASK-145 did with
   `b-ber-grammar-epigraph`, rather than staying as re-export shims until a
   5.0.0 of each is published. Nothing already installed breaks: every
   published version stays on the registry, and b-ber-cli 4.x pins its
   whole tree exactly. So each old package's final release is its last
   published version (4.0.3 today), deprecated in place. Shims were not
   chosen because they would need a public subpath into b-ber-markdown for
   each of the 21 modules, the very API surface the consolidation removes,
   and their 5.0.0 API would not be 4.0.3's anyway (TASK-174 to TASK-178
   changed the grammars' and parsers' exports). If a final release with a
   README pointing at b-ber-markdown is wanted, it has to be cut from `main`
   before this merges (a 4.x release), since lerna publishes only workspace
   packages.
3. **The public API is the renderer's, unchanged.** The main entry exports
   what b-ber-markdown-renderer's did (`markdownRenderer`,
   `MarkdownRenderer`, `createFootnoteNumbering`, `RenderEnv`,
   `RenderedDocument`), `/parse` what it did, and the `dist/directives`
   entry stays (it also exports `directiveRules`, the parse half). The grammars, parsers and shapes are not exported; nothing outside
   the old set imported them but the validator, which now uses `/parse`.
4. **No behavioural refactors beyond the parse split**, which TASK-161's
   requirement forced. Dead code moved as it was (Follow-ups).
5. **Test titles keep the old package names** (`describe('b-ber-grammar-section')`,
   `describe('b-ber-markdown-renderer output')`): the renderer's are its
   output snapshot's keys, and renaming them would make the snapshot file
   change with no output change.

### 2026-12-13: deprecation, at release time

After `@canopycanopycanopy/b-ber-markdown@5.0.0` is on the registry, so the
message points at something installable, deprecate every version of each of
the 22 packages:

```bash
for pkg in \
  b-ber-markdown-renderer b-ber-shapes-directives \
  b-ber-grammar-attributes b-ber-grammar-audio-video b-ber-grammar-dialogue \
  b-ber-grammar-footnotes b-ber-grammar-frontmatter b-ber-grammar-gallery \
  b-ber-grammar-iframe b-ber-grammar-image b-ber-grammar-logo \
  b-ber-grammar-media b-ber-grammar-pullquote b-ber-grammar-renderer \
  b-ber-grammar-section b-ber-grammar-spread b-ber-grammar-vimeo \
  b-ber-parser-dialogue b-ber-parser-figure b-ber-parser-footnotes \
  b-ber-parser-gallery b-ber-parser-section
do
  npm deprecate "@canopycanopycanopy/$pkg@*" \
    "Merged into @canopycanopycanopy/b-ber-markdown in b-ber 5.0. Use @canopycanopycanopy/b-ber-markdown (or @canopycanopycanopy/b-ber-cli) instead."
done
```

It needs the maintainer's npm credentials, so it is not in the PR (as
TASK-145's). `b-ber-grammar-epigraph` has its own message (TASK-145).

### 2026-12-13: notes for the 5.0 release notes

- The directive packages are one package, `@canopycanopycanopy/b-ber-markdown`:
  `b-ber-markdown-renderer`, the 15 `b-ber-grammar-*`, the 5
  `b-ber-parser-*` and `b-ber-shapes-directives`. The 22 old packages are
  deprecated and get no 5.0 release.
- Code that imported `@canopycanopycanopy/b-ber-markdown-renderer` imports
  `@canopycanopycanopy/b-ber-markdown`; its exports are unchanged, and
  `/parse` is `@canopycanopycanopy/b-ber-markdown/parse`.
- The grammars, parsers and directive shapes are no longer importable on
  their own; they are internal to b-ber-markdown.
- `@canopycanopycanopy/b-ber-markdown/parse` loads no render code, so a
  checker (`bber check`, b-ber-validator) no longer loads the grammars,
  b-ber-templates or highlight.js.
- No build output changes.

### 2026-12-13: circular imports

`npm run check:circular`: 3 before and after (two in b-ber-lib around
`State`, and `directives/types.ts` ↔ `directives/rule.ts`, a type-only cycle
over `ClosedBy`). The 6 on `main` had already become 3 with TASK-190. The
move resolved none and added none, and it made madge see more: it could not
resolve imports by package name, so the edges between the old packages
were invisible to it (120 unresolved imports on the base, 23 now). With them
visible there is still no cycle.

### 2026-12-13: verification

- `npm run build`, `npm run typecheck` and `npm test` (175 suites; 2,099
  tests and 1 todo) pass. The renderer's output snapshot is unchanged.
- **Playwright, both projects** (`cli` and `chromium`): 52 passed, 6
  skipped, the golden-output test included (epub, web, reader, sample,
  xml).
- **GitLab differential**, TASK-190's harness (copied, with the renderer's
  path adapted) against `main`'s build at 53f1f908, after the move and
  again after the parse split: per file **17,423 renders, 0 differing**,
  412 throwing on both sides, none on one side; per book **1,841 runs and
  16,338 documents, 0 differing**, 155 documents throwing on both sides.
- **`bber check`** with each side's CLI over the 263 projects: the output
  and exit status of every project **byte-identical** to the base run.

### 2026-12-13: follow-ups, recorded rather than done

- **Delete the dead parser plugins.** `parsers/section`, `parsers/dialogue`
  and `parsers/figure` are no longer registered (TASK-175); they survive only
  as the grammars' exported `plugin` field and those fields' tests. The
  containers in `parsers/gallery` and `grammars/renderer`'s `validateOpen`
  are the same kind of leftover. Output-neutral, but a change of the
  modules' exports, so not part of a move.
- **From TASK-190's notes:** node creation could move from the structure
  pass into the rule, now that one package owns `readDirectiveLine` and the
  claims; speaker lines and gallery items could walk only their own block's
  tokens instead of every token parsed so far.
- **`ClosedBy` is declared twice**, in b-ber-lib's `markdown.ts` and in
  `directives/rule.ts`. More generally, the node and render types in
  b-ber-lib's `markdown.ts` (`XhtmlNode`, `BlockRender`, `InlineRender`, …)
  were put there only because the grammars and the renderer were separate
  packages; they can move into b-ber-markdown, which would also end the
  `types.ts` ↔ `rule.ts` cycle.
- **`/parse` and b-ber-lib's bundle**: see above; TASK-173 or b-ber-lib
  subpath entries.
- **Test titles** still name the old packages (decision 5); rename them with
  the snapshot regenerated, in a commit that shows the keys alone changing.

