import type { IncomingMessage } from 'node:http'

/**
 * The address of the client. Each trusted proxy appends the address it was called from to X-Forwarded-For. Whatever
 * stands before those entries could be invented by the client.
 */
export function clientAddress(request: IncomingMessage, trustedProxies: number): string {
  const forwarded = [request.headers['x-forwarded-for'] ?? []].flat().join(',')
  const chain = forwarded.split(',').map((address) => address.trim())
  const all = [...chain.filter(Boolean), request.socket.remoteAddress ?? 'unknown']
  return all[Math.max(0, all.length - 1 - trustedProxies)]!
}
