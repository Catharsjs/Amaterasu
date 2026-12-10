<p align="center">
  <img src="public/assets/amaterasu-logo-lockup.svg" alt="Amaterasu Esports" width="340" />
</p>

<h1 align="center">Amaterasu Esports · 1.1</h1>

<p align="center">Події, команди та історії українського кіберспорту.<br />Ukrainian esports. Built for the community.</p>

<p align="center">
  <a href="https://github.com/Catharsjs/amaterasu-esports/actions/workflows/security.yml"><img src="https://github.com/Catharsjs/amaterasu-esports/actions/workflows/security.yml/badge.svg" alt="Security checks" /></a>
  <a href="https://github.com/Catharsjs/amaterasu-esports/releases/tag/v1.1.0">Release v1.1.0</a> ·
  <a href="https://amaterasu-esports.pp.ua">Вебсайт</a> ·
  <a href="LICENSE.md">All rights reserved</a>
</p>

![Головна сторінка Amaterasu Esports](docs/screenshots/home.webp)

Amaterasu Esports — власна платформа для спільноти Dota 2 та Counter-Strike 2: від анонсу турніру й формування складу до публікації переможців. Публічний сайт, кабінет гравця та адміністративна консоль працюють в одному застосунку з українською й англійською локалізаціями.

## Можливості

- **Події та турніри.** Календар, дисципліни, етапи, призовий фонд, регламент, командна реєстрація й історія участі.
- **Команди та гравці.** Профіль, аватар, ігрові інтеграції, запрошення, капітанство, основний склад і запасні.
- **Новини та контент.** Статті, зображення й відео, імпорт матеріалів, переклад, публікація та попередній перегляд.
- **Організація та спільнота.** Історія Amaterasu, команда, партнери, соціальні мережі та пантеон переможців.
- **Консоль керування.** Ролі, редактори контенту, реклама, учасники, турнірна історія, аналітика й журнал дій.
- **Експлуатація.** PostgreSQL, email-підтвердження, MFA адміністраторів, зашифровані резервні копії та перевірка відновлення.

## Інтерфейс

| Турніри                                                                           | Новини                                                                    |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [![Подія та її етапи](docs/screenshots/event.webp)](docs/PAGES.md#подія-eventsid) | [![Стаття](docs/screenshots/article.webp)](docs/PAGES.md#стаття-newsslug) |
| Публічна сторінка події, етапи та перехід до реєстрації                           | Повний матеріал із медіа й локалізованим текстом                          |

| Кабінет гравця                                                             | Керування контентом                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [![Профіль](docs/screenshots/profile.webp)](docs/PAGES.md#профіль-profile) | [![Редактор новин](docs/screenshots/admin-news.webp)](docs/PAGES.md#новини-adminnews) |
| Особисті дані, команди, запрошення та інтеграції                           | Створення матеріалів і контроль публікації                                            |

Скріншоти зняті з реального інтерфейсу в локальному development preview. Назви демонстраційних подій і матеріалів синтетичні; вони не є анонсами реальних турнірів. Приватні облікові записи та production-дані не використовувалися. Повна галерея й опис **кожного маршруту та адміністративного розділу** — у [каталозі сторінок](docs/PAGES.md).

## Технології

**Next.js 16 · React 19 · TypeScript · PostgreSQL 17 · Drizzle ORM · Docker Compose · Caddy**

App Router поєднує серверне читання опублікованих даних із клієнтськими редакторами. Файли зберігаються в окремому persistent volume; SQL-міграції версіонуються. SMTP відповідає за підтвердження email та відновлення доступу; DeepL — необов’язкова інтеграція перекладу.

## Локальний запуск

Потрібні Node.js, сумісний із `package.json`, npm та Docker Compose. Приклади нижче — для Linux/macOS; у Windows використовуйте `npm.cmd`.

```sh
npm ci
# Створіть .env.local з .env.local.example, якщо файлу ще немає.
npm run dev:services
npm run db:migrate
npm run dev
```

Сайт: `http://localhost:3000` · локальна пошта: `http://localhost:8025`.

`ADMIN_PREVIEW=true` дозволяє переглядати локальний макет консолі; він працює лише у development і не замінює автентифікацію production. Налаштування БД, SMTP, secret keys і deployment — у [посібнику з експлуатації](docs/OPERATIONS.md).

## Перевірки

```sh
npm run lint
npm run typecheck
npm test
npm run test:infrastructure
npm run build
```

GitHub Actions виконує перевірки залежностей, регресійні тести, production build та окремий тест backup/restore на ізольованому PostgreSQL 17. Browser-перевірки потребують локального Chrome і наявного build; Docker-перевірки — Docker host. Умови запуску описані в [operations](docs/OPERATIONS.md).

## Документація

| Документ                                      | Зміст                                                                |
| --------------------------------------------- | -------------------------------------------------------------------- |
| [Сторінки та галерея](docs/PAGES.md)          | Призначення всіх публічних, особистих і адміністративних сторінок    |
| [Архітектура](docs/ARCHITECTURE.md)           | Структура коду, потоки даних і модулі                                |
| [Розробка й експлуатація](docs/OPERATIONS.md) | Середовище, міграції, резервні копії, перевірки та оновлення сервера |
| [Changelog](CHANGELOG.md)                     | Склад релізу 1.1.0                                                   |
| [License](LICENSE.md)                         | Proprietary · All rights reserved                                    |

Код і оригінальні матеріали проєкту захищені авторським правом. Перегляд репозиторію не надає дозволу на повторне використання; сторонні бібліотеки й ресурси зберігають власні ліцензії.
