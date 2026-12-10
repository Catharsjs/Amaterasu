# Amaterasu Esports pages

[← Project overview](../README.md) · [Architecture](ARCHITECTURE.md) · [Operations](OPERATIONS.md)

This guide covers every `page.tsx` route and the sections handled by the shared CMS route. The application supports Ukrainian and English. Public pages display published records; private pages and actions depend on the user's session and role.

All screenshots are captured directly from the **live website**, using its English interface at **1920×1080 (16:9)**. Their content is published website data. Editorial descriptions may remain Ukrainian where the live site has no published English translation. No demonstration records, client-side content substitutions or authenticated accounts are used. Empty lists represent the live site's state at capture time. Source URLs and capture timestamps are recorded in [the capture manifest](screenshots/captures.json).

## Public website

### Home `/`

The platform's entry point combines a branded hero, links to events and the community, the next tournament, recent news, winners, staff and partners. Shared navigation includes language selection and account access. Published CMS content updates these sections without changing the page implementation.

![Live home page](screenshots/home.webp)

### Events `/events`

A catalog of tournaments and community viewing events, with cards, statuses and filters. Visitors can find current and completed events, compare disciplines and open a detailed event page. Cards adapt to the event type, schedule and registration status.

![Live event catalog](screenshots/events.webp)

### Event `/events/[id]`

The central page for a published event includes its banner, title, discipline, format, prize pool, team capacity, description and stage timeline. It connects the announcement, registration, regulations and published results. Viewing events use the relevant venue and schedule instead of tournament-only fields. Hidden or missing records are not exposed as public events.

![Live event details](screenshots/event.webp)

### Regulations `/events/[id]/regulations`

A dedicated link opens the same event with its regulations section selected. The event context remains visible, allowing visitors to return to the overview or registration. This route can be linked from announcements and participation confirmation flows.

![Live regulations page](screenshots/regulations.webp)

### Event registration `/events/[id]/register`

The team participation flow checks authentication and registration availability, then supports team selection, participation consent and tournament lineup formation. The captain submits the lineup after the required confirmations; starters and substitutes are handled separately. Closed stages, full events or missing consent affect the available actions. Guests are prompted to sign in first.

![Live event registration, guest view](screenshots/registration.webp)

### News `/news`

A feed of published Amaterasu, Dota 2 and Counter-Strike 2 articles. Cards show the category, cover, title, excerpt and publication date. The selected interface language determines localized copy; unpublished articles remain in the console.

![Live news feed](screenshots/news.webp)

### Article `/news/[slug]`

The full article includes its cover, category, date, text and media blocks. Editors can credit the original source and maintain Ukrainian and English versions. Each slug opens a specific article independently of the feed's current filter state.

![Live article](screenshots/article.webp)

### About `/about`

The organization's story, identity and development across the years. A scroll-responsive timeline and CMS-managed copy introduce the people and history behind the platform, complementing the event and news sections.

![Live about page](screenshots/about.webp)

### Partners `/partners`

A public partner catalog with banners, descriptions, external links and partnership categories. Visibility in this catalog and placement in the header slider are configured separately. A dedicated empty state is shown when there are no published partners.

![Live partners page](screenshots/partners.webp)

### Pantheon `/pantheon`

A history of winning teams and achievements associated with Amaterasu. Published tournament winners produce achievement cards with their lineups and event context; compatible legacy achievement records are also supported. An introductory timeline appears before the first published victory.

![Live pantheon](screenshots/pantheon.webp)

### Staff member `/team/[id]`

A published organization member's personal page shows their name, nickname, role, portrait and biography. It opens from a staff card elsewhere on the site. Deleted, hidden or invalid IDs return 404. There is no separate `/team` listing in this version.

### Winning player `/pantheon/[id]/[memberId]`

A profile for a member of a winning lineup, including their biography and team or achievement context. Navigation returns to the related event or pantheon. The route supports event-derived winners (`event-…`) and compatible achievement records; an unknown player returns 404.

These personal pages depend on published records. No invented portraits or replacement identities are used for documentation captures.

## Accounts

### Login `/login`

An email/password sign-in form with field validation, actionable errors and a safe return to an internal page. Password recovery and email-code entry use the same authentication interface. Accounts with MFA continue to second-factor verification.

![Live login page](screenshots/login.webp)

### Registration `/register`

A separate account-creation entry point shares the authentication component. After validation, users confirm their email with a code. Invalid fields and attempt limits are reflected in the form; language and the safe return path are retained through the flow.

