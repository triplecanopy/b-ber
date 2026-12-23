/**
 * @jest-environment node
 */

// Node, not the root run's jsdom: under jsdom pureimage takes its browser
// path and loads the cover font over XHR, which never completes.

import path from 'node:path'
import { getImageDimensions } from '@canopycanopycanopy/b-ber-lib/utils'
import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import { readMetadata } from '../../b-ber-lib/src/Project'
import { png } from './helpers/files'
import { returnReportedErrors } from './helpers/log'
import { createProject } from './helpers/project'

jest.mock('@canopycanopycanopy/b-ber-logger')

const METADATA = [
  { term: 'title', value: 'A Book' },
  { term: 'creator', value: 'An Author' },
  { term: 'publisher', value: 'A Publisher' },
  { term: 'description', value: 'About the book' },
  { term: 'identifier', value: 'book-id' },
]

// Long enough that the generated cover wraps it over several lines. Kept out
// of metadata.yml: see the YAML defect test below
const LONG_DESCRIPTION = 'About the book. '.repeat(20).trim()

// The task reads the metadata, and works out the path of metadata.yml, from
// the build's context when it runs. Both used to be read once, when the
// module was imported. The path is relative to the working directory, so the
// tests run from inside the project, as the CLI does.
const {
  default: cover,
  coverImage,
  metadataWithCover,
  saveCover,
} = require('../src/cover')

let project

beforeEach(() => returnReportedErrors(log))

afterEach(async () => {
  jest.restoreAllMocks()
  jest.clearAllMocks()
  if (project) await project.cleanup()
  project = undefined
})

// A project with a metadata.yml, loaded the way `loadProject` loads it
const setup = async ({ build = 'epub', metadata = METADATA } = {}) => {
  project = await createProject({ build, chdir: true })
  await fs.ensureDir(path.join(project.src, '_images'))
  await fs.writeFile(
    path.join(project.src, 'metadata.yml'),
    YamlAdaptor.dump(metadata)
  )
  project.ctx.project.metadata = readMetadata(project.src)
}

// Where the run prepares what its targets share (run.js's `prepare`)
const prepareDir = () => path.join(project.root, 'project', '.work', 'prepare')
// The cover the run prepares, then the build's cover step, as a run has them
const prepareCover = () => coverImage(project.ctx, prepareDir())
const buildCover = async () => cover(project.ctx, await prepareCover())

const images = () => fs.readdir(path.join(project.src, '_images'))
const buildImages = () => fs.readdir(path.join(project.dist, 'OPS', 'images'))
const coverXhtml = () => path.join(project.dist, 'OPS', 'text', 'cover.xhtml')
const metadataYml = () =>
  YamlAdaptor.load(path.join(project.src, 'metadata.yml'))
const metadataText = () =>
  fs.readFile(path.join(project.src, 'metadata.yml'), 'utf8')

// The tests that generate a cover image: pureimage draws and PNG-encodes a
// full-size cover in plain JavaScript, about 2.3s each on a laptop. On a CI
// runner, alongside the rest of the suite, that passed Jest's 5s default
const GENERATES_A_COVER = 30_000

