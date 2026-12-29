import path from 'node:path'
import YamlAdaptor from '@canopycanopycanopy/b-ber-lib/YamlAdaptor'
import fs from 'fs-extra'
import { configDefaults } from '../../b-ber-lib/src/ConfigSchema'
import Project from '../src/Project'

afterAll(() => fs.remove('_project'))

describe('templates.Project', () => {
  test('it creates the source directories', () => {
    const cwd = process.cwd()
    const projectDir = '/_project'
    const projectPath = path.join(cwd, projectDir)
    const directories = Project.directories(projectPath)

    expect(directories).toEqual([
      `${cwd}${projectDir}/_images`,
      `${cwd}${projectDir}/_javascripts`,
      `${cwd}${projectDir}/_stylesheets`,
      `${cwd}${projectDir}/_markdown`,
      `${cwd}${projectDir}/_fonts`,
      `${cwd}${projectDir}/_media`,
      `${cwd}${projectDir}/.tmp`,
    ])
  })

  test('it writes valid YAML', () => {
    const cwd = process.cwd()
    const projectDir = '/_project'
    const projectPath = path.join(cwd, projectDir)

    expect(Project.tocYAML(projectPath).content).not.toMatch(/^\s+-/)
    expect(Project.metadataYAML(projectPath).content).not.toMatch(/^\s+-/)
  })

  // Except the target URLs, which follow `url` unless config.yml sets them
  // (TASK-182)
  test('it writes a config file that mirrors the defaults', () => {
    const cwd = process.cwd()
    const projectDir = '/_project'
    const projectPath = path.join(cwd, projectDir)
    const yamlConfig = Project.configYAML(projectPath).content
    const configObj = YamlAdaptor.parse(yamlConfig)

    const config = configDefaults()
    const { url: _reader, ...reader } = config.reader
    expect(configObj).toEqual({ ...config, reader, web: {} })
  })

  test('it writes the overrides over the base config given', () => {
    const projectPath = path.join(process.cwd(), '/_project')
    const base = { ...configDefaults(), theme: 'b-ber-theme-sans' }
    const yamlConfig = Project.configYAML(projectPath, { dist: 'out' }, base)
    const configObj = YamlAdaptor.parse(yamlConfig.content)

    expect(configObj.theme).toBe('b-ber-theme-sans')
    expect(configObj.dist).toBe('out')
  })

  // The exact text a new project's config.yml has: every default, under
  // config.yml's keys since TASK-180. TASK-184 writes only what an author is
  // expected to edit. The text also pins js-yaml 3's quoting, so a YAML
  // library upgrade must not change it (TASK-140).
  test('it writes the default config file text', () => {
    const projectPath = path.join(process.cwd(), '/_project')

    expect(Project.configYAML(projectPath).content).toBe(
      [
        'src: _project',
        'theme: b-ber-theme-serif',
        'url: /',
        'dist: dist',
        'noindex: false',
        'navigation: toc.yml',
        'footnotes:',
        '  numbering: document',
        'reader:',
        '  layout: columns',
        '  downloads: []',
        '  controls:',
        '    home: true',
        '    toc: true',
        '    info: true',
        '    chapter: true',
        '    page: true',
        'web: {}',
        'pdf:',
        '  calibre: {}',
        'deploy: {}',
        '',
      ].join('\n')
    )
  })

  test('it merges the overrides into the defaults', () => {
    const projectPath = path.join(process.cwd(), '/_project')
    const yamlConfig = Project.configYAML(projectPath, {
      reader: { layout: 'scroll' },
    }).content
    const { reader } = YamlAdaptor.parse(yamlConfig)

    expect(reader.layout).toBe('scroll')
    expect(reader.url).toBeUndefined()
  })

  test('it writes a target URL the overrides set', () => {
    const projectPath = path.join(process.cwd(), '/_project')
    const yamlConfig = Project.configYAML(projectPath, {
      url: 'https://example.com/book/',
      web: { url: 'https://example.com/site/' },
    }).content
    const config = YamlAdaptor.parse(yamlConfig)

    expect(config.url).toBe('https://example.com/book/')
    expect(config.web.url).toBe('https://example.com/site/')
    expect(config.reader.url).toBeUndefined()
  })

  test('javascripts() returns a file descriptor with application.js content', () => {
    const projectPath = path.join(process.cwd(), '/_project')
    const [file] = Project.javascripts(projectPath)

    expect(file.relativePath).toContain('_javascripts/application.js')
    expect(file.absolutePath).toContain('_javascripts/application.js')
    expect(typeof file.content).toBe('string')
  })

  test('markdown() returns three starter markdown file descriptors', () => {
    const projectPath = path.join(process.cwd(), '/_project')
    const files = Project.markdown(projectPath)

    expect(files).toHaveLength(3)
    expect(files[0].relativePath).toContain('project-name-title-page.md')
    expect(files[1].relativePath).toContain('project-name-chapter-01.md')
    expect(files[2].relativePath).toContain('project-name-colophon.md')
    files.forEach((f) => {
      expect(typeof f.content).toBe('string')
      expect(f.absolutePath).toContain('_markdown')
    })
  })

  test('readme() returns a file descriptor with the project name substituted', () => {
    const projectPath = path.join(process.cwd(), '/_project')
    const file = Project.readme(projectPath)

    expect(file.relativePath).toContain('README.md')
    expect(file.absolutePath).toContain('README.md')
    expect(typeof file.content).toBe('string')
    expect(file.content).not.toContain('%PROJECT_NAME%')
  })

  test('gitignore() returns a file descriptor with gitignore content', () => {
    const projectPath = path.join(process.cwd(), '/_project')
    const file = Project.gitignore(projectPath)

    expect(file.relativePath).toContain('.gitignore')
    expect(file.absolutePath).toContain('.gitignore')
    expect(typeof file.content).toBe('string')
  })

  // TASK-169: every build goes in `dist`. The packaged files were in the
  // project's root, and the builds in `project-<target>/`, until 5.0
  test("gitignore() ignores the project's dist directory, and nothing it no longer writes", () => {
    const projectPath = path.join(process.cwd(), '_project')
    expect(Project.gitignore(projectPath).content).toMatch(/^\/dist\/$/m)
    const { content } = Project.gitignore(projectPath, './out/')
    expect(content).toMatch(/^\/out\/$/m)
    expect(content).not.toMatch(/project\*|\*\.epub|\*\.xml/)
  })

  test('stylesheets() returns an empty array', () => {
    expect(Project.stylesheets()).toEqual([])
  })
})
