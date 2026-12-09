# OWASP ASVS 5.0.0 — матриця Level 2

Дата: 2026-12-09. Commit: `83efff293b5ec67884366b918e11908155d11e65`.

Джерело: [офіційний ASVS v5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en). Матриця включає всі вимоги L1 і L2 з 17 розділів; вимоги L3 не входять у ціль. Ідентифікатор у кожному розділі відповідає точному тексту за посиланням на стандарт. Опис доказів стосується фактичної реалізації, а не є перекладом нормативного тексту.

`Passed` означає перевірку в межах зазначеного коду/ізольованих тестів, а не production-атестацію. `Confirmed` означає виявлену невідповідність, `To Verify` — недостатні докази, `Not Applicable` — механізм відсутній. Статуси не є процентом повної захищеності. Повний звіт і пропозиції: [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

## Стан після виправлень 2026-12-09

Підтверджені проблеми виправлено в коді з локальними регресійними доказами, за винятком явно погоджених продуктових правил. `Accepted Policy` — рішення власника: AUD-001 (30 днів без idle timeout), AUD-003 (MFA обов’язкова для адміністрації, добровільна для інших), залишок AUD-004 (спеціальний символ та решта початкових правил збережені; uppercase більше не потрібна). Це не позначка повної відповідності ASVS L2.

`To Verify` не є підтвердженою вразливістю. Production grants/collector, transport (AUD-012), модель публічних медіа та video parser (AUD-015), TLS/CDN/backup та інші операційні докази лишаються відкритими. Реальні production зміни цим завданням не застосовувалися. Порядок впровадження: [SECURITY_REMEDIATION_PLAN.md](SECURITY_REMEDIATION_PLAN.md).

## V1 — 0x10 V1 Encoding and Sanitization

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x10-V1-Encoding-and-Sanitization.md).

| ASVS ID       | Level | Статус         | Доказ / що залишилося перевірити                                                    |
| ------------- | ----- | -------------- | ----------------------------------------------------------------------------------- |
| v5.0.0-1.1.1  | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.1.2  | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.2.1  | 1     | Passed         | React encoding, safeUrl, news renderer; check-site-data/content-editor.             |
| v5.0.0-1.2.2  | 1     | Passed         | React encoding, safeUrl, news renderer; check-site-data/content-editor.             |
| v5.0.0-1.2.3  | 1     | Passed         | React encoding, safeUrl, news renderer; check-site-data/content-editor.             |
| v5.0.0-1.2.4  | 1     | Passed         | Drizzle parameters; rolePasswordCommand quoting test; no request-derived sql.raw.   |
| v5.0.0-1.2.5  | 1     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.2.6  | 2     | Not Applicable | No LDAP/XPath/LaTeX/JNDI/memcache subsystem in reviewed code.                       |
| v5.0.0-1.2.7  | 2     | Not Applicable | No LDAP/XPath/LaTeX/JNDI/memcache subsystem in reviewed code.                       |
| v5.0.0-1.2.8  | 2     | Not Applicable | No LDAP/XPath/LaTeX/JNDI/memcache subsystem in reviewed code.                       |
| v5.0.0-1.2.9  | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.3.1  | 1     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.3.2  | 1     | Passed         | Static search: no eval/new Function in application.                                 |
| v5.0.0-1.3.3  | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.3.4  | 2     | Passed         | validateSocialSvg allowlist; script/XXE/external-resource tests.                    |
| v5.0.0-1.3.5  | 2     | Passed         | React encoding, safeUrl, news renderer; check-site-data/content-editor.             |
| v5.0.0-1.3.6  | 2     | Passed         | remote-image.ts DNS pinning/private IP/redirect guards; mocked network tests.       |
| v5.0.0-1.3.7  | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.3.8  | 2     | Not Applicable | No LDAP/XPath/LaTeX/JNDI/memcache subsystem in reviewed code.                       |
| v5.0.0-1.3.9  | 2     | Not Applicable | No LDAP/XPath/LaTeX/JNDI/memcache subsystem in reviewed code.                       |
| v5.0.0-1.3.10 | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.3.11 | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.4.1  | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.4.2  | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.4.3  | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-1.5.1  | 1     | Passed         | validateSocialSvg allowlist; script/XXE/external-resource tests.                    |
| v5.0.0-1.5.2  | 2     | Passed         | JSON parsing + explicit field allowlists; no arbitrary object deserializer.         |

