# TASK-190: Parse directive blocks as real open/close pairs

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #873 — https://github.com/triplecanopy/b-ber/issues/873
**Scope:** b-ber-markdown-renderer

## Description

Piece 1 of [TASK-161](./TASK-161.md)'s design, the directive rule, isn't
finished. It still reproduces the old parsers' token shape: a block's
container runs to the end of its Markdown range, and a structure pass then
rewrites the token list so every block closes once (`directive_exit`,
`directive_end`, `contentEnd`). The output is right, and since TASK-176 it
is built as a tree, but the parse is not yet what TASK-161 describes. **A
block should tokenize only up to its own `exit`**, giving a real open/close
pair from the rule itself.

How it got left:

- [TASK-174](./TASK-174.md) reproduced the old shape on purpose, so the
  first ports changed no output: the parse depends on token levels.
- [TASK-175](./TASK-175.md)'s Findings ("The list-item fix is one line, not
  real pairs") fixed the list-item content loss without pairs, and left
  pairs to TASK-176.
- [TASK-176](./TASK-176.md)'s Findings ("real open/close pairs") showed the
  tree render doesn't need them: the structure pass already gives it a
  balanced token list and a node per block. Pairs are a parse change, and
  TASK-178 was building `bber check` on that same parse in parallel. Filed
  here as a follow-up (2026-11-30).

**What it buys:** the structure pass drops its token rewriting, and the rule
stops reproducing the old shape. Tokens then say what the structure is,
which is TASK-161's root problem ("the tokens don't describe the
structure"). That is a simpler parse for the consolidated package to start
from.

**The risk:** token levels decide tight-list paragraphs (`hidden` paragraph
tokens) and markdown-it's `maxNesting` cut-off (TASK-174's Findings). So
this is a parse change with its own tests, even though no GitLab file is
expected to render differently.

## Subtasks

- [x] The block rule scans for its `exit` inside its Markdown container and
      tokenizes only up to it; with no `exit`, it ends at the container's end
      (`unclosed-block`, as now)
- [x] Crossed exits and unmatched exits keep TASK-175's behaviour: balanced
      output, and an unmatched `exit` ignored
- [x] Remove the structure pass's token rewriting that pairs make
      unnecessary, and the rule's reproduction of the old shape
- [x] Tests for tight lists and `maxNesting` around directive blocks
- [x] `bber check`'s diagnostics are unchanged (TASK-178's agreement test)
- [x] Golden output unchanged (the kitchen-sink builds were diffed by hand
      and are identical, and the Playwright golden test passes for epub, web,
      reader, sample and xml; the full e2e suite, `cli` and `chromium`, is
      52 passed and 6 skipped, 2026-12-13); GitLab
      differential (per file and per book) and the `bber check` corpus run
      unchanged

## Findings

### 2026-12-13: the rule tokenizes a block only up to its exit

`rule.ts`. An opener pushes `directive_open`, tokenizes the lines after it to
the end of its Markdown container as before, and pushes `directive_close`
where that stops. What stops it early is its `exit`:

- The rule keeps a stack of the blocks being tokenized, per parse (a
  `WeakMap` keyed by markdown-it's block state, so a nested render has its
  own). Each records its id, the token level inside it, and the end line it
  tokenizes to.
- When the tokenizer meets an `exit`, the blocks it can close are the
  innermost open block, if the exit is at that block's content level, and
  each block directly holding the one before. That is TASK-161's "the open
  blocks of its Markdown container": a list item or a blockquote in between
  raises the level by more than one and ends the chain. The exit closes the
  innermost of those with its id, and every block inside it.
