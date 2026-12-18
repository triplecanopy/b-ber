// config.yml's one declaration (TASK-180): the defaults, the layering, the
// checks and their messages, and the CLI flags all come from ConfigSchema.

import {
  checkConfig,
  configDefaults,
  configEntries,
  configFlags,
  mergeConfig,
  resolveConfig,
  targetURL,
} from '../src/ConfigSchema'

const messages = (raw) =>
  checkConfig(raw).issues.map(({ level, message }) => `${level}: ${message}`)

describe('configDefaults', () => {
  it('gives every key its default', () => {
    const defaults = configDefaults()
    expect(defaults).toMatchObject({
      src: '_project',
      dist: 'project',
      theme: 'b-ber-theme-serif',
      url: 'http://localhost:4000/',
      noindex: false,
      navigation: 'toc.yml',
      footnotes: { numbering: 'document' },
      reader: {
        url: 'http://localhost:4000/project-reader',
        layout: 'columns',
        downloads: [],
        controls: {
          home: true,
          toc: true,
          info: true,
          chapter: true,
          page: true,
        },
      },
      web: { url: 'http://localhost:4000/project-web' },
      pdf: { calibre: {} },
      deploy: { bucket: undefined },
    })
  })

  it('is a new object each time, so a build cannot change the next', () => {
    const a = configDefaults()
    a.reader.downloads.push({ url: 'x', label: 'y' })
    a.reader.controls.home = false
    expect(configDefaults().reader.downloads).toEqual([])
    expect(configDefaults().reader.controls.home).toBe(true)
  })
})

describe('mergeConfig', () => {
  it('merges objects key by key and replaces everything else', () => {
    const base = {
      a: 1,
      list: ['x', 'y', 'z'],
      nested: { keep: true, change: 1 },
    }
    expect(
      mergeConfig(base, { list: ['only'], nested: { change: 2 } })
    ).toEqual({
      a: 1,
      list: ['only'],
      nested: { keep: true, change: 2 },
    })
  })

  it('does not pad a shorter array with the base entries', () => {
    // lodash's defaultsDeep and merge do (TASK-162, audit bug 3)
    expect(mergeConfig({ l: ['a', 'b', 'c'] }, { l: ['z'] }).l).toEqual(['z'])
  })

  it('leaves a key alone when the override is undefined', () => {
    expect(mergeConfig({ a: 1 }, { a: undefined })).toEqual({ a: 1 })
  })

  it('does not change its arguments, or share their objects', () => {
    const base = { nested: { a: 1 } }
    const override = { list: [{ a: 1 }] }
    const merged = mergeConfig(base, override)
    merged.list[0].a = 2
    mergeConfig(base, { nested: { a: 2 } })
    expect(base).toEqual({ nested: { a: 1 } })
    expect(override.list[0].a).toBe(1)
  })
})

describe('resolveConfig', () => {
  const file = {
    noindex: false,
    theme: 'x',
    epub: { noindex: true },
    reader: { layout: 'scroll', noindex: true },
  }

  it("applies the target's own section over config.yml", () => {
    expect(resolveConfig(file, 'epub').noindex).toBe(true)
    expect(resolveConfig(file, 'web').noindex).toBe(false)
  })

  it('applies the overrides last, over the section', () => {
    expect(resolveConfig(file, 'epub', { noindex: false }).noindex).toBe(false)
    expect(
      resolveConfig(file, 'epub', { epub: { noindex: false } }).noindex
    ).toBe(false)
  })

  it("reads each target's own keys from its section, whichever target builds", () => {
    expect(resolveConfig(file, 'reader').reader.layout).toBe('scroll')
    expect(resolveConfig(file, 'web').reader.layout).toBe('scroll')
    expect(resolveConfig(file).reader.layout).toBe('scroll')
  })

  it('leaves out the sections when no target is given', () => {
    expect(resolveConfig(file).noindex).toBe(false)
    expect(resolveConfig(file)).not.toHaveProperty('epub')
  })

  it('replaces a list rather than merging it', () => {
    const downloads = [{ url: 'a', label: 'A' }]
    expect(
      resolveConfig({ reader: { downloads } }, 'reader').reader.downloads
    ).toEqual(downloads)
  })

  it('fills every key a layer leaves out with its default', () => {
    expect(resolveConfig({}, 'epub')).toEqual(configDefaults())
  })
})