## V2 — 0x11 V2 Validation and Business Logic

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x11-V2-Validation-and-Business-Logic.md).

| ASVS ID      | Level | Статус    | Доказ / що залишилося перевірити                                                                                                               |
| ------------ | ----- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| v5.0.0-2.1.1 | 1     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                            |
| v5.0.0-2.1.2 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                            |
| v5.0.0-2.1.3 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                            |
| v5.0.0-2.2.1 | 1     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                            |
| v5.0.0-2.2.2 | 1     | Passed    | Server validation, consent sequence, transactions and event locks; event-registration tests.                                                   |
| v5.0.0-2.2.3 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                            |
| v5.0.0-2.3.1 | 1     | Passed    | Server validation, consent sequence, transactions and event locks; event-registration tests.                                                   |
| v5.0.0-2.3.2 | 2     | Passed    | AUD-006: dedicated-key verified-email HMAC survives deletion; active-event retention + 30 days after closure; reincarnation regression passes. |
| v5.0.0-2.3.3 | 2     | Passed    | Server validation, consent sequence, transactions and event locks; event-registration tests.                                                   |
| v5.0.0-2.3.4 | 2     | Passed    | Server validation, consent sequence, transactions and event locks; event-registration tests.                                                   |
| v5.0.0-2.4.1 | 2     | Passed    | AUD-011: GET IP/account budgets, keyset registration pages with complete rosters; cleanup moved to worker; local 429 and read-only GET tests.  |

## V3 — 0x12 V3 Web Frontend Security

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x12-V3-Web-Frontend-Security.md).

| ASVS ID      | Level | Статус         | Доказ / що залишилося перевірити                                                                                                                                |
| ------------ | ----- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v5.0.0-3.2.1 | 1     | To Verify      | Images use sandbox/nosniff; video has only signature checks; no browser QA.                                                                                     |
| v5.0.0-3.2.2 | 1     | Passed         | React text rendering; news/Markdown regression tests.                                                                                                           |
| v5.0.0-3.3.1 | 1     | Passed         | AUD-009: production __Host- cookie, HSTS includeSubDomains, base-uri none and early deny CSP; local cookie/429 checks pass; deployed wire verification remains. |
| v5.0.0-3.3.2 | 2     | Passed         | Session SameSite=Lax + HttpOnly; cookie tests.                                                                                                                  |
| v5.0.0-3.3.3 | 2     | Passed         | AUD-009: production __Host- cookie, HSTS includeSubDomains, base-uri none and early deny CSP; local cookie/429 checks pass; deployed wire verification remains. |
| v5.0.0-3.3.4 | 2     | Passed         | Session SameSite=Lax + HttpOnly; cookie tests.                                                                                                                  |
| v5.0.0-3.4.1 | 1     | Passed         | AUD-009: production __Host- cookie, HSTS includeSubDomains, base-uri none and early deny CSP; local cookie/429 checks pass; deployed wire verification remains. |
| v5.0.0-3.4.2 | 1     | Passed         | No permissive credentialed CORS; Origin guard; state writes use unsafe methods.                                                                                 |
| v5.0.0-3.4.3 | 2     | Passed         | AUD-009: production __Host- cookie, HSTS includeSubDomains, base-uri none and early deny CSP; local cookie/429 checks pass; deployed wire verification remains. |
| v5.0.0-3.4.4 | 2     | Passed         | next.config.ts and Caddyfile nosniff/referrer policy; deployed response not tested.                                                                             |
| v5.0.0-3.4.5 | 2     | Passed         | next.config.ts and Caddyfile nosniff/referrer policy; deployed response not tested.                                                                             |
| v5.0.0-3.4.6 | 2     | To Verify      | Normal HTML CSP denies embedding; proxy early 429/503 omits CSP.                                                                                                |
| v5.0.0-3.5.1 | 1     | Passed         | No permissive credentialed CORS; Origin guard; state writes use unsafe methods.                                                                                 |
| v5.0.0-3.5.2 | 1     | Not Applicable | CSRF protection uses explicit Origin validation, not preflight alone.                                                                                           |
| v5.0.0-3.5.3 | 1     | Passed         | No permissive credentialed CORS; Origin guard; state writes use unsafe methods.                                                                                 |
| v5.0.0-3.5.4 | 2     | Not Applicable | One application origin; no separate co-hosted application in repository.                                                                                        |
| v5.0.0-3.5.5 | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                             |
| v5.0.0-3.7.1 | 2     | To Verify      | No obsolete browser plugins; npm scan found one dev-only Low; deployed browser/build verification remains.                                                      |
| v5.0.0-3.7.2 | 2     | Passed         | No legacy plugins; safeReturnPath permits only local paths.                                                                                                     |

