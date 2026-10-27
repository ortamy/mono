-- Migration: 013_blog_review_columns.sql
-- Description: колонки автоматической проверки статьи (LLM-as-a-Judge)
-- Dependencies: 009_blog_posts.sql, 011_blog_lang.sql
--
-- Зачем: после генерации черновик проверяет критик (lib/blog-critic.ts).
-- Результат сохраняется рядом со статьёй, чтобы админка показывала бейдж
-- «Требует правок» и список замечаний. Провал проверки переводит статью в
-- статус needs_revision: публичный блог выбирает только status = 'active',
-- поэтому такая статья на сайт не попадёт.
--
-- Идемпотентна: можно запускать повторно, ничего не сломает.

-- 1. Статус проверки: pass | fail | NULL (ещё не проверялась).
ALTER TABLE blog_posts
  ADD COLUMN IF NOT EXISTS review_status text;

-- 2. Замечания критика — jsonb-массив строк.
ALTER TABLE blog_posts
  ADD COLUMN IF NOT EXISTS review_issues jsonb;

COMMENT ON COLUMN blog_posts.review_status IS 'Автопроверка статьи: pass | fail | NULL — ещё не проверялась';
COMMENT ON COLUMN blog_posts.review_issues IS 'Замечания критика: jsonb-массив строк';

-- 3. CHECK по review_status. NULL разрешён: старые статьи проверку не проходили.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'blog_posts_review_status_check'
  ) THEN
    ALTER TABLE blog_posts
      ADD CONSTRAINT blog_posts_review_status_check
      CHECK (review_status IS NULL OR review_status IN ('pass', 'fail'));
  END IF;
END
$$;

-- 4. Новый статус статьи needs_revision. Старый CHECK из 009 разрешал только
--    draft/active, поэтому его нужно заменить, а не дополнять.
DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'blog_posts'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%status%'
    AND conname <> 'blog_posts_review_status_check'
    AND conname <> 'blog_posts_lang_check'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE blog_posts DROP CONSTRAINT %I', constraint_name);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'blog_posts_status_check'
  ) THEN
    ALTER TABLE blog_posts
      ADD CONSTRAINT blog_posts_status_check
      CHECK (status IN ('draft', 'active', 'needs_revision'));
  END IF;
END
$$;

-- 5. Индекс под админский фильтр «что требует правок».
CREATE INDEX IF NOT EXISTS idx_blog_posts_review_status
  ON blog_posts (review_status)
  WHERE review_status = 'fail';
