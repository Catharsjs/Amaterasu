# Development and operations

[← Project overview](../README.md) · [Pages](PAGES.md) · [Release deployment](#release-11-update)

## Local development

Requirements: Node.js 22.13.0 or newer and a running Docker Desktop installation. Run commands from the project root. Create `.env.local` from its example only if it does not already exist:

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.local.example .env.local }
npm.cmd ci
npm.cmd run dev:services
npm.cmd run db:migrate
npm.cmd run dev
```

- Website: http://localhost:3000
- Mailpit inbox: http://localhost:8025

`dev:services` starts PostgreSQL and Mailpit. Mailpit requires matching local SMTP settings. With `EMAIL_DEV_MODE=true`, the application skips SMTP and returns the code to the form and terminal instead. Development codes are disabled in production.

For later sessions, run `npm.cmd run dev:services` and `npm.cmd run dev`. Apply migrations after new files appear in `drizzle-pg/`. Stop Next.js with `Ctrl+C`; stop local services with `npm.cmd run dev:services:down`. A normal service shutdown preserves database data.

On Linux use `npm` instead of `npm.cmd`. The Windows examples use `npm.cmd` to avoid PowerShell execution-policy issues with `npm.ps1`. If port 5432 is occupied, change the local port mapping in `docker-compose.dev.yml` and the matching local `DATABASE_URL`.

## Production deployment

Current deployment directory: `/srv/amaterasu` on Ubuntu. Public URL: https://amaterasu-esports.pp.ua. Compose includes `app`, `db`, `migrate`, `security-monitor`, `news-translation`, `audit-retention`, `backup`, `backup-verify`, `log-collector` and `caddy`. Cloudflare Tunnel is managed separately from this Compose file. Production email uses Brevo SMTP.

The server `.env` holds private settings. Use `.env.example` as a starting point for a new environment; do not overwrite an existing `.env`. Configure PostgreSQL, `AUTH_SECRET`, `OWNER_EMAIL`, SMTP and `SITE_ADDRESS`. Production always uses Secure cookies, even if COOKIE_SECURE is set to false.

Authentication POST routes and administrative write routes (content, uploads, slider and role changes) check the browser's `Origin` against `PUBLIC_SITE_URL`. Docker Compose defaults this setting to `https://amaterasu-esports.pp.ua`, so authentication also works when Cloudflare Tunnel or Caddy forwards requests over internal HTTP. For a different public domain, override `PUBLIC_SITE_URL` with its HTTP(S) origin, without a path, query or fragment. Requests from other origins, including missing or `null` origins, are rejected. Forwarding headers cannot add trusted origins. When running locally without this setting, the request URL origin is used instead.

### Authentication request limits

All five authentication POST endpoints use atomic PostgreSQL counters in `auth_rate_limits`.
Each 15-minute window allows the following requests (including successful requests):

| Endpoint                          | Per network | Per normalized email |
| --------------------------------- | ----------: | -------------------: |
| Login                             |          30 |                   10 |
| Registration / verification email |          10 |                    3 |
| Request password reset            |          10 |                    3 |
| Verify email code                 |          30 |                   10 |
| Reset password with code          |          30 |                   10 |

Excess requests receive HTTP 429, a Ukrainian message and `Retry-After` in seconds.
Limits survive restarts and are shared across app instances using the same database and
`AUTH_SECRET`. Expired counters are removed in bounded batches. Counter keys are HMACs;
raw IP addresses and email addresses are not stored in this table. JSON bodies are limited
to 8 KiB, including streamed bodies. Malformed bodies return 400, oversized bodies 413,
and other content types 415. If the limiter cannot reach storage, authentication returns
503 rather than continuing without protection. Apply migrations before starting the app.

In development, network limits use a shared bucket if no verified peer IP is available.
In production, a missing verified IP returns 503 instead of sharing a global lockout. To enable individual IP limits, set `AUTH_TRUST_PROXY=true` **only**
when all requests go through a trusted proxy that overwrites `X-Amaterasu-Client-IP`
and direct access to Next.js is blocked. The supplied Caddyfile overwrites this header
with its peer address. Missing/invalid trusted headers fail closed in production; arbitrary
`X-Forwarded-For`, `Forwarded` and `CF-Connecting-IP` are ignored. Cloudflare Tunnel
may hide the original visitor IP or bypass Caddy: verify the actual proxy path before
enabling trust. This change does not alter the deployed tunnel or firewall.

