import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateTables1766534400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        username varchar(24) NOT NULL,
        password_hash text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX users_username ON users (lower(username));

      CREATE TABLE sessions (
        token_hash char(64) PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      );
      CREATE INDEX sessions_user ON sessions (user_id);
      CREATE INDEX sessions_expiry ON sessions (expires_at);

      CREATE TABLE pictures (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(60) NOT NULL CHECK (name <> ''),
        owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
        access varchar(10) NOT NULL CHECK (access IN ('owner', 'invited', 'everyone')),
        width smallint NOT NULL CHECK (width BETWEEN 8 AND 256),
        height smallint NOT NULL CHECK (height BETWEEN 8 AND 256),
        rev integer NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX pictures_owner ON pictures (owner_id);
      CREATE INDEX pictures_created ON pictures (created_at, id);
      CREATE INDEX pictures_updated ON pictures (updated_at, id);

      CREATE TABLE drawings (
        picture_id uuid PRIMARY KEY REFERENCES pictures ON DELETE CASCADE,
        base text NOT NULL,
        history json NOT NULL,
        clients json NOT NULL,
        image bytea NOT NULL
      );

      CREATE TABLE members (
        picture_id uuid NOT NULL REFERENCES pictures ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
        PRIMARY KEY (picture_id, user_id)
      );
      CREATE INDEX members_user ON members (user_id);
    `)
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE members, drawings, pictures, sessions, users')
  }
}