describe('task: cover', () => {
  // Generating the image takes a couple of seconds, so one test checks
  // everything a generated cover produces. Before TASK-170 the build saved
  // it into `_images`, deleted the covers it had generated there before, and
  // added it to metadata.yml. Since TASK-166 the run generates it once, into
  // its working directory, and each target's cover step copies it
  test(
    'with no cover in metadata.yml, the run generates one, each build copies it, and nothing is written to the project',
    async () => {
      await setup()
      // Left by an earlier version's build: left alone
      await fs.writeFile(
        path.join(project.src, '_images', '__bber_cover__old.jpg'),
        ''
      )
      const before = await metadataText()

      const image = await prepareCover()

      // A JPEG in the run's working directory, and nowhere else yet
      const prepared = await fs.readdir(prepareDir())
      expect(prepared).toEqual([
        expect.stringMatching(/^__bber_cover__\w+\.jpg$/),
      ])
      const [entry] = prepared
      expect(image).toEqual({
        entry,
        file: path.join(prepareDir(), entry),
        generated: true,
      })
      expect(getImageDimensions(image.file)).toEqual({
        width: 1600,
        height: 2400,
      })
      expect(fs.existsSync(project.dist)).toBe(false)

      // The build's cover step copies it into the build's images
      expect(await cover(project.ctx, image)).toBe(image)
      expect(await buildImages()).toEqual([entry])
      expect(
        (
          await fs.readFile(path.join(project.dist, 'OPS', 'images', entry))
        ).equals(await fs.readFile(image.file))
      ).toBe(true)

      // Shown, at its size, in cover.xhtml
      const xhtml = await fs.readFile(coverXhtml(), 'utf8')
      expect(xhtml).toContain(`images/${entry}`)
      expect(xhtml).toContain('viewBox="0 0 1600 2400"')

      // The project is as it was
      expect(await images()).toEqual(['__bber_cover__old.jpg'])
      expect(await metadataText()).toBe(before)
      expect(project.ctx.project.metadata.json()).toEqual(METADATA)
    },
    GENERATES_A_COVER
  )

  test(
    'generates a cover when the project has no _images',
    async () => {
      await setup()
      await fs.remove(path.join(project.src, '_images'))

      const image = await prepareCover()

      expect(image.generated).toBe(true)
      expect(await fs.readdir(prepareDir())).toEqual([image.entry])
      expect(fs.existsSync(path.join(project.src, '_images'))).toBe(false)
    },
    GENERATES_A_COVER
  )

  describe('with a cover in metadata.yml', () => {
    const withCover = (value) => [...METADATA, { term: 'cover', value }]

    test('uses the image, generating nothing', async () => {
      await setup({ metadata: withCover('mine.png') })
      await fs.writeFile(
        path.join(project.src, '_images', 'mine.png'),
        png(600, 900)
      )

      const image = await buildCover()

      expect(image).toEqual({
        entry: 'mine.png',
        file: path.join(project.src, '_images', 'mine.png'),
        generated: false,
      })
      expect(await images()).toEqual(['mine.png'])
      expect(fs.existsSync(prepareDir())).toBe(false)
      // The copy step copies it into the build
      expect(fs.existsSync(path.join(project.dist, 'OPS', 'images'))).toBe(
        false
      )
      const xhtml = await fs.readFile(coverXhtml(), 'utf8')
      expect(xhtml).toContain('images/mine.png')
      expect(xhtml).toContain('viewBox="0 0 600 900"')
      expect(metadataYml()).toEqual(withCover('mine.png'))
    })

    test('URI-encodes the file name in cover.xhtml', async () => {
      await setup({ metadata: withCover('my cover.png') })
      await fs.writeFile(
        path.join(project.src, '_images', 'my cover.png'),
        png(600, 900)
      )

      await buildCover()

      const xhtml = await fs.readFile(coverXhtml(), 'utf8')
      expect(xhtml).toContain('images/my%20cover.png')
    })

    // A value ending `_jpg` names a `.jpg` file (#208)
    test('reads a trailing _jpg as .jpg', async () => {
      await setup({ metadata: withCover('mine_jpg') })
      await fs.writeFile(
        path.join(project.src, '_images', 'mine.jpg'),
        png(600, 900)
      )

      await buildCover()

      expect(await fs.readFile(coverXhtml(), 'utf8')).toContain(
        'images/mine.jpg'
      )
    })

    test('rejects when the image does not exist', async () => {
      await setup({ metadata: withCover('missing.png') })

      await expect(prepareCover()).rejects.toThrow(
        'Cover image listed in metadata.yml cannot be found'
      )
      expect(fs.existsSync(coverXhtml())).toBe(false)
    })
  })

  // The PDF build leaves the cover page to the project's own config. A
  // generated image stands in for one the run drew, which takes seconds
  test('writes no cover.xhtml for the pdf build', async () => {
    await setup({ build: 'pdf' })
    const file = path.join(project.root, '__bber_cover__x.jpg')
    await fs.writeFile(file, png(600, 900))

    const image = await cover(project.ctx, {
      entry: '__bber_cover__x.jpg',
      file,
      generated: true,
    })

    expect(await buildImages()).toEqual([image.entry])
    expect(fs.existsSync(coverXhtml())).toBe(false)
  })

  // The path of metadata.yml is worked out when the task runs, from the source
  // directory of the build that is running. It was worked out once, when the
  // module was imported, until TASK-163 (pinned by TASK-153): `bber build
  // --src book` read `_project/metadata.yml`, and failed without one.
  test('reads metadata.yml from the source directory of the build that runs', async () => {
    await setup({
      metadata: [...METADATA, { term: 'cover', value: 'mine.png' }],
    })
    await fs.writeFile(
      path.join(project.src, '_images', 'mine.png'),
      png(600, 900)
    )
    await fs.move(path.join(project.root, '_project'), 'book')
    project.ctx.config.src = 'book'

    await buildCover()

    expect(await fs.readFile(coverXhtml(), 'utf8')).toContain('images/mine.png')
    expect(fs.existsSync(path.join(project.root, '_project'))).toBe(false)
  })
})

describe('metadataWithCover', () => {
  const metadata = { json: () => METADATA, yaml: () => 'the file' }

  test('adds a generated cover to a copy of the metadata', () => {
    const image = { entry: 'gen.jpg', file: '/gen.jpg', generated: true }

    const result = metadataWithCover(metadata, image)

    expect(result.json()).toEqual([
      ...METADATA,
      { term: 'cover', value: 'gen.jpg' },
    ])
    expect(metadata.json()).toEqual(METADATA)
    // What metadata.yml holds is unchanged: nothing writes it
    expect(result.yaml()).toBe('the file')
  })

  test('leaves the metadata as it is for a cover metadata.yml lists', () => {
    const image = { entry: 'mine.png', file: '/mine.png', generated: false }
    expect(metadataWithCover(metadata, image)).toBe(metadata)
  })
})