## V4 — 0x13 V4 API and Web Service

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x13-V4-API-and-Web-Service.md).

| ASVS ID      | Level | Статус         | Доказ / що залишилося перевірити                                                    |
| ------------ | ----- | -------------- | ----------------------------------------------------------------------------------- |
| v5.0.0-4.1.1 | 1     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-4.1.2 | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-4.1.3 | 2     | To Verify      | Caddy overwrites trusted header; actual tunnel/firewall unavailable.                |
| v5.0.0-4.2.1 | 2     | To Verify      | No raw HTTP stack test of deployed Caddy/Next boundary.                             |
| v5.0.0-4.3.1 | 2     | Not Applicable | No production GraphQL/WebSocket application API; dev HMR excluded.                  |
| v5.0.0-4.3.2 | 2     | Not Applicable | No production GraphQL/WebSocket application API; dev HMR excluded.                  |
| v5.0.0-4.4.1 | 1     | Not Applicable | No production GraphQL/WebSocket application API; dev HMR excluded.                  |
| v5.0.0-4.4.2 | 2     | Not Applicable | No production GraphQL/WebSocket application API; dev HMR excluded.                  |
| v5.0.0-4.4.3 | 2     | Not Applicable | No production GraphQL/WebSocket application API; dev HMR excluded.                  |
| v5.0.0-4.4.4 | 2     | Not Applicable | No production GraphQL/WebSocket application API; dev HMR excluded.                  |

## V5 — 0x14 V5 File Handling

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x14-V5-File-Handling.md).

| ASVS ID      | Level | Статус    | Доказ / що залишилося перевірити                                                    |
| ------------ | ----- | --------- | ----------------------------------------------------------------------------------- |
| v5.0.0-5.1.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-5.2.1 | 1     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-5.2.2 | 1     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-5.2.3 | 2     | Passed    | News import bounds decompressed bytes; mocked gzip tests.                           |
| v5.0.0-5.3.1 | 1     | Passed    | Uploads outside source; UUID paths; strict filename checks; traversal tests.        |
| v5.0.0-5.3.2 | 1     | Passed    | Uploads outside source; UUID paths; strict filename checks; traversal tests.        |
| v5.0.0-5.4.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-5.4.2 | 2     | Passed    | Uploads outside source; UUID paths; strict filename checks; traversal tests.        |
| v5.0.0-5.4.3 | 2     | To Verify | No antivirus scanner found; raster re-encoding exists, videos use signatures.       |

## V6 — 0x15 V6 Authentication

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x15-V6-Authentication.md).

