// Builds a throwaway b-ber project in a real temp directory, and the build
// context a task runs in: a plain object, as `createBuildContext` makes, put
// together here so that a test can set any part of it. A test changes what
// the build reads through `project.ctx`.
//
// With `chdir: true` the process moves into the temp directory and the
// context is given relative `src` and `dist`, as a real `b-ber build` run
// from the project root has. Some tasks join process.cwd() onto the context's
// paths and only work that way.
//
// `dist` is config.yml's `dist`, the directory each build's is in
// (`<dist>/<build>`, TASK-169).

import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import {
  configDefaults,
  getTarget,
  mergeConfig,
  Spine,
} from '@canopycanopycanopy/b-ber-lib'
import fs from 'fs-extra'

const toYamlList = (entries) =>
  entries
    .map((entry) => {
      if (typeof entry === 'string') return `- ${entry}`
      const [[name, attrs]] = Object.entries(entry)
      const lines = Object.entries(attrs).map(([k, v]) => `    ${k}: ${v}`)
      return [`- ${name}:`, ...lines].join('\n')
    })
    .join('\n')

export async function createProject({
  build = 'epub',
  toc = [],
  markdown = {},
  metadata = [],
  config = {},
  chdir = false,
  dist: distName = 'project',
} = {}) {
  const cwd = process.cwd()

  // realpath: on macOS os.tmpdir() is behind a symlink, and process.cwd()
  // reports the resolved path
  const root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'b-ber-tasks-'))
  )
  if (chdir) process.chdir(root)
  const base = chdir ? '' : root
  const src = path.join(base, '_project')
  const distBase = path.join(base, distName)
  const dist = path.join(distBase, build)

  await fs.ensureDir(path.join(src, '_markdown'))
  await fs.writeFile(path.join(src, 'toc.yml'), toYamlList(toc))
  await Promise.all(
    Object.entries(markdown).map(([name, body]) =>
      fs.writeFile(path.join(src, '_markdown', `${name}.md`), body)
    )
  )

  const spine = new Spine({
    src,
    dist,
    navigationConfigFile: path.join(src, 'toc.yml'),
  })

  const ctx = {
    project: {
      root,
      overrides: {},
      // The resolved config, which is all a task reads of it
      get config() {
        return ctx.config
      },
      metadata: { json: () => metadata },
      media: {},
      theme: {},
      audio: [],
      video: [],
    },
    target: getTarget(build),
    // Merged, so that a test can set one key of a group (`reader: { layout }`)
    config: mergeConfig({ ...configDefaults(), src, dist: distBase }, config),
    settings: {
      src,
      dist,
      // Not staged: the packaged file goes in the build's directory, as
      // createBuildContext gives a build outside a run
      packages: dist,
      config: {},
      guide: [],
      spine,
      toc: spine.nested,
      figures: [],
      footnotes: [],
      remoteAssets: [],
      loi: [],
    },
    hash: crypto.randomBytes(20).toString('hex'),
  }

  const cleanup = async () => {
    process.chdir(cwd)
    await fs.remove(root)
  }

  return { root, src, dist, ctx, cleanup }
}
