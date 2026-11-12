/**
 * Профили отчёта AEO-Агента.
 *
 * Зачем отдельный слой, а не вторая рубрика:
 *   • `lib/aeo-audit/rubric.ts` — единственный источник балла и остаётся
 *     неизменным. Публичный сканер, outreach-письма и тренд живут на нём.
 *   • Профиль меняет только **подачу**: какие из тех же 24 проверок вынести в
 *     топ-3 и в план действий, как назвать отчёт и что подписать рядом.
 *
 * Поэтому здесь нет сети, БД, React и весов: только порядок уже посчитанных
 * проверок и тексты «почему это важно». Балл, бенчмарк и история не трогаются —
 * иначе отчёт перестал бы быть сравнимым с AEO-отчётом того же сайта.
 *
 * Профиль `aeo` — поведение по умолчанию (rerank: false): сборка отчёта берёт
 * `audit.topIssues` и старую сортировку плана, то есть старые отчёты и тесты
 * не меняются.
 *
 * Профили `web3-trust` и `b2a-readiness` — тот же сканер и тот же балл, но
 * разные акценты: инвестор (Organization/sameAs/FAQ/llms.txt) и автономный
 * покупатель (Offer → Organization → Contact, машиночитаемые данные).
 */

import type { AuditCheckId, AuditCheckResult, AuditTopIssue } from '@/lib/aeo-audit/types';

import type { AeoReportProfileId } from './types';

export interface AeoProfileTexts {
  ru: string;
  en: string;
}

export interface AeoReportProfile {
  id: AeoReportProfileId;
  /** Товары каталога, для которых это лицо отчёта. */
  productSlugs: readonly string[];
  /** Название отчёта: шапка, тема письма, подпись футера. */
  name: AeoProfileTexts;
  /** Кикер в клиентском кабинете (был «AEO · mono.»). */
  kickerUi: AeoProfileTexts;
  /** Кикер в печатном PDF студии (был «AEO-отчёт · mono.»). */
  kickerPrint: AeoProfileTexts;
  /**
   * `true` — топ-3 и план действий пересобираются по `priorityChecks`.
   * `false` — поведение AEO: `audit.topIssues` и сортировка по потерянным
   * баллам, как до появления профилей.
   */
  rerank: boolean;
  /** Приоритет акцента: чем раньше в списке, тем выше в отчёте. */
  priorityChecks: readonly AuditCheckId[];
  /** Проверки блока «Сигналы доверия» (порядок — порядок строк). */
  trustChecks: readonly AuditCheckId[];
  trustTitle: AeoProfileTexts;
  trustLead: AeoProfileTexts;
  trustScoreLabel: AeoProfileTexts;
  trustNote: AeoProfileTexts;
  /** Почему проверка важна именно этому профилю. Текст, а не второй вердикт. */
  trustWhy: Partial<Record<AuditCheckId, AeoProfileTexts>>;
}

/**
 * Акцент Web3 Trust Audit: Organization → sameAs → FAQ → llms.txt.
 *
 * Порядок осознанный: сначала «кто стоит за проектом» (Organization), затем
 * проверяемые ссылки на профили (sameAs), затем машиночитаемые ответы (FAQPage)
 * и правила цитирования (llms.txt). Дальше — контакты, официальные каналы и
 * отзывы: это подтверждающие сигналы, а не первичные.
 *
 * `priorityChecks` длиннее топ-3 намеренно: он же задаёт порядок плана действий
 * (5 правок), поэтому в нём перечислены все проверки, которые должны обгонять
 * «H1 не один» даже при меньшей потере баллов.
 */
const WEB3_PRIORITY_CHECKS: readonly AuditCheckId[] = [
  'jsonld_organization',
  'jsonld_sameas',
  'jsonld_faq',
  'llms_txt',
  'social_profiles',
  'contact',
  'reviews',
  'jsonld_valid',
  'jsonld_offer',
];

/** Блок «Сигналы доверия»: ровно то, что проверяет инвестор. */
const WEB3_TRUST_CHECKS: readonly AuditCheckId[] = [
  'jsonld_organization',
  'jsonld_sameas',
  'jsonld_faq',
  'llms_txt',
  'social_profiles',
  'contact',
  'reviews',
];

/**
 * Акцент B2A Readiness Audit: Offer → Organization → Contact.
 *
 * Это путь автономного покупателя, а не инвестора: сначала «есть ли объект
 * покупки» (`jsonld_offer`), затем «кто продавец» (`jsonld_organization`),
 * затем «как связаться» (`contact`). `sameAs` идёт сразу после Contact, чтобы
 * доверие не вытесняло контакт, но и не терялось; `robots_ai_access` — пятым,
 * потому что заблокированный агент не увидит даже идеальный оффер.
 *
 * `priorityChecks` длиннее топ-3 намеренно: он же задаёт порядок плана действий
 * (5 правок), поэтому сюда включены discovery/technical-проверки, без которых
 * машиночитаемый оффер некому прочитать.
 */
