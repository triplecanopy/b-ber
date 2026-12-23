// Moving a staged build's output into place (TASK-166).
//
// A staged build writes everything into its own directory,
// `<dist>/.work/<target>-<run>/`: the tree under the name it will have
// (`<dist>-<target>`), and the packaged file beside it. Only once it has
// succeeded does its output replace the previous one, so a build that fails
// leaves the last good output where it was, and several targets building at
// once write nothing in common.
//
// TASK-169 moves every target's output under `<dist>/<target>/`; that changes
// where `publish` moves things to, and nothing about the staging.

import path from 'node:path'
import type { BuildContext } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { removeOutput } from './clean'
import { distDir } from './context'

// The staged build's packaged file, and anything else it wrote beside its
// tree: everything in the staging directory but the tree
const packagedFiles = async (ctx: BuildContext): Promise<string[]> => {
  const { staging } = ctx.settings
  if (!staging || !(await fs.pathExists(staging.dir))) return []
  const tree = path.basename(distDir(ctx))
  return (await fs.readdir(staging.dir)).filter((name) => name !== tree)
}

// Earlier runs' staging directories of this target, which builds that
// failed kept (`settle`). A successful build makes them stale
const removeStale = async (ctx: BuildContext, dir: string) => {
  const work = path.dirname(dir)
  const own = path.basename(dir)
  const prefix = `${ctx.target.name}-`
  const stale = (await fs.readdir(work)).filter(
    (name) => name.startsWith(prefix) && name !== own
  )
  await Promise.all(stale.map((name) => fs.remove(path.join(work, name))))
}

// Replaces the target's output with the staged build's: removes what
// `clean` removed before staging (the output directory and the target's
// `*.<target>` files beside it), renames the tree into place, and moves the
// packaged file into the working directory. A build that is not staged has
// written its output in place already
export async function publish(ctx: BuildContext): Promise<void> {
  const { staging } = ctx.settings
  if (!staging) return

  const packaged = await packagedFiles(ctx)
  await removeOutput(staging.dist, ctx.target.name)
  if (await fs.pathExists(distDir(ctx))) {
    await fs.move(distDir(ctx), staging.dist)
  }
  await Promise.all(
    packaged.map((name) =>
      fs.move(path.join(staging.dir, name), path.join(staging.packages, name), {
        overwrite: true,
      })
    )
  )
  await fs.remove(staging.dir)
  await removeStale(ctx, staging.dir)
  log.info('publish [%s]', staging.dist)
}

// What a staged build that failed leaves. Its packaged file means the
// build got as far as writing its deliverable, and only what checks it
// failed: EPUBCheck, which rejects an epub after it is written. That output
// is published, as a failed build always left it. Anything else stays in the
// staging directory, which is kept so that it can be looked at, and the
// previous output stays in place
export async function settle(ctx: BuildContext): Promise<void> {
  const { staging } = ctx.settings
  if (!staging || !(await fs.pathExists(staging.dir))) return

  if ((await packagedFiles(ctx)).length) {
    await publish(ctx)
    return
  }
  // It failed before it wrote anything: there is nothing to look at
  if (!(await fs.pathExists(distDir(ctx)))) {
    await fs.remove(staging.dir)
    return
  }
  log.notice(
    '%s failed; what it built is in [%s], and its previous output is unchanged',
    ctx.target.name,
    staging.dir
  )
}