| ASVS ID       | Level | Статус          | Доказ / що залишилося перевірити                                                                                                           |
| ------------- | ----- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| v5.0.0-6.1.1  | 1     | To Verify       | Budgets documented; deliberate per-email lockout risk needs analysis.                                                                      |
| v5.0.0-6.1.2  | 2     | To Verify       | No documented context-specific password denylist found.                                                                                    |
| v5.0.0-6.1.3  | 2     | To Verify       | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                        |
| v5.0.0-6.2.1  | 1     | Passed          | 8–64 code points, masked inputs, paste permitted, exact verification, no forced rotation.                                                  |
| v5.0.0-6.2.2  | 1     | To Verify       | Only email-code recovery found; no dedicated current+new password change.                                                                  |
| v5.0.0-6.2.3  | 1     | To Verify       | Only email-code recovery found; no dedicated current+new password change.                                                                  |
| v5.0.0-6.2.4  | 1     | To Verify       | HIBP check implemented; separate top-3000 policy dataset not evidenced.                                                                    |
| v5.0.0-6.2.5  | 1     | Accepted Policy | AUD-004: uppercase requirement removed in server/UI; symbol, 8–64, Unicode and common/breached-password checks retained by owner decision. |
| v5.0.0-6.2.6  | 1     | Passed          | 8–64 code points, masked inputs, paste permitted, exact verification, no forced rotation.                                                  |
| v5.0.0-6.2.7  | 1     | Passed          | 8–64 code points, masked inputs, paste permitted, exact verification, no forced rotation.                                                  |
| v5.0.0-6.2.8  | 1     | Passed          | 8–64 code points, masked inputs, paste permitted, exact verification, no forced rotation.                                                  |
| v5.0.0-6.2.9  | 2     | Passed          | 8–64 code points, masked inputs, paste permitted, exact verification, no forced rotation.                                                  |
| v5.0.0-6.2.10 | 2     | Passed          | 8–64 code points, masked inputs, paste permitted, exact verification, no forced rotation.                                                  |
| v5.0.0-6.2.11 | 2     | To Verify       | No documented context-specific password denylist found.                                                                                    |
| v5.0.0-6.2.12 | 2     | Passed          | HIBP range check rejects breached inputs and fails closed; provider mocked.                                                                |
| v5.0.0-6.3.1  | 1     | Passed          | README documented auth budgets; atomic SQL persistence/concurrency tests.                                                                  |
| v5.0.0-6.3.2  | 1     | Passed          | No seeded/default application accounts found; development fixtures are not runtime accounts.                                               |
| v5.0.0-6.3.3  | 2     | Accepted Policy | AUD-003: owner retains mandatory admin MFA and optional MFA for ordinary users; pending-MFA accounts remain blocked.                       |
| v5.0.0-6.3.4  | 2     | To Verify       | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                        |
| v5.0.0-6.4.1  | 1     | Passed          | CSPRNG expiring single-use codes; no hints; reset keeps MFA and revokes sessions.                                                          |
| v5.0.0-6.4.2  | 1     | Passed          | CSPRNG expiring single-use codes; no hints; reset keeps MFA and revokes sessions.                                                          |
| v5.0.0-6.4.3  | 2     | Passed          | CSPRNG expiring single-use codes; no hints; reset keeps MFA and revokes sessions.                                                          |
| v5.0.0-6.4.4  | 2     | To Verify       | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                        |
| v5.0.0-6.5.1  | 2     | Passed          | TOTP/recovery replay/expiry guards, atomic counter consumption; isolated SQL tests.                                                        |
| v5.0.0-6.5.2  | 2     | Passed          | AUD-014: new 128-bit recovery codes; one-time migration wraps legacy digests in salted scrypt; code/replay tests pass.                     |
| v5.0.0-6.5.3  | 2     | Passed          | TOTP/recovery replay/expiry guards, atomic counter consumption; isolated SQL tests.                                                        |
| v5.0.0-6.5.4  | 2     | To Verify       | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                        |
| v5.0.0-6.5.5  | 2     | To Verify       | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                        |
| v5.0.0-6.6.1  | 2     | Not Applicable  | No PSTN/SMS authenticator.                                                                                                                 |
| v5.0.0-6.6.2  | 2     | To Verify       | Deletion binds session; reset/verification bind account, not originating browser.                                                          |
| v5.0.0-6.6.3  | 2     | Passed          | Account/network limits plus five code attempts; SQL concurrency tests.                                                                     |
| v5.0.0-6.8.1  | 2     | Not Applicable  | No federation/IdP authentication.                                                                                                          |
| v5.0.0-6.8.2  | 2     | Not Applicable  | No federation/IdP authentication.                                                                                                          |
| v5.0.0-6.8.3  | 2     | Not Applicable  | No federation/IdP authentication.                                                                                                          |
| v5.0.0-6.8.4  | 2     | Not Applicable  | No federation/IdP authentication.                                                                                                          |

