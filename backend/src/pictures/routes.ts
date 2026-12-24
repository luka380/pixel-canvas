import { ACCESS_RULES, LIMITS, type PictureDetailsDto, SORT_ORDERS } from '@pixel-canvas/shared'
import { Router } from 'express'
import { z } from 'zod'
import type { Accounts } from '../accounts/accounts.js'
import { usernameSchema } from '../accounts/routes.js'
import type { Picture } from '../database/entities.js'
import { ApiError, notFound, parse, plainText } from '../http/errors.js'
import type { Rooms } from '../live/rooms.js'
import type { Sessions } from '../security/sessions.js'
import { mayDraw, type Pictures, toDto, toRights } from './pictures.js'

const { size, pictureName, searchText } = LIMITS

/** Characters that take no space or are not there at all, such as a space without width or half of an emoji. */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Z}\p{C}\p{M}\u2800]/gu
/** They change the direction of writing, which can make a name look like a different one. Cs is half of an emoji. */
const MISLEADING = /[\p{Cs}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u

const name = plainText
  .trim()
  .max(pictureName.max, `At most ${pictureName.max} characters.`)
  .refine((text) => !MISLEADING.test(text), 'It contains characters that cannot be shown.')
  .refine((text) => text.replace(INVISIBLE, '') !== '', 'Give the picture a name.')
const access = z.enum(ACCESS_RULES)
const side = z.int('A whole number.').min(size.min, `At least ${size.min}.`).max(size.max, `At most ${size.max}.`)

const newPicture = z.object({ name, access, width: side, height: side })

const changes = z
  .object({ name: name.optional(), access: access.optional(), width: side.optional(), height: side.optional() })
  .refine((input) => (input.width === undefined) === (input.height === undefined), 'Give both width and height.')

const search = z.object({
  search: plainText.trim().max(searchText).optional(),
  author: plainText.min(1).max(LIMITS.username.max).optional(),
  mine: z.literal('true').optional(),
  invited: z.literal('true').optional(),
  sort: z.enum(SORT_ORDERS).default('changed'),
  page: z.coerce.number().int().min(1).max(LIMITS.page).default(1),
})

interface Parts {
  accounts: Accounts
  pictures: Pictures
  sessions: Sessions
  rooms: Rooms
}

const noSuchUser = (username: string) => new ApiError(404, 'NO_SUCH_USER', `There is no user called ${username}.`)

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
    const { search: text, author, mine, invited, sort, page } = parse(search, request.query)
    // These depend on the session, and must not turn into the pictures of everybody without one.
    const userId = mine || invited ? (await sessions.require(request)).user.id : undefined
    const [ownerId, invitedUserId] = [mine && userId, invited && userId]
    response.json(await pictures.search({ text, author, ownerId, invitedUserId, sort, page }))
  })

  router.post('/', async (request, response) => {
    const { user } = await sessions.require(request)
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
    const { user } = await sessions.require(request)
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
    const { user } = await sessions.require(request)
    await pictures.getOwn(id, user.id)
    await pictures.delete(id)
    await rooms.closeDeleted(id)
    response.status(204).end()
  })

  /** Finds the picture of the owner and the person to invite or remove. */
  const membership = async (picture: Picture, name: string): Promise<string> => {
    const member = await accounts.find(parse(usernameSchema, name))
    if (!member) throw noSuchUser(name)
    if (member.id === picture.ownerId)
      throw new ApiError(400, 'INVALID_DATA', 'You can always draw on your own picture.')
    return member.id
  }

  router.put('/:id/members/:name', async (request, response) => {
    const { id, name } = request.params
    const { user } = await sessions.require(request)
    const member = await membership(await pictures.getOwn(id, user.id), name)
    if (!(await pictures.addMember(id, member))) throw noSuchUser(name)
    await rooms.refreshRights(id)
    response.json(await details(id, user.id))
  })

  router.delete('/:id/members/:name', async (request, response) => {
    const { id, name } = request.params
    const { user } = await sessions.require(request)
    await pictures.removeMember(id, await membership(await pictures.getOwn(id, user.id), name))
    await rooms.refreshRights(id)
    response.json(await details(id, user.id))
  })

  return router
}
