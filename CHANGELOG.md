# Changelog

## Unreleased

### Pages

- Remove the standalone `/pantheon` listing while retaining winner sections on the home and tournament pages and their player biographies.
- Remove the partner-page screenshot from the gallery; keep the public partner page.

### Documentation

- Translate the project overview, complete page guide, operations checklist and GitHub release description into English.
- Replace preview images with 10 direct captures of the live English website at 1920×1080 (16:9).
- Record capture URLs and timestamps; remove demonstration screenshots of protected pages.

## 1.1.0 — 2026-12-10

### Platform

- Ukrainian/English public website for events, news, partners, organization history and tournament winners.
- Tournament details, regulations, team registration and participant profiles with invitations, lineups and match history.
- Role-based content console with news/media editing, event stages and winners, advertising, membership management, analytics and audit history.
- Email verification and password recovery, administrator MFA, session management and account deletion.

### Reliability and operations

- Dedicated database dump role and a disposable, separately networked PostgreSQL restore verifier.
- Coordinated SQL/media backup snapshots, SHA-256 file manifests and restore validation before publication.
- Atomic authenticated backup encryption/decryption, existing-file protection and failed-artifact cleanup.
- Bounded collector logs with Docker local rotation and a bounded memory input buffer.
- Local infrastructure regression tests and an isolated PostgreSQL 17 integration job in CI.
- A release deployment script with private pre-update backups, secret preparation, migrations and service checks.

### Repository

- Package and lockfile version set to 1.1.0.
- New project overview, complete page guide, architecture and operations documentation.
- Real browser screenshots from an isolated local preview with synthetic demonstration content.
- Temporary security reports removed from the repository; regression tests retained under stable names.
- Proprietary `LICENSE.md`: all rights reserved, with third-party rights preserved.

The PostgreSQL/Docker integration job must pass in CI or on a Docker host before
deployment. Local checks do not establish the state of a production server.