## V7 — 0x16 V7 Session Management

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x16-V7-Session-Management.md).

| ASVS ID      | Level | Статус          | Доказ / що залишилося перевірити                                                                                                               |
| ------------ | ----- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| v5.0.0-7.1.1 | 2     | Accepted Policy | AUD-001: owner retains 30-day absolute sessions, session-long admin MFA and no idle timeout; boundary tests pass.                              |
| v5.0.0-7.1.2 | 2     | To Verify       | No explicit concurrent session limit policy found.                                                                                             |
| v5.0.0-7.1.3 | 2     | Not Applicable  | No federation/SSO implementation.                                                                                                              |
| v5.0.0-7.2.1 | 1     | Passed          | Server-side random reference sessions; logout/delete/reset/recovery revocation tests.                                                          |
| v5.0.0-7.2.2 | 1     | Passed          | Server-side random reference sessions; logout/delete/reset/recovery revocation tests.                                                          |
| v5.0.0-7.2.3 | 1     | Passed          | Server-side random reference sessions; logout/delete/reset/recovery revocation tests.                                                          |
| v5.0.0-7.2.4 | 1     | Passed          | AUD-002: MFA atomically replaces bearer and public handle; repeat login revokes current bearer; regression test passes.                        |
| v5.0.0-7.3.1 | 2     | Accepted Policy | AUD-001: owner retains 30-day absolute sessions, session-long admin MFA and no idle timeout; boundary tests pass.                              |
| v5.0.0-7.3.2 | 2     | To Verify       | 30-day absolute lifetime enforced; risk justification for privileged sessions incomplete.                                                      |
| v5.0.0-7.4.1 | 1     | Passed          | Server-side random reference sessions; logout/delete/reset/recovery revocation tests.                                                          |
| v5.0.0-7.4.2 | 1     | Passed          | Server-side random reference sessions; logout/delete/reset/recovery revocation tests.                                                          |
| v5.0.0-7.4.3 | 2     | Passed          | AUD-016: login rechecks verified password hash under the same user lock as reset; stale-login/reset interleaving rejected.                     |
| v5.0.0-7.4.4 | 2     | Passed          | Shared header includes logout; authenticated page chrome reviewed.                                                                             |
| v5.0.0-7.4.5 | 2     | Passed          | AUD-005: /api/security/sessions inventory and scoped revoke with reauth; /api/admin/sessions MFA/admin revoke; no digest DTO; IDOR tests pass. |
| v5.0.0-7.5.1 | 2     | Passed          | MFA setup/replacement requires password; enrollment requires fresh code.                                                                       |
| v5.0.0-7.5.2 | 2     | Passed          | AUD-005: /api/security/sessions inventory and scoped revoke with reauth; /api/admin/sessions MFA/admin revoke; no digest DTO; IDOR tests pass. |
| v5.0.0-7.6.1 | 2     | Not Applicable  | No federation/SSO implementation.                                                                                                              |
| v5.0.0-7.6.2 | 2     | Not Applicable  | No federation/SSO implementation.                                                                                                              |

## V8 — 0x17 V8 Authorization

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x17-V8-Authorization.md).

| ASVS ID      | Level | Статус         | Доказ / що залишилося перевірити                                                     |
| ------------ | ----- | -------------- | ------------------------------------------------------------------------------------ |
| v5.0.0-8.1.1 | 1     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.  |
| v5.0.0-8.1.2 | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.  |
| v5.0.0-8.2.1 | 1     | Passed         | Role/section checks + captain/user ownership + DTO allowlists; role and event tests. |
| v5.0.0-8.2.2 | 1     | Passed         | Role/section checks + captain/user ownership + DTO allowlists; role and event tests. |
| v5.0.0-8.2.3 | 2     | Passed         | Role/section checks + captain/user ownership + DTO allowlists; role and event tests. |
| v5.0.0-8.3.1 | 1     | Passed         | Role/section checks + captain/user ownership + DTO allowlists; role and event tests. |
| v5.0.0-8.4.1 | 2     | Not Applicable | No tenant isolation model in this application.                                       |

