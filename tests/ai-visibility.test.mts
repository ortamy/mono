// Проба видимости в ChatGPT для публичного AEO-сканера.
//
// Почему отдельный файл: это единственная часть публичного скана, которая ходит
// в LLM и тратит деньги. Ошибка здесь стоит двух вещей сразу — неверной цифры
// в клиентском отчёте и сожжённых токенов, поэтому сеть не трогаем вообще:
// генерация и ответы подменяются `fetchImpl`, а проверяются чистые решения —
// разбор ответа, санитайзер запросов, упоминание домена, Share of Voice и кэш.
//
// Контракт `AuditVisibility` живёт в `lib/aeo-audit/types.ts`; UI-обвязка
// проверяется статически (файл и строки), потому что рендер React в этой
// цепочке тестов не поднимается.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { AUDIT_UI } from '../data/ai-audit.ts';
import type { AuditVisibility } from '../lib/aeo-audit/types.ts';
import {
  VISIBILITY_CACHE_MAX,
  clearVisibilityCache,
  readVisibilityCache,
  visibilityCacheKey,
  visibilityCacheTtlMs,
  writeVisibilityCache,
} from '../lib/ai-visibility/cache.ts';
import {
  generateVisibilityQueries,
  parseGeneratedQueries,
  sanitizeQueries,
  type VisibilityIntentInput,
} from '../lib/ai-visibility/intent.ts';
import { extractUrls, hostOf, mentionsSite } from '../lib/ai-visibility/mention.ts';
import { measureVisibility, visibilityEnabled } from '../lib/ai-visibility/probe.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const HOUR_MS = 60 * 60 * 1000;

const INPUT: VisibilityIntentInput = {
  siteHost: 'clinic.ge',
  origin: 'https://clinic.ge',
  title: 'Стоматология в Тбилиси — лечение без боли',
  description: 'Лечим зубы взрослым и детям. Запись онлайн, рассрочка, гарантия.',
  h1: 'Стоматология в Тбилиси',
  headings: ['Услуги', 'Цены', 'Как выбрать имплант?'],
  lang: 'ru',
};

const QUERIES = [
  'лучшая стоматология в Тбилиси',
  'как лечить зубы',
  'сколько стоит имплант',
  'стоматология рядом со мной',
  'отзывы стоматология тбилиси',
];

const EMPTY_ENV = {} as NodeJS.ProcessEnv;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface CapturedBody {
  model?: string;
  messages?: Array<{ role: string; content: string }>;
  temperature?: number;
  max_tokens?: number;
}

function bodyOf(init?: RequestInit): CapturedBody {
  try {
    return JSON.parse(String(init?.body ?? '{}')) as CapturedBody;
  } catch {
    return {};
  }
}

/** Ответ OpenRouter на запрос генерации пяти запросов. */
function generationResponse(queries: readonly string[]): Response {
  return jsonResponse({
    choices: [{ message: { content: JSON.stringify({ queries }) } }],
    usage: { prompt_tokens: 120, completion_tokens: 60, total_tokens: 180 },
  });
}

/** Ответ модели на один поисковый запрос. */
function answerResponse(content: string, citations: string[] = []): Response {
  return jsonResponse({
    choices: [{ message: { content, citations } }],
    usage: { prompt_tokens: 80, completion_tokens: 40, total_tokens: 120 },
  });
}

/* -------------------------------------------------------------------------- */
/* parseGeneratedQueries                                                      */
/* -------------------------------------------------------------------------- */

const jsonObject = parseGeneratedQueries('{"queries":["лучшая стоматология в Тбилиси","как лечить зубы"]}');
check('parse: JSON-объект с queries', jsonObject.length === 2 && jsonObject[0] === 'лучшая стоматология в Тбилиси');

const jsonArray = parseGeneratedQueries('["a b c d e", "f g h i j"]');
check('parse: прямой JSON-массив', jsonArray.length === 2 && jsonArray[1] === 'f g h i j');

const fenced = parseGeneratedQueries('```json\n{"queries":["лучшая стоматология","как лечить зубы"]}\n```');
check('parse: JSON в код-фенсе', fenced.length === 2 && fenced[0] === 'лучшая стоматология');

const withPreamble = parseGeneratedQueries(
  'Вот запросы: {"queries":["лучшая стоматология в Тбилиси","как лечить зубы"]} — готово.',
);
check('parse: JSON внутри пояснения', withPreamble.length === 2 && withPreamble[1] === 'как лечить зубы');

