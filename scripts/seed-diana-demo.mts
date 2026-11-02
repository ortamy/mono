/**
 * Сид демо для Дианы (HR-агентство, B2B Lead Gen).
 *
 *   npm run seed:diana-demo
 *
 * Что делает:
 *   1. заводит аккаунт `diana@demo.com` (пароль ниже) с `dashboard_tier = 'mid'`,
 *      чтобы кабинет открылся в Mid-Market-режиме с вкладкой «Одобрения»;
 *   2. находит клиентского агента `client-hr-hunter` (в файловом режиме его
 *      досыпает `SEED_AGENTS`, на проде — миграция `068`; если строки в Supabase
 *      ещё нет, скрипт создаёт её сам, чтобы демо не зависело от ручного
 *      применения миграции);
 *   3. кладёт три черновика в `action_queue` от лица агента: payload — это
 *      настоящая `OutreachBattleCard` (Pain, Angle, Draft) по вымышленным
 *      HR-агентствам, поэтому кабинет рисует карточки без отдельного формата.
 *
 * Без Supabase данные лягут в файловый стор (`data/accounts.json`,
 * `data/action-queue.json`), поэтому демо работает на чистой локальной машине.
 * Скрипт идемпотентный: повторный запуск не плодит аккаунт, агента и черновики
 * (дедупликация по `dedupeKey`).
 *
 * Ничего не отправляется: черновики лежат в статусе `pending` и ждут решения
 * человека. В payload стоит `seed: 'demo'`, поэтому и кнопка «Одобрить» в демо
 * не делает побочных эффектов: `executeAction` только фиксирует статус
 * `approved`. Если метки нет (старая строка), сид её досыпает при запуске.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DEMO_EMAIL = 'diana@demo.com';
/**
 * Пароли-кандидаты. Первый — актуальный для этого сида; второй остался от
 * первой версии демо: аккаунт в Supabase уже создан с ним, и сид обязан
 * работать идемпотентно на обеих машинах, а не падать с 409. Печатаем тот,
 * который реально подошёл.
 */
const DEMO_PASSWORDS = ['diana-demo-123', 'hr-demo-pass-123'];
/** Название компании в шапке кабинета: вымышленное HR-агентство. */
const DEMO_COMPANY = 'HR Studio';
const AGENT_SLUG = 'client-hr-hunter';
/**
 * Тексты роли обязаны совпадать с `SEED_AGENTS` (`lib/agents/store.ts`) и
 * миграцией `068`: карточка агента в кабинете и строка в базе не должны
 * расходиться. Дрейф ловят тесты агентов.
 */
const AGENT_NAME = 'HR Lead Hunter';
const AGENT_DESCRIPTION =
  'Ищет HR-агентства и нанимающих менеджеров, готовит первые сообщения по боли на карьерной странице и передаёт черновик на одобрение.';

/**
 * Читаем `.env.local` до динамических импортов: `scripts/*.mts` запускается
 * отдельным tsx-процессом, Next-овский загрузчик env здесь не участвует, а
 * `lib/store/supabase.ts` читает переменные на уровне модуля.
 */
