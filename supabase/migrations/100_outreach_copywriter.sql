-- ─────────────────────────────────────────────────────────────────────────────
-- 100: Outreach Copywriter — агенент для генерации персонализированных холодных писем
-- ─────────────────────────────────────────────────────────────────────────────
-- 
-- Зачем: агенты, которые генерируют персонализированные холодные письма, должны
-- иметь отдельную категорию и задачу, чтобы:
--   • их можно было отфильтровать в админке;
--   • они не мешали работе других агентов;
--   • их можно было запускать по запросу (on-demand).
-- 
-- Контракт:
--   • slug: outreach-copywriter
--   • name: Outreach Copywriter
--   • category: internal (работает на студию mono.)
--   • agentType: worker (исполнитель)
--   • priority: on-demand (запускается по запросу)
--   • frequency: As needed (не по расписанию)
--   • status: idle (по умолчанию)
--   • task: «Сгенерировать холодное письмо по URL» (manual)
-- 
-- Импотентность: повторный запуск не дублирует агентов и задач.
-- ─────────────────────────────────────────────────────────────────────────────
-- 
-- 1. Добавляем агента (slug = outreach-copywriter) с нужными параметрами.
-- 2. Добавляем задачу по умолчанию.
-- 3. Дописываем запись в журнал applied_migrations.
-- 
-- Скрипт идемпотентный: повторный запуск не создаст дубликаты.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Добавляем агента Outreach Copywriter
INSERT INTO public.agents (slug, name, description, status, priority, frequency, agent_type, category)
VALUES (
  'outreach-copywriter',
  'Outreach Copywriter',
  'Генерирует персонализированные холодные письма на основе AEO-аудита сайта.',
  'idle',
  'on-demand',
  'As needed',
  'worker',
  'internal'
) ON CONFLICT (slug) DO NOTHING;

-- 2. Добавляем задачу по умолчанию
INSERT INTO public.tasks (name, agent_id, type, schedule, enabled, config, created_by)
SELECT
  'Сгенерировать холодное письмо по URL',
  a.id,
  'manual',
  'manual',
  true,
  jsonb_build_object('instruction', 'Ты — основатель B2B SaaS. Напиши короткое (до 150 слов) холодное письмо. Сразу бей в боль: ''ChatGPT рекомендует ваших конкурентов''. В конце — четкий CTA. Не используй воду и клише.'),
  'seed'
FROM public.agents a
WHERE a.slug = 'outreach-copywriter'
  AND NOT EXISTS (
    SELECT 1
    FROM public.tasks t
    WHERE t.agent_id = a.id
      AND t.name = 'Сгенерировать холодное письмо по URL'
  );

-- 3. Добавляем запись в журнал applied_migrations
INSERT INTO public.applied_migrations (version, name)
VALUES ('100', '100_outreach_copywriter')
ON CONFLICT (version) DO NOTHING;