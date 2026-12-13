# TASK-191: Add a security policy and threat model

**Epic:** Security
**GitHub Issue:** #879 — https://github.com/triplecanopy/b-ber/issues/879
**Scope:** monorepo

## Description

b-ber had no `SECURITY.md`, and GitHub private vulnerability reporting was
off. Someone who found a vulnerability had no private channel, and nothing
said what b-ber treats as trusted input, so neither a reporter nor a
maintainer could tell whether a given report was in scope.

This came up with #877 (2026-12-04): an account linked to an automated
security-scanning service publicly claimed a file-read vulnerability, with
the details only on the scanner's dashboard behind a login. It was treated
as spam, but a real reporter would have had nowhere better to go.

## Subtasks

- [x] Enable GitHub private vulnerability reporting (done with
      `gh api -X PUT repos/triplecanopy/b-ber/private-vulnerability-reporting`)
- [x] Add `SECURITY.md` at the repo root: how to report, what to include,
      supported versions, what is and is not in scope
- [x] Open the Security epic (#878) and add it to `tasks/EPICS.json` and
      AGENTS.md
- [ ] File the dev-server binding gap (see Findings) as its own task

## Findings

### Path-handling audit (2026-12-13)

The audit checked every place b-ber reads a file from a path that comes from
outside, prompted by #877's "read local files" claim.

- **b-ber-reader-react: no file or URL read is driven by the reader's URL.**
  `manifestURL`, `bookURL` and `projectURL` come only from the host page's
  settings (`components/App.tsx`). The query string's `slug` is looked up in
  the already-loaded spine (`Reader/index.tsx`, `find(spine, { slug })`) and
  never turned into a request URL.
- **`bber serve` serves only the build directory.** browser-sync's
  `server.baseDir` is `distDir(ctx)`, and its static handler (serve-static)
  rejects paths that escape it. **But browser-sync listens on all interfaces
  by default**, so the build is reachable from the local network even without
  `--external`. That flag only chooses which URL to open. This is the one
  hardening gap the audit found.
- **Directive and config paths are not contained.** `state.src.images()` and
  friends are `path.join(srcDir, '_images', …)`, so an image `source` of
  `../../x` resolves outside the project. The file is only stat'd and read by
  `getImageDimensions`; nothing copies it into the build (the `copy` task
  copies `_images/` wholesale). `bber deploy` builds an `aws s3 cp` shell
  string from `config.yml`'s `deploy.bucket` and the working directory.
  Neither is a vulnerability under the threat model: a project already runs
  code at build time, because `readTheme` (b-ber-lib `Project.ts`) `require`s
  its theme from the project's `themes/` directory. `SECURITY.md` says so, so
  reports like this can be answered by pointing at it.

## Notes

`SECURITY.md` names no response time on purpose; there is no on-call
rotation behind it.
