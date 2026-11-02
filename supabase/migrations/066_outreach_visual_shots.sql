-- 066: приватный бакет для скриншотов визуального аудита аутрича.
--
-- Зачем миграция, а не создание бакета руками в дашборде:
--   • деплой на Render не помнит, что кто-то когда-то нажимал кнопку в Supabase.
--     После пересоздания проекта скриншоты молча перестали бы сохраняться:
--     `storage.upload` возвращал бы «bucket not found», а аудит — пустое поле;
--   • приватность — часть контракта. Бакет `public = false`, картинки отдаёт
--     только `/api/admin/outreach/shot/[draftId]/[viewport]` с админской кукой.
--     Публичный бакет означал бы, что скриншоты чужих сайтов вместе с нашими
--     выводами о них лежат по угадываемому URL;
--   • RLS-политики не нужны: приложение ходит service-ключом, а `anon` и
--     `authenticated` доступа к объектам не получают вовсе. Пустая политика
--     безопаснее, чем забытая публичная.
--
-- Чего здесь НЕТ: таблицы. Метаданные скриншота (путь, байты, размеры) живут в
-- `action_queue.payload.battleCard.visualAudit`: аудит неизменяем и живёт ровно
-- столько же, сколько черновик, поэтому отдельная таблица дала бы join на каждом
-- чтении очереди и ничего не добавила.
--
-- Лимит 5 МБ на объект: viewport-скриншот desktop 1440x900 в JPEG q72 — около
-- 110 КБ, mobile 390x844@2x — около 110 КБ. 5 МБ — это запас на «тяжёлую»
-- страницу, а не цель.
--
-- Выполнить один раз в Supabase SQL Editor. Скрипт идемпотентный.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('outreach-shots', 'outreach-shots', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- Если бакет уже создан вручную с другими настройками, выравниваем их: публичный
-- бакет должен стать приватным, иначе вся защита роута обходится прямым URL.
update storage.buckets
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg']
where id = 'outreach-shots';

-- Проверка после применения:
--   select id, public, file_size_limit, allowed_mime_types
--   from storage.buckets where id = 'outreach-shots';
--
--   -- сколько объектов накопилось по проспектам:
--   select split_part(name, '/', 2) as prospect, count(*)
--   from storage.objects
--   where bucket_id = 'outreach-shots'
--   group by 1 order by 2 desc;

-- ── Самозапись в журнал ─────────────────────────────────────────────────────
-- Правило из 042: последний блок каждой миграции дописывает себя в
-- `applied_migrations`, иначе «Сторож миграций» объявит файл отсутствующим на
-- проде сразу после деплоя.
insert into public.applied_migrations (version, name)
values ('066', '066_outreach_visual_shots')
on conflict (version) do nothing;
