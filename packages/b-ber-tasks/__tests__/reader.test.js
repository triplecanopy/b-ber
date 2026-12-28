import path from 'node:path'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import reader from '../src/reader'
import { returnReportedErrors } from './helpers/log'
import { createProject } from './helpers/project'

jest.mock('@canopycanopycanopy/b-ber-logger')

beforeEach(() => returnReportedErrors(log))

// The task copies the built reader app out of
// @canopycanopycanopy/b-ber-reader's dist/, so these tests need the
// workspace built first, like the other tests that read a sibling's dist.
const READER_DIST = path.join(
  path.dirname(require.resolve('@canopycanopycanopy/b-ber-reader')),
  'dist'
)

const METADATA = [
  { term: 'title', value: 'A Book' },
  { term: 'identifier', value: 'book-id' },
  { term: 'cover', value: 'cover.jpg' },
]

let project
let writes
const { NODE_ENV } = process.env

// What the epub-style build steps leave in the build directory by the time
// the reader task runs
const writeEpubBuild = async () => {
  const dist = project.dist
  await Promise.all([
    fs.outputFile(path.join(dist, 'mimetype'), 'application/epub+zip'),
    fs.outputFile(path.join(dist, 'META-INF', 'container.xml'), '<container/>'),
    fs.outputFile(path.join(dist, 'OPS', 'content.opf'), '<package/>'),
    fs.outputFile(path.join(dist, 'OPS', 'text', 'one.xhtml'), '<html/>'),
  ])
}

const setup = async (options = {}) => {
  project = await createProject({
    build: 'reader',
    toc: ['one'],
    metadata: METADATA,
    chdir: true,
    // An absolute URL, as production needs; `url`'s default is `/`
    config: { reader: { url: 'http://localhost:4000/reader' } },
    ...options,
  })
  await writeEpubBuild()
}

// The writes are collected so a test can hold one back. The spy calls
// through.
beforeEach(() => {
  // State logs while it initialises at import, before any test
  jest.clearAllMocks()
  writes = []
  const writeJson = fs.writeJson
  jest.spyOn(fs, 'writeJson').mockImplementation((...args) => {
    const p = writeJson(...args)
    writes.push(p)
    return p
  })
})

afterEach(async () => {
  process.env.NODE_ENV = NODE_ENV
  jest.restoreAllMocks()
  jest.clearAllMocks()
  if (project) await project.cleanup()
  project = undefined
})

const run = async () => {
  await reader(project.ctx, { spine: project.ctx.settings.spine })
  await Promise.all(writes)
}

const readIndex = () =>
  fs.readFile(path.join(project.dist, 'index.html'), 'utf8')

