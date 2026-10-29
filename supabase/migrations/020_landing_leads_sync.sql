-- 020: привести landing_leads к модели кода.
--
-- Живая таблица создавалась старой версией supabase/landing_leads.sql: там
-- были contact/goal/website/savings, а app/api/lead/route.ts пишет
-- phone/email/telegram/marketplaces/product/calculated_savings/status и
-- lead_*. PostgREST отвечал 42703 column does not exist, в проде 0 строк
-- (P0-04 из аудита).
--
-- Миграция аддитивная и идемпотентная: старые колонки не удаляем (на них может
-- быть завязана ручная выгрузка), новые добавляем и переносим данные.
-- Выполнить в Supabase SQL Editor после 019.

-- 1. Колонки, которые пишет код.
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS phone VARCHAR(50);
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS telegram VARCHAR(100);
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS marketplaces JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS product TEXT;
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS calculated_savings INT;
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'new';
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS lead_sphere TEXT;
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS lead_daily_chats TEXT;
ALTER TABLE public.landing_leads ADD COLUMN IF NOT EXISTS lead_knowledge_base TEXT;

-- 2. Перенос данных из старых колонок (только если они реально есть и новые
--    пусты). EXECUTE нужен, потому что SQL-парсер проверяет имена колонок до
--    выполнения, а на свежей базе старых колонок может не быть вовсе.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'landing_leads' AND column_name = 'contact'
  ) THEN
    EXECUTE 'UPDATE public.landing_leads SET phone = contact WHERE phone IS NULL AND contact IS NOT NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'landing_leads' AND column_name = 'goal'
  ) THEN
    EXECUTE 'UPDATE public.landing_leads SET product = goal WHERE product IS NULL AND goal IS NOT NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'landing_leads' AND column_name = 'savings'
  ) THEN
    EXECUTE 'UPDATE public.landing_leads SET calculated_savings = savings WHERE calculated_savings IS NULL AND savings IS NOT NULL';
  END IF;
END $$;

-- 3. Индексы под выборки в админке.
CREATE INDEX IF NOT EXISTS landing_leads_source_created_idx
  ON public.landing_leads (source, created_at DESC);
CREATE INDEX IF NOT EXISTS landing_leads_status_created_idx
  ON public.landing_leads (status, created_at DESC);

-- 4. RLS остаётся включённым; сервер ходит с service_role и обходит RLS.
ALTER TABLE public.landing_leads ENABLE ROW LEVEL SECURITY;
