// Reading the old config.yml keys (TASK-181): each maps to its new key with
// one warning naming it, and a key at its old default changes nothing and
// says nothing.

import { migrateConfig, migrateNavigation } from '../src/ConfigMigration'
import { checkConfig, resolveConfig } from '../src/ConfigSchema'

const migrate = (raw) => migrateConfig(raw)

// What a migrated file builds with, for the target given
const resolved = (raw, target) =>
  resolveConfig(checkConfig(migrateConfig(raw).config).config, target)

// Every key `bber new` wrote before TASK-180, at its default. Most projects
// still have this whole block
const SCAFFOLDED = {
  base_url: 'http://localhost:4000/project-web',
  reader_url: 'http://localhost:4000/project-reader',
  remote_url: 'http://localhost:4000/',
  private: false,
  layout: 'columns',
  downloads: [],
  ui_options: {
    navigation: {
      header_icons: { info: true, home: true, downloads: true, toc: true },
      footer_icons: { chapter: true, page: true },
    },
  },
  group_footnotes: true,
}

describe('migrateConfig', () => {
  it('leaves a file with no old keys as it is', () => {
    const raw = { src: '_project', noindex: true, reader: { layout: 'scroll' } }
    expect(migrate(raw)).toEqual({ config: raw, warnings: [] })
  })

  it('passes anything but a mapping through, for the check to report', () => {
    expect(migrate(undefined)).toEqual({ config: undefined, warnings: [] })
    expect(migrate(['a'])).toEqual({ config: ['a'], warnings: [] })
  })

  it('drops a key at its old default without a word', () => {
    const { base_url, reader_url, ...rest } = SCAFFOLDED
    const { config, warnings } = migrate({ src: '_project', ...rest })
    expect(config).toEqual({ src: '_project' })
    expect(warnings).toEqual([])
  })

  // `url` gave them until 5.0. Its default is `/` now, so the target URLs
  // move, and the old ones are worth a word (TASK-169)
  it('drops the old target URL defaults with a warning each', () => {
    const { config, warnings } = migrate({ src: '_project', ...SCAFFOLDED })
    expect(config).toEqual({ src: '_project' })
    expect(warnings).toEqual([
      '`base_url` is b-ber\'s old default, and is ignored: `web.url` follows `url` ("/web"). Remove it',
      '`reader_url` is b-ber\'s old default, and is ignored: `reader.url` follows `url` ("/reader"). Remove it',
    ])
  })

  it('builds a scaffolded project exactly as before', () => {
    expect(resolved(SCAFFOLDED, 'reader')).toEqual(resolved({}, 'reader'))
  })

  describe.each([
    [
      'base_url',
      '/book/',
      { web: { url: '/book/' } },
      '`base_url` is now `web.url`. Replace it with `web.url: "/book/"`',
    ],
    [
      'reader_url',
      'https://x/r',
      { reader: { url: 'https://x/r' } },
      '`reader_url` is now `reader.url`. Replace it with `reader.url: "https://x/r"`',
    ],
    [
      'private',
      true,
      { noindex: true },
      '`private` is now `noindex`. Replace it with `noindex: true`',
    ],
    [
      'layout',
      'scroll',
      { reader: { layout: 'scroll' } },
      '`layout` is now `reader.layout`. Replace it with `reader.layout: "scroll"`',
    ],
    [
      'downloads',
      [{ url: 'a.epub', label: 'EPUB' }],
      { reader: { downloads: [{ url: 'a.epub', label: 'EPUB' }] } },
      '`downloads` is now `reader.downloads`. Replace it with `reader.downloads: [{"url":"a.epub","label":"EPUB"}]`',
    ],
    [
      'group_footnotes',
      false,
      { footnotes: { numbering: 'book' } },
      '`group_footnotes` is now `footnotes`. Replace it with `footnotes: {"numbering":"book"}`',
    ],
    [
      'pdf_options',
      { paper_size: 'a4', pdf_page_numbers: true, sr1_search: 'x' },
      {
        pdf: {
          calibre: { paperSize: 'a4', pdfPageNumbers: true, sr1Search: 'x' },
        },
      },
      '`pdf_options` is now `pdf.calibre`. Replace it with `pdf.calibre: {"paperSize":"a4","pdfPageNumbers":true,"sr1Search":"x"}`',
    ],
    [
      'bucket_url',
      's3://b/k',
      { deploy: { bucket: 's3://b/k' } },
      '`bucket_url` is now `deploy.bucket`. Replace it with `deploy.bucket: "s3://b/k"`',
    ],
  ])('%s', (key, value, expected, warning) => {
    it('maps to its new key, with one warning naming it', () => {
      expect(migrate({ [key]: value })).toEqual({
        config: expected,
        warnings: [warning],
      })
    })

    it('migrates to a valid config', () => {
      expect(checkConfig(migrate({ [key]: value }).config).issues).toEqual([])
    })
  })

  describe('ui_options', () => {
    const ui = (header, footer, rest = {}) => ({
      ui_options: {
        navigation: { header_icons: header, footer_icons: footer },
        ...rest,
      },
    })

    it('becomes reader.controls, flat, keeping only the buttons turned off', () => {
      const { config, warnings } = migrate(
        ui(
          { info: false, home: false, downloads: true, toc: true },
          { chapter: false, page: true }
        )
      )
      expect(config).toEqual({
        reader: { controls: { home: false, info: false, chapter: false } },
      })
      expect(warnings).toEqual([
        '`ui_options` is now `reader.controls`. Replace it with `reader.controls: {"home":false,"info":false,"chapter":false}`',
      ])
    })

    it('builds the controls the old options described', () => {
      const raw = ui(
        { info: false, home: true, downloads: true, toc: false },
        { chapter: true, page: false }
      )
      expect(resolved(raw, 'reader').reader.controls).toEqual({
        home: true,
        toc: false,
        info: false,
        chapter: true,
        page: false,
      })
    })

    it('empties the downloads when their button was hidden, as readers saw', () => {
      // One GitLab project hides the button and lists two downloads
      const downloads = [{ url: 'a.epub', label: 'EPUB' }]
      const { config, warnings } = migrate({
        downloads,
        ...ui(
          { info: true, home: true, downloads: false, toc: true },
          { chapter: true, page: true }
        ),
      })
      expect(config).toEqual({})
      expect(warnings).toEqual([
        '`ui_options` is now `reader.controls`. `header_icons.downloads: false` hid the downloads, so `reader.downloads` is now empty',
      ])
    })

    it('drops a hidden downloads button silently when there are no downloads', () => {
      expect(
        migrate(
          ui(
            { info: true, home: true, downloads: false, toc: true },
            { chapter: true, page: true }
          )
        )
      ).toEqual({ config: {}, warnings: [] })
    })

    it('names the keys that are not reader controls, which it ignores', () => {
      // 68 GitLab projects have autoprefixer's options indented into
      // ui_options by mistake
      const { config, warnings } = migrate(
        ui(
          { info: true, home: true, downloads: true, toc: true },
          { chapter: true, page: false },
          { autoprefixer_options: null, browsers: ['> 2%'] }
        )
      )
      expect(config).toEqual({ reader: { controls: { page: false } } })
      expect(warnings).toEqual([
        '`ui_options` is now `reader.controls`. `ui_options.autoprefixer_options`, `ui_options.browsers` are not reader controls, and are ignored. Replace it with `reader.controls: {"page":false}`',
      ])
    })
  })

  // The URL the project's output directories are published under, the
  // deploy bucket's. The target URLs derive from it now (TASK-182)
  describe('remote_url', () => {
    const S3 = 'https://s3.amazonaws.com/bucket/book'

    it('is now url', () => {
      expect(migrate({ remote_url: S3 })).toEqual({
        config: { url: S3 },
        warnings: [
          `\`remote_url\` is now \`url\`, where the project is published. \`web.url\` and \`reader.url\` follow it unless they are set. Replace it with \`url: "${S3}"\``,
        ],
      })
    })

    it('is dropped silently at its old default', () => {
      expect(migrate({ remote_url: 'http://localhost:4000/' })).toEqual({
        config: {},
        warnings: [],
      })
    })

    it('gives way to url when both are set', () => {
      const { config, warnings } = migrate({
        url: 'https://a/',
        remote_url: S3,
      })
      expect(config).toEqual({ url: 'https://a/' })
      expect(warnings).toEqual([
        '`remote_url` is now `url`, which is also set. `remote_url` is ignored',
      ])
    })

    // What 261 of the 266 GitLab projects that set remote_url have: the
    // reader under it, and the web build's URL left at its default. `bber
    // deploy` uploads `<dist>/<target>/` to `<url>/<target>` since 5.0, so
    // both move there (TASK-169)
    it('moves an S3 project to the URLs of the new layout', () => {
      const raw = {
        dist: 'project',
        remote_url: S3,
        reader_url: `${S3}/project-reader`,
        base_url: 'http://localhost:4000/project-web',
      }
      const { config, warnings } = migrate(raw)
      expect(config).toEqual({ dist: 'project', url: S3 })
      expect(warnings).toEqual([
        `\`base_url\` is b-ber's old default, and is ignored: \`web.url\` follows \`url\` ("${S3}/web"). Remove it`,
        `\`reader_url\` is where the reader build was published before 5.0, and is ignored: its output is now in \`<dist>/reader/\`, published at "${S3}/reader". Remove it`,
        expect.stringMatching(/^`remote_url` is now `url`/),
      ])
      const reader = resolved(raw, 'reader')
      expect(reader.reader.url).toBe(`${S3}/reader`)
      expect(reader.web.url).toBe(`${S3}/web`)
    })
  })

  describe('base_url and reader_url', () => {
    it('are dropped when url gives the same, whatever the trailing slash', () => {
      const raw = {
        url: 'https://x.org/',
        base_url: 'https://x.org/web/',
        reader_url: 'https://x.org/reader',
      }
      const { config, warnings } = migrate(raw)
      expect(config).toEqual({ url: 'https://x.org/' })
      expect(warnings).toEqual([
        '`base_url` is the URL `url` gives `web.url` ("https://x.org/web"). Remove it',
        '`reader_url` is the URL `url` gives `reader.url` ("https://x.org/reader"). Remove it',
      ])
    })

    it('are dropped when they name the pre-5.0 <dist>-<target> directory', () => {
      const raw = {
        url: 'https://x.org/',
        dist: './_builds/',
        base_url: 'https://x.org/_builds-web/',
        reader_url: 'https://x.org/_builds-reader',
      }
      const { config, warnings } = migrate(raw)
      expect(config).toEqual({ url: 'https://x.org/', dist: './_builds/' })
      expect(warnings).toEqual([
        '`base_url` is where the web build was published before 5.0, and is ignored: its output is now in `<dist>/web/`, published at "https://x.org/web". Remove it',
        '`reader_url` is where the reader build was published before 5.0, and is ignored: its output is now in `<dist>/reader/`, published at "https://x.org/reader". Remove it',
      ])
    })

    it("read the pre-5.0 directory from the target's own dist", () => {
      const raw = {
        remote_url: 'https://x.org',
        reader: { dist: 'out' },
        reader_url: 'https://x.org/out-reader',
      }
      expect(migrate(raw).config).toEqual({
        url: 'https://x.org',
        reader: { dist: 'out' },
      })
    })

    it("read the pre-5.0 directory as dist's last name outside the project", () => {
      for (const dist of ['/tmp/out', '../out']) {
        const raw = { url: 'https://x', dist, base_url: 'https://x/out-web' }
        expect(migrate(raw).config).toEqual({ url: 'https://x', dist })
      }
    })

    it('stay when they differ from what url gives', () => {
      const raw = { remote_url: 'https://x.org', reader_url: 'https://r.org/' }
      expect(migrate(raw).config).toEqual({
        url: 'https://x.org',
        reader: { url: 'https://r.org/' },
      })
      expect(resolved(raw, 'reader').reader.url).toBe('https://r.org/')
      expect(resolved(raw, 'reader').web.url).toBe('https://x.org/web')
    })
  })

  describe('ibooks_specified_fonts', () => {
    it('warns when it was false: the OPF now always writes true', () => {
      expect(migrate({ ibooks_specified_fonts: false })).toEqual({
        config: {},
        warnings: [
          "`ibooks_specified_fonts` is no longer used: the OPF always writes `ibooks:specified-fonts` as true, so Apple Books keeps the theme's fonts. Remove it",
        ],
      })
    })

    it('is dropped silently when it was true, as it is now', () => {
      expect(migrate({ ibooks_specified_fonts: true })).toEqual({
        config: {},
        warnings: [],
      })
    })
  })

  describe('autoprefixer_options', () => {
    it("warns, naming browserslist's config", () => {
      // What 165 GitLab projects have: autoprefixer ignored `browsers`
      expect(
        migrate({
          autoprefixer_options: {
            browsers: ['last 2 versions', '> 2%'],
            flexbox: 'no-2009',
          },
        })
      ).toEqual({
        config: {},
        warnings: [
          "`autoprefixer_options` is no longer used: the stylesheets are prefixed for the browsers in the project's browserslist config (`.browserslistrc`, or `browserslist` in package.json), or b-ber's when there is none. Remove it",
        ],
      })
    })

    it('is dropped silently at its old default', () => {
      expect(
        migrate({
          autoprefixer_options: {
            overrideBrowserslist: ['defaults', '> 1%', 'not dead', 'not IE 11'],
            flexbox: 'no-2009',
          },
        })
      ).toEqual({ config: {}, warnings: [] })
    })
  })

  describe('themes_directory', () => {
    it('warns to rename another directory to themes/', () => {
      // tc-bber-theme keeps its theme in ./my-themes
      expect(migrate({ themes_directory: './my-themes' })).toEqual({
        config: {},
        warnings: [
          '`themes_directory` is no longer used: a project\'s themes are in `themes/`. Rename "./my-themes" to `themes`, and remove the key',
        ],
      })
    })

    it.each(['./themes', 'themes', 'themes/'])(
      'is dropped silently when it is %s',
      (value) => {
        expect(migrate({ themes_directory: value })).toEqual({
          config: {},
          warnings: [],
        })
      }
    )
  })

  describe('the removed keys', () => {
    it('share one warning, and are dropped', () => {
      expect(
        migrate({
          src: 'x',
          remote_javascripts: ['https://e.com/a.js'],
          remote_stylesheets: ['https://e.com/a.css'],
        })
      ).toEqual({
        config: { src: 'x' },
        warnings: [
          '`remote_javascripts`, `remote_stylesheets` are no longer used, and are ignored. Remove them',
        ],
      })
    })

    it('name one on its own', () => {
      expect(migrate({ remote_stylesheets: ['a.css'] }).warnings).toEqual([
        '`remote_stylesheets` is no longer used, and is ignored. Remove it',
      ])
    })

    it('are dropped silently when they did nothing', () => {
      expect(
        migrate({ remote_javascripts: [], remote_stylesheets: null })
      ).toEqual({ config: {}, warnings: [] })
    })

    it('include env, builds, ignore and uglify_options', () => {
      expect(
        migrate({
          env: 'production',
          builds: ['epub'],
          ignore: ['./drafts/'],
          uglify_options: { mangle: false },
        })
      ).toEqual({
        config: {},
        warnings: [
          '`env`, `builds`, `ignore`, `uglify_options` are no longer used, and are ignored. Remove them',
        ],
      })
      expect(
        migrate({ env: 'development', builds: [], ignore: [] }).warnings
      ).toEqual([])
    })

    it('include cache and base_path, which the reader never read', () => {
      expect(migrate({ cache: false, base_path: '/contents/book' })).toEqual({
        config: {},
        warnings: [
          '`cache`, `base_path` are no longer used, and are ignored. Remove them',
        ],
      })
      expect(migrate({ cache: true, base_path: '/' }).warnings).toEqual([])
    })
  })

  it('migrates the shared keys in a target section, by their path', () => {
    const { config, warnings } = migrate({
      epub: { private: true, group_footnotes: false },
    })
    expect(config).toEqual({
      epub: { noindex: true, footnotes: { numbering: 'book' } },
    })
    expect(warnings).toEqual([
      '`epub.private` is now `noindex`. Replace it with `noindex: true`',
      '`epub.group_footnotes` is now `footnotes`. Replace it with `footnotes: {"numbering":"book"}`',
    ])
  })

  it('keeps the new key when both are set, and says the old one is ignored', () => {
    const { config, warnings } = migrate({
      private: true,
      noindex: false,
      layout: 'scroll',
      reader: { layout: 'columns' },
    })
    expect(config).toEqual({ noindex: false, reader: { layout: 'columns' } })
    expect(warnings).toEqual([
      '`private` is now `noindex`, which is also set. `private` is ignored',
      '`layout` is now `reader.layout`, which is also set. `layout` is ignored',
    ])
  })

  it('adds to a section the file already has', () => {
    expect(
      migrate({ layout: 'scroll', reader: { noindex: true } }).config
    ).toEqual({ reader: { noindex: true, layout: 'scroll' } })
  })
})

