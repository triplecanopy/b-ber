// One build of one target: the project, the target, the config it resolves
// to, and the collections its tasks fill. Created per target per run and
// passed down, to every task and to the library code they call. Never a
// global (TASK-160, TASK-163, TASK-173).

import os from 'node:os'
import log from '@canopycanopycanopy/b-ber-logger'
import { type Config, resolveConfig } from './ConfigSchema'
import {
  type BuildSettings,
  type Project,
  randomHash,
  readBuildSettings,
} from './Project'
import { getTarget, type Target } from './Target'

export interface BuildContext {
  project: Project
  // What the build produces, and what that format supports
  target: Target
  // The resolved config: defaults ← config.yml ← its section for this
  // target ← --config ← flags
  config: Config
  settings: BuildSettings
  // Names the production stylesheet; one per build
  hash: string
}

// One build of `target`. With `run`, the build is staged: it writes into
// `<dist>/.work/<target>-<run>/`, and b-ber-tasks moves its output into place
// once it succeeds (TASK-166)
export function createBuildContext(
  project: Project,
  target: string,
  { run }: { run?: string } = {}
): BuildContext {
  const config = resolveConfig(project.config, target, project.overrides)
  return {
    project,
    target: getTarget(target),
    config,
    settings: readBuildSettings(
      config,
      target,
      (project.config as Record<string, unknown>)[target],
      run
    ),
    hash: randomHash(),
  }
}

export interface RunOptions {
  // How many targets build at once. Every target, by default, up to the
  // machine's parallelism; 1 builds them one after another
  concurrency?: number
  // Stages every build under this run's name (`createBuildContext`)
  run?: string
}

// Builds every target, at most `concurrency` at once, each in its own
// context. A target named twice is built once: two builds of one target
// would share their output, their log tag and their timer.
//
// A failing target does not stop the others: every target that starts runs
// to the end (TASK-160, "Concurrency, failures and the logger"). Once all
// have finished, the run rejects with the first failure, which the build has
// reported already, so the CLI prints nothing more for it (TASK-167); it
// resolves when every target built.
//
// Each target's build, creating its context included, runs in
// `log.withTarget`, entered inside the queued function so that the store is
// the target's, and everything it logs is tagged with it (TASK-167)
export async function runBuild(
  project: Project,
  targets: string[],
  build: (context: BuildContext) => Promise<unknown>,
  { concurrency, run }: RunOptions = {}
): Promise<void> {
  const unique = [...new Set(targets)]
  const limit = Math.max(
    1,
    Math.floor(
      concurrency ?? Math.min(unique.length, os.availableParallelism())
    )
  )

  // In the order they finish, so that the first is the first reported
  const failures: unknown[] = []
  const buildOne = async (target: string): Promise<void> => {
    try {
      await log.withTarget(target, async () => {
        await build(createBuildContext(project, target, { run }))
      })
    } catch (error) {
      failures.push(error)
    }
  }

  // A pool of workers that share one queue: each takes the next target as it
  // finishes one, so targets start in the order given
  const queue = unique.values()
  const worker = async (): Promise<void> => {
    const next = queue.next()
    if (next.done) return
    await buildOne(next.value)
    return worker()
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, unique.length) }, worker)
  )

  if (failures.length) throw failures[0]
}
