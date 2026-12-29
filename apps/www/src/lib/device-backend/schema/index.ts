/**
 * The on-device database's schema: the subset of paulgsc/server's
 * `migrations/` the device backend serves, copied column for column (subject
 * included), so a row here is one `file_host` could take verbatim. Each table
 * names its source migration and anything left out.
 *
 * Five tables are the device's own: `device_leetype_session_file` (migration
 * 4), the LeetType session files picked from storage, which no server serves
 * (`content-store`); `device_shelf_copy` (10), Korean's shelf as home holds it
 * (`shelf-cache`); `device_session_left` (11), which study sessions left the
 * phone, once home held them or let go by hand (`sessions-left`);
 * `device_shelf_removed` (12), what was removed from that shelf by hand and
 * waits for home (`shelf-removed`); and
 * `device_home_answer` (6), the `ETag` the sync from home last read at each
 * address (`home-sync`). Migration 7 drops the phone's copy of home's
 * Leetype rounds (`leetype_round` and the tables beside it, from 1 and 2),
 * which nothing on the phone read. Migration 8 drops `presence_leases`
 * (from 1), which nothing on the phone read either. Migration 9 drops
 * `device_storage_notice` (from 3), which nothing wrote to since 7.
 *
 * Migrations are append-only, numbered by `PRAGMA user_version`. Never edit a
 * shipped entry: a phone that ran it will not run it again.
 */
import type { SqlDriver } from "@/lib/device-backend/sql"
import { num, one } from "@/lib/device-backend/sql"

