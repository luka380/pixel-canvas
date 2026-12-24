import type {
  AccessRule,
  ErrorCode,
  ErrorDto,
  PictureDetailsDto,
  PictureDto,
  PicturePageDto,
  SortOrder,
  UserDto,
} from '@pixel-canvas/shared'

/** A request that did not work. The message can be shown as it is. */
export class ApiFailure extends Error {
  constructor(
    readonly code: ErrorCode | 'UNREACHABLE',
    message: string,
  ) {
    super(message)
  }
}

const UNREACHABLE = new ApiFailure('UNREACHABLE', 'The server cannot be reached. Try again in a moment.')

let signedOut: () => void = () => undefined
/** Calls this when the server says that nobody is logged in any more, for example after 30 days. */
export const onSignedOut = (callback: () => void): void => {
  signedOut = callback
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body !== undefined && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    })
  } catch {
    throw UNREACHABLE
  }
  if (response.status === 204) return undefined as T
  const isJson = response.headers.get('Content-Type')?.includes('json')
  if (!isJson) throw UNREACHABLE
  const content: unknown = await response.json()
  if (response.ok) return content as T
  const { code, message } = content as ErrorDto
  if (code === 'NOT_SIGNED_IN') signedOut()
  throw new ApiFailure(code, message)
}

export interface PictureQuery {
  search?: string
  author?: string
  mine?: boolean
  invited?: boolean
  sort?: SortOrder
  page?: number
}

const picturePath = (id: string) => `/pictures/${id}`
const memberPath = (id: string, name: string) => `/pictures/${id}/members/${encodeURIComponent(name)}`

export const api = {
  me: () => request<{ user: UserDto | null }>('GET', '/auth/me'),
  login: (username: string, password: string) =>
    request<{ user: UserDto }>('POST', '/auth/login', { username, password }),
  register: (username: string, password: string) =>
    request<{ user: UserDto }>('POST', '/auth/register', { username, password }),
  logout: () => request<undefined>('POST', '/auth/logout'),
  changePassword: (current: string, password: string) =>
    request<undefined>('PUT', '/auth/password', { current, password }),
  deleteAccount: (password: string) => request<undefined>('DELETE', '/auth/me', { password }),

  pictures(query: PictureQuery): Promise<PicturePageDto> {
    const given = Object.entries(query).filter(([, value]) => value !== undefined)
    return request('GET', `/pictures?${new URLSearchParams(given.map(([key, value]) => [key, String(value)]))}`)
  },
  picture: (id: string) => request<PictureDetailsDto>('GET', picturePath(id)),
  create: (settings: { name: string; width: number; height: number; access: AccessRule }) =>
    request<PictureDetailsDto>('POST', '/pictures', settings),
  change: (id: string, changes: { name?: string; access?: AccessRule; width?: number; height?: number }) =>
    request<PictureDetailsDto>('PATCH', picturePath(id), changes),
  remove: (id: string) => request<undefined>('DELETE', picturePath(id)),
  invite: (id: string, name: string) => request<PictureDetailsDto>('PUT', memberPath(id, name)),
  uninvite: (id: string, name: string) => request<PictureDetailsDto>('DELETE', memberPath(id, name)),
}

export const imageUrl = ({ id, rev }: Pick<PictureDto, 'id' | 'rev'>): string =>
  `/api/pictures/${id}/image.png?rev=${rev}`

export function liveUrl(id: string): string {
  const url = new URL(`/api/live?picture=${encodeURIComponent(id)}`, location.href)
  url.protocol = url.protocol.replace('http', 'ws')
  return url.href
}

export const messageOf = (error: unknown): string =>
  error instanceof ApiFailure ? error.message : 'Something went wrong. Reload the page and try again.'
