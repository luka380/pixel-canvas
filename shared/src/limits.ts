/** Limits that the browser shows and the server enforces. */
export const LIMITS = {
  username: { min: 3, max: 24, pattern: /^[A-Za-z0-9_-]+$/ },
  password: { min: 10, max: 128 },
  pictureName: { max: 60 },
  /** Width and height of a picture, each on its own. */
  size: { min: 8, max: 256 },
  brush: { min: 1, max: 16 },
  /** People who can be invited to one picture. */
  members: 50,
  searchText: 60,
  pageSize: 12,
} as const

/** How much one drawing message may contain. Bigger changes are split into several messages. */
export const MAX_RUNS_PER_PATCH = 2048

/** How much can be undone. Older changes stay in the picture, but become permanent. */
export const HISTORY = { patches: 1000, runs: 40_000 } as const

/** How many past browser windows a picture remembers, to recognise changes that are sent twice. */
export const REMEMBERED_CLIENTS = 200
