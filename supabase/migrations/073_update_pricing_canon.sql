-- ─────────────────────────────────────────────────────────────────────────────
-- 073: цены SMB в уже применённых промптах и задачах агентов.
--
-- Зачем: 052/053/057/058/062 создали строки с ценами, но правка самих файлов
-- миграций не обновляет уже применённую базу. Этот файл чинит данные, а не
-- схему: SMB-подписка выросла с $100/mo до $300/mo (setup остаётся $1,000).
-- Партнёрская выплата считается как 20% подписки, поэтому выросла с $20/mo
-- до $60/mo.
--
-- Что обновляется:
--   • public.promptbooks.content — карточки «Social Media Strategy — 3 сегмента»
--     и «Marketing Matrix» (052/057/058);
--   • public.tasks.config->>'instruction' — задачи marketing-strategist (053)
--     и revenue-scout (062).
--
-- Что намеренно НЕ обновляется:
--   • public.agent_runs / public.task_runs — это история запусков, её не
--     переписываем: старый отчёт должен остаться старым отчётом;
--   • public.promptbook_files — документы, загруженные человеком, а не сид;
--   • публичные страницы и docs — они живут в коде, а не в базе.
--
-- Идемпотентность: каждая замена идёт только в строках, где ещё есть старый
-- токен. Повторный прогон не находит старых строк и не меняет данные.
--
-- Почему не replace('$100', '$300/mo'): '$100,000' (Enterprise) содержит
-- '$100', и такой replace испортил бы цену Enterprise. '$200' — это хук, а не
-- цена, но он содержит '$20'. Поэтому заменяются только точные токены
-- с периодом, а не голые числа.
--
-- replacements: $100/mo=>$300/mo; $100/мес=>$300/мес; $20/mo=>$60/mo; $20/мес=>$60/мес
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Промптбуки ───────────────────────────────────────────────────────────
--
-- content — обычный text: replace() меняет все вхождения токена. Строки без
-- старого токена WHERE не пропускает, поэтому уже обновлённая карточка
-- остаётся нетронутой (updated_at не дёргается повторно).

update public.promptbooks
set content = replace(
                replace(
                  replace(
                    replace(content, '$100/mo', '$300/mo'),
                    '$100/мес', '$300/мес'
                  ),
                  '$20/mo', '$60/mo'
                ),
                '$20/мес', '$60/мес'
              )
where strpos(content, '$100/mo') > 0
   or strpos(content, '$100/мес') > 0
   or strpos(content, '$20/mo') > 0
   or strpos(content, '$20/мес') > 0;

-- ── 2. Задачи агентов ───────────────────────────────────────────────────────
--
-- config — jsonb, инструкция лежит в config->>'instruction'. Меняем только её,
-- чтобы не задеть остальные поля задачи. Проверки jsonb_typeof защищают от
-- задач без инструкции и от config, который вдруг не объект.

update public.tasks
set config = jsonb_set(
               config,
               '{instruction}',
               to_jsonb(
                 replace(
                   replace(
                     replace(
                       replace(config->>'instruction', '$100/mo', '$300/mo'),
                       '$100/мес', '$300/мес'
                     ),
                     '$20/mo', '$60/mo'
                   ),
                   '$20/мес', '$60/мес'
                 )
               )
             )
where jsonb_typeof(config) = 'object'
  and jsonb_typeof(config->'instruction') = 'string'
  and (
    strpos(config->>'instruction', '$100/mo') > 0
    or strpos(config->>'instruction', '$100/мес') > 0
    or strpos(config->>'instruction', '$20/mo') > 0
    or strpos(config->>'instruction', '$20/мес') > 0
  );

-- ── 3. Самозапись ───────────────────────────────────────────────────────────
--
-- Соглашение 042: каждая миграция дописывает себя в журнал. Повторный прогон
-- безопасен: on conflict (version) do nothing.

insert into public.applied_migrations (version, name)
values ('073', '073_update_pricing_canon')
on conflict (version) do nothing;

commit;

-- Проверка после выполнения:
--
--   select version, name from public.applied_migrations where version = '073';
--
--   select title, strpos(content, '$100/mo') as old_price
--   from public.promptbooks
--   where strpos(content, '$100/mo') > 0
--      or strpos(content, '$100/мес') > 0;
--   -- ожидаем: 0 строк
--
--   select a.slug, t.name, (t.config->>'instruction') like '%$100/mo%' as has_old
--   from public.tasks t join public.agents a on a.id = t.agent_id
--   where (t.config->>'instruction') like '%$100/mo%'
--      or (t.config->>'instruction') like '%$100/мес%';
--   -- ожидаем: 0 строк
