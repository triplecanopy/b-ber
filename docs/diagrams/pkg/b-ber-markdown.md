# b-ber-markdown

Markdown and b-ber's directives: the parse, the grammars and the XHTML
render. It is what were 22 packages before 5.0 (TASK-179):
`b-ber-markdown-renderer`, the 15 `b-ber-grammar-*` packages, the 5
`b-ber-parser-*` packages and `b-ber-shapes-directives`.

**Last updated:** 2026-12-13

## Entry points

```mermaid
graph LR
    subgraph PKG["@canopycanopycanopy/b-ber-markdown"]
        main["main (dist/index.js)\nmarkdownRenderer, MarkdownRenderer,\ncreateFootnoteNumbering"]
        parse["/parse (dist/parse.js)\nparse, locate, diagnostic types"]
        dirs["dist/directives\nthe directive plugin and tree"]
    end

    tasks["b-ber-tasks"] --> main
    val["b-ber-validator"] --> parse
    main --> lib["b-ber-lib"] & log["b-ber-logger"] & tpl["b-ber-templates"]
    parse --> lib & log
```

`/parse` loads none of the render half: no grammar's render, no XHTML
builder or tree render, no b-ber-templates, no highlight.js. A test
(`__tests__/parse-entry.test.js`) fails if it does.

See [04-markdown-rendering-layer.md](../04-markdown-rendering-layer.md) for
the parse and render composition.

## Tooling

| Concern | Value |
| ------- | ----- |
| Source language | TypeScript |
| Build | tsdown, CJS, three entries (`src/index.ts`, `src/parse.ts`, `src/directives/index.ts`) |
| Main entry | `dist/index.js`; `/parse` through the root `parse.js` shim |
| Test runner | Jest, `@swc/jest` |

## Source structure

```
src/
  index.ts        — MarkdownRenderer: the parse plus the tree render
  parse.ts        — the /parse entry
  parser.ts       — the parse's setup, shared by both
  env.ts          — the env's defaults
  xhtml.ts        — h() and serialize
  legacy-host.ts  — the build's two directive errors
  directives/     — block rule, structure pass, tree, tree render
  grammars/<name> — was b-ber-grammar-<name>
  parsers/<name>  — was b-ber-parser-<name>
  shapes/         — was b-ber-shapes-directives
```

## External dependencies

| Package | Notes |
| ------- | ----- |
| `markdown-it` | The tokenizer; the parse uses its block-parser internals (`StateBlock`, `md.block.tokenize`) |
| `markdown-it-front-matter` | Front matter; its rule is wrapped to hand the callback the parse's env |
| `highlight.js` | Fenced code, render only |
| `fs-extra`, `mime-types`, `lodash` | Grammars and parsers |

## See also

- [Markdown rendering layer](../04-markdown-rendering-layer.md) — the parse and the render
- [Build pipeline](../03-build-pipeline.md) — where rendering fits in the step sequence
- [Package dependency graph](../02-package-dependencies.md) — full dep map
- [Diagram index](../README.md)
