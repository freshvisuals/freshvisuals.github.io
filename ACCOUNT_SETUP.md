# Настройка регистрации Fresh Visuals

Сайт статический (GitHub Pages), поэтому аккаунты работают через Supabase Auth.
Ссылки на скачивание показываются только после входа в аккаунт; будущая Pro-версия
будет использовать тот же вход и поле `profiles.plan`.

## 1. Проект Supabase

1. Создай проект на https://supabase.com (бесплатный тариф подойдёт).
2. В **Project Settings → API** скопируй:
   - **Project URL** (например `https://abcdefgh.supabase.co`)
   - **anon / publishable key** (`sb_publishable_...` или `eyJ...`)
3. Вставь их в `auth-config.js`:

```js
window.FV_AUTH_CONFIG = {
  url: 'https://ВАШ_ПРОЕКТ.supabase.co',
  anonKey: 'ВАШ_КЛЮЧ'
};
```

Anon-ключ можно хранить в браузере — доступ к данным ограничен RLS (см. `supabase/schema.sql`).

## 2. База данных

В **SQL Editor** выполни содержимое `supabase/schema.sql`. Он создаст таблицу
`profiles`, политику RLS и триггер автоматического создания профиля.

## 3. URL и письма

В **Authentication → URL Configuration**:

- **Site URL**: `https://freshvisuals.github.io`
- **Redirect URLs**: `https://freshvisuals.github.io/**`

В **Authentication → Providers → Email** оставь Email включённым.
Подтверждение почты (`Confirm email`) включено по умолчанию — после регистрации
пользователь получит письмо со ссылкой.

Для красивого письма можно изменить шаблон **Confirm signup** в разделе
**Authentication → Email Templates**.

## 4. Платная версия

Когда появится оплата, достаточно обновить строку профиля:

```sql
update public.profiles set plan = 'pro' where email = 'player@example.com';
```

В разделе «Аккаунт» на сайте статус автоматически покажет **Pro** после
обновления страницы. Отдельная регистрация для Pro не потребуется.

## Проверка

1. Открой https://freshvisuals.github.io/#account
2. Зарегистрируйся → подтверди почту → войди.
3. После входа в блоке «Скачивание» появляются ссылки на файлы, а до входа видно приглашение зарегистрироваться.
4. В профиле должен отображаться адрес и тариф `Free`.
5. «Забыли пароль?» отправляет ссылку для сброса.
