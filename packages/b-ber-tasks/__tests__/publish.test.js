// Moving a staged build's output into place (TASK-166), in a real temporary
// project: a staged build writes into `<dist>/.work/<target>-<run>/`, and only
// a build that succeeded, or wrote its packaged file, replaces the output,
// `<dist>/<target>/` (TASK-169).

import os from 'node:os'
import path from 'node:path'
import { createBuildContext, loadProject } from '@canopycanopycanopy/b-ber-lib'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { publish, settle } from '../src/publish'

jest.mock('@canopycanopycanopy/b-ber-logger')

const cwd = process.cwd()
let root

beforeEach(async () => {
  root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'b-ber-publish-'))
  )
  process.chdir(root)
  await fs.outputFile('config.yml', 'src: _project\ndist: project\n')
  await fs.outputFile('_project/toc.yml', '[]\n')
})

afterEach(async () => {
  jest.clearAllMocks()
  process.chdir(cwd)
  await fs.remove(root)
})

// A staged context for `target` in run `r1`, and its staging directory
const staged = (target, run = 'r1') => {
  const ctx = createBuildContext(loadProject(root), target, { run })
  return { ctx, dir: ctx.settings.staging.dir }
}

// What a build wrote into its staging directory: its tree, and a packaged
// file if it got that far
const writeBuild = async (ctx, { packaged } = {}) => {
  await fs.outputFile(path.join(ctx.settings.dist, 'OPS', 'new.xhtml'), 'new')
  if (packaged) {
    await fs.outputFile(path.join(ctx.settings.packages, packaged), 'new')
  }
}

// The previous build's output, in place: its tree, or its packaged file
const writePrevious = async (target, packaged) => {
  if (packaged) await fs.outputFile(`project/${target}/${packaged}`, 'old')
  else await fs.outputFile(`project/${target}/OPS/old.xhtml`, 'old')
}

const tree = (dir) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { recursive: true })
        .map((p) => p.split(path.sep).join('/'))
        .sort()
    : null

// What `build` passes for epub, mobi and pdf
const BOOK = { intermediateTree: true }

describe('publish', () => {
  test('replaces an epub with the staged one, without the tree it was made from', async () => {
    const { ctx, dir } = staged('epub')
    await writePrevious('epub', 'book.epub')
    await fs.outputFile('project/epub/stale.epub', 'an earlier identifier')
    await fs.outputFile('other.epub', 'the user’s, in the project root')
    await writeBuild(ctx, { packaged: 'book.epub' })

    await publish(ctx, BOOK)

    expect(tree('project/epub')).toEqual(['book.epub'])
    expect(await fs.readFile('project/epub/book.epub', 'utf8')).toBe('new')
    // A target owns `<dist>/<target>` and nothing else
    expect(fs.existsSync('other.epub')).toBe(true)
    // Nothing is left behind
    expect(fs.existsSync(dir)).toBe(false)
    expect(tree('project/.work')).toEqual([])
  })

  // `--no-compile`: the tree is all there is
  test('publishes an epub’s tree when it was not packaged', async () => {
    const { ctx } = staged('epub')
    await writePrevious('epub', 'book.epub')
    await writeBuild(ctx)

    await publish(ctx, BOOK)

    expect(tree('project/epub')).toEqual(['OPS', 'OPS/new.xhtml'])
  })

  // xml's document names the images in its tree by path
  test('keeps a tree that is output beside the packaged file', async () => {
    const { ctx } = staged('xml')
    await writeBuild(ctx, { packaged: 'book.xml' })

    await publish(ctx)

    expect(tree('project/xml')).toEqual(['OPS', 'OPS/new.xhtml', 'book.xml'])
  })

  test('moves a tree with no packaged file', async () => {
    const { ctx } = staged('web')
    await writePrevious('web')
    await writeBuild(ctx)

    await publish(ctx)

    expect(tree('project/web')).toEqual(['OPS', 'OPS/new.xhtml'])
  })

  test('touches no other target’s output', async () => {
    await writePrevious('reader')
    const { ctx } = staged('web')
    await writeBuild(ctx)

    await publish(ctx)

    expect(tree('project/reader')).toEqual(['OPS', 'OPS/old.xhtml'])
  })

  test('removes what earlier failed builds of the target kept', async () => {
    await fs.outputFile('project/.work/web-old/web/x', '')
    await fs.outputFile('project/.work/epub-old/epub/x', '')
    const { ctx } = staged('web')
    await writeBuild(ctx)

    await publish(ctx)

    expect(fs.readdirSync('project/.work')).toEqual(['epub-old'])
  })

  test('does nothing for a build that is not staged', async () => {
    const ctx = createBuildContext(loadProject(root), 'web')
    await writePrevious('web')

    await publish(ctx)

    expect(tree('project/web')).toEqual(['OPS', 'OPS/old.xhtml'])
  })
})

describe('settle, after a build fails', () => {
  test('keeps the previous output, and the staged build for a look', async () => {
    const { ctx, dir } = staged('pdf')
    await writePrevious('pdf', 'book.pdf')
    await writeBuild(ctx)

    await settle(ctx, BOOK)

    expect(tree('project/pdf')).toEqual(['book.pdf'])
    expect(await fs.readFile('project/pdf/book.pdf', 'utf8')).toBe('old')
    expect(tree(dir)).toEqual(['pdf', 'pdf/OPS', 'pdf/OPS/new.xhtml'])
    expect(log.notice).toHaveBeenCalledWith(
      '%s failed; what it built is in [%s], and its previous output is unchanged',
      'pdf',
      dir
    )
  })

  // EPUBCheck rejects an epub after it is written: the epub is what a failed
  // epub build always left
  test('publishes a build that wrote its packaged file', async () => {
    const { ctx, dir } = staged('epub')
    await writePrevious('epub', 'book.epub')
    await writeBuild(ctx, { packaged: 'book.epub' })

    await settle(ctx, BOOK)

    expect(tree('project/epub')).toEqual(['book.epub'])
    expect(await fs.readFile('project/epub/book.epub', 'utf8')).toBe('new')
    expect(fs.existsSync(dir)).toBe(false)
  })

  test('removes the staging directory of a build that failed before it wrote anything', async () => {
    const { ctx, dir } = staged('web')
    await writePrevious('web')
    // clean has made it, and nothing else ran
    await fs.mkdirp(dir)

    await settle(ctx)

    expect(tree('project/web')).toEqual(['OPS', 'OPS/old.xhtml'])
    expect(fs.existsSync(dir)).toBe(false)
    expect(log.notice).not.toHaveBeenCalled()
  })
})
