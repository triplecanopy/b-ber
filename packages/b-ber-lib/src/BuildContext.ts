// One build of one target: the project, the target, the config it resolves
// to, and the collections its tasks fill. Created per target per run and
// passed down, to every task and to the library code they call. Never a
// global (TASK-160, TASK-163, TASK-173).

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

export function createBuildContext(
  project: Project,
  target: string
): BuildContext {
  const config = resolveConfig(project.config, target, project.overrides)
  return {
    project,
    target: getTarget(target),
    config,
    settings: readBuildSettings(
      config,
      target,
      (project.config as Record<string, unknown>)[target]
    ),
    hash: randomHash(),
  }
}

// Builds each target in turn, each in its own context. A failure stops the
// run, as `bber build` always has; running targets concurrently, with every
// target finishing, is TASK-166.
//
// Each target's build, creating its context included, runs in
// `log.withTarget`, so that everything it logs is tagged with the target
// (TASK-167) and the reporters can tell targets apart
export function runBuild(
  project: Project,
  targets: string[],
  build: (context: BuildContext) => Promise<unknown>
): Promise<void> {
  // A chain rather than a loop: each target's context is created only once
  // the previous target has finished
  return targets.reduce<Promise<void>>(
    (previous, target) =>
      previous.then(() =>
        log.withTarget(target, async () => {
          await build(createBuildContext(project, target))
        })
      ),
    Promise.resolve()
  )
}
