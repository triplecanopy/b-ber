# `@canopycanopycanopy/b-ber-lib`

`b-ber-lib` is the shared utility library used across the b-ber build pipeline. It provides the build's context (`loadProject`, `createBuildContext`: the project, the target, the resolved config and the collections a build's tasks fill), `ConfigSchema` (config.yml's keys and layering), `Spine` and `SpineItem` (ordered content navigation built from the navigation file config.yml names, `toc.yml` by default), `Theme` (SCSS theme loading), and a set of lower-level helpers for URL normalisation, HTML serialisation, YAML I/O, EPUB manifest properties, and Calibre ebook conversion. Virtually every other b-ber package depends on this package.

## Key exports

| Export                   | Purpose                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| `loadProject`, `createBuildContext` | Read a project once, and make one build of one target from it: the context every task is passed |
| `Config`                 | Constructs project config by deep-merging `config.yml` over defaults                                   |
| `Spine` / `SpineItem`    | Reads a target's navigation file (`toc.yml` by default); produces nested and flattened page-flow       |
| `YamlAdaptor`            | Loads and queries YAML files; supports comment-preserving write-back via yawn-yaml                     |
| `Html` / `HtmlToXml`     | Helpers for serialising and converting HTML to XHTML                                                   |
| `Url`                    | URL normalisation utilities                                                                            |
| `Theme`                  | Resolves and loads built-in or user-defined SCSS themes                                                |
| `Template`               | Wraps rendered body content in the XHTML page template                                                 |
| `ManifestItemProperties` | Derives EPUB manifest `properties` attributes from content                                             |
| `GuideItem`              | Represents an EPUB guide reference entry                                                               |
| `EbookConvert`           | Shell wrapper for the Calibre `ebook-convert` binary                                                   |
| `utils`                  | Miscellaneous low-level helpers                                                                        |

## Dev

```bash
npm test      # jest
npm run build
```
