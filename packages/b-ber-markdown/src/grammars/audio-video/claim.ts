// How the audio and video grammar claims its line: a separate module from the
// grammar's render, so that the parse (`/parse`) claims the line without
// loading the render half (TASK-179). The grammar's `renderer` returns this
// same `validate`

export const MARKER_RE = /^(video|audio)/

export const validate = (params: string) => params.trim().match(MARKER_RE)
