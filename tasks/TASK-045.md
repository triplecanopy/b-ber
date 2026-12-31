# TASK-045: Refactor changelog generation and release workflow

**Epic:** Upgrade tooling
**GitHub Issue:** #513 — https://github.com/triplecanopy/b-ber/issues/513
**Scope:** monorepo

## Description

The current changelog workflow is manual and fragile. `npm run changelog` runs
`conventional-changelog -p angular -i CHANGELOG.md -s -r 0` which rewrites the
single root-level `CHANGELOG.md` from scratch. The full release sequence —
build, version bump, changelog update, publish — must happen in a specific
order with no automation to enforce it or catch sequencing errors.

Problems with the current setup:

- **Single file, no per-package granularity.** All packages share one
  `CHANGELOG.md` at the root. Since Lerna uses a fixed version (`3.1.0`
  for all packages), readers can't tell which package a change affected.
- **Manual sequencing.** There is no script or workflow that runs the release
  steps in order. A missed step silently produces an inconsistent release.
- **No draft / review step.** The changelog is generated and immediately
  committed; there is no opportunity to review or edit entries before they
  land on `main`.
- **Stale format.** The angular preset produces `Bug Fixes` / `Features`
  sections from conventional commit types, but the entries are one-liners
  with no context — not useful for consumers reading the changelog.

### Desired end state

A changelog process that:

1. Runs without a required mental model of step order
2. Produces entries that are readable by a human who hasn't seen the commits
3. Has a review/edit step before entries are committed
4. Works with the existing conventional commit format already in use

### Options to evaluate

| Approach           | Notes                                                                               |
| ------------------ | ----------------------------------------------------------------------------------- |
| `changesets`       | Monorepo-native; contributors add a changeset file per PR; tool assembles CHANGELOG |
| `release-please`   | Google's tool; opens a release PR automatically; works with conventional commits    |
| `semantic-release` | Fully automated tag + publish; complex config; CI-only                              |
| AI-assisted        | Agent reads commit range, writes human-readable summaries, opens a draft PR         |
| Keep current       | Fix the sequencing with a release script; improve the template                      |

The "agentic" option — running an agent over the commit range to produce
prose summaries — is worth evaluating. The agent would read `git log` since
the last tag, group commits by type and scope, draft a CHANGELOG entry in
markdown, and open a PR for review. This is the most work to build but
produces the highest-quality output.

`changesets` is the lightest-weight tool option. It adds per-PR changeset
files that are later assembled into a CHANGELOG, gives contributors a natural
review moment, and has good Lerna integration.

`release-please` is the best fit if the team wants full automation with
minimal overhead — it reads conventional commits and opens a release PR on
every push to `main`.

## Subtasks

- [x] Audit the current release workflow end-to-end; document the exact steps
      required today and where errors have occurred (the release half was
      done by TASK-115: `release-prepare.yml`/`release-publish.yml`)
- [x] Evaluate changesets vs release-please vs AI-assisted approach (Findings)
- [x] Prototype the chosen approach on a branch: `scripts/changelog.js`
- [x] PR titles are conventional commit headers, checked by `pr-title.yml`
- [x] Update root `package.json` scripts to reflect new workflow
- [x] Document the new release process in AGENTS.md
- [x] Backfill `CHANGELOG.md` from 3.0.7 to 4.0.3, and write 5.0's upgrade
      notes under `## Unreleased`
- [x] Test a full cycle locally: bump, changelog, release commit payload,
      release notes (Findings). The workflows' first real run is 5.0.0.
- [ ] After merge: require the `pr-title` check, and set the squash title to
      the PR title (`squash_merge_commit_title: PR_TITLE`)

## Notes

Branch: `feat/upgrades` (research); implementation on a dedicated branch.

The "agentic" release workflow would work as follows:

1. Agent is invoked with a commit range (e.g. `v3.1.0..HEAD`)
2. Agent reads each commit, groups by scope (package), identifies breaking
   changes and notable features
3. Agent drafts a changelog entry in a human-readable format (prose + bullets)
4. Agent opens a draft PR with the changelog update + version bump for review

This could be implemented as a Claude Code slash command or a GitHub Actions
workflow that calls the Anthropic API. The main tradeoff: the output requires
human review before merging, but produces far better changelog entries than
`conventional-changelog` does mechanically.

Related: [[TASK-036]] (Lerna upgrade — version and publish commands change in v7+)

## Findings

### 2026-12-31: what was there, and why plain generation could not work

- `CHANGELOG.md` stopped at 3.0.6 (2023-03-03). `npm run changelog`
  (conventional-changelog-cli 2.2.2, angular) existed, and no workflow ran it.
- commitlint ran only in the local husky hook. CI checked nothing, and the
  hook never sees a PR title.
- Squash merges take the PR title as the commit subject when a PR has more
  than one commit. Titles were `TASK-NNN: Sentence`, so 51 of the 124 commits
  on `main` since 4.0.3 had subjects no conventional tool reads, and they were
  the largest changes. Run over that range, conventional-changelog found 9
  entries in 124 commits, labelled the release `0.1.7` (the private root's
  version) and copied `Co-Authored-By:` trailers into the notes.
- No commit on `main` since 4.0.3 declared a break, though 5.0 has many.

### Decision

Our own script, no dependencies (chosen by the user 2026-12-31, "for now, we
can change later"), over:

| Option | Why not |
| ------ | ------- |
| `lerna version --conventional-commits` | a changelog per package, mostly "version bump only" in a lockstep workspace; little control over what is left out; same unreadable input |
| release-please | would replace the signed-commit release workflow that works |
| changesets | a hand-written file per PR, which is the manual step this removes |
| semantic-release | pushes to and publishes from protected `main` |
| AI-written prose | can sit on top later; needs an API key and is not repeatable |

The fix is in the input: conventional PR titles with the task ID at the end,
and `BREAKING CHANGE:` footers, which survive the squash because the squash
body is the PR's commit messages. The script reads old `TASK-NNN:` squashes
by the leading commit listed in their body, which is how the 5.0 history is
recovered without rewriting it.

Tooling keys off commits and PRs, not `tasks/*.md`: the user means to move
off the task files to GitHub's own issues and Projects.

### The backfill

`--all` regenerated every released section from the tags. For the releases
the old file had, the entries are the same (3.0.6: 2, 3.0.0: 27, 2.0.0: 62).
3.0.7 to 4.0.3 are new. The lts-2 branch's 2.0.1–2.1.0 tags are not on `main`
and are not listed. 5.0's breaking changes were recorded in no commit, so its
upgrade notes were written by hand under `## Unreleased`, from the PR bodies
of #777, #807, #857, #865, #866, #875, #882, #883, #887, #892, #893, #895 and
#913 and the release-note lines in TASK-169 and TASK-173. The release takes
them as the start of its section.

### Local dry run

In a scratch clone: `--bump` gives `major`; with `lerna.json` at 5.0.0 the
script writes the section, `build-release-commit.js` accepts `CHANGELOG.md`
and `lerna.json` with headline `chore(release): 5.0.0`, and `--notes 5.0.0`
prints the section. A second run refuses rather than replace the section,
whose intro would be lost.