const B2A_PRIORITY_CHECKS: readonly AuditCheckId[] = [
  'jsonld_offer',
  'jsonld_organization',
  'contact',
  'jsonld_sameas',
  'robots_ai_access',
  'jsonld_faq',
  'llms_txt',
  'jsonld_valid',
  'transport',
  'not_js_rendered',
];

/**
 * Блок «Machine-readable data»: что агент реально может прочитать и проверить.
 *
 * Offer — предмет покупки, Organization — продавец, sameAs — независимая сверка
 * личности, FAQPage — ответы на блокирующие вопросы, llms.txt — правила
 * цитирования, `jsonld_valid` — парсится ли это вообще, contact — маршрут к
 * человеку, если сделку не завершить автоматически. Social/reviews сюда не
 * входят: это сигналы доверия Web3-профиля, а не машиночитаемые данные.
 */
const B2A_TRUST_CHECKS: readonly AuditCheckId[] = [
  'jsonld_offer',
  'jsonld_organization',
  'jsonld_sameas',
  'jsonld_faq',
  'llms_txt',
  'jsonld_valid',
  'contact',
];

export const AEO_PROFILE_AEO: AeoReportProfile = {
  id: 'aeo',
  productSlugs: ['aeo-auditor'],
  name: { ru: 'AEO-отчёт', en: 'AEO report' },
  kickerUi: { ru: 'AEO · mono.', en: 'AEO · mono.' },
  kickerPrint: { ru: 'AEO-отчёт · mono.', en: 'AEO report · mono.' },
  rerank: false,
  priorityChecks: [],
  trustChecks: [],
  trustTitle: { ru: '', en: '' },
  trustLead: { ru: '', en: '' },
  trustScoreLabel: { ru: '', en: '' },
  trustNote: { ru: '', en: '' },
  trustWhy: {},
};

export const AEO_PROFILE_WEB3_TRUST: AeoReportProfile = {
  id: 'web3-trust',
  productSlugs: ['web3-trust-audit'],
  name: { ru: 'Web3 Trust Audit', en: 'Web3 Trust Audit' },
  kickerUi: { ru: 'Web3 Trust Audit · mono.', en: 'Web3 Trust Audit · mono.' },
  kickerPrint: { ru: 'Web3 Trust Audit · mono.', en: 'Web3 Trust Audit · mono.' },
  rerank: true,
  priorityChecks: WEB3_PRIORITY_CHECKS,
  trustChecks: WEB3_TRUST_CHECKS,
  trustTitle: { ru: 'Сигналы доверия Web3', en: 'Web3 trust signals' },
  trustLead: {
    ru: 'Что инвестор и AI-поисковик могут проверить на сайте проекта',
    en: 'What an investor and an AI search engine can verify on the project site',
  },
  trustScoreLabel: { ru: 'Готовность сигналов доверия', en: 'Trust-signal readiness' },
  trustNote: {
    ru: 'Это акцент отчёта, а не второй балл: те же 24 проверки, общий балл не меняется.',
    en: 'This is the report accent, not a second score: the same 24 checks, the overall score is unchanged.',
  },
  trustWhy: {
    jsonld_organization: {
      ru: 'Инвестор и AI-поисковик должны видеть, кто стоит за протоколом. Без Organization сайт отвечает на вопросы о технологии, но не о компании, которая ею управляет.',
      en: 'An investor and an AI search engine need to see who is behind the protocol. Without Organization the site answers questions about tech, not about the company running it.',
    },
    jsonld_sameas: {
      ru: 'sameAs связывает домен с проверяемыми профилями — GitHub, X, LinkedIn, Etherscan. Именно по ним инвестор сверяет, что проект не клон и не фишинг.',
      en: 'sameAs links the domain to verifiable profiles — GitHub, X, LinkedIn, Etherscan. That is how an investor checks the project is not a clone or a phishing page.',
    },
    jsonld_faq: {
      ru: 'FAQPage отдаёт вопросы инвестора (кастоди, аудит, токеномика) в машиночитаемом виде, и AI-ответ может их процитировать вместо слухов.',
      en: 'FAQPage exposes investor questions (custody, audits, tokenomics) in machine-readable form so an AI answer can cite them instead of rumors.',
    },
    llms_txt: {
      ru: 'llms.txt — инструкция для AI-краулеров: что проекту можно цитировать и где первоисточник. Без него модель цитирует пересказы.',
      en: 'llms.txt is the instruction for AI crawlers: what the project allows to be cited and where the primary source is. Without it a model cites retellings.',
    },
    social_profiles: {
      ru: 'Официальные каналы проекта — первое, что проверяет инвестор, прежде чем открыть кошелёк.',
      en: 'Official project channels are the first thing an investor checks before opening a wallet.',
    },
    contact: {
      ru: 'Контакты и юридическое лицо снижают риск анонимного проекта — и репутационно, и технически.',
      en: 'Contacts and a legal entity reduce the anonymous-project risk — reputationally and technically.',
    },
    reviews: {
      ru: 'Отзывы и рейтинги показывают, что проект обсуждают вне собственного whitepaper.',
      en: 'Reviews and ratings show the project is discussed outside its own whitepaper.',
    },
  },
};

