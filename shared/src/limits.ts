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
 * How many actions can be undone. Everybody keeps their last `guaranteed` ones, whatever others do, and up to
 * `perPerson` while there is room. A picture has room for `guaranteed` actions of `people` people, the owner and all
 * who can draw at the same time. When it is used up, whoever has not drawn for the longest time gives up the oldest.
 */
export const UNDO = { perPerson: 200, guaranteed: 20, people: 51 } as const

/** How many past browser windows a picture remembers, to recognise changes that are sent twice. */
export const REMEMBERED_CLIENTS = 200
