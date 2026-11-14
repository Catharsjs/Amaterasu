export type NewsPost = {
  id: number;
  slug: string;
  category: string;
  titleUk: string;
  titleEn: string;
  excerptUk: string;
  excerptEn: string;
  bodyUk: string;
  bodyEn: string;
  imageUrl: string;
  sourceUrl?: string;
  sourceName?: string;
  reactions: number;
  comments: number;
  publishedAt: string | null;
  sample?: boolean;
};

export const sampleNews: NewsPost[] = [
  {
    id: -1,
    slug: "platform-in-development",
    category: "amaterasu",
    titleUk: "Amaterasu Esports готує платформу до запуску",
    titleEn: "Amaterasu Esports is preparing the platform for launch",
    excerptUk:
      "Створюємо єдиний простір для турнірів, профілів гравців, команд, новин і життя української кіберспортивної спільноти.",
    excerptEn:
      "We are building one place for tournaments, player profiles, teams, news and the Ukrainian esports community.",
    bodyUk:
      "Amaterasu Esports створює відкритий простір для гравців, команд і фанатів. Ми проводимо чесні турніри, розповідаємо сильні історії та будуємо спільноту, де кожен матч має значення.\n\nПлатформа об’єднає календар подій, профілі учасників, турнірні сторінки, новини та майбутній Пантеон організації. Кожен розділ розвиватиметься поступово разом зі спільнотою.\n\nЦе підготовчий матеріал, який демонструє майбутній формат повної новини. Офіційні публікації з’являться після запуску редакційного процесу Amaterasu.",
    bodyEn:
      "Amaterasu Esports is creating an open space for players, teams and fans. We run fair tournaments, tell powerful stories and build a community where every match matters.\n\nThe platform will bring together an event calendar, player profiles, tournament pages, news and the organisation’s future Pantheon. Every section will grow gradually with the community.\n\nThis pre-launch story demonstrates the future full-article format. Official stories will appear once the Amaterasu editorial workflow is live.",
    imageUrl: "/assets/amaterasu-dota-cs2-heroes.png",
    reactions: 0,
    comments: 0,
    publishedAt: "2026-08-11T09:00:00Z",
    sample: true,
  },
  {
    id: -2,
    slug: "first-season",
    category: "tournaments",
    titleUk: "Формуємо перший сезон турнірів Amaterasu",
    titleEn: "Building the first Amaterasu tournament season",
    excerptUk:
      "Окремі події для Dota 2 та Counter-Strike 2 отримають реєстрацію, check-in, перевірку складів і прозорі правила участі.",
    excerptEn:
      "Separate Dota 2 and Counter-Strike 2 events will include registration, check-in, roster verification and transparent rules.",
    bodyUk:
      "Перший сезон Amaterasu буде побудований навколо зрозумілих правил і рівних умов для всіх учасників. Dota 2 та Counter-Strike 2 отримають окремі турнірні сторінки й формати.\n\nПеред стартом події команди проходитимуть реєстрацію, check-in та перевірку складів. Усі ключові дати, формат матчів і рішення адміністрації будуть доступні в одному місці.\n\nДетальний календар буде опублікований після остаточного затвердження перших турнірів.",
    bodyEn:
      "The first Amaterasu season will be built around clear rules and equal conditions for every participant. Dota 2 and Counter-Strike 2 will receive separate tournament pages and formats.\n\nBefore an event begins, teams will complete registration, check-in and roster verification. All important dates, match formats and administration decisions will be available in one place.\n\nThe detailed calendar will be published after the first tournaments receive final approval.",
    imageUrl: "/assets/japanese-landscape-heroes.png",
    reactions: 0,
    comments: 0,
    publishedAt: "2026-08-10T15:00:00Z",
    sample: true,
  },
  {
    id: -3,
    slug: "community-newsroom",
    category: "community",
    titleUk: "Будуємо редакцію новин разом зі спільнотою",
    titleEn: "Building a community-driven esports newsroom",
    excerptUk:
      "Майбутній AI-асистент аналізуватиме перевірені джерела й активність аудиторії, а публікація відбуватиметься лише після ручного підтвердження.",
    excerptEn:
      "A future AI assistant will analyse trusted sources and audience activity, with every story requiring manual approval before publication.",
    bodyUk:
      "Майбутня редакція Amaterasu поєднає автоматизований моніторинг джерел із ручним редакторським контролем. AI-асистент аналізуватиме теми, реакції та активність аудиторії, щоб відбирати найцікавіші матеріали.\n\nКожна підготовлена новина спочатку надходитиме на підтвердження в Telegram. Лише після схвалення вона зможе одночасно з’явитися на сайті, у Telegram-каналі та Discord-сервері.\n\nТакий процес дозволить публікувати швидко, але залишить остаточне рішення за людиною.",
    bodyEn:
      "The future Amaterasu newsroom will combine automated source monitoring with human editorial control. An AI assistant will analyse topics, reactions and audience activity to identify the most interesting stories.\n\nEvery prepared story will first be sent to Telegram for approval. Only after approval can it appear on the website, Telegram channel and Discord server.\n\nThis workflow will make publishing faster while keeping the final decision in human hands.",
    imageUrl: "/assets/japanese-landscape.png",
    reactions: 0,
    comments: 0,
    publishedAt: "2026-08-09T12:00:00Z",
    sample: true,
  },
];

export const newsLabels = {
  uk: {
    eyebrow: "AMATERASU / НОВИНИ",
    title: "НОВИННИЙ ФОРУМ",
    intro:
      "Головні події Dota 2, Counter-Strike 2 та Amaterasu — коротко, перевірено й без інформаційного шуму.",
    all: "Усі",
    dota2: "Dota 2",
    cs2: "Counter Strike 2",
    amaterasu: "Amaterasu",
    tournaments: "Турніри",
    community: "Спільнота",
    search: "Пошук новин",
    sample: "Підготовчий матеріал",
    read: "Читати новину",
    reactions: "реакцій",
    comments: "коментарів",
    empty: "За цим запитом новин немає",
  },
  en: {
    eyebrow: "AMATERASU / NEWS",
    title: "NEWS FORUM",
    intro:
      "The essential Dota 2, Counter-Strike 2 and Amaterasu stories — concise, verified and free of noise.",
    all: "All",
    dota2: "Dota 2",
    cs2: "Counter Strike 2",
    amaterasu: "Amaterasu",
    tournaments: "Tournaments",
    community: "Community",
    search: "Search news",
    sample: "Pre-launch story",
    read: "Read story",
    reactions: "reactions",
    comments: "comments",
    empty: "No stories match this search",
  },
};

export function categoryName(category: string, lang: "uk" | "en") {
  const value = newsLabels[lang] as Record<string, string>;
  return value[category] || category.toUpperCase();
}
