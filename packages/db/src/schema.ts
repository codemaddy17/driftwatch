/** Plain Postgres. Every statement is safe to run again on an existing database. */
export const SCHEMA = `
  CREATE TABLE IF NOT EXISTS repos (
    id       serial PRIMARY KEY,
    path     text NOT NULL UNIQUE,
    added_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS runs (
    id               serial PRIMARY KEY,
    repo_id          integer NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
    status           text NOT NULL CHECK (status IN ('ok', 'error')),
    error            text,
    from_tag         text,
    to_tag           text,
    upstream_changes integer,
    sites            integer,
    unresolved       integer,
    created_at       timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS findings (
    id       serial PRIMARY KEY,
    run_id   integer NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
    kind     text NOT NULL,
    symbol   text NOT NULL,
    detail   text NOT NULL,
    file     text NOT NULL,
    line     integer NOT NULL,
    "column" integer NOT NULL
  );
  CREATE TABLE IF NOT EXISTS users (
    id            serial PRIMARY KEY,
    email         text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    user_id    integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS email_tokens (
    token_hash text PRIMARY KEY,
    email      text NOT NULL,
    expires_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS attempts (
    key text NOT NULL,
    at  timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS attempts_by_key ON attempts (key, at);
  CREATE INDEX IF NOT EXISTS runs_by_repo ON runs (repo_id, id DESC);
  CREATE INDEX IF NOT EXISTS findings_by_run ON findings (run_id);
`;
