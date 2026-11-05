-- ─────────────────────────────────────────────────────────────────────────────
-- 084: публикация артефактов — новый вид действия очереди.
--
-- Зачем. AX-дизайнер собирает машиночитаемые файлы (JSON-LD, llms.txt,
-- capability-манифест) и не имеет права публиковать их сам. Решение владельца:
-- файлы идут в Action Layer, как и любые другие внешние действия. Очередь
-- знает три вида действий (043), и publishing — четвёртый: без миграции вставка
-- упала бы на check-констрейнте `action_queue_action_type_check`.
--
-- Почему `publish_artifact` — отдельный вид, а не `save_knowledge`: база знаний
-- это текст для виджета, артефакт — файл с путём, версией и sha256. Смешав их,
-- исполнитель не смог бы доказать, что одобрен и опубликован один и тот же файл.
--
-- Почему констрейнт пересоздаётся, а не добавляется второй: у столбца
-- `action_type` check объявлен inline в 043, и Postgres дал ему имя
-- `action_queue_action_type_check`. `drop ... if exists` + `add` держит
-- повторный запуск безопасным и оставляет ровно одно ограничение.
--
-- Идемпотентность: миграция только меняет ограничение; данные не переписываются.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

alter table public.action_queue
  drop constraint if exists action_queue_action_type_check;

alter table public.action_queue
  add constraint action_queue_action_type_check
  check (action_type in ('send_telegram', 'send_email', 'save_knowledge', 'publish_artifact'));

comment on column public.action_queue.action_type is
  'send_telegram | send_email | save_knowledge | publish_artifact. publish_artifact одобряет файл из agent_artifacts; сам файл переносит детерминированный исполнитель.';

commit;

-- Самозапись в журнал (соглашение 042). После commit: строка журнала — факт
-- «файл применён», она не должна откатываться вместе с DDL.
insert into public.applied_migrations (version, name)
values ('084', '084_artifact_publish_action')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.action_queue'::regclass
--     and conname = 'action_queue_action_type_check';
--   -- ожидаем ровно один констрейнт с четырьмя значениями
--
--   select version, name from public.applied_migrations where version = '084';
