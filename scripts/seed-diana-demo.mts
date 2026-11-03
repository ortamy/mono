/**
 * Сид демо для Дианы (HR-агентство, B2B Lead Gen).
 *
 *   npm run seed:diana-demo
 *
 * Что делает:
 *   1. заводит аккаунт `diana@demo.com` (пароль ниже) с `dashboard_tier = 'mid'`,
 *      чтобы кабинет открылся в Mid-Market-режиме с вкладкой «Одобрения»;
 *   2. находит три клиентские роли HR-вертикали: `client-hr-hunter`,
 *      `client-aeo-auditor` и `client-concierge` (в файловом режиме их досыпает
 *      `SEED_AGENTS`, на проде — миграции `068`/`070`; если строк в Supabase ещё
 *      нет, скрипт создаёт их сам, чтобы демо не зависело от ручного применения
 *      миграции). Кабинет покажет ровно эти три роли, клиника — ни одной;
 *   3. кладёт три черновика в `action_queue` от лица HR-охотника: payload — это
 *      настоящая `OutreachBattleCard` (Pain, Angle, Draft) по вымышленным
 *      HR-агентствам, поэтому кабинет рисует карточки без отдельного формата;
 *   4. заполняет базу знаний и оформление виджета голосом HR-агентства: без
 *      этого карточка готовности показывает 0 %, а консьерж молчит о ценах;
 *   5. переводит аккаунт на тариф «Рост» и срок подписки — бесплатный тариф в
 *      «Настройках» выдаёт только что зарегистрированный кабинет;
 *   6. помечает четыре действия исполненными за последние 30 дней, чтобы на
 *      «Обзоре» не стоял ноль в «Действий выполнено»;
 *   7. поднимает HR-агента в статус «в работе» (только Supabase).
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

/**
 * Пароли-кандидаты. Первый — актуальный для этого сида; второй остался от
 * первой версии демо: аккаунт в Supabase уже создан с ним, и сид обязан
 * работать идемпотентно на обеих машинах, а не падать с 409. Печатаем тот,
 * который реально подошёл.
 */
const DEMO_PASSWORDS = ['diana-demo-123', 'hr-demo-pass-123'];

/**
 * Три клиентские роли HR-вертикали: ровно их кабинет Дианы показывает во
 * вкладке «Агенты» (`CLIENT_AGENT_SLUGS.hr` в `lib/dashboard-scope.ts`), а
 * клиника не видит ни одной.
 *
 * Тексты роли обязаны совпадать с `SEED_AGENTS` (`lib/agents/store.ts`), ролью
 * `lib/agents/prompts/*` и миграциями `068`/`070`/`075`: карточка агента в
 * кабинете и строка в базе не должны расходиться. Дрейф ловят тесты агентов.
 */
interface ClientRole {
  slug: string;
  name: string;
  description: string;
  priority: string;
  frequency: string;
}

const CLIENT_ROLES: readonly ClientRole[] = [
  {
    slug: 'client-hr-hunter',
    name: 'HR Lead Hunter',
    description:
      'HR Lead Hunter для клиента: по профилю бизнеса и базе знаний находит компании-цели и готовит первые сообщения. Работает только с данными выбранного клиента; ничего не отправляет и не пишет в очередь действий.',
    priority: 'on-demand',
    frequency: 'As needed',
  },
  {
    slug: 'client-aeo-auditor',
    name: 'AEO-аудитор',
    description:
      'AEO-аудитор сайта клиента: проверяет structured data, llms.txt, robots.txt для AI-краулеров, sitemap, FAQ и сущности. Ничего не меняет, не вызывает ChatGPT/Perplexity и не обещает цитирования.',
    priority: 'routine',
    frequency: 'Weekly',
  },
  {
    slug: 'client-concierge',
    name: 'Консьерж',
    description:
      'Отвечает посетителям, которых привёл AI-поиск: уточняет запрос, записывает на приём и передаёт заявку администратору.',
    priority: 'critical',
    frequency: 'Daily',
  },
];

