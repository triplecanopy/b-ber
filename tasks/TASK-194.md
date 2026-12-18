# TASK-194: Exempt Renovate's lockfile PR from the release-age wait

**Epic:** Security
**GitHub Issue:** #890 — https://github.com/triplecanopy/b-ber/issues/890
**Scope:** monorepo

## Description

`renovate.json5` sets `minimumReleaseAge: '3 days'`, so a release has to be
on the registry for three days before Renovate takes it. It is a defence
against compromised publishes like the 2026-07 worm.

Renovate cannot apply that to lock file maintenance. A regenerated lockfile
has no single release to date, and under the default
`minimumReleaseAgeBehaviour: timestamp-required` "the `renovate/stability-days`
status check stays pending while `minimumReleaseAge` is set" (Renovate's
"Minimum Release Age" docs). So the weekly lockfile PR's check never passes.

#868, the lockfile PR opened on 2026-11-30, showed it: regenerated on
2026-12-10 and again on 2026-12-14, and `renovate/stability-days` was still
pending four days after each. It wasn't a required check (only
`build-and-test` and `e2e` are), so the PR could merge. But it showed as
unstable and sat under the Dependency Dashboard's "Pending Status Checks", and
it was never merged. That PR is the repo's only path for transitive
vulnerability fixes (TASK-129, TASK-125).

## Subtasks

- [x] `minimumReleaseAge: null` on the existing
      `matchUpdateTypes: ['lockFileMaintenance']` packageRule, with the reason
- [x] Say so beside the top-level `minimumReleaseAge` and in
      `docs/dependency-update-policy.md`'s lockfile section
- [x] `renovate-config-validator` from renovate@44.262.1 (the version
      that made #868) accepts the config
- [ ] After merge: Renovate's next run sets #868's (or its successor's)
      `renovate/stability-days` to passing

## Findings

### 2026-12-18: the exemption and what replaces it

Renovate's own `security:minimumReleaseAge*` presets set
`minimumReleaseAge: null` for lock file maintenance, for this reason. The
docs' pattern for exempting one kind of update is a packageRule with
`minimumReleaseAge: null`, shown for `pinDigest`. The repo already had a
packageRule matching `lockFileMaintenance` (`prPriority: 10`), so the setting
goes there.

**The cost:** the lockfile PR can now pull a transitive release published
hours before it runs. What guards it is CI, including the e2e suite, and the
weekly human review, whose "skim for packages added or removed" step the
policy doc now ties to this.

## Notes

- Raised with the user on 2026-12-14. Dependency health (#618) is closed and
  its successor strategy undecided (AGENTS.md), so it was filed under
  Security, since the release-age wait is a supply-chain defence.
