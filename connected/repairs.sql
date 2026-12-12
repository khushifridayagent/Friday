CREATE TABLE IF NOT EXISTS friday_repairs (
  job TEXT PRIMARY KEY, target TEXT NOT NULL, revision INTEGER NOT NULL,
  branch TEXT NOT NULL, status TEXT NOT NULL, updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS friday_repairs_target ON friday_repairs(target,updated);
