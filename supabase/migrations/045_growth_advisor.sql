-- ─────────────────────────────────────────────────────────────────────────────
-- 045: агент «Советник по росту» (growth-advisor), Phase 1.
--
-- Зачем агент, если рекомендации пока детерминированные: ростер должен знать
-- роль заранее. Phase 1 сознательно НЕ создаёт ни таблицу отчётов, ни задачу с
-- расписанием, ни cron-роут, ни LLM-промпт. Пульс продукта и «Next Best Actions»
-- считаются в lib/admin/metrics.ts + lib/admin/pulse-actions.ts на фронтенде,
-- поэтому советник не тратит токены и не требует хранения.
--
-- Когда LLM-советник понадобится, добавится отдельная миграция с таблицей
-- отчётов и задачей; эту строку агента она переиспользует по slug.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни запись
-- журнала.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'growth-advisor',
    'Советник по росту',
    'Phase 1: детерминированный «Пульс продукта» и правила рекомендаций в админке; LLM-советник отключён до следующей фазы.',
    'idle',
    'critical',
    'Daily',
    'worker',
    'internal'
  )
on conflict (slug) do update
  set category = excluded.category,
      priority = excluded.priority,
      frequency = excluded.frequency,
      agent_type = excluded.agent_type;

-- 043 не записала себя в журнал (миграция была до соглашения о самозаписи).
-- Дописываем её здесь, чтобы сторож миграций не считал action_queue
-- отсутствующей, и сразу же фиксируем 045. 044 (outreach) сюда не пишем: её
-- применяет и закрывает отдельная миграция из параллельной работы.
insert into public.applied_migrations (version, name) values
  ('043', '043_action_queue'),
  ('045', '045_growth_advisor')
on conflict (version) do nothing;

commit;

-- Проверка после выполнения:
--   select slug, name, category, priority, frequency, agent_type
--     from public.agents where slug = 'growth-advisor';
--   select version, name from public.applied_migrations
--     where version in ('043', '045');
