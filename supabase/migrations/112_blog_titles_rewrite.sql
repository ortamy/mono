-- ─────────────────────────────────────────────────────────────────────────────
-- 112: сухие H1 и seo_title в blog_posts — без двоеточий и AI-слопа.
--
-- Зачем: живые заголовки статей писались генератором и продавались через
-- двоеточие («Клиника теряет заявки: 7 мест…», «AI Concierge for SaaS: Beyond
-- the Chatbot»). Продуктовое решение — сухой H1 без двоеточия: одно конкретное
-- утверждение или цифра. Меняется только копирайт заголовка, не сами статьи.
--
-- Что обновляется (16 строк, у которых title или seo_title реально меняется):
--   • RU: klinika-teryayet-zayavki, otel-pryamye-broni, kak-vybrat-ai-chat,
--     saas-kvalifikaciya-lidov, zayavki-nochyu, ai-concierge-price-georgia
--     (у последней title тот же, меняется только seo_title);
--   • EN: missed-calls-dental-clinic-ai-receptionist,
--     ai-concierge-saas-vs-chatbot, direct-bookings-vs-booking-com-hotel-
--     commission-ai, ai-concierge-cost-2026, ai-receptionist-vs-answering-
--     service, ai-concierge-guardrails-clinics-hotels, saas-ai-concierge-roi,
--     ai-chatbot-vs-contact-form-vs-phone, how-to-choose-ai-concierge-vendor,
--     hotel-ai-concierge-upsell.
--
-- Что намеренно НЕ обновляется:
--   • content, slug, status, lang — правка заголовка не перепубликовывает
--     статью и не меняет URL;
--   • how-much-does-website-cost-tbilisi — H1 уже чистый, правки нет;
--   • updated_at вручную не трогаем: триггер update_blog_posts_updated_at
--     сам ставит now() при фактическом изменении строки.
--
-- Идемпотентность: каждый update идёт только если текущие значения отличаются
-- (`is distinct from`). Повторный прогон не находит изменений, не дёргает
-- триггер и не двигает updated_at.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Русские статьи ───────────────────────────────────────────────────────

update public.blog_posts
set title = '7 мест, где клиника теряет пациентов',
    seo_title = '7 мест, где клиника теряет пациентов'
where slug = 'klinika-teryayet-zayavki'
  and (title is distinct from '7 мест, где клиника теряет пациентов'
       or seo_title is distinct from '7 мест, где клиника теряет пациентов');

update public.blog_posts
set title = 'Как вернуть гостей с Booking.com и сэкономить 15%',
    seo_title = 'Как вернуть гостей с Booking.com и сэкономить 15%'
where slug = 'otel-pryamye-broni'
  and (title is distinct from 'Как вернуть гостей с Booking.com и сэкономить 15%'
       or seo_title is distinct from 'Как вернуть гостей с Booking.com и сэкономить 15%');

update public.blog_posts
set title = '12 вопросов подрядчику перед покупкой AI-чата',
    seo_title = '12 вопросов подрядчику перед покупкой AI-чата'
where slug = 'kak-vybrat-ai-chat'
  and (title is distinct from '12 вопросов подрядчику перед покупкой AI-чата'
       or seo_title is distinct from '12 вопросов подрядчику перед покупкой AI-чата');

update public.blog_posts
set title = 'Как AI-консьерж экономит время на квалификации лидов в SaaS',
    seo_title = 'AI-консьерж и квалификация лидов в SaaS'
where slug = 'saas-kvalifikaciya-lidov'
  and (title is distinct from 'Как AI-консьерж экономит время на квалификации лидов в SaaS'
       or seo_title is distinct from 'AI-консьерж и квалификация лидов в SaaS');

update public.blog_posts
set title = 'Как не терять клиентов в нерабочее время',
    seo_title = 'Как не терять клиентов в нерабочее время'
where slug = 'zayavki-nochyu'
  and (title is distinct from 'Как не терять клиентов в нерабочее время'
       or seo_title is distinct from 'Как не терять клиентов в нерабочее время');

-- title не меняется, меняется только seo_title.
update public.blog_posts
set title = 'Сколько стоит AI-консьерж для клиники и отеля в Грузии',
    seo_title = 'Сколько стоит AI-консьерж в Грузии и как он окупается'
where slug = 'ai-concierge-price-georgia'
  and (title is distinct from 'Сколько стоит AI-консьерж для клиники и отеля в Грузии'
       or seo_title is distinct from 'Сколько стоит AI-консьерж в Грузии и как он окупается');

-- ── 2. Английские статьи ────────────────────────────────────────────────────

update public.blog_posts
set title = 'How a Dental Clinic Recovers $10,000 in Missed Calls',
    seo_title = 'How a Dental Clinic Recovers $10,000 in Missed Calls'
where slug = 'missed-calls-dental-clinic-ai-receptionist'
  and (title is distinct from 'How a Dental Clinic Recovers $10,000 in Missed Calls'
       or seo_title is distinct from 'How a Dental Clinic Recovers $10,000 in Missed Calls');

update public.blog_posts
set title = 'Why a SaaS Chatbot Is Not an AI Concierge',
    seo_title = 'Why a SaaS Chatbot Is Not an AI Concierge'
