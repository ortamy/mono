-- 021: поля админки для landing_leads.
--
-- Админка (/admin/leads) и виджетные заявки используют account_id/client_name/
-- service/visit_date/notes/payload — этих колонок в landing_leads не было.
-- Без них администратор не может ни отфильтровать заявки по аккаунту, ни
-- сохранить заметку, а виджет-заявка не помещается в таблицу.
--
-- Идемпотентно, данные не удаляются. Применить после 020.

begin;

ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS account_id UUID;
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS client_name VARCHAR(255);
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS service VARCHAR(255);
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS visit_date VARCHAR(40);
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS payload JSONB;

CREATE INDEX IF NOT EXISTS landing_leads_account_created_idx
  ON public.landing_leads (account_id, created_at DESC);

commit;
