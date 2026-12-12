-- Re-runnable; one binding per owner. The application does not create tables on requests.
CREATE TABLE IF NOT EXISTS friday_projects (id TEXT PRIMARY KEY, sealed TEXT NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS friday_sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS friday_session_expiry ON friday_sessions(expires);
CREATE TABLE IF NOT EXISTS friday_limits (bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS friday_limit_expiry ON friday_limits(expires);
