CREATE TABLE IF NOT EXISTS care_events (
  revision INTEGER PRIMARY KEY CHECK (revision > 0),
  command_id TEXT NOT NULL UNIQUE,
  actor TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  effective_at TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload))
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS care_event_no_update
BEFORE UPDATE ON care_events BEGIN SELECT RAISE(ABORT, 'immutable event'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS care_event_no_delete
BEFORE DELETE ON care_events BEGIN SELECT RAISE(ABORT, 'immutable event'); END;