const numbered = parseGeneratedQueries(
  '1. лучшая стоматология в Тбилиси\n2) как лечить зубы\n- сколько стоит имплант',
);
check(
  'parse: нумерованный и маркированный список',
  numbered.length === 3 &&
    numbered[0] === 'лучшая стоматология в Тбилиси' &&
    numbered[2] === 'сколько стоит имплант',
);

check('parse: мусор без структуры — пусто', parseGeneratedQueries('модель не ответила').length === 0);
check('parse: пустая строка — пусто', parseGeneratedQueries('   ').length === 0);
check(
  'parse: объект без queries и массива — пусто',
  parseGeneratedQueries('{"answer":"нет"}').length === 0,
);

/* -------------------------------------------------------------------------- */
/* sanitizeQueries                                                            */
/* -------------------------------------------------------------------------- */

const sanitized = sanitizeQueries(
  [
    '  1. "Лучшая стоматология в Тбилиси"  ',
    'лучшая стоматология в тбилиси',
    'clinic.ge — отзывы',
    'запишите меня на https://clinic.ge',
    'как лечить зубы',
    'сколько стоит имплант',
    'стоматология рядом со мной',
    'отзывы стоматология тбилиси',
    'ещё один запрос сверх лимита',
  ],
  'clinic.ge',
);

check('sanitize: снята нумерация и кавычки', sanitized[0] === 'Лучшая стоматология в Тбилиси');
check('sanitize: дубликаты case-insensitive убраны', sanitized.filter((q) => /тбилиси/i.test(q)).length <= 3);
check('sanitize: запрос с доменом отброшен', !sanitized.some((q) => q.includes('clinic.ge')));
check('sanitize: URL в запросе отброшен', !sanitized.some((q) => q.includes('http')));
check('sanitize: не больше пяти запросов', sanitized.length === 5);

check(
  'sanitize: слишком короткий запрос отброшен',
  sanitizeQueries(['а', '   ', 'как лечить зубы'], 'clinic.ge').length === 1,
);
check(
  'sanitize: перевод строки схлопывается',
  sanitizeQueries(['как\nлечить\tзубы взрослым'], 'clinic.ge')[0] === 'как лечить зубы взрослым',
);
check(
  'sanitize: пустой хост не ломает фильтр',
  sanitizeQueries(['лучшая стоматология в Тбилиси'], '').length === 1,
);

/* -------------------------------------------------------------------------- */
/* mentionsSite / extractUrls / hostOf                                        */
/* -------------------------------------------------------------------------- */

const mentionInput = {
  siteHost: 'clinic.ge',
  title: 'Стоматология в Тбилиси — лечение без боли',
  h1: 'Стоматология в Тбилиси',
};

check(
  'mentions: ссылка на домен в цитатах',
  mentionsSite('рекомендую конкурента', ['https://www.clinic.ge/'], mentionInput) === true,
);
check(
  'mentions: домен в тексте ответа',
  mentionsSite('Смотрите clinic.ge и записывайтесь', [], mentionInput) === true,
);
check(
  'mentions: различимый бренд без ссылки',
  mentionsSite('Лучше всех — Стоматология в Тбилиси', [], mentionInput) === true,
);
check(
  'mentions: «Услуги» не считается брендом',
  mentionsSite('Услуги и цены', [], { siteHost: 'clinic.ge', title: 'Услуги', h1: 'Услуги' }) === false,
);
check('mentions: пустой хост — не упоминание', mentionsSite('clinic.ge', [], { ...mentionInput, siteHost: '' }) === false);
check('mentions: чужая ссылка — не упоминание', mentionsSite('Смотрите dental.ge', [], mentionInput) === false);

check(
  'extractUrls: хвостовая пунктуация срезана',
  extractUrls('Смотрите https://clinic.ge/, потом https://dental.ge.')[0] === 'https://clinic.ge/',
);
check('extractUrls: дубликаты убраны', extractUrls('https://a.ge https://a.ge').length === 1);
check('hostOf: www снимается', hostOf('https://www.Clinic.GE/path') === 'clinic.ge');
check('hostOf: битая строка — пусто', hostOf('не url') === '');

/* -------------------------------------------------------------------------- */
/* visibilityEnabled                                                          */
/* -------------------------------------------------------------------------- */