## V9 — 0x18 V9 Self contained Tokens

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x18-V9-Self-contained-Tokens.md).

| ASVS ID      | Level | Статус         | Доказ / що залишилося перевірити                                                           |
| ------------ | ----- | -------------- | ------------------------------------------------------------------------------------------ |
| v5.0.0-9.1.1 | 1     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-9.1.2 | 1     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-9.1.3 | 1     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-9.2.1 | 1     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-9.2.2 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-9.2.3 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-9.2.4 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |

## V10 — 0x19 V10 OAuth and OIDC

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x19-V10-OAuth-and-OIDC.md).

| ASVS ID        | Level | Статус         | Доказ / що залишилося перевірити                                                           |
| -------------- | ----- | -------------- | ------------------------------------------------------------------------------------------ |
| v5.0.0-10.1.1  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.1.2  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.2.1  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.2.2  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.3.1  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.3.2  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.3.3  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.3.4  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.1  | 1     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.2  | 1     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.3  | 1     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.4  | 1     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.5  | 1     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.6  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.7  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.8  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.9  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.10 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.4.11 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.5.1  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.5.2  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.5.3  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.5.4  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.5.5  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.6.1  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.6.2  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.7.1  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.7.2  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-10.7.3  | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |

## V11 — 0x20 V11 Cryptography

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x20-V11-Cryptography.md).

| ASVS ID       | Level | Статус    | Доказ / що залишилося перевірити                                                    |
| ------------- | ----- | --------- | ----------------------------------------------------------------------------------- |
| v5.0.0-11.1.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-11.1.2 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-11.2.1 | 2     | Passed    | Node crypto AES-256-GCM, random salt/IV/AAD; backup tamper tests.                   |
| v5.0.0-11.2.2 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-11.2.3 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-11.3.1 | 1     | Passed    | Node crypto AES-256-GCM, random salt/IV/AAD; backup tamper tests.                   |
| v5.0.0-11.3.2 | 1     | Passed    | Node crypto AES-256-GCM, random salt/IV/AAD; backup tamper tests.                   |
| v5.0.0-11.3.3 | 2     | Passed    | Node crypto AES-256-GCM, random salt/IV/AAD; backup tamper tests.                   |
| v5.0.0-11.4.1 | 1     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-11.4.2 | 2     | To Verify | New scrypt settings present; legacy bcrypt accepted without rehash or cost minimum. |
| v5.0.0-11.4.3 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-11.4.4 | 2     | Passed    | Node crypto AES-256-GCM, random salt/IV/AAD; backup tamper tests.                   |
| v5.0.0-11.5.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |
| v5.0.0-11.6.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду. |

## V12 — 0x21 V12 Secure Communication

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x21-V12-Secure-Communication.md).

| ASVS ID       | Level | Статус         | Доказ / що залишилося перевірити                                                          |
| ------------- | ----- | -------------- | ----------------------------------------------------------------------------------------- |
| v5.0.0-12.1.1 | 1     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.       |
| v5.0.0-12.1.2 | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.       |
| v5.0.0-12.1.3 | 2     | Not Applicable | No mTLS-based end-user authentication.                                                    |
| v5.0.0-12.2.1 | 1     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.       |
| v5.0.0-12.2.2 | 1     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.       |
| v5.0.0-12.3.1 | 2     | To Verify      | AUD-012: Compose shows internal HTTP and DB without explicit TLS.                         |
| v5.0.0-12.3.2 | 2     | Passed         | Node HTTPS default cert checks; SMTP production requireTLS; no verification bypass found. |
| v5.0.0-12.3.3 | 2     | To Verify      | AUD-012: Compose shows internal HTTP and DB without explicit TLS.                         |
| v5.0.0-12.3.4 | 2     | To Verify      | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.       |

## V13 — 0x22 V13 Configuration

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x22-V13-Configuration.md).

