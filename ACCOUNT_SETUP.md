# Настройка регистрации и профилей Fresh Visuals

Сайт статический (GitHub Pages), поэтому аккаунты работают через Supabase Auth.
Ссылки на скачивание показываются только после входа; тот же вход работает в EXE-лаунчере.

## 1. Проект Supabase

1. Создай проект на https://supabase.com (бесплатный тариф подойдёт).
2. В **Project Settings → API** скопируй **Project URL** и **publishable/anon key**.
3. Вставь их в `auth-config.js` (ключ можно хранить в браузере, доступ ограничен RLS).

## 2. База данных

В **SQL Editor** выполни содержимое `supabase/schema.sql`. Он создаст таблицу
`profiles` с полями `nickname`, `play_where`, `status`, `plan`, политики RLS,
защиту от самостоятельной выдачи себе прав и триггер создания профиля.

### Статусы

| Значение в БД | В интерфейсе |
|---|---|
| `owner` | Овнер |
| `tester` | тестер |
| `coder` | кодер |
| `free` | free |
| `subscription` | Подписка |

Обычный пользователь может менять только `nickname` и `play_where`.
`status` и `plan` меняет либо Owner через админ-панель, либо SQL Editor.

## 3. URL и вход

- **Authentication → URL Configuration**
  - **Site URL**: `https://freshvisuals.github.io`
  - **Redirect URLs**: `https://freshvisuals.github.io/**`
- **Authentication → Sign In / Providers → Email**: Enabled, `Confirm email` — **выключен**.
  Регистрация сразу создаёт сессию, поэтому и сайт, и лаунчер пускают пользователя сразу.

## 4. Профиль и админ-панель

- Страница **`/profile.html`** показывает ник, «Где он играет», статус подписки
  (`Free`/`Pro`) и статус (`Овнер`, `тестер`, `кодер`, `free`, `Подписка`).
- Если у пользователя статус `owner`, на этой странице появляется **админ-панель**
  со списком всех аккаунтов. Owner меняет статус и тариф любой записи.

Примеры для SQL Editor:

```sql
update public.profiles set status = 'owner' where email = 'player@example.com';
update public.profiles set plan = 'pro', status = 'subscription' where email = 'player@example.com';
```

## 5. Магазин

Раздел **«Магазин»** (`/#store`) продаёт бета-тест за 50 ₽. Оплата идёт через ЮKassa,
после успешного платежа аккаунт получает статус `tester`. Настройка секретов и webhook
описана в `PAYMENT_SETUP.md`.

## Проверка

1. Открой https://freshvisuals.github.io/#account и зарегистрируйся.
2. Ссылки на скачивание появятся сразу после входа.
3. Открой https://freshvisuals.github.io/profile.html — сохрани ник и место игры.
4. Для аккаунта со статусом `owner` появится админ-панель.
5. В лаунчере при первом запуске открывается полноэкранный вход,
   после входа — сам лаунчер; в окне «Аккаунт» видны ник, место игры и статус.