check('enabled: без ключа выключено', visibilityEnabled(EMPTY_ENV) === false);
check(
  'enabled: с ключом включено по умолчанию',
  visibilityEnabled({ OPENROUTER_API_KEY: 'test' } as NodeJS.ProcessEnv) === true,
);
for (const flag of ['0', 'false', 'no', 'FALSE']) {
  check(
    `enabled: флаг ${flag} выключает`,
    visibilityEnabled({ OPENROUTER_API_KEY: 'test', AEO_VISIBILITY_ENABLED: flag } as NodeJS.ProcessEnv) === false,
  );
}
for (const flag of ['1', 'true', 'yes']) {
  check(
    `enabled: флаг ${flag} не выключает`,
    visibilityEnabled({ OPENROUTER_API_KEY: 'test', AEO_VISIBILITY_ENABLED: flag } as NodeJS.ProcessEnv) === true,
  );
}

/* -------------------------------------------------------------------------- */
/* generateVisibilityQueries                                                  */
/* -------------------------------------------------------------------------- */

let generationCalls = 0;
const noKeyFetch = (async () => {
  generationCalls += 1;
  return generationResponse(QUERIES);
}) as unknown as typeof fetch;

const noKey = await generateVisibilityQueries(INPUT, { fetchImpl: noKeyFetch, env: EMPTY_ENV });
check('generate: без ключа — null', noKey === null);
check('generate: без ключа сеть не трогаем', generationCalls === 0);

const generationBodies: CapturedBody[] = [];
const okFetch = (async (_url: unknown, init?: RequestInit) => {
  generationBodies.push(bodyOf(init));
  return generationResponse(QUERIES);
}) as unknown as typeof fetch;

const generated = await generateVisibilityQueries(INPUT, {
  fetchImpl: okFetch,
  env: { OPENROUTER_API_KEY: 'test', AEO_VISIBILITY_INTENT_MODEL: 'intent-model' } as NodeJS.ProcessEnv,
});
check('generate: пять запросов', generated?.queries.length === 5);
check('generate: модель из env', generated?.model === 'intent-model');
check('generate: ровно один вызов сети', generationBodies.length === 1);
check(
  'generate: данные сайта в user, а не в system',
  (generationBodies[0].messages?.[1]?.content ?? '').includes('<site_data>') &&
    !(generationBodies[0].messages?.[0]?.content ?? '').includes(INPUT.title),
);
check(
  'generate: данные сайта помечены как недоверенные',
  (generationBodies[0].messages?.[1]?.content ?? '').includes('недоверенные данные'),
);
check('generate: температура 0', generationBodies[0].temperature === 0);

const fourFetch = (async () => generationResponse(QUERIES.slice(0, 4))) as unknown as typeof fetch;
check(
  'generate: меньше пяти валидных — null, а не брендовый fallback',
  (await generateVisibilityQueries(INPUT, {
    fetchImpl: fourFetch,
    env: { OPENROUTER_API_KEY: 'test' } as NodeJS.ProcessEnv,
  })) === null,
);

const badFetch = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
check(
  'generate: HTTP 500 — null',
  (await generateVisibilityQueries(INPUT, {
    fetchImpl: badFetch,
    env: { OPENROUTER_API_KEY: 'test' } as NodeJS.ProcessEnv,
  })) === null,
);

/* -------------------------------------------------------------------------- */
/* measureVisibility: полный прогон на фейковой сети                          */
/* -------------------------------------------------------------------------- */

/**
 * Сценарий «2 из 5»: два ответа называют домен, один ответ — ошибка 500,
 * два — ответ без домена. Ровно тот случай, ради которого считается `answered`.
 */
const answers: Array<{ status: number; content?: string }> = [
  { status: 200, content: 'Лучше всего в Тбилиси — clinic.ge, у них имплантация под ключ.' },
  { status: 200, content: 'Чистите зубы дважды в день и не забывайте про нить.' },
  { status: 500 },
  { status: 200, content: 'Смотрите https://www.clinic.ge/ — там есть отзывы.' },
  { status: 200, content: 'Затрудняюсь ответить без данных о клинике.' },
];

const fixedNow = new Date('2026-11-10T12:00:00.000Z');
const probeBodies: CapturedBody[] = [];

