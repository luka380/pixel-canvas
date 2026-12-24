import type { ErrorCode, ErrorDto } from '@pixel-canvas/shared'
import type { ErrorRequestHandler } from 'express'
import { z } from 'zod'

/** An answer other than success. The message is shown to the person. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message)
  }
}

export const notFound = (what = 'This picture'): ApiError => new ApiError(404, 'NOT_FOUND', `${what} does not exist.`)

export const notSignedIn = (): ApiError => new ApiError(401, 'NOT_SIGNED_IN', 'Log in first.')

/** Text in one line. PostgreSQL refuses some control characters, and none of them makes sense here. */
export const plainText = z.string().regex(/^\P{Cc}*$/u, 'No line breaks or control characters.')

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  const issue = result.error.issues[0]!
  const field = issue.path.join('.')
  throw new ApiError(400, 'INVALID_DATA', field ? `${field}: ${issue.message}` : issue.message)
}

export const handleErrors: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error)
    return
  }
  const { status, code, message } = toApiError(error)
  response.status(status).json({ code, message } satisfies ErrorDto)
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  // Express and its body parser mark the mistakes of the client, such as broken JSON, with a status.
  if (error instanceof Error && 'status' in error && typeof error.status === 'number' && error.status < 500) {
    if (error.status === 404) return notFound('This address')
    return new ApiError(error.status, 'INVALID_DATA', 'The request could not be read.')
  }
  console.error(error)
  return new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong on the server.')
}
