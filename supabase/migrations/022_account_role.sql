-- 022: роль аккаунта клиента (admin → ссылка «Админ-панель» в шапке).
--
-- Зачем:
--   До этой миграции «админ» существовал только как пара env-переменных
--   ADMIN_LOGIN/ADMIN_PASSWORD и подписанная кука admin_token. Шапке нужно
--   понимать, кому показывать пункт «Админ-панель», и опираться на роль в
--   данных аккаунта, а не угадывать по браузеру.
--
-- Важно:
--   * Колонка НЕ даёт доступа в /admin. Страницы и API админки по-прежнему
--     проверяют admin_token (lib/admin/guard.ts); роль — только указатель UI.
--   * Код читает `role`, но никогда не пишет её: регистрация и обновление
--     профиля работают и на схеме без этой миграции. Поэтому порядок деплоя
--     безопасен: миграцию можно применить до или после выката.
--   * Выполнить один раз в Supabase SQL Editor (Project → SQL Editor).
--
-- Проверка после применения:
--   select column_name, data_type, column_default
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'accounts'
--     and column_name = 'role';
--   select email, role from public.accounts where role = 'admin';

alter table public.accounts
  add column if not exists role text not null default 'user';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.accounts'::regclass
      and conname = 'accounts_role_check'
  ) then
    alter table public.accounts
      add constraint accounts_role_check
      check (role in ('user', 'admin'));
  end if;
end
$$;

comment on column public.accounts.role is
  'Роль аккаунта: user — клиент, admin — клиент с доступом к ссылке /admin в шапке. Доступ в саму админку проверяет admin_token по env-паролю, роль UI-указатель.';

-- Назначение администратора. Выполнять вручную для конкретного email —
-- автоматического повышения прав в коде нет:
--   update public.accounts set role = 'admin' where email = 'owner@example.com';
--
-- Снятие:
--   update public.accounts set role = 'user' where email = 'owner@example.com';
