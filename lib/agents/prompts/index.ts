/**
 * Реестр ролей, которые раньше были заглушками.
 *
 * Один источник правды для трёх потребителей:
 *   • `lib/agents/store.ts` — имена, описания и задачи для файлового сида;
 *   • `lib/agents/executive.ts` — выбор промпта и бюджета ответа;
 *   • `supabase/migrations/075_*` — те же строки в SQL (дрейф ловит тест).
 *
 * Промпты — чистые функции: загрузка данных лежит в `lib/agents/tools/*`, и
 * `executive.ts` передаёт готовый блок в `build(...)`. Благодаря этому контракт
 * роли проверяется тестом без сети и без базы.
 */

import { CASE_STUDY_WRITER_NAME, CASE_STUDY_WRITER_SLUG, CASE_STUDY_WRITER_TASK_NAME, CASE_STUDY_WRITER_INSTRUCTION, CASE_STUDY_WRITER_DESCRIPTION, buildCaseStudyWriterPrompt, CASE_STUDY_WRITER_MAX_TOKENS } from './case-study-writer';
import {
  AX_DESIGNER_NAME,
  AX_DESIGNER_SLUG,
  AX_DESIGNER_TASK_NAME,
  AX_DESIGNER_INSTRUCTION,
  AX_DESIGNER_DESCRIPTION,
  buildAxDesignerPrompt,
  AX_DESIGNER_MAX_TOKENS,
  AX_DESIGNER_TEMPERATURE,
} from './ax-designer';
import { CLIENT_AEO_AUDITOR_NAME, CLIENT_AEO_AUDITOR_SLUG, CLIENT_AEO_AUDITOR_TASK_NAME, CLIENT_AEO_AUDITOR_INSTRUCTION, CLIENT_AEO_AUDITOR_DESCRIPTION, buildClientAeoAuditorPrompt, CLIENT_AEO_AUDITOR_MAX_TOKENS } from './client-aeo-auditor';
import {
  COST_OPTIMIZER_NAME,
  COST_OPTIMIZER_SLUG,
  COST_OPTIMIZER_TASK_NAME,
  COST_OPTIMIZER_INSTRUCTION,
  COST_OPTIMIZER_DESCRIPTION,
  buildCostOptimizerPrompt,
  COST_OPTIMIZER_MAX_TOKENS,
} from './cost-optimizer';
import { CLIENT_HR_HUNTER_NAME, CLIENT_HR_HUNTER_SLUG, CLIENT_HR_HUNTER_TASK_NAME, CLIENT_HR_HUNTER_INSTRUCTION, CLIENT_HR_HUNTER_DESCRIPTION, buildClientHrHunterPrompt, CLIENT_HR_HUNTER_MAX_TOKENS } from './client-hr-hunter';
import { EMAIL_HUNTER_NAME, EMAIL_HUNTER_SLUG, EMAIL_HUNTER_TASK_NAME, EMAIL_HUNTER_INSTRUCTION, EMAIL_HUNTER_DESCRIPTION, buildEmailHunterPrompt, EMAIL_HUNTER_MAX_TOKENS } from './email-hunter';
import { INVOICE_COLLECTOR_NAME, INVOICE_COLLECTOR_SLUG, INVOICE_COLLECTOR_TASK_NAME, INVOICE_COLLECTOR_INSTRUCTION, INVOICE_COLLECTOR_DESCRIPTION, buildInvoiceCollectorPrompt, INVOICE_COLLECTOR_MAX_TOKENS } from './invoice-collector';
import {
  FINANCIAL_ANALYST_NAME,
  FINANCIAL_ANALYST_SLUG,
  FINANCIAL_ANALYST_TASK_NAME,
  FINANCIAL_ANALYST_INSTRUCTION,
  FINANCIAL_ANALYST_DESCRIPTION,
  buildFinancialAnalystPrompt,
  FINANCIAL_ANALYST_MAX_TOKENS,
  FINANCIAL_ANALYST_TEMPERATURE,
} from './financial-analyst';
import { ONBOARDING_SPECIALIST_NAME, ONBOARDING_SPECIALIST_SLUG, ONBOARDING_SPECIALIST_TASK_NAME, ONBOARDING_SPECIALIST_INSTRUCTION, ONBOARDING_SPECIALIST_DESCRIPTION, buildOnboardingSpecialistPrompt, ONBOARDING_SPECIALIST_MAX_TOKENS } from './onboarding-specialist';
import { PRODUCT_MANAGER_NAME, PRODUCT_MANAGER_SLUG, PRODUCT_MANAGER_TASK_NAME, PRODUCT_MANAGER_INSTRUCTION, PRODUCT_MANAGER_DESCRIPTION, buildProductManagerPrompt, PRODUCT_MANAGER_MAX_TOKENS } from './product-manager';
import {
  PROMPT_ARCHITECT_NAME,
  PROMPT_ARCHITECT_SLUG,
  PROMPT_ARCHITECT_TASK_NAME,
  PROMPT_ARCHITECT_INSTRUCTION,
  PROMPT_ARCHITECT_DESCRIPTION,
  buildPromptArchitectPrompt,
  PROMPT_ARCHITECT_MAX_TOKENS,
  PROMPT_ARCHITECT_TEMPERATURE,
} from './prompt-architect';
import type { RolePrompt, RolePromptInput } from './types';
import { VIDEO_CREATOR_NAME, VIDEO_CREATOR_SLUG, VIDEO_CREATOR_TASK_NAME, VIDEO_CREATOR_INSTRUCTION, VIDEO_CREATOR_DESCRIPTION, buildVideoCreatorPrompt, VIDEO_CREATOR_MAX_TOKENS } from './video-creator';
import { VIDEO_SCRIPTER_NAME, VIDEO_SCRIPTER_SLUG, VIDEO_SCRIPTER_TASK_NAME, VIDEO_SCRIPTER_INSTRUCTION, VIDEO_SCRIPTER_DESCRIPTION, buildVideoScripterPrompt, VIDEO_SCRIPTER_MAX_TOKENS } from './video-scripter';

