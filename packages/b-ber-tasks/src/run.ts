// A run of `bber build`: plan, prepare once, then fan out (TASK-160, "Running
// a build: plan, prepare, fan out"; TASK-166).
//
// 1. **Prepare**, once, before any target builds, and outside every target's
//    log tag: the cover. metadata.yml's, or one generated from the book's
//    metadata into the run's working directory, which every target's
//    metadata lists (`metadataWithCover`). It used to be drawn once per
//    target, into each target's output (TASK-170).
// 2. **Fan out**: b-ber-lib's `runBuild` builds the targets at once, up to
//    `concurrency`, each staged in `<dist>/.work/<target>-<run>/` and moved
//    into place when it succeeds (`publish`). A failing target does not stop
//    the others.
// 3. **Finish**: what the run prepared is removed, and so are `.work` and
//    `<dist>` if they are empty. A failed target's staging directory is
//    kept, so `.work` stays when one failed. Each target that built is in
//    `<dist>/<target>/` (TASK-169).

import path from 'node:path'
import {
  type BuildContext,
  type Project,
  type RunOptions,
  randomHash,
  resolveConfig,
  runBuild,
  workDirectory,
} from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { coverImage, metadataWithCover } from './cover'
import { build, type SharedArtifacts } from './targets'

// Long enough that two runs in one project at once do not collide; short
// enough to read in a path
const RUN_ID_LENGTH = 8

// What a run prepared: the project every target builds, with a generated
// cover listed in its metadata, and what each target's build reads
export interface Prepared {
  project: Project
  shared: SharedArtifacts
}

export const runId = (): string => randomHash().slice(0, RUN_ID_LENGTH)

// The project's own config: the source and the dist directory every target
// shares unless its section sets one
const projectConfig = (project: Project) =>
  resolveConfig(project.config, undefined, project.overrides)

// Where a run prepares what its targets share, removed when it finishes
export const prepareDirectory = (project: Project, run: string): string =>
  path.join(workDirectory(projectConfig(project).dist), `prepare-${run}`)

// The run's preparation, once for every target. A cover generated here
// goes into `<dist>/.work/prepare-<run>/`, for the targets to copy
export async function prepare(
  project: Project,
  run: string
): Promise<Prepared> {
  const cover = await coverImage(
    { project, config: projectConfig(project) },
    prepareDirectory(project, run)
  )

  return {
    project: {
      ...project,
      metadata: metadataWithCover(project.metadata, cover),
    },
    shared: { cover },
  }
}

// The `dist` directories the run's targets build under: each target can set
// its own
const distDirectories = (project: Project, targets: string[]) => [
  ...new Set(
    [undefined, ...targets].map(
      (target) => resolveConfig(project.config, target, project.overrides).dist
    )
  ),
]

// Each target's output was `<dist>-<target>/`, beside `dist`, until 5.0. A
// build no longer writes or removes it, so a project that has one is told
// where its output went (TASK-169)
function warnAboutOldOutput(project: Project, targets: string[]): void {
  for (const target of new Set(targets)) {
    const { dist } = resolveConfig(project.config, target, project.overrides)
    const old = `${dist.replace(/[\\/]+$/, '')}-${target}`
    if (!fs.existsSync(old)) continue
    log.warn(
      '[%s] is the %s build from before b-ber 5.0, which builds into [%s] instead. Delete it',
      old,
      target,
      path.join(dist, target)
    )
  }
}

const removeIfEmpty = async (dir: string) => {
  if (!(await fs.pathExists(dir))) return
  if ((await fs.readdir(dir)).length === 0) await fs.remove(dir)
}

export interface BuildTargetsOptions extends Pick<RunOptions, 'concurrency'> {
  // Changes each target's context before it builds, as `bber serve` sets the
  // URLs it serves the build at
  configure?: (ctx: BuildContext) => void
}

// Builds `targets` of `project`: prepares once, then builds every target,
// staged, at most `concurrency` at once. Rejects with the first failure once
// every target has finished (b-ber-lib's `runBuild`)
export async function buildTargets(
  project: Project,
  targets: string[],
  { concurrency, configure }: BuildTargetsOptions = {}
): Promise<void> {
  const run = runId()
  const dists = distDirectories(project, targets)
  warnAboutOldOutput(project, targets)

  try {
    const prepared = await prepare(project, run)
    const { shared } = prepared
    await runBuild(
      prepared.project,
      targets,
      (ctx) => {
        configure?.(ctx)
        return build(ctx, shared)
      },
      { concurrency, run }
    )
  } finally {
    await fs.remove(prepareDirectory(project, run))
    // A run in which every target failed before writing anything made
    // `<dist>` only for its working directory
    await Promise.all(
      dists.map(async (dir) => {
        await removeIfEmpty(workDirectory(dir))
        await removeIfEmpty(dir)
      })
    )
  }
}
