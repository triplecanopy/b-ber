import os from 'node:os'
import path from 'node:path'
import fs from 'fs-extra'
import { parseConfigFile, withConfigFlags } from '../../src/lib/config-options'

jest.mock('@canopycanopycanopy/b-ber-logger', () => ({
  error: jest.fn(),
  warn: jest.fn(),
}))

const mockYargs = () => ({
  option: jest.fn().mockReturnThis(),
  fail: jest.fn().mockReturnThis(),
  help: jest.fn().mockReturnThis(),
  alias: jest.fn().mockReturnThis(),
  usage: jest.fn().mockReturnThis(),
})

describe('withConfigFlags', () => {
  it("adds a flag for each of the schema's flags, and --config", () => {
    const yargs = mockYargs()
    const result = withConfigFlags(yargs)
    expect(result).toBe(yargs)
    const names = yargs.option.mock.calls.map(([name]) => name)
    expect(names).toEqual([
      'src',
      'theme',
      'url',
      'dist',
      'noindex',
      'navigation',
      'footnotes.numbering',
      'reader.url',
      'reader.layout',
      'web.url',
      'deploy.bucket',
      'config',
    ])
  })

  it('gives an enum its choices, which yargs checks', () => {
    const yargs = mockYargs()
    withConfigFlags(yargs)
    expect(yargs.option).toHaveBeenCalledWith('reader.layout', {
      describe: expect.any(String),
      type: 'string',
      choices: ['columns', 'scroll'],
    })
    expect(yargs.option).toHaveBeenCalledWith('noindex', {
      describe: expect.any(String),
      type: 'boolean',
    })
  })
})

describe('parseConfigFile', () => {
  let tmpDir

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'b-ber-cli-config-'))
  })

  afterAll(() => fs.remove(tmpDir))

  it('parses a JSON config file', async () => {
    const configFile = path.join(tmpDir, 'config.json')
    await fs.writeFile(configFile, JSON.stringify({ src: '_project' }), 'utf8')
    const result = await parseConfigFile(configFile)
    expect(result).toEqual({ src: '_project' })
  })

  it('parses a YAML config file', async () => {
    const configFile = path.join(tmpDir, 'config.yml')
    await fs.writeFile(configFile, 'src: _project\n', 'utf8')
    const result = await parseConfigFile(configFile)
    expect(typeof result).toBe('object')
  })

  it('calls log.error if config file does not exist', async () => {
    // eslint-disable-next-line global-require
    const log = jest.requireMock('@canopycanopycanopy/b-ber-logger')
    jest.clearAllMocks()
    const configFile = path.join(tmpDir, 'nonexistent.json')
    await parseConfigFile(configFile).catch(() => {})
    expect(log.error).toHaveBeenCalled()
  })

  it('calls log.error for unsupported file extension', async () => {
    // eslint-disable-next-line global-require
    const log = jest.requireMock('@canopycanopycanopy/b-ber-logger')
    jest.clearAllMocks()
    const configFile = path.join(tmpDir, 'config.txt')
    await fs.writeFile(configFile, 'data', 'utf8')
    await parseConfigFile(configFile).catch(() => {})
    expect(log.error).toHaveBeenCalled()
  })
})