export interface RoleSeed {
  slug: string;
  name: string;
  description: string;
  taskName: string;
  instruction: string;
}

export interface RoleSpec {
  build: (input: RolePromptInput) => RolePrompt;
  maxTokens: number;
  temperature: number;
}

export const ROLE_SEEDS: readonly RoleSeed[] = [
  {
    slug: VIDEO_CREATOR_SLUG,
    name: VIDEO_CREATOR_NAME,
    description: VIDEO_CREATOR_DESCRIPTION,
    taskName: VIDEO_CREATOR_TASK_NAME,
    instruction: VIDEO_CREATOR_INSTRUCTION,
  },
  {
    slug: VIDEO_SCRIPTER_SLUG,
    name: VIDEO_SCRIPTER_NAME,
    description: VIDEO_SCRIPTER_DESCRIPTION,
    taskName: VIDEO_SCRIPTER_TASK_NAME,
    instruction: VIDEO_SCRIPTER_INSTRUCTION,
  },
  {
    slug: EMAIL_HUNTER_SLUG,
    name: EMAIL_HUNTER_NAME,
    description: EMAIL_HUNTER_DESCRIPTION,
    taskName: EMAIL_HUNTER_TASK_NAME,
    instruction: EMAIL_HUNTER_INSTRUCTION,
  },
  {
    slug: CASE_STUDY_WRITER_SLUG,
    name: CASE_STUDY_WRITER_NAME,
    description: CASE_STUDY_WRITER_DESCRIPTION,
    taskName: CASE_STUDY_WRITER_TASK_NAME,
    instruction: CASE_STUDY_WRITER_INSTRUCTION,
  },
  {
    slug: INVOICE_COLLECTOR_SLUG,
    name: INVOICE_COLLECTOR_NAME,
    description: INVOICE_COLLECTOR_DESCRIPTION,
    taskName: INVOICE_COLLECTOR_TASK_NAME,
    instruction: INVOICE_COLLECTOR_INSTRUCTION,
  },
  {
    slug: ONBOARDING_SPECIALIST_SLUG,
    name: ONBOARDING_SPECIALIST_NAME,
    description: ONBOARDING_SPECIALIST_DESCRIPTION,
    taskName: ONBOARDING_SPECIALIST_TASK_NAME,
    instruction: ONBOARDING_SPECIALIST_INSTRUCTION,
  },
  {
    slug: PRODUCT_MANAGER_SLUG,
    name: PRODUCT_MANAGER_NAME,
    description: PRODUCT_MANAGER_DESCRIPTION,
    taskName: PRODUCT_MANAGER_TASK_NAME,
    instruction: PRODUCT_MANAGER_INSTRUCTION,
  },
  {
    slug: CLIENT_HR_HUNTER_SLUG,
    name: CLIENT_HR_HUNTER_NAME,
    description: CLIENT_HR_HUNTER_DESCRIPTION,
    taskName: CLIENT_HR_HUNTER_TASK_NAME,
    instruction: CLIENT_HR_HUNTER_INSTRUCTION,
  },
  {
    slug: CLIENT_AEO_AUDITOR_SLUG,
    name: CLIENT_AEO_AUDITOR_NAME,
    description: CLIENT_AEO_AUDITOR_DESCRIPTION,
    taskName: CLIENT_AEO_AUDITOR_TASK_NAME,
    instruction: CLIENT_AEO_AUDITOR_INSTRUCTION,
  },
  /*
   * `prompt-architect` — не бывшая заглушка, а новая роль (миграция 076). Живёт в
   * этом реестре по той же причине, что и остальные: имя, описание и инструкция
   * задачи должны быть одним источником для сида, SQL-миграции и теста дрейфа.
   */
  {
    slug: PROMPT_ARCHITECT_SLUG,
    name: PROMPT_ARCHITECT_NAME,
    description: PROMPT_ARCHITECT_DESCRIPTION,
    taskName: PROMPT_ARCHITECT_TASK_NAME,
    instruction: PROMPT_ARCHITECT_INSTRUCTION,
  },
  /*
   * `ax-designer` — новая роль (миграция 078). Живёт в этом реестре по той же
   * причине, что и остальные: имя, описание и инструкция задачи должны быть
   * одним источником для сида, SQL-миграции и теста дрейфа.
   */
  {
    slug: AX_DESIGNER_SLUG,
    name: AX_DESIGNER_NAME,
    description: AX_DESIGNER_DESCRIPTION,
    taskName: AX_DESIGNER_TASK_NAME,
    instruction: AX_DESIGNER_INSTRUCTION,
  },
  /*
   * `token-optimizer` — FinOps-роль (миграция 094). Числа считает
   * `lib/finops/derive.ts`, роль только интерпретирует готовый дайджест и
   * отдаёт предложения в `action_queue`; живёт в этом реестре по общей причине:
   * имя, описание и инструкция — один источник для сида, SQL и теста дрейфа.
   */
  {
    slug: COST_OPTIMIZER_SLUG,
    name: COST_OPTIMIZER_NAME,
    description: COST_OPTIMIZER_DESCRIPTION,
    taskName: COST_OPTIMIZER_TASK_NAME,
    instruction: COST_OPTIMIZER_INSTRUCTION,
  },
  /*
   * `ai-financial-analyst` — продаваемая роль Маркетплейса (миграция 098).
   * Единственная роль реестра, чей результат уходит не в `agent_runs`, а
   * черновиком `publish_financial_model` в `action_queue`: его проверяет и
   * подписывает экономист-партнёр. Тексты — один источник для сида, SQL и
   * теста дрейфа.
   */
  {
    slug: FINANCIAL_ANALYST_SLUG,
    name: FINANCIAL_ANALYST_NAME,
    description: FINANCIAL_ANALYST_DESCRIPTION,
    taskName: FINANCIAL_ANALYST_TASK_NAME,
    instruction: FINANCIAL_ANALYST_INSTRUCTION,
  },
];

