-- ────────────────────────────────────────────────────────────────────────────
-- 069: уровень интеллекта агентов — Standard / Mindful / Super Smart.
--
-- Зачем отдельная колонка, а не вывод из `plan`/`dashboard_tier`: тариф — это
-- биллинг, сегмент — это опыт кабинета, а уровень — глубина анализа. Ровно та же
-- причина, по которой в 054 появился `dashboard_tier`: смешивать продуктовую
-- настройку с оплатой значит менять одно при правке другого. SMB-клиент должен
-- уметь купить Mindful-аддон, не переезжая в Mid-кабинет.
--
-- Почему nullable, а не `not null default 'standard'`: пустое значение означает
-- «вывести из сегмента» (lib/accounts/types.ts, intelligenceLevelOf). Так
-- миграция безопасна для работающих баз: старые строки не переписываются, а
-- дефолт совпадает с прежним поведением — SMB получает Standard, кабинеты
-- Mid/Enterprise — более глубокий уровень.
--
-- Срок действия намеренно не заводим: Phase A выдаёт уровень вручную и
-- бессрочно. Колонка `intelligence_expires_at` была бы обещанием биллинга,
-- которого в Phase A нет (нет SKU, нет продления, нет письма об истечении).
--
-- Скрипт идемпотентный: повторный запуск не меняет данные и не падает.
-- ────────────────────────────────────────────────────────────────────────────

alter table public.accounts
  add column if not exists intelligence_level text;

-- Ограничение пересоздаём, чтобы повторный запуск не падал на
-- «constraint already exists» и чтобы список значений был в одном месте.
alter table public.accounts drop constraint if exists accounts_intelligence_level_check;
alter table public.accounts
  add constraint accounts_intelligence_level_check
  check (
    intelligence_level is null
    or intelligence_level in ('standard', 'mindful', 'super-smart')
  );

comment on column public.accounts.intelligence_level is
  'Глубина анализа агентов: standard | mindful | super-smart. NULL — вывести из dashboard_tier (enterprise → super-smart, mid → mindful, остальное → standard).';

-- Выборка «кто на каком уровне» редкая, но фильтр админки по уровню появляется
-- сразу; частичный индекс по непустым значениям дешёвый.
create index if not exists accounts_intelligence_level_idx
  on public.accounts (intelligence_level)
  where intelligence_level is not null;

-- Самозапись в журнал миграций (соглашение 042).
insert into public.applied_migrations (version, name)
values ('069', '069_agent_intelligence')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select intelligence_level, count(*) from public.accounts group by 1 order by 1;
--   select column_name from information_schema.columns
--   where table_schema = 'public' and table_name = 'accounts'
--     and column_name = 'intelligence_level';
