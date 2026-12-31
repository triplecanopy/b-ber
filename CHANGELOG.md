## Unreleased

5.0 changes where a build writes, how config.yml is read and how b-ber's
packages are split. A 4.x project still builds: every old config.yml key is
read and mapped to its new one, with a warning naming the replacement, and
the mapping stays for at least one major release. The warnings are the list
of what to change.

### Upgrading a book project from 4.x

- **Output moves to `<dist>/<format>/`.** `<dist>/epub/<identifier>.epub`,
  `<dist>/reader/`, `<dist>/web/`, `<dist>/xml/` and so on. It was
  `<dist>-<format>/`, with the `.epub`, `.mobi`, `.pdf` and `.xml` in the
  project root. epub, mobi and pdf leave only the packaged file; `--no-compile`
  keeps the unpacked tree. A build warns about a `<dist>-<format>/` left from
  4.x and does not remove it.
- **`bber deploy` uploads to `<bucket>/<format>/`.** A published reader moves
  from `<bucket>/project-reader/` to `<bucket>/reader/` on its next deploy, and
  the old files stay where they were. Update anything that links to them.
- **One `url` key says where the project is published.** `web.url` and
  `reader.url` default to `<url>/web` and `<url>/reader`. `dist` defaults to
  `dist` (was `project`) and `url` to `/` (was `http://localhost:4000/`). A
  `base_url` or `reader_url` naming the old `<dist>-web` or `<dist>-reader`
  directory, or the old localhost default, is dropped with a warning.
- **Renamed config.yml keys**, each still read with a warning:

  | 4.x | 5.0 |
  | --- | --- |
  | `remote_url` | `url` |
  | `base_url` | `web.url` |
  | `reader_url` | `reader.url` |
  | `private` | `noindex` |
  | `layout` | `reader.layout` |
  | `downloads` | `reader.downloads` |
  | `ui_options` | `reader.controls` |
  | `group_footnotes: false` | `footnotes: { numbering: book }` |
  | `pdf_options` | `pdf.calibre`, option names camelCased |
  | `bucket_url` | `deploy.bucket` |

- **Removed config.yml keys**, each warned about when set:
  `remote_javascripts`, `remote_stylesheets`, `ibooks_specified_fonts` (the
  OPF always declares the fonts the book's own), `autoprefixer_options` (sass
  reads the project's browserslist config) and `themes_directory` (themes are
  in `themes/`).
- **Navigation files are named in config.yml.** `navigation: toc.yml`, at the
  top level or in a target's section, replaces the per-target `<target>.yml`
  files, which are still read with a warning. A navigation file that is named
  but missing stops that target's build.
- **A build writes nothing to the project's source.** It no longer creates
  missing directories, appends new Markdown files to the navigation or saves a
  generated cover. Run `bber toc` to add new files to the navigation, and
  `bber cover` to save a cover.
- **The CLI rejects what it does not know.** An unknown command, a leftover
  argument or an unknown build format exits 1 with usage. `bber check` exits 1
  on any error, and `--strict` also fails on warnings.
- **`bber serve` listens on localhost** unless `--external` is passed.
- **Node.js:** `^22.23.4 || ^24.22.1 || >=26.12.1`.

### For code that imports b-ber's packages

- **b-ber-markdown replaces 22 packages:** the 15 `b-ber-grammar-*`, the 5
  `b-ber-parser-*`, `b-ber-shapes-directives` and `b-ber-markdown-renderer`.
  Its exports are the renderer's, plus a `/parse` entry. The grammars, parsers
  and shapes are internal. The old packages are deprecated on npm at 4.0.3.
- **b-ber-shapes-sequences is removed**, and deprecated on npm at 4.0.3.
- **b-ber-validator** exports `check(source, file)` and
  `report(source, diagnostic, options)`. Its default export, the Parser types
  and `colors` are removed.
- **b-ber-lib:** `State` and the `b-ber-lib/State` subpath are removed. A
  build's project, target and config are its `BuildContext` (`loadProject`,
  `createBuildContext`), and `currentBuildContext` and `runInBuildContext` go
  with it. `utils.getTitle`, `utils.getBookMetadata` and
  `utils.generateWebpubManifest` take the spine and metadata they read;
  `HtmlToXml` takes the build's image and media paths; `Theme.list` and
  `Theme.set` take the config. `targetURL(url, target)` drops its `dist`
  argument. `resolveIntersectingUrl`, `utils.ensurePoster`,
  `ensureSupportedClassNames`, `validatePosterImage`,
  `createUnsupportedInline`, `renderPosterImage` and `renderCaption` are
  removed.
- **b-ber-logger no longer exits the process.** A failing call in b-ber-lib,
  b-ber-tasks or the logger rejects or throws and emits a `failure` event.
  Only b-ber-cli exits.

## [4.0.3](https://github.com/triplecanopy/b-ber/compare/v4.0.2...v4.0.3) (2026-09-21)

### Bug fixes

