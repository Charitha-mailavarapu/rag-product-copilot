CREATE EXTENSION IF NOT EXISTS vector;

-- What the app can search ---------------------------------------------------

CREATE TABLE IF NOT EXISTS documents (
    id SERIAL PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    collection TEXT NOT NULL CHECK (collection IN ('company', 'guides', 'uploads')),
    kind TEXT NOT NULL,
    access TEXT NOT NULL CHECK (access IN ('everyone', 'finance', 'people')),
    status TEXT NOT NULL DEFAULT 'current',
    replaced_by TEXT,
    source TEXT,
    updated DATE NOT NULL
);

-- A document is cut into passages, because a question is usually about one part of it.
CREATE TABLE IF NOT EXISTS passages (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents ON DELETE CASCADE,
    position INTEGER NOT NULL,
    heading TEXT NOT NULL,
    text TEXT NOT NULL,
    meaning VECTOR(384) NOT NULL,
    -- Postgres keeps the word index up to date by itself. The heading counts more than the text.
    words TSVECTOR GENERATED ALWAYS AS (
        setweight(to_tsvector('english', heading), 'A') || setweight(to_tsvector('english', text), 'B')
    ) STORED,
    -- Where the passage is on the evidence map.
    x REAL NOT NULL DEFAULT 0,
    y REAL NOT NULL DEFAULT 0,
    UNIQUE (document_id, position)
);
CREATE INDEX IF NOT EXISTS passages_words ON passages USING gin (words);
-- There is no index on `meaning` on purpose. Comparing a few thousand vectors one by one takes
-- milliseconds and never misses a match. An approximate index (hnsw) is worth it from about
-- 50,000 passages, and it can miss results when most rows are hidden by permissions.

-- The plans -----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('staff', 'finance', 'people')),
    made_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    prototype JSONB
);

-- Each change to a plan makes a new revision, so an old version can always be shown again.
CREATE TABLE IF NOT EXISTS revisions (
    project_id UUID NOT NULL REFERENCES projects ON DELETE CASCADE,
    number INTEGER NOT NULL,
    made_by TEXT NOT NULL CHECK (made_by IN ('partner', 'person')),
    summary TEXT NOT NULL,
    verdict TEXT NOT NULL CHECK (verdict IN ('unsure', 'existing', 'software', 'mixed', 'ai')),
    verdict_reason TEXT NOT NULL,
    made_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, number)
);

-- Rows are never edited. A changed line ends in one revision and a new row starts in it.
CREATE TABLE IF NOT EXISTS items (
    id SERIAL PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects ON DELETE CASCADE,
    number INTEGER NOT NULL,
    section TEXT NOT NULL
        CHECK (section IN ('problem', 'people', 'needs', 'data', 'risks', 'measures')),
    text TEXT NOT NULL,
    origin TEXT NOT NULL CHECK (origin IN ('document', 'person', 'assumption')),
    passage_id INTEGER REFERENCES passages ON DELETE SET NULL,
    quote TEXT NOT NULL DEFAULT '',
    made_in INTEGER NOT NULL,
    gone_in INTEGER,
    CHECK (gone_in IS NULL OR gone_in >= made_in)
);
-- A plan cannot have two current lines with the same number.
CREATE UNIQUE INDEX IF NOT EXISTS items_current ON items (project_id, number) WHERE gone_in IS NULL;

CREATE TABLE IF NOT EXISTS messages (
    id SERIAL PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects ON DELETE CASCADE,
    author TEXT NOT NULL CHECK (author IN ('partner', 'person')),
    text TEXT NOT NULL,
    question TEXT,
    options JSONB NOT NULL DEFAULT '[]',
    -- How the search for this answer went, so that a person can check it later.
    search JSONB,
    made_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
