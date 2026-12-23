import type { Pool, PoolClient } from 'pg';

export type LightOrder = 'name' | 'on-first';
export interface PreferenceRepository {
  read(userId: string): Promise<LightOrder | null>;
  save(userId: string, order: LightOrder): Promise<void>;
  clear(userId: string): Promise<void>;
}

function lightOrder(value: unknown): LightOrder {
  if (value !== 'name' && value !== 'on-first')
    throw Error('Invalid light order');
  return value;
}

// The caller supplies the authenticated Home Assistant user ID, never a
// client-selected subject. Transaction-local settings isolate pooled requests.
export class PostgresOwnerScope {
  private readonly pool: Pool;
  constructor(pool: Pool) {
    this.pool = pool;
  }

  protected async scoped<T>(
    userId: string,
    operation: (db: PoolClient) => Promise<T>,
  ): Promise<T> {
    if (typeof userId !== 'string' || !/^[0-9a-f]{32}$/.test(userId))
      throw Error('Invalid preference owner');
    const db = await this.pool.connect();
    let discard = false;
    try {
      await db.query('BEGIN');
      await db.query("SELECT set_config('assistant.user_id', $1, true)", [
        userId,
      ]);
      const result = await operation(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await db.query('ROLLBACK');
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      db.release(discard);
    }
  }
}
export class PostgresPreferences
  extends PostgresOwnerScope
  implements PreferenceRepository
{
  read(userId: string) {
    return this.scoped(userId, async (db) => {
      const { rows } = await db.query<{ light_order: unknown }>(
        'SELECT light_order FROM assistant.preferences WHERE user_id = $1',
        [userId],
      );
      return rows.length ? lightOrder(rows[0].light_order) : null;
    });
  }

  async save(userId: string, order: LightOrder) {
    const value = lightOrder(order);
    await this.scoped(userId, async (db) => {
      await db.query(
        'INSERT INTO assistant.preferences (user_id,light_order) VALUES ($1,$2) ' +
          'ON CONFLICT (user_id) DO UPDATE SET light_order = excluded.light_order',
        [userId, value],
      );
    });
  }

  clear(userId: string) {
    return this.scoped(userId, async (db) => {
      await db.query('DELETE FROM assistant.preferences WHERE user_id = $1', [
        userId,
      ]);
    });
  }
}
