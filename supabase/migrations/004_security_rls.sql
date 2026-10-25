-- ─────────────────────────────────────────────────────────────────────────────
-- Миграция 004: RLS, гранты и закрытие Data API.
--
-- Повод: аудит 2026-10-25 (docs/SECURITY_AUDIT.md). В 003 rls был включён, но:
--   • политик нет ни одной — это корректный deny-all, но не задокументировано,
--     поэтому `alter table ... enable row level security` при следующей правке
--     легко удалить «как ненужный»;
--   • грантов не выдано явно, а Supabase исторически грантит anon/authenticated
--     на новые таблицы public (проверка R5 из nextjs-supabase-stripe-security-
--     checker). Если грант есть, а RLS выключен — таблица читается с anon-ключом;
--   • таблицы виджета clients / knowledge_base / chat_logs создавались вручную в
--     SQL Editor и в миграциях отсутствуют, поэтому их RLS-состояние не
--     проверялось ничем. Здесь они закрываются условно: если таблицы есть.
--
-- Политика проекта: браузер НЕ ходит в Supabase напрямую. Клиентский кабинет
-- работает через /api/account/*, виджет — через /api/widget/*, всё серверное и
-- с service_role. Значит «RLS включён, политик нет» — целевое состояние, а не
-- недоделка: политики добавляются только вместе с появлением прямого доступа
-- из браузера (и только с фильтром по владельцу).
--
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. RLS на всех таблицах проекта ─────────────────────────────────────────

alter table public.accounts            enable row level security;
alter table public.account_sessions    enable row level security;
alter table public.account_chat_logs   enable row level security;
alter table public.leads               enable row level security;
alter table public.parser_findings     enable row level security;
alter table public.payments            enable row level security;
alter table public.admin_actions       enable row level security;
alter table public.landing_leads       enable row level security;

-- Легаси-таблицы виджета: в миграциях их нет, они созданы в SQL Editor. Если
-- таких таблиц в проекте нет — блок ничего не делает (иначе миграция падала бы
-- на чистой базе, где виджет ещё не разворачивали).
do $$
declare
  legacy_table text;
begin
  foreach legacy_table in array array['clients', 'knowledge_base', 'chat_logs'] loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = legacy_table
    ) then
      execute format('alter table public.%I enable row level security', legacy_table);
      raise notice 'RLS enabled on public.%', legacy_table;
    else
      raise notice 'public.% отсутствует — пропущено (создайте таблицу и повторите)', legacy_table;
    end if;
  end loop;
end $$;

-- ── 2. Гранты: анонимам ничего, service_role — полный доступ ─────────────────
--
-- Supabase выдаёт `grant all on all tables in schema public to anon, authenticated`
-- по умолчанию для новых таблиц. Явный revoke ниже убирает этот грант, чтобы
-- безопасность не зависела ТОЛЬКО от RLS: «грант есть + RLS случайно выключен»
-- = публичное чтение PII. Два независимых барьера дешевле одного.

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;

grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Новые таблицы, созданные позже, тоже не должны получать гранты для anon.
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

-- ── 3. Политики ─────────────────────────────────────────────────────────────
--
-- Политик намеренно нет: админка и кабинет ходят на сервер, сервер — с
-- service_role (обходит RLS). Любая политика для anon/authenticated здесь была
-- бы дырой, а не функцией.
--
-- Когда появится прямой доступ из браузера (например, realtime для кабинета),
-- политика обязана фильтровать по владельцу, а не стоять с `using (true)`:
--
--   create policy "own_leads_read" on public.leads
--     for select to authenticated
--     using (account_id = auth.uid());
--
-- `using (true)` / `with check (true)` запрещены: это RLS «для галочки»
-- (проверка R2 сканера).

-- ── 4. Проверка результата ──────────────────────────────────────────────────
--
-- Пустой результат = RLS включён везде. Строки в ответе — таблицы без RLS,
-- их и надо закрыть в первую очередь.

select c.relname as table_without_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and not c.relrowsecurity
  and c.relname not like 'pg_%'
order by c.relname;

-- Гранты anon/authenticated на таблицы (должно быть пусто):
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
order by table_name, grantee;
