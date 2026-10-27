-- Migration: 011_blog_lang.sql
-- Description: язык статьи в blog_posts (ru | en)
-- Dependencies: 009_blog_posts.sql
--
-- Зачем: одна таблица на два языка. Отдельная таблица `blog_posts_en` удвоила
-- бы код чтения, валидацию и админку. Язык — это атрибут статьи, а не её тип.
--
-- Идемпотентна: можно запускать повторно, ничего не сломает.

-- 1. Колонка. DEFAULT 'ru' заполняет уже существующие статьи: весь блог до
--    этой миграции был русским.
ALTER TABLE blog_posts
  ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT 'ru';

-- 2. Ограничение значений. Отдельным блоком, потому что ADD CONSTRAINT не
--    поддерживает IF NOT EXISTS (в отличие от колонки).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'blog_posts_lang_check'
  ) THEN
    ALTER TABLE blog_posts
      ADD CONSTRAINT blog_posts_lang_check CHECK (lang IN ('ru', 'en'));
  END IF;
END
$$;

-- 3. Индекс под реальный запрос публичных страниц:
--    WHERE status = 'active' AND lang = ? ORDER BY updated_at DESC.
--    Отдельные индексы по lang и status не нужны: селективность пары выше, а
--    планировщик дерева (b-tree) читает левый префикс.
CREATE INDEX IF NOT EXISTS idx_blog_posts_lang_status_updated
  ON blog_posts (lang, status, updated_at DESC);

-- 4. Страховка от NULL, если колонку добавили вручную без NOT NULL.
UPDATE blog_posts SET lang = 'ru' WHERE lang IS NULL;

COMMENT ON COLUMN blog_posts.lang IS 'Язык статьи: ru — /blog, en — /en/blog.';
