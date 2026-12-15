# FormFlow → Supabase: migration in progress

## Status

Not connected. The Supabase project has been checked and its public schema has no user tables. No persistent data or migrations have been applied. A temporary-table test with fake records was run and removed automatically. The existing application still uses the local JSON file and is not safe for real registrations on ephemeral hosting.

The current code loads an entire database into a shared in-memory object, then schedules a full-file save after a delay. Handlers mutate that object directly. Replacing that write with an asynchronous whole-database upload would lose writes on crashes and allow concurrent processes to overwrite each other. It would also falsely report successful registrations before a durable save. Do not enable such a shortcut.

## Safety work completed

- On malformed or unreadable local database data, the server now refuses to start instead of silently starting empty. A file with an invalid top-level structure is also rejected.
- `FF_STORAGE_BACKEND=supabase` fails closed: it cannot quietly use the local filesystem while the adapter is unimplemented.
- `npm run test:storage-safety` runs isolated startup checks using disposable temporary folders.
- A preliminary PostgreSQL transaction helper has been added but is **not wired into the application**. Simulated-driver tests cover commit, rollback and an uncertain commit. These are not tests against PostgreSQL.
- A draft private PostgreSQL schema and a draft registration insert adapter are in `app/storage/`. They are **not applied or connected**. The draft uses a row lock and database uniqueness indexes, and explicitly refuses unsupported team registrations. Mock tests pass; a temporary-table SQL test checked the partial unique-index rule against the connected PostgreSQL instance. This is not an end-to-end integration test and does not prove concurrency safety.
- The current single-process form now checks duplicates inside its event lock and enforces the configured waitlist cap; disposable-server tests check concurrent duplicate submissions. This lock is not sufficient for multiple processes or a Supabase deployment.

## Work required before using real registrations

1. Design a private, least-privilege PostgreSQL schema for accounts, workspaces, sessions, events, registrations and related objects. Keep secrets server-side; do not expose organiser data via an anonymous Data API.
2. Replace direct object mutations with awaited, transactional data operations, including capacity and duplicate-registration checks. Transactions must work across concurrent processes, not just the existing in-memory locks.
3. Handle Google login, sessions, reminders, backup/restore and tenant isolation against the new store. Existing per-user Google Drive storage is a separate requested feature, not supplied by this database.
4. Add a deliberate, non-destructive import path for existing JSON data, with a tested rollback/export procedure. Do not import local demo records into the user's project unless explicitly requested.
5. Test startup, save failure, restart, concurrency, authentication and cross-workspace isolation with disposable data. Only then apply reviewed migrations to the user's project.
6. Configure credentials privately on the deployment host; never commit them to GitHub or paste them into chat.

The user's project region is Ireland; this is a latency consideration for users in India, not a reason to create or delete a project without permission.
