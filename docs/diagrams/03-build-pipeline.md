# Build Pipeline

The ordered task sequence executed for each output format (b-ber-tasks'
`src/targets.ts`). Steps run in turn. Each takes the target's `BuildContext`
(b-ber-lib) and what earlier steps returned, and returns what later steps
need. There is no shared global state: b-ber-lib's `State` singleton was
deleted in TASK-173.

## Shared base sequence (all formats)

```mermaid
flowchart LR
    CLEAN["clean\nclear dist/"] --> CONTAINER
    CONTAINER["container\ncreate EPUB dir\nstructure"] --> COVER
    COVER["cover\ngenerate cover\nimage"] --> SASS
    SASS["sass\ncompile SCSS\n→ CSS"] --> COPY
    COPY["copy\nassets + fonts\nto dist/"] --> SCRIPTS
    SCRIPTS["scripts\ncopy JS\nto dist/"] --> RENDER
    RENDER["render\nMarkdown → XHTML\n(b-ber-markdown)"] --> LOI
    LOI["loi\nlist of\nillustrations"] --> FOOTNOTES
    FOOTNOTES["footnotes\ncollect + write\nnotes.xhtml"] --> INJECT
    INJECT["inject\npatch xhtml\n(nav, ncx refs)"] --> OPF
    OPF["opf\nwrite OPF manifest\n+ NCX spine\n(b-ber-templates)"] --> FMT
    FMT["format\ntask ↓"]
```

## Format-specific tail tasks

```mermaid
flowchart TD
    OPF["opf (shared base ends here)"]

    OPF --> EPUB["epub\nzip dist/ → .epub\n(epub-zipper)"]
    OPF --> MOBI["mobiCSS\npatch CSS\nfor Kindle\n↓\nmobi\nrun Calibre ebook-convert"]
    OPF --> PDF["pdf\nrun wkhtmltopdf\n→ .pdf"]
    OPF --> WEB["web\ncopy + patch\nfor static site"]
    OPF --> XMLF["xml\nInDesign XML\nexport"]
    OPF --> READER["reader\nbuild legacy\nb-ber-reader bundle"]
    OPF --> SAMPLE["sample\nslice of epub\nfor preview"]
```

## Data flow through the render step

```mermaid
flowchart TD
    subgraph RENDER["render step"]
        FILES["glob .md files\nfrom _project/"]
        FILES --> |"one file at a time"| MDR

        subgraph MDR["b-ber-markdown"]
            MDIT["markdown-it instance\n+ the parse's rules (parser.ts)"]
            MDIT --> PARS["directive rule, footnotes,\nfront matter, gallery items\n::: chapter:ch-01\n::: exit:ch-01"]
            PARS --> TREE["tree"]
            TREE --> GRAM["src/grammars/*\nbuild each directive"]
            GRAM --> XHTML["rendered XHTML string"]
        end

        XHTML --> WRITE["write .xhtml\nto dist/OPS/"]
        WRITE --> STATE["return figures, footnotes,\nguide, remote assets;\nfront matter into ctx's spine"]
    end

    STATE --> LOI_STEP["loi step\nwrites the figure pages\nfrom render's figures"]
    STATE --> FN_STEP["footnotes step\nwrites notes.xhtml\nfrom render's footnotes"]
    STATE --> OPF_STEP["opf step\nreads the spine, toc,\nguide, figure pages"]
```

## External tool dependencies

| Step | External dependency          | Required for    |
| ---- | ---------------------------- | --------------- |
| mobi | Calibre `ebook-convert`      | Mobi/KF8 output |
| pdf  | `wkhtmltopdf`                | PDF output      |
| sass | (none — uses `sass` npm pkg) | —               |
| epub | `epub-zipper` npm pkg        | EPUB packaging  |

## See also

- [Architecture overview](01-architecture-overview.md) — data flow from source to output
- [Package dependency graph](02-package-dependencies.md) — full internal dep map
- [Markdown rendering layer](04-markdown-rendering-layer.md) — the parse and the render
- [Reader React](05-reader-react.md) — browser reader component tree
- [Tooling matrix](06-tooling-matrix.md) — versions and build tooling per package
- [External dependencies](07-external-dependencies.md) — version audit and staleness flags
- [Diagram index](README.md)
