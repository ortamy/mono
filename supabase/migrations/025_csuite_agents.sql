-- ─────────────────────────────────────────────────────────────────────────────
-- 025: C-suite агенты (AI Board of Directors) и задачи по умолчанию.
--
-- Пять новых исполнителей админки: CEO, CTO, Sales, QA, Finance. У каждого —
-- одна задача типа `manual` с инструкцией в config. Отдельных обработчиков под
-- эти роли пока нет: запуск возвращает инструкцию и чек-лист, а не выдуманный
-- «машинный анализ». Тип и расписание администратор меняет в /admin/tasks,
-- когда появятся реальные обработчики.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агентов, ни задачи.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status) values
  ('ceo-strategist',     'CEO-стратег',    'Анализирует бизнес-метрики, лиды и рыночные тренды. Выдает утренний дайджест и рекомендации по росту.', 'idle'),
  ('cto-architect',      'CTO-архитектор', 'Проверяет безопасность (RLS, API), качество кода и зависимости. Следит за техническим долгом.',             'idle'),
  ('sales-closer',       'Sales-Closer',   'Квалифицирует входящие лиды из Telegram по ICP. Готовит черновики ответов и отмечает Anti-Persona.',        'idle'),
  ('qa-inspector',       'QA-инспектор',   'Мониторит доступность сайта, скорость загрузки и битые ссылки. Проверяет UI на мобильных.',                'idle'),
  ('finance-controller', 'Финконтролер',   'Следит за MRR, статусом платежей и расходами на API. Предупреждает о кассовых разрывах.',                   'idle')
on conflict (slug) do nothing;

insert into public.tasks (name, agent_id, type, schedule, enabled, config, created_by)
select
  seed.name,
  agents.id,
  'manual',
  'manual',
  true,
  jsonb_build_object('instruction', seed.instruction),
  'seed'
from (
  values
    (
      'ceo-strategist',
      'Сгенерировать ежедневный отчет по метрикам',
      'Собрать ключевые бизнес-метрики (лиды, конверсия, MRR), сравнить с прошлым периодом и подготовить утренний дайджест с рекомендациями по росту.'
    ),
    (
      'cto-architect',
      'Проверить последние коммиты на уязвимости',
      'Проверить последние коммиты и зависимости: RLS-политики, API-роуты, устаревшие пакеты. Зафиксировать технический долг и риски безопасности.'
    ),
    (
      'sales-closer',
      'Проверить новые заявки в Telegram',
      'Просмотреть новые заявки из Telegram, квалифицировать их по ICP, подготовить черновики ответов и отметить лиды из Anti-Persona.'
    ),
    (
      'qa-inspector',
      'Прогнать базовый аудит сайта getmono.site',
      'Проверить доступность getmono.site, скорость загрузки, битые ссылки и отображение UI на мобильных экранах.'
    ),
    (
      'finance-controller',
      'Сверить баланс и расходы за неделю',
      'Сверить MRR, статусы платежей и расходы на API за неделю. Предупредить о кассовых разрывах и расхождениях.'
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- Проверка после выполнения:
--   select slug, name, status from public.agents
--   where slug in ('ceo-strategist','cto-architect','sales-closer','qa-inspector','finance-controller')
--   order by slug;
--
--   select a.slug, t.name, t.type, t.schedule
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug in ('ceo-strategist','cto-architect','sales-closer','qa-inspector','finance-controller')
--   order by a.slug;
