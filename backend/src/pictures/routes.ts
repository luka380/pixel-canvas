import { ACCESS_RULES, LIMITS, type PictureDetailsDto, SORT_ORDERS } from '@pixel-canvas/shared'
import { Router } from 'express'
import { z } from 'zod'
import type { Accounts } from '../accounts/accounts.js'
import { usernameSchema } from '../accounts/routes.js'
import type { Picture } from '../database/entities.js'
import { ApiError, notFound, parse } from '../http/errors.js'
import type { Rooms } from '../live/rooms.js'
import type { Sessions } from '../security/sessions.js'
import { mayDraw, type Pictures, toDto, toRights } from './pictures.js'

const { size, pictureName, searchText } = LIMITS

const name = z
  .string()
  .trim()
  .min(1, 'Give the picture a name.')
  .max(pictureName.max, `At most ${pictureName.max} characters.`)
  .regex(/^\P{Cc}*$/u, 'No line breaks or control characters.')
const access = z.enum(ACCESS_RULES)
const side = z.int('A whole number.').min(size.min, `At least ${size.min}.`).max(size.max, `At most ${size.max}.`)

const newPicture = z.object({ name, access, width: side, height: side })

const changes = z
  .object({ name: name.optional(), access: access.optional(), width: side.optional(), height: side.optional() })
  .refine((input) => (input.width === undefined) === (input.height === undefined), 'Give both width and height.')

const search = z.object({
  search: z.string().trim().max(searchText).optional(),
  author: z.string().max(LIMITS.username.max).optional(),
  invited: z.literal('true').optional(),
  sort: z.enum(SORT_ORDERS).default('changed'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
})

interface Parts {
  accounts: Accounts
  pictures: Pictures
  sessions: Sessions
  rooms: Rooms
}

export function pictureRoutes({ accounts, pictures, sessions, rooms }: Parts): Router {
  const router = Router()

  router.param('id', (_request, _response, next, id) => {
    next(z.uuid().safeParse(id).success ? undefined : notFound())
  })

  const details = async (id: string, userId: string | null): Promise<PictureDetailsDto> => {
    const [picture, members] = await Promise.all([pictures.get(id), pictures.members(id)])
    return {
      ...toDto(picture),
      canDraw: mayDraw(toRights(picture, members), userId),
      ...(picture.ownerId === userId && { members: members.map((member) => member.username) }),
    }
  }

  router.get('/', async (request, response) => {
    const { search: text, author, invited, sort, page } = parse(search, request.query)
    const invitedUserId = invited && (await sessions.require(request)).id
    response.json(await pictures.search({ text, author, invitedUserId, sort, page }))
  })

  router.post('/', async (request, response) => {
    const user = await sessions.require(request)
    const id = await pictures.create(user.id, parse(newPicture, request.body))
    response.status(201).json(await details(id, user.id))
  })

  router.get('/:id', async (request, response) => {
    const signedIn = await sessions.find(request)
    response.json(await details(request.params.id, signedIn?.user.id ?? null))
  })

  router.get('/:id/image.png', async (request, response) => {
    const { image, rev } = await pictures.image(request.params.id)
    const isPermanent = request.query.rev === String(rev)
    response.set('Cache-Control', isPermanent ? 'public, max-age=31536000, immutable' : 'no-cache')
    response.type('png').send(image)
  })

  router.patch('/:id', async (request, response) => {
    const { id } = request.params
    const user = await sessions.require(request)
    await pictures.getOwn(id, user.id)
    const { name, access, width, height } = parse(changes, request.body)
    if (name !== undefined || access !== undefined) {
      await pictures.change(id, { name, access })
      await rooms.refreshRights(id)
    }
    if (width !== undefined && height !== undefined) await rooms.resize(id, width, height)
    response.json(await details(id, user.id))
  })

  router.delete('/:id', async (request, response) => {
    const { id } = request.params
    const user = await sessions.require(request)
    await pictures.getOwn(id, user.id)
    await pictures.delete(id)
    await rooms.closeDeleted(id)
    response.status(204).end()
  })

  /** Finds the picture of the owner and the person to invite or remove. */
  const membership = async (picture: Picture, name: string): Promise<string> => {
    const member = await accounts.find(parse(usernameSchema, name))
    if (!member) throw new ApiError(404, 'NO_SUCH_USER', `There is no user called ${name}.`)
    if (member.id === picture.ownerId)
      throw new ApiError(400, 'INVALID_DATA', 'You can always draw on your own picture.')
    return member.id
  }

  router.put('/:id/members/:name', async (request, response) => {
    const { id, name } = request.params
    const user = await sessions.require(request)
    await pictures.addMember(id, await membership(await pictures.getOwn(id, user.id), name))
    await rooms.refreshRights(id)
    response.json(await details(id, user.id))
  })

  router.delete('/:id/members/:name', async (request, response) => {
    const { id, name } = request.params
    const user = await sessions.require(request)
    await pictures.removeMember(id, await membership(await pictures.getOwn(id, user.id), name))
    await rooms.refreshRights(id)
    response.json(await details(id, user.id))
  })

  return router
}
