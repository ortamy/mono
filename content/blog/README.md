# Блог mono.

Статьи хранятся как MDX-файлы в этой папке. Каждый файл — одна статья.

## Имя файла

Имя файла (без расширения) становится slug статьи: `how-much-does-website-cost-tbilisi.mdx` → `/blog/how-much-does-website-cost-tbilisi`.

## Обязательные поля frontmatter

```yaml
---
title: "Заголовок статьи"
description: "Краткое описание для SEO и карточки"
date: "2026-10-01"        # ISO, дата публикации
keywords: ["ключ1", "ключ2"]
status: "active"           # active | archived | draft
author: "mono."            # или имя автора
---
```

## Опциональные поля

- `updated` (ISO) — дата последнего обновления. Сортировка списка идёт по `updated ?? date`.
- `cover` — путь к обложке.
- `lang` — язык статьи: `ru` (по умолчанию) или `en`. Английская статья с `lang: "en"`
  публикуется в `/en/blog` и попадает в sitemap.

## Значения status

- `active` — публикуется, показывается в списке.
- `draft` — скрыта (не публикуется, не в sitemap).
- `archived` — снята с публикации (SEO-агент архивирует устаревшие).

## Добавление статьи

1. Создайте файл `content/blog/<slug>.mdx`.
2. Заполните frontmatter.
3. Напишите текст в формате MDX (поддерживаются h2/h3, списки, код, цитаты).
4. `npm run dev` → проверьте `/blog/<slug>` (или `/en/blog/<slug>` при `lang: "en"`).
5. `npm run typecheck && npm run lint && npm run build`.