/**
 * Автор демо-черновиков — HR-охотник. Боевые карточки и статус «в работе»
 * привязаны к нему: AEO-аудитор и консьерж карточек не производят, это роли
 * витрины (промпта и задачи у них нет, см. `STUB_AGENT_SLUGS`).
 */
const AUTHOR_SLUG = CLIENT_ROLES[0].slug;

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

/**
 * Личность демо-аккаунта — из `lib/accounts/demo.ts`, а не строкой здесь:
 * тот же email читает `lib/dashboard-scope.ts`, который решает, что кабинет
 * покажет (только HR-агента и без «Результатов»). Продублированные строки
 * разъехались бы молча: сид завёл бы один аккаунт, а витрина ждала бы другой.
 */
const {
  HR_DEMO_COMPANY: DEMO_COMPANY,
  HR_DEMO_EMAIL: DEMO_EMAIL,
  HR_DEMO_KNOWLEDGE,
  HR_DEMO_QUICK_REPLIES,
  HR_DEMO_WELCOME,
} = await import('../lib/accounts/demo.ts');
const { AccountError, loginAccount, registerAccount, setDashboardTier, updateAccount, updateAccountPlan } =
  await import('../lib/accounts/server.ts');
const { parseActionPayload } = await import('../lib/agents/action-types.ts');
const store = await import('../lib/agents/store.ts');
const { analyzeKnowledge, parseKnowledge } = await import('../lib/knowledge-health.ts');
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
 * Уже исполненные действия за последние 30 дней.
 *
 * Нужны только ради счётчика «Действий выполнено» на «Обзоре»: кабинет считает
 * `approved` с `executedAt` в окне, а очередь одобрений показывает лишь
 * `pending`, поэтому эти строки не мешают трём карточкам ждать решения. Метка
 * `seed: 'demo'` та же, что у pending: повторное одобрение ничего не отправит.
 */
interface SeedExecutedDraft {
  dedupeKey: string;
  daysAgo: number;
  text: string;
}

