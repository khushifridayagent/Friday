-- Dedicated single-owner database. No credentials, notebook text, provider prompts, or GitHub logs.
CREATE TABLE IF NOT EXISTS manager_projects (
  id TEXT PRIMARY KEY,
  repo TEXT NOT NULL, branch TEXT NOT NULL, workflow TEXT NOT NULL,
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  rev INTEGER NOT NULL DEFAULT 1, lease_seq INTEGER NOT NULL DEFAULT 0,
  lease TEXT, lease_at INTEGER, lease_until INTEGER, last_attempt INTEGER,
  next_due INTEGER NOT NULL, checked_at INTEGER,
  failures INTEGER NOT NULL DEFAULT 0, workflow_id TEXT,
  high_json TEXT, latest_json TEXT, issue_json TEXT, history_json TEXT NOT NULL DEFAULT '[]',
  UNIQUE(repo,branch,workflow)
);
CREATE INDEX IF NOT EXISTS manager_projects_due ON manager_projects(enabled,next_due,last_attempt,id);