// `bber cover`, which keeps a generated cover in the project
describe('saveCover', () => {
  test(
    'generates a cover into _images, lists it in metadata.yml, and removes the ones generated before',
    async () => {
      await setup()
      await fs.writeFile(
        path.join(project.src, '_images', '__bber_cover__old.jpg'),
        ''
      )
      await fs.writeFile(path.join(project.src, '_images', 'other.png'), '')

      const image = await saveCover(project.ctx)

      expect(image.generated).toBe(true)
      expect((await images()).sort()).toEqual([image.entry, 'other.png'].sort())
      expect(
        getImageDimensions(path.join(project.src, '_images', image.entry))
      ).toEqual({ width: 1600, height: 2400 })
      expect(metadataYml()).toEqual([
        ...METADATA,
        { term: 'cover', value: image.entry },
      ])
      // Not a build: nothing is written to one
      expect(fs.existsSync(project.dist)).toBe(false)
    },
    GENERATES_A_COVER
  )

  test('changes nothing when metadata.yml lists a cover', async () => {
    const metadata = [...METADATA, { term: 'cover', value: 'mine.png' }]
    await setup({ metadata })
    await fs.writeFile(
      path.join(project.src, '_images', 'mine.png'),
      png(600, 900)
    )
    const before = await metadataText()

    const image = await saveCover(project.ctx)

    expect(image).toMatchObject({ entry: 'mine.png', generated: false })
    expect(await images()).toEqual(['mine.png'])
    expect(await metadataText()).toBe(before)
  })

  test('rejects when there is no metadata.yml to list the cover in', async () => {
    await setup()
    await fs.remove(path.join(project.src, 'metadata.yml'))

    await expect(saveCover(project.ctx)).rejects.toThrow(
      'cannot be listed in it'
    )
    expect(await images()).toEqual([])
  })

  // Defect: the cover is added to metadata.yml through b-ber-lib's Yaml,
  // which uses yawn-yaml to keep the file's formatting. yawn-yaml rewrites a
  // folded (`>-`) value that has an entry after it onto one line and drops
  // the line break before that entry, so the file no longer parses. b-ber's
  // own YamlAdaptor.dump folds any value too long for one line. A build did
  // this too until TASK-170; only `bber cover` writes metadata.yml now
  test(
    'corrupts metadata.yml that has a folded value (defect)',
    async () => {
      const folded = METADATA.map((entry) =>
        entry.term === 'description'
          ? { ...entry, value: LONG_DESCRIPTION }
          : entry
      )
      await setup({ metadata: folded })
      const file = path.join(project.src, 'metadata.yml')
      expect(await fs.readFile(file, 'utf8')).toContain('value: >-')

      await saveCover(project.ctx)

      expect(await fs.readFile(file, 'utf8')).toContain(
        'About the book.- term: identifier'
      )
      expect(() => YamlAdaptor.load(file)).toThrow('duplicated mapping key')
    },
    GENERATES_A_COVER
  )
})

describe('generated cover', () => {
  // Defect: the generated cover draws `publisher` and `description` from the
  // metadata without checking they exist (src/cover/index.ts:171, 175). A
  // project whose metadata.yml lacks either, and lists no cover, throws a
  // TypeError inside pureimage's font-loading callback. Nothing catches it
  // there, so the task never settles; the CLI's uncaught-exception handler
  // exits. The task is imported afresh here, run in a context that has loaded
  // such a project, and the callback is wrapped so the test sees the error.
  test(
    'never settles when metadata.yml has no publisher (defect)',
    async () => {
      const metadata = METADATA.filter(({ term }) => term !== 'publisher')
      await setup({ metadata })

      let reportThrown
      const thrown = new Promise((resolve) => {
        reportThrown = resolve
      })
      let isolatedCoverImage
      jest.isolateModules(() => {
        const PureImage = require('pureimage')
        const registerFont = PureImage.registerFont
        jest.spyOn(PureImage, 'registerFont').mockImplementation((...args) => {
          const font = registerFont(...args)
          const load = font.load.bind(font)
          font.load = (cb) =>
            load(() => {
              try {
                cb()
              } catch (err) {
                reportThrown(err)
              }
            })
          return font
        })

        isolatedCoverImage = require('../src/cover').coverImage
      })

      const result = isolatedCoverImage(project.ctx, prepareDir()).then(
        () => 'settled',
        () => 'settled'
      )

      await expect(thrown).resolves.toBeInstanceOf(TypeError)
      const pending = new Promise((resolve) =>
        setTimeout(resolve, 50, 'pending')
      )
      expect(await Promise.race([result, pending])).toBe('pending')
    },
    GENERATES_A_COVER
  )
})