// `<target>.yml` (TASK-172): a target read the file named after it in place
// of toc.yml. For one release it still does when nothing names its file
describe('migrateNavigation', () => {
  const differs = { sameAsToc: false }
  const same = { sameAsToc: true }
  const nav = (config, found, overrides = {}) =>
    migrateNavigation(config, overrides, found, '_project')
  const navigationOf = (config, target) =>
    resolveConfig(checkConfig(config).config, target).navigation

  it('says nothing, and changes nothing, with no <target>.yml', () => {
    expect(nav({ src: '_project' }, {})).toEqual({
      config: { src: '_project' },
      warnings: [],
    })
  })

  it("names a file that differs from toc.yml in its target's section, with the line to add", () => {
    const { config, warnings } = nav({ src: '_project' }, { reader: differs })
    expect(config).toEqual({
      src: '_project',
      reader: { navigation: 'reader.yml' },
    })
    expect(warnings).toEqual([
      '`_project/reader.yml` is read for reader because of its name, which b-ber will stop doing. Add `navigation: reader.yml` to the `reader:` section of config.yml',
    ])
    expect(navigationOf(config, 'reader')).toBe('reader.yml')
    expect(navigationOf(config, 'epub')).toBe('toc.yml')
  })

  // Still read, so that nothing appended to it moves to toc.yml; the author
  // removes it
  it('names a copy of toc.yml too, and says to remove it', () => {
    const { config, warnings } = nav({}, { web: same })
    expect(config).toEqual({ web: { navigation: 'web.yml' } })
    expect(warnings).toEqual([
      '`_project/web.yml` is the same as `toc.yml`, which web reads without it. Remove it',
    ])
  })

  it('adds to a section the file already has, one warning a file', () => {
    const { config, warnings } = nav(
      { reader: { layout: 'scroll' } },
      { reader: differs, epub: differs, mobi: same }
    )
    expect(config).toEqual({
      reader: { layout: 'scroll', navigation: 'reader.yml' },
      epub: { navigation: 'epub.yml' },
      mobi: { navigation: 'mobi.yml' },
    })
    expect(warnings).toHaveLength(3)
  })

  it("leaves the file alone when the target's section names one", () => {
    for (const navigation of ['toc.yml', 'reader.yml', 'other.yml']) {
      const config = { reader: { navigation } }
      expect(nav(config, { reader: differs })).toEqual({
        config,
        warnings: [],
      })
    }
  })

  it("leaves the file alone when an override names the target's", () => {
    const overrides = { reader: { navigation: 'toc.yml' } }
    expect(nav({}, { reader: differs }, overrides)).toEqual({
      config: {},
      warnings: [],
    })
  })

  // The target read the file until the author added the key, so say so
  it('says a file a top-level navigation does not name is no longer read', () => {
    const { config, warnings } = nav(
      { navigation: 'toc.yml' },
      { reader: differs }
    )
    expect(config).toEqual({ navigation: 'toc.yml' })
    expect(warnings).toEqual([
      '`_project/reader.yml` is not read: `navigation` names "toc.yml" for every target. To build reader from it, add `navigation: reader.yml` to the `reader:` section of config.yml; otherwise remove it',
    ])
    expect(navigationOf(config, 'reader')).toBe('toc.yml')
  })

  it('takes a top-level navigation from the overrides too', () => {
    expect(
      nav({}, { reader: differs }, { navigation: 'toc.yml' }).warnings
    ).toHaveLength(1)
  })

  it('says nothing when the top-level navigation is the file', () => {
    expect(nav({ navigation: './reader.yml' }, { reader: differs })).toEqual({
      config: { navigation: './reader.yml' },
      warnings: [],
    })
  })
})