- The exit then sets `state.line` to the `endLine` of the tokenizer call it
  is in, which ends that call's loop. The block's opener sees it was closed,
  pushes its close (`closedBy: 'exit'`, with the exit's `map` and `info`) and
  continues after the exit line. For a crossed exit each inner opener does
  the same for the block around it, so every block the exit closes ends at
  that line, innermost first.
- An exit that closes nothing is one `directive_exit` token, nesting 0,
  which renders nothing. It is the only exit with a token of its own: an exit
  that closes something is its block's `directive_close`.

**The exit is found by the tokenizer, not by scanning the text.** A textual
scan for `::: exit:a` finds one inside fenced code, an HTML block or a list
item, and would have to reproduce markdown-it's block structure to skip
them; bounding the block's tokenize at a scanned line would also cut off a
fence that runs past it. Letting the tokenizer reach the exit keeps every
range the old shape had: the block's content is tokenized with the same
`endLine`, `lineMax` and `parentType` as before, so a paragraph, a fence or
an HTML block inside it ends where it did.

**What the structure pass lost.** It rewrote the rule's tokens: each
opener's container to `directive_open`, each exit's to `directive_exit` and
each range-end close to `directive_end` (both nesting 0), inserted a
`directive_close` per block, and found where a scope's content ended
(`contentEnd`) under the stacked range-end closes. All of it is gone, with
`directive_end` and the rule's `directive_line_open` / `directive_line_close`.
The pass now walks the tokens once, reads every directive line as before,
reports the pairing diagnostics from what the rule did (`unclosed-block`
from a `closedBy: 'end'` close and the Markdown container it was in,
`crossed-exit` from the crossed closes before a block's `exit` close,
`unmatched-exit` from a `directive_exit`), and puts each directive's node on
its tokens' `meta`. It no longer adds, moves or retypes a token. It still
reads caption lines, but the caption scan stops at a `:::` line, so none is
ever a directive line. `blockSpan` (speaker lines, gallery items) is now a
block's open token to its close.

### 2026-12-13: token levels

They count blocks open now, as for any Markdown container. Before, every
directive line opened a container holding the rest of its Markdown
container, so the level after a line was the number of directive lines
before it. Over the GitLab corpus (2,642 Markdown files), the deepest token
level was 53 (`bber-stable-test/fences.md`) and is 9 now. That was closer to
markdown-it's `maxNesting` (100) than TASK-174 suggested: **fifty closed
sections in one file were enough to lose the rest of it.** No GitLab file
has a block inside a list item, a blockquote or a footnote, and the corpus's
hidden (tight-list) tokens are the same 8,992 on both sides.

### 2026-12-13: output changes

None in the GitLab projects or the kitchen-sink fixture (below). Four for
inputs that occur in neither; each is a correction, pinned by a test in
`__tests__/directives.test.js`:

| Change | Before | After |
| ------ | ------ | ----- |
| a file with more than 100 directive lines (50 closed blocks) | everything after the 100th directive line is dropped, silently | kept; only blocks nested 100 deep reach `maxNesting` |
| a tight list item with text after a block's `exit`: `- a\n  ::: pullquote:p\n  q\n  ::: exit:p\n  b\n- c` | `…</section><p>b</p></li>` | `…</section>b</li>`, as markdown-it writes a tight list's paragraph after any block |
| a blank line after a block's `exit` in a list item | the list stays tight | the list is loose, as CommonMark has it (the blank line separates two blocks of the item) |
| a speaker line or gallery item after an outer block's `exit` that crossed the dialogue or gallery | marked, outside the dialogue, until the dialogue's own exit or the end of its container | text, as after the dialogue's own exit (TASK-175's intended difference, which missed this case) |

The list cases are the old shape's quirk, not a choice: whether a paragraph
in a tight list was written with `<p>` depended on how many directive lines
came before it in the item.

### 2026-12-13: verification

- **GitLab differential** (APFS clones; a scratch harness, not committed):
  every Markdown file rendered alone, for all seven targets, with `main`'s
  build and this branch's, comparing the XHTML (footnote ids normalized), the
  error thrown, every message logged, the figures, footnotes, guide items,
  front matter, remote assets and diagnostics. **17,423 renders, 17,423
  identical**; 412 throw on both sides, none on one side only. Per book: each
  project's files in toc order as the render task runs them (one footnote
  numbering, figure and footnote counts carried across), all seven targets:
  **1,841 book runs, 16,338 documents, all identical**; 155 documents throw
  on both sides (a book stops at its first throw), none on one side.
- **`bber check`** (each side's CLI) over the 263 projects: **263 identical**
  outputs and exit statuses. 262 pass; `b-ber-template-new` fails on both
  (its `config.yml` does not parse). The diagnostic counts are TASK-174's:
  `crossed-exit` 19, `unmatched-exit` 11, `unclosed-block` 3,
  `deprecated-name` 835, `draft-name` 141, `unknown-attribute` 53,
  `stray-word` 11, `unknown-name` 5, `missing-value` 2,
  `exit-trailing-text` 1. TASK-178's agreement test passes unchanged.
- **Kitchen-sink**: built as epub, web, reader, sample and xml with both
  CLIs. All 130 XHTML, NCX and HTML files are identical once random ids are
  normalized; the OPF manifests, `manifest.json` and the search index differ
  only in the order of their entries, and the xml only in the fixture's path.
  The Playwright golden test was not run here (ports).
- `npm run build`, `npm run typecheck` and `npm test` (174 suites, 2,097
  tests) pass. The renderer's output snapshot is unchanged.

### 2026-12-13: for TASK-179

- The rule and the structure pass are now independent of how many packages
  there are: the rule makes the pairs, the pass only reads. The pass's node
  creation could move into the rule (it has the line's span already) once
  the consolidated package owns `readDirectiveLine` and the claims.
- Two parse passes still run inside the rule when a block's close is pushed:
  speaker lines (`speakers.ts`) and gallery items (b-ber-parser-gallery's
  `markGalleryItems`, through `afterBlock`). Each still walks every token
  parsed so far, so a gallery's items are marked once per later gallery or
  spread; marking is idempotent, so that is cost, not output. With real
  pairs both could walk only their own block's tokens.
- `directive_exit` now means "an exit that closes nothing". b-ber-lib's
  `ClosedBy` and the rule's are the same three values, declared twice.

## Notes

- Depends on TASK-178 (#841), whose `bber check` reads this parse, and on
  TASK-176 (#839). Before TASK-179 (#842), or with it.
- Design: [TASK-161](./TASK-161.md), "The pieces" (piece 1) and "The root
  problem"; [TASK-174](./TASK-174.md) Findings on token levels.
- The GitLab projects are read-only test input
  (`/Users/msimmer/code/tc/gitlab-projects`). Record output changes; never
  edit a project.
