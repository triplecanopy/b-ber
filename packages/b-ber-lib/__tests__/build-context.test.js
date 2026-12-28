// loadProject, config layering and BuildContext (TASK-163, TASK-173). Each
// test runs in a real temporary project, because the loaders read relative
// to the working directory.

import os from 'node:os'
import path from 'node:path'
import { setImmediate as nextTurn } from 'node:timers/promises'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { createBuildContext, runBuild } from '../src/BuildContext'
import { loadProject } from '../src/Project'

jest.mock('@canopycanopycanopy/b-ber-logger')

const cwd = process.cwd()
let root

const writeProject = async (dir, { config = {}, src = '_project' } = {}) => {
  const yaml = Object.entries({ src, dist: 'project', ...config })
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n')
  await fs.outputFile(path.join(dir, 'config.yml'), `${yaml}\n`)
  await fs.outputFile(path.join(dir, src, 'toc.yml'), '[]\n')
  await fs.outputFile(
    path.join(dir, src, 'metadata.yml'),
    `- term: title\n  value: ${src} title\n`
  )
  await fs.ensureDir(path.join(dir, src, '_markdown'))
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'bber-context-'))
  process.chdir(root)
})

afterEach(async () => {
  process.chdir(cwd)
  await fs.remove(root)
})

describe('loadProject', () => {
  it('reads config.yml, metadata.yml and the theme', async () => {
    await writeProject(root)
    const project = loadProject(root)

    expect(project.config.src).toBe('_project')
    expect(project.metadata.json()).toEqual([
      { term: 'title', value: '_project title' },
    ])
    expect(project.theme.name).toBe('b-ber-theme-serif')
  })

  it('applies the overrides before it reads anything', async () => {
    // `--theme` and `--src` used to arrive after State had loaded both
    // (TASK-162, audit bug 1)
    await writeProject(root)
    await writeProject(root, { src: 'content' })
    await fs.outputFile(
      path.join(root, 'config.yml'),
      'src: _project\ndist: project\n'
    )

    const project = loadProject(root, {
      src: 'content',
      theme: 'b-ber-theme-sans',
    })

    expect(project.metadata.json()[0].value).toBe('content title')
    expect(project.theme.name).toBe('b-ber-theme-sans')
    // config.yml itself is kept as it was read
    expect(project.config.src).toBe('_project')
  })

  // It created `_media` and the themes directory until TASK-170
  it('writes nothing to the project: missing directories read as empty', async () => {
    await writeProject(root)
    await fs.outputFile(path.join(root, '_project', '_media', 'a.mp4'), '')
    await fs.outputFile(path.join(root, '_project', '_media', 'b.mp3'), '')
    expect(loadProject(root)).toMatchObject({
      audio: ['b.mp3'],
      video: ['a.mp4'],
    })

    await fs.remove(path.join(root, '_project', '_media'))
    const project = loadProject(root)

    expect(project).toMatchObject({ audio: [], video: [] })
    expect(fs.existsSync(path.join(root, 'themes'))).toBe(false)
    expect(fs.existsSync(path.join(root, '_project', '_media'))).toBe(false)
  })
})

describe('createBuildContext', () => {
  it("builds into the target's directory under the resolved dist", async () => {
    await writeProject(root)
    const project = loadProject(root, { dist: 'out' })
    const context = createBuildContext(project, 'epub')

    expect(context.target.name).toBe('epub')
    expect(context.config.dist).toBe('out')
    // The target owns `<dist>/<target>`, its packaged file included
    // (TASK-169)
    expect(context.settings.dist).toBe(path.join('out', 'epub'))
    expect(context.settings.packages).toBe(path.join('out', 'epub'))
    expect(context.settings.staging).toBeUndefined()
  })

  // TASK-166: a build in a run writes into its own staging directory, under
  // `<dist>/.work/`, with the tree under the target's name, and the packaged
  // file beside it. Both go to `<dist>/<target>` (TASK-169)
  it('stages a build that is part of a run', async () => {
    await writeProject(root)
    const project = loadProject(root, { dist: 'out' })
    const context = createBuildContext(project, 'epub', { run: 'r1' })

    expect(context.settings).toMatchObject({
      dist: path.join('out', '.work', 'epub-r1', 'epub'),
      packages: path.join('out', '.work', 'epub-r1'),
      staging: {
        dir: path.join('out', '.work', 'epub-r1'),
        dist: path.join('out', 'epub'),
        packages: path.join('out', 'epub'),
      },
    })
    // Every page of the spine is read from where the build writes it
    expect(context.settings.spine.dist).toBe(context.settings.dist)
  })

  it("resolves the config with the target's section", async () => {
    // Ignored since 2019 until TASK-163
    await writeProject(root, {
      config: { noindex: false, epub: { noindex: true } },
    })
    const project = loadProject(root)

    expect(createBuildContext(project, 'epub').config.noindex).toBe(true)
    expect(createBuildContext(project, 'web').config.noindex).toBe(false)
  })

  it('gives every context its own hash and collections', async () => {
    await writeProject(root)
    const project = loadProject(root)
    const a = createBuildContext(project, 'epub')
    const b = createBuildContext(project, 'epub')

    expect(a.hash).not.toBe(b.hash)
    expect(a.settings.figures).not.toBe(b.settings.figures)
  })
})

