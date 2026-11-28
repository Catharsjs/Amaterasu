"use client";

import { useLanguage, type Lang } from "../use-language";

// Interface copy only. Never pass record values or editor content to this function.
const english: Record<string, string> = {
  "Сторінки новин": "News pages",
  "Попередня сторінка": "Previous page",
  "Наступна сторінка": "Next page",
  "Новину автоматично перекладено українською. Перевірте переклад перед публікацією.":
    "This article was automatically translated into Ukrainian. Review the translation before publishing.",
  "Автопереклад не налаштовано. Додайте DEEPL_API_KEY на сервері. Показано оригінал.":
    "Automatic translation is not configured. Set DEEPL_API_KEY on the server. Showing the original.",
  "Не вдалося перекласти новину українською. Перевірте ключ і ліміт DeepL. Показано оригінал.":
    "Could not translate this article into Ukrainian. Check the DeepL key and quota. Showing the original.",
  Імпорт: "Import",
  "Скопіюйте потрібний вміст у редактор вручну.":
    "Copy the content you need into the editor manually.",
  "Повний текст не знайдено у доступних даних сторінки.":
    "Full text was not found in the available page data.",
  Джерело: "Source",
  "Імпорт новини": "Import news",
  Відео: "Video",
  Зображення: "Image",
  "Імпорт новини за посиланням": "Import news from URL",
  "Вкажіть HTTPS-посилання на новину.": "Enter an HTTPS news URL.",
  "Отримання…": "Fetching…",
  "Отримати дані": "Fetch details",
  "Не вдалося отримати новину.": "Could not fetch this news article.",
  "Не вдалося отримати новину. Перевірте посилання або спробуйте інше джерело.":
    "Could not fetch this news article. Check the URL or try another source.",
  "На сторінці не знайдено даних для імпорту новини.": "No news metadata was found on this page.",
  "Дані перенесено в редактор. Перевірте їх перед збереженням.":
    "Details added to the editor. Review them before saving.",
  "Цю новину вже імпортовано.": "This article has already been imported.",
  "Відкрити редактор": "Open editor",
  "Дата джерела:": "Source date:",
  "Мова джерела:": "Source language:",
  "Оберіть поля для перенесення. Обрані заповнені поля буде замінено. Текст імпортується без перекладу.":
    "Choose which fields to import. Existing values in selected fields will be replaced. Text is imported without translation.",
  "Текст новини": "Article text",
  "Переглянути текст": "Preview text",
  "Повний текст не знайдено. В опис можна перенести короткий опис джерела.":
    "Full text was not found. You can use the source description as the article text.",
  "Додати джерело": "Include source",
  Обкладинка: "Cover image",
  "Попередній перегляд обкладинки": "Cover preview",
  "Перенести в редактор": "Apply to editor",
  "У новині вже є максимальна кількість блоків.":
    "The article already has the maximum number of blocks.",
  "Посилання на джерело": "Source URL",
  "Назва джерела": "Source name",
  "Обрізати зображення": "Crop image",
  "Зображення новини": "News image",
  "Не вдалося відкрити зображення для обрізання. Перевірте посилання та розмір файлу (до 10 МБ).":
    "Could not open the image for cropping. Check the URL and file size (up to 10 MB).",
  "Додати зображення за посиланням": "Add image from URL",
  "Вкажіть HTTPS-посилання на зображення.": "Enter an HTTPS image URL.",
  "Вкажіть HTTPS-посилання на SVG.": "Enter an HTTPS SVG URL.",
  "Не вдалося завантажити зображення за цим посиланням.": "Could not load the image from this URL.",
  "Перевірка…": "Checking…",
  "Файл завеликий. Максимальний розмір — 5 МБ.": "File is too large. Maximum size: 5 MB.",
  "Файл завеликий. Максимальний розмір — 10 МБ.": "File is too large. Maximum size: 10 MB.",
  "Склад переможців": "Winning roster",
  "Ім’я «Нікнейм» Прізвище · Фото 600 × 750 px (4:5)":
    "First «Nickname» Last · Photo 600 × 750 px (4:5)",
  'Дмитро "Catharsis" Тарнавський': 'Dmytro "Catharsis" Tarnavskyi',
  "Завантажити фото": "Upload photo",
  Опублікувати: "Publish",
  Приховати: "Hide",
  "Загальна інформація": "General information",
  Загальне: "General",
  "Ручний статус": "Manual status",
  Етапи: "Stages",
  Переможці: "Winners",
  "Налаштування події": "Event settings",
  "Дата публікації": "Publication date",
  "Поточна дата": "Current date",
  "Завантажити зображення": "Upload image",
  "Ім’я, нікнейм та прізвище": "First name, nickname and last name",
  'Ім’я "Нікнейм" Прізвище': 'First "Nickname" Last',
  "Переможці турніру": "Tournament winners",
  "Некоректні дані переможців турніру.": "Invalid tournament winners data.",
  "Поточний етап": "Current stage",
  Анонс: "Announcement",
  Реєстрація: "Registration",
  "Початок реєстрації": "Registration opens",
  "Закриття реєстрації": "Registration closes",
  "Плей-офф": "Playoffs",
  "Гранд фінал": "Grand final",
  "Головна подія": "Main event",
  "Головна подія — Час": "Main event — Time",
  "Дати необов’язкові. Обраний етап буде активним у шляху події.":
    "Dates are optional. The selected stage is highlighted in the event roadmap.",
  "Дати етапів мають іти в хронологічному порядку.": "Stage dates must be in chronological order.",
  Дата: "Date",
  "Час (необов’язково)": "Time (optional)",
  "Час необов’язковий. Часовий пояс — Київ.": "Time is optional. Time zone: Kyiv.",
  "Вкажіть дату хоча б одного етапу.": "Enter a date for at least one stage.",
  "Час етапів у межах одного дня має іти в хронологічному порядку.":
    "Stage times within the same day must be in chronological order.",
  "Анонс — Час": "Announcement — Time",
  "Початок реєстрації — Час": "Registration opens — Time",
  "Закриття реєстрації — Час": "Registration closes — Time",
  "Плей-офф — Час": "Playoffs — Time",
  "Гранд фінал — Час": "Grand final — Time",
  "Щоб завершити подію, виберіть конкретну дату початку замість «Незабаром».":
    "To finish an event, choose a specific start date instead of Coming soon.",
  "Короткий опис": "Short description",
  Тематика: "Topic",
  "Загальні новини": "General news",
  "Додайте опис новини. Максимум — 20 додаткових блоків.":
    "Add a news description. Up to 20 additional blocks are allowed.",
  "Перевірте блоки новини.": "Check the news blocks.",
  "Заповніть текст у кожному текстовому блоці.": "Fill in every text block.",
  "Додайте зображення до кожного блоку. Допустимі пропорції — від 1:3 до 3:1.":
    "Add an image to each image block. Allowed aspect ratios range from 1:3 to 3:1.",
  "Дата події": "Event date",
  "Конкретна дата": "Specific date",
  Незабаром: "Coming soon",
  "Спільне фото переможців (необов’язково)": "Winners’ group photo (optional)",
  "Спільне фото переможців": "Winners’ group photo",
  "Тип події": "Event type",
  "Показувати тег типу події на картці": "Show the event type tag on the card",
  "У roadmap може бути до 8 етапів.": "The roadmap can contain up to 8 stages.",
  Турнір: "Tournament",
  Пабстомп: "Pubstomp",
  Дисципліна: "Game",
  "Формат турніру": "Tournament format",
  "Формат сітки": "Bracket format",
  "Формат реєстрації": "Registration format",
  "Соло та команди": "Solo and teams",
  "Лише соло": "Solo only",
  "Лише команди": "Teams only",
  "Гравців у команді": "Players per team",
  "Максимум учасників": "Participant limit",
  "Кількість учасників": "Number of participants",
  Локація: "Location",
  "Вибування після однієї поразки": "Single elimination",
  "Вибування після двох поразок": "Double elimination",
  "Кругова система": "Round robin",
  "Швейцарська система": "Swiss",
  "Призовий фонд": "Prize pool",
  "ID партнерів події (через кому)": "Event partner IDs (comma separated)",
  "Умови участі UA": "Participation requirements UA",
  "Умови участі EN": "Participation requirements EN",
  "Історія реєстрацій": "Registration history",
  "Партнери події": "Event partners",
  "Партнерів поки немає": "No partners yet",
  "У команді може бути від 1 до 10 гравців.": "A team can contain between 1 and 10 players.",
  "Ліміт учасників: від 1 до 10000.": "Participant limit: between 1 and 10000.",
  "Ліміт учасників не може бути меншим за склад команди.":
    "The participant limit cannot be smaller than the team size.",
  "Інша подія": "Other event",
  "Етапи події UA (до 8, кожен з нового рядка; етап | дата або підпис)":
    "Event stages UA (up to 8, one per line; stage | date or caption)",
  "Етапи події EN (до 8, кожен з нового рядка; етап | дата або підпис)":
    "Event stages EN (up to 8, one per line; stage | date or caption)",
  "Регламент турніру UA": "Tournament regulations UA",
  "Регламент турніру EN": "Tournament regulations EN",
  "Пошук контенту": "Search content",
  "Пошук реклами": "Search advertising",
  "За цим запитом нічого не знайдено": "No results match this search",
  Реклама: "Advertising",
  "Додати рекламу": "Add advertising",
  Чернетка: "Draft",
  "Слайдер хедера": "Header slider",
  "Керуйте зображеннями, посиланнями та слотами рекламного слайдера.":
    "Manage images, links and advertising slider slots.",
  "Реклама ще не додана": "No advertising yet",
  "Додайте зображення та налаштуйте слоти слайдера.": "Add images and configure the slider slots.",
  "Редагування слайдера": "Slider editing",
  "Редагувати слайдер": "Edit slider",
  "Вміст слота": "Slot content",
  "Вибраний слот підсвічується у хедері. Зміни видно лише в попередньому перегляді до публікації.":
    "The selected slot is highlighted in the header. Changes remain a preview until published.",
  "Слайдер опубліковано.": "Slider published.",
  "Чернетку слайдера збережено.": "Slider draft saved.",
  "У списку — партнери із загальнодоступним слайдером.":
    "The list includes partners with a public slider image.",
  "Перевірте слот": "Check slot",
  "Слоти слайдера": "Slider slots",
  слотів: "slots",
  Слот: "Slot",
  Порожній: "Empty",
  Автоматично: "Automatic",
  "Власне зображення": "Custom image",
  "Порожній слот": "Empty slot",
  "Автоматично — за порядком партнерів": "Automatic — partner order",
  "Автоматичне заповнення": "Automatic fill",
  "Зображення слота": "Slot image",
  "Банер слайдера": "Slider banner",
  "Підпис зображення": "Image label",
  "Розподіл слотів слайдера": "Slider slot allocation",
  "Логотип: 120 × 20 px. Один партнер повторюється в усіх слотах; кілька партнерів чергуються по порядку.":
    "Logo: 120 × 20 px. One partner repeats across all slots; multiple partners alternate in order.",
  "Перевірте слоти слайдера.": "Check the slider slots.",
  "Слайдер збережено.": "Slider saved.",
  "Не вдалося зберегти слайдер.": "Could not save the slider.",
  "Слайдер має містити 6 слотів.": "The slider must contain 6 slots.",
  "Партнер більше недоступний для слайдера. Оберіть інший вміст слота.":
    "The partner is no longer available for the slider. Choose different slot content.",
  "оберіть загальнодоступного партнера зі слайдером.":
    "choose a public partner with a slider image.",
  "оберіть коректне зображення.": "choose a valid image.",
  "вкажіть підпис зображення до 100 символів.": "enter an image label up to 100 characters.",
  "перевірте посилання.": "check the link.",
  Логи: "Logs",
  Аналітика: "Analytics",
  "З великими правами доступу приходить велика відповідальність":
    "With great access privileges comes great responsibility",
  Учасники: "Members",
  "Працюйте уважно: зміни впливають на вміст сайту.":
    "Work carefully: changes affect the website content.",
  "Лише SVG до 5 МБ. Прозорий фон, пропорції 1:1. На сайті логотип відображатиметься білим. Обрізання не потрібне.":
    "SVG only, up to 5 MB. Transparent background, 1:1 proportions. The logo will appear white. No cropping is needed.",
  "Оберіть SVG до 5 МБ.": "Choose an SVG up to 5 MB.",
  "Оберіть статичний SVG без скриптів, стилів і зовнішніх ресурсів.":
    "Choose a static SVG without scripts, styles or external resources.",
  "Логотип соцмережі має бути у форматі SVG. Посилання повинне вести на файл .svg.":
    "The social network logo must be an SVG. The URL must point to a .svg file.",
  "Назва соцмережі": "Social network name",
  "Логотип соцмережі": "Social network logo",
  "Використовуйте PNG із прозорим фоном. На сайті логотип відображатиметься білим, як інші іконки соцмереж.":
    "Use a PNG with a transparent background. The logo will appear white, like the other social icons.",
  "Гравець №": "Player #",
  Тренер: "Coach",
  Заповнено: "Complete",
  "Заповніть картку гравця №": "Complete player #",
  "Заповніть картку тренера:": "Complete the coach card:",
  "ім’я": "first name",
  нікнейм: "nickname",
  прізвище: "last name",
  фотографію: "photo",
  "Додати досягнення": "Add achievement",
  Валюта: "Currency",
  "Ви в режимі GOD MODE. Будьте обачні зі змінами.":
    "You are in GOD MODE. Be careful when making changes.",
  "ДД.ММ.РРРР": "DD.MM.YYYY",
  "Вибрати дату": "Choose date",
  "Попередній місяць": "Previous month",
  "Наступний місяць": "Next month",
  Місяць: "Month",
  Рік: "Year",
  Сьогодні: "Today",
  Очистити: "Clear",
  Загальнодоступно: "Public",
  "Загальнодоступно: слайдер": "Public: slider",
  "Загальнодоступно: банер": "Public: banner",
  "Додати подію": "Add event",
  "Додати учасника": "Add member",
  "Зробити загальнодоступним": "Make publicly available",
  Банер: "Banner",
  Слайдер: "Slider",
  Блоки: "Blocks",
  Вибрати: "Select",
  Опис: "Description",
  "Назва партнера": "Partner name",
  "Статус партнера": "Partner status",
  "Посилання на сторінку партнера": "Partner website URL",
  "Опис партнера": "Partner description",
  "Введіть опис партнера…": "Enter the partner description…",
  "Додати файл": "Add file",
  "Генеральний партнер": "General partner",
  "Офіційний партнер": "Official partner",
  "Медіа партнер": "Media partner",
  "Технічний партнер": "Technical partner",
  "Інформаційний партнер": "Media partner",
  "Зробити слайдер загальнодоступним": "Make the slider logo public",
  "Зробити партнера загальнодоступним": "Make the partner public",
  "Світлий горизонтальний логотип на прозорому фоні. У хедері:":
    "A light horizontal logo with a transparent background. In the header:",
  "Логотип для сторінки партнерів. Рекомендуємо PNG з прозорим фоном; зберігайте пропорції бренду.":
    "Logo for the partners page. We recommend a transparent PNG; preserve the brand’s proportions.",
  "Додати новину": "Add news",
  "Додати партнера": "Add partner",
  "Додати матеріал": "Add content",
  "+ Додати посилання": "+ Add link",
  "Редагуйте банери, заголовки, описи та публічність новин.":
    "Edit news banners, titles, descriptions and visibility.",
  "Редагуйте назви, логотипи та посилання партнерів.": "Edit partner names, logos and links.",
  "Редагуйте учасників команди, їхні посади, фото та біографії.":
    "Edit team members, their roles, photos and biographies.",
  "Редагуйте назви, дати, статуси та описи подій.":
    "Edit event names, dates, statuses and descriptions.",
  "Редагуйте команди, турніри, титули та склад учасників.":
    "Edit teams, tournaments, titles and rosters.",
  "Редагуйте посилання на сторінки спільноти в соцмережах.":
    "Edit links to the community’s social media pages.",
  "+ Додати партнера": "+ Add partner",
  "Зробити новину загальнодоступною": "Make this news public",
  " матеріалів": " items",
  "Некоректний склад команди.": "Invalid team roster.",
  "У складі може бути до 30 учасників.": "A roster can contain up to 30 members.",
  "Некоректний учасник команди.": "Invalid team member.",
  "Некоректні дані учасника.": "Invalid member details.",
  "Вкажіть ім’я, прізвище та посаду кожного учасника.":
    "Enter each member’s first name, last name and role.",
  "Некоректне посилання на фото учасника.": "Invalid member photo URL.",
  Новини: "News",
  Партнери: "Partners",
  Команда: "Team",
  Події: "Events",
  Пантеон: "Pantheon",
  Соцмережі: "Social media",
  Головна: "Home",
  "Про нас": "About",
  Контент: "Content",
  "Керування контентом": "Content management",
  "Користувачі та права": "Users and permissions",
  "Керуйте історією своєї арени.": "Manage your arena’s story.",
  "Редагування матеріалу": "Content editor",
  "Відновлення чернеток…": "Restoring drafts…",
  "Матеріал не знайдено": "Content not found",
  "Завантаження…": "Loading…",
  "До списку": "Back to list",
  Редагувати: "Edit",
  "+ Додати новину": "+ Add news",
  "+ Додати матеріал": "+ Add content",
  "Редагувати сторінку": "Edit page",
  "Одна сторінка · дві мови": "One page · two languages",
  "Пошук новини": "Search news",
  "Назва або ID, наприклад #000123": "Title or ID, e.g. #000123",
  "ВИДИМИЙ НА САЙТІ": "VISIBLE ON SITE",
  ПРИХОВАНИЙ: "HIDDEN",
  "Тут починається нова історія": "A new story starts here",
  "Слова, що формують Amaterasu": "Words that shape Amaterasu",
  "Додайте перший матеріал. Обидві мовні версії доступні в одному редакторі.":
    "Add your first item. Both language versions are available in one editor.",
  "Відкрийте редактор, щоб переглянути тексти українською та англійською.":
    "Open the editor to view Ukrainian and English copy.",
  "Видимий на сайті": "Visible on site",
  "ID буде присвоєно після збереження": "An ID will be assigned after saving",
  "Мовна версія новини": "News content language",
  "Порядок показу": "Display order",
  "До картки": "Back to card",
  "Зберегти обидві мови": "Save both languages",
  Зберегти: "Save",
  "Збереження…": "Saving…",
  Скасувати: "Cancel",
  Видалити: "Delete",
  "Заголовок новини": "News title",
  Заголовок: "Title",
  "Опис новини": "News description",
  "Банер новини": "News banner",
  "Обкладинка новини": "News cover",
  "Назва компанії": "Company name",
  "Логотип партнера": "Partner logo",
  "Логотип слайдера": "Slider logo",
  "Сторінка партнера": "Partner website",
  "Про партнера": "About the partner",
  "Показувати у слайдері хедера": "Show in the header slider",
  "Показувати у розділі «Партнери»": "Show in the Partners section",
  "Ім’я": "First name",
  Нікнейм: "Nickname",
  Прізвище: "Last name",
  Посада: "Role",
  Фотографія: "Photo",
  Біографія: "Biography",
  "Введіть біографію…": "Enter a biography…",
  Картка: "Card",
  "Назва події": "Event name",
  Статус: "Status",
  "Майбутня подія": "Upcoming event",
  "Реєстрація триває": "Registration open",
  "В процесі": "In progress",
  "Завершена подія": "Finished event",
  "Призовий фонд (для турнірів)": "Prize pool (for tournaments)",
  "Дата початку": "Start date",
  "Час початку": "Start time",
  "Дата завершення": "End date",
  "Час завершення": "End time",
  "Опис події": "Event description",
  "Банер події": "Event banner",
  "Логотип гри (для турнірів)": "Game logo (for tournaments)",
  "Назва команди": "Team name",
  "Назва турніру": "Tournament name",
  Титул: "Title",
  "Логотип команди / гри": "Team / game logo",
  "Логотип команди": "Team logo",
  "Логотип турніру": "Tournament logo",
  "Учасники команди": "Team members",
  Соцмережа: "Social network",
  "Контактний email": "Contact email",
  Посилання: "Link",
  "Дата й час за Києвом. Призовий фонд і логотип гри можна залишити порожніми.":
    "Dates and times use Kyiv time. The prize pool and game logo are optional.",
  "Два окремі логотипи": "Two separate logos",
  "Логотип партнера: 600 × 300 px для сторінки «Партнери».":
    "Partner logo: 600 × 300 px for the Partners page.",
  показ: "displayed at",
  "у смузі хедера висотою 31 px.": "in the 31 px header strip.",
  "Використовуйте погоджений світлий логотип із прозорим фоном.":
    "Use an approved light logo with a transparent background.",
  "Поле слайдера обов’язкове, коли його показ увімкнений.":
    "The slider logo is required when its display is enabled.",
  "до 5 МБ.": "up to 5 MB.",
  "Для логотипа рекомендований прозорий PNG.": "A transparent PNG is recommended for logos.",
  "Після вибору файлу налаштуйте обрізання.": "Adjust the crop after selecting a file.",
  "Посилання на зображення": "Image URL",
  "Вибрати інше зображення": "Choose another image",
  "Вибрати файл": "Choose file",
  "Прибрати зображення": "Remove image",
  "Окремий склад для цього турніру. Ім’я, посада, фото та біографія кожного учасника.":
    "A separate roster for this tournament. Each member has a name, role, photo and biography.",
  "+ Додати учасника": "+ Add member",
  "Додайте учасників команди — кожного можна налаштувати окремо.":
    "Add team members — each can be edited individually.",
  "Новий учасник": "New member",
  "Якщо залишити порожньою, на сторінці буде повідомлення, що про гравця поки нічого невідомо.":
    "If left empty, the profile will say that no information about this player is available yet.",
  "Прибрати учасника зі складу?": "Remove this member from the roster?",
  "Прибрати учасника": "Remove member",
  "Введіть заголовок новини": "Enter the news title",
  "Введіть опис новини…": "Enter the news description…",
  "Виділіть текст і оберіть формат": "Select text and choose a format",
  "Жирний (Ctrl+B)": "Bold (Ctrl+B)",
  "Курсив (Ctrl+I)": "Italic (Ctrl+I)",
  Гіперпосилання: "Hyperlink",
  Підзаголовок: "Heading",
  "Маркований список": "Bulleted list",
  "Нумерований список": "Numbered list",
  Цитата: "Quote",
  "Форматування опису": "Description formatting",
  "Виділений текст": "Selected text",
  "Адреса посилання": "Link URL",
  "Вставте https://…": "Paste https://…",
  "Додати посилання": "Insert link",
  "Оновити посилання": "Update link",
  "Форматування застосовується одразу до тексту.": "Formatting is applied directly to the text.",
  "Спочатку виділіть текст, який має стати посиланням.":
    "First select the text you want to turn into a link.",
  "Виділіть текст посилання ще раз.": "Select the link text again.",
  "Вкажіть коректне посилання: https://…, mailto:… або /сторінка. Пробіли й дужки в URL потрібно закодувати.":
    "Enter a valid URL: https://…, mailto:… or /page. Spaces and parentheses in the URL must be encoded.",
  "ОБРІЗАННЯ ЗОБРАЖЕННЯ": "IMAGE CROP",
  "Фото учасника": "Member photo",
  "Закрити обрізання": "Close image crop",
  "Перетягніть рамку. Тягніть за кут, щоб змінити її розмір.":
    "Drag the frame. Drag a corner to resize it.",
  "Оригінал зображення для обрізання": "Original image for cropping",
  "Рамка обрізання. Стрілки переміщують рамку, плюс і мінус змінюють розмір.":
    "Crop frame. Arrow keys move it; plus and minus resize it.",
  "Змінити розмір рамки: кут": "Resize crop frame: corner",
  "Вибрана область:": "Selected area:",
  "Зменшити рамку": "Shrink crop frame",
  "Збільшити рамку": "Enlarge crop frame",
  Скинути: "Reset",
  "Вибрана область менша за": "The selected area is smaller than",
  "Після збереження вона буде збільшена, тому зображення може втратити чіткість. Збільште рамку або оберіть якісніший оригінал.":
    "It will be enlarged when saved, which may reduce sharpness. Enlarge the crop frame or choose a higher-resolution original.",
  "Обробка…": "Processing…",
  "Зберегти обрізання": "Save crop",
  "Заповніть обов’язкові поля:": "Complete the required fields:",
  "Для перегляду заповніть обов’язкові поля, позначені *.":
    "Complete the required fields marked with * to preview.",
  банер: "banner",
  заголовок: "title",
  опис: "description",
  "Заповніть:": "Complete:",
  "Оберіть коректне зображення:": "Choose a valid image:",
  "Перевірте посилання:": "Check the URL:",
  "Оберіть значення:": "Choose a value:",
  "Додайте логотип слайдера, щоб показувати партнера у хедері.":
    "Add a slider logo to show the partner in the header.",
  "Додайте хоча б одного учасника команди.": "Add at least one team member.",
  "Перевірте склад команди.": "Check the team roster.",
  "Оберіть коректні дати події.": "Choose valid event dates.",
  "Оберіть коректний час події.": "Choose a valid event time.",
  "Завершення події має бути пізніше початку.": "The event must end after its start.",
  "Перевірте дати події.": "Check the event dates.",
  "Посилання збережено.": "Links saved.",
  "Не вдалося зберегти посилання.": "Could not save the links.",
  "Видалити запис назавжди?": "Permanently delete this item?",
  "Цю дію неможливо скасувати. Матеріал буде видалено із сайту.":
    "This action cannot be undone. The item will be removed from the website.",
  "Видалення…": "Deleting…",
  "Не вдалося видалити запис.": "Could not delete the item.",
  "Матеріал збережено для поточної сесії.": "Content saved for this session.",
  "Не вдалося зберегти матеріал.": "Could not save the content.",
  "Запис видалено.": "Item deleted.",
  "Збережено. Оновіть сторінку сайту, щоб побачити зміни.":
    "Saved. Refresh the website to see the changes.",
  "Помилка збереження.": "Could not save.",
  "Оберіть JPG, PNG або WebP до 10 МБ.": "Choose a JPG, PNG or WebP file up to 10 MB.",
  "Не вдалося прочитати фото.": "Could not read the image.",
  "Не вдалося відкрити файл.": "Could not open the file.",
  "Фото завантажено. Збережіть матеріал.": "Image uploaded. Save the content.",
  "Не вдалося відкрити зображення. Для зовнішнього URL завантажте файл з комп’ютера.":
    "Could not open the image. For an external URL, upload the file from your computer.",
  "Не вдалося обробити зображення.": "Could not process the image.",
  "Не вдалося обрізати зображення.": "Could not crop the image.",
  "Зображення завелике. Оберіть інший файл.": "The image is too large. Choose another file.",
  "Браузер заблокував сховище. Чернетки залишаться лише до оновлення сторінки.":
    "The browser blocked storage. Drafts will remain only until the page is refreshed.",
  "Не вдалося зберегти чернетку в браузері. Не оновлюйте сторінку, доки не скопіюєте текст.":
    "Could not save the draft in your browser. Copy your text before refreshing the page.",
  "Не вдалося зберегти чернетку для перегляду. Дозвольте сховище браузера.":
    "Could not save the draft for preview. Allow browser storage.",
};
const phrases = Object.entries(english).sort(([a], [b]) => b.length - a.length);
export function translateAdmin(text: string, lang: Lang): string {
  if (lang === "uk") return text;
  const dateRange =
    /^Дата початку та дата завершення мають бути в діапазоні від (\d{2}\.\d{2}\.\d{4}) до (\d{2}\.\d{2}\.\d{4})\.$/.exec(
      text,
    );
  if (dateRange)
    return `The start and end dates must be between ${dateRange[1]} and ${dateRange[2]}.`;
  if (english[text]) return english[text];
  // Dynamic messages combine UI labels, dimensions and counters.
  let result = text
    .replace(/(\d+) матеріалів/g, "$1 items")
    .replace(/(\d+) символів/g, "$1 characters");
  for (const [source, target] of phrases) result = result.replaceAll(source, target);
  return result;
}
export function useAdminTranslation() {
  const { lang } = useLanguage();
  return { interfaceLanguage: lang, t: (text: string) => translateAdmin(text, lang) };
}
export function formatAdminIssues(issues: string[], lang: Lang): string {
  const prefix = "Заповніть: ";
  const missing = issues
    .filter((issue) => issue.startsWith(prefix))
    .map((issue) => {
      const label = translateAdmin(issue.slice(prefix.length), lang);
      return label.charAt(0).toLocaleLowerCase(lang) + label.slice(1);
    });
  const details = issues
    .filter((issue) => !issue.startsWith(prefix))
    .map((issue) => translateAdmin(issue, lang));
  return [
    missing.length
      ? `${translateAdmin("Заповніть обов’язкові поля:", lang)} ${missing.join(", ")}.`
      : "",
    ...details,
  ]
    .filter(Boolean)
    .join(" ");
}
