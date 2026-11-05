   ─────────────────────────────────────────────────────────────────────────────
   048: LinkedIn Ghostwriter — контент под три сегмента.
  
   Зачем: роль писала один тип поста «про боли CTO и CEO» и всегда вела на
   общую страницу /agentic. Новый промпт закрепляет три бизнес сегмента с
   отдельными хуками, тоном и CTA ссылкой:
     • SMB (клиники и локальный бизнес)            → getmono.site/solutions
     • Mid Market (агентства, сети, отели)         → getmono.site/agent os
     • Enterprise (корпорации)                     → getmono.site/enterprise
   Плюс два глобальных правила: заголовок — ровно одно предложение, generic
   ссылки вроде /agentic запрещены.
  
   Почему миграция, а не только сид в lib/agents/store.ts: SEED_TASKS работает
   лишь в файловом fallback. На проде агент и его задача лежат в public.agents
   / public.tasks (029), поэтому инструкцию в JSONB нужно обновить отдельно.
  
   Только UPDATE, без INSERT: 029 уже создала и агента, и задачу. Новую задачу
   не добавляем и удалённую вручную не воскрешаем — это поведение совпадает с
   файловым стором (seedFileTasks не возвращает удалённые задачи).
  
   Скрипт идемпотентный: повторный запуск не создаёт дублей и не меняет
   результат.
   ─────────────────────────────────────────────────────────────────────────────

   ── 1. Описание роли ─────────────────────────────────────────────────────────
  
   Описание уходит в system блок executive промпта как «Роль», а инструкция —
   в user блок как TASK_INSTRUCTION. Старый текст про «боли CTO и CEO» заменяем
   на три сегмента, иначе роль и инструкция противоречили бы друг другу.

update public.agents
set description = 'Пишет посты для LinkedIn под три сегмента: SMB (клиники и локальный бизнес), mid market (агентства, сети, отели) и enterprise. У каждого сегмента свой хук, тон и CTA ссылка.'
where slug = 'linkedin scribe';

   ── 2. Задача по умолчанию: новый промпт роли ────────────────────────────────
  
   Тип `manual`, как у остальных ролей: отдельного обработчика нет, поэтому
   config >>'instruction' — это и есть «системный промпт». Имя задачи не
   меняем: это по прежнему пост про безопасность ИИ, просто теперь он выбирает
   один из трёх сегментов. Долларовая кавычка обходит конфликт со знаками `$`
   и кавычками внутри промпта.
  
   jsonb_set, а не jsonb_build_object: сохраняем любые будущие ключи config.

update public.tasks t
set config = jsonb_set(
  coalesce(t.config, '{}'::jsonb),
  '{instruction}',
  to_jsonb($prompt$You are the LinkedIn Ghostwriter for mono. Your goal is to generate posts that target 3 distinct business segments.
For every generation request, you must cycle through or specifically target one of the three:

1. SMB (Small Business / Local Clinics)
     Hook: Time saving, missing fewer patients, low cost ($200 pilot).
     Tone: Simple, practical, no heavy tech jargon.
     CTA Link: getmono.site/solutions

2. Mid Market (Agencies, Multi location, Hotels)
     Hook: Replacing fragmented SaaS, Agent OS, Human in the Loop (HITL), deterministic code.
     Tone: Professional, ROI focused, architectural.
     CTA Link: getmono.site/agent os

3. Enterprise (Corps)
     Hook: Strict security, RLS, prompt injection protection, custom architecture.
     Tone: Authoritative, compliance focused, risk averse.
     CTA Link: getmono.site/enterprise

GLOBAL RULES:
  The headline MUST be exactly ONE sentence.
  Never use generic links (like /agentic). Always use the segment specific links above.$prompt$)
)
from public.agents a
where a.id = t.agent_id
  and a.slug = 'linkedin scribe'
  and t.name = 'Сгенерировать пост про безопасность ИИ';

   ── 3. Самозапись в журнал (соглашение из 042) ───────────────────────────────

insert into public.applied_migrations (version, name)
values ('048', '048_linkedin_3tier_content_strategy')
on conflict (version) do nothing;

   Проверка после выполнения:
     select slug, name, description from public.agents
     where slug = 'linkedin scribe';
  
     select a.slug, t.name, t.config >>'instruction' as instruction
     from public.tasks t
     join public.agents a on a.id = t.agent_id
     where a.slug = 'linkedin scribe';
  
     select version, name from public.applied_migrations where version = '048';
