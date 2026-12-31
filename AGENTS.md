# AGENTS.md — b-ber monorepo

Agent working standards for the `b-ber` monorepo. This document describes the
repository structure, package inventory, task system, commit conventions, and
coding standards that apply across all packages.

**Start here:** Run `git branch --show-current` before doing anything. The
active branch determines where your commits land. `main` is the trunk — the
`feat/upgrades` integration cycle merged into it at `4.0.0`, so there is no
long-lived integration branch any more. Implementation work belongs on a task
branch named `TASK-NNN-<short-descriptive-title>`, cut from `main`. If you are
on `main` with changes to make, create the task branch before making them.

Then read the epics on GitHub — that is where current state lives:

```bash
gh issue list --search 'type:Epic' --state open      # the eight epics
gh issue view <epic> --comments                      # an epic's sequencing and reasoning
gh api repos/triplecanopy/b-ber/issues/<epic>/sub_issues --jq '.[] | "#\(.number) \(.title)"'
```

This file (AGENTS.md) holds the standards and conventions. The **epic issues**
hold the live state: what is in progress, what is blocked, and the order work
has to happen in. `PLAN.md` used to do that and was deleted on 2026-09-23 — it
was hand-maintained derived data and drifted from the moment it was written
(TASK-126).

Package-specific AGENTS.md files extend this document with package-local
details (architecture, dev commands). Always read both this file and the
relevant package AGENTS.md before starting work. Note: tasks are **not** tracked
per package — all tasks live in the root `tasks/` directory (see Task System).

---

## What This Is

b-ber is a build framework and EPUB reader for producing publications in
multiple formats — EPUB 3, Mobi/KF8, static website, PDF, and InDesign XML —
from a single plain-text source. Source files are written in Markdown extended
with custom directives derived from the EPUB 3 Structural Semantic Vocabulary.
Themes are written in SCSS. The framework is distributed as a set of npm
packages in this Lerna-managed monorepo.

### How it works (high level)

```
Author writes Markdown + YAML config + SCSS overrides
  → b-ber-cli orchestrates the build
  → b-ber-tasks runs ordered build steps (parse → render → package)
  → b-ber-markdown parses the Markdown and its directives into a tree and
    renders it as XHTML (its /parse entry alone serves b-ber-validator)
  → b-ber-lib provides shared utilities across all build steps
  → b-ber-templates generates EPUB container/manifest files
  → b-ber-theme-* provides base SCSS (serif, sans)
  → Output: EPUB / website / PDF / XML in _project/builds/
  → Browser reading: b-ber-reader-react serves the EPUB via S3 manifest
```

---

## Package Inventory

### Entry / CLI

| Package     | Scope token | Purpose                                                      |
| ----------- | ----------- | ------------------------------------------------------------ |
| `b-ber-cli` | `cli`       | Command-line interface; entry point for all `b-ber` commands |

### Core library

| Package                   | Scope token         | Purpose                                                       |
| ------------------------- | ------------------- | ------------------------------------------------------------- |
| `b-ber-lib`               | `lib`               | Shared utilities used across the build pipeline               |
| `b-ber-logger`            | `logger`            | Logging utility; use this instead of `console.log`            |
| `b-ber-tasks`             | `tasks`             | Ordered build task definitions (parse, render, package, etc.) |
| `b-ber-validator`         | `validator`         | Validates OPF/NCX/spine output against EPUB spec              |

### Markdown and directives

| Package          | Scope token | Purpose                                                                  |
| ---------------- | ----------- | ------------------------------------------------------------------------ |
| `b-ber-markdown` | `markdown`  | Parses Markdown and b-ber's directives into a tree; renders it as XHTML |

It holds what were 22 packages before 5.0 (TASK-179): the 15 `b-ber-grammar-*`
packages (now `src/grammars/<name>`), the 5 `b-ber-parser-*` packages
(`src/parsers/<name>`), `b-ber-shapes-directives` (`src/shapes`) and
`b-ber-markdown-renderer`. Its `/parse` entry is the parse alone, loading no
render code; b-ber-validator depends on that only. The old packages are
deprecated on npm with the 5.0 release, and their scope tokens are retired.

### Shapes (data schemas)

| Package                    | Scope token          | Purpose                                    |
| -------------------------- | -------------------- | ------------------------------------------ |
| `b-ber-shapes-dublin-core` | `shapes-dublin-core` | Dublin Core metadata schemas               |

### Templates and resources

| Package           | Scope token | Purpose                                                    |
| ----------------- | ----------- | ---------------------------------------------------------- |
| `b-ber-templates` | `templates` | Handlebars templates for EPUB container/manifest/NCX files |
| `b-ber-resources` | `resources` | Static assets (fonts, icons) bundled into builds           |

### Themes

| Package             | Scope token   | Purpose                                               |
| ------------------- | ------------- | ----------------------------------------------------- |
| `b-ber-theme-serif` | `theme-serif` | Serif SCSS theme (base styles for serif publications) |
| `b-ber-theme-sans`  | `theme-sans`  | Sans-serif SCSS theme                                 |

### Readers

| Package              | Scope token    | Purpose                                         |
| -------------------- | -------------- | ----------------------------------------------- |
| `b-ber-reader`       | `reader`       | Legacy browser-based EPUB reader (not React)    |
| `b-ber-reader-react` | `reader-react` | Current React + Redux EPUB reader (user-facing) |

---

## Task System

**All tasks live in `tasks/` at the monorepo root. There are no package-level
task directories** — `packages/*/tasks/` was flattened into root on 2026-06-11
(the nesting added no value and forced a separate, colliding ID sequence).

### Where each fact lives

The hierarchy is `epic ← task`, held as GitHub **issue types** and **sub-issues**.
A third level exists only where a task genuinely has children (TASK-122–125 hang
off TASK-121); it is not applied uniformly.

Each fact has exactly **one** home. This is the whole design — the previous system
stored a task's status in three places and they disagreed within a day.