export const AEO_PROFILE_B2A_READINESS: AeoReportProfile = {
  id: 'b2a-readiness',
  productSlugs: ['b2a-readiness-audit'],
  name: { ru: 'B2A Readiness Audit', en: 'B2A Readiness Audit' },
  kickerUi: { ru: 'B2A Readiness Audit · mono.', en: 'B2A Readiness Audit · mono.' },
  kickerPrint: { ru: 'B2A Readiness Audit · mono.', en: 'B2A Readiness Audit · mono.' },
  rerank: true,
  priorityChecks: B2A_PRIORITY_CHECKS,
  trustChecks: B2A_TRUST_CHECKS,
  trustTitle: { ru: 'Машиночитаемые данные', en: 'Machine-readable data' },
  trustLead: {
    ru: 'Что автономный AI-покупатель может прочитать и проверить до контакта',
    en: 'What an autonomous AI buyer can read and verify before contacting you',
  },
  trustScoreLabel: {
    ru: 'Готовность машиночитаемых данных',
    en: 'Machine-readable readiness',
  },
  trustNote: {
    ru: 'Это акцент отчёта, а не второй балл: те же 24 проверки, общий балл не меняется.',
    en: 'This is the report accent, not a second score: the same 24 checks, the overall score is unchanged.',
  },
  trustWhy: {
    jsonld_offer: {
      ru: 'Offer, Service или Product в JSON-LD — узел, который агент ищет, чтобы понять, что у вас можно купить. Проверка подтверждает наличие типа, но не валидирует цену и условия: PriceSpecification в общий сканер не входит. Пас означает «оффер заявлен», а не «цену можно прочитать автоматически».',
      en: 'An Offer, Service or Product node in JSON-LD is where an agent looks for something to buy. This check confirms the type is present; it does not validate the price or terms. PriceSpecification is outside the shared scanner, so a pass means "the offer is declared", not "the price is machine-readable".',
    },
    jsonld_organization: {
      ru: 'Агент должен видеть, кто продавец. Organization или LocalBusiness связывает оффер с ответственной компанией — без этого предложение выглядит анонимным.',
      en: 'An agent needs to see who the seller is. Organization or LocalBusiness ties the offer to an accountable company; without it the offer looks anonymous.',
    },
    jsonld_sameas: {
      ru: 'sameAs связывает домен с проверяемыми профилями. Это независимая сверка личности продавца — условие доверия к машиночитаемому офферу.',
      en: 'sameAs links the domain to verifiable profiles. It is independent verification of the seller identity — a precondition for trusting a machine-readable offer.',
    },
    jsonld_faq: {
      ru: 'FAQPage отдаёт агенту ответы на вопросы, которые блокируют покупку: цена, сроки, география, условия. Без него агент угадывает или уходит к конкуренту.',
      en: 'FAQPage gives the agent answers to the questions that block a purchase: price, timing, geography, terms. Without it the agent guesses or leaves.',
    },
    llms_txt: {
      ru: 'llms.txt объясняет агенту, что можно читать и цитировать. Без правил он либо не цитирует, либо цитирует пересказ.',
      en: 'llms.txt tells the agent what it may read and cite. Without rules it either does not cite you or cites a retelling.',
    },
    jsonld_valid: {
      ru: 'Битый JSON-LD невидим агенту: одна синтаксическая ошибка — и Organization, Offer и FAQ не парсятся вообще.',
      en: 'Broken JSON-LD is invisible to an agent: one syntax error and Organization, Offer and FAQ are not parsed at all.',
    },
    contact: {
      ru: 'Если агент не может завершить покупку, ему нужен маршрут к человеку: tel:, mailto: или ссылка на контакты. Проверка считает ссылки, а не API-эндпоинт.',
      en: 'If the agent cannot complete the purchase, it needs a route to a human: tel:, mailto: or a contact page link. The check counts links, not an API endpoint.',
    },
  },
};

/** Все профили. Порядок не важен: поиск идёт по id и товару. */
export const AEO_REPORT_PROFILES: readonly AeoReportProfile[] = [
  AEO_PROFILE_AEO,
  AEO_PROFILE_WEB3_TRUST,
  AEO_PROFILE_B2A_READINESS,
];

