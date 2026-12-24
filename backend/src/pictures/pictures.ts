import {
  type AccessRule,
  LIMITS,
  type PictureDto,
  type PictureInfo,
  type PicturePageDto,
  PixelDocument,
  type SortOrder,
} from '@pixel-canvas/shared'
import type { DataSource, EntityManager } from 'typeorm'
import { Drawing, Member, Picture, User } from '../database/entities.js'
import { ApiError, notFound, notSignedIn } from '../http/errors.js'
import { encodePng } from './png.js'

export interface PictureSearch {
  text?: string | undefined
  author?: string | undefined
  /** Only pictures of this user. */
  ownerId?: string | undefined
  /** Only pictures that this user is invited to. */
  invitedUserId?: string | undefined
  sort: SortOrder
  page: number
}

export interface NewPicture {
  name: string
  width: number
  height: number
  access: AccessRule
}

/** What the live connection has to know about a picture to decide who may do what. */
export interface PictureRights extends PictureInfo {
  ownerId: string
  memberIds: ReadonlySet<string>
}

/** The picture was deleted, or stored by another server. */
export class PictureGone extends Error {}

export function mayDraw({ access, ownerId, memberIds }: PictureRights, userId: string | null): boolean {
  if (userId === null) return false
  if (userId === ownerId || access === 'everyone') return true
  return access === 'invited' && memberIds.has(userId)
}

const ORDER = {
  changed: ['picture.updatedAt', 'DESC'],
  newest: ['picture.createdAt', 'DESC'],
  oldest: ['picture.createdAt', 'ASC'],
} as const

export class Pictures {
  constructor(
    private readonly database: DataSource,
    private readonly maxPerUser: number,
  ) {}

  async search({ text, author, ownerId, invitedUserId, sort, page }: PictureSearch): Promise<PicturePageDto> {
    const query = this.withOwner()
    if (text) {
      const pattern = `%${text.replace(/[\\%_]/g, '\\$&')}%`
      query.andWhere('(picture.name ILIKE :pattern OR owner.username ILIKE :pattern)', { pattern })
    }
    if (author) query.andWhere('lower(owner.username) = lower(:author)', { author })
    if (ownerId) query.andWhere('picture.ownerId = :ownerId', { ownerId })
    if (invitedUserId) {
      query.innerJoin(Member, 'member', 'member.pictureId = picture.id AND member.userId = :invitedUserId', {
        invitedUserId,
      })
      query.andWhere("picture.access = 'invited'")
    }
    const [column, direction] = ORDER[sort]
    const [pictures, total] = await query
      .orderBy(column, direction)
      .addOrderBy('picture.id')
      .skip((page - 1) * LIMITS.pageSize)
      .take(LIMITS.pageSize)
      .getManyAndCount()
    return { pictures: pictures.map(toDto), total, page, pages: Math.max(1, Math.ceil(total / LIMITS.pageSize)) }
  }

  private find(id: string): Promise<Picture | null> {
    return this.withOwner().andWhere('picture.id = :id', { id }).getOne()
  }

  async get(id: string): Promise<Picture> {
    const picture = await this.find(id)
    if (!picture) throw notFound()
    return picture
  }

  /** The picture, provided that it belongs to this user. */
  async getOwn(id: string, userId: string): Promise<Picture> {
    const picture = await this.get(id)
    if (picture.ownerId !== userId) throw new ApiError(403, 'NOT_YOURS', 'Only the owner can do this.')
    return picture
  }

  create(ownerId: string, settings: NewPicture): Promise<string> {
    return this.database.transaction(async (manager) => {
      // The lock makes requests at the same time wait, so that they cannot exceed the limit together.
      const owner = await manager.findOne(User, { where: { id: ownerId }, lock: { mode: 'pessimistic_write' } })
      if (!owner) throw notSignedIn()
      if ((await manager.countBy(Picture, { ownerId })) >= this.maxPerUser) {
        const message = `You already have ${this.maxPerUser} pictures. Delete one first.`
        throw new ApiError(409, 'TOO_MANY_PICTURES', message)
      }
      return this.insert(manager, ownerId, settings, PixelDocument.blank(settings.width, settings.height))
    })
  }

  async insert(
    manager: EntityManager,
    ownerId: string,
    { name, access }: Pick<NewPicture, 'name' | 'access'>,
    document: PixelDocument,
    updatedAt = new Date(),
  ): Promise<string> {
    const { width, height, rev } = document
    const picture = await manager.save(Picture, { ownerId, name, access, width, height, rev, updatedAt })
    await manager.insert(Drawing, { pictureId: picture.id, ...(await toColumns(document)) })
    return picture.id
  }

