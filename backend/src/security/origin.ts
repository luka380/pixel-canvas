import type { IncomingMessage } from 'node:http'
import type { RequestHandler } from 'express'
import { ApiError } from '../http/errors.js'

/** True when the request comes from a page of this application. Browsers do not let a page change this header. */
export function isOwnOrigin(request: IncomingMessage, origins: string[]): boolean {
  return request.headers.origin !== undefined && origins.includes(request.headers.origin)
}

/** Stops other websites from changing something with the cookie of a visitor. */
export function requireOwnOrigin(origins: string[]): RequestHandler {
  return (request, _response, next) => {
    const readsOnly = request.method === 'GET' || request.method === 'HEAD'
    if (!readsOnly && !isOwnOrigin(request, origins)) {
      throw new ApiError(403, 'FOREIGN_ORIGIN', `Open this page at ${origins[0]} to do this.`)
    }
    next()
  }
}
