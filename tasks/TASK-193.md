# TASK-193: Delete the dead directive parser code

**Epic:** Build pipeline & directive redesign
**GitHub Issue:** #885 — https://github.com/triplecanopy/b-ber/issues/885
**Scope:** b-ber-markdown

## Description

Since TASK-175 the directive rule in b-ber-markdown-renderer parses every
block directive itself. The old per-directive markdown-it plugins are no
longer registered, but their code survived, and [TASK-179](./TASK-179.md)
moved it into b-ber-markdown unchanged so that the consolidation stayed a
pure move. It is dead: nothing in a build or in `bber check` calls it.

| What | Before TASK-179 | After TASK-179 |
| ---- | --------------- | -------------- |
| The section, dialogue and figure parser plugins | `packages/b-ber-parser-{section,dialogue,figure}/` | `packages/b-ber-markdown/src/parsers/{section,dialogue,figure}/` |
| Each grammar's exported `plugin` field, which only re-exports those, and the fields' tests | `packages/b-ber-grammar-*/src/index.ts` | `src/grammars/*/index.ts` |
| The container code left in the gallery parser (its `markGalleryItems` is live; keep it) | `packages/b-ber-parser-gallery/src/` | `src/parsers/gallery/` |
| `validateOpen`, which only the old plugins call | `packages/b-ber-grammar-renderer/src/index.ts` | `src/grammars/renderer/` |

Deleting it changes the modules' exports but no output. After TASK-179 the
grammars and parsers are internal to b-ber-markdown, so it breaks no public
API. Before TASK-179 it would, which is why it waits for it.

## Subtasks

- [ ] Confirm each item above is unreachable (no import outside its own tests;
      `check:circular`'s import graph helps)
- [ ] Delete them and their tests
- [ ] Golden output and the renderer's output snapshot unchanged

## Notes

- Depends on TASK-179 (#842).
- TASK-179's Findings list further follow-ups that are not dead code: move
  node creation into the rule, make speaker-line and gallery-item marking walk
  only their own block, and stop declaring `ClosedBy` twice. They are not part
  of this task.