| ASVS ID       | Level | Статус    | Доказ / що залишилося перевірити                                                                                                                                                                                                |
| ------------- | ----- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v5.0.0-13.1.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-13.2.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-13.2.2 | 2     | To Verify | AUD-008: runtime log UPDATE/DELETE/TRUNCATE revoked; separate monitor/retention roles, privacy trigger and independent collector configured; PGlite DML/erasure tests pass; deploy grants/collector still require verification. |
| v5.0.0-13.2.3 | 2     | Passed    | Runtime account guard; Docker exclusions/non-root; preview disabled in production; no browse listing.                                                                                                                           |
| v5.0.0-13.2.4 | 2     | To Verify | Remote media allows public HTTPS destinations; egress firewall not represented.                                                                                                                                                 |
| v5.0.0-13.2.5 | 2     | To Verify | Remote media allows public HTTPS destinations; egress firewall not represented.                                                                                                                                                 |
| v5.0.0-13.3.1 | 2     | To Verify | Environment injection exists; deployed secret manager/access/rotation unavailable.                                                                                                                                              |
| v5.0.0-13.3.2 | 2     | To Verify | Environment injection exists; deployed secret manager/access/rotation unavailable.                                                                                                                                              |
| v5.0.0-13.4.1 | 1     | Passed    | Runtime account guard; Docker exclusions/non-root; preview disabled in production; no browse listing.                                                                                                                           |
| v5.0.0-13.4.2 | 2     | Passed    | Runtime account guard; Docker exclusions/non-root; preview disabled in production; no browse listing.                                                                                                                           |
| v5.0.0-13.4.3 | 2     | Passed    | Runtime account guard; Docker exclusions/non-root; preview disabled in production; no browse listing.                                                                                                                           |
| v5.0.0-13.4.4 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-13.4.5 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |

## V14 — 0x23 V14 Data Protection

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x23-V14-Data-Protection.md).

| ASVS ID       | Level | Статус    | Доказ / що залишилося перевірити                                                                                                                               |
| ------------- | ----- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v5.0.0-14.1.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                            |
| v5.0.0-14.1.2 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                            |
| v5.0.0-14.2.1 | 1     | Passed    | Passwords/session tokens sent in body or cookie; no token query flow found.                                                                                    |
| v5.0.0-14.2.2 | 2     | To Verify | Proxy private/no-store exists; no deployed cache/browser verification.                                                                                         |
| v5.0.0-14.2.3 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                            |
| v5.0.0-14.2.4 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                            |
| v5.0.0-14.3.1 | 1     | Passed    | AUD-010: AES-GCM draft cache uses authenticated per-session key; legacy plaintext discarded; logout/expiry cleanup and async-write fence tested in browser VM. |
| v5.0.0-14.3.2 | 2     | To Verify | Proxy private/no-store exists; no deployed cache/browser verification.                                                                                         |
| v5.0.0-14.3.3 | 2     | Passed    | AUD-010: AES-GCM draft cache uses authenticated per-session key; legacy plaintext discarded; logout/expiry cleanup and async-write fence tested in browser VM. |

## V15 — 0x24 V15 Secure Coding and Architecture

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x24-V15-Secure-Coding-and-Architecture.md).

| ASVS ID       | Level | Статус    | Доказ / що залишилося перевірити                                                                                                                               |
| ------------- | ----- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v5.0.0-15.1.1 | 1     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                            |
| v5.0.0-15.1.2 | 2     | To Verify | Lockfile/npm inventory scanned; full SBOM including images/native libraries and provenance not verified.                                                       |
| v5.0.0-15.1.3 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                            |
| v5.0.0-15.2.1 | 1     | To Verify | AUD-013: minimatch override/lockfile updated to 11.0.10; npm audit reports zero advisories; image/native scans and full dependency SLA still require evidence. |
| v5.0.0-15.2.2 | 2     | Passed    | AUD-011: GET IP/account budgets, keyset registration pages with complete rosters; cleanup moved to worker; local 429 and read-only GET tests.                  |
| v5.0.0-15.2.3 | 2     | To Verify | Standalone image copies scripts; verify actual served build and dependency contents.                                                                           |
| v5.0.0-15.3.1 | 1     | Passed    | Public DTOs exclude session hashes/contact data; profile/content allowlists.                                                                                   |
| v5.0.0-15.3.2 | 2     | Passed    | Redirects bounded/validated for remote import; password check disallows redirects.                                                                             |
| v5.0.0-15.3.3 | 2     | Passed    | Public DTOs exclude session hashes/contact data; profile/content allowlists.                                                                                   |
| v5.0.0-15.3.4 | 2     | To Verify | Caddy overwrites trusted header; actual tunnel/firewall unavailable.                                                                                           |
| v5.0.0-15.3.5 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                            |
| v5.0.0-15.3.6 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                            |
| v5.0.0-15.3.7 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                            |

