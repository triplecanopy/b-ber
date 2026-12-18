import path from 'node:path'
import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import log from '@canopycanopycanopy/b-ber-logger'
import fs from 'fs-extra'
import generate from '../src/generate'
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

const markdown = (name) =>
  fs.readFile(path.join(project.src, '_markdown', name), 'utf8')
const yml = (name) => YamlAdaptor.load(path.join(project.src, name))

describe('task: generate', () => {
  test('writes a Markdown file with the front matter given', async () => {
    project = await createProject()

    await generate(
      { title: 'Chapter One', type: 'bodymatter', section: '' },
      { src: project.src }
    )

    // Named after the title; empty values are left out
    expect(await markdown('Chapter-One.md')).toBe(
      '---\ntitle: Chapter One\ntype: bodymatter\n---\n'
    )
  })

  test('creates _markdown when it does not exist', async () => {
    project = await createProject()
    await fs.remove(path.join(project.src, '_markdown'))

    await generate({ title: 'one' }, { src: project.src })

    expect(await markdown('one.md')).toBe('---\ntitle: one\n---\n')
  })

  test('appends the page to toc.yml', async () => {
    project = await createProject({ toc: ['intro'] })

    await generate({ title: 'Chapter One' }, { src: project.src })

    expect(yml('toc.yml')).toEqual(['intro', 'Chapter-One'])
  })

  // Until a project names it in config.yml, a `<target>.yml` is still its
  // target's navigation file (TASK-172), and gets the page too
  test("appends it to each target's own navigation file too", async () => {
    project = await createProject({ toc: ['intro'] })
    await fs.writeFile(path.join(project.src, 'web.yml'), '- cover\n- intro')

    await generate({ title: 'one' }, { src: project.src })

    expect(yml('toc.yml')).toEqual(['intro', 'one'])
    expect(yml('web.yml')).toEqual(['cover', 'intro', 'one'])
    expect(fs.existsSync(path.join(project.src, 'epub.yml'))).toBe(false)
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringMatching(/web\.yml` is read for web because of its name/)
    )
  })

  describe('with config.yml naming the navigation files', () => {
    // generate reads config.yml from the working directory
    const inProject = async (config, files) => {
      project = await createProject({ toc: ['intro'], chdir: true })
      await fs.writeFile(path.join(project.root, 'config.yml'), config)
      await Promise.all(
        files.map((name) =>
          fs.writeFile(path.join(project.src, name), '- intro')
        )
      )
    }

    test("appends to each target's file, once each", async () => {
      await inProject(
        'reader:\n  navigation: reader-toc.yml\nweb:\n  navigation: reader-toc.yml\n',
        ['reader-toc.yml']
      )

      await generate({ title: 'one' }, { src: project.src })

      expect(yml('toc.yml')).toEqual(['intro', 'one'])
      expect(yml('reader-toc.yml')).toEqual(['intro', 'one'])
    })

    test('appends to the top-level file, in place of toc.yml', async () => {
      await inProject('navigation: contents.yml\n', ['contents.yml'])

      await generate({ title: 'one' }, { src: project.src })

      expect(yml('contents.yml')).toEqual(['intro', 'one'])
      expect(yml('toc.yml')).toEqual(['intro'])
    })

    test('leaves a <target>.yml the config does not name alone', async () => {
      await inProject('reader:\n  navigation: toc.yml\n', ['reader.yml'])

      await generate({ title: 'one' }, { src: project.src })

      expect(yml('toc.yml')).toEqual(['intro', 'one'])
      expect(yml('reader.yml')).toEqual(['intro'])
    })
  })

  // #805 found it resolved before the appends to the targets' own files were
  // written. It waits for every append (TASK-172)
  test('waits for every navigation file to be written', async () => {
    project = await createProject({ toc: ['intro'] })
    const webYml = path.join(project.src, 'web.yml')
    await fs.writeFile(webYml, '- intro')
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    const appendFile = fs.appendFile
    jest.spyOn(fs, 'appendFile').mockImplementation((file, ...rest) => {
      if (file !== webYml) return appendFile(file, ...rest)
      return gate.then(() => appendFile(file, ...rest))
    })

    let done = false
    const generated = generate({ title: 'one' }, { src: project.src }).then(
      () => {
        done = true
      }
    )
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(done).toBe(false)
    release()
    await generated
    expect(yml('web.yml')).toEqual(['intro', 'one'])
  })

  test('rejects, through log.error, when the file already exists', async () => {
    project = await createProject({ toc: ['one'], markdown: { one: 'Text' } })

    await expect(
      generate({ title: 'one' }, { src: project.src })
    ).rejects.toThrow(`_markdown${path.sep}one.md already exists, aborting`)
    expect(await markdown('one.md')).toBe('Text')
    expect(yml('toc.yml')).toEqual(['one'])
  })

  // Defect: the check for a page already in toc.yml compares the TOC's
  // entries with the file name *with* its `.md` extension
  // (src/generate/index.ts:47), and TOC entries have none, so it never
  // matches. A page listed in the TOC whose Markdown file is missing is
  // listed a second time.
  test('lists a page twice when the TOC already has it (defect)', async () => {
    project = await createProject({ toc: ['one'] })

    await generate({ title: 'one' }, { src: project.src })

    expect(yml('toc.yml')).toEqual(['one', 'one'])
  })
})
