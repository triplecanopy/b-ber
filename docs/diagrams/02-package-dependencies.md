# Package Dependency Graph

All internal (`@canopycanopycanopy/*`) dependencies. Arrows point from
dependent to dependency. Packages with no internal deps are leaf nodes.

External dependencies (lodash, markdown-it, fs-extra, etc.) are omitted.

```mermaid
graph LR
    subgraph ENTRY["Entry / orchestration"]
        cli["b-ber-cli"]
        tasks["b-ber-tasks"]
    end

    subgraph RENDERING["Markdown and directives"]
        md["b-ber-markdown\n(grammars, parsers, shapes,\nrenderer; /parse entry)"]
    end

    subgraph CORE["Core library"]
        lib["b-ber-lib"]
        tpl["b-ber-templates"]
        val["b-ber-validator"]
    end

    subgraph FOUNDATION["Foundation (leaf nodes — no internal deps)"]
        log["b-ber-logger"]
        shapes-dc["shapes-dublin-core"]
        theme-serif["theme-serif"]
        theme-sans["theme-sans"]
        res["b-ber-resources"]
        reader["b-ber-reader\n(legacy)"]
        reader-react["b-ber-reader-react"]
    end

    %% Entry / orchestration
    cli --> tasks & lib & log & tpl
    tasks --> lib & log & md & reader & res & tpl & val

    %% Markdown and directives. Until 5.0 these were 22 packages
    %% (grammar-*, parser-*, shapes-directives, markdown-renderer), TASK-179
    md --> lib & log & tpl

    %% Core library
    lib --> log & shapes-dc & theme-serif & theme-sans
    tpl --> lib & log
    val -->|"/parse only"| md

    %% Theme
    theme-sans --> theme-serif
```

## Dependency layers (bottom-up)

| Layer                  | Packages                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 0 — leaf               | logger, shapes-dublin-core, theme-serif, theme-sans, resources, reader, reader-react                                                 |
| 1 — core lib           | b-ber-lib (→ logger, shapes, themes), b-ber-templates (→ lib, logger)                                                                |
| 2 — markdown           | b-ber-markdown (→ lib, logger, templates): the grammars, parsers and directive shapes, which were 22 packages before 5.0 (TASK-179) |
| 3 — validator          | b-ber-validator (→ b-ber-markdown's `/parse` entry only)                                                                             |
| 4 — pipeline           | b-ber-tasks (→ markdown, lib, logger, templates, validator, resources, reader)                                                       |
| 5 — entry              | b-ber-cli (→ tasks, lib, logger, templates)                                                                                          |

## See also

- [Architecture overview](01-architecture-overview.md) — data flow from source to output
- [Build pipeline](03-build-pipeline.md) — step ordering and State flow
- [Markdown rendering layer](04-markdown-rendering-layer.md) — the parse and the render
- [Reader React](05-reader-react.md) — browser reader component tree
- [Tooling matrix](06-tooling-matrix.md) — versions and build tooling per package
- [External dependencies](07-external-dependencies.md) — version audit and staleness flags
- [Diagram index](README.md)