where slug = 'ai-concierge-saas-vs-chatbot'
  and (title is distinct from 'Why a SaaS Chatbot Is Not an AI Concierge'
       or seo_title is distinct from 'Why a SaaS Chatbot Is Not an AI Concierge');

update public.blog_posts
set title = 'How Hotels Cut Booking.com Commissions with Direct Bookings',
    seo_title = 'How Hotels Cut Booking.com Commissions with Direct Bookings'
where slug = 'direct-bookings-vs-booking-com-hotel-commission-ai'
  and (title is distinct from 'How Hotels Cut Booking.com Commissions with Direct Bookings'
       or seo_title is distinct from 'How Hotels Cut Booking.com Commissions with Direct Bookings');

-- title 62 символа — это H1, он не ограничен; seo_title урезан до 60.
update public.blog_posts
set title = 'What an AI Concierge Costs in 2026 for Clinics, Hotels and SaaS',
    seo_title = 'What an AI Concierge Costs in 2026 for Clinics and Hotels'
where slug = 'ai-concierge-cost-2026'
  and (title is distinct from 'What an AI Concierge Costs in 2026 for Clinics, Hotels and SaaS'
       or seo_title is distinct from 'What an AI Concierge Costs in 2026 for Clinics and Hotels');

update public.blog_posts
set title = 'AI Receptionist vs Answering Service for Booked Appointments',
    seo_title = 'AI Receptionist vs Answering Service for Booked Appointments'
where slug = 'ai-receptionist-vs-answering-service'
  and (title is distinct from 'AI Receptionist vs Answering Service for Booked Appointments'
       or seo_title is distinct from 'AI Receptionist vs Answering Service for Booked Appointments');

update public.blog_posts
set title = 'What an AI Concierge Must Never Say to Patients and Guests',
    seo_title = 'What an AI Concierge Must Never Say to Patients and Guests'
where slug = 'ai-concierge-guardrails-clinics-hotels'
  and (title is distinct from 'What an AI Concierge Must Never Say to Patients and Guests'
       or seo_title is distinct from 'What an AI Concierge Must Never Say to Patients and Guests');

update public.blog_posts
set title = 'AI Concierge ROI for SaaS from MQL to Booked Demo',
    seo_title = 'AI Concierge ROI for SaaS from MQL to Booked Demo'
where slug = 'saas-ai-concierge-roi'
  and (title is distinct from 'AI Concierge ROI for SaaS from MQL to Booked Demo'
       or seo_title is distinct from 'AI Concierge ROI for SaaS from MQL to Booked Demo');

update public.blog_posts
set title = 'AI Chatbot vs Contact Form vs Phone for Capturing Leads',
    seo_title = 'AI Chatbot vs Contact Form vs Phone for Capturing Leads'
where slug = 'ai-chatbot-vs-contact-form-vs-phone'
  and (title is distinct from 'AI Chatbot vs Contact Form vs Phone for Capturing Leads'
       or seo_title is distinct from 'AI Chatbot vs Contact Form vs Phone for Capturing Leads');

update public.blog_posts
set title = 'How to Choose an AI Concierge in 12 Questions',
    seo_title = 'How to Choose an AI Concierge in 12 Questions'
where slug = 'how-to-choose-ai-concierge-vendor'
  and (title is distinct from 'How to Choose an AI Concierge in 12 Questions'
       or seo_title is distinct from 'How to Choose an AI Concierge in 12 Questions');

-- title 66 символов — это H1, он не ограничен; seo_title урезан до 60.
update public.blog_posts
set title = 'Hotel AI Concierge for Guest Questions, Upsells and Direct Bookings',
    seo_title = 'Hotel AI Concierge for Guest Questions and Upsells'
where slug = 'hotel-ai-concierge-upsell'
  and (title is distinct from 'Hotel AI Concierge for Guest Questions, Upsells and Direct Bookings'
       or seo_title is distinct from 'Hotel AI Concierge for Guest Questions and Upsells');

commit;

-- Самозапись в журнал (соглашение 042). Повторный прогон безопасен.
insert into public.applied_migrations (version, name)
values ('112', '112_blog_titles_rewrite')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select version, name from public.applied_migrations where version = '112';
--
--   select slug, title, seo_title
--   from public.blog_posts
--   where slug in (
--     'klinika-teryayet-zayavki', 'otel-pryamye-broni', 'kak-vybrat-ai-chat',
--     'saas-kvalifikaciya-lidov', 'zayavki-nochyu', 'ai-concierge-price-georgia',
--     'missed-calls-dental-clinic-ai-receptionist', 'ai-concierge-saas-vs-chatbot',
--     'direct-bookings-vs-booking-com-hotel-commission-ai', 'ai-concierge-cost-2026',
--     'ai-receptionist-vs-answering-service', 'ai-concierge-guardrails-clinics-hotels',
--     'saas-ai-concierge-roi', 'ai-chatbot-vs-contact-form-vs-phone',
--     'how-to-choose-ai-concierge-vendor', 'hotel-ai-concierge-upsell'
--   )
--   order by slug;
--   -- ожидаем: 16 строк, title без двоеточий, seo_title <= 60 символов
