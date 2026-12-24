import type { AccessRule, Snapshot } from '@pixel-canvas/shared'
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm'

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column('varchar')
  username!: string

  /** Null for demo users that nobody can log in as. */
  @Column('text', { name: 'password_hash', nullable: true, select: false })
  passwordHash!: string | null

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date
}

@Entity('sessions')
export class Session {
  /** Only the hash is stored, so a copy of the database does not let anybody in. */
  @PrimaryColumn('char', { name: 'token_hash', length: 64 })
  tokenHash!: string

  @Column('uuid', { name: 'user_id' })
  userId!: string

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user!: User

  @Column('timestamptz', { name: 'expires_at' })
  expiresAt!: Date
}

@Entity('pictures')
export class Picture {
  @PrimaryGeneratedColumn('uuid')
  id!: string

  @Column('varchar')
  name!: string

  @Column('uuid', { name: 'owner_id' })
  ownerId!: string

  @ManyToOne(() => User)
  @JoinColumn({ name: 'owner_id' })
  owner!: User

  @Column('varchar')
  access!: AccessRule

  @Column('smallint')
  width!: number

  @Column('smallint')
  height!: number

  /** Number of changes in the stored drawing. */
  @Column('integer')
  rev!: number

  /** The opened picture, on whatever server, that stored the drawing last. */
  @Column('uuid', { nullable: true, select: false })
  writer!: string | null

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  /** When somebody last drew on it. */
  @Column('timestamptz', { name: 'updated_at' })
  updatedAt!: Date
}

/** The content of a picture, in its own table so that lists do not read it. */
@Entity('drawings')
export class Drawing {
  @PrimaryColumn('uuid', { name: 'picture_id' })
  pictureId!: string

  @Column('text')
  base!: string

  @Column('json')
  history!: Snapshot['history']

  @Column('json')
  clients!: Snapshot['clients']

  /** The visible picture as PNG, one pixel per cell. */
  @Column('bytea')
  image!: Buffer
}

/** Somebody who was invited to draw on a picture. */
@Entity('members')
export class Member {
  @PrimaryColumn('uuid', { name: 'picture_id' })
  pictureId!: string

  @PrimaryColumn('uuid', { name: 'user_id' })
  userId!: string

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user!: User
}
