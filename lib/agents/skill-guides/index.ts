import { buildSkillsBlock, hasSkillsBlock } from './select';
import type { SkillPrompt, SkillSelection } from './types';

/**
 * Единственная точка вставки блока гайдов в промпт.
 *
 * Идемпотентна: если маркер уже есть, промпт не меняется. Это важно, потому что
 * системный доктор получает блок в своей ветке (там под рукой корпус ошибок), а
 * общий хвост `buildPromptWithLiveData` досыпает ролевые гайды остальным ролям.
 * Возвращает тот же объект, если вставлять нечего, — промпт роли без триггера
 * остаётся байт-в-байт прежним.
 */
export function withSkills<T extends SkillPrompt>(
  request: T,
  selections: readonly SkillSelection[],
): T {
  const block = buildSkillsBlock(selections);
  if (!block || hasSkillsBlock(request.system)) return request;

  return {
    ...request,
    system: [request.system, block].join('\n\n'),
    skills: selections.map((selection) => selection.id),
  };
}

export {
  buildPlannerSkillsBlock,
  buildSkillsBlock,
  evidenceFromErrorPatterns,
  hasSkillsBlock,
  SKILL_GUIDES_HEADER,
  selectSkills,
} from './select';

export {
  SKILL_GUIDES,
  SKILL_GUIDES_ATTRIBUTION,
  SKILL_GUIDES_LICENSE,
  SKILL_GUIDES_SOURCE,
  SYSTEM_DOCTOR_SLUG,
  VERIFICATION_SKILL_SLUGS,
} from './catalog';

export {
  EMPTY_SKILL_EVIDENCE,
  SKILL_GUIDE_MAX_ACTIVE,
  SKILL_GUIDE_MAX_CHARS,
  SKILL_IDS,
} from './types';

export type {
  SkillContext,
  SkillDefinition,
  SkillEvidence,
  SkillId,
  SkillKind,
  SkillPrompt,
  SkillSelection,
} from './types';
