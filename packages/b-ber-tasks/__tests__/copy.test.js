import copy from '../src/copy'

const mockFsMkdirp = jest.fn().mockResolvedValue(undefined)
const mockFsCopy = jest.fn().mockResolvedValue(undefined)
const mockFsReaddir = jest.fn().mockResolvedValue([])
const mockFsStatSync = jest.fn().mockReturnValue({ size: 100 })
const mockFsPathExists = jest.fn().mockResolvedValue(true)

jest.mock('fs-extra', () => ({
  mkdirp: (...args) => mockFsMkdirp(...args),
  copy: (...args) => mockFsCopy(...args),
  readdir: (...args) => mockFsReaddir(...args),
  statSync: (...args) => mockFsStatSync(...args),
  pathExists: (...args) => mockFsPathExists(...args),
}))

// The build's context: the source in `/src`, building into `/dist`, so the
// assets go to `/dist/OPS/<images|fonts|media>`
const ctx = { config: { src: '/src' }, settings: { dist: '/dist' } }

jest.mock('@canopycanopycanopy/b-ber-logger')

beforeEach(() => {
  mockFsMkdirp.mockClear()
  mockFsCopy.mockClear()
  mockFsReaddir.mockClear()
  mockFsStatSync.mockClear()
  mockFsPathExists.mockClear()
})

describe('task: copy', () => {
  test('returns a promise', () => {
    expect(copy(ctx)).toBeInstanceOf(Promise)
  })

  test('creates destination directories via mkdirp', async () => {
    await copy(ctx)
    const dirs = mockFsMkdirp.mock.calls.map(([p]) => p)
    expect(dirs.some((p) => p.includes('dist/OPS/images'))).toBe(true)
    expect(dirs.some((p) => p.includes('dist/OPS/fonts'))).toBe(true)
    expect(dirs.some((p) => p.includes('dist/OPS/media'))).toBe(true)
  })

  // It created them in the project until TASK-170
  test('creates nothing in the project', async () => {
    await copy(ctx)
    const dirs = mockFsMkdirp.mock.calls.map(([p]) => p)
    expect(dirs.some((p) => p.includes('/src'))).toBe(false)
  })

  test('skips a directory the project does not have', async () => {
    mockFsPathExists.mockImplementation(async (p) => !p.endsWith('_media'))
    await copy(ctx)
    const from = mockFsCopy.mock.calls.map(([p]) => p)
    expect(from).toEqual([
      expect.stringMatching(/_images$/),
      expect.stringMatching(/_fonts$/),
    ])
    mockFsPathExists.mockResolvedValue(true)
  })

  test('copies each asset directory from src to dist', async () => {
    await copy(ctx)
    expect(mockFsCopy).toHaveBeenCalledTimes(3)
    const pairs = mockFsCopy.mock.calls.map(([from, to]) => ({ from, to }))
    expect(
      pairs.some((p) => p.from.includes('_images') && p.to.includes('images'))
    ).toBe(true)
    expect(
      pairs.some((p) => p.from.includes('_fonts') && p.to.includes('fonts'))
    ).toBe(true)
    expect(
      pairs.some((p) => p.from.includes('_media') && p.to.includes('media'))
    ).toBe(true)
  })

  test('passes overwrite: false to fs.copy', async () => {
    await copy(ctx)
    const [, , opts] = mockFsCopy.mock.calls[0]
    expect(opts.overwrite).toBe(false)
  })

  test('filter excludes dot files', async () => {
    await copy(ctx)
    const [, , { filter }] = mockFsCopy.mock.calls[0]
    expect(filter('.hidden')).toBe(false)
    expect(filter('.gitkeep')).toBe(false)
    expect(filter('image.jpg')).toBe(true)
  })

  // A build used to delete the covers it had generated into `_images` before
  // it generated a new one. It writes nothing to the project now (TASK-170),
  // so it leaves them out of the build instead
  describe('covers b-ber generated into _images before', () => {
    const imagesFilter = async (cover) => {
      await copy(ctx, { cover })
      const [, , { filter }] = mockFsCopy.mock.calls.find(([from]) =>
        from.endsWith('_images')
      )
      return filter
    }

    test('are left out when the build generated its own cover', async () => {
      const filter = await imagesFilter({
        entry: '__bber_cover__new.jpg',
        file: '/dist/OPS/images/__bber_cover__new.jpg',
        generated: true,
      })
      expect(filter('/src/_images/__bber_cover__old.jpg')).toBe(false)
      expect(filter('/src/_images/image.jpg')).toBe(true)
    })

    test('are copied when metadata.yml lists a cover', async () => {
      const filter = await imagesFilter({
        entry: '__bber_cover__old.jpg',
        file: '/src/_images/__bber_cover__old.jpg',
        generated: false,
      })
      expect(filter('/src/_images/__bber_cover__old.jpg')).toBe(true)
      expect(filter('/src/_images/__bber_cover__older.jpg')).toBe(true)
    })

    test('are copied when no cover is given', async () => {
      const filter = await imagesFilter(undefined)
      expect(filter('/src/_images/__bber_cover__old.jpg')).toBe(true)
    })
  })

  test('resolves without error when files exceed the size warning limit', async () => {
    mockFsReaddir.mockResolvedValue(['large-video.mp4'])
    mockFsStatSync.mockReturnValue({ size: 2000000 }) // over 1.5Mb limit
    await expect(copy(ctx)).resolves.not.toThrow()
  })
})