Run `npm test` for isolated security and application regression checks; the rate-limit
checks use an in-memory PostgreSQL-compatible database and mocked email delivery.

### GitHub workflow

The source repository is intended to be private: `Catharsjs/amaterasu-esports`, branch `main`. Secrets, database backups, uploads, installed packages and build output stay outside Git.

On the development computer, publish reviewed changes with:

```powershell
git add .
git commit -m "Describe the change"
git push origin main
```

On the Ubuntu server, configure access to the private repository before the first pull. Prefer a read-only SSH deploy key dedicated to this repository. Add its public key under the repository's **Settings → Deploy keys**; keep the private key on the server and out of Git.

If `/srv/amaterasu` was originally copied without Git history, connect it once using the commands below. Back up the database, uploads and server configuration first. The final checkout replaces tracked application source with the repository version; ignored `.env` and uploads remain local. If Git reports conflicting untracked files, stop and inspect them instead of forcing the checkout.

```bash
cd /srv/amaterasu
git init -b main
git remote add origin git@github.com:Catharsjs/amaterasu-esports.git
git fetch origin
git switch -c main --track origin/main
```

These initialization commands are only for a directory without Git history or an existing remote. If it already has a repository, inspect `git status` and `git remote -v` first and use its existing checkout.

For versioned production updates, use the release script described under [Release 1.1 update](#release-11-update). It prepares new backup credentials, builds before downtime, captures a private SQL/uploads rollback pair, runs migrations and checks the local Caddy/application path. Do not replace it with an unqualified `docker compose up --build` during this migration.

Resolve unexpected local source changes before pulling. Keep server-specific settings in the ignored `.env`; do not commit them. A failed pull must be resolved before rebuilding. `--ff-only` prevents accidental merge commits on the server. Git updates source only; PostgreSQL and uploaded content remain in Docker volumes.

The one-shot `migrate` service runs migrations and provisions the restricted runtime role before the `app` service starts. Back up the database before schema updates. PostgreSQL is not exposed publicly. Keep Caddy and Cloudflare Tunnel settings consistent with the deployed connection path.

After an update, check direct navigation and reloads on `/login` and `/register`, both languages, login and registration with email verification.

## Backups

Run from the project directory on Ubuntu:

```bash
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > amaterasu-db.sql
docker compose exec -T app tar -czf - -C /app/data uploads > amaterasu-uploads.tar.gz
```

Check command exit status and test restoration. Keep consistent copies of PostgreSQL and the `uploads_data` volume: database records reference uploaded files. Store the server `.env` separately in protected storage. Do not commit backups containing user data or secrets. `docker compose down -v` deletes volumes and their data.

## Content management

Open `/admin`; the owner manages roles at `/admin/users`. Admin access uses normal site accounts and sessions. There is no separate default administrator password. Register and verify the account matching `OWNER_EMAIL` to access owner functions.

| Role     | Access                                                 |
| -------- | ------------------------------------------------------ |
| Owner    | All content, users, audit history and role management. |
| `admin`  | All content, member list and audit history.            |
| `editor` | News, events and achievements (Pantheon).              |
| `user`   | No admin access.                                       |

Content sections cover news, partners, team members, events, achievements, social links and page copy. Published content is stored in PostgreSQL; media is stored in `data/uploads`. Content edits do not require a new application build.

The image editor accepts JPG, PNG and WebP up to 5 MB and supports cropping. Social icons also have a separate validated SVG upload path.

| Image           | Output size, pixels |
| --------------- | ------------------- |
| News cover      | 1200 x 630          |
| Member portrait | 600 x 750           |
| Team/game logo  | 600 x 600           |
| Partner logo    | 600 x 300           |
| Event banner    | 1920 x 720          |

Partners have separate logos and visibility settings for the header slider and partner page. News descriptions support paragraphs, headings, bold text and lists; arbitrary HTML is not executed. Automatic DOCX/PDF import is not implemented.

`ADMIN_PREVIEW=true` works only in development and enables local editor testing without a database. Drafts are stored in the browser tab session and are not published to the production site.

To test events locally, open `/admin/events`, add an event, enable its public visibility and save. Return to the home page in the same browser tab to see the event, including its uploaded banner. Hidden events remain in the editor only.

Event cards link to `/events/[id]`. In the event editor, choose the event type and optionally add a roadmap (up to eight lines, `stage | date or caption`) and tournament regulations in either language. Without custom stages, the roadmap uses the announcement, start and end dates. Regulations appear only for tournaments; unpublished rules are explicitly marked as pending. Local event detail pages use the same browser tab session as the editor.

Tournament pages have overview, requirements, partners, participants and bracket tabs. Pubstomps have overview and partners. Tournament settings include the game, format, bracket format, solo/team registration, team size and capacity. The register button requires the `registration` status and a future start time; start times use `Europe/Kyiv`. The bracket is a placeholder; FACEIT bracket integration is not enabled.

The event date selector also supports `Coming soon`. This mode needs no date/time, displays an undated announcement and omits countdowns. If registration is open, entries remain available until the organiser changes the status or sets a scheduled start. Scheduled events retain automatic closure at the start time.

Registration requires a verified site account. Solo participants enter their own contacts in the event form. Captains create and edit 5+2 rosters in Profile > Teams; players accept membership invitations using their own accounts. On the tournament registration page, each team option shows a compact checklist for five joined starters and verified members. Eligible teams can be selected before tournament invitations exist. Gather team sends participation requests to every joined member without registering anyone, reserving capacity, or implying consent. Players accept the requirements, regulations and team-lock notice in Profile > Requests; their Ready/Not ready status refreshes on the registration page. A separate five-item checklist above the participation requirements tracks team selection, roster, verification, player confirmations and captain agreement. The captain's final checkbox covers the requirements, regulations and team-lock notice; final registration records that consent atomically. Optional reserve positions may be empty, but every joined reserve must also verify their email and accept participation before final registration. Repeating Gather team preserves existing confirmations; retrying declined requests is rate limited. A recipient can receive at most three invitations in a rolling hour; deleting an invitation or team does not reset this budget. Event locks and transactions enforce capacity and prevent duplicate participation at final submission.

Members can leave; captains can delete the team or leave and transfer captaincy to the first verified, confirmed starter. Roster changes invalidate pending tournament invitations. Current membership is tied to user IDs, independently from historical event participation. Unverified external game-account binding endpoints have been removed; Integrations displays an in-development placeholder.

Migration 0017 retains confirmed event history and migrates current roster membership only when supported by an existing consent for the same verified account. Existing pending event applications are cancelled and must use the new process. All tournament invitations are deleted when registration closes; confirmed registration snapshots remain available in `/admin/event-history`. The audit-retention worker checks closed events every minute, even without site traffic. `npm run build` generates its scheduling-policy module from the same TypeScript functions used by the application, and the production Docker image includes that module.

Apply database migrations before testing real registrations (`npm.cmd run db:migrate`). Browser-only `ADMIN_PREVIEW=true` events support visual testing; they do not create real registration records. Use `ADMIN_PREVIEW=false` with the local PostgreSQL services for registration flows. `npm.cmd test` also runs the SQL migrations and registration handlers against an isolated in-memory PGlite database, without touching configured databases.

## Accounts, migrations and audit retention

`/login` and `/register` are separate routes. Successful login and email verification default to the home page; an explicit safe `returnTo` still takes precedence. New passwords and password changes use versioned scrypt hashes; login also accepts legacy bcrypt hashes. New passwords require 8-64 Unicode code points, at least one uppercase letter and one special character, reject common/repeated values and pass a k-anonymous Pwned Passwords check. Existing hashes remain usable for login. Spaces and Unicode are supported without trimming or truncating the password.

First and last names have a 30-character maximum; nicknames have a 24-character maximum. Nicknames are unique ignoring case and surrounding spaces; legacy empty nicknames remain supported. Migration `0005` stops if duplicate nicknames exist. Resolve those accounts explicitly before retrying the migration.

`AUDIT_RETENTION_DAYS` defaults to 180 and accepts integers from 1 to 3650. The `audit-retention` service removes expired records every hour. Without Docker, schedule `npm run audit:cleanup` hourly or supervise `node --env-file-if-exists=.env --env-file-if-exists=.env.local scripts/audit-retention.mjs --watch`. Monitor worker logs for cleanup failures.

## Checks and maintenance

`npm.cmd run clean` removes generated Next.js output, coverage and the TypeScript
incremental cache. Run `npm.cmd run build` before starting the production server again.
Local image generation sources and artwork drafts are preserved in `design-assets/`;
this directory and temporary QA files in `output/` are excluded from Git, Docker,
formatting, linting and type checking. Production images remain in `public/` and uploads
remain in `data/`.

```powershell
npm.cmd run format:check
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

Run `npm.cmd run format` to format source files, configuration and this README with the pinned Prettier version. `.prettierignore` excludes secrets, generated files, migration history and static assets.

`npm test` runs the authentication, password, content-editor and email regression scripts in `scripts/`. The authentication form checks cover the separate login/registration routes, recovery, field metadata, language changes and email verification. `check-email.cjs` sends verification/reset messages through real Nodemailer to a temporary loopback SMTP server, without reading environment files or contacting Brevo.

API regression scripts use database mocks. They do not replace end-to-end checks with PostgreSQL, SMTP and a browser: registration, verification email, login, password recovery, role permissions and media uploads.

## Production configuration

Do not overwrite the server `.env`. Generate
independent random secrets for `APP_DB_PASSWORD` (URL-safe hex, at least 32 characters),
`MFA_ENCRYPTION_KEY` (exactly 64 hex characters) and `BACKUP_ENCRYPTION_PASSWORD`
(at least 32 characters). Preserve `AUTH_SECRET`; rotating either MFA or backup encryption
keys without a migration/recovery plan makes existing encrypted data unreadable. Keep the
keys in a password manager and in a protected off-server recovery location.

1. Point the host's Cloudflare Tunnel origin to `http://127.0.0.1:8080`. Compose
   publishes this dedicated Caddy listener on **host loopback only**. It takes the
   visitor identity from Cloudflare's `CF-Connecting-IP` and overwrites the app header.
   Public Caddy listeners instead use their socket peer address and redirect plaintext
   HTTP to `PUBLIC_SITE_URL`. Never publish port 8080 publicly or point the tunnel at
   Next.js directly. A containerized tunnel needs a dedicated private network rather
   than the host-loopback URL; validate that network before deployment. The repository
   does not change the live tunnel/firewall. Background: [Cloudflare visitor IPs](https://developers.cloudflare.com/fundamentals/reference/http-headers/).
2. Keep `PUBLIC_SITE_URL` as the public HTTPS origin, disable production previews and
   email development codes, and configure authenticated SMTP with STARTTLS on 587 or
   implicit TLS on 465. `docker:start` validates production configuration before serving.
3. Set `APP_DB_USER=amaterasu_app` and the new runtime password. `migrate` alone receives
   PostgreSQL administrator credentials, applies migrations and grants DML/sequence
   access to the runtime role without CREATE, superuser or role-management privileges.
   Existing PostgreSQL users/volumes are preserved. Deploy with `docker compose up -d --build`.
4. Sign in normally, then open `/security`. Enter the current password, add the displayed
   secret to a TOTP authenticator and confirm its six-digit code. Save the ten one-use
   recovery codes before leaving. All admin pages and API handlers require MFA, including
   existing accounts. MFA verification remains valid for the authenticated session.
5. All sessions expire 30 days after login, without a separate inactivity timeout.
   MFA is required again after logout or session expiration. Use
   `/security` to revoke other sessions or rotate the authenticator. Recovery codes require
   the account password; email password reset does not disable MFA.
6. `security-monitor` checks failed authentication every minute. At 30 failures in 15
   minutes it emits an alert; set `SECURITY_ALERT_EMAIL` to enable SMTP notifications.
   Security events contain HMAC identities, not passwords, OTPs, IPs or session tokens,
   and are retained for 180 days by default. Centralize container logs outside the app's database.
7. Set `BACKUP_UID` and `BACKUP_GID` to the owner of `BACKUP_DIRECTORY` (`id -u` and
   `id -g` when the deployment user owns it). The backup container runs as this user,
   with all Linux capabilities dropped, so it can write private backups without root
   permission bypass. `backup` runs daily: custom-format PostgreSQL dump, actual restoration into a new
   temporary database on the **separate disposable `backup-verify` cluster**, uploads archive, then AES-256-GCM encryption. It verifies the
   encryption round-trip and keeps completed local backups for 30 days. Dumps and plaintext
   work files are private and removed on exit. Inspect backup container failures and
   arrange a protected **off-server copy** of `backups/` (or point `BACKUP_DIRECTORY` to a protected off-server filesystem mounted by the operator); this repository cannot configure
   an external storage account. Set independent `BACKUP_DB_PASSWORD` and
   `BACKUP_RESTORE_PASSWORD` (generate each with `openssl rand -hex 32`) before running
   `migrate`; the dump account has SELECT plus UPDATE only on the media coordination
   row, without CREATE DATABASE/ROLE or business-data writes. The verifier has only
   tmpfs data and an internal network shared with backup, without the live DB volume.
   Tune `BACKUP_RESTORE_TMPFS_SIZE`/`BACKUP_RESTORE_MEMORY` for the SQL dataset.
   Upload publication and media GC wait on their existing coordination lock while
   backup exports a SQL snapshot and captures uploads. Ordinary pages remain available;
   uploads can time out during a long snapshot. Each cycle has a 30-minute deadline.
   Restored references and every archived file's SHA-256 must match `manifest.json`
   before a completed encrypted backup is published. Missing media, failed restore,
   lost locking connection or encryption failure reject publication and remove staging.
   Stale crash work directories/partials older than one day are cleaned on the next
   cycle. Manual decrypt uses private staging and publishes only authenticated output,
   preserving an existing destination. SIGKILL/power loss cannot run cleanup; protect
   backup/restore directories and inspect crash leftovers after a host failure.
8. Test the public HTTPS login, `/security`, admin MFA gate, 429 behavior, uploads and
   backup restore after deployment. Run `npm audit --omit=dev` with registry access; a
   previous report in this README is historical and does not establish today's status.

The application sends a nonce-based CSP for pages. Inline scripts require a fresh nonce;
inline styles remain allowed for existing crop controls and layout styles. CSP denies
objects, frames and foreign browser connections. Images and media can still use HTTPS
sources configured by editors. HSTS is one year with includeSubDomains and without preload.
Auth JSON is capped at 8 KiB / 15 seconds; other JSON routes and multipart uploads have
bounded stream readers. Uploads have a 60-second read deadline and Caddy caps requests
at 54 MB. Additional rate limits cover uploads, analytics and game integrations. When
password breach checking is unavailable, new password registration/reset fails closed;
existing-password login remains available. No raw password or complete hash is sent to
Pwned Passwords: only a five-character SHA-1 prefix, with padded responses.

Manual backup verification from an encrypted file (use an isolated directory and DB):

```sh
# BACKUP_ENCRYPTION_PASSWORD must be loaded securely into the environment.
node scripts/encrypt-backup.mjs decrypt BACKUP.tar.enc restored.tar
# Extract only into a private empty directory, then restore database.dump into a NEW DB.
# Never point pg_restore at the application database during a test.
```

Automated local verification: `npm test` includes RFC 6238 vectors, MFA setup/replay and
recovery-code checks, session timeouts, Secure cookies, bounded bodies, password breach
responses and backup ciphertext-tampering rejection. It does not contact production,
Brevo or the real Pwned Passwords service. Docker backup/provisioning needs an additional
container integration check on a machine with Docker installed.

Backup PostgreSQL 17 integration check (only synthetic databases, isolated project):

```sh
docker compose -p amaterasu-security-fixture -f docker-compose.security-test.yml up --build --abort-on-container-exit --exit-code-from tests
docker compose -p amaterasu-security-fixture -f docker-compose.security-test.yml down --volumes --remove-orphans
```

CI runs this check and the AUD-017–020 acceptance tests. It verifies real dump privileges,
an independent restore, cross-session media locking, file hashes and missing-file rejection.
The test project has no production `.env` mapping, published ports or live volumes.

The collector now emits JSON to stdout, persisted independently by Docker's `local`
logging driver with rotation at 10 MiB and at most five files, compressed. Oldest files
are removed by capacity, not a fixed age; SQL audit retention remains separate. Read
with `docker compose logs log-collector`. Fluent Bit's input buffer is limited to 5 MB
and has no filesystem spool. If the collector stops accepting data, async application
logging can lose events; monitor collector health and use an approved off-host sink for
durable retention. This bounded local buffer is not an off-host archive.
See [Docker local logging options](https://docs.docker.com/engine/logging/drivers/local/).
The previous `security_logs` volume is no longer written or mounted. Retire its historical
data under your retention policy after protected export if required; deployment does not
delete it automatically. Recreating the collector discards its container-local logs, so
export needed records before recreating it.

### Automatic news translation

The website supports Ukrainian and English. Imports request Ukrainian content and
follow same-site Ukrainian `hreflang` alternates when available. Otherwise, DeepL
translates the retrieved title, description and article into Ukrainian. The import
tab remains read-only: copy the content you need into the editor. A failed or
unconfigured translator shows the original with an explicit warning.

Create a **DeepL API** account (API Free or API Pro, not just the consumer translator)
and generate a key: https://developers.deepl.com/docs/getting-started/auth.
Set `DEEPL_API_KEY` in the server's private `.env`; never expose it through a
`NEXT_PUBLIC_` variable or commit it. Free keys ending in `:fx` use the Free API
endpoint automatically. Set usage limits in the provider account before enabling
translation. Article text is sent to DeepL; media files are not sent or duplicated.

After the usual migration/build/deployment, Compose starts `news-translation`.
Without a key, this optional service stays idle. With a key, it checks published
website news every 15 seconds, processes up to ten articles per pass, and stores
English titles, excerpts, text and media captions. This includes previously
published articles without a complete English version. Reader requests never call
DeepL. Local development can run `npm run news:translate` for one pass.

Automatic translations record source/result hashes. Unchanged articles are not
translated again; Ukrainian edits refresh automatically generated English content.
Complete pre-existing English translations and subsequently edited English
translations are preserved. Concurrent edits or unpublishing cancel the database
write. Translation does not change publication dates, media URLs, block layout,
video playback settings or the article's editorial update time. Provider failures
leave saved content intact and the background service waits 15 minutes before
retrying. Review machine translations, particularly game terminology.

### Account erasure and media lifecycle

Email-confirmed account deletion removes memberships and invitations, cancels pending applications, transfers captaincy where possible, and clears names, contacts, photo links and external identities from participation snapshots. Anonymous participation facts and the permanent, non-reusable public-ID allocation remain. Audit actor identifiers are removed; pseudonymous security events expire with the configured audit retention. Private avatars and unreferenced owned files are removed through a durable deletion queue. Shared files still referenced by another team or publication are preserved. Existing encrypted backups age out under the backup retention policy; deletion does not rewrite past backup archives, and restored backups must be treated as containing data from their backup date.

All raster uploads are fully decoded and freshly encoded with Sharp, stripping EXIF/GPS/ICC metadata. Truncated files, format mismatches, animation and excessive pixel counts are rejected. Decoder concurrency, pixel limits and a timeout bound processing resources. Public files stream through Caddy (or the Node fallback); private avatars require an authenticated request and are never served by the public file handler. Public image caches last one hour, so previously cached or independently copied public images cannot be recalled instantly.

Storage is tracked per account and globally. Defaults: 250 MiB per member, 2048 MiB per content administrator, 10240 MiB total. Override `MEDIA_USER_QUOTA_MB`, `MEDIA_ADMIN_QUOTA_MB`, and `MEDIA_TOTAL_QUOTA_MB` with whole numbers of at least 10. Upload admission is serialized in PostgreSQL, rechecks that the owner exists, and reserves 512 MiB of free disk space. The app container is limited to 1 GiB RAM and 256 processes. Quotas describe live uploads; size backup retention separately for the available disk space.

The audit-retention worker also reconciles legacy files, deletes abandoned `.part` files after an hour, and removes files older than `MEDIA_ORPHAN_DAYS` (default 7) only if no database content, draft, team or participation snapshot references them. It handles private avatar replacements and account-deletion jobs, retrying filesystem failures. The worker requires its writable uploads volume. Schema migration 0018 adds the media registry and deletion queue.

CI audits all dependencies, including development tools, and Dependabot checks npm packages and GitHub Actions weekly. Scoped overrides pin patched cross-spawn 7.1.1, esbuild 0.25.12 inside the legacy esbuild-kit loader, and minimatch 11.0.10 inside TypeScript ESLint. They avoid an unrelated toolchain downgrade suggested by `npm audit fix --force`; the Drizzle CLI, lint, tests and production build verify compatibility. Re-evaluate these overrides when their parent packages adopt patched dependencies.

### Email-only teams and tournament consent

Captains create a team with a name and uploaded logo, then invite up to four starters and two optional reserves by email. Teams can be saved before inviting anyone. Accepted members supply names, nickname, email and optional photo/Telegram/Discord from their own profile; captains cannot edit another player's profile. Profile photos use the existing file picker and cropper; external photo URLs are rejected. Subsequent profile edits refresh live team details while confirmed participation keeps its historical snapshot.

Invitation budgets share a transactional rolling-hour ledger: 3 deliveries per recipient, 20 per captain across all teams and 500 site-wide, counting both team and tournament invitations. Editing unchanged invitations does not resend them; deletion does not reset the budget. An account may belong to at most 4 teams in total, including teams they captain; pending invitations do not count. A locked user row serializes creation and acceptance to prevent concurrent requests exceeding this limit. Unverified accounts may create a draft or accept team membership, but sending invitations and accepting event participation require verified email. Only the captain deletes a team. Leaving transfers captaincy to the accepted member with the earliest join time, including reserves; a team with no remaining accepted members is removed.

All five starters must join and verify email before tournament invitations can be sent. The captain and each accepting player must separately agree to the current participation requirements/regulations and to remaining with this team for that tournament. A unique `(event_key,user_id)` commitment prevents acceptance for another team, even after leaving or deleting the original team. Competing invitations stay visible with a blocked explanation. Commitments are per event, so other tournaments remain independent. Pending invitations reserve no capacity; final registration still requires captain submission and an atomic capacity check. Closing registration clears ordinary event invitations through the existing worker. Confirmed-team reserve invitations remain available until tournament start.

Migration 0019 adds optional profile fields, membership join times and tournament commitments. It preserves confirmed participation and backfills commitments from it; older pending tournament invitations are cancelled because they lack the new explicit consent. Team memberships remain. Apply the migration through the usual migration service before starting the updated application and retention worker.

Team editing uses stacked horizontal player rows: photo, full name with nickname, captain/player/reserve role, account verification status and inline actions. The captain appears first, with four starter positions and two optional reserve positions. Accepted players can be made captain directly from their row; empty positions open the styled email invitation dialog. Pending invitations show their confirmation state and a resend action. The first invitation saves the team name/logo and creates the team; further invitations and the final Save update that same team. Invitations are sent immediately, so closing the editor does not recall them. Confirmed players display data from their own profile.

Team invitation resends have a durable 60-second cooldown per captain/recipient in the same transactional ledger as hourly budgets. The dialog shows a countdown; a fourth send within a rolling hour reports the exhausted limit. Server enforcement survives reloads and multiple tabs. Registration shows a create-team link for users without teams and a recruitment hint alongside incomplete teams. Users who belong to teams but captain none are told that registration requires the captain.

### Team and substitution scenarios

Implemented and verified:

- [x] A user can join up to four teams, including teams they own. Invitations consume a place only after acceptance; concurrent acceptance is checked transactionally.
- [x] Reaching the limit blocks creation and acceptance with an explanation. Leaving or deleting a team frees a place; invitations can still be declined at the limit.
- [x] The same email, including case variants, cannot occupy two places in a team. The captain cannot be invited again.
- [x] Captains invite players by email. Players confirm membership themselves, and identity data comes from their profiles.
- [x] Tournament participation requires a verified email, separate rules/regulations consent and a team commitment.
- [x] One player cannot confirm the same tournament for two teams. Other invitations remain visible but cannot be accepted.
- [x] Invitation limits apply to recipients, captains and the site; deleting a team does not reset them.
- [x] Only the captain can edit a team, transfer captaincy or swap starters and substitutes. Transferring the role preserves lineup positions and immediately removes the previous captain's permissions.
- [x] When a captain leaves, the role passes to the longest-standing confirmed member, including substitutes.
- [x] A new substitute first accepts team membership, then a separate tournament invitation. Substitution is unavailable until participation is confirmed.
- [x] Registered teams can recruit substitutes and replace players after ordinary registration closes, but only before the scheduled start. An unspecified start closes the replacement window.
- [x] Captains receive a reminder to complete the swap after a substitute confirms.
- [x] A tournament swap atomically preserves five starters. The absent player is marked as a no-show and remains a substitute; they cannot be swapped back, removed or leave the team until the tournament ends.
- [x] Team commitments survive substitutions, departure, cancellation and team deletion. An active registered team cannot be deleted.
- [x] Changing the general roster does not rewrite confirmed tournament lineups. A substitution in one tournament does not change other applications.
- [x] Tournament lineups contain at most seven players: five starters and two substitutes, including no-shows. Repeated requests or double clicks do not create extra places.
- [x] Background cleanup preserves valid substitute invitations until the start and removes them after the replacement window closes.

Require separate product decisions and implementation:

- [ ] Pre-match check-in: who confirms attendance, when it happens, waiting periods and no-show appeals. Captains currently identify absences manually during substitution.
- [ ] Post-start, between-match and emergency replacements with organizer approval. These substitutions are currently closed.
- [ ] Handling two substitute slots occupied by absent players: forfeits, rescheduling or an organizer exception.
- [ ] Tournament completion and release of restrictions. The current reference is a finished/cancelled status; automatic handling and procedures for forgotten or postponed events still need decisions.
- [ ] Administrative exceptions, disqualifications, appeals and a separate immutable record of substitution/captaincy decisions.
- [ ] Changed regulations after registration: renewed consent or a snapshot of accepted rules. New invitations are currently blocked when rules differ.
- [ ] An unavailable captain who has not left the team: voting, temporary delegation or organizer intervention.
- [x] Re-registering the same verified email does not reset a tournament commitment. Migration 0021 adds an HMAC using a dedicated key, without an email or user foreign key. The commitment persists through registration/replacement and for 30 days after closure. Different email addresses do not establish the same physical person's identity.
- [ ] Scheduling conflicts across tournaments and rules for playing on different teams in separate events.
- [ ] Notifications outside the Requests tab and expiration policies for unaccepted team invitations.

Migration 0020 adds the substitute-invitation flag. Apply migrations through the standard migration service before starting updated application and worker images.

## Release 1.1 update

Run as the deployment user; only Docker operations use sudo:

```sh
cd /srv/amaterasu
git fetch origin main --tags
git checkout main
git pull --ff-only origin main
test "$(git rev-parse HEAD)" = "$(git rev-parse 'v1.1.0^{commit}')"
bash scripts/deploy-release.sh 1.1.0
```

Keep the checkout clean. If main has advanced beyond the intended release, check out
`v1.1.0` explicitly instead of bypassing the script's tag check. The script never
resets local changes or deletes production volumes.

Before downtime, it validates/prepares `.env` and builds images. The two new secrets
`BACKUP_DB_PASSWORD` and `BACKUP_RESTORE_PASSWORD` are generated independently as
64 hex characters only when absent/empty; existing valid values and all other
secrets are preserved. Duplicate/invalid/reused values stop deployment. Review
`BACKUP_RESTORE_TMPFS_SIZE` (default 1g) and `BACKUP_RESTORE_MEMORY` (default 2g)
against database size and host RAM. Protect and preserve existing MFA/backup keys.

The application writers stop while a paired SQL/uploads rollback copy is captured.
These plaintext files and the environment copy are mode-protected under `backups/`;
transfer required recovery copies to protected storage and remove local pre-update
files under your retention policy after validation. Deployment does not silently
delete rollback data. Migration failure leaves writers stopped for inspection.

Collector logs required for continuity are exported before its container is
recreated. The old `security_logs` volume is left intact; retire its historical
contents explicitly under the retention policy. Docker local log retention is
capacity-based; retain required records off-host before container recreation.

After health succeeds, check public login, both languages, an admin MFA session,
media delivery and completion of the new backup cycle. `backup-verify` stores
restored SQL only in bounded tmpfs; after an abrupt backup-worker kill, recreate
this disposable verifier if stale restore databases remain. It must never mount
the production PostgreSQL volume.

No automatic database rollback is attempted: restore only after inspecting the
failed deployment, stopping writers and selecting a verified SQL/uploads pair.

### Refreshing documentation screenshots

Capture the public live website with an existing Chrome/Chromium installation:

```sh
node scripts/capture-screenshots.mjs https://amaterasu-esports.pp.ua
```

Set `CHROME_PATH` for a nonstandard executable location. The script uses a fresh
anonymous browser profile, selects the site's English interface and captures
1920×1080 (16:9) WebP images in `docs/screenshots/`. It discovers published event
and article URLs from the live listings and records source URLs/timestamps in
`captures.json`. It does not inject demonstration content, submit forms, change
production data or sign in. Protected pages require a separately authorized session.
