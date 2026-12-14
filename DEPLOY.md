> **Deployment warning:** Render free services use ephemeral storage. Restarts can erase live registrations, and periodic backups can miss recent changes. Do not use this configuration for real participant data until durable storage and recovery have been tested. Google login and outbound email require real account configuration and have not been verified on your deployment. GitHub Actions pings are best-effort and cannot guarantee an awake service.

# Deploying FormFlow — free, with Google sign-in

This guide explains the existing Render prototype, Google login and backup
configuration. **It is not yet a production-ready free deployment:** live data
needs durable storage, SMTP on Render free needs a supported solution, and all
integrations need end-to-end testing with your accounts.

---

## Stopping the 15-minute sleep (the reason people switch to Vercel)

A free Render service pauses after 15 quiet minutes and takes ~50 seconds to
wake. That is the one real annoyance of free hosting. Two fixes, both free, and
**you want both**:

**1. A ping every 10 minutes.** `.github/workflows/keepalive.yml` in this
repository does it. Push to GitHub, then:

- **Settings → Secrets and variables → Actions**, add:
  - `FF_URL` = `https://formflow-a1b2.onrender.com`
  - `FF_TICK_TOKEN` = a long random string (and add the same value in Render's
    environment variables)
- **Actions → keepalive → Run workflow** once to check it.

The ping hits `/api/internal/tick`, which runs a reminder pass. It can take
time when reminders are being sent; timing and delivery are not guaranteed. Without `FF_TICK_TOKEN` the endpoint refuses to do anything, so it can
never be used to mail people.

> GitHub's scheduler is best-effort. Runs can be delayed or missed, so the
> service may still sleep.

**2. A form that survives a cold start anyway.** If the very first visitor
lands during a sleep, the form now retries for up to a minute and shows
*"Waking the server up — this can take up to a minute on first visit."* instead
of falsely claiming the link is invalid. Only reads are retried; submissions are not automatically repeated because a lost response may follow a successful write.

These measures reduce cold-start disruption but cannot guarantee it will never occur.

