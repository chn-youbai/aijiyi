CREATE TABLE IF NOT EXISTS mcp_links(
 id TEXT PRIMARY KEY, expires INTEGER NOT NULL, writable INTEGER NOT NULL,
 config TEXT NOT NULL, snapshot TEXT NOT NULL, revision TEXT NOT NULL,
 claim TEXT UNIQUE, claim_box TEXT, claim_until INTEGER,
 ticket TEXT UNIQUE, ticket_box TEXT, ticket_until INTEGER, binding TEXT
)
