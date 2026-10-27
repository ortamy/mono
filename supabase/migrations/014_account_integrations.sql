-- Migration: 014_account_integrations.sql
-- Description: URL-поля интеграций self-serve аккаунта (вебхук и ICS-календарь)
-- Dependencies: 003_admin_core.sql
--
-- Зачем: кабинет /dashboard/integrations сохраняет два адреса, по которым
-- сервер работает без OAuth:
--   webhook_url — POST с заявкой (JSON { name, phone, date, time, service });
--   ics_url     — «секретный адрес iCal» для чтения занятости.
--
-- Пустая строка = интеграция выключена. NULL у старых записей тоже читается
-- как выключенная (publicAccount приводит к ''). Обе колонки необязательные,
-- поэтому миграция безопасна для уже работающих аккаунтов.
--
-- Идемпотентна: можно запускать повторно.

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS webhook_url text NOT NULL DEFAULT '';

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS ics_url text NOT NULL DEFAULT '';

COMMENT ON COLUMN public.accounts.webhook_url IS
  'Исходящий вебхук заявок; пустая строка — выключен';

COMMENT ON COLUMN public.accounts.ics_url IS
  'Ссылка на ICS-календарь для чтения занятости; пустая строка — выключена';
