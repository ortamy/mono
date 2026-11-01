-- ─────────────────────────────────────────────────────────────────────────────
-- Миграция 059: собственный счётчик просмотров страниц сайта.
--
-- Номер 059, а не 058: префикс 058 уже занят миграцией
-- 058_marketing_matrix_promptbook.sql. Два файла с одним номером неразличимы
-- для «Сторожа миграций» (он сверяет числовой префикс), поэтому этот файл
-- намеренно сдвинут на 059.
--
-- Зачем: в админке не хватало верхнего уровня воронки — сколько людей вообще
-- пришло на сайт и откуда. Внешние счётчики (Яндекс.Метрика/Google Analytics)
-- для этого не нужны и нежелательны: их скрипт — сторонняя нагрузка и передача
-- данных наружу. Здесь только первичные факты, которые присылает proxy.ts.
--
-- Почему ровно шесть колонок:
--   • нет jsonb, user-agent, IP и session_id — строка ~90 байт вместе с
--     индексом. 200 просмотров в день ≈ 0.8 МБ в месяц; чистка старше
--     SITE_ANALYTICS_RETENTION_DAYS (180 дней) держит таблицу в пределах ~5 МБ;
--   • source хранится готовым: referrer_host не восстанавливает utm_source
--     (Telegram и LinkedIn обрезают referer), а группировка «топ-5 источников»
--     должна быть обычным group by. Классификация живёт в lib/site-analytics.ts,
--     поэтому переразбивка источников — правка кода, а не миграция;
--   • path — нормализованный путь без query и без хвостового слэша: query
--     отбрасывается намеренно, иначе каждый utm-хвост стал бы отдельной
--     «страницей» и раздул бы таблицу;
--   • device_type — три значения, чтобы показать «с телефона / с компьютера».
--
-- Пишет только сервер (proxy.ts → lib/site-analytics.ts) под service_role:
-- браузер в Supabase не ходит. RLS + явный revoke закрывают случайный
-- anon-доступ, даже если политику когда-нибудь добавят по ошибке.
--
-- Скрипт идемпотентный: повторный запуск ничего не удаляет.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

create table if not exists public.site_analytics (
  id            bigint generated always as identity primary key,
  path          text        not null check (char_length(path) between 1 and 200),
  referrer_host text                 check (referrer_host is null or char_length(referrer_host) <= 100),
  source        text        not null default 'direct'
                            check (source in ('direct', 'google', 'yandex', 'telegram',
                                              'linkedin', 'facebook', 'instagram',
                                              'email', 'other')),
  device_type   text        not null default 'desktop'
                            check (device_type in ('desktop', 'mobile', 'tablet')),
  created_at    timestamptz not null default now()
);

-- Единственный индекс: все чтения — диапазон по created_at (30/60 дней) плюс
-- удаление по сроку хранения. Второй индекс стоил бы времени на каждой
-- вставке и не ускорил бы группировку по source при таком объёме.
create index if not exists site_analytics_created_at_idx
  on public.site_analytics (created_at desc);

alter table public.site_analytics enable row level security;

revoke all on public.site_analytics from anon, authenticated;
grant all on public.site_analytics to service_role;

commit;

-- ── Самозапись в журнал (соглашение из 042) ─────────────────────────────────
--
-- Блок после `commit;`, как в 047, 049, 050 и 057: миграции на проде
-- применяются вручную в SQL Editor, поэтому каждая с 042 сама дописывает свой
-- номер в `applied_migrations` — иначе «Сторож миграций» объявит файл
-- отсутствующим.

insert into public.applied_migrations (version, name)
values ('059', '059_site_analytics')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select version, name from public.applied_migrations where version = '059';
--   select count(*) from public.site_analytics;
--   select source, count(*) from public.site_analytics group by source order by 2 desc;
