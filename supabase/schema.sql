-- Fresh Visuals — профили пользователей, статусы и подписка.
-- Выполни этот файл в Supabase: SQL Editor -> New query -> Paste -> Run.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  nickname text,
  play_where text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  status text not null default 'free' check (status in ('owner', 'tester', 'coder', 'free', 'subscription')),
  created_at timestamptz not null default now()
);

-- Миграция для уже существующей таблицы.
alter table public.profiles add column if not exists nickname text;
alter table public.profiles add column if not exists play_where text;
alter table public.profiles add column if not exists status text not null default 'free';
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_status_check' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles add constraint profiles_status_check
      check (status in ('owner', 'tester', 'coder', 'free', 'subscription'));
  end if;
end $$;

comment on table public.profiles is 'Fresh Visuals profiles, roles and subscription';
comment on column public.profiles.nickname is 'Игровой ник пользователя';
comment on column public.profiles.play_where is 'Где играет: сервер, платформа или семья';
comment on column public.profiles.status is 'owner, tester, coder, free или subscription';
comment on column public.profiles.plan is 'free or pro; меняется администратором';

-- Покупки магазина. Секретная часть оплаты пишет сюда через service_role.
create table if not exists public.purchases (
  payment_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  product text not null check (product in ('beta_test')),
  amount numeric(10, 2) not null,
  currency text not null default 'RUB',
  status text not null,
  created_at timestamptz not null default now()
);

comment on table public.purchases is 'ЮKassa payments and fulfilled store purchases';
alter table public.purchases enable row level security;

drop policy if exists "Users can read own purchases" on public.purchases;
create policy "Users can read own purchases"
  on public.purchases for select to authenticated
  using (auth.uid() = user_id);

alter table public.profiles enable row level security;

-- Проверка роли без рекурсии RLS (security definer).
create or replace function public.is_owner()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'owner'
  );
$$;

-- Пользователь видит и редактирует только свой профиль.
drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Owner видит все профили и manages статусы/подписки.
drop policy if exists "Owners can read all profiles" on public.profiles;
create policy "Owners can read all profiles"
  on public.profiles for select to authenticated
  using (public.is_owner());

drop policy if exists "Owners can update all profiles" on public.profiles;
create policy "Owners can update all profiles"
  on public.profiles for update to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- Обычный пользователь не может выдать себе owner/tester/coder/subscription или Pro.
create or replace function public.guard_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Обновления из SQL Editor / server-side role (auth.uid() is null) доверенные.
  if auth.uid() is not null and not public.is_owner() then
    new.email := old.email;
    new.status := old.status;
    new.plan := old.plan;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_privileges on public.profiles;
create trigger guard_profile_privileges
  before update on public.profiles
  for each row execute function public.guard_profile_privileges();

-- Профиль создаётся автоматически при регистрации.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Если пользователи уже были созданы до миграции — досоздаём профили.
insert into public.profiles (id, email)
select id, email from auth.users
on conflict (id) do update set email = excluded.email;

-- Примеры для SQL Editor:
-- update public.profiles set status = 'owner' where email = 'fvowner2026@outlook.com';
-- update public.profiles set plan = 'pro', status = 'subscription' where email = 'player@example.com';
