import path from 'node:path'
import log from '@canopycanopycanopy/b-ber-logger'
import Project from '@canopycanopycanopy/b-ber-templates/Project'
import fs from 'fs-extra'
import scripts from '../src/scripts'
import { returnReportedErrors } from './helpers/log'
import { createProject } from './helpers/project'

jest.mock('@canopycanopycanopy/b-ber-logger')

let project
const { NODE_ENV } = process.env

beforeEach(() => returnReportedErrors(log))

afterEach(async () => {
  process.env.NODE_ENV = NODE_ENV
  jest.clearAllMocks()
  if (project) await project.cleanup()
  project = undefined
})

const setup = async (files) => {
  project = await createProject()
  await Promise.all(
    Object.entries(files).map(([name, body]) =>
      fs.outputFile(path.join(project.src, '_javascripts', name), body)
    )
  )
}

const out = (...args) => path.join(project.dist, 'OPS', 'javascripts', ...args)

// The application.js `bber new` scaffolds
const [{ content: DEFAULT_APPLICATION_JS }] = Project.javascripts('_project')

// A project's own application.js, which replaces the default
const APP = 'var app = 0;\n'

describe('task: scripts', () => {
  test('copies each script as it is outside production', async () => {
    process.env.NODE_ENV = 'development'
    const a = 'function a() {\n  return 1\n}\n'
    await setup({
      'a.js': a,
      'application.js': APP,
      'b.js': 'var b = 2\n',
      'notes.txt': 'x',
    })

    await scripts(project.ctx)

    expect((await fs.readdir(out())).sort()).toEqual([
      'a.js',
      'application.js',
      'b.js',
    ])
    expect(await fs.readFile(out('a.js'), 'utf8')).toBe(a)
  })

  test('joins and minifies the scripts into <hash>.js in production', async () => {
    process.env.NODE_ENV = 'production'
    await setup({
      'a.js': 'var first = 1;\n',
      'application.js': APP,
      'b.js': 'if (false) { dead() }\nvar second = 2;\n',
      'notes.txt': 'x',
    })

    await scripts(project.ctx)

    expect(await fs.readdir(out())).toEqual([`${project.ctx.hash}.js`])
    const js = await fs.readFile(out(`${project.ctx.hash}.js`), 'utf8')
    expect(js).toBe('var first=1,app=0,second=2;')
  })

  // A build wrote it into the project until TASK-170, so every project
  // without one built with it
  test('adds the default application.js where the project has none', async () => {
    process.env.NODE_ENV = 'development'
    await setup({ 'a.js': 'var a = 1\n' })

    await scripts(project.ctx)

    expect(await fs.readdir(out())).toEqual(['a.js', 'application.js'])
    expect(await fs.readFile(out('application.js'), 'utf8')).toBe(
      DEFAULT_APPLICATION_JS
    )
    expect(
      fs.existsSync(path.join(project.src, '_javascripts', 'application.js'))
    ).toBe(false)
  })

  test('joins the default application.js in name order in production', async () => {
    process.env.NODE_ENV = 'production'
    await setup({ 'a.js': 'var first = 1;\n', 'b.js': 'var last = 2;\n' })

    await scripts(project.ctx)

    const js = await fs.readFile(out(`${project.ctx.hash}.js`), 'utf8')
    expect(js).toMatch(/^var first=1;.*domReady.*var last=2;$/s)
  })

  test('rejects, through log.error, when a script does not parse in production', async () => {
    process.env.NODE_ENV = 'production'
    await setup({ 'a.js': 'var = ;' })

    await expect(scripts(project.ctx)).rejects.toMatchObject({
      name: 'SyntaxError',
    })
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'SyntaxError' })
    )
  })

  // It rejected with ENOENT until TASK-170, though a build had always
  // created the directory first
  test('builds with the default application.js when _javascripts does not exist', async () => {
    process.env.NODE_ENV = 'development'
    await setup({})

    await scripts(project.ctx)

    expect(await fs.readdir(out())).toEqual(['application.js'])
    expect(fs.existsSync(path.join(project.src, '_javascripts'))).toBe(false)
  })
})
