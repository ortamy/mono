-- ─────────────────────────────────────────────────────────────────────────────
-- 043: Action Layer — очередь черновиков агентов (HITL).
--
-- Зачем таблица. Агенты mono. до этой миграции только читали данные и писали
-- отчёт в `agent_runs`. Любое действие наружу (сообщение клиенту, письмо,
-- правка базы знаний) должно проходить через человека: агент создаёт черновик,
-- администратор одобряет или отклоняет, и только после одобрения исполняется
-- детерминированный код (`lib/agents/tools/action-tools.ts`).
--
-- Почему отдельная таблица, а не `agent_runs` и не `admin_actions`:
--   * `agent_runs` — история отчётов модели, у неё нет статуса решения;
--   * `admin_actions` — неизменяемый журнал уже случившихся действий, в него
--     нельзя ставить `pending` и ждать одобрения.
--
-- Статусы: `pending` → `approved` (исполнено) либо `rejected`. Отдельного
-- `failed` нет намеренно: неудачное исполнение оставляет статус `pending` и
-- пишет причину в `error`, поэтому действие можно повторить или отклонить.
--
-- `account_id` nullable: часть действий адресована ретейнеру, у которого нет
-- строки в `accounts`. `on delete cascade` — при удалении аккаунта удаляются и
-- черновики с его текстом (right-to-be-forgotten).
--
-- RLS включён без политик: браузер в Supabase не ходит, читает и пишет только
-- сервер с service_role через /api/admin/action-queue.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни таблицу, ни агентов,
-- ни задачи.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Очередь действий ─────────────────────────────────────────────────────

create table if not exists public.action_queue (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete cascade,
  action_type text not null
    check (action_type in ('send_telegram', 'send_email', 'save_knowledge')),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  -- JSONB, а не отдельные колонки: форма payload зависит от action_type
  -- (текст сообщения, адресат письма, новая база знаний). Валидация — zod в
  -- lib/agents/action-types.ts, до отправки и до записи в базу знаний.
  payload jsonb not null default '{}'::jsonb,
  -- Причина последней неудачной попытки исполнения. Очищается при повторном
  -- одобрении, чтобы старая ошибка не висела на успешном действии.
  error text,
  executed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Очередь всегда читается как «свежие pending сверху».
create index if not exists action_queue_status_created_idx
  on public.action_queue (status, created_at desc);
create index if not exists action_queue_agent_created_idx
  on public.action_queue (agent_id, created_at desc);
create index if not exists action_queue_account_created_idx
  on public.action_queue (account_id, created_at desc);

alter table public.action_queue enable row level security;

revoke all on public.action_queue from anon, authenticated;
grant all on public.action_queue to service_role;

-- ── 2. Три агента жизненного цикла ─────────────────────────────────────────
--
-- Почему миграция, а не только сиды в lib/agents/store.ts: SEED_AGENTS работает
-- лишь в файловом fallback. На проде агенты лежат в public.agents, и новые
-- строки туда сами не попадут (та же причина, что в 039).

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'client-onboarder',
    'Онбординг-менеджер',
    'Доводит новый аккаунт до первого диалога: готовит черновик базы знаний и приветственное сообщение, следит за шагами настройки.',
    'idle',
    'critical',
    'Daily',
    'worker',
    'internal'
  ),
  (
    'revenue-guardian',
    'Страж выручки',
    'Следит за сроками оплаты и ретейнерами: готовит черновики напоминаний о продлении, возврате и апгрейде.',
    'idle',
    'critical',
    'Weekly',
    'worker',
    'internal'
  ),
  (
    'support-concierge',
    'Служба поддержки',
    'Готовит ответы клиентам о продукте по документации и последним ошибкам виджета; спорное передаёт человеку.',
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

-- Задачи по умолчанию — тип `manual`: запускаются кнопкой из карточки агента,
-- а не по расписанию. Черновик создаётся только после ручного запуска, поэтому
-- появление очереди всегда объяснимо действием человека.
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
      'client-onboarder',
      'Подготовить приветствие и помочь настроить базу знаний',
      'Подготовь приветственное сообщение новому клиенту: предложи помочь заполнить базу знаний, перечисли три шага настройки и не обещай того, чего нет в данных.'
    ),
    (
      'revenue-guardian',
      'Подготовить напоминание о продлении или просроченном ретейнере',
      'Подготовь напоминание о продлении для истекающего аккаунта или о просроченном ретейнере. Не называй сумму скидки и не обещай изменений тарифа.'
    ),
    (
      'support-concierge',
      'Подготовить проактивное сообщение о последних ошибках виджета',
      'Подготовь проактивное сообщение клиенту: коротко признай проблему, объясни, что уже делается, и предложи помощь. Опирайся только на реальные данные об ошибках.'
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

commit;

-- ── 3. Проверка после выполнения ────────────────────────────────────────────
--
-- Таблица и права:
--   select relname, relrowsecurity from pg_class where relname = 'action_queue';
--   select grantee, privilege_type from information_schema.role_table_grants
--     where table_schema = 'public' and table_name = 'action_queue';
--
-- Агенты и задачи:
--   select slug, name, category, priority, frequency from public.agents
--     where slug in ('client-onboarder','revenue-guardian','support-concierge');
--   select a.slug, t.name, t.type, t.schedule
--     from public.tasks t join public.agents a on a.id = t.agent_id
--     where a.slug in ('client-onboarder','revenue-guardian','support-concierge');
--
-- Очередь после запуска агента из админки:
--   select id, agent_id, account_id, action_type, status, created_at
--     from public.action_queue order by created_at desc limit 20;