> If you'd rather not depend on GitHub's scheduler, [cron-job.org](https://cron-job.org)
> can schedule a GET every 10 minutes to
> `https://your-app/api/internal/tick` with the header `X-Tick-Token: …`.

---

## Why not Vercel?

Fair question — it's the nicest deploy experience going, and it wakes instantly.
But for *this* app it isn't a hosting swap, it's a storage rewrite:

- Vercel functions have a **read-only filesystem** except `/tmp`, and `/tmp` is
  **per-instance and wiped** when the instance recycles. Their own docs say a
  file-based database "can't persist your application's data in a function".
  This app's entire database is one JSON file, so a participant's registration
  would vanish the moment their next request hit a different instance.
- Getting real persistence there means moving to a hosted Postgres (Supabase or
  Neon, free tier), moving sessions and rate-limits with it, and rewriting the
  reminder scheduler into the request path.
- Hobby cron jobs run **once a day**, so reminders would be late.
- Hobby is **non-commercial personal use only** — a club that collects fees is
  a grey area.

So: Vercel + Supabase is a legitimate next step if this ever outgrows one club,
and the code is structured for it. That migration has not been done yet; the keep-alive does not solve storage.

---

## What you need before you start

1. A GitHub account (free) — Render deploys from a repository.
2. The club's Google account (for the Drive backups and the sign-in).
3. About 30 minutes.

---

## Step 1 — Put the code on GitHub

```bash
cd path/to/extracted-project
git init
git add .
git commit -m "FormFlow"
git branch -M main
git remote add origin https://github.com/<you>/formflow.git
git push -u origin main
```

`.gitignore` already keeps `.env` and `data/db.json` out of the repository, so
your secrets and the demo data never go up.

---

## Step 2 — Create the web service

1. Sign in at <https://render.com> with GitHub.
2. **New → Web Service** → pick the repository.
3. Settings:
   - **Language:** Node
   - **Build command:** leave empty (there are no dependencies to install)
   - **Start command:** `node server.js`
   - **Instance type:** Free
   - **Region:** Singapore (closest to Kerala; Frankfurt also works)
4. **Create Web Service.** First deploy takes about a minute.

You get an address like `https://formflow-a1b2.onrender.com`. Open it and you
should see the login page. It won't work yet — that's next.

> `render.yaml` in the repo does all of this automatically if you'd rather use
> **New → Blueprint**.

---

## Step 3 — Google sign-in (this is the part people get stuck on)

### 3a. Create the OAuth client

1. Go to <https://console.cloud.google.com> and create a project (any name).
2. **APIs & Services → OAuth consent screen**
   - User type: **External**
   - App name: `FormFlow`, your email, and any support email
   - **Scopes:** leave the defaults. The app asks only for `openid email
     profile` — **name, email and profile picture. Nothing else.**
   - Save. You do **not** need to submit for verification — see the note below.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Application type: **Web application**
   - **Authorised JavaScript origins:** `https://formflow-a1b2.onrender.com`
   - **Authorised redirect URIs:** `https://formflow-a1b2.onrender.com/api/auth/google/callback`
     *(exactly this, no trailing slash — a mismatch here is the #1 cause of
     `redirect_uri_mismatch`)*
4. Copy the **Client ID** and **Client secret**.

### 3b. Give them to the app

In Render: **Environment → Add Environment Variable**

| Key | Value |
|---|---|
| `PUBLIC_URL` | `https://formflow-a1b2.onrender.com` |
| `GOOGLE_CLIENT_ID` | `…apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | `GOCSPX-…` |

Save. Render redeploys automatically. Open the site and **Continue with Google**
should now work.

### Testing and verification

If Google asks for test users, add the organisers who need to sign in on the
OAuth consent screen. Testing-mode access restrictions and verification prompts
depend on your app's publishing status, requested scopes and Google's current
rules. Do not assume everyone can sign in until you have tested a second account.
Never share the client secret or paste it into GitHub.

---

## Step 4 — Email

The app currently sends mail using SMTP. Render free web services restrict
outbound SMTP ports 25, 465 and 587, so **the default SMTP setup is not a
verified email solution on Render free**. A provider's HTTP email API would
need an integration in this app, or use a host that permits your SMTP port.
Do not assume confirmation emails or reminders will send until a real test
message is received. Participants can see their ticket on screen after a
successful registration, even when email is not configured.

---

## Step 5 — Storage: where the data actually lives

Three layers. You want all three, and two of them cost nothing.

### Layer 1 — the live database

One JSON file, `db.json`, stored on the server filesystem by default.

**The catch:** Render's free filesystem is ephemeral and data can be lost on
a restart or redeploy. Do not rely on it for real registrations.

### Layer 2 — the nightly Drive backup (does not replace durable storage)

The app already has this built in. No code, no rclone binary, no Google token
inside the app:

1. Open <https://script.google.com> **while signed in as the club account**.
2. New project → paste the whole of `docs/apps-script-backup.js`.
3. Change `SECRET` to a long random string. Save.
4. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Copy the `/exec` URL it gives you.
5. In Render, add:

| Key | Value |
|---|---|
| `FF_BACKUP_WEBHOOK` | the `…/exec` URL |
| `FF_BACKUP_TOKEN` | the same `SECRET` string |

When configured and successfully tested, the scheduled backup can send a copy to the club's Drive, in a folder called
**FormFlow Backups**, keeping the newest 30. Open the site's **Backups** panel
any time to see when it last succeeded, or hit **Back up now**.

Restoring is: download the newest `.json` from Drive, and upload it in the same
panel. That's the whole disaster-recovery story.

### Layer 3 — a persistent disk (paid; check current pricing)

Render offers persistent disks on eligible paid services; check the current
plan, price and disk availability before relying on one. Then add
`FF_DATA_DIR=/var/data` and point the disk at `/var/data`; the database survives
restarts and the Drive backup becomes belt-and-braces.

This does not meet a free-only requirement. A free durable-storage design remains to be built and tested.

### What about each organiser's own Google Drive?

That feature has **not** been built. The current Apps Script backup writes to
one shared club Drive and is not a substitute for per-user storage. A future
implementation should use the least-privileged `drive.file` scope where
suitable and confirm the applicable Google verification requirements. Keep
login records on the site as requested. Backups require an explicit privacy,
recovery and retention plan before use with real data.

---

## Step 6 — Check it's alive

```bash
curl https://formflow-a1b2.onrender.com/healthz
# {"ok":true,"build":"…","events":0,"regs":0,"t":"…"}
```

Render pings this automatically. A green service with a red health check means
the app crashed on boot — read the logs, it will say which setting is wrong.

---

## Custom domain (free if you're a student)

A `formflow-a1b2.onrender.com` address works but is hard to shout across a
campus. Two free routes:

- **GitHub Student Developer Pack** → a free `.me` or `.tech` domain for a year
  (plus $100 of Azure credit). <https://education.github.com/pack>
- **Cloudflare Registrar** — domains at wholesale price, no markup (a `.club`
  or `.xyz` is often under ₹300/year), with free DNS and HTTPS.

After pointing the domain at Render: **update both** the OAuth redirect URI in
Google and `PUBLIC_URL` in Render, or sign-in breaks.

---

## Before accepting real registrations

- Render free storage is **ephemeral**. A restart can erase the live database;
  scheduled Drive backups can miss recent changes and do not provide automatic
  recovery. Durable live storage and a tested restore procedure are required.
- GitHub Actions is best-effort. Pings may be delayed or missed, so the service
  may sleep and reminders may be late. SMTP on Render free is not yet solved.
- Google sign-in must be configured and tested with the intended accounts.
- Reminder retries reduce repeated sends, but an interrupted mail connection
  or lost database writes can still make delivery uncertain.

---

## Running it locally

**Test warning:** the current `npm test` includes live API tests that create and
change records on the server at port 4173. Run them only against a disposable
test database, never against real participant data.

```bash
cd formflow/app
cp .env.example .env          # fill in PUBLIC_URL + Google keys if you want sign-in
node server.js                # http://localhost:4173
```

The `.env` file is read automatically (real environment variables win). With no
`.env` at all the app still runs — Google sign-in says "not switched on", email
says "not configured", and nothing pretends otherwise.

Sample data is **off by default** now, so a fresh database starts empty with a
"create your first event" prompt. To get the demo back on a laptop:

```bash
FF_SEED_DEMO=1 node server.js
```

### Tests

```bash
npm test      # 345+ checks across eight suites, no network needed
```

---

## Cheat sheet

| Variable | Required | What it does |
|---|---|---|
| `PUBLIC_URL` | **yes** | `https://…` address; builds the Google redirect, marks cookies Secure |
| `GOOGLE_CLIENT_ID` | for sign-in | from Google Cloud Console |
| `GOOGLE_CLIENT_SECRET` | for sign-in | from Google Cloud Console |
| `FF_SMTP_URL` | for email | `smtps://user:pass@host:465` |
| `FF_MAIL_FROM` | for email | `FormFlow <events@yourdomain.com>` |
| `FF_BACKUP_WEBHOOK` | for backups | Apps Script `/exec` URL |
| `FF_BACKUP_TOKEN` | for backups | the same secret string |
| `FF_DATA_DIR` | on a disk | where `db.json` lives, e.g. `/var/data` |
| `FF_SEED_DEMO` | no | `1` puts the sample event back |
| `PORT` | no | set by the host; defaults to 4173 |
| `FF_TICK_TOKEN` | for keep-alive | shared secret for `/api/internal/tick` (wake + send due reminders) |
| `FF_OFFSITE_REMOTE` | no | rclone destination, for the laptop/VPS path |
| `COOKIE_SECURE` | no | `1` forces Secure cookies, `0` forces them off |

Full notes: `.env.example`.