// One url, and each target's URL derived from it unless its section sets
// one (TASK-182). Under today's layout a target is published in
// `<dist>-<target>/`, beside the others, from the project's root
describe('the target URLs', () => {
  it('are <url>/<dist>-<target> by default', () => {
    const config = resolveConfig({ url: 'https://x.org/book/', dist: 'out' })
    expect(config.web.url).toBe('https://x.org/book/out-web')
    expect(config.reader.url).toBe('https://x.org/book/out-reader')
  })

  it("keep the old defaults with url's and dist's", () => {
    const config = resolveConfig({})
    expect(config.web.url).toBe('http://localhost:4000/project-web')
    expect(config.reader.url).toBe('http://localhost:4000/project-reader')
  })

  it("are the target's own when its section sets one", () => {
    const file = { url: 'https://x.org', reader: { url: 'https://r.org/' } }
    expect(resolveConfig(file, 'web').reader.url).toBe('https://r.org/')
    expect(resolveConfig(file, 'web').web.url).toBe('https://x.org/project-web')
  })

  it('follow url and dist from the overrides', () => {
    const config = resolveConfig({ url: 'https://x.org' }, 'reader', {
      url: '/',
      dist: 'd',
    })
    expect(config.reader.url).toBe('/d-reader')
  })

  it("use each target's own dist, whichever target builds", () => {
    const file = {
      url: 'https://x.org',
      reader: { dist: 'r' },
      epub: { dist: 'e' },
    }
    for (const target of ['epub', 'web', 'reader', undefined]) {
      const config = resolveConfig(file, target)
      expect(config.reader.url).toBe('https://x.org/r-reader')
      expect(config.web.url).toBe('https://x.org/project-web')
    }
  })

  it('take a relative url', () => {
    expect(resolveConfig({ url: '/' }).web.url).toBe('/project-web')
    expect(resolveConfig({ url: '/books/a/' }).reader.url).toBe(
      '/books/a/project-reader'
    )
  })
})

describe('targetURL', () => {
  it("is the dist's path under the project, or its last name outside it", () => {
    expect(targetURL('https://x/', './build/out/', 'web')).toBe(
      'https://x/build/out-web'
    )
    expect(targetURL('https://x', '/tmp/out', 'web')).toBe('https://x/out-web')
    expect(targetURL('https://x', '../out', 'web')).toBe('https://x/out-web')
  })
})

