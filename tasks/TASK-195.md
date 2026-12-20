# TASK-195: List the nav documents in the OPF manifest every time

**Epic:** EPUB spec compliance
**GitHub Issue:** #768 — https://github.com/triplecanopy/b-ber/issues/768
**Scope:** b-ber-tasks

## Description

#768, found by TASK-153's tests: `Opf.createOpf` ran
`ManifestAndMetadata.init()` and `Navigation.init()` in one `Promise.all`.
The manifest is a scan of `OPS/`, and `Navigation.init` creates and then
writes `toc.ncx` and `toc.xhtml`. When the scan won, the manifest left one or
both out: the spine's `toc="_toc_ncx"` named nothing, the EPUB had no nav
document, and EPUBCheck failed it (OPF-049).

Measured (2026-12-18/19):
- Across the GitLab corpus, about 7% of OPFs, 84 to 118 per full run.
- On `main`, the golden xml test passed 6/6. On TASK-167's branch, whose
  logger change shifts the timing, it failed 3/6.

Filed as a bug in 2026-11; the user deferred it on 2026-12-18 and asked for
it on 2026-12-20, once it was making TASK-167's CI flaky.

## Subtasks

- [x] `createOpf` runs `Navigation.init` to the end, then the manifest scan
- [x] Replace the defect test with one that slows the nav documents down and
      expects both in the manifest; it fails without the fix
- [x] Golden output unchanged, and stable over repeated runs

## Findings

### 2026-12-20: navigation first, then the manifest

Sequential, not parallel. The manifest lists what is on disk and reads each
file to set its `properties` (`nav`, `scripted`), so it must see `toc.xhtml`
after its content is written, not only after it exists. Creating the empty
files first would fix the listing but leave the properties racing. The cost
is the overlap the two used to have, which is small next to the rest of the
step.

With the fix on TASK-167's branch, the golden test passed 8/8.