const EXECUTED_DRAFTS: SeedExecutedDraft[] = [
  {
    dedupeKey: 'diana-demo:done:nordwind',
    daysAgo: 3,
    text: 'Написал в Nordwind Logistics: три диспетчера в Берлине, шортлист за 10 рабочих дней.',
  },
  {
    dedupeKey: 'diana-demo:done:lumen',
    daysAgo: 7,
    text: 'Lumen Health — отправил двуязычный шортлист на ресепшн, ждём слоты под интервью.',
  },
  {
    dedupeKey: 'diana-demo:done:craftline',
    daysAgo: 12,
    text: 'Craftline Studio: предложил одного рекрутера на четыре дизайн-роли, ушло в работу.',
  },
  {
    dedupeKey: 'diana-demo:done:meridian',
    daysAgo: 21,
    text: 'Meridian Bank — калибровочный скоркард по 12 специалистам поддержки согласован.',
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
 * Профиль кабинета: база знаний и оформление виджета одним `updateAccount`.
 *
 * Без этого запуск сида оставлял «Базу знаний» на 0 %: черновики и агент жили,
 * а консьерж не знал ни услуг, ни цен. Текст — тот же, что читает кабинет
 * (`lib/knowledge-health.ts`), поэтому оценку проверяем до записи: сид обязан
 * падать громко, если разделы перестали распознаваться, а не отдавать демо с
 * 69 %.
 */
async function applyDemoProfile(accountId: string): Promise<number> {
  const planned = analyzeKnowledge(parseKnowledge(HR_DEMO_KNOWLEDGE));
  if (planned.score !== 100) {
    throw new Error(
      `База знаний HR-демо даёт ${planned.score} % вместо 100 % — проверьте заголовки разделов.`,
    );
  }

  const updated = await updateAccount(accountId, {
    knowledge: HR_DEMO_KNOWLEDGE,
    widget: {
      welcomeMessage: HR_DEMO_WELCOME,
      quickReplies: [...HR_DEMO_QUICK_REPLIES],
      lang: 'ru',
    },
  });

  return analyzeKnowledge(parseKnowledge(updated.knowledge)).score;
}

/**
 * Тариф «Рост» и срок подписки.
 *
 * Бесплатный тариф в «Настройках» выдаёт кабинет, зарегистрированный минуту
 * назад, а демо показывает агентство с историей. Срок ставим на 90 дней вперёд:
 * без него `planPhaseOf` считает подписку бессрочной, а просроченная выглядит
 * в админке как «expired». Демо-аккаунт не попадает в MRR благодаря
 * `isDemoCabinetAccount` (lib/accounts/demo.ts).
 */
async function applyDemoPlan(accountId: string): Promise<string> {
  const now = Date.now();
  const plan = await updateAccountPlan(accountId, 'growth', {
    startedAt: new Date(now - 45 * 24 * 60 * 60 * 1000).toISOString(),
    expiresAt: new Date(now + 90 * 24 * 60 * 60 * 1000).toISOString(),
  });
  return plan.plan;
}

/**
 * Счётчик «Действий выполнено за 30 дней».
 *
 * Кабинет считает `approved` с `executedAt` внутри окна, а очередь одобрений
 * отдаёт только `pending`, поэтому исполненные строки не мешают живым карточкам.
 * Идемпотентность — по `dedupeKey`, как у pending-черновиков.
 */
async function seedExecutedDrafts(
  agentId: string,
  accountId: string,
): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;

  for (const item of EXECUTED_DRAFTS) {
    const existing = await store.findActionDraftByDedupe(item.dedupeKey);
    if (existing) {
      skipped += 1;
      continue;
    }

    const payload = parseActionPayload('send_telegram', {
      kind: 'send_telegram',
      text: item.text,
      seed: 'demo',
    });
    if (!payload.ok) throw new Error(`${item.dedupeKey}: ${payload.error}`);

    const draft = await store.createActionDraft({
      agentId,
      accountId,
      actionType: 'send_telegram',
      payload: payload.payload,
      dedupeKey: item.dedupeKey,
    });

    await store.updateActionDraft(draft.id, {
      status: 'approved',
      error: null,
      executedAt: new Date(Date.now() - item.daysAgo * 24 * 60 * 60 * 1000).toISOString(),
    });
    created += 1;
  }

  return { created, skipped };
}

/**
 * Статус «в работе» на карточке HR-охотника — автора черновиков.
 *
 * В файловом режиме ростера нет записи, которую можно обновить: статусы берутся
 * из `SEED_AGENTS`, поэтому там шаг молча пропускается. В Supabase строка есть
 * (миграция 068 или upsert выше) — правим только её статус, не трогая остальные
 * поля роли. Две другие клиентские роли остаются `idle`: они роли витрины и
 * ничего не запускают.
 */
async function markAgentRunning(mode: 'supabase' | 'file'): Promise<boolean> {
  if (mode !== 'supabase') return false;

  const client = serviceClient();
  if (!client) return false;

  const { error } = await client.from('agents').update({ status: 'running' }).eq('slug', AUTHOR_SLUG);
  if (error) {
    console.warn('[seed] agent status update failed:', error.message);
    return false;
  }
  return true;
}

/**
 * Клиентские роли HR-вертикали. В файловом режиме `listAgents()` досыпает
 * `SEED_AGENTS`, в Supabase строки приходят из миграций `068` и `070`. Если
 * миграции ещё не применили (локальная база, свежий проект), создаём
 * недостающие строки сами: демо не должно падать из-за забытого SQL-файла, а
 * поля совпадают с сидом.
 *
 * `upsert` именно по недостающим: существующие строки не трогаем, чтобы сид не
 * перетирал ручные правки карточек, — так же ведёт себя `ensureFileAgents`.
 */
async function ensureClientAgents(): Promise<import('../lib/agents/types.ts').Agent[]> {
  const find = async () => {
    const agents = await store.listAgents({ category: 'client' });
    return new Map(agents.map((row) => [row.slug, row]));
  };

  const existing = await find();
  const missing = CLIENT_ROLES.filter((role) => !existing.has(role.slug));
  if (missing.length === 0) {
    return CLIENT_ROLES.map((role) => existing.get(role.slug)!);
  }

  if ((await storageMode()) !== 'supabase') {
    throw new Error(
      `Агенты не найдены: ${missing.map((role) => role.slug).join(', ')}. ` +
        'В файловом режиме проверьте SEED_AGENTS в lib/agents/store.ts.',
    );
  }

  const client = serviceClient();
  if (!client) throw new Error('Supabase-клиент не сконфигурирован');

  const { error } = await client.from('agents').upsert(
    missing.map((role) => ({
      slug: role.slug,
      name: role.name,
      description: role.description,
      status: 'idle',
      priority: role.priority,
      frequency: role.frequency,
      agent_type: 'worker',
      category: 'client',
    })),
    { onConflict: 'slug' },
  );
  if (error) throw new Error(`agents upsert failed: ${error.message}`);

  const created = await find();
  const absent = CLIENT_ROLES.filter((role) => !created.has(role.slug)).map((role) => role.slug);
  if (absent.length > 0) {
    throw new Error(`Агенты созданы, но не читаются списком: ${absent.join(', ')}`);
  }
  return CLIENT_ROLES.map((role) => created.get(role.slug)!);
}

async function main() {
  const mode = await storageMode();
  const { account, password } = await ensureAccount();
  const tiered = await setDashboardTier(account.id, 'mid');

  if (tiered.dashboardTier !== 'mid') {
    throw new Error(`Не удалось выставить dashboard_tier = mid (получили ${tiered.dashboardTier})`);
  }

  // База знаний и оформление — до черновиков: если карточка готовности не
  // собирается до 100 %, лучше упасть сразу, а не оставлять полупустое демо.
  const knowledgeScore = await applyDemoProfile(account.id);
  const plan = await applyDemoPlan(account.id);

  const agents = await ensureClientAgents();
  const agent = agents.find((row) => row.slug === AUTHOR_SLUG) ?? agents[0];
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

  const executed = await seedExecutedDrafts(agent.id, account.id);
  const agentRunning = await markAgentRunning(mode);

  const pending = await store.listActionDrafts({
    accountId: account.id,
    status: 'pending',
    limit: 100,
  });

  console.log(`Storage: ${mode}`);
  console.log(`Account: ${DEMO_EMAIL} (tier ${tiered.dashboardTier}, plan ${plan})`);
  console.log(`Profile: база знаний ${knowledgeScore} %, виджет — HR-голос`);
  console.log(
    `Agents:  ${agents.length} клиентские роли (${agents.map((row) => row.slug).join(', ')})`,
  );
  console.log(`Author:  ${agent.name} (${agent.slug}, ${agentRunning ? 'running' : 'idle'})`);
  console.log(`Drafts:  +${created} создано, ${skipped} уже было; pending для аккаунта: ${pending.length}`);
  console.log(
    `History: +${executed.created} исполнено, ${executed.skipped} уже было (счётчик «Действий выполнено»)`,
  );
  if (marked > 0) console.log(`Seed:    ${marked} старых черновиков помечены seed=demo`);
  if (retired > 0) console.log(`Legacy:  ${retired} черновиков первой версии помечены rejected`);
  console.log(`Login:   ${DEMO_EMAIL} / ${password}`);
}

main().catch((error) => {
  console.error('\nDIANA DEMO SEED FAILED:', error instanceof Error ? error.message : error);
  process.exit(1);
});
