# FormFlow — working app

A real server, real persistence, real shareable links. Not a mock-up.

**Deploying it for real users? Read [`../DEPLOY.md`](../DEPLOY.md)** — free
hosting, Google sign-in, nightly Drive backups, in that order.

```
cd app
node server.js          # → http://localhost:4173
```

No dependencies. Node 18+ (uses built-in `fetch` only in the test file).

Tests:

```
node import-tests.js    # 47 offline tests: CSV parsing, mapping, dedupe, capacity, cert ids
node api-tests.js       # 55 live tests against a running server
node v3-tests.js        # 102 offline tests: accounts, scheduling, clashes, waitlist queue
node v3-api-tests.js    # 72 live tests: v3 routes
node embed-tests.js     # 24 offline tests: embed sandbox
node offsite-tests.js   # 15 offline tests: off-site backup, using a fake rclone
```

## Off-site backups

Local snapshots live on the same disk as the database. To keep a copy that
survives the machine, point the app at the club's own Drive:

```bash
FF_OFFSITE_REMOTE=gdrive:formflow-backups
```

Full instructions, including the Google 7-day token trap that silently breaks
this after a week: **`docs/offsite-setup.md`**.

The suite records check-ins and imports, so reset the demo data before a clean run:
`node reset.js` (server stopped) then start the server again.

---

## What's running

| URL | What it is |
|---|---|
| `/` | Organiser console — dashboard, participants, check-in, certificates, share, failure lab |
| `/r/TF27` | **Participant registration page.** Open in a second tab. No account required. |
| `/v/<certId>` | Public certificate verification page |
| `/api/...` | JSON API |

**The thing worth trying:** open `/` and `/r/TF27` side by side. Register on the participant page,
then reload the participants list. The row appears. The QR ticket it issues works at the check-in desk.

---

## Files

```
app/
  server.js        API + static server, in-memory mutex, atomic JSON persistence
  core.js          Shared logic: HMAC tickets, phone/email normalisation, CSV escaping,
                   validation, deadline checks, duplicate detection
  api-tests.js     39 live API tests — node api-tests.js
  reset.js         Clear demo data
  public/
    index.html     The whole front-end (organiser + participant + verify)
    vendor/        qrcode.js, jsQR (offline — no CDN)
  data/db.json     Persisted state, written atomically
```

`core.js` is the **same file** used by the standalone prototype and the Node tests. The browser and
the server cannot disagree about what a valid ticket is.

---

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness + row counts |
| GET | `/api/events/TF27` | Organiser view — **includes** the signing secret |
| GET | `/api/public/events/TF27` | Participant view — **never** includes the secret |
| POST | `/api/events/TF27/register` | Submit a registration |
| GET | `/api/events/TF27/registrations` | Participant list + counts |
| POST | `/api/events/TF27/registrations/:id/cancel` | Cancel + auto-promote from waitlist |
| POST | `/api/events/TF27/checkin` | Scan a ticket |
| POST | `/api/events/TF27/certificates/issue` | Issue to everyone checked in |
| POST | `/api/events/TF27/publish` | Edit event, bump schema version |
| GET | `/api/events/TF27/export.csv` | CSV with BOM + formula neutralisation |
| GET | `/api/verify/:certId` | Certificate verification |
| POST | `/api/events/TF27/import/preview` | **Dry run** a CSV: headers, guessed mapping, duplicates, capacity plan. Writes nothing. |
| POST | `/api/events/TF27/import` | Commit an import. `mode: "replace" \| "append"`, `rebalance: bool`. Marks the later duplicate as `cancelled · duplicate` rather than deleting it. |
| POST | `/api/events/TF27/rebalance` | Re-run seat assignment after a capacity change (earliest submission wins). |
| GET | `/api/events/TF27/sample-export.csv` | A realistic 14-row Google Forms export, used by the "Try a sample export" button. |

---

## Test results

```
node api-tests.js      →  39 / 39 passed
```

Covering: secret never leaking to the participant payload, forged signatures, cross-event ticket
replay, 25 concurrent registrations, 3 concurrent scans of one ticket, oversized bodies, malformed
JSON, path traversal, CSV injection, no-show certificate refusal, double-cancel idempotency.

Browser end-to-end (Playwright): registration from a second tab → appears in the organiser list →
check-in → certificate → verification page. All 6 tabs render with no page errors, no console errors
beyond deliberately-triggered 4xx responses, and no layout overflow at 390px.

While building this, testing caught three real bugs:
1. `require` of a script that only set a global — `FF` was `undefined`, server wouldn't boot.
2. A BOM test asserting on `Response.text()`, which strips the BOM during UTF-8 decode.
   The server was correct; the test was wrong.
3. (Earlier prototype) a temporal-dead-zone error that silently broke the certificates view.

---

## What this still is not

Honest limits, unchanged from the prototype:

- **Storage is a JSON file, not Google Sheets.** The store interface matches what `values.append`
  will need, but the Sheets backend is unwritten. This is the next real piece of work.
- **No authentication.** Anyone who can reach the server can act as an organiser. In the real design
  this is Google Identity + `drive.file`, which is why the server holds no passwords.
- **Offline check-in is only half solved.** The signature verifies without the network, but recording
  the scan needs the API. Batch-and-sync is unbuilt — and it is the difference between working at a
  quiet desk and working at a 180-person crush.
- **Single process.** The mutex is in-memory. Correct for one organiser's event; not for a cluster.
- **Scale.** Comfortable to ~1,000–2,000 rows.

---

## Reset

```
node reset.js    # then restart the server
```
