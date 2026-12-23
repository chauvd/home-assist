import { PostgresOwnerScope } from './preferences';

export interface PersonalRecord {
  id: string;
  message: string;
  reply: string | null;
  created: Date;
  expires: Date;
}
export type Collection = 'memory' | 'history';
export interface PersonalRecords {
  list(owner: string, kind: Collection): Promise<PersonalRecord[]>;
  add(owner: string, message: string, reply?: string): Promise<void>;
  remove(owner: string, kind: Collection, id?: string): Promise<void>;
}
export class PostgresRecords
  extends PostgresOwnerScope
  implements PersonalRecords
{
  list(owner: string, kind: Collection) {
    return this.scoped(
      owner,
      async (db) =>
        (
          await db.query<PersonalRecord>(
            'SELECT id,message,reply,created_at AS created,expires_at AS expires FROM assistant.personal_records WHERE user_id=$1 AND kind=$2 ORDER BY created_at DESC, id DESC LIMIT 100',
            [owner, kind],
          )
        ).rows,
    );
  }
  add(owner: string, message: string, reply?: string) {
    const memory = reply === undefined;
    const kind = memory ? 'memory' : 'history';
    return this.scoped(owner, async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        owner,
      ]);
      const { rows } = await db.query<{ id: string }>(
        'SELECT id FROM assistant.personal_records WHERE user_id=$1 AND kind=$2 ORDER BY created_at DESC, id DESC',
        [owner, kind],
      );
      if (memory && rows.length >= 20) throw new MemoryFull();
      if (!memory && rows.length >= 100)
        await db.query(
          'DELETE FROM assistant.personal_records WHERE user_id=$1 AND id=ANY($2::uuid[])',
          [owner, rows.slice(99).map((row) => row.id)],
        );
      await db.query(
        'INSERT INTO assistant.personal_records (user_id,kind,message,reply,expires_at) VALUES ($1,$2,$3,$4,now()+$5::interval)',
        [owner, kind, message, reply ?? null, memory ? '90 days' : '30 days'],
      );
    });
  }
  remove(owner: string, kind: Collection, id?: string) {
    return this.scoped(owner, async (db) => {
      await db.query(
        'DELETE FROM assistant.personal_records WHERE user_id=$1 AND kind=$2 AND ($3::uuid IS NULL OR id=$3::uuid)',
        [owner, kind, id ?? null],
      );
    });
  }
}
export class MemoryFull extends Error {}
