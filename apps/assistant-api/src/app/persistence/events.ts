import { PostgresOwnerScope } from './preferences';

export interface Audit {
  operation: string;
  outcome: string;
  elapsedMs: number;
}
export interface Trace {
  before: string;
  response: string;
  speechText: string;
  verification: string;
  fallback: string;
  model: string;
  prompt: string;
}
interface Entry {
  kind: 'audit' | 'trace' | 'consent';
  turnId: string | null;
  created: Date;
  expires: Date;
  details: Audit | Trace;
}
export type EventAction =
  'startTracing' | 'stopTracing' | 'clearAudit' | 'review';
export interface EventRepository {
  append(
    owner: string,
    turnId: string,
    audit: Audit,
    trace?: Trace,
  ): Promise<void>;
  manage(owner: string, action: EventAction): Promise<Entry[]>;
}
export class PostgresEvents
  extends PostgresOwnerScope
  implements EventRepository
{
  async append(owner: string, turnId: string, audit: Audit, trace?: Trace) {
    const started = new Date(Date.now() - audit.elapsedMs);
    await this.scoped(owner, async (db) => {
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [
        owner,
      ]);
      await db.query(
        `INSERT INTO assistant.events(user_id,turn_id,kind,details,expires_at)
 VALUES ($1,$2,'audit',$3,now()+interval '30 days')`,
        [owner, turnId, audit],
      );
    });
    // A trace failure must not roll back the audit. Serialize against withdrawal.
    if (trace)
      await this.scoped(owner, async (db) => {
        await db.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 1))',
          [owner],
        );
        const consent = await db.query(
          "SELECT FROM assistant.events WHERE user_id=$1 AND kind='consent' AND created_at <= $2 AND expires_at > clock_timestamp()",
          [owner, started],
        );
        if (consent.rowCount)
          await db.query(
            `INSERT INTO assistant.events(user_id,turn_id,kind,details,expires_at)
 VALUES ($1,$2,'trace',$3,now()+interval '7 days')`,
            [owner, turnId, trace],
          );
      });
  }
  manage(owner: string, action: EventAction) {
    return this.scoped(owner, async (db) => {
      if (action !== 'review') {
        await db.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 1))',
          [owner],
        );
        const kinds =
          action === 'clearAudit'
            ? ['audit']
            : action === 'stopTracing'
              ? ['trace', 'consent']
              : ['consent'];
        await db.query(
          'DELETE FROM assistant.events WHERE user_id=$1 AND kind=ANY($2::text[])',
          [owner, kinds],
        );
        if (action === 'startTracing')
          await db.query(
            `INSERT INTO assistant.events(user_id,kind,expires_at) VALUES ($1,'consent',now()+interval '7 days')`,
            [owner],
          );
      }
      return (
        await db.query<Entry>(
          `SELECT kind,turn_id AS "turnId",created_at AS created,expires_at AS expires,details
 FROM assistant.events WHERE user_id=$1 ORDER BY (kind='consent') DESC,created_at DESC LIMIT 101`,
          [owner],
        )
      ).rows;
    });
  }
}