  async change(id: string, changes: { name?: string | undefined; access?: AccessRule | undefined }): Promise<void> {
    await this.database.getRepository(Picture).update({ id }, changes)
  }

  async delete(id: string): Promise<void> {
    await this.database.getRepository(Picture).delete({ id })
  }

  async image(id: string): Promise<{ image: Buffer; rev: number }> {
    const { rev } = await this.get(id)
    const drawing = await this.database
      .getRepository(Drawing)
      .findOne({ where: { pictureId: id }, select: { image: true } })
    if (!drawing) throw notFound()
    return { image: drawing.image, rev }
  }

  /** The people who were invited, in alphabetical order. */
  async members(pictureId: string): Promise<User[]> {
    const members = await this.database
      .getRepository(Member)
      .find({ where: { pictureId }, relations: { user: true }, order: { user: { username: 'ASC' } } })
    return members.map((member) => member.user)
  }

  /** Returns false when the account was deleted in the meantime. */
  addMember(pictureId: string, userId: string): Promise<boolean> {
    return this.database.transaction(async (manager) => {
      // The person first, in the same order as when an account is deleted. Both stay until the end.
      if (!(await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_read' } }))) return false
      const picture = { where: { id: pictureId }, lock: { mode: 'pessimistic_write' } } as const
      if (!(await manager.findOne(Picture, picture))) throw notFound()
      if ((await manager.countBy(Member, { pictureId })) >= LIMITS.members) {
        throw new ApiError(409, 'TOO_MANY_MEMBERS', `You can invite at most ${LIMITS.members} people.`)
      }
      await manager.createQueryBuilder().insert().into(Member).values({ pictureId, userId }).orIgnore().execute()
      return true
    })
  }

  async removeMember(pictureId: string, userId: string): Promise<void> {
    await this.database.getRepository(Member).delete({ pictureId, userId })
  }

  async rights(id: string): Promise<PictureRights | null> {
    const [picture, members] = await Promise.all([this.find(id), this.members(id)])
    return picture && toRights(picture, members)
  }

  async loadDrawing(id: string): Promise<PixelDocument | null> {
    // One statement, so that the parts belong together even while the picture is being stored.
    const row = await this.database
      .getRepository(Picture)
      .createQueryBuilder('picture')
      .innerJoin(Drawing, 'drawing', 'drawing.pictureId = picture.id')
      .where('picture.id = :id', { id })
      .select(['picture.rev AS rev', 'picture.width AS width', 'picture.height AS height'])
      .addSelect(['drawing.base AS base', 'drawing.history AS history', 'drawing.clients AS clients'])
      .getRawOne()
    return row ? PixelDocument.fromSnapshot(row) : null
  }

  /**
   * Stores the drawing if the database still has the revision that it is based on, or a later one by the same writer:
   * when a connection breaks while the database confirms, nobody knows whether that drawing was stored.
   */
  async saveDrawing(id: string, document: PixelDocument, basedOn: number, writer: string): Promise<void> {
    // A copy, because drawing continues while the image is being compressed.
    const copy = document.clone()
    const columns = await toColumns(copy)
    await this.database.transaction(async (manager) => {
      const { rev, width, height } = copy
      const stored = await manager
        .createQueryBuilder()
        .update(Picture)
        .set({ rev, width, height, writer, updatedAt: new Date() })
        // An attempt that arrives late must not replace a newer one.
        .where('id = :id AND rev <= :rev AND (rev = :basedOn OR writer = :writer)', { id, rev, basedOn, writer })
        .execute()
      if (stored.affected !== 1) throw new PictureGone()
      await manager.update(Drawing, { pictureId: id }, columns)
    })
  }

  private withOwner() {
    return this.database
      .getRepository(Picture)
      .createQueryBuilder('picture')
      .innerJoinAndSelect('picture.owner', 'owner')
  }
}

export function toRights({ name, access, ownerId, owner }: Picture, members: User[]): PictureRights {
  return { name, access, ownerId, owner: owner.username, memberIds: new Set(members.map((member) => member.id)) }
}

async function toColumns(document: PixelDocument) {
  const { base, history, clients } = document.toSnapshot()
  return { base, history, clients, image: await encodePng(document) }
}

export function toDto(picture: Picture): PictureDto {
  const { id, name, owner, access, width, height, rev, createdAt, updatedAt } = picture
  return {
    id,
    name,
    owner: owner.username,
    access,
    width,
    height,
    rev,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  }
}
