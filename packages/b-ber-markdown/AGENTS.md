# AGENTS.md — b-ber-markdown

## What This Is

`b-ber-markdown` parses Markdown with b-ber's directives into a tree and renders it as XHTML for b-ber builds. It configures a `markdown-it` instance with the directive rule and every grammar (section, pullquote, dialogue, gallery, spread, figure, audio and video, Vimeo, iframe, logo, media, footnotes, front matter). The package exports a single `markdownRenderer` singleton; the `b-ber-tasks` render task calls `markdownRenderer.renderDocument(document, source)` for each chapter, which returns its XHTML and what it collected. Its `/parse` entry is the same parse without the render, for `bber check` (b-ber-validator).

Until 5.0 this was 22 packages (TASK-179). Each old package is a directory now, moved as it was:

| Was | Is |
| --- | -- |
| `b-ber-markdown-renderer` | this package's `src/index.ts`, `src/parse.ts`, `src/directives/`, `src/xhtml.ts`, `src/legacy-host.ts` |
| `b-ber-grammar-<name>` (15) | `src/grammars/<name>/` |
| `b-ber-parser-<name>` (5) | `src/parsers/<name>/` |
| `b-ber-shapes-directives` | `src/shapes/` |

Their tests are under `__tests__/` in the same layout (`__tests__/grammars/<name>/`, …).

```
markdown → src/parser.ts (the parse: directive rule, claims, front matter, footnotes, gallery items)
         → env.tree ──→ src/directives/render.ts (treeRender) → src/grammars/* → src/xhtml.ts → XHTML
            └─ /parse stops here: diagnostics and the tree
```

## Key Files

| File               | Purpose                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`     | `MarkdownRenderer` and the `markdownRenderer` singleton: the parse (`useParse`) plus the tree render (`treeRender`) with every grammar's render |
| `src/parser.ts`    | The parse, set up in one place for both entries: markdown-it's options, the directive rule with the single-line claims (`inlineClaims`), gallery items, front matter and the footnote rules, in the build's order. Imports nothing that renders |
| `src/parse.ts`     | The parse without the render, published as the `/parse` subpath (`parse.js`, a root shim): `useParse` with `pureHost`, so the build's two throws stay diagnostics, and no notes page. `parse(source, file)` returns the diagnostics and the tree. b-ber-validator (`bber check`) imports only this entry |
| `src/env.ts`       | The env's defaults (`withDefaults`, `createFootnoteNumbering`), shared by both entries |
| `src/directives/`  | TASK-161's directive grammar (TASK-174): the block rule (`rule.ts`), the structure pass that reports diagnostics and makes the nodes (`structure.ts`), the line grammar (`syntax.ts`), the diagnostics and `locate` (`diagnostics.ts`; the reporter is b-ber-validator's `report`), the tree (`tree.ts`). `rules.ts` registers the parse half, `render.ts`'s `treeRender` the render half; `directives()` (`index.ts`) both. Built as a third entry, `dist/directives` |
| `src/directives/render.ts` | Renders a document from its tree: each directive is built as elements by its grammar, the Markdown by markdown-it's rules |
| `src/xhtml.ts` | TASK-161's element builder (`h`) and the XHTML serializer (TASK-176). Imports nothing; the node types are b-ber-lib's (`XhtmlNode`) |
| `src/grammars/<name>/` | Each directive's render (and `attributes`, `renderer`, `media`, `frontmatter`, `footnotes`, the shared pieces). A single-line grammar's `claim.ts` holds how it claims a line (`validate`), so the parse loads it without the render |
| `src/parsers/<name>/` | The old markdown-it parser plugins. `footnotes` and `gallery` (`markGalleryItems`) are parse code the build uses; `section`, `dialogue` and `figure` are no longer registered (TASK-175) and only exported as each grammar's `plugin` |
| `src/shapes/` | The directive names and attributes (`BLOCK_DIRECTIVES`, `SUPPORTED_ATTRIBUTES`, …): data only |
| `src/legacy-host.ts` | The two errors the build throws on a directive (`Duplicate [id]`, `Missing [id]`), word for word; block ids are checked per file |
| `scripts/parse-corpus.js` | Runs the `/parse` entry over a directory of b-ber projects (TASK-161's test 9). By hand only: the projects are private |

## The directive rule

Every directive is parsed by `src/directives` (TASK-174, TASK-175); the old parser plugins (`src/parsers/section`, `dialogue`, `figure`) are no longer registered. Each grammar builds its own markup, as elements (TASK-176): the renderer passes in each block family's `render` (b-ber-lib's `BlockRender`) and each single-line directive's `validate` and `render` (`InlineRender`).

- **The rule claims the lines the old plugins claimed**, in their old order (`registry.ts`'s families, then `InlineClaim`s). A single-line directive becomes one `directive_inline` token, with its caption.
- **A block is a real open/close pair** (TASK-190). The opener tokenizes the lines after it until markdown-it's tokenizer meets the block's `exit`, and its `directive_close` is pushed there; with no `exit`, it closes where its Markdown container ends (the file, a blockquote, a list item, a footnote). An `exit` closes the block it names and any still open inside it (`closedBy: 'crossed-exit'`), but only blocks of its own Markdown container: one inside a list item in the block closes nothing. The close carries the exit's line (`map`, `info`) and `closedBy`. An exit that closes nothing is a nesting-0 `directive_exit`, which renders nothing. The exit is found by the tokenizer, not by scanning the text, so a `::: exit:a` in fenced code or an HTML block is not one.
- **Token levels count blocks open**, as for any Markdown container. Until TASK-190 every directive line, `exit` included, opened a container holding the rest of its Markdown container, so levels counted directive lines: a tight list's paragraphs after a block were never hidden, a blank line after a block did not loosen the list, and `maxNesting` (100) cut a file off after 100 directive lines (50 closed sections).
- **The structure pass only reads the tokens.** It reports the diagnostics (the pairing ones from `closedBy` and the `directive_exit`s), and puts each directive's node on its tokens' `meta`; the tree (`tree.ts`) holds each block with everything up to its close as its children.
- **Passes that need a block's span during the parse** (speaker lines, gallery items) use `blockSpan`: from a block's open token to its close. They run when the block's close is pushed.
- **Diagnostics go to `env.diagnostics`**; `render(fileName, data, env)` takes the env, and `renderDocument` returns them. `legacy-host.ts` throws the two errors the build has always thrown (`Duplicate [id]`, `Missing [id]`), word for word. Block ids are checked per file; `state.cursor` is gone (TASK-175).
- **Silent mode records nothing.** That is the TASK-153 fix: a block straight after a paragraph line no longer reports its own id as a duplicate.
- Diagnostic positions are offsets into the author's source: nothing rewrites the Markdown before the parse.
- **`media` is a node resolved when it renders** (`grammars/media`'s `resolve`, passed in as `media`), so the parse is the same for every target. It becomes the directive media.yml names for the target, rendered by that directive's grammar. Its caption is media.yml's, or else the one written under the line. There is no `prepare()` pre-pass any more (TASK-175).

## The XHTML is built as a tree

Every render, a nested one included, renders from the tree (`directives/render.ts`, which replaces markdown-it's `renderer.render`). TASK-176.

- **A block is one element, built in one place.** Its family's `render` is called at the opener with `{ node, env, h }`, and returns what builds the block from its rendered children and how it closed (`closedBy`). Calling it at the opener keeps the grammars' warnings, errors and what they collect in source order. No render call writes a `<section>` that another closes.
- **A single-line directive** is built by its grammar's `render` from its node (`info`, `line`, `caption`). A `media` line is resolved first, as before.
- **Markdown is markdown-it's.** Each token is rendered by markdown-it's own rule, with the whole token list and its index, since rules look at their neighbours (`renderToken`'s line breaks, the footnote rules). A pair's open and close are rendered together, around its children. The tree holds every token once, in order, so the Markdown renders exactly as markdown-it renders it.
- **`xhtml.ts` writes each thing one way** (see its header): `name="value"` attributes escaped as `Html.escape` does, `<img …/>` for void elements, every other element opened and closed, `--` kept out of comments. Markup a directive does not build is a `raw` node: markdown-it's output (a caption), the figure templates' strings (b-ber-templates), and an entity such as the citation's `&#8212;`.
- **The grammars are handed `h`** rather than importing `xhtml.ts`, as they were while they were packages of their own. Their tests import it from `src/xhtml`.