const MIGRATIONS: ReadonlyArray<string> = [
  // 1 - sessions (20260805000300 as rebuilt by 20260906000900 and
  // 20260910000100), learner_shelf (20260929000200, without its trigger on
  // `account`), curriculum (20260924001300 + 20260927000100), leetype
  // (20260929000100 + 20260929000300), presence_leases (20260826000800).
  `
  CREATE TABLE sessions (
      id                TEXT    PRIMARY KEY,
      subject_id        TEXT    NOT NULL,
      name              TEXT    NOT NULL,
      status            TEXT    NOT NULL,
      origin            TEXT    NOT NULL,
      layout_mode       TEXT    NOT NULL,
      total_duration_ms INTEGER NOT NULL,
      created_at        TEXT    NOT NULL,
      updated_at        TEXT    NOT NULL,
      started_at        TEXT,
      completed_at      TEXT,
      final_elapsed_ms  INTEGER,
      activities        TEXT    NOT NULL,
      scenes            TEXT    NOT NULL,
      layout            TEXT
  );
  CREATE INDEX idx_sessions_started_at ON sessions(started_at);
  CREATE INDEX idx_sessions_completed_at ON sessions(completed_at);
  CREATE INDEX idx_sessions_status ON sessions(subject_id, status, updated_at DESC);
  CREATE UNIQUE INDEX idx_sessions_one_unstarted_system_proposal
  ON sessions (subject_id)
  WHERE origin = 'system' AND started_at IS NULL AND status IN ('paused', 'scheduled', 'draft');

  CREATE TABLE learner_shelf (
      subject_id   TEXT NOT NULL,
      activity_id  TEXT NOT NULL CHECK (activity_id IN ('topik', 'leetype')),
      key          TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      saved_at     TEXT NOT NULL,
      body         TEXT NOT NULL,
      PRIMARY KEY (subject_id, activity_id, key)
  );

  CREATE TABLE curriculum (
      key              TEXT    PRIMARY KEY,
      activity_id      TEXT    NOT NULL,
      level            TEXT    CHECK (level IS NULL OR level IN ('beginner', 'intermediate', 'advanced')),
      display_name     TEXT    NOT NULL,
      description      TEXT    NOT NULL,
      batch_count      INTEGER NOT NULL,
      total_questions  INTEGER NOT NULL,
      total_messages   INTEGER NOT NULL,
      tags             TEXT,
      published_at     TEXT    NOT NULL,
      version          INTEGER NOT NULL,
      content_hash     TEXT    NOT NULL,
      body             TEXT    NOT NULL,
      retired_at       TEXT
  );
  CREATE INDEX idx_curriculum_published_at ON curriculum(published_at);
  CREATE INDEX idx_curriculum_activity_level ON curriculum(activity_id, level);
  CREATE INDEX idx_curriculum_listed ON curriculum(key) WHERE retired_at IS NULL;

  CREATE TABLE leetype_round (
      id           TEXT    PRIMARY KEY,
      language     TEXT    NOT NULL CHECK (language = 'rust'),
      published_at TEXT    NOT NULL,
      version      INTEGER NOT NULL,
      content_hash TEXT    NOT NULL,
      retired_at   TEXT,
      body         TEXT    NOT NULL
  );
  CREATE INDEX idx_leetype_round_listed ON leetype_round(id) WHERE retired_at IS NULL;
  CREATE TABLE leetype_round_witness (
      round_id       TEXT    NOT NULL REFERENCES leetype_round(id) ON DELETE CASCADE,
      member_index   INTEGER NOT NULL,
      proposition_id TEXT    NOT NULL,
      admissible     INTEGER NOT NULL CHECK (admissible IN (0, 1)),
      PRIMARY KEY (round_id, member_index)
  );
  CREATE INDEX idx_leetype_round_witness_proposition ON leetype_round_witness(proposition_id, round_id);
  CREATE TABLE leetype_round_run (
      round_id     TEXT NOT NULL REFERENCES leetype_round(id) ON DELETE CASCADE,
      content_hash TEXT NOT NULL,
      variant      TEXT NOT NULL CHECK (variant = 'A' OR variant GLOB 'd[0-9]'),
      bounds       TEXT NOT NULL CHECK (bounds IN ('before', 'after')),
      sizes        TEXT NOT NULL,
      result       TEXT NOT NULL,
      recorded_at  TEXT NOT NULL,
      PRIMARY KEY (round_id, variant, bounds)
  );

  CREATE TABLE presence_leases (
      subject_id   TEXT NOT NULL,
      context_key  TEXT NOT NULL,
      observed_at  TEXT NOT NULL,
      PRIMARY KEY (subject_id, context_key)
  );
  `,
  // 2 - device only: the rounds the sync from home wrote
  // (`content-store`'s `RoundOrigin`).
  `
  CREATE TABLE device_round_from_home (
      round_id TEXT PRIMARY KEY REFERENCES leetype_round(id) ON DELETE CASCADE
  );
  `,
  // 3 - device only. `device_round_retired` kept the bundled seed from
  // restoring a round home retired; 5 drops it with the seed. The notice is
  // one row.
  `
  CREATE TABLE device_round_retired (
      round_id TEXT PRIMARY KEY
  );
  CREATE TABLE device_storage_notice (
      id     INTEGER PRIMARY KEY CHECK (id = 1),
      rounds INTEGER NOT NULL
  );
  `,
  // 4 - device only: LeetType session files picked from storage, by the
  // file's name (`content-store`'s `keepSessionFile`).
  `
  CREATE TABLE device_leetype_session_file (
      name         TEXT PRIMARY KEY,
      title        TEXT NOT NULL,
      one_line     TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      body         TEXT NOT NULL,
      picked_at    TEXT NOT NULL
  );
  `,
  // 5 - device only: the bundled seed is retired (canon Rem. 11.7), and
  // with it the only reader of `device_round_retired`.
  `
  DROP TABLE device_round_retired;
  `,
  // 6 - device only: the sync's `ETag` per address, with the body it named;
  // or, where that body is kept in its own table (a lesson's, in
  // `curriculum`), the body's digest instead.
  `
  CREATE TABLE device_home_answer (
      url  TEXT PRIMARY KEY,
      etag TEXT NOT NULL,
      hash TEXT,
      body TEXT,
      CHECK ((hash IS NULL) <> (body IS NULL))
  );
  `,
  // 7 - the phone's copy of home's Def. 1.7 rounds goes (#2032): no surface
  // has played one since #1941, and every row was a copy of home's corpus,
  // which home keeps, never one the person made. Each table that names
  // `leetype_round` goes before it. Only a round's runs kept their `body` in
  // `device_home_answer` (a lesson's is kept by digest), so those rows go too.
  `
  DELETE FROM device_home_answer WHERE body IS NOT NULL;
  DROP TABLE device_round_from_home;
  DROP TABLE leetype_round_run;
  DROP TABLE leetype_round_witness;
  DROP TABLE leetype_round;
  `,
  // 8 - the phone's presence leases go (owner, 2026-12-05: "Phone only,
  // retire presence and the web nudge"). Nothing on the phone ever read one:
  // the phone's nudge is its own local notification, and only home's web
  // push read a lease. Each row was a session id and when it was last on
  // screen, never a record the person made.
  `
  DROP TABLE IF EXISTS presence_leases;
  `,
  // 9 - device only: the notice of bundled Leetype rounds an earlier start
  // removed. 7 took its last writer with the rounds, and the owner confirmed
  // (2026-10-31, #2344) that every phone has opened a build from that change
  // or later, so none waits to be shown.
  `
  DROP TABLE device_storage_notice;
  `,
  // 10 - device only: Korean's shelf as home holds it, bodies included, to
  // play away from home (`shelf-cache`), under the pairing it was read or
  // sent under. `learner_shelf` keeps what home doesn't hold (#4277).
  `
  CREATE TABLE IF NOT EXISTS device_shelf_copy (
      pairing      TEXT NOT NULL,
      key          TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      saved_at     TEXT NOT NULL,
      body         TEXT NOT NULL,
      PRIMARY KEY (pairing, key)
  );
  `,
  // 11 - device only: which study sessions left the phone, on their own once
  // home held them or let go by hand (`sessions-left`, #4363, #4506), written
  // with the delete of each.
  `
  CREATE TABLE IF NOT EXISTS device_session_left (
      id         TEXT PRIMARY KEY,
      home_id    TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT,
      updated_at TEXT NOT NULL,
      pairing    TEXT NOT NULL,
      scope      TEXT,
      listed     INTEGER NOT NULL CHECK (listed IN (0, 1)),
      let_go     INTEGER NOT NULL DEFAULT 0 CHECK (let_go IN (0, 1))
  );
  `,
  // 12 - device only: what was removed from Korean's shelf by hand and waits
  // for home (`shelf-removed`, #4522), written with the delete of each item.
  `
  CREATE TABLE IF NOT EXISTS device_shelf_removed (
      pairing      TEXT NOT NULL,
      key          TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      seen_at      TEXT,
      asked_at     TEXT,
      PRIMARY KEY (pairing, key, content_hash)
  );
  `,
]