## V16 — 0x25 V16 Security Logging and Error Handling

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x25-V16-Security-Logging-and-Error-Handling.md).

| ASVS ID       | Level | Статус    | Доказ / що залишилося перевірити                                                                                                                                                                                                |
| ------------- | ----- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v5.0.0-16.1.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-16.2.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-16.2.2 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-16.2.3 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-16.2.4 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-16.2.5 | 2     | To Verify | Security subjects HMACed; generic console.error paths may include SQL params.                                                                                                                                                   |
| v5.0.0-16.3.1 | 2     | Passed    | AUD-007: structured deny/origin/challenge/logout/revoke events, pseudonymous actors, correlation and bounded denial deduplication; local tests.                                                                                 |
| v5.0.0-16.3.2 | 2     | Passed    | AUD-007: structured deny/origin/challenge/logout/revoke events, pseudonymous actors, correlation and bounded denial deduplication; local tests.                                                                                 |
| v5.0.0-16.3.3 | 2     | Passed    | AUD-007: structured deny/origin/challenge/logout/revoke events, pseudonymous actors, correlation and bounded denial deduplication; local tests.                                                                                 |
| v5.0.0-16.3.4 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-16.4.1 | 2     | To Verify | Structured security events encode input; other console.error paths need sink verification.                                                                                                                                      |
| v5.0.0-16.4.2 | 2     | To Verify | AUD-008: runtime log UPDATE/DELETE/TRUNCATE revoked; separate monitor/retention roles, privacy trigger and independent collector configured; PGlite DML/erasure tests pass; deploy grants/collector still require verification. |
| v5.0.0-16.4.3 | 2     | To Verify | AUD-008: runtime log UPDATE/DELETE/TRUNCATE revoked; separate monitor/retention roles, privacy trigger and independent collector configured; PGlite DML/erasure tests pass; deploy grants/collector still require verification. |
| v5.0.0-16.5.1 | 2     | To Verify | Окремий доказ для цієї вимоги не отримано; не зараховано за загальним оглядом коду.                                                                                                                                             |
| v5.0.0-16.5.2 | 2     | Passed    | Auth storage failures fail closed; bounded requests; registration uses transactions.                                                                                                                                            |
| v5.0.0-16.5.3 | 2     | Passed    | Auth storage failures fail closed; bounded requests; registration uses transactions.                                                                                                                                            |

## V17 — 0x26 V17 WebRTC

[Нормативні вимоги](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x26-V17-WebRTC.md).

| ASVS ID       | Level | Статус         | Доказ / що залишилося перевірити                                                           |
| ------------- | ----- | -------------- | ------------------------------------------------------------------------------------------ |
| v5.0.0-17.1.1 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-17.2.1 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-17.2.2 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-17.2.3 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-17.2.4 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-17.3.1 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |
| v5.0.0-17.3.2 | 2     | Not Applicable | Відсутні JWT/JWS, OAuth/OIDC/SSO та WebRTC відповідно; сесії є opaque DB reference tokens. |

## Підсумок покриття

Усього вимог L1+L2: **253**.

| Статус          | Кількість |
| --------------- | --------: |
| To Verify       |        97 |
| Passed          |        86 |
| Not Applicable  |        66 |
| Accepted Policy |         4 |

Неперевірені вимоги залишено відкритими навмисно. Для заяви про Level 2 потрібно закрити кожну застосовну вимогу, обґрунтувати кожне виключення, перевірити розгорнуте середовище й повторити приймальні тести після погоджених виправлень.