function loadEnvFile(file: string): void {
  if (!existsSync(file)) return;
  const content = readFileSync(file, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    let value = rawValue.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile(join(process.cwd(), '.env.local'));

const { AccountError, loginAccount, registerAccount, setDashboardTier } = await import(
  '../lib/accounts/server.ts'
);
const { parseActionPayload } = await import('../lib/agents/action-types.ts');
const store = await import('../lib/agents/store.ts');
const { serviceClient, storageMode } = await import('../lib/store/supabase.ts');

type OutreachBattleCard = import('../lib/agents/action-types.ts').OutreachBattleCard;

interface SeedDraft {
  dedupeKey: string;
  card: OutreachBattleCard;
}

/**
 * Три вымышленных HR-агентства. Боль — найм: мобильная карьерная страница теряет
 * разработчиков, у агентства не хватает сорсеров, заказчику нужна bilingual-команда
 * под новый контракт. Angel и Draft продают услугу Дианы (подбор персонала), а не
 * студию mono.
 *
 * Поля `clinicName`/`city` — имена из `OutreachBattleCard`; в кабинете они
 * показываются как «компания» и «город», слово «clinic» в UI не протекает.
 */
const DRAFTS: SeedDraft[] = [
  {
    dedupeKey: 'diana-demo:techtalent',
    card: {
      clinicName: 'TechTalent',
      city: 'Тбилиси',
      painPoint: 'Careers page is not mobile-friendly: разработчики не доходят до отклика, а на контракт нужно 5 инженеров.',
      revenueLoss: 'Оценка: $2 500–4 000 в неделю — контракт на 5 разработчиков стартует позже.',
      angle:
        'HR Studio закрывает такие роли: мобильная страница вакансий с откликом в один экран и сорсинг-команда под контракт.',
      loyaltyImpact:
        'Заказчик запоминает срыв срока, а не причину, и не возвращается со следующим контрактом.',
      recommendedChannel: 'telegram',
      targetSocials: [
        { kind: 'website', label: 'techtalent.example', href: 'https://techtalent.example' },
        { kind: 'email', label: 'jobs@techtalent.example', href: 'mailto:jobs@techtalent.example' },
      ],
      draftBody:
        'Здравствуйте! Посмотрел карьерную страницу TechTalent: на телефоне фильтры вакансий уезжают за экран, и разработчики не доходят до отклика. Под новый контракт нужно 5 инженеров, а мобильная версия теряет кандидатов. HR Studio закрывает такие роли: собираем страницу вакансий с откликом в один экран и подключаем сорсинг-команду под ваш контракт. Если это не приоритет, просто ответьте «нет» — если интересно, покажу, как выглядел бы шортлист под ваш контракт?',
    },
  },
  {
    dedupeKey: 'diana-demo:hirebridge',
    card: {
      clinicName: 'HireBridge',
      city: 'Тбилиси',
      painPoint: 'Один сорсер на 40+ вакансий: отклики теряются, менеджеры сами ищут кандидатов.',
      revenueLoss: 'Оценка: $2 000–3 500 в неделю — менеджеры закрывают вакансии вместо продаж.',
      angle:
        'Выделяем сорсинг-команду под ваш поток: 20 часов в неделю, оплата только за вышедшего кандидата.',
      loyaltyImpact:
        'Клиенты уходят туда, где шортлист приходит за 48 часов, а не за две недели.',
      recommendedChannel: 'telegram',
      targetSocials: [
        { kind: 'website', label: 'hirebridge.example', href: 'https://hirebridge.example' },
        { kind: 'email', label: 'hello@hirebridge.example', href: 'mailto:hello@hirebridge.example' },
      ],
      draftBody:
        'Здравствуйте! В HireBridge один сорсер закрывает больше 40 вакансий, поэтому менеджеры сами ищут кандидатов вместо продаж. Мы подключаем выделенную сорсинг-команду под ваш поток: 20 часов в неделю, оплата только за вышедшего кандидата. Если сейчас не время — просто ответьте «нет»; если интересно, покажу, как выглядел бы шортлист под две самые горящие вакансии?',
    },
  },
  {
    dedupeKey: 'diana-demo:peopleflow',
    card: {
      clinicName: 'PeopleFlow',
      city: 'Батуми',
      painPoint: 'После нового контракта нужно 12 двуязычных специалистов за три недели — своих людей нет.',
      revenueLoss: 'Оценка: $3 000–5 000 в неделю — контракт стартует позже, растут штрафы за срыв сроков.',
      angle:
        'Собираем шортлист из 12 специалистов за 15 дней: скрининг, языковой тест и замена в течение 90 дней.',
      loyaltyImpact:
        'Заказчик запоминает срыв срока, а не причину, и не возвращается со следующим контрактом.',
      recommendedChannel: 'telegram',
      targetSocials: [
        { kind: 'website', label: 'peopleflow.example', href: 'https://peopleflow.example' },
        { kind: 'email', label: 'team@peopleflow.example', href: 'mailto:team@peopleflow.example' },
      ],
      draftBody:
        'Здравствуйте! После нового контракта PeopleFlow нужно 12 двуязычных специалистов за три недели, а внутреннего потока кандидатов на такой объём нет. HR Studio закрывает такие задачи шортлистом за 15 дней: скрининг, языковой тест и замена в течение 90 дней. Если это не в приоритете, ответьте «нет» — если да, покажу, как будет выглядеть шортлист под ваш контракт?',
    },
  },
];

/**
 * Аккаунт Дианы. Вход пробуем первым: если аккаунт уже создан прошлым запуском,
 * повторная регистрация вернула бы 409. Пароль сверяем по списку кандидатов
 * (см. `DEMO_PASSWORDS`); если не подошёл ни один — просим убрать запись, а не
 * перезаписываем её молча.
 */
async function ensureAccount(): Promise<{
  account: import('../lib/accounts/types.ts').Account;
  password: string;
}> {
  for (const password of DEMO_PASSWORDS) {
    try {
      const { account } = await loginAccount(DEMO_EMAIL, password);
      return { account, password };
    } catch (error) {
      if (!(error instanceof AccountError) || error.status !== 401) throw error;
    }
  }

  const password = DEMO_PASSWORDS[0];
  try {
    const { account } = await registerAccount({
      email: DEMO_EMAIL,
      password,
      clinicName: DEMO_COMPANY,
    });
    return { account, password };
  } catch (error) {
    if (error instanceof AccountError && error.status === 409) {
      throw new Error(
        `Аккаунт ${DEMO_EMAIL} уже существует с другим паролем. ` +
          'Удалите его из data/accounts.json (файловый режим) или из таблицы accounts и запустите сид заново.',
      );
    }
    throw error;
  }
}

/**
 * Первая версия демо успела положить три черновика с ключами `hr-demo:*` и
 * текстом про сайты и SEO (услуга студии, а не подбор персонала). Обновлять
 * payload в `action_queue` нечем — сид помечает такие строки отклонёнными,
 * чтобы в кабинете не осталось двух версий одной и той же карточки.
 */
const LEGACY_DEDUPE_KEYS = ['hr-demo:techtalent', 'hr-demo:hirebridge', 'hr-demo:peopleflow'];

async function retireLegacyDrafts(accountId: string): Promise<number> {
  let retired = 0;
  for (const key of LEGACY_DEDUPE_KEYS) {
    const legacy = await store.findActionDraftByDedupe(key);
    if (!legacy || legacy.accountId !== accountId || legacy.status !== 'pending') continue;
    await store.updateActionDraft(legacy.id, { status: 'rejected', error: null });
    retired += 1;
  }
  return retired;
}

/**
 * Агент-автор черновиков. В файловом режиме `listAgents()` досыпает
 * `SEED_AGENTS`, в Supabase строка приходит из миграции `068`. Если миграцию
 * ещё не применили (локальная база, свежий проект), создаём строку сами: демо
 * не должно падать из-за забытого SQL-файла, а поля совпадают с сидом.
 */
async function ensureAgent() {
  const find = async () => {
    const agents = await store.listAgents({ category: 'client' });
    return agents.find((row) => row.slug === AGENT_SLUG) ?? null;
  };

  const existing = await find();
  if (existing) return existing;

  if ((await storageMode()) !== 'supabase') {
    throw new Error(
      `Агент ${AGENT_SLUG} не найден. В файловом режиме проверьте SEED_AGENTS в lib/agents/store.ts.`,
    );
  }

  const client = serviceClient();
  if (!client) throw new Error('Supabase-клиент не сконфигурирован');

  const { data, error } = await client
    .from('agents')
    .upsert(
      {
        slug: AGENT_SLUG,
        name: AGENT_NAME,
        description: AGENT_DESCRIPTION,
        status: 'idle',
        priority: 'on-demand',
        frequency: 'As needed',
        agent_type: 'worker',
        category: 'client',
      },
      { onConflict: 'slug' },
    )
    .select('id')
    .single();
  if (error) throw new Error(`agents upsert failed: ${error.message}`);
  if (!data?.id) throw new Error('agents upsert вернул пустую строку');

  const created = await find();
  if (!created) throw new Error(`Агент ${AGENT_SLUG} создан, но не читается списком`);
  return created;
}

async function main() {
  const mode = await storageMode();
  const { account, password } = await ensureAccount();
  const tiered = await setDashboardTier(account.id, 'mid');

  if (tiered.dashboardTier !== 'mid') {
    throw new Error(`Не удалось выставить dashboard_tier = mid (получили ${tiered.dashboardTier})`);
  }

  const agent = await ensureAgent();
  const retired = await retireLegacyDrafts(account.id);

  let created = 0;
  let skipped = 0;
  let marked = 0;

  for (const draft of DRAFTS) {
    const existing = await store.findActionDraftByDedupe(draft.dedupeKey);
    if (existing) {
      skipped += 1;
      // Старые строки созданы до появления метки: без неё «Одобрить» отправило
      // бы настоящее сообщение. Досыпаем метку и пересохраняем payload целиком.
      if ((existing.payload as { seed?: string }).seed !== 'demo') {
        const payload = parseActionPayload(existing.actionType, {
          ...existing.payload,
          seed: 'demo',
        });
        if (!payload.ok) throw new Error(`${draft.card.clinicName}: ${payload.error}`);
        await store.updateActionDraft(existing.id, { payload: payload.payload });
        marked += 1;
      }
      continue;
    }

    const payload = parseActionPayload('send_telegram', {
      kind: 'send_telegram',
      // В Telegram уходит только текст; карточка — контекст для одобрения.
      text: draft.card.draftBody,
      battleCard: draft.card,
      // Демо-сид: одобрение не отправляет сообщение (см. executeAction).
      seed: 'demo',
    });
    if (!payload.ok) {
      throw new Error(`${draft.card.clinicName}: ${payload.error}`);
    }

    await store.createActionDraft({
      agentId: agent.id,
      accountId: account.id,
      actionType: 'send_telegram',
      payload: payload.payload,
      dedupeKey: draft.dedupeKey,
    });
    created += 1;
  }

  const pending = await store.listActionDrafts({
    accountId: account.id,
    status: 'pending',
    limit: 100,
  });

  console.log(`Storage: ${mode}`);
  console.log(`Account: ${DEMO_EMAIL} (tier ${tiered.dashboardTier}, plan ${tiered.plan})`);
  console.log(`Agent:   ${agent.name} (${agent.slug})`);
  console.log(`Drafts:  +${created} создано, ${skipped} уже было; pending для аккаунта: ${pending.length}`);
  if (marked > 0) console.log(`Seed:    ${marked} старых черновиков помечены seed=demo`);
  if (retired > 0) console.log(`Legacy:  ${retired} черновиков первой версии помечены rejected`);
  console.log(`Login:   ${DEMO_EMAIL} / ${password}`);
}

main().catch((error) => {
  console.error('\nDIANA DEMO SEED FAILED:', error instanceof Error ? error.message : error);
  process.exit(1);
});