describe('checkConfig', () => {
  it('keeps what is valid', () => {
    const raw = {
      src: 'content',
      noindex: true,
      footnotes: { numbering: 'book' },
      reader: {
        noindex: false,
        layout: 'scroll',
        downloads: [{ url: 'a.epub', label: 'EPUB' }],
        controls: { home: false },
      },
      pdf: { calibre: { paperSize: 'a4', pdfPageNumbers: true, margin: 72 } },
      deploy: { bucket: 's3://b/k' },
    }
    expect(checkConfig(raw)).toEqual({ config: raw, issues: [] })
  })

  it('takes an empty file, or an empty value, as nothing set', () => {
    expect(checkConfig(undefined)).toEqual({ config: {}, issues: [] })
    expect(checkConfig(null)).toEqual({ config: {}, issues: [] })
    expect(checkConfig({ theme: null })).toEqual({ config: {}, issues: [] })
  })

  it('warns about a key it does not know, and leaves it out', () => {
    // Two GitLab projects have these, presumably typos
    const { config, issues } = checkConfig({ baseurl: '/', web_url: '/' })
    expect(config).toEqual({})
    expect(issues).toEqual([
      {
        level: 'warning',
        message: '`baseurl` is not a config key. It is ignored',
      },
      {
        level: 'warning',
        message: '`web_url` is not a config key. It is ignored',
      },
    ])
  })

  it('warns about an unknown key in a section or a group, by its path', () => {
    expect(
      messages({ footnotes: { order: 1 }, reader: { controls: { x: 1 } } })
    ).toEqual([
      'warning: `footnotes.order` is not a config key. It is ignored',
      'warning: `reader.controls.x` is not a config key. It is ignored',
    ])
  })

  it('names the section a target-only key belongs in', () => {
    expect(
      messages({
        controls: { home: false },
        calibre: {},
        bucket: 's3://x',
        epub: { layout: 'scroll', url: '/' },
        web: { downloads: [] },
      })
    ).toEqual([
      'warning: `controls` belongs in the `reader:` section. It is ignored',
      'warning: `calibre` belongs in the `pdf:` section. It is ignored',
      'warning: `bucket` belongs in the `deploy:` section. It is ignored',
      'warning: `epub.layout` belongs in the `reader:` section. It is ignored',
      'warning: `epub.url` belongs in the `reader:` or `web:` section. It is ignored',
      'warning: `web.downloads` belongs in the `reader:` section. It is ignored',
    ])
  })

  it("says a project key can't be set in a target's section", () => {
    // The project is read once for every target
    expect(messages({ epub: { src: 'x', theme: 'y' } })).toEqual([
      'warning: `epub.src` applies to the whole project; set it at the top level. It is ignored',
      'warning: `epub.theme` applies to the whole project; set it at the top level. It is ignored',
    ])
  })

  it('reports a value of the wrong kind as an error', () => {
    expect(
      messages({
        src: 1,
        noindex: 'yes',
        footnotes: { numbering: 'chapter' },
        reader: {
          layout: 'column',
          downloads: [{ url: 'a' }, 'b'],
          controls: true,
        },
        pdf: { calibre: { paperSize: ['a4'] } },
        epub: 'nope',
      })
    ).toEqual([
      'error: `src` must be a string; it is 1',
      'error: `noindex` must be true or false; it is "yes"',
      'error: `footnotes.numbering` must be one of document, book; it is "chapter"',
      'error: `reader.layout` must be one of columns, scroll; it is "column"',
      'error: `reader.downloads[0]` has no label: {"url":"a"}',
      'error: `reader.downloads[1]` is not a mapping: "b"',
      'error: `reader.controls` must be a mapping; it is true',
      'error: `pdf.calibre.paperSize` must be a string, number or true or false; it is ["a4"]',
      'error: `epub` is the epub target\'s section, and must be a mapping; it is "nope"',
    ])
  })

  it('reports a file that is not a mapping', () => {
    expect(messages(['a'])).toEqual([
      'error: must be a mapping of keys to values; it is ["a"]',
    ])
  })
})

describe('configFlags', () => {
  it('declares a flag for each key with a description, by its path', () => {
    expect(configFlags().map(({ name }) => name)).toEqual([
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
    ])
  })

  it("gives each flag its key's type, and an enum's choices", () => {
    const flags = Object.fromEntries(configFlags().map((f) => [f.name, f]))
    expect(flags.noindex.type).toBe('boolean')
    expect(flags.src.type).toBe('string')
    expect(flags['reader.layout'].choices).toEqual(['columns', 'scroll'])
  })
})

describe('configEntries', () => {
  it('lists each value by its path', () => {
    expect(
      configEntries({
        noindex: true,
        reader: { layout: 'scroll', downloads: [] },
      })
    ).toEqual([
      ['noindex', true],
      ['reader.layout', 'scroll'],
      ['reader.downloads', []],
    ])
  })
})
