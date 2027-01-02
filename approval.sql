CREATE TABLE IF NOT EXISTS device_approval(id TEXT PRIMARY KEY, public_key TEXT NOT NULL, expires INTEGER NOT NULL, envelope TEXT);
