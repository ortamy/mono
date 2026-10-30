-- ─────────────────────────────────────────────────────────────────────────────
-- 028: приоритет и рекомендуемая частота агентов.
--
-- Список «совета директоров» растёт, поэтому у каждого агента появляется
-- важность (critical / routine / on-demand) и подсказка, как часто его
-- запускать. UI группирует карточки по priority, а frequency показывает в
-- карточке рядом с описанием.
--
-- Скрипт идемпотентный: колонки добавляются через if not exists, констрейнт
-- пересоздаётся, значения обновляются по slug, новые агенты вставляются
-- через on conflict do nothing.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.agents
  add column if not exists priority text not null default 'routine';
alter table public.agents
  add column if not exists frequency text not null default 'As needed';

-- Именованный констрейнт: `add column ... check` не переживает повторный запуск.
alter table public.agents drop constraint if exists agents_priority_check;
alter table public.agents
  add constraint agents_priority_check
  check (priority in ('critical', 'routine', 'on-demand'));

-- Новые роли совета: пока только данные, без задач и обработчиков.
insert into public.agents (slug, name, description, status, priority, frequency) values
  ('meta-agent',       'Meta-Agent (Architect)', 'Analyzes system logs for patterns and suggests new AI agents.', 'idle', 'on-demand', 'As needed'),
  ('security-auditor', 'Security Auditor',       'Scans repos for exposed keys and vulnerabilities.',             'idle', 'critical',  'After commit')
on conflict (slug) do nothing;

-- Приоритеты и частота существующих агентов (миграции 008, 025, 027).
update public.agents
set priority = seed.priority,
    frequency = seed.frequency
from (
  values
    ('night-shift',        'routine',   'Nightly'),
    ('seo-auditor',        'routine',   'Weekly'),
    ('link-keeper',        'routine',   'Weekly'),
    ('competitor-scout',   'routine',   'Weekly'),
    ('knowledge-keeper',   'routine',   'Weekly'),
    ('operator',           'routine',   'As needed'),
    ('ceo-strategist',     'routine',   'Weekly'),
    ('cto-architect',      'critical',  'After deploy'),
    ('sales-closer',       'critical',  'Daily'),
    ('qa-inspector',       'critical',  'Daily'),
    ('finance-controller', 'routine',   'Weekly'),
    ('cro-optimizer',      'routine',   'After deploy'),
    ('meta-agent',         'on-demand', 'As needed'),
    ('security-auditor',   'critical',  'After commit')
) as seed (slug, priority, frequency)
where agents.slug = seed.slug;

-- Проверка после выполнения:
--   select slug, priority, frequency from public.agents order by priority, slug;
--
--   select priority, count(*) from public.agents group by priority order by priority;
