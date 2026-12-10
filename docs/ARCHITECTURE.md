# Architecture

## Stack

- Next.js 16 App Router, React 19 and TypeScript
- PostgreSQL with Drizzle ORM and versioned SQL migrations
- Email/password authentication with database-backed sessions
- Local persistent uploads
- Docker Compose and Caddy; production access through Cloudflare Tunnel
- Brevo SMTP in production; Mailpit or development codes locally

## Project map

| Path                                                                                       | Responsibility                                                                                                                |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `app/layout.tsx`                                                                           | Root HTML document, metadata, global styles and language provider.                                                            |
| `app/page.tsx`                                                                             | Public home page.                                                                                                             |
| `app/site-chrome.tsx`                                                                      | Shared header, navigation, account controls and footer.                                                                       |
| `app/use-language.ts`                                                                      | Ukrainian/English state, language cookie and browser preference synchronization.                                              |
| `app/globals.css`, `app/responsive.css`                                                    | Shared visual styles and responsive layouts.                                                                                  |
| `app/brand-wordmark.*`                                                                     | Shared brand wordmark component and its styles.                                                                               |
| `app/about/`, `app/events/`, `app/partners/`, `app/pantheon/[id]/[memberId]/`, `app/team/` | Public organization, event, partner and member pages; winner biographies remain separate from the removed standalone listing. |
| `app/news/`                                                                                | News listing, published article pages and localization.                                                                       |
| `app/login/`, `app/register/`                                                              | Separate authentication routes sharing the existing form component; email verification and password recovery.                 |
| `app/profile/`                                                                             | Signed-in profile, avatar and connected game profiles.                                                                        |
| `app/admin/`                                                                               | Content management interface, editors and development previews.                                                               |
| `app/api/`                                                                                 | Server HTTP endpoints for authentication, content, uploads, profiles and integrations.                                        |
| `app/lib/auth.ts`                                                                          | Database sessions, current-user lookup and safe return URLs.                                                                  |
| `app/lib/auth-validation.ts`                                                               | Shared identity and password validation rules.                                                                                |
| `app/lib/password.ts`                                                                      | Scrypt hashing and legacy bcrypt verification.                                                                                |
| `app/lib/verification.ts`, `app/lib/email.ts`                                              | Verification/reset codes and SMTP delivery.                                                                                   |
| `app/lib/access.ts`                                                                        | Owner detection and role permissions.                                                                                         |
| `app/lib/cms/`                                                                             | Content definitions, validation, public views, localization, partner slider and audit helpers.                                |
| `db/index.ts`, `db/schema.ts`                                                              | Database connection and Drizzle table definitions.                                                                            |
| `drizzle-pg/`                                                                              | SQL migration history and Drizzle metadata. Preserve existing migrations.                                                     |
| `scripts/`                                                                                 | Migration runner, audit cleanup worker and regression checks.                                                                 |
| `public/`                                                                                  | Static images, SVG icons and fonts served directly by Next.js.                                                                |
| `Dockerfile`, `docker-compose.yml`, `Caddyfile`                                            | Production image, services, persistent volumes and reverse proxy.                                                             |
| `docker-compose.dev.yml`                                                                   | Local PostgreSQL and Mailpit services.                                                                                        |

### How the application fits together

`app/layout.tsx` reads published content, news and the current session on the server. `app/site-data.tsx` provides that initial snapshot to the page, header and footer, so hydration does not replace placeholder copy or a signed-out header after loading. Internal navigation uses Next.js links; one shared provider revalidates content on route changes without clearing existing data. `app/lib/cms/public-data.ts` supplies the same publication-filtered records to SSR and the public API. Session details are not included in this public snapshot; only authentication and console-access flags are passed to the client.

1. A route in `app/` renders a page. Interactive client components handle forms and browser state.
2. Client requests reach `app/api/` routes. Protected routes verify the session and role on the server.
3. Server routes use shared helpers in `app/lib/` and Drizzle tables in `db/schema.ts` to read or update PostgreSQL.
4. Published content is returned through public endpoints and rendered by the public pages. Uploads live in `data/uploads`, outside the source tree.
5. Authentication routes hash passwords, send verification/reset codes and create database sessions stored behind an HTTP-only cookie.

`app/login/auth-copy.ts` holds authentication interface translations; `login-client.tsx` handles the form state and requests. Shared validation comes from `app/lib/auth-validation.ts` so the client and server use the same rules.

Stylesheets are formatted without reordering their rules: later declarations and responsive overrides are part of the current design.

### Admin modules

| Module                                                   | Responsibility                                                                    |
| -------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `routes.ts`, `[...segments]/page.tsx`                    | Parse admin section URLs and select list/create/edit views.                       |
| `admin-client.tsx`, `admin-sidebar.tsx`, `admin-i18n.ts` | Main editing interface, navigation and interface translations.                    |
| `content-editors.tsx`, `achievement-roster-editor.tsx`   | Image/member fields and achievement rosters.                                      |
| `text-editor.tsx`, `rich-text-codec.ts`                  | Article editing and conversion between editor HTML and supported text formatting. |
| `image-crop.tsx`, `crop-geometry.ts`                     | Image cropping controls, output sizes and geometry.                               |
| `draft-session.ts`, `editor-actions.ts`                  | Session drafts and the shared editor save/cancel contract.                        |
| `advertising-client.tsx`, `partner-slider-editor.tsx`    | Advertising workspace and partner slider slots.                                   |
| `users/`, `members/`, `logs/`                            | Role management, member list and audit history.                                   |
