-- ─────────────────────────────────────────────────────────────────────────────
-- 046: аутрич запускается из карточки агента, а не из CLI.
--
-- Зачем отдельная миграция. 044 уже применена на проде и создала задачу
-- `outreach-hunter` с инструкцией «черновики создаёт CLI: npm run outreach:draft».
-- Этот текст больше не соответствует поведению: роут карточки агента вызывает
-- пайплайн сам. Плюс задаче нужны настройки запуска (`limit`, `enrich`, `step`),
-- которые читает `lib/outreach/admin-run.ts`.
--
-- Почему не правим 044 на месте: на существующей базе 044 уже выполнена, и
-- изменение файла не перезапишет `tasks.config`. 046 — идемпотентный апдейт для
-- уже применённой схемы; свежие установки получат те же значения после 044.
--
-- Скрипт идемпотентный: повторный запуск перезаписывает те же ключи.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

update public.tasks t
set config = coalesce(t.config, '{}'::jsonb)
  || jsonb_build_object(
    'instruction',
    'Собери персональные первые сообщения для базы клиник. Запусти карточку агента «Outreach Agent (Hunter)»: пайплайн сам возьмёт до 5 проспектов, обогатит их фактами с сайта и положит черновики в «Очередь действий». Отправки нет — сообщения уходят только после одобрения человеком.',
    'limit', 5,
    'enrich', true,
    'step', 1
  )
from public.agents a
where t.agent_id = a.id
  and a.slug = 'outreach-hunter'
  and t.name = 'Подготовить пакет первых сообщений для проспектов';

insert into public.applied_migrations (version, name)
values ('046', '046_outreach_admin_run')
on conflict (version) do nothing;

commit;

-- Проверка после выполнения:
--   select a.slug, t.name, t.config
--     from public.tasks t join public.agents a on a.id = t.agent_id
--     where a.slug = 'outreach-hunter';
--   select version, name from public.applied_migrations where version = '046';