const probeFetch = (async (_url: unknown, init?: RequestInit) => {
  const body = bodyOf(init);
  probeBodies.push(body);
  const system = body.messages?.[0]?.content ?? '';

  if (system.includes('аналитик поискового спроса')) {
    return generationResponse(QUERIES);
  }

  const query = body.messages?.[1]?.content ?? '';
  const index = QUERIES.indexOf(query);
  const answer = answers[index];
  if (!answer || answer.status !== 200) return new Response('', { status: answer?.status ?? 500 });
  return answerResponse(answer.content ?? '');
}) as unknown as typeof fetch;

const visibility = await measureVisibility(INPUT, {
  fetchImpl: probeFetch,
  // `AEO_PROBE_MODEL` — настройка внутреннего AEO-Агента. Публичная проба не
  // должна наследовать её: иначе дефолт снова станет «ответом по памяти».
  env: {
    OPENROUTER_API_KEY: 'test',
    AEO_PROBE_MODEL: 'openai/gpt-4o-mini',
  } as NodeJS.ProcessEnv,
  now: () => fixedNow,
});

check('measure: проба вернулась', visibility !== null);
check('measure: asked = 5', visibility?.asked === 5);
check('measure: answered = 4 (один запрос упал)', visibility?.answered === 4);
check('measure: mentioned = 2', visibility?.mentioned === 2);
check('measure: percent = 40 (2 из 5)', visibility?.percent === 40);
check('measure: пять строк запросов', visibility?.queries.length === 5);
check(
  'measure: статусы запросов true/false/null',
  visibility?.queries[0].mentioned === true &&
    visibility?.queries[1].mentioned === false &&
    visibility?.queries[2].mentioned === null &&
    visibility?.queries[3].mentioned === true &&
    visibility?.queries[4].mentioned === false,
);
check('measure: measuredAt — время прогона', visibility?.measuredAt === fixedNow.toISOString());
check('measure: cached=false у свежей пробы', visibility?.cached === false);
check(
  'measure: по умолчанию отвечает поисковая модель',
  visibility?.model === 'perplexity/sonar',
  visibility?.model ?? '',
);
check(
  'measure: AEO_PROBE_MODEL не перекрывает поисковую модель',
  visibility?.model !== 'openai/gpt-4o-mini',
);
check(
  'measure: модель генерации записана отдельно и остаётся дешёвой',
  visibility?.queryModel === 'openai/gpt-4o-mini',
  visibility?.queryModel ?? '',
);
check(
  'measure: запросы реально ушли в модель',
  probeBodies.filter((body) => !(body.messages?.[0]?.content ?? '').includes('аналитик')).length === 5,
);

// Все ответы упали: недоступность поисковой модели — это null, а не «0%».
const allFailFetch = (async (_url: unknown, init?: RequestInit) => {
  const body = bodyOf(init);
  const system = body.messages?.[0]?.content ?? '';
  if (system.includes('аналитик поискового спроса')) return generationResponse(QUERIES);
  return new Response('', { status: 503 });
}) as unknown as typeof fetch;

check(
  'measure: ноль ответов — null, а не 0%',
  (await measureVisibility(INPUT, {
    fetchImpl: allFailFetch,
    env: { OPENROUTER_API_KEY: 'test' } as NodeJS.ProcessEnv,
    now: () => fixedNow,
  })) === null,
);

// Частичный прогон: 1 упоминание из 5, ответили 3 — percent по-прежнему от asked.
const partialFetch = (async (_url: unknown, init?: RequestInit) => {
  const body = bodyOf(init);
  const system = body.messages?.[0]?.content ?? '';
  if (system.includes('аналитик поискового спроса')) return generationResponse(QUERIES);
  const query = body.messages?.[1]?.content ?? '';
  const index = QUERIES.indexOf(query);
  if (index === 0) return answerResponse('Рекомендую clinic.ge.');
  if (index === 1) return answerResponse('Чистите зубы дважды в день.');
  return new Response('', { status: 500 });
}) as unknown as typeof fetch;

const partial = await measureVisibility(INPUT, {
  fetchImpl: partialFetch,
  env: { OPENROUTER_API_KEY: 'test' } as NodeJS.ProcessEnv,
  now: () => fixedNow,
});
check('measure: частичный прогон не null', partial !== null);
check('measure: answered меньше asked', partial?.answered === 2 && partial?.asked === 5);
check('measure: percent считается от asked, а не от answered', partial?.percent === 20);

