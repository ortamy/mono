-- 023: reference и idempotency_key для виджетной брони.
--
-- Зачем: Booking Canvas отправляет подтверждение повторно при обрыве сети, а
-- pass печатает короткий код заявки. Без unique-индексов два запроса создают
-- два лида, а reference может совпасть. Отдельную таблицу bookings пока не
-- вводим: landing_leads остаётся единственным стором заявок, а служебные поля
-- лежат в payload (jsonb, миграция 021).
--
-- Идемпотентно, данные не удаляются. Применить после 022.

begin;

-- Один reference = одна заявка. NULL/пустые старые строки не индексируются.
create unique index if not exists landing_leads_reference_uidx
  on public.landing_leads ((payload->>'reference'))
  where payload->>'reference' is not null;

-- Повторный confirm с тем же ключом не создаёт второй лид.
create unique index if not exists landing_leads_idempotency_key_uidx
  on public.landing_leads ((payload->>'idempotency_key'))
  where payload->>'idempotency_key' is not null;

-- Поиск заявки по диалогу для поддержки и будущего pass-страницы.
create index if not exists landing_leads_dialog_idx
  on public.landing_leads ((payload->>'dialog_id'))
  where payload->>'dialog_id' is not null;

commit;
