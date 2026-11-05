-- ─────────────────────────────────────────────────────────────────────────────
-- 094: «Token Cost Optimizer» — FinOps-агент и вид действия `publish_finops_report`.
--
-- Зачем роль. Телеметрия стоимости уже есть (092): `agent_runs` знает модель,
-- токены, `cost_usd`, латентность и `trace_id`. Но у неё не было потребителя:
-- админ видел строки, а не ответ на вопрос «где мы переплачиваем и что менять
-- первым». Роль читает агрегаты и превращает их в отчёт с ценой и риском
-- каждого предложения.
--
-- Почему миграция, а не только сид. SEED_AGENTS/SEED_TASKS работают лишь в
-- файловом fallback. На проде агент и задача лежат в public.agents /
-- public.tasks, и новые строки сами туда не попадут. Тот же текст экспортируют
-- lib/agents/prompts/cost-optimizer.ts и lib/agents/prompts/index.ts; дрейф
-- ловит tests/finops.test.mts.
--
-- Почему новый вид действия, а не существующий. Решение владельца: все
-- предложения агента идут через `action_queue` (HITL), человек жмёт Approve и
-- получает готовый отчёт/план. `send_telegram` зафиксировал бы внешнюю
-- доставку, которой не было, а `save_knowledge` перезаписал бы базу знаний
-- клиента. `publish_finops_report` — внутреннее решение: исполнитель пишет
-- снимок цифр и текст в `admin_actions`, ничего снаружи не меняя.
--
-- Почему риск `medium`, а не `critical`. Отчёт обратим и ничего не публикует.
-- Но за ним стоит рекомендация сменить модель, а это решение о качестве
-- ответа — поэтому политика всё равно `approval_required`, авто-одобрения нет.
--
-- Идемпотентность: повторный запуск не дублирует ни агента, ни задачу, ни
-- констрейнт. begin/commit оставляют частичное применение невозможным;
-- самозапись в журнал — после commit, как в 078/084/092.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Вид действия очереди ────────────────────────────────────────────────
--
-- У `action_type` check объявлен inline в 043; Postgres дал ему имя
-- `action_queue_action_type_check`. Пересоздаём, а не добавляем второй: иначе
-- на таблице оказались бы два ограничения, и одно из них отбрасывало бы
-- старые значения.

alter table public.action_queue
  drop constraint if exists action_queue_action_type_check;

alter table public.action_queue
  add constraint action_queue_action_type_check
  check (action_type in (
    'send_telegram',
    'send_email',
    'save_knowledge',
    'publish_artifact',
    'publish_finops_report'
  ));

comment on column public.action_queue.action_type is
  'send_telegram | send_email | save_knowledge | publish_artifact | publish_finops_report. FinOps-отчёт одобряет внутренний план: исполнитель пишет снимок цифр и текст в admin_actions, ничего не меняя снаружи.';

-- ── 2. Агент ────────────────────────────────────────────────────────────────
--
-- Внутренняя роль: она читает расходы студии, а не данные клиента, поэтому в
-- кабинете клиента ей делать нечего. `on-demand` — запуск кнопкой из раздела
-- наблюдаемости, а не по расписанию: расход меняется после релиза/инцидента.

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'token-optimizer',
    'Token Cost Optimizer',
    'FinOps-агент: читает телеметрию agent_runs (модель, токены, cost_usd) и показывает, где платформа переплачивает на LLM. Каждое предложение — с ценой, риском и доказательством; ничего не меняет сам, отдаёт черновик в очередь решений.',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (отладка, локальная база), миграция приводит
-- служебные поля к заявленным значениям. Это не «перезапись решения человека»:
-- category/priority/frequency заданы продуктом, а не админом.
update public.agents
set category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed',
    agent_type = 'worker'
where slug = 'token-optimizer';

-- ── 3. Задача по умолчанию ──────────────────────────────────────────────────
--
-- `manual`: отчёт строит `runAgentReport` из карточки, cron-путь `HANDLERS.manual`
-- модель не вызывает. Новый тип задачи потребовал бы обработчика,
-- check-констрейнта и формы в /admin/tasks — лишний слой для роли, которую
-- запускают кнопкой.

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
      'token-optimizer',
      'FinOps-отчёт по расходам на LLM',
      $prompt$Собери FinOps-отчёт за окно из блока FINOPS_DATA: расход, покрытие, топ агентов и аномалии контекста. Числа не пересчитывай — они посчитаны кодом. Предложи до 5 оптимизаций с оценкой экономии и риском. Ничего не меняй: только отчёт и предложения в очередь решений.$prompt$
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

-- ── 4. Самозапись в журнал (соглашение 042) ─────────────────────────────────
--
-- После commit: журнал — служебный факт «файл применён», его строка не должна
-- откатываться вместе с DML. on conflict держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('094', '094_token_cost_optimizer')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.action_queue'::regclass
--     and conname = 'action_queue_action_type_check';
--   -- ожидаем ровно один констрейнт с пятью значениями
--
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents where slug = 'token-optimizer';
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t join public.agents a on a.id = t.agent_id
--   where a.slug = 'token-optimizer';
--
--   select version, name from public.applied_migrations where version = '094';
