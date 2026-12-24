# TASK-197: Replace glob with Node's fs.globSync

**Epic:** Node.js modernization
**GitHub Issue:** #909 — https://github.com/triplecanopy/b-ber/issues/909
**Scope:** b-ber-lib, b-ber-tasks

## Description

b-ber-lib (`Spine.markdownPages`) and b-ber-tasks
(`Navigation.compareXhtmlWithYaml`) each declared `glob@^7.2.3` as a runtime
dependency for one `glob.sync` call. Renovate's security PR #876 proposed
`^15.0.10` for CVE-2026-137196 (GHSA-qxr8-q827-836c, ignore patterns skip
the brace-expansion limit). b-ber passes no ignore patterns, so it was not
exposed, but the PR failed CI: glob 15 has no default export, so
`glob.sync` is undefined.

Node has `fs.globSync`, stable on every line in the root `engines` range
(`^22.23.4 || ^24.22.1 || >=26.12.1`). Using it removes the dependency from
both published packages instead of migrating it.

## Subtasks

- [x] `markdownPages` and `compareXhtmlWithYaml` use `fs.globSync`
- [x] Keep glob 7's result order (see Findings)
- [x] Drop `glob` from both packages' `dependencies`
- [x] spine.test.js spies on `fs.globSync` instead of mocking `glob`; a test
      pins the order
- [x] Gates: build, `npm test`, typecheck. The e2e golden test runs in CI

## Findings

### 2026-12-23: the order is the one thing that differs

Compared glob 7.2.3 and `fs.globSync` on Node 26 against a scratch
directory:

- Neither matches dotfiles or descends into dot directories by default.
- A missing `cwd` gives `[]` from `fs.globSync`, as glob 7 gave for a
  missing directory, so `renderedPages`' empty `_markdown` case is unchanged.
- **Order:** glob 7 sorts its results with `a.localeCompare(b, 'en')`
  (`common.js`, `alphasort`), so `Z.md` comes after `b.md`. `fs.globSync`
  returns directory order. glob 15 does not sort either, so the Renovate
  bump would have changed the order too. `markdownPages`' order is the order
  the spine appends pages its navigation leaves out, so both call sites sort
  the way glob 7 did.

After the change `glob` is still in the lockfile, but only as a dev
dependency (Jest's), so it no longer reaches users.

Release note (5.0): b-ber-lib and b-ber-tasks no longer depend on `glob`.
