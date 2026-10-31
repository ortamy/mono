-- ────────────────────────────────────────────────────────────────────────────
-- 047: Visual Prompt Smith — три бренд-промпта для Midjourney/DALL-E.
--
-- Зачем роль: визуал для блога, Instagram и лендингов нужно генерировать по
-- одному бренд-гайду — белый робот-маскот с усами, жилетом, бабочкой и
-- VR-визором, стиль cyberpunk / UE5, без текста и логотипов и с динамичным
-- действием. Агент отдаёт ровно три промпта с разной композицией и negative
-- prompt.
--
-- Почему миграция, а не только сиды в lib/agents/store.ts: SEED_AGENTS и
-- SEED_TASKS работают лишь в файловом fallback. На проде агент и задача лежат
-- в public.agents / public.tasks (025), и новые строки туда сами не попадут.
--
-- `priority`: в постановке было `medium`, но шкала проекта (миграция 028) —
-- critical / routine / on-demand. `medium` — это плановая, откладываемая
-- работа, то есть `routine`; расширять шкалу и фильтр админки ради одной роли
-- незачем.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни задачу,
-- ни строку журнала.
-- ────────────────────────────────────────────────────────────────────────────

-- ── 1. Агент ─────────────────────────────────────────────────────────────────
--
-- `category` появилась в 041; агент внутренний: он генерирует промпты по
-- бренд-гайду студии, а не по данным клиента, поэтому в кабинете клиента ему
-- делать нечего.

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'visual-prompt-smith',
    'Visual Prompt Smith',
    'Генерирует три промпта для Midjourney/DALL-E по бренд-гайду mono.: маскот-робот, cyberpunk, без текста и логотипов, с динамичным действием.',
    'idle',
    'routine',
    'As needed',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (например, при отладке), миграция всё равно
-- приводит служебные поля к заявленным значениям.
update public.agents
set category = 'internal',
    priority = 'routine',
    frequency = 'As needed',
    agent_type = 'worker'
where slug = 'visual-prompt-smith';

-- ── 2. Задача по умолчанию ───────────────────────────────────────────────────
--
-- Тип `manual`, как у остальных ролей: отдельного обработчика нет, поэтому
-- инструкция в config — это и есть «системный промпт» роли. Executive-раннер
-- (lib/agents/executive.ts) кладёт её в user-блок как TASK_INSTRUCTION, а имя и
-- описание агента — в system-блок. Долларовая кавычка нужна из-за кавычек
-- внутри промпта (`'mono.'`).

insert into public.tasks (name, agent_id, type, schedule, enabled, config, created_by)
select
  seed.name,
  agents.id,
  'manual',
  'manual',
  true,
  jsonb_build_object('instruction', seed.instruction),
  'seed'
from (
  values
    (
      'visual-prompt-smith',
      'Сгенерировать 3 промпта для бренд-визуала',
      $prompt$You are the Lead AI Art Director for 'mono.'. Your goal is to generate 3 distinct image generation prompts (for Midjourney/DALL-E) based on the user's requested topic.

STRICT BRAND RULES:
1. The Mascot: A cute but professional white robot with a black mustache, a black vest, a bowtie, and glowing blue futuristic VR visor glasses.
2. The Style: Cyberpunk, enterprise tech, 3D render, Unreal Engine 5, Octane render, cinematic lighting, neon blue and purple ambient colors, highly detailed, 8k resolution.
3. Constraint 1: Absolutely NO TEXT, NO LETTERS, NO LOGOS in the image.
4. Constraint 2: The image MUST have dynamic action. Use words like "flying", "dissolving into particles", "swirling data", "dynamic motion", "holographic projections".

OUTPUT FORMAT:
Return exactly 3 prompts. Each prompt must have a different composition (e.g., close-up, wide shot, from behind, low angle). Include a negative prompt at the end.$prompt$
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- ── 3. Самозапись в журнал (соглашение из 042) ───────────────────────────────

insert into public.applied_migrations (version, name)
values ('047', '047_visual_prompt_smith_agent')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, category, priority, frequency, agent_type from public.agents
--   where slug = 'visual-prompt-smith';
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'visual-prompt-smith';
--
--   select version, name from public.applied_migrations where version = '047';
