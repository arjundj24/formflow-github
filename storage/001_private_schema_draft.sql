-- DRAFT ONLY. Do not apply to a production project yet.
-- Server-side direct PostgreSQL access; never expose these tables via the Data API.
-- Access is denied to public/anon/authenticated roles. A separate least-privileged
-- server database role and its grants must be designed before deployment.
CREATE SCHEMA formflow_private;
REVOKE ALL ON SCHEMA formflow_private FROM PUBLIC, anon, authenticated;

CREATE TABLE formflow_private.users (
  id text PRIMARY KEY,
  email_normalized text NOT NULL UNIQUE,
  record jsonb NOT NULL CHECK (jsonb_typeof(record) = 'object')
);
CREATE TABLE formflow_private.workspaces (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES formflow_private.users(id),
  record jsonb NOT NULL CHECK (jsonb_typeof(record) = 'object')
);
CREATE TABLE formflow_private.sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES formflow_private.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  record jsonb NOT NULL CHECK (jsonb_typeof(record) = 'object')
);
CREATE INDEX formflow_sessions_expiry ON formflow_private.sessions (expires_at);
CREATE TABLE formflow_private.events (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES formflow_private.workspaces(id),
  public_slug text UNIQUE,
  record jsonb NOT NULL CHECK (jsonb_typeof(record) = 'object')
);
CREATE INDEX formflow_events_workspace ON formflow_private.events (workspace_id);
CREATE TABLE formflow_private.registrations (
  id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES formflow_private.events(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('confirmed', 'waitlisted', 'cancelled')),
  email_normalized text,
  phone_normalized text,
  record jsonb NOT NULL CHECK (jsonb_typeof(record) = 'object')
);
-- Cancelled registrations do not occupy a duplicate slot. All writers must
-- normalize exactly as the application does before inserting these columns.
CREATE UNIQUE INDEX formflow_reg_active_email ON formflow_private.registrations (event_id, email_normalized)
  WHERE status <> 'cancelled' AND email_normalized IS NOT NULL;
CREATE UNIQUE INDEX formflow_reg_active_phone ON formflow_private.registrations (event_id, phone_normalized)
  WHERE status <> 'cancelled' AND phone_normalized IS NOT NULL;
CREATE INDEX formflow_reg_event_status ON formflow_private.registrations (event_id, status);

ALTER TABLE formflow_private.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE formflow_private.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE formflow_private.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE formflow_private.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE formflow_private.registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA formflow_private FROM PUBLIC, anon, authenticated;
-- No RLS policy or API grant is included: browser clients must not read these.
-- Future migrations must account for activity, feedback, team membership,
-- imports, backups, reminders, deletes and all existing app features.
