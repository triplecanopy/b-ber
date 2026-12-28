import clean from '../src/clean'

const mockFsRemove = jest.fn().mockResolvedValue(undefined)
const mockFsMkdirp = jest.fn().mockResolvedValue(undefined)
const mockFsReaddirSync = jest.fn().mockReturnValue(['publication.epub'])

jest.mock('fs-extra', () => ({
  mkdirp: (...args) => mockFsMkdirp(...args),
  readdirSync: (...args) => mockFsReaddirSync(...args),
  remove: (...args) => mockFsRemove(...args),
}))

// The build's context: the epub target, building into `/project/builds/epub`
const ctx = {
  target: { name: 'epub' },
  settings: { dist: '/project/builds/epub' },
}

jest.mock('@canopycanopycanopy/b-ber-logger')

beforeEach(() => {
  mockFsRemove.mockClear()
  mockFsMkdirp.mockClear()
  mockFsReaddirSync.mockClear()
})

describe('task: clean', () => {
  test("removes the target's output directory", async () => {
    await clean(ctx)
    expect(mockFsRemove.mock.calls.map(([p]) => p)).toEqual([
      '/project/builds/epub',
    ])
  })

  // TASK-169: each target owns `<dist>/<target>`. clean removed the target's
  // `*.<target>` files from the directory above until then
  test('touches nothing beside it', async () => {
    await clean(ctx)
    expect(mockFsReaddirSync).not.toHaveBeenCalled()
  })

  test('returns a promise', () => {
    expect(clean(ctx)).toBeInstanceOf(Promise)
  })

  // TASK-166: a staged build's output directory is in its own staging
  // directory, `<dist>/.work/<target>-<run>/`, which does not exist yet
  test('creates the directory the output directory is in', async () => {
    await clean(ctx)
    expect(mockFsMkdirp).toHaveBeenCalledWith('/project/builds')
  })
})