## Per-document state is in `env`

Nothing in the grammars, the parsers or this package reads global build state (TASK-177; b-ber-lib's `State` was deleted in TASK-173). Each render's env carries b-ber-lib's `DocumentEnv`:

- **`env.document`** is what the build tells the grammars, read only: the file name and its spine title, the target (render code branches on `target.features`), the project's images and media files, media.yml, `group_footnotes`, how many figures and footnote pages the earlier documents gave, and the book's footnote numbering.
- **`env.result`** is what the document collects for the build, in source order: figures, footnotes, guide items, front matter and remote assets. `renderDocument` returns it with the XHTML and the diagnostics; the render task adds it to the build's context (b-ber-tasks' `render`).
- **A nested render** (a caption, a gallery item's caption, a resolved `media` line, the notes page) gets `nestedEnv(env)`: the same document and result, and none of markdown-it's own env keys, as a nested render always started without them.
- **No module-level state outlives a render.** The footnote numbering is book-wide on purpose, so the build makes one per render task (`createFootnoteNumbering`), which is one per target's build, and passes it in every document. Targets that build at once each have their own; b-ber-tasks' `concurrency.test.js` renders every target at once and fails if a counter is shared (TASK-166). markdown-it-front-matter's callback gets no env, so its rule is wrapped to hand the callback the env of the parse it is in, for the length of the rule's call.
- `render(fileName, data)` without a document renders as the first document of an epub with no media (tests).

## The parse entry loads no render code

`/parse` (`src/parse.ts`) imports only `src/parser.ts`, `src/env.ts` and the directive rule's modules, so it loads no grammar's render, no `xhtml.ts` or tree render, no b-ber-templates and no highlight.js (TASK-161's requirement, met in TASK-179). `__tests__/parse-entry.test.js` fails if it does. It still loads b-ber-lib's single bundle (the attribute helpers, `GuideItem`, `YamlAdaptor`, the env's `getTarget`), which reads nothing from the project when it loads (TASK-173).

- Anything a parse needs goes in `src/parser.ts` or a module it imports, never in `src/index.ts`. A new single-line directive gets a `claim.ts` and an entry in `inlineClaims`.
- The renderer calls `useParse` and then adds the render; it never registers a parse rule of its own, so the build and `bber check` cannot parse differently.
- The one difference is the footnotes callback: the build renders the notes page from it, the parse entry passes a no-op.

## Dev Commands

```bash
npm test      # jest
npm run build # compile src/ → dist/ with tsdown (CJS)
```

## Code Standards

This package follows the monorepo-wide standards in the root AGENTS.md.
Additional standards for this package:

- The `MarkdownRenderer` class is a singleton (`export default markdownRenderer`). Do not instantiate it directly in other packages. `src/parse.ts` makes its own markdown-it instance with `useParse`, not a `MarkdownRenderer`.
- Grammars are registered in the constructor and cannot be reconfigured at runtime. To add a new directive type, add it under `src/grammars/`, register its render in `src/index.ts` and, if it claims lines, its claim in `src/parser.ts`.
- Import other modules of this package by relative path. The old package names (`@canopycanopycanopy/b-ber-grammar-*`, …) are gone from the workspace.
- `markdownIt` is configured with `xhtmlOut: true` to produce valid XHTML. Do not change this — EPUB requires XHTML.
- Nothing rewrites the Markdown before it is parsed. A directive that depends on the target is resolved when it renders, as `media` is, so that a document parses the same for every target (TASK-160's parse once).
- The output snapshot in `__tests__/index.test.js` (`fixtures/document.md` through every plugin) is the gate for a markdown-it upgrade. It was checked byte-for-byte against markdown-it 8 and 15 (TASK-144). A diff in it means authors' books change, so treat it as a behaviour change to explain, not a snapshot to update. The parsers (`src/parsers/`) and the directive rule use markdown-it's block-parser internals (`StateBlock` line arrays, `md.block.tokenize`), so check the changelog for those too.

## Notes on individual modules

Carried over from the old packages' AGENTS.md files:

- **`grammars/attributes`**: attribute parsing uses a hand-written character-level scanner (no regex for the core loop) to handle quoted values with embedded spaces. Keep the biological taxonomy comment, which explains the class/order/family/genus hierarchy used for EPUB structural classification.
- **`grammars/audio-video`**: `controls` defaults to `controls="controls"` for EPUB validity; only targets with `liveEmbeds` (reader, web) allow custom values.
- **`grammars/footnotes`** is the callback the footnote rule hands its tokens to: it renders the notes page into `env.result.footnotes`, with the render's nested env so the book's numbering reaches them. **`grammars/frontmatter`** is markdown-it-front-matter's callback: everything goes to `env.result`, no HTML. Front matter with a `type` declares a guide item, which needs a `title`; one without throws, naming the file (#735).
- **`grammars/gallery`**: the full-bleed container opens in `render` where `env.document.target.features.fullbleedContainers` is set (web, reader), and is closed in the same place. **`grammars/spread`**: the empty `<div>` after a spread in reader builds is required by `b-ber-reader-react`'s spread detection; do not remove it.
- **`grammars/iframe`**: the target's `liveEmbeds` feature decides whether inline rendering is available; standard iframe attributes are filtered through `htmlIframeAttributes` (`shapes`).
- **`grammars/image`**: file system reads (`fs.existsSync`, image dimensions) happen synchronously at render time. A figure's `pageOrder` is the figures of the documents before (`env.document.figuresBefore`) plus this document's so far (`nextFigure(env)`).
- **`grammars/logo`**: the 120px inline width is intentional; do not remove it without updating the themes.
- **`grammars/media`**: emits no HTML and rewrites nothing; `resolve` only says what a `media` line becomes. The id is everything between the first `:` and the next, so `media:m classes:x` asks for `m classes` and fails as it always has.
- **`grammars/pullquote`**: no module-level state; it does not use `createRenderer`, since its footer needs the citation from the opener's line.
- **`grammars/section`**: the `containers` pattern is built from `BLOCK_DIRECTIVES`; do not hardcode directive names.
- **`grammars/vimeo`**: player parameters go through `vimeoAttributesTransformer` before the query string; `bBerAttributes` filters b-ber's own attributes out of the element's class and style.
- **`parsers/footnotes`**: the `Counter` is the book's, not the module's. Under `group_footnotes: false` notes are numbered across the whole book (five published books rely on it), so the build makes one per render task and every rule reads it from `env.document.footnotes` (TASK-177).
- **`parsers/gallery`**: attribute parsing is `grammars/attributes`'; media sources are looked up in the project's audio and video files that `env.document` lists.
- **`shapes`**: data only, no runtime logic. Use `Set` for collections. A directive or attribute is added here before a grammar uses it.