![Live account registration](screenshots/register.webp)

### Profile `/profile`

The authenticated player's account has five tabs. **Profile** contains the public ID, name, nickname, avatar and contacts. **Integrations** contains supported game profiles. **Teams** provides team creation, rosters, invitations and captaincy. **Requests** collects incoming/outgoing invitations and participation consent. **Match history** displays tournament participation. Sensitive actions can require a verified email, password or email code.

The initial tab supports `?tab=profile|integrations|teams|requests|matches`. A development-only `?preview=1` mode exists for local work. It does not provide production access to another user's account.

This page requires authentication and is documented without a production account screenshot.

### Account security `/security`

TOTP setup, authenticator confirmation, one-use recovery codes and session management. With MFA enabled, this page can complete the second-factor sign-in step; `?manage=1` opens management for an already verified session. MFA is required for administrative access and optional for ordinary members. Sessions last 30 days under the product's policy.

Authenticator secrets, QR codes and recovery codes are not included in repository screenshots.

## Administration console

`/admin` routes users to an allowed workspace. Production requires the relevant role and verified MFA. Both navigation and server-side permissions follow the role. A local development preview is available for layout work, but its screenshots are not presented as live production pages.

CMS collections share a route pattern: `/admin/<section>` lists records, `/admin/<section>/new` creates one and `/admin/<section>/<id>/edit` edits it. Applicable fields depend on the record type. Editors support drafts, validation and explicit save/cancel actions. Protected console pages are described below without screenshots from an authenticated production session.

### News `/admin/news`

Search and manage articles, covers, text/media blocks, categories, dates, sources and website publication. Import and translation tools assist editing; uploaded media is validated and stored separately. Opening or saving a local draft does not automatically publish an article.

### Events `/admin/events`

Create and edit tournaments and viewing events: discipline, formats, capacity, prizes, cover, description, schedule and current stage. Completed tournaments can publish winners and their roster, which feed the pantheon. Editing from a public event can return the editor to that event after completion.

### Partners `/admin/partners`

Manage partner names, categories, banners, descriptions and external URLs. Catalog publication and header-slider participation are independent settings. Creation and editing follow the common CMS routes.

### Staff `/admin/team`

Maintain public organization members: names, roles in both languages, portraits, biographies and ordering. A published record provides the staff card and `/team/[id]` page. This collection is separate from registered users and their permissions.

### Advertising `/admin/advertising`

Manage advertising placements and the partner slider: ordering, visibility, images, links and slot layouts. Administrators can change banner presentation without editing site components. `/admin/advertising/new` opens its editor.

### Social channels `/admin/socials`

Edit community links and their logos for shared site components. The `/admin/socials` list redirects to the advertising workspace; supported create/edit forms use the CMS settings collection.

### Members `/admin/members`

View registered accounts with role-appropriate search, details and administrative actions. This is account administration, separate from the public organization staff. The legacy `/admin/users` route redirects here rather than maintaining a second implementation.

### Analytics `/admin/analytics`

Period selection and charts summarize activity and tournament participation: visits, unique/repeat participants, event occupancy, conversions and statuses. Changing the period refreshes the data. Local preview shows the layout without invented production metrics.

### Event history `/admin/event-history`

Review tournament teams, registrations and participation states. This workspace helps organizers inspect submitted lineups, participation history and completed events. Access requires event-management permissions.

### Audit logs `/admin/logs`

Review administrative changes: who performed an operation, when it happened and which record it affected. Access is role-restricted. Structured security events and container logs are separate operational records rather than the same data displayed on this page.

### Compatibility routes and service states

- `/admin/pantheon` and its CMS forms redirect to `/admin/events`, where tournament winners are managed.
- Unknown public records and unsupported CMS paths return 404.
- Unavailable content, empty lists and form errors have dedicated UI states.
- API endpoints, favicons and the web manifest are service resources rather than user-facing pages.

## Refreshing screenshots

Capture the approved public live website with an existing Chrome/Chromium installation:

```sh
node scripts/capture-screenshots.mjs https://amaterasu-esports.pp.ua
```

Set `CHROME_PATH` for a nonstandard installation. The script opens a fresh anonymous browser profile, selects English using the site's normal language cookie and captures **1920×1080 (16:9)** WebP images. Detail URLs are discovered from published live listings. It does not inject content, modify the database, submit forms or sign in. Protected pages remain outside anonymous capture. `--no-sandbox` applies only to this isolated capture harness.
