import { migrationRunner, sql } from '@forge/sql';
import { MIGRATIONS, type SqlRunner } from './sql';

export const forgeSql: SqlRunner = {
  async rows(statement, params = []) {
    const result = await sql
      .prepare<Record<string, unknown>>(statement)
      .bindParams(...params)
      .execute();
    return result.rows;
  },
  async run(statement, params = []) {
    await sql
      .prepare(statement)
      .bindParams(...params)
      .execute();
  },
};

let ready: Promise<void> | null = null;

/** Runs pending migrations once per function instance; a failure is retried on the next call. */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    for (const [name, statement] of MIGRATIONS) migrationRunner.enqueue(name, statement);
    ready = migrationRunner.run().then(
      () => undefined,
      (error: unknown) => {
        ready = null;
        throw error;
      },
    );
  }
  return ready;
}
