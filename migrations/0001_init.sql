-- Stan wydarzenia: jedno wiersz. epoch rośnie przy resecie (klient po nim zapomina swoje głosy).
CREATE TABLE IF NOT EXISTS state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  active_q INTEGER,            -- NULL = nic aktywnego
  show_results INTEGER NOT NULL DEFAULT 0,
  epoch INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO state (id, active_q, show_results, epoch, updated_at)
VALUES (1, NULL, 0, 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));

-- Jedna karta na osobę i pytanie (pilnuje „1 głos na pytanie”).
CREATE TABLE IF NOT EXISTS ballots (
  q INTEGER NOT NULL,
  voter TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (q, voter)
);

-- Wybrane opcje (przy wielokrotnym wyborze kilka wierszy na kartę).
CREATE TABLE IF NOT EXISTS votes (
  q INTEGER NOT NULL,
  voter TEXT NOT NULL,
  opt INTEGER NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (q, voter, opt)
);
CREATE INDEX IF NOT EXISTS votes_q ON votes (q);

-- Dobrowolny kontakt z pytania „Co dalej?” (jedyne dane osobowe w bazie).
CREATE TABLE IF NOT EXISTS contacts (
  voter TEXT PRIMARY KEY,
  kontakt TEXT NOT NULL,
  zgoda INTEGER NOT NULL,
  at TEXT NOT NULL
);