/**
 * Бюджеты ответа. 1400 общих токенов не вмещают производственный пакет,
 * кейс или аудит, поэтому у каждой роли свой потолок. Температура ниже у ролей,
 * где важна точность цитат и цифр (email, счета, AEO), и выше у сценаристов.
 */
export const ROLE_PROMPTS: Readonly<Record<string, RoleSpec>> = {
  [VIDEO_CREATOR_SLUG]: { build: buildVideoCreatorPrompt, maxTokens: VIDEO_CREATOR_MAX_TOKENS, temperature: 0.7 },
  [VIDEO_SCRIPTER_SLUG]: { build: buildVideoScripterPrompt, maxTokens: VIDEO_SCRIPTER_MAX_TOKENS, temperature: 0.7 },
  [EMAIL_HUNTER_SLUG]: { build: buildEmailHunterPrompt, maxTokens: EMAIL_HUNTER_MAX_TOKENS, temperature: 0.3 },
  [CASE_STUDY_WRITER_SLUG]: { build: buildCaseStudyWriterPrompt, maxTokens: CASE_STUDY_WRITER_MAX_TOKENS, temperature: 0.5 },
  [INVOICE_COLLECTOR_SLUG]: { build: buildInvoiceCollectorPrompt, maxTokens: INVOICE_COLLECTOR_MAX_TOKENS, temperature: 0.4 },
  [ONBOARDING_SPECIALIST_SLUG]: { build: buildOnboardingSpecialistPrompt, maxTokens: ONBOARDING_SPECIALIST_MAX_TOKENS, temperature: 0.5 },
  [PRODUCT_MANAGER_SLUG]: { build: buildProductManagerPrompt, maxTokens: PRODUCT_MANAGER_MAX_TOKENS, temperature: 0.4 },
  [CLIENT_HR_HUNTER_SLUG]: { build: buildClientHrHunterPrompt, maxTokens: CLIENT_HR_HUNTER_MAX_TOKENS, temperature: 0.6 },
  [CLIENT_AEO_AUDITOR_SLUG]: { build: buildClientAeoAuditorPrompt, maxTokens: CLIENT_AEO_AUDITOR_MAX_TOKENS, temperature: 0.3 },
  [PROMPT_ARCHITECT_SLUG]: {
    build: buildPromptArchitectPrompt,
    maxTokens: PROMPT_ARCHITECT_MAX_TOKENS,
    temperature: PROMPT_ARCHITECT_TEMPERATURE,
  },
  [AX_DESIGNER_SLUG]: {
    build: buildAxDesignerPrompt,
    maxTokens: AX_DESIGNER_MAX_TOKENS,
    temperature: AX_DESIGNER_TEMPERATURE,
  },
  // Низкая температура: отчёт про цифры и допущения, а не креативный текст.
  [COST_OPTIMIZER_SLUG]: {
    build: buildCostOptimizerPrompt,
    maxTokens: COST_OPTIMIZER_MAX_TOKENS,
    temperature: 0.25,
  },
  /*
   * Финансовая модель — самый «числовой» ответ в реестре: 0.2 и 4 800 токенов.
   * Меньше температуры — стабильнее таблицы; меньше потолка — модель оборвётся
   * на Cash Flow, и партнёру придётся досчитывать вручную.
   */
  [FINANCIAL_ANALYST_SLUG]: {
    build: buildFinancialAnalystPrompt,
    maxTokens: FINANCIAL_ANALYST_MAX_TOKENS,
    temperature: FINANCIAL_ANALYST_TEMPERATURE,
  },
};

export function rolePromptFor(slug: string): RoleSpec | null {
  return Object.prototype.hasOwnProperty.call(ROLE_PROMPTS, slug) ? ROLE_PROMPTS[slug] : null;
}

export function roleSeedFor(slug: string): RoleSeed | null {
  return ROLE_SEEDS.find((seed) => seed.slug === slug) ?? null;
}

export type { RolePrompt, RolePromptInput } from './types';
