-- D1 database "vibe-orders" (see workers/video-orders.js)
CREATE TABLE IF NOT EXISTS orders (
    id        TEXT PRIMARY KEY,
    status    TEXT NOT NULL CHECK (status IN ('draft', 'paid', 'making', 'held', 'failed', 'sent')),
    scene     TEXT,
    to_name   TEXT,
    from_name TEXT,
    message   TEXT,
    photo     TEXT,
    email     TEXT,
    session   TEXT UNIQUE,
    note      TEXT,
    visitor   TEXT,
    tries     INTEGER NOT NULL DEFAULT 0,
    created   INTEGER NOT NULL,
    paid      INTEGER,
    updated   INTEGER
);
CREATE INDEX IF NOT EXISTS orders_status ON orders (status, paid);