/** Профиль по коду из отчёта. Неизвестный/пустой код — безопасный AEO. */
export function profileById(id: unknown): AeoReportProfile {
  return AEO_REPORT_PROFILES.find((profile) => profile.id === id) ?? AEO_PROFILE_AEO;
}

/**
 * Профиль по слагу товара.
 *
 * Источник — `orders.sku_id` (он же `product.slug`). Незнакомый товар — не
 * ошибка: студийные прогоны и старые заказы получают AEO-лицо.
 */
export function profileForProductSlug(slug: unknown): AeoReportProfile {
  if (typeof slug !== 'string') return AEO_PROFILE_AEO;
  return (
    AEO_REPORT_PROFILES.find((profile) => profile.productSlugs.includes(slug)) ??
    AEO_PROFILE_AEO
  );
}

/** Код профиля для записи в строку отчёта. */
export function profileIdForProductSlug(slug: unknown): AeoReportProfileId {
  return profileForProductSlug(slug).id;
}

/**
 * Непройденные проверки в порядке профиля.
 *
 * Правило (стабильное, без случайности):
 *   1. приоритет профиля (`priorityChecks`, у отсутствующих — в конце);
 *   2. больше потерянных баллов выше;
 *   3. исходный порядок рубрики — окончательный tie-break.
 *
 * Возвращаются только проверки, которые не `pass`: `partial` и `fail` — это
 * потерянные баллы, а `unavailable` сюда не попадает (её статус — не провал).
 */
export function rankFailedChecks(
  checks: readonly AuditCheckResult[],
  profile: AeoReportProfile,
): AuditCheckResult[] {
  if (!profile.rerank) return [];

  const priority = new Map<AuditCheckId, number>(
    profile.priorityChecks.map((id, index) => [id, index]),
  );
  const withoutPriority = Number.MAX_SAFE_INTEGER;

  return checks
    .map((check, index) => ({
      check,
      index,
      priority: priority.get(check.id) ?? withoutPriority,
      lost: Math.max(0, check.weight - check.points),
    }))
    .filter((entry) => entry.check.status !== 'pass' && entry.check.status !== 'unavailable' && entry.lost > 0)
    .sort(
      (left, right) =>
        left.priority - right.priority ||
        right.lost - left.lost ||
        left.index - right.index,
    )
    .map((entry) => entry.check);
}

/**
 * Топ-N проблем в порядке профиля — для бесплатного сканера.
 *
 * Платный отчёт собирает `buildClientReport` сам, а публичный
 * `/api/ai-search/audit` отдаёт `AuditResponse.topIssues` из рубрики (AEO-
 * порядок). B2A-странице нужен тот же профильный порядок, поэтому здесь
 * переиспользуется `rankFailedChecks`, а не вторая сортировка.
 *
 * Пороги severity повторяют `scoreFacts` (`lib/aeo-audit/rubric.ts`):
 * 6+ — high, 3+ — medium, иначе low. Это представление, а не второй балл.
 */
export function topIssuesForProfile(
  checks: readonly AuditCheckResult[],
  profile: AeoReportProfile,
  limit = 3,
): AuditTopIssue[] {
  return rankFailedChecks(checks, profile)
    .slice(0, Math.max(0, limit))
    .map((check) => {
      const points = Math.max(0, check.weight - check.points);
      const severity: AuditTopIssue['severity'] =
        points >= 6 ? 'high' : points >= 3 ? 'medium' : 'low';
      return { id: check.id, points, severity };
    });
}

export interface AeoTrustSignalSummary {
  rows: AuditCheckResult[];
  points: number;
  weight: number;
  /** 0–100 по весам блока; `null` — проверок блока в отчёте нет. */
  percent: number | null;
  passed: number;
  total: number;
}

/**
 * Сводка блока «Сигналы доверия».
 *
 * Это не второй балл отчёта: считать его в общий скор нельзя (рубрика —
 * единственный источник), но показать долю закрытых сигналов рядом с ними
 * честно, потому что она выводится из тех же `checks`.
 */
export function trustSignalSummary(
  checks: readonly AuditCheckResult[],
  profile: AeoReportProfile,
): AeoTrustSignalSummary {
  const byId = new Map(checks.map((check) => [check.id, check]));
  const rows: AuditCheckResult[] = [];

  for (const id of profile.trustChecks) {
    const check = byId.get(id);
    if (check) rows.push(check);
  }

  const weight = rows.reduce((sum, check) => sum + check.weight, 0);
  const points = rows.reduce((sum, check) => sum + check.points, 0);

  return {
    rows,
    points,
    weight,
    percent: weight > 0 ? Math.round((points / weight) * 100) : null,
    passed: rows.filter((check) => check.status === 'pass').length,
    total: rows.length,
  };
}
