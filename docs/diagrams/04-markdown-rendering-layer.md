# Markdown Rendering Layer

How `b-ber-markdown` parses extended Markdown into a tree and renders it as
EPUB-compatible XHTML. Until 5.0 this was 22 packages (`grammar-*`,
`parser-*`, `shapes-directives` and `markdown-renderer`); TASK-179 made them
one, with the old packages as directories under `src/`.

## Package composition

```mermaid
graph TD
    subgraph PKG["b-ber-markdown"]
        subgraph PARSE_HALF["The parse (src/parser.ts): what /parse loads"]
            MDIT["markdown-it"]
            RULES["directives/rules.ts\nblock rule · structure pass · tree"]
            CLAIMS["grammars/*/claim.ts\nsingle-line claims: figure, audio-video,\nvimeo, iframe, logo"]
            ATTR["grammars/attributes\nattribute parsing"]
            FM["grammars/frontmatter\nguide items, metadata"]
            P_FN["parsers/footnotes\nfootnote rules, Counter"]
            P_GAL["parsers/gallery\ngallery items"]
            SHAPES["shapes\ndirective names and attributes"]
            MDIT --> RULES & FM & P_FN
            RULES --> CLAIMS & P_GAL & SHAPES
            P_GAL --> ATTR
        end

        subgraph RENDER_HALF["The render (src/index.ts): MarkdownRenderer"]
            TREE_R["directives/render.ts\ntreeRender: renders from the tree"]
            XHTML["xhtml.ts\nh() and serialize"]
            GRAMS["grammars/*\nsection · pullquote · dialogue · gallery\nspread · image · audio-video · vimeo\niframe · logo · media · footnotes"]
            TREE_R --> XHTML & GRAMS
        end

        RENDER_HALF -->|"useParse, then treeRender"| PARSE_HALF
    end

    subgraph FOUNDATION["Other packages"]
        lib["b-ber-lib\nDocumentEnv · node and render types"]
        log["b-ber-logger"]
        tpl["b-ber-templates\nfigure markup"]
    end

    PARSE_HALF --> lib & log
    GRAMS --> lib & log & tpl
    VAL["b-ber-validator\n(bber check)"] -->|"/parse"| PARSE_HALF
    TASKS["b-ber-tasks\n(render task)"] -->|"renderDocument"| RENDER_HALF
```

## A document, from source to XHTML

```mermaid
flowchart LR
    MD["::: chapter:ch-01\n\nContent.\n\n::: exit:ch-01"] --> RULE

    subgraph PARSE["parse"]
        RULE["block rule\ndirective_open … directive_close\n(a real pair, closed at its exit)"]
        STRUCT["structure pass\ndiagnostics, node on each token"]
        LIFT["liftTree\nenv.tree"]
        RULE --> STRUCT --> LIFT
    end

    subgraph RENDER["render (treeRender)"]
        BLOCK["section grammar's render\ncalled at the opener"]
        KIDS["children: markdown-it's rules"]
        BUILD["the block, built whole\nfrom its children"]
        BLOCK --> KIDS --> BUILD
    end

    LIFT --> BLOCK
    BUILD --> OUT["serialize → XHTML"]
```

## Per-document state

Nothing in the package reads global build state (TASK-177; b-ber-lib's
`State` was deleted in TASK-173). Each render's env carries
b-ber-lib's `DocumentEnv`: `env.document` (what the build tells the
grammars, read only: the file, the target, images, media, footnote
numbering) and `env.result` (what the document collects: figures,
footnotes, guide items, front matter, remote assets). Diagnostics go to
`env.diagnostics`.

## See also

- [Architecture overview](01-architecture-overview.md) — data flow from source to output
- [Package dependency graph](02-package-dependencies.md) — full internal dep map
- [Build pipeline](03-build-pipeline.md) — step ordering and data flow
- [Reader React](05-reader-react.md) — browser reader component tree
- [Tooling matrix](06-tooling-matrix.md) — versions and build tooling per package
- [External dependencies](07-external-dependencies.md) — version audit and staleness flags
- [Package page: b-ber-markdown](pkg/b-ber-markdown.md)
- [Diagram index](README.md)
