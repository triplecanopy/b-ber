module.exports = {
  displayName: 'b-ber',
  verbose: false,
  setupFiles: [
    './jest.setup.js',
    './packages/b-ber-reader-react/jest.setup.js',
  ],
  setupFilesAfterEnv: ['jest-extended/all'],
  collectCoverage: false,
  coverageProvider: 'v8',
  collectCoverageFrom: [
    // Only real source. Scoping to packages/*/src keeps stale transpiled
    // output (e.g. legacy b-ber-templates/{Ncx,Opf,...}), committed CJS
    // subpath shims (b-ber-lib/*.js), and nested coverage/ reports out of
    // the aggregate, since moduleNameMapper already redirects imports to src.
    'packages/*/src/**/*.{js,jsx,ts,tsx}',
    '!**/node_modules/**',
    '!**/vendor/**',
    '!**/dist/**',
    '!**/demo/**',
    '!**/demos/**',
    '!**/__tests__/**',
    '!**/tests/**',
    '!**/__stubs__/**',
    '!**/*.config.{ts,js}**',
    '!**/*.config.{e2e,lib}.{ts,js}**',
    '!**/*.loaders.{ts,js}**',
    '!**/*.setup.{ts,js}**',
    '!**/*.d.ts**',
    '!**/jest-transform-upward.js',
    '!**/b-ber-reader-react/dev/**',
  ],
  coveragePathIgnorePatterns: [
    '<rootDir>/coverage/',
    '<rootDir>/packages/*/coverage/',
    '<rootDir>/demos/',
    '<rootDir>/scripts/',
  ],
  coverageReporters: ['html', 'lcov', 'json'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
  moduleNameMapper: {
    // Style imports (must precede the package patterns): CSS Modules resolve to
    // a class-name proxy, side-effect stylesheets to an empty stub. Mirrors
    // b-ber-reader-react/jest.config.js — without these the root run chokes on
    // `import styles from './Spinner.module.css'`. The `.module.` rule first.
    '\\.module\\.(css|scss)$':
      '<rootDir>/packages/b-ber-reader-react/__tests__/helpers/cssModuleProxy.js',
    '\\.(css|scss)$':
      '<rootDir>/packages/b-ber-reader-react/__tests__/helpers/styleStub.js',
    // b-ber-lib subpath imports (order matters: specific before catch-all)
    '^@canopycanopycanopy/b-ber-lib/EbookConvert$':
      '<rootDir>/packages/b-ber-lib/src/EbookConvert.ts',
    '^@canopycanopycanopy/b-ber-lib/Html$':
      '<rootDir>/packages/b-ber-lib/src/Html.ts',
    '^@canopycanopycanopy/b-ber-lib/HtmlToXml$':
      '<rootDir>/packages/b-ber-lib/src/HtmlToXml.ts',
    '^@canopycanopycanopy/b-ber-lib/ManifestItemProperties$':
      '<rootDir>/packages/b-ber-lib/src/ManifestItemProperties.ts',
    '^@canopycanopycanopy/b-ber-lib/State$':
      '<rootDir>/packages/b-ber-lib/src/State.ts',
    '^@canopycanopycanopy/b-ber-lib/Theme$':
      '<rootDir>/packages/b-ber-lib/src/Theme.ts',
    '^@canopycanopycanopy/b-ber-lib/utils$':
      '<rootDir>/packages/b-ber-lib/src/utils/index.ts',
    '^@canopycanopycanopy/b-ber-lib/YamlAdaptor$':
      '<rootDir>/packages/b-ber-lib/src/YamlAdaptor.ts',
    '^@canopycanopycanopy/b-ber-lib(.*)$':
      '<rootDir>/packages/b-ber-lib/src/index.ts',
    // Other TS-migrated packages — bypass stale dist/ artifacts
    '^@canopycanopycanopy/b-ber-logger$':
      '<rootDir>/packages/b-ber-logger/src/index.ts',
    '^@canopycanopycanopy/b-ber-shapes-dublin-core$':
      '<rootDir>/packages/b-ber-shapes-dublin-core/src/index.ts',
    // Templates package and its subpath imports (used by b-ber-tasks)
    '^@canopycanopycanopy/b-ber-templates/(.+)$':
      '<rootDir>/packages/b-ber-templates/src/$1',
    '^@canopycanopycanopy/b-ber-templates$':
      '<rootDir>/packages/b-ber-templates/src/index.ts',
    // The directive parse, the grammars and the render (TASK-179). Its `/parse`
    // subpath is left to resolve to the built entry, as b-ber-validator runs it
    '^@canopycanopycanopy/b-ber-markdown$':
      '<rootDir>/packages/b-ber-markdown/src/index.ts',
  },
  testEnvironment: 'jest-environment-jsdom-global',
  testMatch: [
    '**/__tests__/**/*.test.{js,jsx,ts,tsx}',
    '**/__tests__/index.{js,ts}',
  ],
  // Agent worktrees (.claude/worktrees/, see AGENTS.md) are whole copies of
  // the repo. Without these, a run in the main checkout also runs their tests,
  // and every package name resolves to several files in Jest's module map
  testPathIgnorePatterns: ['__mocks__', '<rootDir>/.claude/'],
  modulePathIgnorePatterns: ['<rootDir>/.claude/'],
  testEnvironmentOptions: { url: 'http://localhost/' },
  transform: {
    '^.+\\.[jt]sx?$': '@swc/jest',
  },
}