- **monorepo:** keep bumped manifests biome-clean ([#599](https://github.com/triplecanopy/b-ber/pull/599))
- **tasks:** resolve uglifyjs through PATH, not a package-local path ([aa51156](https://github.com/triplecanopy/b-ber/commit/aa511560be70c9c6b5a54d31a8b48b85ba5472c3))

## [4.0.2](https://github.com/triplecanopy/b-ber/compare/v4.0.0...v4.0.2) (2026-09-20)

### Bug fixes

- **reader-react:** read version from package.json ([15a92b3](https://github.com/triplecanopy/b-ber/commit/15a92b3c97e79020597d67ccada5f0ae2f20da22))
- **tasks:** load bundled assets from the dist root ([8f6a88c](https://github.com/triplecanopy/b-ber/commit/8f6a88cb12b072015eaeed4dd88229f1478df6cd))

## [4.0.0](https://github.com/triplecanopy/b-ber/compare/v3.1.0...v4.0.0) (2026-07-16)

### Features

- **cli:** convert b-ber-cli to TypeScript (TASK-031) ([d92d961](https://github.com/triplecanopy/b-ber/commit/d92d9614497c4d3b4eb04547d1722f06f01a4d1c))
- **grammar-*:** convert all 16 grammar packages to TypeScript (TASK-025) ([17ee7b9](https://github.com/triplecanopy/b-ber/commit/17ee7b9894f5ea20a75f3e7d697f4b94025cc341))
- **lib:** convert to TypeScript ([0d4b548](https://github.com/triplecanopy/b-ber/commit/0d4b54823358e879ab00d76cd726a44565b7fbad))
- **logger:** convert to TypeScript ([71663c9](https://github.com/triplecanopy/b-ber/commit/71663c94500fffaa2bb5791a202829395701f0a8))
- **markdown-renderer:** convert b-ber-markdown-renderer to TypeScript (TASK-028) ([2c5bf2b](https://github.com/triplecanopy/b-ber/commit/2c5bf2bae50542362d2483524776ebb6f4c3bf0d))
- **monorepo:** add Codecov coverage reporting, run CI on all branches ([1a67e50](https://github.com/triplecanopy/b-ber/commit/1a67e5032ab4750b091155374cd5ecc25f1e1322))
- **monorepo:** add e2e testing infrastructure and CI integration ([128484d](https://github.com/triplecanopy/b-ber/commit/128484d5a546740b1febd6ec309518d0e93312c4))
- **monorepo:** wire circular-dependency check into CI ([ed99cc9](https://github.com/triplecanopy/b-ber/commit/ed99cc96b8bba463112153dd8229ea8226ee1bef))
- **parser-*:** convert all 5 parser packages to TypeScript (TASK-026) ([2d5974a](https://github.com/triplecanopy/b-ber/commit/2d5974aad8d519e9c533d3c74625312126bf4af4))
- **reader:** replace webpack with Vite (TASK-007) ([b50e098](https://github.com/triplecanopy/b-ber/commit/b50e0989ebddf00f0ce05d9ffe4f9239fce509e1))
- **reader-react:** account for fractional position ([529d128](https://github.com/triplecanopy/b-ber/commit/529d128a27bccb8e2c81f8f10f2ef8c98b54df23))
- **reader-react:** add ErrorBoundary around Frame's Layout/BookContent ([fa8af3a](https://github.com/triplecanopy/b-ber/commit/fa8af3ae47d68aac5c6362f3b9eb2cc5dcc0e2c5))
- **reader-react:** adds missing deps ([e868e6c](https://github.com/triplecanopy/b-ber/commit/e868e6c30449783a350de81d1ea2be39b500d798))
- **reader-react:** adds spread transforms ([1a2c6aa](https://github.com/triplecanopy/b-ber/commit/1a2c6aa1a409a82d592475cd632a6de9a9b749bc))
- **reader-react:** adds version meta tag to reader-react ([2b5058c](https://github.com/triplecanopy/b-ber/commit/2b5058cadce4f774101fcab4d4e274300cd91c9b))
- **reader-react:** migrate Spinner to a CSS Module (TASK-076 POC) ([904c398](https://github.com/triplecanopy/b-ber/commit/904c398860a8baee82873be298d85c748d07f040))
- **reader-react:** pass props to spread components ([d87c332](https://github.com/triplecanopy/b-ber/commit/d87c33203d6268291bd6a6f25618da6fd3548bee))
- **reader-react:** refactor controls component ([5f364a9](https://github.com/triplecanopy/b-ber/commit/5f364a9d430e32369d98bd56533c516d3ac7fb3e))
- **reader-react:** refactor layout component ([feb6b06](https://github.com/triplecanopy/b-ber/commit/feb6b06e70e330b76edf6c941b0e86a3db66c90f))
- **reader-react:** remove messenger class ([87746f7](https://github.com/triplecanopy/b-ber/commit/87746f739e519a4d8711410e7f5b7331c57e0bdb))
- **reader-react:** replace material-icons font with inline svg icons ([c5cc5c3](https://github.com/triplecanopy/b-ber/commit/c5cc5c39a1403c0126625747eee24dabfc18f8ac))
- **reader-react:** replace webpack with Vite (TASK-006) ([23b4b63](https://github.com/triplecanopy/b-ber/commit/23b4b63de721c1627d940df0a9df3a4b0fd41bcf))
- **reader-react:** scaffold built-in store alongside Redux ([29f691a](https://github.com/triplecanopy/b-ber/commit/29f691a8ad574978a355de2863fd362a558ce5c0))
- **reader-react:** wip spread refactor ([2879760](https://github.com/triplecanopy/b-ber/commit/2879760c42c165287b37432002c119418d2b84f8))
- **resources:** convert b-ber-resources to TypeScript (TASK-048) ([705dc92](https://github.com/triplecanopy/b-ber/commit/705dc92b49f28d3e0fa668d55d56a5204b1931f8))
- **shapes-directives:** convert to TypeScript ([ed0f19a](https://github.com/triplecanopy/b-ber/commit/ed0f19a60dcb4e546a976c48f58da865ae5a74aa))
- **shapes-dublin-core,shapes-sequences:** convert to TypeScript ([67ce3ac](https://github.com/triplecanopy/b-ber/commit/67ce3ac024e80b24df672e42891dd010a9794b6f))
- **tasks:** convert b-ber-tasks to TypeScript (TASK-030) ([c12c5aa](https://github.com/triplecanopy/b-ber/commit/c12c5aaf955f257c37fa31a954c1b86cc48fd5dd))
- **tasks:** replace material-icons font in web template ([2473ddc](https://github.com/triplecanopy/b-ber/commit/2473ddc629f34a962910b7eb96bf5744d44ef05f))
- **templates:** convert b-ber-templates to TypeScript (TASK-027) ([381557b](https://github.com/triplecanopy/b-ber/commit/381557bb4e8cdee8c3dd8ea5b9f66a56795f69cf))
- **theme-serif:** size the web chrome's inline svg icons ([9b698a9](https://github.com/triplecanopy/b-ber/commit/9b698a9f571f8e3ca15320e0ad92e63679a69b9a))

### Bug fixes

- build script ([a97ba8e](https://github.com/triplecanopy/b-ber/commit/a97ba8e5c4e9db0c07aaa6d488863642fce2432e))
- **monorepo:** add moduleNameMapper to root jest config for TS-migrated packages ([3a9db7d](https://github.com/triplecanopy/b-ber/commit/3a9db7d8bbd2f777602ae188d4c0567ffc6f171c))
- **monorepo:** bump codecov orb to v5, use files param ([7757b98](https://github.com/triplecanopy/b-ber/commit/7757b987da71a816c521ce4c30bdd673a46de4ed))
- **monorepo:** bypass Codecov CLI validation via pre-downloaded binary ([8c29a0c](https://github.com/triplecanopy/b-ber/commit/8c29a0cd3fbbf4ea97c3e19404b36535b4edd29d))
- **monorepo:** drop dead highlightjs coverage exclude ([7698030](https://github.com/triplecanopy/b-ber/commit/7698030b50601234ce5552dfa5b18478e246e27b))
- **monorepo:** drop test run from prepublishOnly ([7446845](https://github.com/triplecanopy/b-ber/commit/7446845bcda4337bfbc9f75b55a1e0ca805023eb))
- **monorepo:** fix 4 broken test suites ([19cc25f](https://github.com/triplecanopy/b-ber/commit/19cc25f361cce5cb0eec0faa3e57d3d2724feb0c))
- **monorepo:** map *.module.css in root jest config ([a5081ab](https://github.com/triplecanopy/b-ber/commit/a5081ab7a77e248be53089eca98b9a22a7415fae))
- **monorepo:** print bber --version without loading a project ([c635675](https://github.com/triplecanopy/b-ber/commit/c6356753d6d1ebcb884506113feaa8cf32e5a525))
- **monorepo:** reconfigure dependabot for working updates ([3d96166](https://github.com/triplecanopy/b-ber/commit/3d9616669b78fcb273c817e757938039359c8fe5))
- **monorepo:** replace deprecated Jest `name` option with `displayName` ([8998a8a](https://github.com/triplecanopy/b-ber/commit/8998a8a70bbd903d4834a14cd05026f1ae339328))
- **monorepo:** resolve 9 circular imports; add madge + arch risk catalogue ([6e855cd](https://github.com/triplecanopy/b-ber/commit/6e855cd0405dc1c68cbcce83f5b6b11232c821df))
- **monorepo:** resolve Codecov CLI validation failure in CI ([a8862e8](https://github.com/triplecanopy/b-ber/commit/a8862e822b49f82bc3000c73cb009247414ec1f9))
- **monorepo:** scope coverage collection to package src dirs ([c577a23](https://github.com/triplecanopy/b-ber/commit/c577a232bbe124807607c3e5d84bf5c6b60b3c23))
- **monorepo:** unblock npm install and lerna bootstrap (TASK-021) ([fc22f81](https://github.com/triplecanopy/b-ber/commit/fc22f811092d99a2d9fce989ddf85c3398b1cbda))
- **reader:** bundle b-ber-reader-react from source ([9d3dc74](https://github.com/triplecanopy/b-ber/commit/9d3dc744dc913ca801c24c895c74e8dfd0603841))
- **reader:** restore node-builtin polyfill aliases for sax ([7da4578](https://github.com/triplecanopy/b-ber/commit/7da457845067eaedff361a213437c5285f144b42))
- **reader-react:** adds cross browser styles ([c1b7874](https://github.com/triplecanopy/b-ber/commit/c1b7874b276dc0a168d137abbddd4b9600fc4744))
- **reader-react:** call useMaxHeight unconditionally in sidebars ([0e04b03](https://github.com/triplecanopy/b-ber/commit/0e04b03978212f71a72e6c60825da69602097b31))
- **reader-react:** cancel pending resize reposition on manual nav ([1b28238](https://github.com/triplecanopy/b-ber/commit/1b28238f33783ec7341350dca5ef9e731f6a7528))
- **reader-react:** capture resize position before freeze() ([50cee77](https://github.com/triplecanopy/b-ber/commit/50cee77c8375041d58edf2d6d2a9043d2858fe44))
- **reader-react:** chapter navigation and page loading ([0af23d8](https://github.com/triplecanopy/b-ber/commit/0af23d85051e3402d6955059f283960a5e494c6e))
- **reader-react:** emit .mjs ESM entry, add exports map + named Reader export ([b6a7f32](https://github.com/triplecanopy/b-ber/commit/b6a7f323cd34b837eb49ad96b1062bd6e0af207f))
- **reader-react:** fix chapter nav flash and keyboard nav regression ([391139f](https://github.com/triplecanopy/b-ber/commit/391139f4bbba9a6089c65bc99ababf93730e2551))
- **reader-react:** fix infinite spinner on window resize ([ae211ae](https://github.com/triplecanopy/b-ber/commit/ae211aeaa7a5fc2a8424dc21e9fa62e8e45dd09e))
- **reader-react:** fix npm install conflict and dev server JSX parse error ([172e35c](https://github.com/triplecanopy/b-ber/commit/172e35cd8bfeef51d68494231bf3cfb7b787dfce))
- **reader-react:** fix stale and cascading spread column position ([a9128c6](https://github.com/triplecanopy/b-ber/commit/a9128c606341c8cc4343643d6028d062913eb519))
- **reader-react:** fix state-clobbering crash in navigation and sidebar ([fd79da0](https://github.com/triplecanopy/b-ber/commit/fd79da0bb684e36d49807240207402d15c65e732))
- **reader-react:** harden Ultimate layout-stability detection ([d123060](https://github.com/triplecanopy/b-ber/commit/d12306090cdbb1522a76f853a7fc3ec065beb02a))
- **reader-react:** ignore page-forward before chapter is measured ([d8c7073](https://github.com/triplecanopy/b-ber/commit/d8c7073772db62000e05806be677c8706dfbbff0))
- **reader-react:** namespace Sass global built-in functions to silence deprecation warnings ([6a61157](https://github.com/triplecanopy/b-ber/commit/6a611577d20ff1ca169ad0997056687969a52f91))
- **reader-react:** open nav sidebars when the icon is clicked ([03d919c](https://github.com/triplecanopy/b-ber/commit/03d919c2d1f2f68b3f8ef0b7f9d68e96cfdeb56a))
- **reader-react:** re-center spread figures on page turn ([d3d5e3f](https://github.com/triplecanopy/b-ber/commit/d3d5e3f34907f5bedfa1db0f3d144d81111fa789))
- **reader-react:** re-measure lastSpreadIndex after the layout settles ([7eae08e](https://github.com/triplecanopy/b-ber/commit/7eae08e668cb04db7527147d09f4e5d13391ce23))
- **reader-react:** recover lastSpreadIndex on settle after resize ([511672b](https://github.com/triplecanopy/b-ber/commit/511672b138489f9bb9aa10c0d131d8dd73ad438a))
- **reader-react:** remove dev viewport-label from shipped CSS ([4fe2683](https://github.com/triplecanopy/b-ber/commit/4fe268375ba4856ac1f7abc059e545fc5dd65480))
- **reader-react:** removes transition from leaf elements ([b6d8428](https://github.com/triplecanopy/b-ber/commit/b6d8428b9bcc605b08307f7035e49dd3102e8cd1))
- **reader-react:** reset page dimensions on chapter change ([52bb5d8](https://github.com/triplecanopy/b-ber/commit/52bb5d868026b10a2f6ac2136c337b164be40488))
- **reader-react:** resolve external react require in ESM lib build ([7696cf1](https://github.com/triplecanopy/b-ber/commit/7696cf10141fb3d48bdc3883e559e980312cbc5c))
- **reader-react:** restore the saved spread on initial load ([c2f5a01](https://github.com/triplecanopy/b-ber/commit/c2f5a011f45184760fb50d3ec9d84c5ef9f80641))
- **reader-react:** scrolling styles ([cce578a](https://github.com/triplecanopy/b-ber/commit/cce578a71f8bebc280660701bcab77878c8a9f28))
- **reader-react:** stabilize Layout's debounced resize handler ([4067775](https://github.com/triplecanopy/b-ber/commit/4067775bc4119bc224b31e5df3554f646e4b5af2))
- **reader-react:** update padding on resize ([ae19c01](https://github.com/triplecanopy/b-ber/commit/ae19c01cbcfd94df125ec7432951840f78e17d60))
- **reader-react:** upgrade sass to ^1.70.0 for Vite 8 compatibility ([c12ec34](https://github.com/triplecanopy/b-ber/commit/c12ec3427e0fec8e3ee25e349392a0e3b3abed6f))
- **reader-react:** wire jest.setup.js into root config, restrict testMatch ([c8f4820](https://github.com/triplecanopy/b-ber/commit/c8f48207571c1b8d5b9b1cacbc71e911fa88c49e))
- **tasks:** add tsdown config for CJS output; add .claude to .gitignore ([e9c39c8](https://github.com/triplecanopy/b-ber/commit/e9c39c8419500f21bf3ddc4fb466a46083737106))
- **validator:** add rootDir to tsconfig.build.json for TypeScript 6 compatibility ([7f3c0f7](https://github.com/triplecanopy/b-ber/commit/7f3c0f7ec6aa2c9fbccf5beaeb4ae5e660af24a2))

## [3.1.0](https://github.com/triplecanopy/b-ber/compare/v3.0.10...v3.1.0) (2025-05-26)

No user-facing changes.

## [3.0.10](https://github.com/triplecanopy/b-ber/compare/v3.0.9...v3.0.10) (2025-03-28)

### Features

- open external links in new windows ([403aad7](https://github.com/triplecanopy/b-ber/commit/403aad77f088eef263dbf1ed9730237d26c8d1e0))

### Bug fixes

- build script ([f4ff9f9](https://github.com/triplecanopy/b-ber/commit/f4ff9f9f52d5a72935976d70941520a20991c179))
- **reader-react:** updates external link behaviour ([f5dd21b](https://github.com/triplecanopy/b-ber/commit/f5dd21b5822c6a47847f862a532aeb6f9d18bb71))
- **reader-react:** updates external link behaviour ([51b675a](https://github.com/triplecanopy/b-ber/commit/51b675ab129daa1fdb98059e09e5ed5cd02cb578))

## [3.0.9](https://github.com/triplecanopy/b-ber/compare/v3.0.8...v3.0.9) (2024-09-19)

### Features

- memoize navigation header and footer ([24db1e6](https://github.com/triplecanopy/b-ber/commit/24db1e6bb491faae0d52c6dadc09d974a5a31cf5))
- update react v18 ([b6642a5](https://github.com/triplecanopy/b-ber/commit/b6642a50841814fcec9d10d0d2111c1673c80c44))

### Bug fixes

- **b-ber-reader-react:** updates deps array ([5688703](https://github.com/triplecanopy/b-ber/commit/5688703e7094984d601348fbd7a9ab80853b7b78))
- **lib:** pin yawn-yaml version ([d47a9aa](https://github.com/triplecanopy/b-ber/commit/d47a9aae74dec3e3225e363b2434c7abe0fcf21b))

## [3.0.8](https://github.com/triplecanopy/b-ber/compare/v3.0.7...v3.0.8) (2024-05-03)

### Bug fixes

- **lib:** pin yawn-yaml version ([6ac330a](https://github.com/triplecanopy/b-ber/commit/6ac330a47a17b9630f0a1acbab72c5f7578ce748))

## [3.0.7](https://github.com/triplecanopy/b-ber/compare/v3.0.6...v3.0.7) (2023-07-28)

### Features

- **b-ber-theme-serif:** updates provided themes for current b-ber version ([5cf0c7a](https://github.com/triplecanopy/b-ber/commit/5cf0c7a93fb148bc3d3435a17ceb1bb37559eef3))
- **reader-react:** adds max-height hook ([a43ae6b](https://github.com/triplecanopy/b-ber/commit/a43ae6bc9f17944f19f885927cbbf83737f82797))
- **reader-react:** updates iframe processing ([18ad625](https://github.com/triplecanopy/b-ber/commit/18ad625b4bc84e89252c204cdabecfdf64c8a34c))

### Bug fixes

- **b-ber-theme-serif:** adds missing variable ([a11110d](https://github.com/triplecanopy/b-ber/commit/a11110d948584b9bef9dfb114f38b264eeb61f3d))

## [3.0.6](https://github.com/triplecanopy/b-ber/compare/v3.0.5...v3.0.6) (2023-03-03)

### Features

- adds changelog ([b65e3f7](https://github.com/triplecanopy/b-ber/commit/b65e3f734dedad4049f1e84d45386b3fe4c38b03))

### Bug fixes

- fixes build scripts ([6f431a9](https://github.com/triplecanopy/b-ber/commit/6f431a905b9c11123a214381f587902c5e2980dd))

## [3.0.5](https://github.com/triplecanopy/b-ber/compare/v3.0.4...v3.0.5) (2022-11-30)

### Features

- adjusts responsive nav spacing ([a12910a](https://github.com/triplecanopy/b-ber/commit/a12910a73c4b63ebd598e18c9a3a336569c23215))
- media controls attribute follows spec ([099c619](https://github.com/triplecanopy/b-ber/commit/099c6195f91ec1395af8303a31048a8611544d30))

## [3.0.4](https://github.com/triplecanopy/b-ber/compare/v3.0.3...v3.0.4) (2022-10-17)

### Bug fixes

- firefox rounds index ([4c83bd8](https://github.com/triplecanopy/b-ber/commit/4c83bd82a505267f54f2998a3cec5cc623c0f253))

## [3.0.3](https://github.com/triplecanopy/b-ber/compare/v3.0.2...v3.0.3) (2022-10-17)

### Bug fixes

- adjust epub font size ([1ee5da8](https://github.com/triplecanopy/b-ber/commit/1ee5da83efb0aa7edb389686c5d7ed3809f7606f))
- updates deploy cache args ([8debd39](https://github.com/triplecanopy/b-ber/commit/8debd39af85ca1220ba7c470109065c4cf44aa0f))

## [3.0.2](https://github.com/triplecanopy/b-ber/compare/v3.0.1...v3.0.2) (2022-10-17)

No user-facing changes.

## [3.0.1](https://github.com/triplecanopy/b-ber/compare/v3.0.0...v3.0.1) (2022-10-17)

### Features

- adds project paths to module.paths ([c7d92b7](https://github.com/triplecanopy/b-ber/commit/c7d92b7dc91dee1651f3fba0bf5405ad80b759c2))
- adds to module.paths for themes ([20dedec](https://github.com/triplecanopy/b-ber/commit/20dedec3e9014d3aca2d82fe466d3b9d0764bf36))

## [3.0.0](https://github.com/triplecanopy/b-ber/compare/v2.0.0...v3.0.0) (2022-09-22)

### Features

- adds additional SCSS media queries ([223d4ed](https://github.com/triplecanopy/b-ber/commit/223d4edcd774620e7b0fdab463132186a966c860))
- adds min-aspect-ratio and viewport method ([8337e4b](https://github.com/triplecanopy/b-ber/commit/8337e4bf1efc77ef7749010a137e1a049423572f))
- adds publish script ([d3b07ae](https://github.com/triplecanopy/b-ber/commit/d3b07aef48416e87f458d3adf024fc9d9f471af8))
- disable style cache ([64546a3](https://github.com/triplecanopy/b-ber/commit/64546a3a3b3154b55e3deaab6e2309a9f0620daa))
- replaces axios with fetch; adds terser webpack plugin ([2f1922b](https://github.com/triplecanopy/b-ber/commit/2f1922b8cee282cd6ef61a4225d98b9ca146e6c7))
- updates responsive styles ([3951514](https://github.com/triplecanopy/b-ber/commit/395151479afc530aa4993ea76727cfd5df780b86))
- wip media queries ([1114aaf](https://github.com/triplecanopy/b-ber/commit/1114aaf96e0a6af1e650318cfe4df1f83ca3bc32))
- **reader-react:** adds responsive font sizing ([22e6961](https://github.com/triplecanopy/b-ber/commit/22e69611594926e1b35e1dd350546097aee7d2f4))
- **reader-react:** allow multiple context class names ([4612573](https://github.com/triplecanopy/b-ber/commit/4612573d48875a564133c949707f4cb2cc462da8))
- **reader-react:** refactor reader scss ([b084dda](https://github.com/triplecanopy/b-ber/commit/b084dda80c44d44e64df1a06d46a4f8acca2d769))
- **reader-react:** updates responsive font sizes ([0c03aec](https://github.com/triplecanopy/b-ber/commit/0c03aec2546f2e637000389adbafe7c90d433bba))
- **reader-react:** wip responsive updates ui ([8d0277f](https://github.com/triplecanopy/b-ber/commit/8d0277f6072eaae16a3c7bd2845a32f34ce09ec5))
- **reader-react:** wip updates media queries ([2f760f0](https://github.com/triplecanopy/b-ber/commit/2f760f0756f3c96c02df6fde32eefc5cadbe7c0c))
- **reader-react:** wip updates media queries ([442201c](https://github.com/triplecanopy/b-ber/commit/442201c51e9c01a8865324b115fa3dedd0e00c9a))
- **reader-react:** wip updates media queries ([6fa0b6e](https://github.com/triplecanopy/b-ber/commit/6fa0b6e436b27f64eacb2ebb456934214802972f))
- **reader-react:** wip updates media queries ([27d9214](https://github.com/triplecanopy/b-ber/commit/27d9214ea41fdc6d8c18a16e653927d2e5c2a75e))
- **theme-sans:** updates styles for media queries and mixins ([b2010fa](https://github.com/triplecanopy/b-ber/commit/b2010faf46c8348e0040a0d73f289816a547e20e))
- **theme-serif:** updates styles for media queries and mixins ([4c74964](https://github.com/triplecanopy/b-ber/commit/4c7496491e7f2ca31f6c9832f8db0e74255a216e))

### Bug fixes

- adds classname to button ([442b59b](https://github.com/triplecanopy/b-ber/commit/442b59bcebf18f240afe54714f400c231abd91c0))
- adjust vertical padding for scrolling layouts ([ff2a158](https://github.com/triplecanopy/b-ber/commit/ff2a158770dcc6a99d4cca881608248dfbf8b130))
- missing method ([1060608](https://github.com/triplecanopy/b-ber/commit/106060854559dba57b4d77b6a89eb38ebedca6e0))
- node support ([0b997f8](https://github.com/triplecanopy/b-ber/commit/0b997f81eca4c7d7dd0357891df03ce97c2dcb9d))
- un-scope caption class names ([c44d562](https://github.com/triplecanopy/b-ber/commit/c44d5622abb83e0fe5a0582c2d2c3fff43490f64))
- updates column css values for Chrome behaviour ([75bc577](https://github.com/triplecanopy/b-ber/commit/75bc577813157c42a126de295b560413ed9b4d46))
- updates media player styles ([f313eca](https://github.com/triplecanopy/b-ber/commit/f313ecafdffddd425fbac22f741a9c8d5b348754))
- updates tests ([f82afca](https://github.com/triplecanopy/b-ber/commit/f82afca8bb72bd779dbd392d595e11cdd86c4d0a))
- **theme-serif:** rename conflicting script name ([9611984](https://github.com/triplecanopy/b-ber/commit/96119844fc89c6ae84580175d34392ab8c6972e1))

## [2.0.0](https://github.com/triplecanopy/b-ber/compare/v1.2.16...v2.0.0) (2022-09-21)

### Features

- adds conventional commits ([2b147a2](https://github.com/triplecanopy/b-ber/commit/2b147a2ce64b4283c9b82c9ee4054305aba9c6ce))
- adds support for pagination on scrolling layouts ([e04d2b4](https://github.com/triplecanopy/b-ber/commit/e04d2b4bfe7d4553e6c2fc90128ae4ae91715d4d))
- export additional type information ([544eeb7](https://github.com/triplecanopy/b-ber/commit/544eeb7d6b0fe079abd5afd266ada217724f5ec1))
- replaces axios with fetch; adds terser webpack plugin ([33eb968](https://github.com/triplecanopy/b-ber/commit/33eb968dde5c1e5c1ef8e6ed68834b8fb1d5540b))
- updates browserlist defaults ([6b6bb5f](https://github.com/triplecanopy/b-ber/commit/6b6bb5f47c6cc4eafd949abc57ab67041fde1ab9))
- updates caption class names ([b97a5c4](https://github.com/triplecanopy/b-ber/commit/b97a5c426dac07c728505f005199817d95e1d8d6))
- updates dependencies and optimize bundle size ([6405dfd](https://github.com/triplecanopy/b-ber/commit/6405dfd98de3dbe183f609656900426c5d54a084))
- updates dependencies at root ([1d22056](https://github.com/triplecanopy/b-ber/commit/1d22056b18a72c7ff9e228930ec14fb623185c14))
- updates webpack ([71d7e96](https://github.com/triplecanopy/b-ber/commit/71d7e9669bcea7b82ef99758b1009219a16cfcac))
- wip scope CSS ([4d7242b](https://github.com/triplecanopy/b-ber/commit/4d7242b3fbee79c4913c2f09b155cabca124cb7d))
- **cli:** adds configuration options to build command ([b2fdc97](https://github.com/triplecanopy/b-ber/commit/b2fdc9731696088030fca0cb8e6ceaa69338ed14))
- **cli:** adds help text for base_url option ([562dca6](https://github.com/triplecanopy/b-ber/commit/562dca642191ddfb6df0b9bf0426338125438630))
- **cli:** adds support for config file flag for bber build ([e7d3e3d](https://github.com/triplecanopy/b-ber/commit/e7d3e3df3e8791944b2be202edd928217793c1d8))
- **lib:** handle url errors ([9866626](https://github.com/triplecanopy/b-ber/commit/9866626aedfa1c5c08c279f147636c1973178b06))
- **reader-react:** accepts style and className props ([2c97558](https://github.com/triplecanopy/b-ber/commit/2c9755817cf4c1fab6aa81d86ec61aff0a8ac3bc))
- **reader-react:** adds configurable query parameters ([49c23ef](https://github.com/triplecanopy/b-ber/commit/49c23ef079e76f36e3716189ef9e6cec84b3f429))
- **reader-react:** adds development env ([d71654b](https://github.com/triplecanopy/b-ber/commit/d71654bf6b31d532515a419ced0c21f6dcc4f079))
- **reader-react:** adds disableBodyStyles prop ([dcca018](https://github.com/triplecanopy/b-ber/commit/dcca01835e0fdfb14418de9b344a8cd0f12e675f))
- **reader-react:** adds fonts ([e78255a](https://github.com/triplecanopy/b-ber/commit/e78255a96cb3ac099e9b1a236cde9e254e70e293))
- **reader-react:** adds props for navigation components ([7d5cd02](https://github.com/triplecanopy/b-ber/commit/7d5cd0240114a1379bbd859e57e46cdcdd6a98fa))
- **reader-react:** adds provisional context__scroll class name ([72b94e6](https://github.com/triplecanopy/b-ber/commit/72b94e6327f87b10060e8ce4342e146ad831d588))
- **reader-react:** adds React 17 support ([57a4ee6](https://github.com/triplecanopy/b-ber/commit/57a4ee6f38dc94abe44b785e0bca505859f04b66))
- **reader-react:** disable css cache ([b3ae07b](https://github.com/triplecanopy/b-ber/commit/b3ae07bbd734c38412891b1587c6d05e1057d874))
- **reader-react:** do not overwrite query string params ([ea0af4c](https://github.com/triplecanopy/b-ber/commit/ea0af4c9046b0498b7a36c97be82f3825cd05ab6))
- **reader-react:** ensure currentSpineItemIndex is a number ([d970854](https://github.com/triplecanopy/b-ber/commit/d970854461f12ab332ea8541ed99c5c3a56e3275))
- **reader-react:** layout and sidebar props are unions ([ff99b23](https://github.com/triplecanopy/b-ber/commit/ff99b23185b94316fc96251b2d580a00a2649ed5))
- **reader-react:** load options from books.json ([f81c7a9](https://github.com/triplecanopy/b-ber/commit/f81c7a90944b03e5d9a00eaeb70d6fc3b573fb35))
- **reader-react:** moves user-interface to redux; breaks up Reader methods ([4bc7b58](https://github.com/triplecanopy/b-ber/commit/4bc7b58856b720094e2ccabf8f07674085d972e2))
- **reader-react:** namespace elements ([6c3b29b](https://github.com/triplecanopy/b-ber/commit/6c3b29b6127c7aaecad7ff038b6d67d2cba7898f))
- **reader-react:** preserve query string parameters ([358d75c](https://github.com/triplecanopy/b-ber/commit/358d75ce1769c96a7e8a9334ac80abb33aa9c989))
- **reader-react:** refactor query param handling ([527d8e7](https://github.com/triplecanopy/b-ber/commit/527d8e79f950d695509b03743e7a1c0d6bd66edf))
- **reader-react:** renames queryParams prop to searchParams ([12369ba](https://github.com/triplecanopy/b-ber/commit/12369ba9951ece4364ace332b35d41631113eb05))
- **reader-react:** simplifies methods passed into footer ([2abb3eb](https://github.com/triplecanopy/b-ber/commit/2abb3eb641176ecb847ae732d5a7a948f9894f45))
- **reader-react:** updates fonts and icons ([1bfdf12](https://github.com/triplecanopy/b-ber/commit/1bfdf1246a2e43103ae21e40423771db30fe1644))
- **reader-react:** updates reader ui styles ([32cf1cc](https://github.com/triplecanopy/b-ber/commit/32cf1cc78364421aece54048d94ae73dcb5c3681))
- **reader-react:** wip responsive updates ui ([5950ab7](https://github.com/triplecanopy/b-ber/commit/5950ab7c38142e81d37e780465dbbc7567f02233))
- **reader-react:** wip responsive updates ui ([d4d8788](https://github.com/triplecanopy/b-ber/commit/d4d87889eb6f5003d5a8a9f9b24849a388e735af))
- **reader-react:** wip responsive updates ui ([a7ae7a8](https://github.com/triplecanopy/b-ber/commit/a7ae7a80260de81170caca560b5a4b492ca11366))
- **reader-react:** wip scope CSS ([0338eac](https://github.com/triplecanopy/b-ber/commit/0338eac5a157b946eb005ce381a0f66de9165edf))
- **reader-react:** wip scope CSS ([1b23c23](https://github.com/triplecanopy/b-ber/commit/1b23c23f0031a23f3bd955f52915c4d419ac775f))
- **reader-react:** wip updates ui ([ff62296](https://github.com/triplecanopy/b-ber/commit/ff6229688426774560e2ed97f87af2373ce3c587))
- **reader-react:** wip updates ui ([560940c](https://github.com/triplecanopy/b-ber/commit/560940c2e15aae4b24144d1e725091f0a8ec5251))
- **reader-react:** wip updates ui ([31ac38c](https://github.com/triplecanopy/b-ber/commit/31ac38ceceac05793319700ba47278060ae7598a))
- **reader-react:** wip updates ui ([d1339ba](https://github.com/triplecanopy/b-ber/commit/d1339baa4605fcbd2f675f2ec30e68a4aba72e3d))
- **reader-react:** wip updates ui ([6428da2](https://github.com/triplecanopy/b-ber/commit/6428da27f765e2f8d56b5dded3a704c6543d7285))

### Bug fixes

- adds classname to button ([fd6ec2d](https://github.com/triplecanopy/b-ber/commit/fd6ec2d17700007ee170139645855f8452e9c694))
- adjust spread calculations for font size ([8c72aa4](https://github.com/triplecanopy/b-ber/commit/8c72aa4290a395d84aaf35884b0b6b2614cedbb4))
- disables linting from root ([ec8d0c9](https://github.com/triplecanopy/b-ber/commit/ec8d0c9030b731db2ec1545ca6108037d0b4a457))
- node support ([19b4dfa](https://github.com/triplecanopy/b-ber/commit/19b4dfac883525d6b6e44b7e41577c2942bdf0fe))
- un-scope caption class names ([06ba90c](https://github.com/triplecanopy/b-ber/commit/06ba90cdb0f5847e691eab3e9963079f3a861a89))
- updates link behaviour for remote hosting ([2c9bef6](https://github.com/triplecanopy/b-ber/commit/2c9bef61a8d8e29580f6576b651916910ca39cec))
- updates media player styles ([dc177db](https://github.com/triplecanopy/b-ber/commit/dc177db65a5f5d6d50fd7e00198ea4d9974733eb))
- **react-reader:** remove inline spread css declaration to prevent whitespace at the top of projects ([d46c087](https://github.com/triplecanopy/b-ber/commit/d46c08797de554f0faf90c3c02300a9079fbb5e6))
- **reader-react:** fix query param updates ([51bd8a8](https://github.com/triplecanopy/b-ber/commit/51bd8a894e97b78603602b891f92a35091e4371a))
- **reader-react:** fixes location type ([1797ec1](https://github.com/triplecanopy/b-ber/commit/1797ec1f1c6ebd6848fe94b4b5a97bbedccab87a))
- **reader-react:** fixes prop definitions ([361adf2](https://github.com/triplecanopy/b-ber/commit/361adf209167d52071ae20cbe3eaac70de36f129))
- **reader-react:** load api/book.json from manifestURL ([b110213](https://github.com/triplecanopy/b-ber/commit/b1102132503c1a778d5346877876b7b544a707a2))
- **reader-react:** update spinner position ([1747ec6](https://github.com/triplecanopy/b-ber/commit/1747ec6936caa1716ca9327c17c963710addb302))
- **reader-react:** updates tests ([34bcaae](https://github.com/triplecanopy/b-ber/commit/34bcaae05834f912e04686cc099a0f73a89443f5))
- **reader-react:** updates types ([a5d080b](https://github.com/triplecanopy/b-ber/commit/a5d080b3073287af6ebe254102bb9d175e3ad2ca))
- **reader-react:** updates webpack config ([93ff305](https://github.com/triplecanopy/b-ber/commit/93ff305d3025175e4f9bb3d7731513e33bb43fc5))
- **reader-react:** use callback when setting opf state ([b278fc0](https://github.com/triplecanopy/b-ber/commit/b278fc0f811e19a889c1ed496b4cf9b10a2d6dbd))

## [1.2.16](https://github.com/triplecanopy/b-ber/compare/v1.2.15...v1.2.16) (2022-04-07)

No user-facing changes.

## [1.2.15](https://github.com/triplecanopy/b-ber/compare/v1.2.14...v1.2.15) (2022-04-04)

No user-facing changes.

## [1.2.14](https://github.com/triplecanopy/b-ber/compare/v1.2.13...v1.2.14) (2022-04-02)

No user-facing changes.

## [1.2.13](https://github.com/triplecanopy/b-ber/compare/v1.2.12...v1.2.13) (2022-03-11)

No user-facing changes.

## [1.2.12](https://github.com/triplecanopy/b-ber/compare/v1.2.11...v1.2.12) (2022-02-24)

No user-facing changes.

## [1.2.11](https://github.com/triplecanopy/b-ber/compare/v1.2.10...v1.2.11) (2022-01-21)

No user-facing changes.

## [1.2.10](https://github.com/triplecanopy/b-ber/compare/v1.2.9...v1.2.10) (2021-12-22)

No user-facing changes.

## [1.2.9](https://github.com/triplecanopy/b-ber/compare/v1.2.8...v1.2.9) (2021-07-22)

No user-facing changes.

## [1.2.8](https://github.com/triplecanopy/b-ber/compare/v1.2.7...v1.2.8) (2021-06-17)

No user-facing changes.

## [1.2.7](https://github.com/triplecanopy/b-ber/compare/v1.2.6...v1.2.7) (2021-06-08)

No user-facing changes.

## [1.2.6](https://github.com/triplecanopy/b-ber/compare/v1.2.5...v1.2.6) (2021-06-04)

No user-facing changes.

## [1.2.5](https://github.com/triplecanopy/b-ber/compare/v1.2.4...v1.2.5) (2021-06-04)

No user-facing changes.

## [1.2.4](https://github.com/triplecanopy/b-ber/compare/v1.2.3...v1.2.4) (2021-06-01)

No user-facing changes.

## [1.2.3](https://github.com/triplecanopy/b-ber/compare/v1.2.2...v1.2.3) (2021-05-25)

No user-facing changes.

## [1.2.2](https://github.com/triplecanopy/b-ber/compare/v1.2.1...v1.2.2) (2021-04-24)

No user-facing changes.

## [1.2.1](https://github.com/triplecanopy/b-ber/compare/v1.2.0...v1.2.1) (2021-04-22)

No user-facing changes.

## [1.2.0](https://github.com/triplecanopy/b-ber/compare/v1.1.16...v1.2.0) (2021-04-22)

No user-facing changes.

## [1.1.16](https://github.com/triplecanopy/b-ber/compare/v1.1.15...v1.1.16) (2021-04-22)

No user-facing changes.

## [1.1.15](https://github.com/triplecanopy/b-ber/compare/v1.1.14...v1.1.15) (2021-03-15)

No user-facing changes.

## [1.1.14](https://github.com/triplecanopy/b-ber/compare/v1.1.13...v1.1.14) (2021-02-21)

No user-facing changes.

## [1.1.13](https://github.com/triplecanopy/b-ber/compare/v1.1.12...v1.1.13) (2021-01-21)

No user-facing changes.

## [1.1.12](https://github.com/triplecanopy/b-ber/compare/v1.1.11...v1.1.12) (2020-10-28)

No user-facing changes.

## [1.1.11](https://github.com/triplecanopy/b-ber/compare/v1.1.10...v1.1.11) (2020-09-08)

No user-facing changes.

## [1.1.10](https://github.com/triplecanopy/b-ber/compare/v1.1.9...v1.1.10) (2020-08-05)

No user-facing changes.

## [1.1.9](https://github.com/triplecanopy/b-ber/compare/v1.1.8...v1.1.9) (2020-07-17)

No user-facing changes.

## [1.1.8](https://github.com/triplecanopy/b-ber/compare/v1.1.7...v1.1.8) (2020-07-15)

No user-facing changes.

## [1.1.7](https://github.com/triplecanopy/b-ber/compare/v1.1.6...v1.1.7) (2020-05-28)

No user-facing changes.

## [1.1.6](https://github.com/triplecanopy/b-ber/compare/v1.1.5...v1.1.6) (2020-05-19)

No user-facing changes.

## [1.1.5](https://github.com/triplecanopy/b-ber/compare/v1.1.4...v1.1.5) (2020-05-07)

No user-facing changes.

## [1.1.4](https://github.com/triplecanopy/b-ber/compare/v1.1.3...v1.1.4) (2020-05-04)

No user-facing changes.

## [1.1.3](https://github.com/triplecanopy/b-ber/compare/v1.1.2...v1.1.3) (2020-05-01)

No user-facing changes.

## [1.1.2](https://github.com/triplecanopy/b-ber/compare/v1.1.1...v1.1.2) (2020-04-30)

No user-facing changes.

## [1.1.1](https://github.com/triplecanopy/b-ber/compare/v1.1.0...v1.1.1) (2020-04-29)

No user-facing changes.

## [1.1.0](https://github.com/triplecanopy/b-ber/compare/v1.0.23...v1.1.0) (2020-04-29)

No user-facing changes.

## [1.0.23](https://github.com/triplecanopy/b-ber/compare/v1.0.22...v1.0.23) (2020-03-11)

No user-facing changes.

## [1.0.22](https://github.com/triplecanopy/b-ber/compare/v1.0.21...v1.0.22) (2020-03-05)

No user-facing changes.

## [1.0.21](https://github.com/triplecanopy/b-ber/compare/v1.0.20...v1.0.21) (2020-03-05)

No user-facing changes.

## [1.0.20](https://github.com/triplecanopy/b-ber/compare/v1.0.19...v1.0.20) (2020-03-05)

No user-facing changes.

## [1.0.19](https://github.com/triplecanopy/b-ber/compare/v1.0.18...v1.0.19) (2020-01-31)

No user-facing changes.

## [1.0.18](https://github.com/triplecanopy/b-ber/compare/v1.0.17...v1.0.18) (2020-01-31)

No user-facing changes.

## [1.0.17](https://github.com/triplecanopy/b-ber/compare/v1.0.16...v1.0.17) (2020-01-09)

No user-facing changes.

## [1.0.16](https://github.com/triplecanopy/b-ber/compare/v1.0.15...v1.0.16) (2020-01-08)

No user-facing changes.

## [1.0.15](https://github.com/triplecanopy/b-ber/compare/v1.0.14...v1.0.15) (2020-01-08)

No user-facing changes.

## [1.0.14](https://github.com/triplecanopy/b-ber/compare/v1.0.13...v1.0.14) (2020-01-08)

No user-facing changes.

## [1.0.13](https://github.com/triplecanopy/b-ber/compare/v1.0.12...v1.0.13) (2020-01-08)

No user-facing changes.

## [1.0.12](https://github.com/triplecanopy/b-ber/compare/v1.0.11...v1.0.12) (2019-12-13)

No user-facing changes.

## [1.0.11](https://github.com/triplecanopy/b-ber/compare/v1.0.10...v1.0.11) (2019-12-13)

No user-facing changes.

## [1.0.10](https://github.com/triplecanopy/b-ber/compare/v1.0.9...v1.0.10) (2019-11-27)

No user-facing changes.

## [1.0.9](https://github.com/triplecanopy/b-ber/compare/v1.0.8...v1.0.9) (2019-11-07)

No user-facing changes.

## [1.0.8](https://github.com/triplecanopy/b-ber/compare/v1.0.7...v1.0.8) (2019-10-30)

No user-facing changes.

## [1.0.7](https://github.com/triplecanopy/b-ber/compare/v1.0.6...v1.0.7) (2019-10-23)

No user-facing changes.

## [1.0.6](https://github.com/triplecanopy/b-ber/compare/v1.0.5...v1.0.6) (2019-10-23)

No user-facing changes.

## [1.0.5](https://github.com/triplecanopy/b-ber/compare/v1.0.4...v1.0.5) (2019-09-26)

No user-facing changes.

## [1.0.4](https://github.com/triplecanopy/b-ber/compare/v1.0.3...v1.0.4) (2019-09-20)

No user-facing changes.

## [1.0.3](https://github.com/triplecanopy/b-ber/compare/v1.0.2...v1.0.3) (2019-09-11)

No user-facing changes.

## [1.0.2](https://github.com/triplecanopy/b-ber/compare/v1.0.1...v1.0.2) (2019-09-11)

No user-facing changes.

## [1.0.1](https://github.com/triplecanopy/b-ber/compare/v1.0.0...v1.0.1) (2019-08-13)

No user-facing changes.

## [1.0.0](https://github.com/triplecanopy/b-ber/compare/v0.1.9...v1.0.0) (2019-08-13)

No user-facing changes.

## [0.1.9](https://github.com/triplecanopy/b-ber/compare/v0.1.8...v0.1.9) (2019-08-01)

No user-facing changes.

## [0.1.8](https://github.com/triplecanopy/b-ber/compare/v0.1.7...v0.1.8) (2019-08-01)

No user-facing changes.

## [0.1.7](https://github.com/triplecanopy/b-ber/compare/v0.1.6...v0.1.7) (2019-07-16)

No user-facing changes.

## 0.1.6 (2019-06-17)

No user-facing changes.
