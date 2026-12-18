import path from 'node:path'
import { readConfig, readNavigation } from '@canopycanopycanopy/b-ber-lib'
import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import generate from '../src/generate'
import toc, { navigationFiles } from '../src/toc'
import { returnReportedErrors } from './helpers/log'
import { createProject } from './helpers/project'

jest.mock('@canopycanopycanopy/b-ber-logger')

let project

beforeEach(() => returnReportedErrors(log))

afterEach(async () => {
  jest.restoreAllMocks()
  jest.clearAllMocks()
  if (project) await project.cleanup()
  project = undefined
})

const TOC = [{ file: 'toc.yml', targets: ['epub'] }]

const read = (name) => fs.readFile(path.join(project.src, name), 'utf8')
const write = (name, text) => fs.writeFile(path.join(project.src, name), text)
const yml = (name) => YamlAdaptor.load(path.join(project.src, name))
const markdown = (...names) =>
  Object.fromEntries(names.map((name) => [name, `# ${name}`]))

describe('navigationFiles', () => {
  // As loadProject reads config.yml: through readNavigation, which still
  // reads a `<target>.yml` by its name (TASK-172)
  const filesOf = async (config, overrides = {}) => {
    await fs.writeFile(path.join(project.root, 'config.yml'), config)
    const file = readConfig(project.root, { warn: false })
    return navigationFiles(
      readNavigation(file, overrides, project.src, { warn: false }),
      overrides
    )
  }

  test('is toc.yml, for every target, by default', async () => {
    project = await createProject({ chdir: true })

    expect(await filesOf('')).toEqual([
      {
        file: 'toc.yml',
        targets: ['epub', 'mobi', 'pdf', 'web', 'reader', 'sample', 'xml'],
      },
    ])
  })

  test("is each target's own file, once each: its section, the top level, and a <target>.yml read by its name", async () => {
    project = await createProject({ chdir: true })
    await write('contents.yml', '')
    await write('web.yml', '')
    await write('reader.yml', '')

    const files = await filesOf(
      'navigation: contents.yml\nepub:\n  navigation: epub-toc.yml\nmobi:\n  navigation: epub-toc.yml\n'
    )

    // A top-level `navigation` stops reader.yml and web.yml being read
    expect(files).toEqual([
      { file: 'epub-toc.yml', targets: ['epub', 'mobi'] },
      {
        file: 'contents.yml',
        targets: ['pdf', 'web', 'reader', 'sample', 'xml'],
      },
    ])
  })

  test('honours the <target>.yml fallback', async () => {
    project = await createProject({ chdir: true })
    await write('reader.yml', '- one')

    expect(await filesOf('reader:\n  layout: scroll\n')).toEqual([
      {
        file: 'toc.yml',
        targets: ['epub', 'mobi', 'pdf', 'web', 'sample', 'xml'],
      },
      { file: 'reader.yml', targets: ['reader'] },
    ])
  })

  test('applies the overrides, as a build does', async () => {
    project = await createProject({ chdir: true })

    expect(await filesOf('', { navigation: 'other.yml' })).toEqual([
      {
        file: 'other.yml',
        targets: ['epub', 'mobi', 'pdf', 'web', 'reader', 'sample', 'xml'],
      },
    ])
  })
})

