Refs #

<!--
Use "Refs" by default. Switch to "Closes" only when this PR does the task's
work: merging closes that issue. A PR that only files a PRD, or does part of a
task, keeps "Refs". See AGENTS.md, "Only the PR that does the work may say
Closes". Don't quote a closing keyword next to another issue's number anywhere
in this description: GitHub will close that issue too.

Title the PR as a conventional commit header, e.g.
`fix(markdown): anchors the figure directive pattern`, with the task ID at the
end if there is one: `feat(lib): builds every target at once (TASK-166)`. The
title becomes the commit on main, and the changelog is generated from it. A
change that breaks something takes `!` after the type or scope, and a commit
with a `BREAKING CHANGE:` footer saying what to change. The `pr-title` check
enforces both.

Sign your commits. main accepts only verified signatures, so a PR with an
unsigned commit cannot merge. See
https://docs.github.com/en/authentication/managing-commit-signature-verification
to set up signing with an SSH or GPG key. To sign commits already pushed, run
`git rebase --exec 'git commit --amend --no-edit -S' <b-ber's main>`, where
`<b-ber's main>` is your remote for this repository's main (often
`upstream/main`), then force-push.
-->

## Proposed Changes

- ...
- ...
- ...
