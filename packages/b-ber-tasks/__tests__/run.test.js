// A run of several targets (TASK-166): prepare once, then build every target,
// staged, at once. Each target's build is stood in for by one that writes a
// file into its staged tree and then publishes it, or settles it when the
// test makes it fail; the cover is stood in for too, since drawing one takes
// seconds. publish.test.js covers the moves themselves.

import os from 'node:os'
import path from 'node:path'
import { setImmediate as nextTurn } from 'node:timers/promises'
import { loadProject } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { coverImage } from '../src/cover'
import { publish, settle } from '../src/publish'
import { buildTargets, prepare } from '../src/run'
import { build } from '../src/targets'

jest.mock('@canopycanopycanopy/b-ber-logger')
jest.mock('../src/targets', () => ({ build: jest.fn() }))
jest.mock('../src/cover', () => ({
  ...jest.requireActual('../src/cover'),
  coverImage: jest.fn(),
}))

// The real logger's tag, so that the target is really looked up
const actualLog = jest.requireActual('@canopycanopycanopy/b-ber-logger')
const realLog = actualLog.default ?? actualLog

const cwd = process.cwd()
let root
let failing
let builds

const GENERATED = 'generated.jpg'

beforeEach(async () => {
  root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'b-ber-run-'))
  )
  process.chdir(root)
  await fs.outputFile('config.yml', 'src: _project\ndist: project\n')
  await fs.outputFile('_project/toc.yml', '[]\n')
  await fs.outputFile(
    '_project/metadata.yml',
    '- term: title\n  value: A Book\n'
  )

  log.withTarget.mockImplementation((target, fn) =>
    realLog.withTarget(target, fn)
  )
  // A cover generated into the directory it is given, as a project that
  // lists none has
  coverImage.mockImplementation(async (_ctx, dir) => {
    builds.push({ prepared: dir, target: realLog.target })
    await fs.outputFile(path.join(dir, GENERATED), 'jpeg')
    return {
      entry: GENERATED,
      file: path.join(dir, GENERATED),
      generated: true,
    }
  })

  failing = new Map()
  builds = []
  build.mockImplementation(async (ctx, shared) => {
    const { name } = ctx.target
    builds.push({ name, ctx, shared, target: realLog.target })
    await fs.outputFile(path.join(ctx.settings.dist, 'index.html'), name)
    await nextTurn()
    if (failing.has(name)) {
      await settle(ctx)
      throw failing.get(name)
    }
    await publish(ctx)
  })
})

afterEach(async () => {
  jest.clearAllMocks()
  process.chdir(cwd)
  await fs.remove(root)
})

const targetBuilds = () => builds.filter((b) => b.name)

describe('prepare', () => {
  test('lists a generated cover in the metadata of the project it returns', async () => {
    const project = loadProject(root)

    const prepared = await prepare(project, 'r1')

    expect(prepared.shared.cover).toEqual({
      entry: GENERATED,
      file: path.join('project', '.work', 'prepare-r1', GENERATED),
      generated: true,
    })
    expect(prepared.project.metadata.json()).toEqual([
      { term: 'title', value: 'A Book' },
      { term: 'cover', value: GENERATED },
    ])
    // The project read from disk is left as it is
    expect(project.metadata.json()).toEqual([
      { term: 'title', value: 'A Book' },
    ])
  })
})

