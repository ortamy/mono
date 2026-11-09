-- 111: закрыть «мёртвые» миграции и добить DDL, который не прошёл на проде.
--
-- 096 и 099 писались под `aeo_checkout_sessions`, `payment_intents` и
-- `aeo_competitor_reports`, которые удалены в 105. Применять их сейчас нельзя:
-- таблиц нет. Но migration-checker сравнивает локальные файлы с журналом и
-- считает базу несинхронизированной. Поэтому фиксируем их как superseded:
-- это не «применено», это «мертво и больше не требуется».
--
-- Заодно повторяем DDL из 098: на проекте 098 не была применена, поэтому
-- `action_queue_action_type_check` не знает `publish_financial_model`, а
-- HITL-инвариант для финансовой модели отсутствует. Сам агент/товар/тарифы
-- 098 заведены отдельно; здесь — только ограничения, идемпотентно.

begin;

insert into public.applied_migrations (version, name)
values
  ('096', '096_email_delivery (superseded_by_105)'),
  ('099', '099_aeo_competitor_reports (superseded_by_105)')
on conflict (version) do nothing;

-- 098 §1: тип действия финансовой модели.
alter table public.action_queue
  drop constraint if exists action_queue_action_type_check;

alter table public.action_queue
  add constraint action_queue_action_type_check
  check (action_type in (
    'send_telegram',
    'send_email',
    'save_knowledge',
    'publish_artifact',
    'publish_finops_report',
    'publish_financial_model'
  ));

-- 098 §1: финансовая модель не может быть auto_approved — подпись экономиста
-- обязательна, это инвариант БД, а не соглашение кода.
alter table public.action_queue
  drop constraint if exists action_queue_financial_model_manual_check;

alter table public.action_queue
  add constraint action_queue_financial_model_manual_check
  check (action_type <> 'publish_financial_model' or policy = 'approval_required');

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('111', '111_supersede_legacy')
on conflict (version) do nothing;
