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
  /** The highest number of a page that can be asked for. */
  page: 100_000,
} as const

/** How much one drawing message may contain. Bigger changes are split into several messages. */
export const MAX_RUNS_PER_PATCH = 2048

/**
 * How much can be undone, for all people together. A patch counts as `perPatch` and one for each of its runs, so there
 * are at most 1000 patches. What goes beyond it stays in the picture, but becomes permanent.
 */
export const HISTORY = { size: 80_000, perPatch: 80 } as const

/** How many past browser windows a picture remembers, to recognise changes that are sent twice. */
export const REMEMBERED_CLIENTS = 200
