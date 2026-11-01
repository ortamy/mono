-- ─────────────────────────────────────────────────────────────────────────────
-- 056: revenue-guardian becomes the Chief Revenue Officer (CRO).
--
-- Why the role changes shape:
--   * The old role was a lifecycle agent: it picked one expiring account and
--     drafted a renewal Telegram message. That is a reminder, not revenue
--     management.
--   * The CRO reads the whole revenue surface — MRR, Action Queue, leads,
--     payment intents, API tokens — and returns a daily action plan with one
--     exact next action.
--   * It is removed from LIFECYCLE_AGENT_SLUGS in code, so the run route no
--     longer turns its answer into an Action Queue draft. Its output is a report
--     plus a machine-readable JSON contract (`status`, `primary_action`).
--
-- The prompt and fact sheet live in lib/agents/cro.ts and lib/cro/fetcher.ts;
-- the task instruction below is the short contract only (1 000-char limit).
-- Idempotent: re-running updates the same row and task.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'revenue-guardian',
    'Директор по выручке (CRO)',
    'Ежедневный CRO: читает MRR, очередь действий, лиды, счета и расход API. Называет три главных блокера выручки и одно точное действие на сегодня. Ничего не отправляет и не меняет сам.',
    'idle',
    'critical',
    'Daily',
    'worker',
    'internal'
  )
on conflict (slug) do update
  set name = excluded.name,
      description = excluded.description,
      priority = 'critical',
      frequency = 'Daily',
      agent_type = 'worker',
      category = 'internal';

-- The old default task is renamed and rewritten. Custom tasks created by a human
-- are left alone: the match is by the seeded name from migration 043.
update public.tasks t
set name = 'Ежедневный план разблокировки выручки',
    config = jsonb_build_object(
      'instruction',
      $prompt$Собери ежедневный план разблокировки выручки по фактам CRO_DATA.
Правила:
- Только цифры из CRO_DATA; чего нет — пиши «не измерено», не выдумывай.
- Верни ровно блоки: Вердикт, Топ-3 блокера выручки, Точное следующее действие, План на сегодня, Что я не смог проверить.
- В конце — JSON-блок с status (green/yellow/red), primary_action, action_tab, blockers.
- Не отправляй сообщения и не меняй данные: ты только планируешь.$prompt$
    )
from public.agents a
where t.agent_id = a.id
  and a.slug = 'revenue-guardian'
  and t.name = 'Подготовить напоминание о продлении или просроченном ретейнере';

-- A database that never received 043 still gets a usable task. The check is on
-- the new name, so the update above and this insert cannot both fire for the
-- same row.
insert into public.tasks (name, agent_id, type, schedule, enabled, config, created_by)
select
  'Ежедневный план разблокировки выручки',
  a.id,
  'manual',
  'manual',
  true,
  jsonb_build_object(
    'instruction',
    $prompt$Собери ежедневный план разблокировки выручки по фактам CRO_DATA.
Правила:
- Только цифры из CRO_DATA; чего нет — пиши «не измерено», не выдумывай.
- Верни ровно блоки: Вердикт, Топ-3 блокера выручки, Точное следующее действие, План на сегодня, Что я не смог проверить.
- В конце — JSON-блок с status (green/yellow/red), primary_action, action_tab, blockers.
- Не отправляй сообщения и не меняй данные: ты только планируешь.$prompt$
  ),
  'seed'
from public.agents a
where a.slug = 'revenue-guardian'
  and not exists (
    select 1
    from public.tasks existing
    where existing.agent_id = a.id
      and existing.name = 'Ежедневный план разблокировки выручки'
  );

commit;

-- ── Self-record in the migration ledger (042 convention) ────────────────────

insert into public.applied_migrations (version, name)
values ('056', '056_cro_agent')
on conflict (version) do nothing;

-- ── Verification ────────────────────────────────────────────────────────────
--   select slug, name, priority, frequency, agent_type, category
--     from public.agents where slug = 'revenue-guardian';
--   select t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--     from public.tasks t
--     join public.agents a on a.id = t.agent_id
--     where a.slug = 'revenue-guardian';
--   select version, name from public.applied_migrations where version = '056';
