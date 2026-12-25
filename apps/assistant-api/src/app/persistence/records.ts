import type { Feedback, Exchange } from '@home-assist/contracts';
import { PostgresOwnerScope } from './preferences';

export interface PersonalRecord {
  conversationId?: string | null;
  transcript?: string | null;
  feedback?: Feedback | null;
  reaction?: string | null;
  hasAudio?: boolean;
  id: string;
  message: string;
  reply: string | null;
  created: Date;
  expires: Date;
}
export type Collection = 'memory' | 'history';
export interface PersonalRecords {
  list(owner: string, kind: Collection): Promise<PersonalRecord[]>;
  add(
    owner: string,
    message: string,
    reply?: string,
    exchange?: Exchange,
  ): Promise<void>;
  rate(
    owner: string,
    id: string,
    feedback: Feedback | null,
    reaction?: string,
  ): Promise<boolean>;
  attach(owner: string, id: string, wav: Buffer): Promise<boolean>;
  audio(owner: string, id: string): Promise<Buffer | undefined>;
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
            'SELECT id,message,reply,conversation_id AS "conversationId",transcript,feedback,reaction,audio IS NOT NULL AS "hasAudio",created_at AS created,expires_at AS expires FROM assistant.personal_records WHERE user_id=$1 AND kind=$2 ORDER BY created_at DESC, id DESC LIMIT 100',
            [owner, kind],
          )
        ).rows,
    );
  }
  rate(
    owner: string,
    id: string,
    feedback: Feedback | null,
    reaction?: string,
  ) {
    return this.scoped(
      owner,
      async (db) =>
        (
          await db.query(
            `UPDATE assistant.personal_records SET feedback=$3,reaction=coalesce($4,reaction)
       WHERE user_id=$1 AND kind='history' AND id=$2`,
            [owner, id, feedback, reaction ?? null],
          )
        ).rowCount === 1,
    );
  }
  attach(owner: string, id: string, wav: Buffer) {
    return this.scoped(
      owner,
      async (db) =>
        (
          await db.query(
            `UPDATE assistant.personal_records SET audio=$3 WHERE user_id=$1 AND kind='history'
       AND id=$2 AND transcript IS NOT NULL AND audio IS NULL AND created_at>now()-interval '2 minutes'`,
            [owner, id, wav],
          )
        ).rowCount === 1,
    );
  }
  audio(owner: string, id: string) {
    return this.scoped(
      owner,
      async (db) =>
        (
          await db.query<{ audio: Buffer }>(
            `SELECT audio FROM assistant.personal_records WHERE user_id=$1 AND kind='history' AND id=$2 AND audio IS NOT NULL`,
            [owner, id],
          )
        ).rows[0]?.audio,
    );
  }
  add(owner: string, message: string, reply?: string, exchange?: Exchange) {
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
        'INSERT INTO assistant.personal_records (user_id,kind,message,reply,expires_at,id,conversation_id,transcript) VALUES ($1,$2,$3,$4,now()+$5::interval,coalesce($6::uuid,gen_random_uuid()),$7,$8)',
        [
          owner,
          kind,
          message,
          reply ?? null,
          memory ? '90 days' : '30 days',
          exchange?.id ?? null,
          exchange?.conversationId ?? null,
          exchange?.transcript ?? null,
        ],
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