describe('task: reader', () => {
  test('moves the EPUB into epub/<identifier>/', async () => {
    await setup()
    await run()

    const book = path.join(project.dist, 'epub', 'book-id')
    expect(fs.existsSync(path.join(book, 'mimetype'))).toBe(true)
    expect(fs.existsSync(path.join(book, 'META-INF', 'container.xml'))).toBe(
      true
    )
    expect(fs.existsSync(path.join(book, 'OPS', 'text', 'one.xhtml'))).toBe(
      true
    )
    expect(fs.existsSync(path.join(project.dist, 'OPS'))).toBe(false)
    expect(log.error).not.toHaveBeenCalled()
  })

  test('copies the reader app into the build directory', async () => {
    await setup()
    await run()

    for (const file of await fs.readdir(READER_DIST)) {
      expect(fs.existsSync(path.join(project.dist, file))).toBe(true)
    }
  })

  // reader-react's `uiOptions` prop, as the reader build writes it from
  // `reader.controls`, all on
  const UI_OPTIONS = {
    navigation: {
      header_icons: { info: true, home: true, downloads: true, toc: true },
      footer_icons: { chapter: true, page: true },
    },
  }

  test('writes api/books.json from the metadata and config', async () => {
    await setup()
    await run()

    const books = await fs.readJson(
      path.join(project.dist, 'api', 'books.json')
    )
    const url = 'http://localhost:4000/reader/epub/book-id'
    expect(books).toEqual([
      {
        title: 'A Book',
        url,
        cover: `${url}/OPS/images/cover.jpg`,
        id: 'book-id',
        downloads: [],
        ui_options: UI_OPTIONS,
        layout: 'columns',
      },
    ])
  })

  test('writes a webpub manifest of the EPUB contents', async () => {
    await setup()
    await run()

    const manifest = await fs.readJson(path.join(project.dist, 'manifest.json'))
    expect(manifest.metadata).toMatchObject({
      title: 'A Book',
      identifier: 'book-id',
    })
    expect(manifest.readingOrder).toHaveLength(1)
    expect(manifest.readingOrder[0].href).toEndWith('text/one.xhtml')
    expect(manifest.resources.map((r) => path.basename(r.href)).sort()).toEqual(
      ['content.opf', 'one.xhtml']
    )
  })

  test('injects the server data into index.html', async () => {
    await setup()
    await run()

    const html = await readIndex()
    const [, json] = html.match(/__SERVER_DATA__ = (\{.*\})/)
    const readerURL = 'http://localhost:4000/reader/'
    expect(JSON.parse(json)).toEqual({
      books: [
        {
          title: 'A Book',
          url: `${readerURL}epub/book-id`,
          cover: 'cover.jpg',
        },
      ],
      bookURL: `${readerURL}epub/book-id`,
      projectURL: 'http://localhost:4000/reader/',
      downloads: [],
      loadRemoteLibrary: false,
      uiOptions: UI_OPTIONS,
      layout: 'columns',
    })
  })

  test('makes root-relative asset URLs in index.html absolute', async () => {
    await setup()
    await run()

    const html = await readIndex()
    expect(html).not.toMatch(/(src|href)="\/[^"]/)
    expect(html).toMatch(
      /src="http:\/\/localhost:4000\/reader\/assets\/[^"]+\.js"/
    )
  })

  test('links the webpub manifest from index.html', async () => {
    await setup()
    await run()

    expect(await readIndex()).toContain(
      '<link rel="manifest" type="application/webpub+json" href="http://localhost:4000/reader/manifest.json"></head>'
    )
  })

  // books.json's URLs and projectURL came from `remote_url` until TASK-181.
  // The reader fetches books.json from projectURL, and the build writes it
  // into the reader's own directory, so the two URLs had to be the same for
  // the reader to find it (TASK-162, audit bug 5)
  test('uses reader.url for the book, books.json and the project URL', async () => {
    await setup({ config: { reader: { url: 'https://reader.example.com' } } })
    await run()

    const html = await readIndex()
    expect(html).toContain(
      '"bookURL":"https://reader.example.com/epub/book-id"'
    )
    expect(html).toContain('"projectURL":"https://reader.example.com/"')
    const [book] = await fs.readJson(
      path.join(project.dist, 'api', 'books.json')
    )
    expect(book.url).toBe('https://reader.example.com/epub/book-id')
    const manifest = await fs.readJson(path.join(project.dist, 'manifest.json'))
    // The reader's own URL, not its output directory under it (bug 6)
    expect(manifest.links[0].href).toBe(
      'https://reader.example.com/manifest.json'
    )
    for (const { href } of manifest.resources) {
      expect(href).toStartWith('https://reader.example.com/epub/book-id/OPS/')
    }
  })

  test("escapes a file name in the webpub manifest's links", async () => {
    await setup({ config: { reader: { url: 'https://reader.example.com' } } })
    await fs.outputFile(
      path.join(project.dist, 'OPS', 'images', '2c copy #1.png'),
      ''
    )
    await run()

    const manifest = await fs.readJson(path.join(project.dist, 'manifest.json'))
    expect(manifest.resources.map((r) => r.href)).toContain(
      'https://reader.example.com/epub/book-id/OPS/images/2c%20copy%20%231.png'
    )
  })

  test("writes reader.controls, layout and downloads as reader-react's props", async () => {
    const downloads = [{ url: 'https://x/a.epub', label: 'EPUB' }]
    await setup({
      config: {
        reader: {
          layout: 'scroll',
          downloads,
          controls: { home: false, chapter: false },
        },
      },
    })
    await run()

    const uiOptions = {
      navigation: {
        header_icons: { info: true, home: false, downloads: true, toc: true },
        footer_icons: { chapter: false, page: true },
      },
    }
    const [, json] = (await readIndex()).match(/__SERVER_DATA__ = (\{.*\})/)
    expect(JSON.parse(json)).toMatchObject({
      uiOptions,
      downloads,
      layout: 'scroll',
    })
    const [book] = await fs.readJson(
      path.join(project.dist, 'api', 'books.json')
    )
    expect(book).toMatchObject({ ui_options: uiOptions, downloads })
  })

  // One hash for the build: books.json, the manifest and the server data
  // all name the directory it is in (#769)
  test('names the book directory with a random hash when there is no identifier', async () => {
    await setup({ metadata: [{ term: 'title', value: 'A Book' }] })
    await run()

    expect(log.warn).toHaveBeenCalledWith(
      'Could not find metadata value for identifier'
    )
    const [dir] = await fs.readdir(path.join(project.dist, 'epub'))
    expect(dir).toMatch(/^[0-9a-f]{40}$/)
    const [book] = await fs.readJson(
      path.join(project.dist, 'api', 'books.json')
    )
    expect(book.url).toBe(`http://localhost:4000/reader/epub/${dir}`)
    const index = await fs.readFile(
      path.join(project.dist, 'index.html'),
      'utf8'
    )
    expect(index).toContain(`epub/${dir}"`)
  })

  test('replaces characters other than letters, digits and dashes in the book directory name', async () => {
    await setup({
      metadata: [
        ...METADATA.slice(0, 1),
        { term: 'identifier', value: 'a.b c' },
      ],
    })
    await run()

    expect(await fs.readdir(path.join(project.dist, 'epub'))).toEqual(['a-b-c'])
  })

  // #769: the book directory is named `createDirname(identifier)`, but
  // `writeWebpubManifest` read `<outputDir>/<identifier>/OPS` with the raw
  // identifier, and `injectServerDataIntoTemplate` built `bookURL` from it
  // too. An identifier with any character outside [0-9a-zA-Z-], such as a
  // `urn:uuid:` one, made the manifest scan fail with ENOENT, which ended the
  // task before the reader app was copied.
  test('builds for an identifier that createDirname changes (#769)', async () => {
    await setup({
      metadata: [
        ...METADATA.slice(0, 1),
        { term: 'identifier', value: 'urn:uuid:1234' },
      ],
    })
    await run()

    expect(await fs.readdir(path.join(project.dist, 'epub'))).toEqual([
      'urn-uuid-1234',
    ])
    const manifest = await fs.readJson(path.join(project.dist, 'manifest.json'))
    expect(manifest.resources.length).toBeGreaterThan(0)
    const index = await fs.readFile(
      path.join(project.dist, 'index.html'),
      'utf8'
    )
    expect(index).toContain('epub/urn-uuid-1234"')
    expect(index).not.toContain('epub/urn:uuid:1234')
  })

  // #770: `writeWebpubManifest` did not return its fs.writeJson, so the task
  // could resolve before manifest.json was written, and a failed write was an
  // unhandled rejection
  test('waits for manifest.json to be written (#770)', async () => {
    await setup()
    // Hold the manifest write, and check the task does not finish before it
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    const writeJson = fs.writeJson.getMockImplementation()
    fs.writeJson.mockImplementation((file, ...rest) =>
      path.basename(file) === 'manifest.json'
        ? gate.then(() => writeJson(file, ...rest))
        : writeJson(file, ...rest)
    )
    const manifest = path.join(project.dist, 'manifest.json')

    let resolved = false
    const task = reader(project.ctx, {
      spine: project.ctx.settings.spine,
    }).then(() => {
      resolved = true
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(resolved).toBe(false)

    release()
    await task
    expect(fs.existsSync(manifest)).toBe(true)
  })

  test('rejects, through log.error, when manifest.json cannot be written (#770)', async () => {
    await setup()
    const error = Object.assign(new Error('disk full'), { code: 'ENOSPC' })
    const writeJson = fs.writeJson.getMockImplementation()
    fs.writeJson.mockImplementation((file, ...rest) =>
      path.basename(file) === 'manifest.json'
        ? Promise.reject(error)
        : writeJson(file, ...rest)
    )

    await expect(
      reader(project.ctx, { spine: project.ctx.settings.spine })
    ).rejects.toBe(error)
    expect(log.error).toHaveBeenCalledWith(error)
  })

  test('requires an http reader.url in production', async () => {
    await setup({ config: { reader: { url: '/reader/' } } })
    process.env.NODE_ENV = 'production'

    await expect(
      reader(project.ctx, { spine: project.ctx.settings.spine })
    ).rejects.toThrow('requires reader.url')

    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'Task [build/reader] requires reader.url in config.yml to be an http URL',
      })
    )
    expect(fs.existsSync(path.join(project.dist, 'api', 'books.json'))).toBe(
      false
    )
  })

  test('takes a relative reader.url outside production', async () => {
    await setup({ config: { reader: { url: '/reader/' } } })
    await run()

    expect(await readIndex()).toContain('"bookURL":"/reader/epub/book-id"')
  })

  // books.json's URLs lost a relative reader.url's leading slash, as they
  // did `remote_url`'s, so the reader resolved them against its page
  test("keeps a relative reader.url's leading slash in books.json", async () => {
    await setup({ config: { reader: { url: '/reader/' } } })
    await run()

    const [book] = await fs.readJson(
      path.join(project.dist, 'api', 'books.json')
    )
    expect(book.url).toBe('/reader/epub/book-id')
    expect(book.cover).toBe('/reader/epub/book-id/OPS/images/cover.jpg')
  })

  test('passes a failure to log.error and rejects with it', async () => {
    await setup()
    await fs.remove(path.join(project.dist, 'mimetype'))

    await expect(
      reader(project.ctx, { spine: project.ctx.settings.spine })
    ).rejects.toMatchObject({ code: 'ENOENT' })
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'ENOENT' })
    )
  })
})
