-- 015_education_sync.sql
--
-- Новый тип задачи агента: education-sync.
--
-- «Хранитель знаний» (knowledge-keeper) раз в неделю читает content/education,
-- .env.example и package.json, находит устаревшие материалы и расхождения с
-- проектом и пишет ТЗ в task_runs.result_md. Ничего не пишет в файлы: правки
-- вносит человек или кодовый агент после ревью.
--
-- Применять до деплоя кода, который создаёт задачи этого типа: иначе
-- check-констрейнт отклонит вставку. Порядок миграций — в
-- docs/02-architecture/DATA_MODEL.md.

alter table public.tasks drop constraint if exists tasks_type_check;

alter table public.tasks
  add constraint tasks_type_check
  check (
    type in (
      'content-draft',
      'seo-audit',
      'link-check',
      'competitor-research',
      'education-sync',
      'manual'
    )
  );

-- Новый исполнитель. ON CONFLICT не перетирает ручные правки имени/описания.
insert into public.agents (slug, name, description) values (
  'knowledge-keeper',
  'Хранитель знаний',
  'Следит за актуальностью раздела «Обучение» и готовит ТЗ на обновление.'
)
on conflict (slug) do nothing;

-- Проверка после выполнения:
--   select slug, name from public.agents order by slug;
--   select conname, pg_get_constraintdef(oid)
--   from pg_constraint where conrelid = 'public.tasks'::regclass;
