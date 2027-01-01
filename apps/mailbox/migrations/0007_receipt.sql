-- A run's word that it has read a file (src/receipts.ts; paulgsc/some-ui#4724,
-- C3225; owner, 2027-01-01: "once it's been read by the routine, ... it's
-- flushed from mailbox and just lives on the server"). One row per run and
-- live copy, never changed: a file put back is a copy of its own, under a new
-- seq, so what was read before it left says nothing of it. `readers` is how
-- many runs the file is for, so the copy is read by all once it has that many
-- rows. It adds a table and touches no other, so what is live, archived or
-- asked for stays as it is.
CREATE TABLE receipt (
  seq          INTEGER NOT NULL,                   -- the item's, while live
  reader       TEXT NOT NULL,                      -- one of stays.ts's READERS
  readers      INTEGER NOT NULL CHECK (readers >= 1),
  read_at      TEXT NOT NULL,                      -- RFC3339 ms Z
  PRIMARY KEY (seq, reader)
);
CREATE TRIGGER receipt_is_append_only_update BEFORE UPDATE ON receipt
  BEGIN SELECT RAISE(ABORT, 'receipt is append-only'); END;
CREATE TRIGGER receipt_is_append_only_delete BEFORE DELETE ON receipt
  BEGIN SELECT RAISE(ABORT, 'receipt is append-only'); END;