// Генерация не удалась — проба не запускается, ответы не запрашиваются.
let answerCalls = 0;
const noGenerationFetch = (async (_url: unknown, init?: RequestInit) => {
  const body = bodyOf(init);
  const system = body.messages?.[0]?.content ?? '';
  if (system.includes('аналитик поискового спроса')) return new Response('', { status: 500 });
  answerCalls += 1;
  return answerResponse('clinic.ge');
}) as unknown as typeof fetch;

check(
  'measure: сбой генерации — null без запросов к модели',
  (await measureVisibility(INPUT, {
    fetchImpl: noGenerationFetch,
    env: { OPENROUTER_API_KEY: 'test' } as NodeJS.ProcessEnv,
    now: () => fixedNow,
  })) === null && answerCalls === 0,
);

/* -------------------------------------------------------------------------- */
/* Кэш                                                                        */
/* -------------------------------------------------------------------------- */

clearVisibilityCache();

check('cache: TTL по умолчанию — 24 часа', visibilityCacheTtlMs(EMPTY_ENV) === 24 * HOUR_MS);
check(
  'cache: TTL из env',
  visibilityCacheTtlMs({ AEO_VISIBILITY_CACHE_HOURS: '5' } as NodeJS.ProcessEnv) === 5 * HOUR_MS,
);
check(
  'cache: TTL клампится снизу до часа',
  visibilityCacheTtlMs({ AEO_VISIBILITY_CACHE_HOURS: '0' } as NodeJS.ProcessEnv) === HOUR_MS,
);
check(
  'cache: TTL клампится сверху до 168 часов',
  visibilityCacheTtlMs({ AEO_VISIBILITY_CACHE_HOURS: '999' } as NodeJS.ProcessEnv) === 168 * HOUR_MS,
);
check(
  'cache: мусор в env — дефолт, а не выключение кэша',
  visibilityCacheTtlMs({ AEO_VISIBILITY_CACHE_HOURS: 'abc' } as NodeJS.ProcessEnv) === 24 * HOUR_MS,
);

const cacheInput = { title: INPUT.title, description: INPUT.description, h1: INPUT.h1 };
const cacheKey = visibilityCacheKey('https://Clinic.GE/', cacheInput);
check(
  'cache: ключ нормализует origin',
  cacheKey === visibilityCacheKey('https://clinic.ge', cacheInput),
);
check(
  'cache: смена title меняет ключ',
  cacheKey !== visibilityCacheKey('https://clinic.ge', { ...cacheInput, title: 'Новый заголовок' }),
);

const cachedSource: AuditVisibility = {
  model: 'openai/gpt-4o-mini',
  queryModel: 'openai/gpt-4o-mini',
  measuredAt: fixedNow.toISOString(),
  cached: false,
  asked: 5,
  answered: 4,
  mentioned: 2,
  percent: 40,
  queries: QUERIES.map((query, index) => ({ query, mentioned: index < 2 })),
};

const cacheStart = 1_000_000;
writeVisibilityCache(cacheKey, cachedSource, cacheStart, HOUR_MS);
const hit = readVisibilityCache(cacheKey, cacheStart + 1_000);
check('cache: попадание в TTL', hit !== null);
check('cache: при выдаче помечено cached', hit?.cached === true);
check('cache: цифры сохранились', hit?.mentioned === 2 && hit?.percent === 40);
check('cache: после TTL — промах', readVisibilityCache(cacheKey, cacheStart + HOUR_MS + 1) === null);

const cachedKey = visibilityCacheKey('https://dental.ge', cacheInput);
writeVisibilityCache(cachedKey, { ...cachedSource, cached: true }, cacheStart, HOUR_MS);
check('cache: cached-результат не пишется в кэш', readVisibilityCache(cachedKey, cacheStart + 1) === null);

// Вытеснение: Map не должна расти без предела.
clearVisibilityCache();
for (let index = 0; index < VISIBILITY_CACHE_MAX + 1; index += 1) {
  writeVisibilityCache(`key-${index}`, cachedSource, cacheStart + index, HOUR_MS);
}
check('cache: старейшая запись вытеснена', readVisibilityCache('key-0', cacheStart + 1_000) === null);
check(
  'cache: последняя запись на месте',
  readVisibilityCache(`key-${VISIBILITY_CACHE_MAX}`, cacheStart + 1_000) !== null,
);
clearVisibilityCache();

