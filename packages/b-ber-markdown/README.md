# `@canopycanopycanopy/b-ber-markdown`

Markdown and b-ber's directives: the parse, the grammars and the XHTML
render. `b-ber-markdown` configures a `markdown-it` instance with b-ber's
directive rule and the grammars (section, pullquote, dialogue, gallery,
spread, figure, audio and video, Vimeo, iframe, logo, media, footnotes,
front matter), parses a document into a tree and renders it as XHTML.

Since 5.0 it replaces 22 packages, now deprecated: `b-ber-markdown-renderer`,
the `b-ber-grammar-*` and `b-ber-parser-*` packages, and
`b-ber-shapes-directives`.

## Entry points

| Import                                           | Purpose                                                                                       |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `@canopycanopycanopy/b-ber-markdown` (default)   | The `markdownRenderer` singleton; `renderDocument(document, source)` returns a document's XHTML and what it collected |
| `@canopycanopycanopy/b-ber-markdown` (named)     | `MarkdownRenderer`, `createFootnoteNumbering`, and the `RenderEnv` and `RenderedDocument` types |
| `@canopycanopycanopy/b-ber-markdown/parse`       | `parse(source, file)`: the build's parse without the render, returning the diagnostics and the tree; `locate` and the diagnostic types. Loads no render code |

## Dev

```bash
npm test      # jest
npm run build
```
