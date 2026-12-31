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
