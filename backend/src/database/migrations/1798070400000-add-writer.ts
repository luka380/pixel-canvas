import type { MigrationInterface, QueryRunner } from 'typeorm'

/** Remembers who stored a drawing, so that the server recognises its own work after a lost answer. */
export class AddWriter1798070400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE pictures ADD COLUMN writer uuid')
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE pictures DROP COLUMN writer')
  }
}
