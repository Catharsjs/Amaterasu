# Аудит безпеки Amaterasu Esports

Дата: **2026-12-09**, Europe/Kyiv. Базовий commit: `83efff293b5ec67884366b918e11908155d11e65`.

## Оновлення після виправлень — 2026-12-09

Нижче збережено початковий аудит як історію виявлення. Його початкові `Confirmed`, failing TODO та твердження «вихідний код не змінено» описують базовий commit, а не поточне робоче дерево. Актуальні статуси наведено в [матриці](OWASP_ASVS_MATRIX.md) та [плані впровадження](SECURITY_REMEDIATION_PLAN.md).

- Виправлено AUD-002, AUD-005–AUD-011, AUD-013, AUD-014, AUD-016 на рівні коду/конфігурації. Для AUD-008 production grants і доставка до незалежного collector ще потребують перевірки після розгортання.
- AUD-001 і AUD-003 залишено як явно погоджені продуктові правила; для AUD-004 прибрано лише uppercase. Наявність спеціального символу й інші правила збережено, тому це не повне виконання вимоги ASVS про composition rules.
- AUD-012 і AUD-015 були `To Verify`, а не доведеними вразливостями. Без production topology, TLS/CA та рішення щодо приватності медіа їх не переведено в `Passed`.
- Нові тести виконуються без TODO в `npm test`; синтетичні SQL/VM тести не є production атестацією. Production БД, облікові записи, secrets та інфраструктура не змінювалися.

## Висновок

**Відповідність OWASP ASVS Level 2 не підтверджена.** Виявлено 14 підтверджених проблем/невідповідностей: 9 Medium та 5 Low. Critical і High у перевіреній реалізації не підтверджено. Ще два питання залишено `To Verify`. Це оцінка конкретних доказів, а не гарантія відсутності інших уразливостей.

Застосунок уже має дієві захисти: серверну авторизацію, обов'язкову MFA для адміністрації, випадкові хешовані сесії, CSRF Origin guards, атомарні розподілені ліміти, транзакції бізнес-логіки, захист від SSRF, перевірку зображень і шифрування резервних копій. Основні прогалини стосуються життєвого циклу сесій, вимог L2 до MFA, журналювання та ізоляції збережених у браузері чернеток.

