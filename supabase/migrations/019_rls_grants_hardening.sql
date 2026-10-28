-- ─────────────────────────────────────────────────────────────────────────────
-- Миграция 019: RLS на blog_posts и явные гранты для таблиц после 004.
--
-- Повод: прогон nextjs-supabase-stripe-security-checker v0.6.0 на HEAD дал один
-- critical — R1 «Table created without row level security»:
-- supabase/migrations/009_blog_posts.sql:5 создаёт blog_posts, и ни одна
-- миграция не включает на ней RLS. 003 и 004 включали RLS только на таблицах,
-- которые существовали на тот момент; 009 появилась позже и осталась без него.
--
-- Это не ложное срабатывание. Грантов у anon/authenticated на blog_posts сейчас
-- нет (004 отозвал default privileges), поэтому утечки не было, но остаётся
-- один барьер вместо двух: «грант есть + RLS случайно выключен» = публичное
-- чтение. Здесь ставится второй барьер.
--
-- Политика проекта та же, что в 004: браузер в Supabase не ходит, RLS включён
-- без политик (deny-all), доступ только у service_role. Политик здесь нет и
-- `using (true)` не появляется.
--
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. RLS на blog_posts ────────────────────────────────────────────────────
--
-- Публичные страницы блога читаются сервером (service_role обходит RLS), а
-- черновики (status = 'draft') не должны быть доступны никому, кроме сервера.
-- Политик нет — по политике проекта это целевое состояние, а не недоделка.

alter table public.blog_posts enable row level security;

-- ── 2. Явные гранты: service_role — всё, anon/authenticated — ничего ────────
--
-- Таблицы, созданные после 004. В 007, 008, 010 и 016 revoke/grant уже есть
-- (там же и RLS); здесь они повторены, чтобы состояние всех таблиц после 004
-- было видно в одном месте. Повтор идемпотентен и ничего не ломает.
--
-- 006 (partners и связанные) не дублируется: в ней уже есть полный явный
-- revoke/grant вместе с RLS.

revoke all on public.blog_posts             from anon, authenticated;
revoke all on public.rate_limits            from anon, authenticated;
revoke all on public.newsletter_subscribers from anon, authenticated;
revoke all on public.payment_intents        from anon, authenticated;
revoke all on public.education_feedback     from anon, authenticated;
revoke all on public.widget_feedback        from anon, authenticated;
revoke all on public.agents                 from anon, authenticated;
revoke all on public.tasks                  from anon, authenticated;
revoke all on public.task_runs              from anon, authenticated;
revoke all on public.widget_events          from anon, authenticated;

grant all on public.blog_posts             to service_role;
grant all on public.rate_limits            to service_role;
grant all on public.newsletter_subscribers to service_role;
grant all on public.payment_intents        to service_role;
grant all on public.education_feedback     to service_role;
grant all on public.widget_feedback        to service_role;
grant all on public.agents                 to service_role;
grant all on public.tasks                  to service_role;
grant all on public.task_runs              to service_role;
grant all on public.widget_events          to service_role;

-- ── 3. Самовосстановление: RLS на любой публичной таблице без него ──────────
--
-- Если будущая миграция снова забудет `enable row level security`, блок
-- включит RLS при применении 019 и напишет notice с именем таблицы. Политик
-- он не создаёт: политика — это решение о доступе, автоматически её выдавать
-- нельзя (иначе `using (true)` и появится).
--
-- Проверка `relkind = 'r'` и `relname not like 'pg_%'` — как в 004: обычные
-- таблицы public, без системных.

do $$
declare
  missing_rls text;
begin
  for missing_rls in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and not c.relrowsecurity
      and c.relname not like 'pg_%'
    order by c.relname
  loop
    execute format('alter table public.%I enable row level security', missing_rls);
    raise notice 'RLS включён на public.% — миграция 019', missing_rls;
  end loop;
end $$;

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