describe('task: toc', () => {
  test('adds the Markdown files the navigation leaves out, in the order of _markdown', async () => {
    project = await createProject({
      toc: ['b'],
      markdown: markdown('c', 'b', 'a'),
    })

    const [result] = await toc({ src: project.src, files: TOC })

    expect(result).toEqual({
      file: 'toc.yml',
      targets: ['epub'],
      added: ['a', 'c'],
      unmatched: [],
      absent: false,
    })
    expect(await read('toc.yml')).toBe('- b\n- a\n- c')
    expect(log.notice).toHaveBeenCalledWith(
      expect.stringMatching(
        /^toc added 2 to \[.*toc\.yml\] \(read by epub\):\n {2}- a\n {2}- c$/
      )
    )
  })

  test('keeps a nested structure as it was, and finds the pages in it', async () => {
    const nested = [
      '# The book',
      '- toc:',
      '    in_toc: false',
      '    linear: false',
      '- part-one',
      '- section:',
      '  - chapter-one',
      '  - chapter-two:',
      '      linear: false',
      '  - section:',
      '    - chapter-two-a',
      '- part-two # a comment',
    ].join('\n')
    project = await createProject({
      markdown: markdown(
        'part-one',
        'chapter-one',
        'chapter-two',
        'chapter-two-a',
        'part-two',
        'new'
      ),
    })
    await write('toc.yml', nested)

    const [{ added }] = await toc({ src: project.src, files: TOC })

    expect(added).toEqual(['new'])
    expect(await read('toc.yml')).toBe(`${nested}\n- new`)
    expect(yml('toc.yml')).toEqual([
      { toc: { in_toc: false, linear: false } },
      'part-one',
      {
        section: [
          'chapter-one',
          { 'chapter-two': { linear: false } },
          { section: ['chapter-two-a'] },
        ],
      },
      'part-two',
      'new',
    ])
  })

  test('deletes nothing, and reports the entries with no Markdown file', async () => {
    project = await createProject({ markdown: markdown('one', 'two') })
    await write('toc.yml', '- one\n- gone\n- section:\n  - also-gone')

    const [result] = await toc({ src: project.src, files: TOC })

    expect(result.unmatched).toEqual(['gone', 'also-gone'])
    expect(result.added).toEqual(['two'])
    expect(await read('toc.yml')).toBe(
      '- one\n- gone\n- section:\n  - also-gone\n- two'
    )
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringMatching(
        /lists pages with no Markdown file. Remove them by hand:\n {2}- gone\n {2}- also-gone$/
      )
    )
  })

  test('does not report the pages a build writes itself', async () => {
    project = await createProject({
      toc: ['toc', 'cover', 'one', 'figures-titlepage', 'notes'],
      markdown: markdown('one'),
    })

    const [result] = await toc({ src: project.src, files: TOC })

    expect(result.unmatched).toEqual([])
    expect(log.warn).not.toHaveBeenCalled()
  })

  // A figure's page is `figure<id>` or `figure-<id>`, which only a render
  // finds, so the prefix is enough
  test('does not report figure pages', async () => {
    project = await createProject({
      toc: ['one', 'figureimage-1', 'figure-audio-1'],
      markdown: markdown('one'),
    })

    const [result] = await toc({ src: project.src, files: TOC })

    expect(result.unmatched).toEqual([])
  })

  // render renders every file in _markdown, whatever its extension, so a
  // build finds a page for each; the spine only adds the `.md` files
  test('counts a file in _markdown without the .md extension as a page', async () => {
    project = await createProject({
      toc: ['contributors'],
      markdown: markdown('one'),
    })
    await write('_markdown/contributors', '# Contributors')
    await write('_markdown/extra.txt', 'text')
    await write('_markdown/.DS_Store', '')
    await fs.ensureDir(path.join(project.src, '_markdown', 'images'))

    const [result] = await toc({ src: project.src, files: TOC })

    expect(result.unmatched).toEqual([])
    expect(result.added).toEqual(['one', 'extra.txt'])
  })

  test('with dryRun, reports the same and writes nothing', async () => {
    project = await createProject({
      toc: ['one', 'gone'],
      markdown: markdown('one', 'two'),
    })
    await write('reader.yml', '- one')
    const files = [...TOC, { file: 'reader.yml', targets: ['reader'] }]
    const appendFile = jest.spyOn(fs, 'appendFile')

    const results = await toc({ src: project.src, files, dryRun: true })

    expect(
      results.map(({ added, unmatched }) => ({ added, unmatched }))
    ).toEqual([
      { added: ['two'], unmatched: ['gone'] },
      { added: ['two'], unmatched: [] },
    ])
    expect(appendFile).not.toHaveBeenCalled()
    expect(await read('toc.yml')).toBe('- one\n- gone')
    expect(await read('reader.yml')).toBe('- one')
    expect(log.notice).toHaveBeenCalledWith(
      expect.stringMatching(/^toc would add 1 to /)
    )
  })

  test('updates each navigation file once', async () => {
    project = await createProject({
      toc: ['one'],
      markdown: markdown('one', 'two', 'three'),
    })
    await write('epub-toc.yml', '- two')
    await write('reader.yml', '- three\n- one')
    const files = [
      { file: 'toc.yml', targets: ['pdf', 'web'] },
      { file: 'epub-toc.yml', targets: ['epub'] },
      { file: 'reader.yml', targets: ['reader'] },
    ]
    const appendFile = jest.spyOn(fs, 'appendFile')

    await toc({ src: project.src, files })

    expect(appendFile).toHaveBeenCalledTimes(3)
    expect(yml('toc.yml')).toEqual(['one', 'three', 'two'])
    expect(yml('epub-toc.yml')).toEqual(['two', 'one', 'three'])
    expect(yml('reader.yml')).toEqual(['three', 'one', 'two'])
  })

  test('adds nothing the second time', async () => {
    project = await createProject({ markdown: markdown('b', 'a') })

    await toc({ src: project.src, files: TOC })
    const first = await read('toc.yml')
    const [{ added }] = await toc({ src: project.src, files: TOC })

    expect(first).toBe('\n- a\n- b')
    expect(added).toEqual([])
    expect(await read('toc.yml')).toBe(first)
  })

  // As a build does, through `ensure`
  test('creates a missing toc.yml', async () => {
    project = await createProject({ markdown: markdown('one') })
    await fs.remove(path.join(project.src, 'toc.yml'))

    await toc({ src: project.src, files: TOC })

    expect(yml('toc.yml')).toEqual(['one'])
  })

  test('reports a named file that does not exist, and does not create it', async () => {
    project = await createProject({ markdown: markdown('one') })

    const [result] = await toc({
      src: project.src,
      files: [{ file: 'gone.yml', targets: ['reader'] }],
    })

    expect(result).toMatchObject({ absent: true, added: [] })
    expect(fs.existsSync(path.join(project.src, 'gone.yml'))).toBe(false)
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringMatching(/gone\.yml\] does not exist/)
    )
  })

  test('rejects a file that is not a list, and writes to no file', async () => {
    project = await createProject({ toc: ['one'], markdown: markdown('two') })
    await write('reader.yml', 'one: two')

    await expect(
      toc({
        src: project.src,
        files: [...TOC, { file: 'reader.yml', targets: ['reader'] }],
      })
    ).rejects.toThrow('is not a list of pages')
    expect(await read('toc.yml')).toBe('- one')
  })

  // A build fails on it with a TypeError from the spine
  test('rejects a section that is not a list', async () => {
    project = await createProject({ markdown: markdown('one') })
    await write('toc.yml', '- one\n- section:\n  - two\n  - section:\n- three')

    await expect(toc({ src: project.src, files: TOC })).rejects.toThrow(
      'has a `section` that is not a list of pages'
    )
  })

  test('says so when every file is listed', async () => {
    project = await createProject({ toc: ['one'], markdown: markdown('one') })

    await toc({ src: project.src, files: TOC })

    expect(log.notice).toHaveBeenCalledWith(
      expect.stringMatching(/lists every Markdown file$/)
    )
  })

  // `bber generate` writes through the same writer
  test('agrees with bber generate', async () => {
    project = await createProject({ toc: ['one'], markdown: markdown('one') })

    await generate({ title: 'two' }, { src: project.src })
    const [{ added }] = await toc({ src: project.src, files: TOC })

    expect(added).toEqual([])
    expect(await read('toc.yml')).toBe('- one\n- two')
  })
})
