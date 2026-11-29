# freshvisuals.github.io

Статичный сайт лаунчера Fresh Visuals. Опубликован на GitHub Pages: `https://freshvisuals.github.io/`.

## Репозиторий

Создан публичный репозиторий `freshvisuals/freshvisuals.github.io` в организации `freshvisuals`. GitHub Pages включён с источником `main` / `root`.

Файл `.nojekyll` отключает обработку Jekyll и сохраняет служебные файлы как есть.

## Скачивание лаунчера

Инсталлятор ~1 ГБ не хранится в репозитории, но приложен к релизу `v2.3` в Assets. Кнопка «Скачать лаунчер» ведёт прямо на файл:

`https://github.com/freshvisuals/freshvisuals.github.io/releases/download/v2.3/FRESH.VISUALS.LAUNCHER.Installer.exe`

Если позже загрузишь новую версию, обнови `href` кнопки в `index.html` и создай новый релиз.

## Если позже появится домен freshvisuals.pro

1. Купи домен и добавь CNAME `www` → `freshvisuals.github.io` и A-записи GitHub Pages:
   - `185.199.108.153`
   - `185.199.109.153`
   - `185.199.110.153`
   - `185.199.111.153`
2. В **Settings → Pages → Custom domain** укажи `freshvisuals.pro`.
3. Включи **Enforce HTTPS**.
4. Замени в `index.html`, `robots.txt` и `sitemap.xml` адрес `https://freshvisuals.github.io/` на `https://freshvisuals.pro/`.

## Структура

- `index.html` — страница
- `styles.css` — стили
- `script.js` — мобильное меню, FAQ, анимации, копирование пути
- `robots.txt`, `sitemap.xml` — для поисковиков
- `.nojekyll` — конфигурация GitHub Pages
- `.gitignore` — исключает EXE из репозитория
