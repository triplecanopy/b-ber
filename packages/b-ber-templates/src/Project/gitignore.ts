// A new project's .gitignore. Its builds all go in `dist` (TASK-169); before
// 5.0 they were `project-<target>/` and the packaged files in the project's
// root, which it ignored as `/project*` and `*.epub`, `*.xml`, …
export default (dist: string): string => `.DS_Store
.tmp

*.map

node_modules
npm-debug.log*
bber-debug.log*

/${dist.replace(/^(\.\/)+/, '').replace(/\/+$/, '')}/
`
