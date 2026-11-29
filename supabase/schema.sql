-- Fresh Visuals — профили пользователей для будущей Pro-версии.
-- Выполни этот файл в Supabase: SQL Editor -> New query -> Paste -> Run.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  created_at timestamptz not null default now()
);

comment on table public.profiles is 'Fresh Visuals user profiles and access tier';
comment on column public.profiles.plan is 'free or pro; change to pro manually after purchase';

alter table public.profiles enable row level security;

-- Пользователь видит только свой профиль. Поле plan меняется только
-- администратором/сервером — пользовательских policy на UPDATE нет.
drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

-- Профиль создаётся автоматически при подтверждении регистрации.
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

-- Выдача Pro: в SQL Editor выполнить
-- update public.profiles set plan = 'pro' where email = 'player@example.com';
