/** Answers and errors of the HTTP interface, /api. */

/** Who may draw. Everybody can look at every picture. */
export const ACCESS_RULES = ['owner', 'invited', 'everyone'] as const
export type AccessRule = (typeof ACCESS_RULES)[number]

export const SORT_ORDERS = ['changed', 'newest', 'oldest'] as const
export type SortOrder = (typeof SORT_ORDERS)[number]

export interface UserDto {
  id: string
  username: string
}

export interface PictureDto {
  id: string
  name: string
  owner: string
  access: AccessRule
  width: number
  height: number
  /** Changes with every saved change, so /image.png?rev= can be cached for good. */
  rev: number
  createdAt: string
  updatedAt: string
}

export interface PicturePageDto {
  pictures: PictureDto[]
  total: number
  page: number
  pages: number
}

export interface PictureDetailsDto extends PictureDto {
  canDraw: boolean
  /** Names of the invited people, only for the owner. */
  members?: string[]
}

export type ErrorCode =
  | 'INVALID_DATA'
  | 'USERNAME_TAKEN'
  | 'WRONG_LOGIN'
  | 'WRONG_PASSWORD'
  | 'TOO_MANY_ATTEMPTS'
  | 'NOT_SIGNED_IN'
  | 'NOT_YOURS'
  | 'NOT_FOUND'
  | 'NO_SUCH_USER'
  | 'TOO_MANY_PICTURES'
  | 'TOO_MANY_MEMBERS'
  | 'FOREIGN_ORIGIN'
  | 'INTERNAL_ERROR'

export interface ErrorDto {
  code: ErrorCode
  message: string
}