describe('buildTargets', () => {
  test('prepares the cover once, outside any target, for every target', async () => {
    await buildTargets(loadProject(root), ['epub', 'web', 'reader'])

    const prepared = builds.filter((b) => b.prepared)
    expect(prepared).toEqual([
      { prepared: expect.stringMatching(/prepare-\w+$/), target: undefined },
    ])
    for (const { ctx, shared, target, name } of targetBuilds()) {
      expect(target).toBe(name)
      expect(shared.cover.entry).toBe(GENERATED)
      expect(ctx.project.metadata.json()).toContainEqual({
        term: 'cover',
        value: GENERATED,
      })
    }
  })

  test('stages every target under one run, and publishes each', async () => {
    await buildTargets(loadProject(root), ['epub', 'web'])

    const [epub, web] = targetBuilds()
    const run = epub.ctx.settings.staging.dir.split('-').at(-1)
    expect(epub.ctx.settings.staging.dir).toBe(
      path.join('project', '.work', `epub-${run}`)
    )
    expect(web.ctx.settings.staging.dir).toBe(
      path.join('project', '.work', `web-${run}`)
    )
    expect(await fs.readFile('project/epub/index.html', 'utf8')).toBe('epub')
    expect(await fs.readFile('project/web/index.html', 'utf8')).toBe('web')
  })

  test('builds the targets at once, up to `concurrency`', async () => {
    let running = 0
    let most = 0
    const original = build.getMockImplementation()
    build.mockImplementation(async (...args) => {
      running += 1
      most = Math.max(most, running)
      await original(...args)
      running -= 1
    })

    await buildTargets(loadProject(root), ['epub', 'web', 'reader'])
    expect(most).toBe(3)

    most = 0
    await buildTargets(loadProject(root), ['epub', 'web', 'reader'], {
      concurrency: 1,
    })
    expect(most).toBe(1)
  })

  // TASK-169: everything a build writes is under `dist`
  test('leaves no trace of the run in the project when every target builds', async () => {
    await buildTargets(loadProject(root), ['epub', 'web'])

    expect(fs.readdirSync(root).sort()).toEqual([
      '_project',
      'config.yml',
      'project',
    ])
    expect(fs.readdirSync('project').sort()).toEqual(['epub', 'web'])
  })

  test('removes the working directory a failed run left, once nothing is kept in it', async () => {
    failing.set('web', new Error('web failed'))
    await expect(buildTargets(loadProject(root), ['web'])).rejects.toThrow()
    expect(fs.readdirSync('project/.work')).toHaveLength(1)

    failing.clear()
    await buildTargets(loadProject(root), ['web'])

    expect(fs.readdirSync('project')).toEqual(['web'])
  })

  test('removes a dist directory that holds nothing once a run has failed', async () => {
    const error = new Error('web failed')
    build.mockImplementationOnce(async (ctx) => {
      await settle(ctx)
      throw error
    })

    await expect(buildTargets(loadProject(root), ['web'])).rejects.toBe(error)

    expect(fs.existsSync('project')).toBe(false)
  })

  // Until 5.0 each target's output was `<dist>-<target>/`, beside `dist`
  test('warns about a target’s output from before 5.0, and leaves it', async () => {
    await fs.outputFile('project-web/index.html', 'from 4.x')

    await buildTargets(loadProject(root), ['web', 'epub'])

    expect(log.warn.mock.calls).toEqual([
      [
        '[%s] is the %s build from before b-ber 5.0, which builds into [%s] instead. Delete it',
        'project-web',
        'web',
        path.join('project', 'web'),
      ],
    ])
    expect(await fs.readFile('project-web/index.html', 'utf8')).toBe('from 4.x')
  })

  // TASK-160: a failing target does not stop the others, and leaves its
  // previous output in place
  test('builds every target when one fails, keeps its previous output, and rejects with its failure', async () => {
    await fs.outputFile('project/web/index.html', 'the last good web build')
    const error = new Error('web failed')
    failing.set('web', error)

    await expect(
      buildTargets(loadProject(root), ['web', 'epub', 'reader'], {
        concurrency: 1,
      })
    ).rejects.toBe(error)

    expect(targetBuilds().map((b) => b.name)).toEqual(['web', 'epub', 'reader'])
    expect(await fs.readFile('project/web/index.html', 'utf8')).toBe(
      'the last good web build'
    )
    expect(await fs.readFile('project/epub/index.html', 'utf8')).toBe('epub')
    expect(await fs.readFile('project/reader/index.html', 'utf8')).toBe(
      'reader'
    )
    // The failed build is kept for a look; what the run prepared is not
    expect(fs.readdirSync('project/.work')).toEqual([
      expect.stringMatching(/^web-\w+$/),
    ])
  })

  test('changes each context with `configure` before it builds', async () => {
    await buildTargets(loadProject(root), ['web'], {
      configure: (ctx) => {
        ctx.config.web.url = '/served/'
      },
    })

    expect(targetBuilds()[0].ctx.config.web.url).toBe('/served/')
  })

  test('builds nothing, and cleans up, when preparing fails', async () => {
    const error = new Error('cover listed but missing')
    coverImage.mockImplementationOnce(async (_ctx, dir) => {
      await fs.mkdirp(dir)
      throw error
    })

    await expect(buildTargets(loadProject(root), ['web'])).rejects.toBe(error)

    expect(build).not.toHaveBeenCalled()
    expect(fs.existsSync('project')).toBe(false)
  })
})
