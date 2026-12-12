CREATE TABLE IF NOT EXISTS manager_ticks (
 scheduled_ms INTEGER PRIMARY KEY,
 started_ms INTEGER NOT NULL,
 finished_ms INTEGER,
 outcome TEXT NOT NULL,
 counts TEXT
);
CREATE TABLE IF NOT EXISTS manager_budget (
 bucket TEXT PRIMARY KEY,
 value INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS manager_sessions (
 digest TEXT PRIMARY KEY,
 expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS manager_followups (
 target_id TEXT NOT NULL,
 run_id TEXT NOT NULL,
 attempt INTEGER NOT NULL,
 payload TEXT NOT NULL,
 checked_ms INTEGER NOT NULL,
 PRIMARY KEY (target_id,run_id,attempt)
);

CREATE TABLE IF NOT EXISTS manager_goals (
 target TEXT PRIMARY KEY REFERENCES manager_projects(id),
 version INTEGER NOT NULL,
 path TEXT, digest TEXT, changed_ms INTEGER NOT NULL
);
-- Invalidate outstanding leases atomically, including on cancellation.
CREATE TRIGGER IF NOT EXISTS goal_create AFTER INSERT ON manager_goals BEGIN
 UPDATE manager_projects SET rev=rev+1,lease=NULL,lease_at=NULL,lease_until=NULL
 WHERE id=NEW.target;
END;
CREATE TRIGGER IF NOT EXISTS goal_edit AFTER UPDATE ON manager_goals BEGIN
 UPDATE manager_projects SET rev=rev+1,lease=NULL,lease_at=NULL,lease_until=NULL
 WHERE id=NEW.target;
END;