| Fact | Lives in | Changed by |
| ---- | -------- | ---------- |
| The PRD — problem, subtasks, findings | `tasks/TASK-NNN.md` | editing the file, in a PR |
| Which epic it belongs to | `**Epic:**` in the file → the issue's parent | editing the file, then `gh issue edit <n> --parent <epic>` |
| Open / closed | the GitHub issue | `Closes #NNN` in a PR body — automatic on merge |
| Todo / In Progress / Done | the Project board's `Status` field | dragging a card, or `gh` |
| Priority | the Project board's `Priority` field | the board |
| Sequencing, ordering, "why this before that" | the **epic issue body** | editing the epic |
| Discussion, decisions in flight | issue comments | commenting |

The epic assignment is the one fact stored twice, by design — the file names it so
the PRD is readable offline, GitHub holds it as the parent link so the tree works.
`npm run check:tasks` reconciles them; see Quality Gates.

**Do not reintroduce a `**Status:**` or `**Priority:**` field, a `.open` filename
suffix, or a hand-maintained index file.** Each of those is a second copy of
something above, and each one drifted.

### The epics

Every task belongs to exactly one, recorded as `**Epic:**` in the task header. The
declared list lives in [`tasks/EPICS.json`](./tasks/EPICS.json) with each epic's
issue number, and that file is what the check validates against:

| Epic | Issue |
| ---- | ----- |
| Upgrade tooling | [#615](https://github.com/triplecanopy/b-ber/issues/615) |
| Migrate JS→TS — **closed** 2026-11-07 by TASK-134, every package typed at its boundaries | [#616](https://github.com/triplecanopy/b-ber/issues/616) |
| Unit test coverage | [#471](https://github.com/triplecanopy/b-ber/issues/471) |
| E2E testing | [#505](https://github.com/triplecanopy/b-ber/issues/505) |
| Node.js modernization | [#474](https://github.com/triplecanopy/b-ber/issues/474) |
| React 19 (reader-react) — **closed** 2026-11-06, migration complete | [#617](https://github.com/triplecanopy/b-ber/issues/617) |
| Reader quality (reader-react) | [#713](https://github.com/triplecanopy/b-ber/issues/713) |
| Dependency health — **closed** 2026-11-28, every task done; how update work is tracked next is undecided | [#618](https://github.com/triplecanopy/b-ber/issues/618) |
| EPUB spec compliance | [#619](https://github.com/triplecanopy/b-ber/issues/619) |
| Build pipeline & directive redesign | [#792](https://github.com/triplecanopy/b-ber/issues/792) |
| Security — reporting policy, threat model, hardening | [#878](https://github.com/triplecanopy/b-ber/issues/878) |

**Dependency health** was run as a continuous epic from 2026-09-22 and closed on
2026-11-28 with all of its tasks done and Renovate on a working footing. The
strategy for dependency and security update work after it has not been chosen.
Until it is, the runbook in "Dependency Updates" below still applies, and a
dependency task that cannot wait is raised with the user rather than filed under
the closed epic by default. Record the strategy here once it is decided.

Adding an epic means a line in `tasks/EPICS.json`, an issue of type `Epic`, and a
row in the table above. If a task fits none of them, that is a signal to reframe
the task or raise a new epic — do not leave it unclassified.

### Closing an epic

**An epic closes when its "Done means" is true of the code, not when its last
sub-issue closes.** The two drift apart: tasks get filed for the work someone
thought of, and the definition names the outcome. Before closing an epic:

1. Re-read the **Done means** line in the epic body.
2. Check each part of it against `main` (grep, a build, a test run) and write
   down what you measured.
3. File a task for every gap, under the epic, and keep the epic open. A gap
   whose fix is designed in another epic can stay there; list it in this epic's
   body as a dependency, so this check finds it next time.
4. Close the epic only once nothing is left, with a comment saying what was
   checked.

This bit us on 2026-11-28: Node.js modernization (#474) had no open tasks, but
`fs-extra` was still imported in 33 source files and library code still called
`process.exit`. TASK-187 and TASK-188 were filed instead of closing it.

### Task ID and file naming

`TASK-NNN` — zero-padded three-digit integer in a single root-wide sequence,
assigned sequentially, never reused. One file per task: `tasks/TASK-NNN.md`, open
or closed alike. Ask GitHub which are open (`gh issue list`); the filename does not
say, deliberately.

Never delete a task file — except when explicitly consolidating duplicate/stub
tasks into a single canonical task (record the consolidation in the survivor).

### Creating a task

1. Take the next `TASK-NNN` in sequence and write `tasks/TASK-NNN.md` — run
   `/task-prd` for the template.
2. Open the issue and attach it to its epic in one step:
   ```bash
   gh issue create --title "TASK-NNN: <title>" --type Task \
     --parent <epic issue> --label <scope label> --body "<summary + file link>"
   ```
3. Write the resulting `**GitHub Issue:** #NNN — <url>` line into the task header.
4. `npm run check:tasks` to confirm the two agree.

`/sync-task-issues` does all of this and audits both sides.

### Closing a task

The PR that does the work says `Closes #NNN` in its body. Merging closes the issue,
and the board moves the card to Done. **There is nothing else to update** — no
status field, no rename, no index.

> ### 🛑 Only the PR that does the work may say `Closes`
>
> A PR that merely *files* a task's PRD must not. This bit us on 2026-09-22: PR
> #605 added the TASK-118 PRD, said `Closes #604`, and silently closed a task that
> had not been started. Nobody noticed until the migration audit a day later.
> Reference such a PR with `Refs #NNN` instead.
>
> **Never write a closing keyword followed by an issue reference in a commit
> message or PR body unless you mean to close that issue, even when quoting or
> explaining one.** GitHub acts on `close`/`closes`/`closed`, `fix`/`fixes`/`fixed`
> and `resolve`/`resolves`/`resolved` followed by `#N` or an issue URL. In a PR
> body it acts when the PR merges; in a commit message, when the commit reaches
> `main`. Backticks and code spans do not stop it. This is how #604 was closed a
> **second** time, on 2026-09-24: commit `0a27b365` (TASK-126) explained the
> first incident by quoting the keyword and the number. The same commit closed
> TASK-115's issue in passing, which happened to be finished already. When you need to describe
> one, say "the closing keyword" and keep the number out of the same phrase.
> Issue comments and files in the repo (like this one) are safe.
>
> Before pushing, check:
> `git log --format=%B origin/main..HEAD | grep -inE '\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\b:?[[:space:]]*(#|https://github\.com/[^ ]+/issues/)[0-9]+'`.
> Every match should be an issue the branch is meant to close.

### Closed tasks

Do not edit a task file once its issue is closed. If work needs to continue, open a
new task referencing the original. Exception: minor factual corrections (wrong
issue number, broken link, obvious typo) — note the correction in the task's Notes
section.

For full PRD template, parent task guidance, and sub-task conventions, run
`/task-prd`.

---

## Commits

Format: `<type>(<scope>): <short imperative description>`

Scope token matches the package name (see Package Inventory). Use `monorepo`
for cross-package or root changes.

**Types:** `fix`, `feat`, `chore`, `refactor`, `test`, `docs`

```
fix(reader-react): removes transition from leaf elements
docs(monorepo): add root AGENTS.md
```

- Imperative mood: "removes", "adds" — not "removed"
- Subject line under 72 characters
- One logical change per commit
- `npm test` passes before committing

### Breaking changes

A commit that changes what a book project or a caller of the packages has to
do marks it twice: `!` after the type or scope, and a `BREAKING CHANGE:`
footer saying what to change.

```
feat(lib)!: derives every target's URL from one url key

BREAKING CHANGE: `remote_url` is now `url`, and `base_url` and `reader_url`
follow it. An old key is still read, with a warning naming its replacement.
```

The footer is the changelog's text for the change, so write it for the person
upgrading a book, not for the reviewer: what moved, what to rename, what to
run. It ends at the first blank line or trailer.

### PR titles

**A PR's title is a conventional commit header too**, with the task ID at the
end: `feat(lib): builds every target at once (TASK-166)`. Every PR is
squash-merged, so the title becomes the commit on `main`, and `CHANGELOG.md`
is generated from those commits (see Releases). The
[`pr-title.yml`](.github/workflows/pr-title.yml) check fails a title the
changelog cannot read, or one with `!` whose commits have no
`BREAKING CHANGE:` footer, or a breaking commit under a title without `!`.

Issue titles are unchanged: `TASK-NNN: <title>`, as `check:tasks:remote`
expects. Before 2026-12-31, PRs were titled the same way, and the changelog
script reads those old commits by the commits listed in their squash bodies.

---

## Branch Strategy

**`main` is the trunk, and it is protected.** The `feat/upgrades` integration
cycle merged into `main` and shipped as `4.0.0`; there is no long-lived
integration branch any more.

> ### 🛑 Never push or merge directly to `main`
>
> `main` requires a pull request. Push your task branch to `origin` and open a
> PR — do not `git checkout main && git merge <branch>`, even when the merge is a
> clean fast-forward and the gates are green. This bit us on 2026-09-20: TASK-112
> and TASK-114 were merged locally into `main`, which forced the branch
> protection rule to be disabled to get them pushed. Local gates passing is not
> the thing the rule is protecting.
>
> This applies to **every** change, including a one-line docs fix. There is no
> "too small for a PR" exception; a protected branch has no size threshold.

**Task branches — one branch per task, named for it:**

```
TASK-NNN-<short-descriptive-title>
```

e.g. `TASK-112-dirname-asset-paths`, `TASK-109-scss-toolchain`. The task number
comes first so the branch, the PRD in `tasks/`, and the GitHub issue all carry
the same identifier and sort together. Keep the slug short and descriptive —
kebab-case, a few words, no package prefix (the PRD's `**Scope:**` field records
the package).

The workflow:

1. Open the task PRD first (`/task-prd`) so the number exists — it names the
   branch.
2. `git checkout -b TASK-NNN-<slug>` from an up-to-date `main`.
3. Do the work, committing with conventional messages scoped to the package.
4. Run the Quality Gates below, then open the issue (`/sync-task-issues`).
5. `git push -u origin TASK-NNN-<slug>` and open a PR against `main`:
   ```bash
   gh pr create --base main --title "<type>(<scope>): <subject> (TASK-NNN)" \
     --body "Closes #NNN …"
   ```
6. Once CI is green, click **Merge when ready** to add the PR to the merge queue
   (see "The merge queue" below). There is no need to bring the branch up to
   date first. `Closes #NNN` closes the issue and the board moves the card to
   Done — there is nothing else to update.

A task that splits into genuinely parallel slices may use
`TASK-NNN-<slug>-<pkg>` per slice, each with its own PR.

### 🛑 Dispatching subagents in isolated worktrees — read before spawning

**Worktree isolation bases the new worktree off the repository's DEFAULT branch
(`main`), NOT the branch you are currently on.** Since `main` became the trunk
this is usually what you want — but it is still wrong whenever you are working
on a task branch that the subagent needs to build on. A subagent cannot detect
this from `git branch --show-current` (it sees its own fresh `worktree-agent-*`
branch) and AGENTS.md alone will not save it. This bit us on 2026-06-19, back
when `main` trailed the integration branch: three worktree subagents branched
off the `3.1.0` commit, edited stale task files and an old `package.json`, and
their branches could not be merged without clobbering newer work — the
orchestrator had to reconcile by hand. The `npm install` step below still
applies unconditionally.

**The orchestrator (the spawning agent) MUST, in every worktree subagent's
prompt:**

1. **Pin the base trunk as the first step:** instruct the subagent to run
   `git reset --hard <trunk>` (e.g. `git reset --hard main`, or your task
   branch when the subagent must build on it) before doing anything else. This
   re-points the fresh worktree branch (and its working tree) at the correct
   trunk; it is safe even though that trunk is checked out
   in the main tree (reset moves the *current* branch pointer, it does not check
   out the trunk branch).
2. **Install deps:** then run `npm install` — a fresh worktree shares git history
   but **not** `node_modules` (gitignored), so `jest`, `madge`, build/watch tools
   are absent until installed. A source-touching agent that cannot run the test
   suite cannot verify its own change.
3. **Leave bookkeeping to the parent:** the subagent should edit task-file
   *content* only (subtasks, findings) and touch nothing on GitHub — no closing
   issues, no re-parenting. The parent does that after merge. Two subagents
   editing the same issue body clobber each other silently; two editing the same
   file at least conflict loudly.
4. **Pin the build to the worktree:** every lerna command (`npm run build`,
   `npm run typecheck`, `npm test`) must run as
   `NX_WORKSPACE_ROOT_PATH=$(git rev-parse --show-toplevel) NX_DAEMON=false npm run …`.
   lerna runs through Nx, which takes the *topmost* directory containing
   `node_modules/nx` as its workspace root, and this repo has no `nx.json` to stop
   it. A worktree under `.claude/worktrees/` therefore builds, and `clean`s, the
   **main checkout's** packages, and its own `dist/` stays empty, so its `tsc`
   results are wrong. Through the Nx daemon it can even build another worktree.
   This bit us on 2026-11-07 (TASK-119/134): three of four subagents built the
   main checkout before noticing.

After the subagents finish, **verify each branch's base before merging**
(`git merge-base <trunk> <branch>` should be at/near `<trunk>` HEAD, not an old
release). If you skipped step 1, do not merge — lift the artifacts file-by-file
and reconcile onto the trunk by hand. For branch-sensitive work that also needs
`node_modules`, prefer running the subagent **non-isolated in the main checkout**
(sequentially, to avoid concurrent-commit index races) over worktree isolation.

---

## Code Standards

These apply to all JavaScript/TypeScript in the monorepo.

- **Use `const` and `let`. Never `var`.**
- **Async/await over callbacks** wherever the calling environment supports it.
- **Named exports preferred** over default exports for library code; default exports are
  acceptable for React components.
- **No `console.log` in production paths.** Use `b-ber-logger` for all output.
- **No magic numbers without a comment** explaining why the value is what it is.
- **No polling.** Use observers, event listeners, or promise chains.
- **No deprecated Node.js APIs.** Keep compatibility with the engine range in `package.json`.
- **Render code branches on what a target supports, never on its name.**
  Grammar, parser, renderer and template code reads the target's `features`
  (`ctx.target.features`, or `env.document.target` in a render; b-ber-lib's
  `Target.ts`, TASK-164), not `target.name === 'reader'`.
  `npm run check:targets`, part of `npm test`, fails on a comparison with a
  target's name there. The names are still public in four places, so they are
  frozen: config.yml's `<target>:` sections, media.yml's keys, SCSS `$build`
  and `window.bber.env`.
- Comments should explain the WHY, not the WHAT. Do not restate the code.
- Do not add error handling for scenarios that cannot happen. Only validate at
  system boundaries (CLI input, external API responses, file system reads).

### React-specific (b-ber-reader-react and any future React packages)

> **🛑 Reader tasks — read the conventions first.** Before writing any code for
> a **Reader quality (reader-react)** task, or the closed React 19 migration's
> (TASK-068, 073 and TASK-094–100), you **must** read
> [`packages/b-ber-reader-react/MIGRATION-CONVENTIONS.md`](./packages/b-ber-reader-react/MIGRATION-CONVENTIONS.md).
> It is the binding spec for those tasks: behavior-preservation rules, the
> per-commit verification gate, the class→functional and HOC→hook patterns, and
> the cross-version pitfalls that snapshots do **not** catch — state batching
> (§3c), effect cleanup/idempotency + StrictMode (§3d), and render purity (§3e).
> Each task also names the model best suited to it (`**Model:**` field).

- No new class components. All new components must be functional.
- No deprecated lifecycle methods (`UNSAFE_*`). Use `useEffect` + `useRef`.
- No `setInterval` / `requestAnimationFrame` loops for DOM measurement.
  Use `ResizeObserver` or `MutationObserver`.

---

## Releases

**Releases are automated. Do not run `lerna publish`.**

`lerna publish` bundles two jobs: `lerna version` (bump, commit, tag, **push**)
and the npm publish. That push targets `main`, which is protected — so it cannot
work here, and it fails *after* creating the commit and tag. That is exactly how
it failed on 2026-09-20: it produced a `4.0.1` commit and a `v4.0.1` tag, the push
was rejected, npm was never reached, and the retry had to move to `4.0.2` because
a rejected version still burns the number. The root `publish:latest` script that
invoked it has been removed.

Two workflows split the halves so neither needs a protection bypass:

| Workflow | Trigger | Does |
| -------- | ------- | ---- |
| [`release-prepare.yml`](.github/workflows/release-prepare.yml) | manual (`workflow_dispatch`, pick `patch`/`minor`/`major`) | builds, tests, bumps versions, pushes `release/x.y.z`, opens a PR |
| [`release-publish.yml`](.github/workflows/release-publish.yml) | push to `main` | rebuilds, tests, `lerna publish from-package`, tags `vx.y.z` |

### Versioning

Semver, with every package moving in lockstep (lerna's fixed mode).

**The next release is `5.0.0`** (decided 2026-12-13). `main` has held
breaking changes since `4.0.3`: #865 removed a published package, #866
changed b-ber-validator's API, and TASK-179 replaces the 22 directive
packages with b-ber-markdown. So pick **`major`** when cutting it.

**Breaking changes merge when they are ready.** There is no holding branch
and no "merge only once 5.0 is next" rule, which an older plan
(TASK-160/161) used to keep `main` releasable as 4.x. Breaking work merged
after `5.0.0` is cut waits for the next major. A fix that 4.x users need
without upgrading is cut from the `v4.0.3` tag on a branch of its own.

### To cut a release

1. Actions → **Release · prepare version PR** → Run workflow. Leave the bump on
   `auto`: major if any commit since the last tag breaks something, minor if
   any adds a feature, patch otherwise. **Leave the branch selector on
   `main`.**
2. Review the PR it opens, `CHANGELOG.md` included. Edit the changelog on the
   release branch if it needs it. Merging the PR **is** the release.
3. `release-publish.yml` publishes, tags, and creates the GitHub Release from
   the version's changelog section. Nothing else to do.

### The changelog

[`scripts/changelog.js`](./scripts/changelog.js) (`npm run changelog`) writes
`CHANGELOG.md` from the commits since the last tag (TASK-045). It has no
dependencies; it replaced conventional-changelog-cli, which could not read the
`TASK-NNN:` squash titles of most of `main`'s history.

- A release lists features, fixes, performance work and reverts, by package
  scope, and every breaking change whatever its type. chore, docs, test,
  refactor, ci, build and style commits are left out.
- **Write upgrade notes ahead of the release under `## Unreleased`** at the top
  of `CHANGELOG.md`, in the PR that makes the change. The next release takes
  that text as the start of its section. 5.0's migration guide is there.
- `node scripts/changelog.js --stdout` previews the next release's section.
  `--bump` prints the bump `auto` would choose. `--all` rewrites every released
  section from the tags, keeping the `## Unreleased` text; it was run once, to
  backfill 3.0.7 to 4.0.3.
- The input is the commits on `main`, so the changelog is only as good as the
  PR titles and `BREAKING CHANGE:` footers (see Commits).

> ⚠️ **Run it from `main`, not a feature branch.** `release-prepare.yml` cuts the
> release branch from whatever ref it runs on, so running it against a feature
> branch produces a release PR containing that branch's **unmerged** commits — the
> version bump plus whatever else is sitting there. Verified on 2026-09-20: a run
> against `TASK-115-uglifyjs-path` opened a "4.0.3" PR carrying two unmerged
> commits alongside the bump. Harmless if you notice, a surprise release if you do
> not. Running against a branch is only useful for *testing* the workflow itself,
> and the release PR it produces should be closed rather than merged.

Merge that PR by whatever method you like — the tag is created afterwards from
`main`, so a squash cannot orphan it.

### Why it is built this way

- **`lerna publish from-package` performs no git operations.** It publishes every
  workspace package whose `package.json` version is not yet on the registry. No
  commit, no tag, no push — so protected `main` is never in its way. It is also
  what makes `release-publish.yml` safe to run on *every* push to `main`: when
  there is nothing new, every version is already published and the job no-ops.
  It guards on that explicitly before doing any work.
- **The tag is created last, on `main`, only after npm accepts the release.** So a
  tag can never point at a version that failed to publish, nor at a commit a
  squash-merge rewrote away. `lerna version` runs with `--no-git-tag-version`,
  which in lerna means "do not commit *or* tag" — the workflow commits the bump
  itself.
- **`--force-publish`** because `lerna.json` is in fixed mode and this workspace
  has always moved in lockstep (at `4.0.2`, even untouched packages like
  `b-ber-theme-sans` were published). Bump together rather than letting change
  detection split the workspace.
- **The version commit is authored through GitHub's `createCommitOnBranch`
  GraphQL mutation, not `git commit`.** `main`'s ruleset requires verified
  signatures, and a runner has no signing key — a plain commit by
  `github-actions[bot]` comes back `verified: false, reason: unsigned` and the
  release PR is unmergeable. Commits made through that mutation are signed by
  GitHub itself ("GitHub Web Flow"), which satisfies the rule **without** putting
  a private key in secrets. `.github/scripts/build-release-commit.js` builds the
  payload from the bump `lerna version` leaves in the working tree, and refuses to
  run if anything other than `package.json`/`package-lock.json`/`lerna.json` is
  dirty — so an unrelated stray edit cannot ride out inside a commit titled
  "4.0.3". The workflow then asserts `signature.isValid` before opening the PR.
- **Both workflows build before publishing, and that is not belt-and-braces.** No
  package defines `prepublishOnly`, `prepare` or `prepack`, and the root's
  `prepublishOnly` never fires because the root is `private: true` and is never
  published. So **nothing builds these packages as part of publishing** —
  `lerna publish` ships whatever is sitting in each `dist/`. `b-ber-tasks` had a
  `prepare` script that did this correctly until `c12c5aaf` (TASK-030) replaced it
  with a plain `build`; `4.0.2` shipped correct artifacts only because the tree
  happened to be freshly built by hand. Build precedes test because several
  packages' tests import a sibling's built `dist`.

### Requiring the CI gate

`.github/workflows/ci.yml` runs build + test on every pull request, but a workflow
alone blocks nothing — it has to be a **required status check** on `main`. Until it
is, a red PR can still be merged, which is how the 4.0.3 bump reached `main`
unpublishable.

GitHub only offers a check in the ruleset UI after it has reported at least once,
so the order matters:

1. Merge `ci.yml`, then open or push any PR so the `build-and-test` check runs once.
2. Repository **Settings → Rules → Rulesets → "Base Rules"**.
3. Under **Branch rules**, tick **Require status checks to pass**.
4. Click **Add checks**, search `build-and-test`, and select it. If it does not
   appear, the check has not reported yet — go back to step 1.
5. Leave **Require branches to be up to date before merging** unticked. The
   merge queue gives the same guarantee without the manual loop (see below).
6. Leave **Do not require status checks on creation** unticked.
7. **Save changes** at the bottom.

Verify it worked by opening a throwaway PR with a deliberate lint error: the merge
button should be blocked, not just red.

`required_status_checks` is what the ruleset calls this rule; confirm it with
`gh api repos/triplecanopy/b-ber/rulesets/<id> --jq '[.rules[].type]'`.

**`pr-title`** ([`pr-title.yml`](.github/workflows/pr-title.yml), TASK-045)
is required the same way, once it has reported. It reports in the merge queue
too, skipped there, so requiring it cannot strand a queued PR. With it, the
repository's squash-merge setting takes the commit title from the PR title
always (`squash_merge_commit_title: PR_TITLE`), not from a single-commit PR's
commit, so the title the check passed is the one that lands.

**Which jobs a PR runs depends on what it changes** (TASK-137). A `changes` job
sorts the PR's files with [`scripts/ci-changes.js`](./scripts/ci-changes.js):

- **inert** (docs, task PRDs, templates): only `task-files` runs;
- **unit** (Jest tests, scripts, other workflows): `build-and-test` runs too;
- **full** (package source, manifests, `ci.yml`, the e2e suite): `e2e` runs as
  well.

Its verdict is in the `changes` job summary. Two rules for anyone changing this:

- **Never filter with workflow-level `paths:`/`paths-ignore:`.** A required check
  whose workflow never starts leaves the PR stuck on "Expected". A job skipped by
  `if:` reports success, which is why the filtering is per job.
- **Files no rule matches are `full`.** Add a rule to `ci-changes.js`, with a
  test in `scripts/__tests__/`, to move a new kind of file down a tier. Never
  add a catch-all that does the reverse. Markdown under `_project/` or
  `fixtures/` is build input and stays `full`.

### The merge queue

PRs merge through GitHub's merge queue (TASK-138), configured as the
`merge_queue` rule on "Base Rules". **Merge when ready** adds a PR to the queue.
GitHub builds it on top of `main` plus everything queued ahead of it, runs the
required checks on that, and squash-merges in order. Queue every PR that is
ready at once; nobody brings a branch up to date by hand.

It replaced "require branches to be up to date", which made merging serial: merge
one, update the next, wait for CI, merge, repeat. Each PR now runs CI twice, once
on the PR and once in the queue.

- **`ci.yml` must keep its `merge_group:` trigger.** The queue waits for
  `build-and-test` to report on each group. Remove the trigger and every queued
  PR times out.
- **Queue runs are scoped like PR runs.** A group has no PR file list, so
  `changes` diffs the group's head against its base
  (`ci-changes.js --diff <base> <head>`) and applies the same tiers.

### Force-push rulesets

Two rulesets block force-pushes, and they split the branches between them:

- **"Block force-push — all branches"** covers `~ALL` except `renovate/**`.
  It was added during the 2026-07-13 recovery, after a compromised account
  force-pushed a worm to 18 branches. It has no bypass.
- **"Block force-push — renovate/\*\* (Renovate app may bypass)"** covers only
  `renovate/**`, with the Renovate app (ID 2740) as its sole bypass.

Renovate rebases its branches by force-pushing them. Under a single
all-branches rule, ticking a PR's rebase checkbox does nothing: Renovate unticks
the box and the push is rejected. **Do not merge these back into one ruleset.**

### Required secrets

`NPM_TOKEN` — an npm automation token with publish rights to the
`@canopycanopycanopy` scope. Everything else uses the default `GITHUB_TOKEN`.

### Manual fallback

If the workflows are unavailable, the same two steps by hand — note that the
version PR still has to go through `main`'s protection:

```bash
npm run release:version          # bump and changelog; leaves them uncommitted
git checkout -b release/x.y.z && git commit -am "chore(release): x.y.z" && git push -u origin release/x.y.z
gh pr create --base main --title "chore(release): x.y.z"      # then merge

git checkout main && git pull
npm run release:publish          # build + test + lerna publish from-package
git tag vx.y.z && git push origin vx.y.z
node scripts/changelog.js --notes x.y.z > notes.md
gh release create vx.y.z --verify-tag --title vx.y.z --notes-file notes.md
```

Both `release:*` scripts exist so a hand publish cannot skip the build.

### If a release fails partway

Check `npm view <pkg> versions` before retrying. A version already on the
registry cannot be republished, so the retry has to move to the next number —
which is why `4.0.1` is a pushed tag with no release behind it. `from-package`
makes a partial failure recoverable: rerun it and it publishes only the packages
that did not make it.

### Known gaps

- The root `postpublish` hook (`scripts/run-ci.js`, which triggers a remote
  CircleCI pipeline) never fires either, for the same `private: true` reason. It
  has been inert since the root became private.
- `publish:canary` and `publish:lts-2` still call `lerna publish` directly. The
  canary path creates no version commit so it is unaffected; `publish:lts-2`
  targets the `lts-2` branch and only works while that branch is unprotected.
- CircleCI still owns build/test on PRs, and builds in staged `--concurrency=1`
  steps rather than the plain `npm run build` these workflows use. Consolidating
  the two definitions is follow-up work.
- The changelog is one file for the whole workspace, since every package moves
  in lockstep. A per-package changelog would mostly say "version bump only".

---

## Dependency Updates

[Renovate](https://docs.renovatebot.com) handles both version updates and
security updates. Its config is [`renovate.json5`](./renovate.json5), and the
comments there explain each rule. It replaced Dependabot in TASK-129. **Do not
re-add `.github/dependabot.yml`.** Two bots mean duplicate PRs for the same
advisory.

**How each PR is tested, and who does what, is in
[`docs/dependency-update-policy.md`](./docs/dependency-update-policy.md).** Read
it before reviewing a major or a `[security]` PR that crosses a major. Jest
passing is not enough for those: several dependencies are mocked in exactly the
tests that would catch a break.

**How specifiers are written** (TASK-122, enforced by `.syncpackrc` through
`npm run deps:dedupe`, which `npm test` runs):

| Where | Style | Why |
| ----- | ----- | --- |
| `devDependencies`, and anything in the private root or `b-ber-testing` manifests | exact, `1.2.3` | never published, so the manifest states exactly what was tested |
| `dependencies` of published packages | `^` floored at the tested version, `^1.2.3` | users install these without our lockfile; a caret lets their npm dedupe and take patches, and the floor keeps them off anything older than we tested |
| `peerDependencies` | a deliberate range | left alone; Renovate widens these and never bumps them |
| `@canopycanopycanopy/*` | exact, set by lerna | not hand-edited |

Every package must agree on one version of each dependency. Renovate's
`rangeStrategy: 'bump'` keeps the specifier and the lockfile moving together.
When adding a dependency by hand, `npm install --save-exact` for a dev
dependency, or `npm install <pkg>@^<version>` for a runtime one, then
`npm run deps:dedupe`.

**Start at the Dependency Dashboard issue.** It is the one place that lists
everything pending, and Renovate keeps it current:

| What you see | What it means | What to do |
| ------------ | ------------- | ---------- |
| PR labelled `security` | a GitHub advisory, opened immediately, possibly a major | review it on its own merits |
| `minor-patch`, `react`, `types`, … PRs | routine in-range updates, Mondays, at most 5 open | merge when green |
| `lock file maintenance` PR | the **transitive** path: the lockfile regenerated weekly | review weekly; this is what clears transitive advisories |
| Dashboard "Pending Approval" | majors and 0.x minors, held on purpose | tick the box to open one when you are ready to do the migration |
| Dashboard "Rate-Limited" | over the 5-PR limit, queued | nothing; they open as others merge |

**Transitive vulnerabilities.** Renovate cannot target a transitive dependency.
It only fixes packages declared in a `package.json`. Work through these in order
(TASK-125):

1. **Is the parent even used?** Removing a vestigial dependency fixes everything
   under it. `tar` was 59% of the alerts and imported nowhere (TASK-120).
2. **The weekly lockfile PR.** It pulls every transitive dependency up within
   its parents' ranges. In the TASK-129 measurement that cleared 31 of 46
   vulnerable packages. To take a patched version sooner, run `npm update <pkg>`
   in a task PR (TASK-140, TASK-141).
3. **A major on the direct dependency that brings it in.** That is a task, not
   a bot PR.
4. **`overrides` in the root `package.json`**, only when no parent release
   accepts the fix.

Never use `npm audit fix --force`: it makes unreviewed major changes.

An `overrides` entry pins a version across the whole tree, including for
consumers of the published packages. It is invisible tech debt, so every entry
needs:

- an entry in a `//overrides` object next to it, keyed by the same package,
  naming the advisory and the parent that blocks the real fix (JSON has no
  comments);
- a removal condition, e.g. "drop when lerna allows js-yaml ≥ 4.3.2";
- a check that it does not contradict a parent's `peerDependencies`.

Review the entries in two places, with no separate schedule:

- when reviewing the weekly lockfile PR, delete any entry whose removal
  condition is now met;
- when changing the parent an entry works around.

There are none today. lerna pins `js-yaml` exactly at 4.3.0 (TASK-140), and that
is left alone because the copy is dev-only.

**Testing a config change before merging it:**

```bash
RENOVATE_TOKEN=$(gh auth token) RENOVATE_PLATFORM=github RENOVATE_ONBOARDING=false \
RENOVATE_REQUIRE_CONFIG=ignored RENOVATE_DRY_RUN=full RENOVATE_CONFIG_FILE=$PWD/renovate.json5 \
LOG_LEVEL=debug LOG_FORMAT=json npx renovate@<pinned version> triplecanopy/b-ber > dryrun.ndjson
```

It reads the live repo and alerts but pushes nothing. The plan is the last log
line carrying `branchesInformation`. The CLI needs Node `^24.11.0`.

**Node.js itself is not covered.** Renovate's security PRs come from GitHub's
npm advisories. A vulnerability in the Node runtime, or in something it bundles
(OpenSSL, Brotli, undici), produces no `[security]` PR. Renovate's routine
bumps of `node-version` and CI images also wait out the 3-day release age and
the Monday schedule. So check [Node's security releases](https://nodejs.org/en/blog/vulnerability)
by hand. When one affects a line we run, update all of these in one PR:

- the CircleCI images in `.circleci/config.yml` (until TASK-118 retires it);
- the root `engines.node` range, which names the minimum patched version on each
  supported line.

The `setup-node` steps already take the newest 24.x (`check-latest: true`), so
they need no change. TASK-135 (CVE-2026-111497) is the worked example.

---

## Quality Gates

Before marking any task complete:

1. `npm test` passes in the affected package(s). This includes
   `npm run check:tasks`, which validates every task file's `**Epic:**` against
   `tasks/EPICS.json` — the check that catches a stray or invented epic value.
   `npm run typecheck` must also be green: CI runs it in the required
   `build-and-test` job, after the build (TASK-119). New code takes real types;
   an explicit `any` warns under Biome's `noExplicitAny`.
2. The task PRD is updated (subtasks checked, findings recorded)
3. Changes committed with a conventional commit message
4. The PR body says `Closes #NNN`, which closes the issue on merge
5. If the completed task unblocks or re-orders something, update the **epic
   issue body** — that is where sequencing lives. If it was the epic's last
   open task, do not close the epic yet: follow "Closing an epic"
6. If the task changes how the monorepo is configured or structured: update this file

`npm run check:tasks:remote` additionally reconciles each open task's title and
parent against GitHub. It needs a token, so it is not part of `npm test`; it runs
daily via `.github/workflows/task-hierarchy.yml` and can be run by hand any time.

**Verify with the repo's tests, not the GitLab projects.** The publication
projects outside the repo (`gitlab-projects/`) are not a test suite. Don't
build, render or read them to check a change: building them all takes hours
of CPU and overheats the machine, and nothing checks it again later. A case
worth checking belongs in a unit test or in a fixture in
`packages/b-ber-testing`, where it keeps being checked. If a change needs a
case no test or fixture covers, add one. Use the projects only for research
the user has asked for, such as surveying how many projects use a key.
(Decided 2026-12-23. TASK-196 moves the cases earlier corpus runs caught
into fixtures.)

Run heavy commands at low priority on a laptop: `nice -n 19 npm run build`,
and likewise for `npm test` and Playwright. Not `taskpolicy -b`: it keeps
the processes on the efficiency cores, where Jest's 5-second timeouts fail
(`sass.test.js` did, 2026-12-23).

**Changing build output.** The e2e suite's golden-output test (TASK-152)
compares every file of the kitchen-sink fixture's epub, web, reader and sample
builds with a committed snapshot. A change that alters output fails it. If the
change is intended, regenerate the snapshot (see b-ber-testing's AGENTS.md)
and commit it with the change, so the PR shows the output diff.

**Run tests before committing.** Always run `npm test` (or the affected
package's test suite) before creating a commit. `npm test` runs `biome check .`,
then `check:tasks`, then `check:targets`, then `deps:dedupe` (syncpack), then the Jest suite. Pre-commit hooks via Husky should enforce this
automatically, but hooks are not always reliable — treat manual verification as
the primary gate, not the hook. Do not commit code that has not passed its tests.

**Linting and formatting.** The monorepo uses [Biome](https://biomejs.dev) for
linting and formatting (`biome.json` at the repo root). `biome check .` lints and
checks formatting; `biome check --write .` auto-fixes violations. Biome replaces
ESLint + Prettier — do not add ESLint or Prettier dependencies or configs.

Biome checks JavaScript, TypeScript, JSON, and the few CSS and HTML files.
**Markdown, SCSS, YAML and SVG are excluded on purpose** (`files.includes` in
`biome.json`, TASK-156). Biome 2.6 started formatting and linting them by
default: it would realign every Markdown table in `tasks/`, reformat the
themes and workflows, and flag Sass functions as unknown CSS. Taking any of
them on is a decision of its own, made in a task, not a side effect of a
version bump.

**Test propagation rule:** After any change to a shared library, run the test
suite of every package that imports it — not just the package being changed.
Many packages mock shared libs (e.g. `b-ber-logger`, `b-ber-lib`) in their own
tests; a change to the real module may require updating both the module tests
and the mock-based tests in dependent packages.

**Large task strategy:** Before starting a task that will require editing many
files (e.g. converting a package with 20+ source files to TypeScript), assess
the scope and break it into independently-completable chunks. Use parallel
subagents to work on disjoint file groups simultaneously — for example, split
a TypeScript conversion into groups of 5–8 files per agent and run them in
parallel. This avoids context-limit failures mid-task, reduces total elapsed
time, and produces checkpointable progress. A task is a good candidate for
parallel subagents when: (1) the files to change are independent of each other,
(2) each chunk can be verified in isolation, and (3) the total estimated edits
exceed what comfortably fits in one context window.

---

## GitHub Issues

**Every open task has an issue.** This replaced the old "active working set only"
policy on 2026-09-23 (TASK-126): the hierarchy *is* the sub-issue tree, so a task
without an issue is a hole in it. A backlog stub with no issue is now a gap to
fill, not a correct state.

- **Epics** are issues of type `Epic`, one per entry in `tasks/EPICS.json`.
- **Tasks** are issues of type `Task`, each a sub-issue of its epic — or of a
  parent task, where one genuinely exists.
- **Closed tasks are not backfilled.** The 90 pre-migration ones stay as files;
  their issues, where they exist, were never parented and that is fine. The
  reconcile check skips anything closed.

Cross-reference both directions: `**GitHub Issue:** #NNN — <url>` in the task
header, a `**Task file:**` link in the issue body.

Issues that are not tasks — bug reports, feature requests from outside the task
system — are welcome and do not need a PRD. Put them under the epic they belong to
if one fits; leaving them unparented is acceptable for genuinely unsorted work.

Use the **`gh` CLI** for all issue operations. Run `/sync-task-issues` to audit and
sync both sides — it has the full procedure, label table, and exact commands.

---

## Adding AGENTS.md to a New Package

When starting work on a package that does not yet have an AGENTS.md:

1. Read the package's `package.json`, `README.md`, and key source files
2. Create `AGENTS.md` in the package root with:
   - What this package does (one paragraph + data flow if relevant)
   - Dev commands (`npm test`, `npm run build`, etc.)
   - Package-specific code standards (beyond the monorepo standards above)
   - Architecture notes (key files, major abstractions)
   - Do **not** add a task system section or a `tasks/` directory — all tasks
     live in the root `tasks/` (see Task System)
3. Create `CLAUDE.md` containing only `@AGENTS.md`
4. Do not copy-paste the monorepo-level standards verbatim — reference this file instead

---

## Monorepo Dev Commands

```bash
# Install all packages and link first-party deps (npm workspaces)
npm install

# Clean all package node_modules and reinstall from scratch
npm run bootstrap:clean

# Build all packages
npm run build

# Run all tests (biome check, task-hierarchy check, target-name check,
# specifier check, then jest)
npm test

# Validate task files against the declared epics (offline, part of npm test)
npm run check:tasks

# Also reconcile open tasks' titles and parents against GitHub (needs gh auth)
npm run check:tasks:remote

# Check every specifier against .syncpackrc: one version per dependency, exact
# for dev deps, ^ for published runtime deps (part of npm test)
npm run deps:dedupe

# Fail on a comparison with a target's name in render code (part of npm test)
npm run check:targets

# Lint and format check only (no tests)
npm run check

# Auto-fix lint and formatting violations
npm run format

# TypeScript type-check across all packages (needs a build first; reports
# every failing package, not just the first)
npm run typecheck

# Check for circular imports
npm run check:circular

# Run lerna commands
npm run lerna -- <command>

# Watch mode (all packages)
npm run watch
```

See individual package `AGENTS.md` files for package-specific commands.
