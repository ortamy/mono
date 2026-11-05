-- ─────────────────────────────────────────────────────────────────────────────
-- 089: Action Queue v2 — риск, diff, идемпотентность и запрет авто-одобрения.
--
-- Зачем. До этой миграции черновик знал только вид действия и payload. Человек
-- в очереди видел текст, но не видел «что именно изменится» и насколько это
-- опасно; повторный запуск агента мог создать второй черновик, если старый уже
-- был одобрен; а политика «одобрять всё вручную» держалась на дисциплине кода,
-- а не на схеме.
--
-- Что вводится:
--   • risk — low|medium|high|critical. Вычисляется сервером по виду действия
--     (`lib/agents/action-policy.ts`), не приходит из payload модели.
--   • diff — проекция «что меняется» для карточки одобрения: канал, получатель
--     (маска), превью, путь/хеш артефакта. Полный текст остаётся в payload.
--   • idempotency_key — серверный ключ. Уникален среди `pending`: повторная
--     постановка того же действия возвращает существующий черновик, а история
--     (approved/rejected) не мешает создать новый.
--   • policy — approval_required | auto_approved. Для внешних записей разрешена
--     только ручная политика; check-констрейнт ниже делает это инвариантом БД,
--     а не соглашением.
--
-- Почему unique-индекс частичный (where status='pending'): после отклонения
-- агент должен уметь предложить действие заново с тем же ключом. «Ровно один
-- pending на ключ» — то, что защищает от спама; запрет на повтор истории
-- сломал бы повторную попытку после правки промпта.
--
-- RLS не меняется: deny-all без политик, доступ только service_role.
-- Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Колонки ──────────────────────────────────────────────────────────────

alter table public.action_queue
  add column if not exists risk text;
alter table public.action_queue
  add column if not exists diff jsonb;
alter table public.action_queue
  add column if not exists idempotency_key text;
alter table public.action_queue
  add column if not exists policy text not null default 'approval_required';

comment on column public.action_queue.risk is
  'Класс риска: low|medium|high|critical. Вычисляет сервер (action-policy), модель его не задаёт.';
comment on column public.action_queue.diff is
  'Проекция изменения для карточки одобрения: summary + before/after без полного текста и PII.';
comment on column public.action_queue.idempotency_key is
  'Серверный ключ повтора. Уникален среди pending: спам черновиков невозможен, повторная попытка после reject — возможна.';
comment on column public.action_queue.policy is
  'approval_required — ручной Approve; auto_approved — только для не-деструктивных видов (запрещено констрейнтом).';

-- ── 2. Инварианты ───────────────────────────────────────────────────────────

alter table public.action_queue
  drop constraint if exists action_queue_risk_check;
alter table public.action_queue
  add constraint action_queue_risk_check
  check (risk is null or risk in ('low', 'medium', 'high', 'critical'));

alter table public.action_queue
  drop constraint if exists action_queue_policy_check;
alter table public.action_queue
  add constraint action_queue_policy_check
  check (policy in ('approval_required', 'auto_approved'));

-- Главный инвариант Этапа 2: деструктивное действие нельзя авто-одобрить.
-- Список совпадает с DESTRUCTIVE_ACTION_TYPES в lib/agents/action-types.ts.
alter table public.action_queue
  drop constraint if exists action_queue_no_auto_destructive_check;
alter table public.action_queue
  add constraint action_queue_no_auto_destructive_check
  check (
    policy = 'approval_required'
    or action_type not in ('send_telegram', 'send_email', 'publish_artifact')
  );

-- Один pending на ключ. История (approved/rejected) не блокирует новый черновик.
create unique index if not exists action_queue_pending_idempotency_uidx
  on public.action_queue (idempotency_key)
  where idempotency_key is not null and status = 'pending';

-- Очередь сортируется «свежие pending сверху», но фильтр по риску появляется
-- в UI: critical/high должны быть наверху списка.
create index if not exists action_queue_pending_risk_idx
  on public.action_queue (risk, created_at desc)
  where status = 'pending';

-- ── 3. Бэкфилл старых строк ─────────────────────────────────────────────────
--
-- risk оставляем NULL у истории: выдумывать класс задним числом нельзя.
-- policy у всех старых строк — approval_required (default уже проставил).
-- diff пустой: что именно менялось, на момент одобрения не записывалось.

update public.action_queue
   set policy = 'approval_required'
 where policy is null;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('089', '089_action_queue_v2')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, is_nullable, column_default
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'action_queue'
--      and column_name in ('risk','diff','idempotency_key','policy');
--   -- ожидаем 4 строки, policy default approval_required
--
--   select conname, pg_get_constraintdef(oid)
--     from pg_constraint
--    where conrelid = 'public.action_queue'::regclass and contype = 'c';
--   -- ожидаем action_queue_no_auto_destructive_check
--
--   select indexname from pg_indexes
--    where tablename = 'action_queue'
--      and indexname = 'action_queue_pending_idempotency_uidx';
--
--   -- инвариант: авто-одобрение отправки должно упасть
--   -- insert into action_queue (agent_id, action_type, policy)
--   -- values ((select id from agents limit 1), 'send_telegram', 'auto_approved');
--   -- ожидаем: new row violates check constraint