// Each target's navigation file (TASK-172): `navigation`, by default
// toc.yml, and for one release a `<target>.yml` that nothing names
describe('navigation', () => {
  const write = (name, text) =>
    fs.outputFile(path.join(root, '_project', name), text)
  const spineOf = (context) =>
    context.settings.spine.flattened.map(({ fileName }) => fileName)

  beforeEach(async () => {
    jest.clearAllMocks()
    await writeProject(root)
    await write('toc.yml', '- one\n')
    await write('_markdown/one.md', '')
    await write('_markdown/two.md', '')
  })

  it('reads toc.yml by default', () => {
    const context = createBuildContext(loadProject(root), 'reader')
    expect(context.config.navigation).toBe('toc.yml')
    expect(spineOf(context)).toEqual(['one', 'two'])
    expect(log.warn).not.toHaveBeenCalled()
  })

  it("reads the file a target's section names", async () => {
    await writeProject(root, {
      config: { reader: { navigation: 'reading.yml' } },
    })
    await write('reading.yml', '- two\n- one\n')
    const project = loadProject(root)

    expect(spineOf(createBuildContext(project, 'reader'))).toEqual([
      'two',
      'one',
    ])
    expect(createBuildContext(project, 'epub').config.navigation).toBe(
      'toc.yml'
    )
    expect(log.warn).not.toHaveBeenCalled()
  })

  it('reads a <target>.yml nothing names, with a warning naming the line to add', async () => {
    await write('reader.yml', '- two\n- one\n')
    const project = loadProject(root)

    expect(project.config.reader).toEqual({ navigation: 'reader.yml' })
    expect(spineOf(createBuildContext(project, 'reader'))).toEqual([
      'two',
      'one',
    ])
    expect(spineOf(createBuildContext(project, 'epub'))).toEqual(['one', 'two'])
    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(log.warn).toHaveBeenCalledWith(
      '`_project/reader.yml` is read for reader because of its name, which b-ber will stop doing. Add `navigation: reader.yml` to the `reader:` section of config.yml'
    )
  })

  it('says to remove a <target>.yml that lists what toc.yml does', async () => {
    // The same list, written another way
    await write('web.yml', '# a copy\n- "one"\n')
    const project = loadProject(root)

    expect(createBuildContext(project, 'web').config.navigation).toBe('web.yml')
    expect(log.warn).toHaveBeenCalledWith(
      '`_project/web.yml` is the same as `toc.yml`, which web reads without it. Remove it'
    )
  })

  it('compares a file that does not parse as different', async () => {
    await write('web.yml', '- [one\n')
    loadProject(root)
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining('`_project/web.yml` is read for web')
    )
  })

  it('looks in the source directory the overrides give', async () => {
    await writeProject(root, { src: 'content' })
    await fs.outputFile(path.join(root, 'content', 'epub.yml'), '[]\n')
    const project = loadProject(root, { src: 'content' })
    expect(project.config.epub).toEqual({ navigation: 'epub.yml' })
  })

  // A build created an empty one until TASK-170
  it('reads a missing toc.yml as empty, so the spine is every Markdown file', async () => {
    await fs.remove(path.join(root, '_project', 'toc.yml'))
    const context = createBuildContext(loadProject(root), 'epub')
    expect(spineOf(context)).toEqual(['one', 'two'])
    expect(fs.existsSync(path.join(root, '_project', 'toc.yml'))).toBe(false)
  })

  it('reports a navigation file that does not exist', async () => {
    await writeProject(root, { config: { navigation: 'missing.yml' } })
    const project = loadProject(root)
    expect(() => createBuildContext(project, 'epub')).toThrow()
    expect(log.error).toHaveBeenCalledWith(
      "The epub build's navigation file [_project/missing.yml] does not exist. `navigation` in config.yml names it"
    )
  })
})
describe('runBuild', () => {
  // The real logger's, so that the target is really looked up
  const actual = jest.requireActual('@canopycanopycanopy/b-ber-logger')
  const realLog = actual.default ?? actual

  beforeEach(() => {
    log.withTarget.mockImplementation((target, fn) =>
      realLog.withTarget(target, fn)
    )
  })

  it("runs each target's build tagged with the target", async () => {
    await writeProject(root)
    const project = loadProject(root)
    const tags = []

    await runBuild(project, ['epub', 'web'], async (context) => {
      await nextTurn()
      tags.push([context.target.name, realLog.target])
    })

    expect(tags).toEqual([
      ['epub', 'epub'],
      ['web', 'web'],
    ])
    expect(realLog.target).toBeUndefined()
  })

  it('builds every target at once by default, each in its own context', async () => {
    await writeProject(root)
    const project = loadProject(root)
    const order = []

    await runBuild(project, ['epub', 'web'], async (context) => {
      order.push(`start ${context.target.name}`)
      await nextTurn()
      order.push(`end ${context.target.name}`)
    })

    expect(order).toEqual(['start epub', 'start web', 'end epub', 'end web'])
  })

  it('builds at most `concurrency` targets at once, in the order given', async () => {
    await writeProject(root)
    const project = loadProject(root)
    let running = 0
    let most = 0
    const started = []

    await runBuild(
      project,
      ['web', 'epub', 'reader', 'sample', 'xml'],
      async (context) => {
        started.push(context.target.name)
        running += 1
        most = Math.max(most, running)
        await nextTurn()
        await nextTurn()
        running -= 1
      },
      { concurrency: 2 }
    )

    expect(most).toBe(2)
    expect(started).toEqual(['web', 'epub', 'reader', 'sample', 'xml'])
  })

  it('builds one target after another with a concurrency of 1', async () => {
    await writeProject(root)
    const project = loadProject(root)
    const order = []

    await runBuild(
      project,
      ['epub', 'web'],
      async (context) => {
        order.push(`start ${context.target.name}`)
        await nextTurn()
        order.push(`end ${context.target.name}`)
      },
      { concurrency: 1 }
    )

    expect(order).toEqual(['start epub', 'end epub', 'start web', 'end web'])
  })

  it('caps the default at the machine’s parallelism', async () => {
    await writeProject(root)
    const project = loadProject(root)
    const cpus = jest.spyOn(os, 'availableParallelism').mockReturnValue(2)
    let running = 0
    let most = 0

    await runBuild(project, ['epub', 'web', 'reader'], async () => {
      running += 1
      most = Math.max(most, running)
      await nextTurn()
      running -= 1
    })
    cpus.mockRestore()

    expect(most).toBe(2)
  })

  it('builds a target named twice once', async () => {
    await writeProject(root)
    const project = loadProject(root)
    const built = []

    await runBuild(project, ['epub', 'web', 'epub'], async (context) => {
      built.push(context.target.name)
    })

    expect(built).toEqual(['epub', 'web'])
  })

  it('stages each build under the run it is given', async () => {
    await writeProject(root)
    const project = loadProject(root)
    const staged = []

    await runBuild(
      project,
      ['epub', 'web'],
      async (context) => {
        staged.push(context.settings.staging.dir)
      },
      { run: 'r1' }
    )

    expect(staged).toEqual([
      path.join('project', '.work', 'epub-r1'),
      path.join('project', '.work', 'web-r1'),
    ])
  })

  // TASK-160: a failing target does not stop the others. Every target runs to
  // the end; the run rejects with the first failure once all have finished
  it('builds every target when one fails, then rejects with the first failure', async () => {
    await writeProject(root)
    const project = loadProject(root)
    const finished = []
    const first = new Error('epub failed')
    const second = new Error('reader failed')

    const run = runBuild(
      project,
      ['epub', 'web', 'reader'],
      async (context) => {
        const { name } = context.target
        await nextTurn()
        if (name === 'epub') throw first
        await nextTurn()
        if (name === 'reader') throw second
        finished.push(name)
      },
      { concurrency: 1 }
    )

    await expect(run).rejects.toBe(first)
    expect(finished).toEqual(['web'])
  })

  it('rejects with the failure that came first, not the first target’s', async () => {
    await writeProject(root)
    const project = loadProject(root)
    const early = new Error('web failed early')

    await expect(
      runBuild(project, ['epub', 'web'], async (context) => {
        if (context.target.name === 'web') throw early
        await nextTurn()
        throw new Error('epub failed late')
      })
    ).rejects.toBe(early)
  })
})

describe('importing b-ber-lib', () => {
  it('reads and writes nothing', async () => {
    await writeProject(root)
    jest.isolateModules(() => {
      // eslint-disable-next-line global-require
      require('../src')
    })

    // Nothing is read until a project is loaded, and loading one writes
    // nothing either (above)
    expect(fs.existsSync(path.join(root, 'themes'))).toBe(false)
    expect(fs.existsSync(path.join(root, '_project', '_media'))).toBe(false)
  })
})
