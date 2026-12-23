# TASK-196: Cover in fixtures what the GitLab corpus runs were checking

**Epic:** E2E testing
**GitHub Issue:** #905 — https://github.com/triplecanopy/b-ber/issues/905
**Scope:** b-ber-testing

## Description

Through 2026-12, agents verified changes by building every GitLab project
(about 240 × 7 targets) on `main` and on their branch and comparing the two.
That took hours of CPU per task, overheated the user's laptop, and checked
nothing after the PR merged. On 2026-12-23 the user stopped it: changes are
verified with the repo's own tests (AGENTS.md, "Verify with the repo's tests,
not the GitLab projects").

The runs did catch real behaviour, because the kitchen-sink fixture covers
one configuration: it sets both target URLs, has a `toc.yml`, lists a cover,
and so on. Each case below was found by a corpus run and is covered by unit
tests at most, not by a fixture that the e2e suite builds end to end.

| Case | Found by | What to pin |
| ---- | -------- | ----------- |
| `url` set (an S3 `remote_url` migrated) and no `web.url`/`reader.url` | TASK-182 | web pages, the web and reader manifests and `books.json` follow `url` |
| No `toc.yml`, a `<target>.yml` for each target (54 projects) | TASK-172 | each target reads its own file, with one warning per file |
| A `<target>.yml` identical to `toc.yml` | TASK-172 | the "Remove it" warning; the same spine |
| No cover listed in `metadata.yml` | TASK-170 | a cover is drawn into the build, the project is unchanged |
| The navigation leaves out a page | TASK-170, TASK-171 | the build warns and points at `bber toc`; `bber toc` adds it |
| Pages with numeric names (`1.md`) | TASK-171 | `bber toc` writes `- '1'`, and it reads back as the page |
| `footnotes.numbering: book` across documents | TASK-166 | the numbering runs across documents in every target, built concurrently |

## Subtasks

- [x] AGENTS.md: verify with the repo's tests; the GitLab projects are for
      research only. Throttle heavy commands on a laptop
- [x] TASK-185's corpus subtask becomes a fixture
- [ ] For each case above, check whether a test already pins it end to end;
      for the rest, add fixture content or a second small fixture project.
      Prefer a small fixture per configuration to growing kitchen-sink, whose
      golden output every change has to regenerate
- [ ] Golden output for any new fixture, and the e2e suite stays quick

## Notes

- TASK-166 is adding the book-numbered footnotes to kitchen-sink; check that
  before adding another.
- The old corpus scripts lived in session scratchpads and are gone. Don't
  recreate them for verification.
