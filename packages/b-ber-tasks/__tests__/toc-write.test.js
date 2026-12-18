import path from 'node:path'
import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import fs from 'fs-extra'
import { appendToNavigation, navigationYaml } from '../src/toc/write'
import { createProject } from './helpers/project'

let project

afterEach(async () => {
  jest.restoreAllMocks()
  if (project) await project.cleanup()
  project = undefined
})

const read = (name) => fs.readFile(path.join(project.src, name), 'utf8')

describe('navigationYaml', () => {
  test('writes each entry as a top-level list item, on its own line', () => {
    expect(
      navigationYaml([
        { name: 'one' },
        { name: 'notes', attributes: { linear: false, in_toc: false } },
        { name: 'two', attributes: {} },
      ])
    ).toBe('\n- one\n- notes:\n    linear: false\n    in_toc: false\n- two')
  })

  // Read back as written: `- 1` would be the number 1, and match no file
  test('quotes a name YAML would read as something else', () => {
    const names = ['1', '2.5', 'true', 'null', "it's", 'a #b', 'plain-name']
    const yaml = navigationYaml(names.map((name) => ({ name })))

    expect(yaml).toBe(
      "\n- '1'\n- '2.5'\n- 'true'\n- 'null'\n- it's\n- 'a #b'\n- plain-name"
    )
    expect(YamlAdaptor.parse(yaml)).toEqual(names)
  })

  test('quotes a name with attributes too', () => {
    const yaml = navigationYaml([{ name: '3', attributes: { linear: false } }])

    expect(yaml).toBe("\n- '3':\n    linear: false")
    expect(YamlAdaptor.parse(yaml)).toEqual([{ 3: { linear: false } }])
  })
})

describe('appendToNavigation', () => {
  test('appends in one write, in the order given', async () => {
    project = await createProject({ toc: ['one'] })
    const appendFile = jest.spyOn(fs, 'appendFile')

    await appendToNavigation(path.join(project.src, 'toc.yml'), [
      { name: 'c' },
      { name: 'a' },
      { name: 'b' },
    ])

    expect(appendFile).toHaveBeenCalledTimes(1)
    expect(await read('toc.yml')).toBe('- one\n- c\n- a\n- b')
  })

  test('writes nothing when there is nothing to add', async () => {
    project = await createProject({ toc: ['one'] })
    const appendFile = jest.spyOn(fs, 'appendFile')

    await appendToNavigation(path.join(project.src, 'toc.yml'), [])

    expect(appendFile).not.toHaveBeenCalled()
  })
})