Нормативна база: [ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en), [OWASP Top 10:2025](https://top10.owasp.org/2025/). Старі номери ASVS 4.x у цьому звіті не використовуються. Severity відображає практичний ризик, а не автоматично рівень вимоги ASVS. Відхилення від стандарту саме по собі не доводить можливість експлуатації.

Повна матриця: [OWASP_ASVS_MATRIX.md](OWASP_ASVS_MATRIX.md). План робіт: [SECURITY_REMEDIATION_PLAN.md](SECURITY_REMEDIATION_PLAN.md).

## Межі й методика

- Проаналізовано поточний робочий каталог, 30 файлів `app/api/**/route.ts`, серверні бібліотеки, клієнтські межі довіри, Drizzle schema/migrations, Next Proxy, Docker/Caddy, CI та скрипти обслуговування.
- Перед написанням тестів прочитано локальні Next.js guides `node_modules/next/dist/docs/01-app/02-guides/data-security.md` та `01-app/01-getting-started/15-route-handlers.md` згідно з AGENTS.md.
- Виконано статичний пошук небезпечних sinks, трасування авторизації/даних, наявні регресійні перевірки та нові локальні тести фактичних модулів.
- Тести використовують синтетичні акаунти, in-memory PGlite, підмінені cookies/час/мережеві інтеграції. Наявний email-тест використовує локальний тестовий SMTP. Production, реальний SMTP, зовнішні інтеграції та робоча БД не викликались для тестування.
- Читання публічних матеріалів OWASP виконано для перевірки версій та точних ID вимог. Це не активне тестування сторонніх систем.
- Значення приватних `.env` не включалися в результати. Перевірено назви, наявність, ознаки placeholders і git exclusions. `.env.local` містить лише `ADMIN_PREVIEW`; повноцінна локальна DB/SMTP-конфігурація цим файлом не задається.
- Вихідний код застосунку, залежності, конфігурації та міграції не змінено. Додано лише цей звіт, матрицю, план і `scripts/security-audit.test.cjs`. У `output/security-audit/` є локальний журнал strict-тестів; каталог ігнорується Git.

`Confirmed` — поведінка доведена кодом або відтворенням. `To Verify` — контекст/докази недостатні. `Passed` — перевірка конкретного захисту пройшла в зазначених межах. `Not Applicable` — механізм не реалізований у перевіреному застосунку.

## Архітектура й межі довіри

```mermaid
flowchart LR
  B[Браузер] --> E[Caddy / Cloudflare Tunnel]
  E --> P[Next.js Proxy і Route Handlers]
  P --> A[Auth / MFA / ролі / Origin / budgets]
  A --> D[Drizzle / PostgreSQL]
  A --> F[Локальні uploads]
  E --> F
  A --> X[SMTP / HIBP / news sources]
  D --> W[Retention / monitor / translation workers]
  D --> K[Encrypted backup worker]
```

Стек за lockfile/package.json: Next `16.4.5`, React/React DOM `19.2.6`, Drizzle ORM `0.45.2`, PostgreSQL через `postgres`, Nodemailer `10.4.0`, Sharp `0.35.6`. Локальні тести виконані на Node `v24.21.0`; production Docker використовує `node:22-alpine`, тому перевірка точного production image залишається окремою.

Браузер не є довіреним: ролі, власність, склад команди, згода й ліміти повторно перевіряються сервером. Cookie містить opaque bearer token; PostgreSQL зберігає SHA-256 digest. Власник визначається через `OWNER_EMAIL`, а не доступну користувачу властивість профілю. БД і файлова система є окремими ресурсами: запис медіа має транзакційний облік і cleanup jobs. Приватні аватари розміщено в `avatars/`, а публічні фото/новинні файли — в `content/`.

### Інвентар API

| API                                                                                           | Методи            | Реальний захист / призначення                                                        |
| --------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------ |
| `/api/auth/login`, `/register`, `/verify-email`, `/request-password-reset`, `/reset-password` | POST              | Origin, bounded JSON, окремі IP/email budgets; пароль/коди/сесії                     |
| `/api/auth/logout`                                                                            | POST              | Origin, видалення поточної серверної сесії                                           |
| `/api/auth/session`                                                                           | GET               | Мінімальні session flags, перевірка DB token                                         |
| `/api/security`                                                                               | GET, POST         | Pending-session доступ; password/TOTP/recovery, account lock, IP/account budgets     |
| `/api/profile`                                                                                | GET, PATCH        | Поточний user, explicit writable fields, Origin, 8 KiB JSON, власність фото          |
| `/api/profile/avatar`                                                                         | GET, POST         | Приватне читання власного аватара; authenticated upload, MIME/magic/decoder, квоти   |
| `/api/profile/team-media`                                                                     | POST              | Origin, user/IP budgets, bounded raster decoder, owned upload                        |
| `/api/profile/delete`                                                                         | POST, DELETE      | User, Origin, session-bound email challenge, 5 спроб, transaction/cascade            |
| `/api/profile/teams`                                                                          | GET, POST         | Поточний user, captain/member ownership у DAL, consent, транзакції й budgets на POST |
| `/api/profile/events`                                                                         | GET               | Історія поточного користувача                                                        |
| `/api/events/[id]/registrations`                                                              | GET, POST         | Public DTO; viewer тільки з cookie; POST з auth/Origin/consent/locks/budgets         |
| `/api/events/[id]/players`                                                                    | GET               | Авторизований пошук; escaped ILIKE, limit 12, без email/contact у відповіді          |
| `/api/admin/content`                                                                          | GET, POST, DELETE | Route-level MFA + section permissions; field allowlists; transaction + audit         |
| `/api/admin/users`                                                                            | GET, PATCH        | Admin/owner читають; лише owner змінює роль; target owner незмінний                  |
| `/api/admin/logs`                                                                             | GET               | Admin/owner, MFA, pagination/filtering                                               |
| `/api/admin/analytics`                                                                        | GET               | Section `analytics`, MFA                                                             |
| `/api/admin/event-registrations`                                                              | GET               | Section `events`, MFA; повний реєстр потребує ліміту                                 |
| `/api/admin/partner-slider`                                                                   | POST, DELETE      | Section `advertising`, MFA, Origin, transaction/audit                                |
| `/api/admin/media`                                                                            | POST              | Route-level MFA/Origin/budget; обхід Proxy навмисний для великих тіл                 |
| `/api/admin/media/source`                                                                     | POST              | MFA/content role/Origin/budget; HTTPS fetch із SSRF guards                           |
| `/api/admin/news/import`                                                                      | POST              | MFA/news permission/Origin/budget; bounded import                                    |
| `/api/content`, `/api/news`                                                                   | GET               | Лише publication-filtered public records                                             |
| `/api/media/[file]`                                                                           | GET               | Публічні UUID filenames, MIME/nosniff; sandbox для images/SVG, Range для відео       |
| `/api/analytics`                                                                              | POST              | Origin, 1 KiB body, path/visitor validation, proxy IP limit, DNT                     |
| `/api/health`                                                                                 | GET               | Мінімальний статус; DB `select 1`, без конфігураційних деталей                       |

Пошук `"use server"` / `'use server'` не виявив Server Actions. `profile-actions.tsx` та `editor-actions.ts` є UI helpers, а не Server Actions. OAuth/OIDC, JWT, платіжні API, GraphQL, production WebSockets і WebRTC не реалізовано. Steam використовується як джерело новин, DeepL — як серверний сервіс перекладу, а не як OAuth provider. Згадки game profiles у README не є доказом наявної OAuth-інтеграції.

## Підтверджені проблеми

### AUD-001 — Немає тайм-ауту неактивності; адмінська MFA діє 30 днів

- **Severity:** Medium. **Статус:** Confirmed.
- **OWASP:** A07:2025 Authentication Failures; ASVS `7.1.1`, `7.3.1`; обґрунтування `7.3.2` неповне.
- **Файли:** `app/lib/auth.ts:10`, `:106`, `:115`, `:121`; `scripts/check-security-controls.cjs` прямо очікує чинність неактивної сесії через 29 днів.
- **Причина:** перевіряється лише `expiresAt`. `lastSeenAt` оновлюється, але не обмежує доступ. `hasAdminMfa()` перевіряє наявність дат, не давність.
- **Наслідки:** викрадена cookie або залишений відкритим пристрій дає довге вікно доступу, включно з адміністративними операціями. Спосіб викрадення cookie цим аудитом не встановлено.
- **Виправлення:** погодити risk-based idle/absolute policy, коротшу для привілейованих сесій; enforced server-side. Наприклад, 15 хв idle для адміністрації й 12 год absolute — пропозиція політики, а не універсальні числа ASVS.
- **Запропонований код:** додати `gt(sessions.lastSeenAt, idleCutoff)` до атомарного UPDATE з `returning()`, а absolute cutoff — до серверної перевірки; використовувати кількість оновлених рядків як рішення про доступ. Не робити небезпечну окрему перевірку перед UPDATE. Після expiry вимагати нову автентифікацію і MFA.
- **Перевірка:** тест `AUD-001` відхиляє 29 днів неактивності; додати граничні тести обраного idle/absolute cutoff і паралельних запитів. Оновити старі тести, що вимагають протилежної поведінки.

### AUD-002 — Після MFA не ротуються токени; повторний login залишає попередній токен

- **Severity:** Medium. **Статус:** Confirmed.
- **OWASP:** A07:2025; ASVS `7.2.4`.
- **Файли:** `app/api/security/route.ts:103`, `app/lib/auth.ts:49`, `app/api/auth/login/route.ts:45`.
- **Причина:** MFA змінює поля поточного session row. `createSession()` вставляє новий рядок, не завершує поточний cookie token.
- **Наслідки:** копія password-only токена стає повністю авторизованою, коли жертва завершує MFA. Копія попередньої поточної сесії також залишається чинною після повторного входу. Це не доведена можливість нав'язати довільну cookie: токени випадкові.
- **Виправлення:** під час завершення MFA/reauth створювати новий bearer token; переносити стан у нову сесію й видаляти попередню атомарно. Під час звичайного login завершувати саме попередній поточний token; політику інших пристроїв визначити окремо.
- **Запропонований код:** у MFA transaction замість `update(sessions).set(...)` виконати `insert(sessions)` із новим SHA-256 token digest і `delete(sessions).where(eq(sessions.id, oldId))`; після commit встановити нову HttpOnly cookie. Сервер має відхиляти oldId незалежно від нової cookie.
- **Перевірка:** `AUD-002` виконує реальний MFA endpoint, повторно підставляє стару cookie та очікує відмову. Додати аналогічний тест повторного login та race/replay.

### AUD-003 — MFA обов'язкова лише для адміністрації

- **Severity:** Medium. **Статус:** Confirmed; невідповідність цільовому L2, а не обхід чинної admin MFA.
- **OWASP:** A07:2025; ASVS `6.3.3`.
- **Файли:** `app/lib/auth.ts:112`, `app/lib/auth.ts:127`, `app/api/auth/login/route.ts:48`, `app/api/profile/route.ts:22`.
- **Причина:** сесії без `mfaSecret` приймаються для звичайних захищених функцій; enrollment добровільний.
- **Наслідки:** компрометації пароля звичайного акаунта достатньо для доступу до профілю, команд та запрошень. Підтвердження email під час реєстрації не є другим фактором кожного входу.
- **Виправлення:** обов'язковий MFA enrollment і challenge для всіх акаунтів у заявленому L2 scope або явно задокументований виняток із компенсуючими заходами. Не називати виняток повною відповідністю без оцінки.
- **Запропонований код:** централізований account-access guard, який повертає 428 для не enrolled/не підтверджених сесій; окремо дозволити лише enrollment/challenge/logout/recovery. Застосувати до profile/team/event APIs і SSR `requireUser()`.
- **Перевірка:** `AUD-003` наразі отримує 200 на profile GET для password-only user. Після зміни він має отримувати challenge, а завершена MFA — 200. Перевірити enrollment loop та recovery.

### AUD-004 — Політика паролів забороняє довгі фрази без uppercase/symbol

- **Severity:** Low. **Статус:** Confirmed.
- **OWASP:** A07:2025; ASVS `6.2.5`.
- **Файли:** `app/lib/auth-validation.ts:30`, `:49`, `:50`; `app/lib/password-policy.ts:5`.
- **Причина:** uppercase і спеціальний символ є обов'язковими.
- **Наслідки:** неприйняття сильних парольних фраз, заохочення передбачуваних модифікацій; пряма нормативна невідповідність. Мінімум 8 сам по собі не є порушенням ASVS 5.0.0 `6.2.1`; 15 — рекомендований мінімум.
- **Виправлення:** залишити довжину, точне Unicode-порівняння, перевірку витоків і common/context denylist, прибрати composition requirements.
- **Запропонований код:** вилучити `requirements.uppercase && requirements.symbol` з `validPassword()`, синхронізувати UI/copy; HIBP не прибирати. Окремо визначити документований перелік контекстних слів.
- **Перевірка:** `AUD-004` із довгою lowercase-фразою; слабкі/відомі паролі все ще відхиляються, paste і 64 символи дозволені.

### AUD-005 — Немає повного керування активними сесіями

- **Severity:** Medium. **Статус:** Confirmed.
- **OWASP:** A07:2025, A06:2025 Insecure Design; ASVS `7.4.5`, `7.5.2`.
- **Файли:** `app/api/security/route.ts:19`, `:59`, `:97`; `app/security/security-client.tsx:94`; інвентар `app/api/`.
- **Причина:** GET `/api/security` повертає лише enabled/verified. Є MFA-protected «завершити інші сесії», але немає списку, вибіркового відкликання, current-session management або адміністративного відкликання сесій іншого user. Без MFA користувач не може скористатися цією дією.
- **Наслідки:** обмежені можливості реагування на викрадені сесії; owner/admin не може оперативно завершити їх через застосунок.
- **Виправлення:** owner-scoped inventory/revoke API з повторною автентифікацією; окремий admin revoke з належним permission та аудитом.
- **Запропонований код:** повертати випадкові публічні handles сесій, `createdAt`, `lastSeenAt`, current flag; не повертати session digest. DELETE має включати `and(eq(session.userId, identity.id), eq(publicHandle,...))`; admin path — окрема permission і audit transaction.
- **Перевірка:** user A не бачить/не відкликає B; скомпрометована cookie перестає працювати після відкликання; адміністратор діє лише з MFA та записом аудиту.

### AUD-006 — Видалення й повторна реєстрація скидають турнірне закріплення

- **Severity:** Medium. **Статус:** Confirmed.
- **OWASP:** A06:2025; ASVS `2.3.2`.
- **Файли:** `db/schema.ts:310`, `:317`; `app/lib/events/team-management-server.ts:45`, `:455`; `app/api/profile/delete/route.ts:101`; `app/lib/erase-account-data.ts:127`.
- **Причина:** `event_commitments.user_id` має `ON DELETE CASCADE`. Нова реєстрація тієї самої email створює інший userId; записи участі анонімізуються, persistent commitment втрачається.
- **Наслідки:** правило «одна команда на подію» можна обійти через життєвий цикл акаунта, якщо вікно реєстрації/набору ще дозволяє нову участь. Повторне підтвердження email не відновлює закріплення. Наявний README уже визнає цей продуктово-безпековий борг.
- **Виправлення:** окрема псевдонімна commitment identity з обмеженим строком збереження на час події та погодженою політикою приватності. Не забороняти видалення акаунта як універсальний засіб.
- **Запропонований код:** окрема таблиця `(event_key, subject_hmac, team_key, expires_at)` із unique `(event_key, subject_hmac)` без cascade на user; `HMAC(dedicatedKey, canonicalVerifiedEmail)` замість raw email. Перевіряти її в `commitToTeam()` для нового акаунта. Це перекриває повторне використання тієї самої email, але не інші адреси без додаткового identity proofing.
- **Перевірка:** `AUD-006` доводить втрату обмеження на реальних migrations + `commitToTeam()` після cascade/recreate. Окремо потрібен end-to-end сценарій через API видалення/реєстрації й відкриту подію; його тут не виконано.

### AUD-007 — Відмови авторизації та частина auth-операцій не журналюються

- **Severity:** Medium. **Статус:** Confirmed.
- **OWASP:** A09:2025 Security Logging and Alerting Failures; ASVS `16.3.1`, `16.3.2`, `16.3.3`.
- **Файли:** `app/lib/auth.ts:127`, `app/api/admin/users/route.ts:82`, `app/api/admin/content/route.ts:89`, `app/api/auth/logout/route.ts:6`, `app/lib/security-log.ts:5`.
- **Причина:** guard returns 403/428 без structured event; logout не логований; явний revoke позначається `mfa_success`, попри наявний unused `sessions_revoked` event type. Caddy access-log sink у конфігурації не задано.
- **Наслідки:** спроби доступу до admin APIs і зміни прав можуть залишитися непоміченими; немає повного розслідуваного ланцюга auth-подій.
- **Виправлення:** централізований audit для deny/challenge/revoke/logout із bounded metadata, correlation ID та захистом від log-flood. Коди й токени не логувати.
- **Запропонований код:** додати типи `authorization_denied`, `origin_rejected`, `logout`; викликати `logSecurityEvent()` перед guard returns; для `body.action === 'revoke'` використовувати `sessions_revoked`, записувати actor/target/route/result у явну схему.
- **Перевірка:** синтетичні 403/428/revoke/logout залишають очікувані події; журнали не містять cookie, password, TOTP, raw email/IP або control-character injection.

### AUD-008 — Runtime-акаунт може змінювати/видаляти журнали

- **Severity:** Medium. **Статус:** Confirmed для конфігурації привілеїв; фактичні production grants не перевірені.
- **OWASP:** A09:2025, A02:2025 Security Misconfiguration; ASVS `13.2.2`, `16.4.2`, `16.4.3`.
- **Файли:** `scripts/provision-db.mjs:21`, `scripts/security-monitor.mjs:3`, `scripts/audit-retention.mjs:11`, `docker-compose.yml` services app/security-monitor/audit-retention.
- **Причина:** runtime role отримує SELECT/INSERT/UPDATE/DELETE на всі public tables, крім окремо захищеного public-ID registry. Логи зберігаються в тій самій БД з тими самими credentials у workers; захищений зовнішній log sink не задано.
- **Наслідки:** після компрометації runtime DB credentials або виконання довільного SQL можна знищити/підмінити історію. Власне SQL injection цим аудитом не знайдено.
- **Виправлення:** розділити writer/reader/retention credentials; append-only для application audit; контрольоване privacy erasure через narrow function; окремий логічно ізольований collector.
- **Запропонований код:** після загальних grants виконати `REVOKE UPDATE, DELETE ON security_events, admin_audit_logs FROM app_role`; retention надати окремій ролі. Переробити `eraseAccountData()` на вузьку audited SECURITY DEFINER процедуру з фіксованим search_path або відокремити PII від immutable event, інакше revocation зламає account deletion.
- **Перевірка:** справжній PostgreSQL під app_role дозволяє INSERT, але не UPDATE/DELETE/TRUNCATE; retention працює тільки своїм акаунтом; account erasure не регресує; окремий collector переживає втрату app DB.

### AUD-009 — Cookies, HSTS і CSP мають прогалини hardening L2

- **Severity:** Low. **Статус:** Confirmed.
- **OWASP:** A02:2025; ASVS `3.3.1`, `3.3.3`, `3.4.1`, `3.4.3`.
- **Файли:** `app/lib/auth.ts:9`, `:36`; `next.config.ts:18`; `Caddyfile:58`, `:86`; `proxy.ts:28`.
- **Причина:** session cookie `amaterasu_session` без `__Host-`/`__Secure-`; HSTS має рік, але без `includeSubDomains`; CSP використовує `base-uri 'self'`, тоді як мінімум вимоги ASVS — `'none'`. Early limiter responses не отримують CSP цього Proxy.
- **Наслідки:** слабша ізоляція cookie від sibling-host сценаріїв, неповна HTTPS-політика піддоменів і менший захист при HTML injection. Небезпечний піддомен чи HTML injection не доведено.
- **Виправлення:** production `__Host-amaterasu_session` з Secure/Path=/ і без Domain; HSTS includeSubDomains після інвентаризації піддоменів; `base-uri 'none'`; застосовувати headers також до error/limit responses.
- **Запропонований код:** `const SESSION_COOKIE = production ? '__Host-amaterasu_session' : 'amaterasu_session'`; `max-age=31536000; includeSubDomains` в обох конфігураціях; замінити директиву CSP. При переході стару cookie видалити та запланувати logout старих сесій; не додавати preload без окремого рішення.
- **Перевірка:** локальний production build: валідна `__Host-` cookie, CSP nonce, headers на 200/403/429/503, image/SVG exceptions, HTTPS на кожному керованому піддомені.

### AUD-010 — Чернетки адміністрації переживають logout і не прив'язані до користувача

- **Severity:** Medium. **Статус:** Confirmed у коді; браузерне відтворення між акаунтами не виконано.
- **OWASP:** A01:2025 Broken Access Control, A06:2025; ASVS `14.3.1`, `14.3.3`.
- **Файли:** `app/admin/draft-session.ts:31`, `:38`, `:111`, `:142`; `app/site-chrome.tsx:132`; `app/api/auth/logout/route.ts:6`.
- **Причина:** IndexedDB workspace keyed випадковим sessionStorage ID, але не authenticated user; той самий ключ відновлюється після logout/login у вкладці. Logout перезавантажує документ, не очищає цю БД/fallback. Закриття вкладки може залишити orphan IndexedDB records.
- **Наслідки:** наступний адмін/редактор на тому самому browser profile може прочитати/випадково опублікувати чужі неопубліковані чернетки. Це локальна межа конфіденційності, не віддалений unauthenticated доступ до IndexedDB.
- **Виправлення:** sensitive drafts зберігати на сервері з owner authorization; для дозволеного локального кешу — user binding, очищення на logout/account change/expiry, retention і захист від async write після очищення.
- **Запропонований код:** `await stopDraftPersistence(); await clearDraftWorkspace();` перед signout navigation; key на основі перевіреного user identity + generation; очистити IndexedDB store і обидва sessionStorage keys. `Clear-Site-Data: "storage"` може допомогти, але потребує оцінки впливу та не замінює client cleanup.
- **Перевірка:** A зберігає синтетичну неопубліковану чернетку → logout → B у тій самій вкладці; чернетка відсутня, асинхронний writer її не відновлює. Перевірити expiry і revocation без явного logout.

### AUD-011 — Вартісні GET API не мають application rate limits

- **Severity:** Low. **Статус:** Confirmed щодо відсутності контролю; поріг відмови в обслуговуванні не вимірювався.
- **OWASP:** A06:2025; ASVS `2.4.1`, `15.2.2`.
- **Файли:** `proxy.ts:12`, `app/api/profile/teams/route.ts:24`, `app/lib/events/profile-teams.ts:23`, `app/lib/events/team-management-server.ts:185`, `app/api/admin/event-registrations/route.ts:22`, `app/lib/events/registration-server.ts:6`.
- **Причина:** Proxy пропускає GET/HEAD/OPTIONS без limiter. GET teams запускає cleanup, що читає події та бере locks; реєстраційні read helpers без pagination можуть читати весь набір. Ліміти запису не обмежують ці шляхи.
- **Наслідки:** повторні читання здатні навантажити БД/locks і затримати реєстрацію. Cloudflare edge rules не перевірені; load/flood тест не проводився згідно з недеструктивними межами.
- **Виправлення:** винести cleanup з read path у worker, індекси/пагінація, окремі account/IP read budgets із допустимим UX, cache лише для публічних DTO.
- **Запропонований код:** прибрати `await cleanupClosedInvitations()` із `profileTeams()`, дати worker вузький cleanup job; додати bounded pagination до DAL; застосувати `limitApiRequest` та account budget до вибраних дорогих GET.
- **Перевірка:** невелика кількість локальних запитів у тесті досягає заданого budget і повертає 429/Retry-After; GET не змінює таблиці й не виконує глобальний cleanup; сторінка не пропускає записи між курсорами.

### AUD-014 — Recovery codes не досягають порога ASVS для звичайного SHA-256

- **Severity:** Low. **Статус:** Confirmed; практичний brute force 96 біт не продемонстрований і не вважається реалістично доведеним.
- **OWASP:** A04:2025 Cryptographic Failures; ASVS `6.5.2`.
- **Файли:** `app/lib/mfa.ts:70`, `:73` (функції `recoveryHash`, `newRecoveryCodes`).
- **Причина:** `randomBytes(12)` дає 96 біт; зберігається unsalted SHA-256. ASVS дозволяє звичайний hash для lookup secrets від 112 біт, а нижче вимагає password KDF із salt.
- **Наслідки:** відсутня нормативно очікувана додаткова вартість offline-перебору після витоку hash. Загалом ці випадкові коди залишаються сильними; оцінка Low відображає переважно compliance gap.
- **Виправлення:** найпростіше — нові коди 128 біт; для старих застосувати KDF/обмежений строк міграції, не втратити можливість відновлення без попередження.
- **Запропонований код:** `randomBytes(16).toString('hex')` і UI maxLength з 24 до 32; parser/типи/тести синхронізувати. Зберегти one-time transaction consumption і rate limits. Врахувати старі 24-character codes під час міграції.
- **Перевірка:** нові коди мають 128 біт та правильну довжину, старі обробляються згідно з планом, повторне застосування і паралельний replay відхиляються.

### AUD-016 — Гонка login/reset дозволяє створити сесію після скидання пароля

- **Severity:** Medium. **Статус:** Confirmed локальним керованим interleaving реальних routes.
- **OWASP:** A07:2025 Authentication Failures; ASVS `7.4.3` (гарантія відкликання після password reset).
- **Файли:** `app/api/auth/login/route.ts:22`, `:33`, `:45`; `app/api/auth/reset-password/route.ts:56`, `:60`; `app/lib/auth.ts:49`.
- **Причина:** login читає passwordHash і перевіряє його до вставки сесії, без повторного порівняння під account lock. Reset змінює hash і видаляє сесії у своїй транзакції. Login, розпочатий до reset, може вставити нову сесію після його commit.
- **Наслідки:** клієнт, який знає старий пароль і має запит входу в обробці, може зберегти доступ після успішного скидання. Для акаунта з MFA наступний challenge залишається; підтверджений тест використовує звичайного user. Самостійного обходу MFA не показано.
- **Виправлення:** серіалізувати створення сесії зі зміною credentials. Дорогий KDF не тримати під DB lock без потреби: після перевірки взяти `users FOR UPDATE`, перевірити незмінність version/hash і вставити session в тій самій транзакції. Reset використовує той самий lock.
- **Запропонований код:** `db.transaction(async tx => { const current = await tx.select().from(users).where(eq(users.id,id)).for('update'); if (current[0]?.passwordHash !== previouslyVerifiedHash) return invalidCredentials; await insertSession(tx,...); })`; cookie встановити після commit. Ще краще — credentialVersion у user/session із перевіркою під час читання.
- **Перевірка:** `AUD-016` призупиняє login після справжнього password verification, завершує реальний reset route з синтетичною HIBP-відповіддю, потім продовжує login. Зараз обидва повертають 200; після виправлення старий login має відхилятися. Додати дзеркальний порядок: якщо login commit перший, reset має відкликати його сесію.

### AUD-013 — Вразлива dev-залежність minimatch 11.0.8

- **Severity:** Low. **Статус:** Confirmed для affected version; exploitability з HTTP запитів застосунку не підтверджена.
- **OWASP:** A03:2025 Software Supply Chain Failures; ASVS V15.1/V15.2.
- **Файли:** `package.json:60`, `package-lock.json:2956`; ланцюг `eslint-config-next → typescript-eslint → @typescript-eslint/typescript-estree → minimatch`.
- **Vulnerability reference:** [CVE-2026-141514 / GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w), CVSS 3.7; affected `>=11.0.6 <=11.0.9`, patched `11.0.10`.
- **Причина:** override фіксує `minimatch` на `11.0.8`. Advisory описує вплив `__proto__` в options на спільний matcher cache, що змінює результати наступних викликів. Це не доведене RCE і не глобальне забруднення Object.prototype.
- **Наслідки:** за передавання недовірених options у tooling можливе порушення цілісності pattern decisions. Lockfile позначає affected node `dev: true`; application import/path від user input до нього не знайдено. Production npm dependencies за цим advisory scan не мають reported vulnerabilities; це не перевірка OS/native images.
- **Виправлення:** оновити override до `11.0.10` або новішої перевіреної сумісної версії та узгоджено оновити lockfile. Автоматичний `npm audit fix` не запускати без review.
- **Запропонований код:** у `overrides['@typescript-eslint/typescript-estree'].minimatch` замінити `11.0.8` на `11.0.10`; regenerated lockfile перевірити; broad dependency upgrade не потрібний для цього конкретного advisory.
- **Перевірка:** свіжий `npm audit --json --ignore-scripts`, `npm ls minimatch --all`, lint/typecheck/regression tests; affected node більше не входить у range.

## Питання, що потребують перевірки

### AUD-012 — Внутрішній transport encryption

- **Severity:** Medium. **Статус:** To Verify.
- **OWASP:** A04:2025; ASVS `12.3.1`, `12.3.3`.
- **Файли:** `Caddyfile:51`, `:79`; `docker-compose.yml:25`, `:141`; `db/index.ts:23`.
- **Причина/доказ:** Caddy проксіює `app:3000` по HTTP, tunnel origin — loopback HTTP; Compose DB URL не вимагає TLS, драйверу явний ssl mode не заданий.
- **Наслідки:** конфіденційність transport залежить від ізоляції host/container network; фактичне прослуховування або компрометація мережі не перевірялися.
- **Виправлення/запропонований код:** за вимогою L2 — внутрішній TLS/mTLS і DB verified TLS (`ssl: 'verify-full'` або сумісний trust configuration); tunnel transport контролювати окремо. Якщо модель дозволяє host-local trust boundary, документувати ризик і формальний виняток.
- **Перевірка:** ізольований production-like Compose з тестовими CA: invalid cert відхиляється, plaintext connection не допускається; перегляд мережевої сегментації без production probes.

### AUD-015 — Політика конфіденційності неопублікованих медіа / перевірка відео

- **Severity:** Informational. **Статус:** To Verify.
- **OWASP:** A01:2025, A06:2025; ASVS `5.2.2`, `5.4.3`, `14.2.4`.
- **Файли:** `app/api/admin/media/route.ts:100`, `app/api/media/[file]/route.ts:5`, `Caddyfile:12`, `:30`.
- **Причина:** uploaded content доступний за UUID URL ще до публікації й без DB authorization; Caddy читає його напряму. Це може бути навмисна публічна media policy. Відео перевіряється за сигнатурою/brand, без повного demux/сканера; raster має сильнішу перевірку Sharp.
- **Наслідки:** UUID не є authorization, тому приватність draft-media не гарантована після розкриття URL; можливе збереження malformed контейнерів. Exploit decoder або розкриття реального draft не перевірялися.
- **Виправлення/запропонований код:** якщо draft media є конфіденційними — private storage state + authenticated handler або expiring signed URLs, публічний promotion лише після publish; Caddy bypass лише для promoted assets. Додати isolated parser/scanner з CPU/time/memory budgets і quarantine перед публікацією.
- **Перевірка:** синтетичний draft URL недоступний анонімно до publish за затвердженою політикою; malformed video відхиляється; дозволені media мають правильний MIME та headers.

## Перевірені захисти

| Control ID | Severity      | Статус | Код / доказ                                                               | Результат                                                                                                               |
| ---------- | ------------- | ------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| PASS-01    | Informational | Passed | `app/lib/password.ts:13`; check-passwords                                 | scrypt N=32768/r=8/p=3, 16-byte salt; exact Unicode; legacy bcrypt підтримується                                        |
| PASS-02    | Informational | Passed | `app/lib/auth.ts:49`; audit test                                          | 32 random bytes, SHA-256 DB digest, production Secure/HttpOnly/SameSite=Lax; logout відхиляє скопійовану cookie         |
| PASS-03    | Informational | Passed | `app/api/security/route.ts:37`; check-security-controls                   | Account row lock, TOTP counter replay rejection, single-use recovery, AES-GCM/AAD user binding                          |
| PASS-04    | Informational | Passed | `app/lib/request-origin.ts:3`; check-auth-security                        | Missing/null/foreign Origin rejected; PUBLIC_SITE_URL не залежить від spoofed forwarding headers                        |
| PASS-05    | Informational | Passed | `app/lib/auth-request.ts:61`; check-auth-rate-limits                      | Atomic PostgreSQL counters, незалежні account/IP бюджети, restart persistence, fail closed, Retry-After                 |
| PASS-06    | Informational | Passed | `app/lib/request-body.ts:18`; audit/body tests                            | Streamed bytes/time bounds, malformed UTF-8/JSON, object-only JSON, multipart field-flood bound                         |
| PASS-07    | Informational | Passed | `app/lib/access.ts:1`; admin users/content routes                         | Server-side role/section matrix; owner-only grants; user body не може змінити role/email                                |
| PASS-08    | Informational | Passed | `app/lib/cms/remote-image.ts:46`; check-remote-image                      | HTTPS/public IPv4, DNS pinning, redirect revalidation, byte/time bounds; без реальних remote fetch                      |
| PASS-09    | Informational | Passed | `app/lib/cms/safe-image.ts:7`; check-media-security                       | Image re-encode, EXIF/GPS stripping, dimensions/pages/signatures, concurrency bound, owned quotas/rollback              |
| PASS-10    | Informational | Passed | `app/lib/events/registration-transaction.ts:19`; check-event-registration | Captain/resource ownership, consent/rules hash, capacity locks, duplicate/unique constraints, reserve rules             |
| PASS-11    | Informational | Passed | `app/lib/cms/public-data.ts:27`; registration-server public DTO           | Draft news не входять до public API; session hashes/contact fields не входять до public DTO                             |
| PASS-12    | Informational | Passed | `app/api/profile/delete/route.ts:75`; check-account-deletion              | Session-bound HMAC deletion code, expiry, attempts, cascades, queued media cleanup і revocation                         |
| PASS-13    | Informational | Passed | `app/lib/email.ts:25`; check-email                                        | Production SMTP TLS required; EMAIL_DEV_MODE не розкриває коди у production                                             |
| PASS-14    | Informational | Passed | `scripts/encrypt-backup.mjs:19`; check-security-controls                  | AES-GCM backup round-trip і tampering rejection на синтетичних файлах                                                   |
| PASS-15    | Informational | Passed | Dockerfile / .dockerignore / Compose                                      | Non-root app, no published app/db ports, cap_drop і no-new-privileges на app, секрети/Git не копіюються в image context |

`Passed` тут не перекриває суміжні проблеми: сильні токени не виправляють їхній lifecycle; валідний Origin не доводить правильну production proxy topology; тести image upload не доводять безпеку всіх відеокодеків.

## Результати автоматизації

Наявний `npm.cmd test`: **exit 0**, усі 17 скриптів у package.json завершилися. Перевірено SQL migrations, auth/reset/delete, concurrency/rate limits, SSRF, SVG/XXE, media, roles, content, email, tournament business rules та analytics. React warnings у render stubs (`scroll`, `prefetch`, `unoptimized`) не є підтвердженою security problem.

Новий набір:

```powershell
node --test scripts/security-audit.test.cjs
node scripts/security-audit.test.cjs --require-asvs
node node_modules/eslint/bin/eslint.js scripts/security-audit.test.cjs
```

Підсумковий звичайний запуск: **6 захисних підперевірок пройшли, 6 відомих прогалин виконалися як failing TODO assertions**; загальний runner рахує також контейнерний тест (13 tests, 7 pass, 6 todo, exit 0). TODO не пропускає виконання і не означає захист пройдено.

Strict запуск: **exit 1**, ті самі шість acceptance-перевірок провалилися без TODO. Це очікуваний негативний результат до виправлень. Локальні журнали: `output/security-audit/acceptance-tests.txt`, `output/security-audit/audit-tests.tap`; усі наведені там акаунти й токени синтетичні. ESLint нового тесту й `tsc --noEmit --incremental false`: exit 0. Не інтегровано до `package.json`, щоб не змінювати вихідні конфігурації без погодження.

Після явного дозволу користувача на metadata export виконано актуальний npm registry advisory scan: `npm audit --json --ignore-scripts --cache ./output/security-audit/npm-cache`, **exit 1 через 1 Low**, 0 moderate/high/critical; 535 dependencies у metadata audit. Результат: `output/security-audit/npm-audit.json`. Єдина знахідка — dev-only `minimatch` (AUD-013). Manifest/lockfile не оновлювалися. Advisory і patched range звірено з GitHub Advisory Database.

VM loader підміняє лише інфраструктурні межі та транспілює справжні модулі. Це не повний Next HTTP/browser test: не перевіряє routing normalization, фактичну CSP браузера, Set-Cookie на wire, Caddy чи Cloudflare. Код `AUD-006` перевіряє cascade + commit logic, а не повний user workflow. Не виконувалися load/fuzz scans, production build із робочою БД або destructive maintenance/backup scripts.

## Що не вдалося перевірити

| Механізм / доказ                                                                   | Статус         | Причина і потрібний наступний крок                                                                                  |
| ---------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------- |
| Image/OS/native CVEs                                                               | To Verify      | npm scan завершено; базові images, Node/OpenSSL, PostgreSQL/Caddy і Sharp/libvips потребують окремого image scanner |
| Production HTTPS/certificates/TLS versions, CDN cache, headers на wire             | To Verify      | Production активні перевірки виключено; потрібне локальне staging із відповідною конфігурацією                      |
| Cloudflare tunnel/firewall/trusted client IP                                       | To Verify      | Немає runtime topology; localhost binding є в Compose, але cloudflared config не представлений                      |
| Фактичні DB privileges/SSL/roles                                                   | To Verify      | PGlite доводить SQL semantics, але не production PostgreSQL deployment/grants                                       |
| Password hash population і legacy bcrypt cost/upgrade                              | To Verify      | Немає використання реальних даних; verifyPassword приймає bcrypt без rehash-on-login                                |
| MFA key rotation, secret manager, access ACL, entropy production secrets           | To Verify      | Локально є examples/preview; plaintext значення секретів не оцінювалися й не експортувалися                         |
| Draft confidentiality між browser accounts і після expiry                          | To Verify      | Статичний persistence path підтверджено; browser E2E не запускався                                                  |
| Log collection/retention/alert delivery/NTP                                        | To Verify      | Код monitor існує, external sink/операційні докази відсутні; SECURITY_ALERT_EMAIL в example порожній                |
| SQL restore disaster recovery / filesystem snapshot consistency / off-site backups | To Verify      | Crypto helper протестовано; реальні backup/restore worker і інфраструктура не запускалися                           |
| Всі параметри бізнес-логіки й product exceptions                                   | To Verify      | Немає повного незалежного threat model; відсутня перевірка identity через альтернативні email                       |
| Secret history scan / branch protection / CI execution / image provenance          | To Verify      | Перевірено поточний tracked tree/exclusions; повний історичний secret scanner і GitHub account не використовувалися |
| OAuth/OIDC, JWT, GraphQL, WebRTC, production WebSocket auth                        | Not Applicable | Відсутні в поточній реалізації; перед додаванням потрібен новий аудит                                               |
| Server Actions                                                                     | Not Applicable | Directives `use server` у перевіреному application tree не знайдено                                                 |

Додатково для ASVS: не отримано повного inventory класифікації даних, key lifecycle/rotation, офіційної session risk policy, default-deny egress policy та independent top-3000/context password dictionary. Статуси цих вимог залишені `To Verify` у матриці; відсутність доказів не підмінено автоматичним `Passed` або твердженням про експлуатацію.

## Облік дозволу на CVE-перевірку

Початкове network escalation було відхилено автоматичною перевіркою дозволів через передачу dependency metadata приватного проєкту npm registry. Користувач після пояснення явно відповів «Дозволяю передати metadata залежностей». Повторний read-only audit успішно отримав advisory report. Блокування для npm scan усунено через цей дозвіл; обхід політики не виконувався. Вихідний код і значення `.env` не включалися в advisory request.

Відсутність знайдених Critical/High чи успішні регресійні тести не є доказом повної захищеності. Після погоджених змін потрібні повторна оцінка всіх відкритих ASVS-вимог і перевірка production-like локального середовища.
