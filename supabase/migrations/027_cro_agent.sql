-- ─────────────────────────────────────────────────────────────────────────────
-- 027: CRO-оптимизатор — агент AI-совета директоров по конверсии.
--
-- Виртуальный CMO / CRO: аудирует лендинги, тексты и UX, находит причины
-- низкой конверсии и предлагает A/B тесты. Задача по умолчанию — аудит
-- страницы /agentic. Как и у остальных ролей совета, тип `manual` и
-- инструкция в config: отдельного обработчика под роль пока нет, запуск
-- возвращает инструкцию и чек-лист, а не выдуманный машинный анализ.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни задачу.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status) values
  (Аcro-optimizerА, АCRO-ОптимизаторА, ААнализирует лендинги и тексты. Находит причины низкой конверсии, предлагает A/B тесты и улучшения UX.А, АidleА)
on conflict (slug) do nothing;

insert into public.tasks (name, agent_id, type, schedule, enabled, config, created_by)
select
  seed.name,
  agents.id,
  АmanualА,
  АmanualА,
  true,
  jsonb_build_object(АinstructionА, seed.instruction),
  АseedА
from (
  values (
    ААудит конверсии лендинга /agenticА,
    АПроанализируй текущий текст и структуру страницы /agentic. Оцени, насколько она закрывает боли CEO и CTO. Выдай 3 конкретные рекомендации по улучшению CTA, заголовков или структуры.А
  )
) as seed (name, instruction)
join public.agents on agents.slug = Аcro-optimizerА
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- Проверка после выполнения:
--   select slug, name, status from public.agents where slug = Аcro-optimizerА;
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>АinstructionА as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = Аcro-optimizerА;
