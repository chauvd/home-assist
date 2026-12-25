import { PostgresRecords, MemoryFull } from '../../src/app/persistence/records';
// Opt-in only. A unique Compose project owns every disposable resource.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { PostgresEvents } from '../../src/app/persistence/events';
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  readdirSync,
  copyFileSync,
  readFileSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  rmdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Pool } from 'pg';
import { PostgresPreferences } from '../../src/app/persistence/preferences';

const project = 'assistant-test-' + randomBytes(12).toString('hex');
const dir = mkdtempSync(join(tmpdir(), project));
const compose = join(__dirname, '../../../../compose.yaml');
const runtime = randomBytes(32).toString('hex');
const admin = join(dir, 'admin');
const password = join(dir, 'runtime');
const overlay = join(dir, 'fixture.yaml');
const archive = join(dir, 'recovery.dump');
const backupKey = join(dir, 'backup-key');
const automatic = join(dir, 'automatic');
const files = [admin, password, overlay, archive, backupKey];
const env = {
  ...process.env,
  ASSISTANT_DB_ADMIN_FILE: admin,
  ASSISTANT_DB_BACKUP_FILE: backupKey,
  ASSISTANT_DB_BACKUP_DIR: automatic,
  ASSISTANT_DB_RUNTIME_FILE: password,
  COMPOSE_DISABLE_ENV_FILE: '1',
  COMPOSE_PROFILES: 'persistence',
  ASSISTANT_DB_VOLUME: project + '_assistant-data',
  ASSISTANT_DB_EXTERNAL: 'false',
};
function run(...args: string[]) {
  return execFileSync(
    'docker',
    ['compose', '-p', project, '-f', compose, '-f', overlay, ...args],
    {
      env,
      encoding: 'utf8',
      timeout: 120000,
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  ).trim();
}
function inside(...args: string[]) {
  return run('exec', '-T', '--user', 'postgres', 'postgres', ...args);
}
const a = randomBytes(16).toString('hex'),
  b = randomBytes(16).toString('hex');
async function check(
  database: string,
  work: (repo: PostgresPreferences, pool: Pool) => Promise<void>,
) {
  const binding = run('port', 'postgres', '5432');
  assert.match(binding, /^127\.0\.0\.1:\d+$/);
  const pool = new Pool({
    host: '127.0.0.1',
    port: Number(binding.split(':')[1]),
    user: 'assistant_runtime',
    password: runtime,
    database,
    max: 1,
    ssl: false,
    connectionTimeoutMillis: 4000,
    statement_timeout: 5000,
    query_timeout: 7000,
  });
  try {
    await work(new PostgresPreferences(pool), pool);
  } finally {
    await pool.end();
  }
}
function up() {
  run('up', '-d', '--wait', '--wait-timeout', '90', 'postgres');
}
async function verify() {
  let started = false;
  try {
    mkdirSync(automatic);
    writeFileSync(backupKey, randomBytes(32).toString('hex'), { mode: 0o600 });
    writeFileSync(admin, randomBytes(32).toString('hex'), { mode: 0o600 });
    writeFileSync(password, runtime, { mode: 0o600 });
    // The private 0700 parent keeps the fixture keys inaccessible to other
    // host users. The postgres UID must be able to read the bind mounts.
    if (process.platform !== 'win32') {
      chmodSync(automatic, 0o777);
      chmodSync(backupKey, 0o444);
      chmodSync(admin, 0o444);
      chmodSync(password, 0o444);
    }
    writeFileSync(
      overlay,
      `services:
  postgres:
    restart: "no"
    networks: !override [fixture]
    ports: ["127.0.0.1::5432"]
  postgres-backup:
    restart: "no"
    networks: !override [fixture]
    healthcheck:
      interval: 1s
networks:
  fixture: {}
`,
    );
    started = true;
    up();
    inside('sh', '/opt/assistant/apply.sh');
    assert.match(
      inside('sh', '/opt/assistant/apply.sh'),
      /Already applied 0001_preferences.sql/,
    );
    await check('assistant', async (repo, pool) => {
      await assert.rejects(
        repo.read('wrong-owner'),
        /Invalid preference owner/,
      );
      assert.equal(await repo.read(a), null);
      await repo.save(a, 'name');
      await repo.save(a, 'on-first');
      assert.equal(await repo.read(b), null);
      await repo.save(b, 'name');
      const records = new PostgresRecords(pool);
      const events = new PostgresEvents(pool);
      const audit = { operation: 'list', outcome: 'lights.list', elapsedMs: 0 };
      const trace = {
        before: 'Desk | off',
        response: 'Desk is off.',
        speechText: 'Desk is off.',
        verification: 'read',
        fallback: 'none',
        model: 'test:v1',
        prompt: 'light-summary-v1',
      };
      await events.append(a, randomUUID(), audit, trace);
      assert.deepEqual(
        (await events.manage(a, 'review')).map((row) => row.kind),
        ['audit'],
      );
      await events.manage(a, 'startTracing');
      inside(
        'psql',
        '-X',
        '-d',
        'assistant',
        '-c',
        "UPDATE assistant.events SET created_at=now()-interval '1 hour',expires_at=now()+interval '6 days' WHERE kind='consent'",
      );
      const earlier = randomUUID();
      await events.append(a, earlier, { ...audit, elapsedMs: 7200000 }, trace);
      assert.deepEqual(
        (await events.manage(a, 'review'))
          .filter((row) => row.turnId === earlier)
          .map((row) => row.kind),
        ['audit'],
      );
      const turn = randomUUID();
      await events.append(a, turn, audit, trace);
      assert.deepEqual(
        (await events.manage(a, 'review'))
          .filter((row) => row.turnId === turn)
          .map((row) => row.kind)
          .sort(),
        ['audit', 'trace'],
      );
      assert.deepEqual(await events.manage(b, 'stopTracing'), []);
      inside(
        'psql',
        '-X',
        '-d',
        'assistant',
        '-c',
        "UPDATE assistant.events SET expires_at=now()-interval '1 day' WHERE kind<>'consent'",
      );
      assert.deepEqual(
        (await events.manage(a, 'review')).map((row) => row.kind),
        ['consent'],
      );
      await pool.query('SELECT assistant.purge_expired()');
      assert.equal(
        inside(
          'psql',
          '-XAt',
          '-d',
          'assistant',
          '-c',
          'SELECT count(*) FROM assistant.events',
        ),
        '1',
      );
      await events.append(a, randomUUID(), audit, trace);
      const exchange = {
        id: randomUUID(),
        conversationId: randomUUID(),
        transcript: 'Showlights.',
      };
      await records.add(a, 'List lights', 'One light', exchange);
      const audio = Buffer.alloc(100, 3);
      assert.equal(await records.attach(b, exchange.id, audio), false);
      assert.equal(await records.attach(a, exchange.id, audio), true);
      assert.equal(await records.attach(a, exchange.id, audio), false);
      assert.deepEqual(await records.audio(a, exchange.id), audio);
      assert.equal(await records.audio(b, exchange.id), undefined);
      assert.equal(await records.rate(b, exchange.id, 'down'), false);
      assert.equal(await records.rate(a, exchange.id, 'up', 'Thank you'), true);
      assert.equal(await records.rate(a, exchange.id, 'down'), true);
      const saved = (await records.list(a, 'history'))[0];
      assert.equal(saved.conversationId, exchange.conversationId);
      assert.equal(saved.transcript, exchange.transcript);
      assert.equal(saved.reaction, 'Thank you');
      assert.equal(saved.feedback, 'down');
      assert.equal(saved.hasAudio, true);
      await records.remove(a, 'history', exchange.id);
      assert.equal(await records.audio(a, exchange.id), undefined);
      await records.add(a, 'my note');
      await records.add(b, 'other note');
      const note = (await records.list(a, 'memory'))[0];
      await records.remove(b, 'memory', note.id);
      assert.equal((await records.list(a, 'memory'))[0].message, 'my note');
      await records.remove(a, 'memory', note.id);
      assert.equal((await records.list(a, 'memory')).length, 0);
      for (let i = 0; i < 20; i++) await records.add(a, 'memory ' + i);
      await assert.rejects(records.add(a, 'overflow'), MemoryFull);
      for (let i = 0; i < 101; i++)
        await records.add(a, 'test ' + i, 'reply ' + i);
      const turns = await records.list(a, 'history');
      assert.equal(turns.length, 100);
      assert.equal(turns[0].reply, 'reply 100');
      assert.equal(turns.at(-1)?.message, 'test 1');
      assert.equal((await records.list(b, 'history')).length, 0);
      await records.remove(a, 'history', turns[0].id);
      assert.equal((await records.list(a, 'history')).length, 99);
      inside(
        'psql',
        '-X',
        '-d',
        'assistant',
        '-c',
        "UPDATE assistant.personal_records SET expires_at=now()-interval '1 day' WHERE message='test 1'",
      );
      assert.equal((await records.list(a, 'history')).length, 98);
      await pool.query('SELECT assistant.purge_expired()');
      assert.equal(
        inside(
          'psql',
          '-XAt',
          '-d',
          'assistant',
          '-c',
          'SELECT count(*) FROM assistant.personal_records WHERE expires_at<=now()',
        ),
        '0',
      );
      assert.equal(
        (await pool.query('SELECT * FROM assistant.preferences')).rowCount,
        0,
      );
      await assert.rejects(pool.query('SELECT * FROM assistant.migrations'), {
        code: '42501',
      });
      await assert.rejects(
        pool.query("INSERT INTO assistant.preferences VALUES ($1, 'name')", [
          randomBytes(16).toString('hex'),
        ]),
        { code: '42501' },
      );
    });
    run(
      'up',
      '-d',
      '--force-recreate',
      '--wait',
      '--wait-timeout',
      '90',
      'postgres',
    );
    await check('assistant', async (repo) => {
      assert.equal(await repo.read(a), 'on-first');
      assert.equal(await repo.read(b), 'name');
    });
    const sql = (text: string) =>
      inside(
        'psql',
        '-XAt',
        '-v',
        'ON_ERROR_STOP=1',
        '-d',
        'assistant',
        '-c',
        text,
      );
    assert.equal(
      sql(
        "SELECT has_table_privilege('assistant_backup','assistant.personal_records','INSERT')",
      ),
      'f',
    );
    assert.equal(
      sql(
        "SELECT has_table_privilege('assistant_runtime','assistant.storage_limits','UPDATE')",
      ),
      'f',
    );
    sql(
      "UPDATE assistant.storage_limits SET max_rows=2 WHERE relation_name='preferences'",
    );
    await check('assistant', async (repo) => {
      await assert.rejects(repo.save(randomBytes(16).toString('hex'), 'name'), {
        code: '54000',
      });
      await repo.save(a, 'on-first');
    });
    sql(
      "UPDATE assistant.storage_limits SET max_payload=1 WHERE relation_name='personal_records'",
    );
    await check('assistant', async (_, pool) => {
      const records = new PostgresRecords(pool);
      await assert.rejects(records.add(a, 'extra', 'example'), {
        code: '54000',
      });
      assert.equal((await records.list(a, 'history')).length, 98);
    });
    sql(
      "UPDATE assistant.storage_limits SET max_relation=1 WHERE relation_name='personal_records'",
    );
    await check('assistant', async (_, pool) => {
      await assert.rejects(
        new PostgresRecords(pool).add(a, 'extra', 'example'),
        /relation size threshold reached/,
      );
    });
    sql(
      "UPDATE assistant.storage_limits SET max_payload=67108864,max_relation=134217728 WHERE relation_name='personal_records'",
    );
    sql(
      "UPDATE assistant.storage_limits SET max_rows=512 WHERE relation_name='preferences'",
    );
    for (let i = 1; i <= 8; i++)
      writeFileSync(
        join(automatic, 'assistant-auto-2000010' + i + '.dump'),
        'older',
      );
    writeFileSync(join(automatic, 'manual.dump'), 'manual');
    run(
      'run',
      '--rm',
      '--no-deps',
      '--entrypoint',
      'bash',
      'postgres-backup',
      '-c',
      'if PGDATABASE=missing_fixture bash /opt/assistant/backup.sh once 2>/tmp/failure; then exit 1; fi; grep -q missing_fixture /tmp/failure',
    );
    assert.equal(
      readdirSync(automatic).filter((file) => file.endsWith('.dump')).length,
      9,
    );
    assert.equal(
      readdirSync(automatic).includes('.assistant-incomplete'),
      false,
    );
    run(
      'up',
      '-d',
      '--no-deps',
      '--wait',
      '--wait-timeout',
      '45',
      'postgres-backup',
    );
    const backups = () =>
      readdirSync(automatic)
        .filter((file) => file.startsWith('assistant-auto-'))
        .sort();
    const kept = backups();
    assert.equal(kept.length, 7);
    assert.equal(kept[0], 'assistant-auto-20000103.dump');
    assert.equal(
      readFileSync(join(automatic, 'manual.dump'), 'utf8'),
      'manual',
    );
    run(
      'exec',
      '-T',
      'postgres-backup',
      'bash',
      '/opt/assistant/backup.sh',
      'once',
    );
    assert.deepEqual(backups(), kept);
    copyFileSync(join(automatic, kept[6]), archive);
    run('cp', archive, 'postgres:/tmp/recovery.dump');
    run(
      'exec',
      '-T',
      '--user',
      'root',
      'postgres',
      'chown',
      'postgres:postgres',
      '/tmp/recovery.dump',
    );
    inside('chmod', '600', '/tmp/recovery.dump');
    inside('createdb', 'restored');
    inside(
      'pg_restore',
      '--single-transaction',
      '--exit-on-error',
      '-d',
      'restored',
      '/tmp/recovery.dump',
    );
    await check('restored', async (repo, pool) => {
      const events = new PostgresEvents(pool);
      assert.deepEqual(
        (await events.manage(a, 'review')).map((row) => row.kind).sort(),
        ['audit', 'consent', 'trace'],
      );
      assert.deepEqual(
        (await events.manage(a, 'stopTracing')).map((row) => row.kind),
        ['audit'],
      );
      assert.deepEqual(await events.manage(a, 'clearAudit'), []);
      const records = new PostgresRecords(pool);
      assert.equal((await records.list(a, 'history')).length, 98);
      assert.equal((await records.list(a, 'memory')).length, 20);
      await records.remove(a, 'history');
      await records.remove(a, 'memory');
      assert.equal((await records.list(a, 'history')).length, 0);
      assert.equal((await records.list(a, 'memory')).length, 0);
      assert.equal((await records.list(b, 'memory')).length, 1);
      assert.equal(await repo.read(a), 'on-first');
      await repo.clear(a);
      assert.equal(await repo.read(a), null);
      assert.equal(await repo.read(b), 'name');
    });
    // Only corrupt the disposable test ledger after verifying the backup.
    inside(
      'psql',
      '-X',
      '-d',
      'assistant',
      '-c',
      "UPDATE assistant.migrations SET digest='fixture-drift' WHERE version=1",
    );
    const drift = inside(
      'sh',
      '-c',
      'if sh /opt/assistant/apply.sh 2>&1; then exit 1; fi',
    );
    assert.match(drift, /Migration checksum mismatch/);
    console.log(
      'Verified migration replay, quotas, owner isolation, recreation, automatic backup rotation, restore and deletion.',
    );
  } finally {
    try {
      if (started) run('down', '--volumes', '--timeout', '10');
    } finally {
      for (const file of files) rmSync(file, { force: true });
      for (const file of readdirSync(automatic)) rmSync(join(automatic, file));
      rmdirSync(automatic);
      rmdirSync(dir);
    }
  }
}
void verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
