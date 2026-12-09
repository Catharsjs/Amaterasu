# Впровадження виправлень безпеки

Дата: 2026-12-09. Джерела: [аудит](SECURITY_AUDIT.md), [актуальна матриця](OWASP_ASVS_MATRIX.md).

## Погоджена політика

- AUD-001: сеанси користувачів і адміністрації діють 30 днів; idle timeout не додається, адміністративна MFA діє до завершення сеансу.
- AUD-003: MFA обов’язкова для адміністрації; для звичайних користувачів залишається добровільною. Якщо її ввімкнено, password-only сеанс не дає доступу до профілю.
- AUD-004: видалено лише обов’язкову велику літеру. Спеціальний символ, 8–64 Unicode-символи, заборона поширених/повторюваних паролів і HIBP лишаються.

Це свідомі продуктові винятки, а не твердження повної відповідності ASVS L2.

## Реалізовано

| ID               | Зміна                                                                                                                                               | Доказ                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| AUD-002, AUD-016 | Атомарна заміна токена після MFA; повторний login завершує поточний token; перевірка незмінності passwordHash під user lock                         | Реальні auth routes у PGlite: old-token replay відхилено, login/reset interleaving відхилено                                              |
| AUD-005          | `/security`: список, вибіркове/масове відкликання, поточний пристрій; пароль і новий TOTP для enrolled; окремий admin revoke за public user ID      | Ownership/IDOR та негайна недійсність cookie; response не містить digest                                                                  |
| AUD-006          | HMAC підтвердженої email з незалежним ключем, без FK на user; backfill чинних commitments                                                           | Видалення/recreate тієї самої verified email не дозволяє іншу команду                                                                     |
| AUD-007          | Deny/origin/challenge/logout/revoke, HMAC subject, correlation ID, дедуплікація відмов; monitor враховує відмови; Caddy JSON access logs            | Structured event assertions; код/тіла/паролі/cookies не журналюються                                                                      |
| AUD-008          | Runtime append-only audit tables; окремі monitor/retention credentials; вузький owner-owned deletion trigger; Fluent Bit collector з окремим volume | PGlite SET ROLE: INSERT дозволено, UPDATE/DELETE/TRUNCATE відхилено, privacy erasure працює; реальне розгортання collector не запускалося |
| AUD-009          | `__Host-amaterasu_session`, Secure/Path=/ без Domain, legacy-cookie deletion; HSTS includeSubDomains, CSP base-uri none, deny-response headers      | Production-cookie та локальні Proxy 429 assertions                                                                                        |
| AUD-010          | AES-GCM browser cache із ключем конкретного authenticated session; ключ не зберігається в storage; очищення й fencing async writer                  | Browser VM: інший акаунт не читає draft, expiry/logout видаляє кеш, writer його не відновлює                                              |
| AUD-011          | GET network/account budgets, cursor pages, повні roster для вибраних teams; worker cleanup замість GET cleanup                                      | Малий локальний budget -> 429/Retry-After; GET не видаляє запрошення; курсори без втрат/дублів                                            |
| AUD-013          | minimatch override і lockfile 11.0.10                                                                                                               | Повторний npm audit: 0 vulnerabilities; [advisory](https://github.com/advisories/GHSA-3924-r96c-gp9w)                                     |
| AUD-014          | Нові recovery codes 128 біт і поле 32 символи; одноразове обгортання старих SHA digests у salted scrypt                                             | Нові й старі коди, one-time consumption і replay regression tests                                                                         |

## Розгортання

1. Створити незалежні URL-safe випадкові секрети `EVENT_COMMITMENT_KEY`, `AUDIT_DB_PASSWORD`, `MONITOR_DB_PASSWORD` (32+ символи); назви ролей у `.env.example`. Зберегти наявні `AUTH_SECRET` та `MFA_ENCRYPTION_KEY`. Не публікувати значення. Ключ commitments зберігати стабільним протягом активних подій; ротація потребує окремої міграції HMAC.
2. Зробити перевірену резервну копію. Запланувати maintenance і зупинити старі app/monitor/retention workers перед зміною grants, щоб старий erase/retention код не працював з новими привілеями.
3. Зібрати новий image. Запустити migration service: SQL 0021, одноразовий `backfill-security.mjs`, provision runtime/monitor/retention ролей. Міграція завершує старі сеанси; користувачам потрібно один раз увійти знову. Нові сеанси й надалі мають 30 днів.
4. Запустити app, security-monitor, audit-retention, log-collector та Caddy з оновленим Compose. Порт collector доступний лише через loopback; app не монтує його volume. Забезпечити операторську ротацію/retention `/logs/security.log` і зовнішнє резервування журналу. Незалежне збереження на тому самому host не замінює off-host sink при компрометації host.
5. На staging перевірити реальні PostgreSQL grants під кожною роллю, privacy erasure, відновлення зі старим recovery code, headers/cookie по HTTPS, 429/503, доставку events до collector та alerts. Перевірити HTTPS на всіх керованих піддоменах перед застосуванням HSTS includeSubDomains.

Псевдонімні commitments зберігаються, поки подія приймає реєстрації/заміни, та 30 днів після закриття; maintenance worker запускає цей відлік і видаляє прострочені записи. Це обмеження тієї самої verified email, а не доказ фізичної особи. Відобразити строк/мету в публічній політиці приватності перед production впровадженням.

Draft-cache мігрує з plaintext шляхом його відкидання. Старі локальні чернетки не відновлюються автоматично. Відкликання/заміна сеансу змінює ключ і робить старий ciphertext непридатним для читання. Сторінка перевіряє сеанс щохвилини; відкритий екран може відображати вже завантажений текст до наступної перевірки. Ключі не записуються в IndexedDB/sessionStorage.

## Що залишається перевірити

AUD-012: внутрішні TLS/mTLS, DB CA/hostname verification і фактична межа довіри host/container/tunnel. Чинний Compose має внутрішній HTTP; його не оголошено виправленим або повністю ASVS-сумісним.

AUD-015: чинна політика uploaded content залишається публічною за UUID URL; приватність неопублікованих медіа та повний video demux/scanning не доведені. Ці пункти первинного аудиту мали `To Verify`. Потрібні рішення щодо private/promoted states та staging перевірки.

Інші `To Verify` матриці (image/native CVEs, SBOM/SLA, секрети, backups/restore, CDN/TLS, operational evidence) не закриваються лише змінами вихідного коду.

## Локальна перевірка

`npm test` включає strict security regression suite і browser-storage VM suite; `npm run lint`, `tsc --noEmit --incremental false`, production build та npm advisory scan перевіряються окремо. Підсумок виконаних перевірок: `npm test`, ESLint, TypeScript і production build — exit 0; strict security suite — 20/20, TODO 0; browser draft VM — pass; повторний `npm audit` — 0 vulnerabilities. Docker/PostgreSQL production-like запуск недоступний у цьому середовищі (Docker CLI відсутній). Реальні production ресурси не використовуються. Локальні журнали запусків: `output/security-audit/` (Git-ignored).
