<p align="center">
  <img src="public/assets/amaterasu-logo-lockup.svg" alt="Amaterasu Esports" width="340" />
</p>

<h1 align="center">Amaterasu Esports · 1.1</h1>

<p align="center">Events, teams and stories from Ukrainian esports.<br />Built for the community.</p>

<p align="center">
  <a href="https://github.com/Catharsjs/amaterasu-esports/actions/workflows/security.yml"><img src="https://github.com/Catharsjs/amaterasu-esports/actions/workflows/security.yml/badge.svg" alt="Security checks" /></a>
  <a href="https://github.com/Catharsjs/amaterasu-esports/releases/tag/v1.1.0">Release v1.1.0</a> ·
  <a href="https://amaterasu-esports.pp.ua">Website</a> ·
  <a href="LICENSE.md">All rights reserved</a>
</p>

![Amaterasu Esports live home page](docs/screenshots/home.webp)

Amaterasu Esports is a platform for the Dota 2 and Counter-Strike 2 community, covering the journey from tournament announcements and team formation to published winners. The public website, player account and administration console share one application with Ukrainian and English interfaces.

## Features

- **Events and tournaments.** Schedules, disciplines, stages, prize pools, regulations, team registration and participation history.
- **Teams and players.** Profiles, avatars, game integrations, invitations, captaincy, starting lineups and substitutes.
- **News and content.** Articles, images and video, imports, translation, publishing and previews.
- **Organization and community.** Amaterasu's history, staff, partners, social channels and hall of fame.
- **Administration.** Roles, content editors, advertising, members, tournament history, analytics and audit logs.
- **Operations.** PostgreSQL, email verification, administrator MFA, encrypted backups and restore verification.

## Live website

| Events                                                                             | News                                                                        |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [![Live event listing](docs/screenshots/events.webp)](docs/PAGES.md#events-events) | [![Live news listing](docs/screenshots/news.webp)](docs/PAGES.md#news-news) |
| Published events, disciplines and registration status                              | Community announcements and published articles                              |

| About Amaterasu                                                                     | Account access                                                                 |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [![Live organization page](docs/screenshots/about.webp)](docs/PAGES.md#about-about) | [![Live sign-in page](docs/screenshots/login.webp)](docs/PAGES.md#login-login) |
| The organization's history and identity                                             | Email-based access to a player account                                         |

Screenshots are captured directly from [the live website](https://amaterasu-esports.pp.ua), using its English interface at **1920×1080 (16:9)**. They show the actual published content without injected demonstration records or edited page data. The [page guide](docs/PAGES.md) describes **every page and administrative section**. Protected account and administration pages are documented without screenshots because capture uses an anonymous browser session. Published editorial content is preserved as served, including Ukrainian text where the live site has no English translation.

## Technology

**Next.js 16 · React 19 · TypeScript · PostgreSQL 17 · Drizzle ORM · Docker Compose · Caddy**

App Router combines server-rendered published data with interactive client editors. Uploads live in a separate persistent volume, and SQL migrations are versioned. SMTP handles email verification and account recovery; DeepL is an optional translation integration.

## Local development

Requirements: a Node.js version supported by `package.json`, npm and Docker Compose. Commands below target Linux/macOS; on Windows, use `npm.cmd`.

```sh
npm ci
# Create .env.local from .env.local.example if it does not already exist.
npm run dev:services
npm run db:migrate
npm run dev
```

Website: `http://localhost:3000` · local mailbox: `http://localhost:8025`.

`ADMIN_PREVIEW=true` enables a local console preview in development only. Production uses authenticated access. Database, SMTP, secret and deployment configuration is covered in the [operations guide](docs/OPERATIONS.md).

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run test:infrastructure
npm run build
```

GitHub Actions runs dependency checks, regression tests, a production build and an isolated PostgreSQL 17 backup/restore test. Browser checks require an installed Chrome and an existing build; Docker checks require a Docker host. See the [operations guide](docs/OPERATIONS.md) for prerequisites.

## Documentation

| Document                                         | Contents                                                      |
| ------------------------------------------------ | ------------------------------------------------------------- |
| [Pages and gallery](docs/PAGES.md)               | Every public, account and administration page                 |
| [Architecture](docs/ARCHITECTURE.md)             | Code structure, data flows and modules                        |
| [Development and operations](docs/OPERATIONS.md) | Environment setup, migrations, backups, checks and deployment |
| [Changelog](CHANGELOG.md)                        | Release 1.1.0 contents                                        |
| [License](LICENSE.md)                            | Proprietary · All rights reserved                             |

The code and original project materials are protected by copyright. Viewing the repository does not grant permission to reuse them. Third-party libraries and assets retain their own licenses.
