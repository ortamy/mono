-- 016_education_feedback.sql
--
-- Обратная связь по разделам «Обучения»: помогло / не помогло.
--
-- Нужна, чтобы находить бесполезные инструкции без опроса операторов.
-- Пишет только админка (service_role), читать будет отчёт агента/админка.
-- Персональных данных здесь нет: только slug материала, id раздела и флаг.

create table if not exists public.education_feedback (
  id uuid primary key default gen_random_uuid(),
  doc_slug text not null,
  section_id text not null,
  helpful boolean not null,
  comment text,
  created_by text,
  created_at timestamptz not null default now(),
  constraint education_feedback_section_len check (char_length(section_id) between 1 and 120),
  constraint education_feedback_doc_len check (char_length(doc_slug) between 1 and 120),
  constraint education_feedback_comment_len check (comment is null or char_length(comment) <= 1000)
);

create index if not exists education_feedback_created_idx
  on public.education_feedback (created_at desc);

create index if not exists education_feedback_section_idx
  on public.education_feedback (doc_slug, section_id, helpful);

alter table public.education_feedback enable row level security;

-- Тот же барьер, что у остальных админских таблиц: anon/authenticated не читают
-- и не пишут, service_role — единственный путь.
revoke all on public.education_feedback from anon, authenticated;
grant all on public.education_feedback to service_role;

-- Проверка после выполнения:
--   select count(*) from public.education_feedback;
