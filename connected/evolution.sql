CREATE TABLE IF NOT EXISTS friday_pulses(slot INTEGER PRIMARY KEY, received INTEGER NOT NULL, outcome TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS friday_trials (
 candidate TEXT NOT NULL, cycle TEXT NOT NULL, slot INTEGER NOT NULL, stage TEXT NOT NULL,
 baseline INTEGER, score INTEGER, result TEXT NOT NULL,
 PRIMARY KEY(candidate,cycle,slot)
);
CREATE TABLE IF NOT EXISTS friday_quarantine (
 candidate TEXT NOT NULL, cycle TEXT NOT NULL, reason TEXT NOT NULL, PRIMARY KEY(candidate,cycle)
);