const AUTO_VACUUM_FULL = 1

/** The schema version a fully migrated database reports. */
const SCHEMA_VERSION = MIGRATIONS.length

/**
 * Brings `db` up to `SCHEMA_VERSION`, one migration per transaction, and
 * turns on foreign keys (a per-connection setting in SQLite, so every open
 * sets it).
 *
 * First, `auto_vacuum = FULL`, so deleted rows' pages leave the file Android
 * backs up at each commit. A new database takes it before its first table; an
 * existing one also needs a `VACUUM` to rebuild, once. That is best effort:
 * if it fails, the app still opens and the next start tries again.
 */
export async function migrate(db: SqlDriver): Promise<void> {
  const row = await one(db, "PRAGMA user_version")
  const current = row === null ? 0 : num(row, "user_version")
  const vacuum = await one(db, "PRAGMA auto_vacuum")
  if (vacuum === null || num(vacuum, "auto_vacuum") !== AUTO_VACUUM_FULL) {
    await db.exec("PRAGMA auto_vacuum = FULL")
    if (current > 0) {
      try {
        await db.exec("VACUUM")
      } catch {
        // Ignored: best effort, as above: the app opens, and the next start
        // vacuums again.
      }
    }
  }
  await db.exec("PRAGMA foreign_keys = ON")
  for (let index = current; index < SCHEMA_VERSION; index++) {
    const sql = MIGRATIONS[index] ?? ""
    await db.transaction(async () => {
      await db.exec(sql)
      // `PRAGMA` takes no bound parameters; `index + 1` is ours.
      await db.exec(`PRAGMA user_version = ${index + 1}`)
    })
  }
}