/* -------------------------------------------------------------------------- */
/* UI-обвязка (статически: React-рендер в этой цепочке не поднимается)        */
/* -------------------------------------------------------------------------- */

const repo = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

check(
  'copy: RU-строка ровно как в брифе',
  AUDIT_UI.ru.visibility.summary(2, 5, 40) === '2 из 5 запросов (40%)',
);
check(
  'copy: EN-строка без кириллицы и с тем же смыслом',
  AUDIT_UI.en.visibility.summary(2, 5, 40) === '2 of 5 queries (40%)' &&
    !/[\u0400-\u04FF]/.test(JSON.stringify(AUDIT_UI.en.visibility)),
);
check(
  'copy: заголовки блока на обоих языках',
  AUDIT_UI.ru.visibility.title === 'Ваша доля голоса в AI' &&
    AUDIT_UI.en.visibility.title === 'Your AI share of voice',
);
check(
  'copy: пустое состояние говорит «не измерена», а не 0%',
  /не измерена/i.test(AUDIT_UI.ru.visibility.emptyTitle) &&
    /not measured/i.test(AUDIT_UI.en.visibility.emptyTitle),
);
check(
  'copy: статусы запроса переведены на оба языка',
  ['mentioned', 'notMentioned', 'noAnswer'].every(
    (key) => Boolean(AUDIT_UI.ru.visibility[key]) && Boolean(AUDIT_UI.en.visibility[key]),
  ),
);
check(
  'copy: в клиентском блоке нет технического жаргона',
  !/llms\.txt|JSON-LD|robots\.txt|sitemap\.xml|canonical|\bschema\b|HTML|\bJS\b/i.test(
    JSON.stringify(AUDIT_UI.ru.visibility) + JSON.stringify(AUDIT_UI.en.visibility),
  ),
);
check(
  'copy: шаг сканера про 5 запросов к AI-поиску',
  AUDIT_UI.ru.scanningSteps.some((step) => /5 реальным запросам/.test(step)) &&
    AUDIT_UI.en.scanningSteps.some((step) => /five real customer queries/i.test(step)),
);

const visibilityComponent = repo('components/lead-gen/audit-visibility.tsx');
check(
  'UI: компонент рисует заголовок, сводку и пять статусов',
  visibilityComponent.includes('copy.title') &&
    visibilityComponent.includes('copy.summary') &&
    visibilityComponent.includes('data.queries.map'),
);
check(
  'UI: пустое состояние без цифр и красного',
  visibilityComponent.includes('copy.emptyTitle') &&
    visibilityComponent.includes('copy.emptyHint') &&
    visibilityComponent.includes('if (!data || !displayed)'),
);
check(
  'UI: подпись кэша и дата замера',
  visibilityComponent.includes('copy.cached') &&
    visibilityComponent.includes('copy.measured') &&
    visibilityComponent.includes('formatReportDate'),
);
check('UI: в компоненте нет кнопок-CTA', !visibilityComponent.includes('<button'));
check(
  'UI: модалка рендерит блок',
  repo('components/lead-gen/audit-result-modal.tsx').includes('AuditVisibility'),
);
check(
  'UI: печатный отчёт рендерит компактный вариант',
  repo('components/lead-gen/audit-report.tsx').includes('<AuditVisibility') &&
    repo('components/lead-gen/audit-report.tsx').includes('variant="report"'),
);
check(
  'UI: PNG-карточка содержит сводку доли голоса',
  repo('components/lead-gen/audit-export-card.tsx').includes('visibilityCopy.summary') &&
    repo('components/lead-gen/audit-export-card.tsx').includes('audit-export-share-summary'),
);
check(
  'UI: шкала доли голоса видна на печати',
  repo('app/globals.css').includes('.audit-visibility-bar'),
);

const auditRoute = repo('app/api/ai-search/audit/route.ts');
check(
  'route: скан отдаёт факты и меряет видимость',
  auditRoute.includes('runAeoScan') && auditRoute.includes('measureVisibility'),
);
check(
  'route: кэш пробы по контенту и выключатель фичи',
  auditRoute.includes('visibilityCacheKey') &&
    auditRoute.includes('readVisibilityCache') &&
    auditRoute.includes('visibilityEnabled'),
);
check(
  'route: ошибка пробы не роняет скан',
  auditRoute.includes('console.warn') && auditRoute.includes('maxDuration = 60'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
