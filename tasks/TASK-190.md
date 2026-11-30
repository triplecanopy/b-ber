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

- [ ] The block rule scans for its `exit` inside its Markdown container and
      tokenizes only up to it; with no `exit`, it ends at the container's end
      (`unclosed-block`, as now)
- [ ] Crossed exits and unmatched exits keep TASK-175's behaviour: balanced
      output, and an unmatched `exit` ignored
- [ ] Remove the structure pass's token rewriting that pairs make
      unnecessary, and the rule's reproduction of the old shape
- [ ] Tests for tight lists and `maxNesting` around directive blocks
- [ ] `bber check`'s diagnostics are unchanged (TASK-178's agreement test)
- [ ] Golden output unchanged; GitLab differential (per file and per book) and
      the `bber check` corpus run unchanged

## Notes

- Depends on TASK-178 (#841), whose `bber check` reads this parse, and on
  TASK-176 (#839). Before TASK-179 (#842), or with it.
- Design: [TASK-161](./TASK-161.md), "The pieces" (piece 1) and "The root
  problem"; [TASK-174](./TASK-174.md) Findings on token levels.
- The GitLab projects are read-only test input
  (`/Users/msimmer/code/tc/gitlab-projects`). Record output changes; never
  edit a project.
