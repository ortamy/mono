import {
  MAX_BATTLE_ANGLE,
  MAX_BATTLE_CITY,
  MAX_BATTLE_CLINIC,
  MAX_BATTLE_DRAFT,
  MAX_BATTLE_LABEL,
  MAX_BATTLE_LOYALTY,
  MAX_BATTLE_PAIN,
  MAX_BATTLE_REVENUE,
  MAX_BATTLE_SOCIALS,
  MAX_VISUAL_ERROR,
  MAX_VISUAL_FINDING,
  MAX_VISUAL_FINDINGS,
  MAX_VISUAL_CTA_LABEL,
  MAX_VISUAL_CTA_LABELS,
  SHOT_PATH_PATTERN,
  type OutreachBattleCard,
  type OutreachChannel,
  type OutreachSocialLink,
  type OutreachVisualAudit,
} from '@/lib/agents/action-types';

import type { OutreachProspect } from './types';

/**
 * Сборка «Battle Card» — контекста для администратора в очереди действий.
 *
 * Разделение ответственности то же, что у заголовка «Ready to send to …»:
 *   • заметки («боль», «угол») пишет модель по фактам с сайта;
 *   • имя клиники, город, рекомендованный канал и ссылки собирает этот модуль
 *     из `outreach_prospects` — модель контактов не видит и выдумать чужую
 *     ссылку не может;
 *   • тело сообщения приходит из валидатора (правила правды уже применены там).
 *
 * Модуль изоморфный: только типы и чистые функции, без Supabase и `fs`. Поэтому
 * его можно проверять в тестах и переиспользовать в будущем CLI.
 */

/** Обрезать по потолку схемы: карточка — отображение, падать из-за длины нельзя. */
function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

/** Хэндл Instagram → ссылка. Допустимы латиница, цифры, точка и подчёркивание. */
export function instagramUrl(handle: string): string | null {
  const clean = handle
    .trim()
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9._]/g, '');
  return clean ? `https://instagram.com/${clean}` : null;
}

/** Сайт → ссылка. Только http/https: `javascript:` в `href` — это XSS в админке. */
export function websiteUrl(website: string): string | null {
  const value = website.trim();
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Телефон → `tel:`-ссылка. Слишком короткий номер ссылкой не делаем. */
export function phoneUrl(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, '');
  return /^\+?\d{7,}$/.test(digits) ? `tel:${digits}` : null;
}

export function emailUrl(email: string): string | null {
  const value = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? `mailto:${value}` : null;
}

/**
 * Куда писать в первую очередь — те же приоритеты, что у заголовка релея:
 * телефон → Instagram → email → сайт.
 *
 * `telegram` — честный фолбэк для строки, которую пропустил бы фильтр контактов:
 * сообщение всё равно уходит в наш собственный чат.
 */
export function recommendedChannelFor(prospect: OutreachProspect): OutreachChannel {
  if (prospect.phone.trim()) return 'phone';
  if (prospect.instagram.trim()) return 'instagram';
  if (prospect.email.trim()) return 'email';
  if (prospect.website.trim()) return 'website';
  return 'telegram';
}

/**
 * Ссылки карточки в порядке «сначала соцсеть, потом сайт, затем контакты».
 * YouTube-стиля «всё, что нашлось» здесь нет: карточка — рабочая записка, а не
 * профиль компании.
 */
export function buildSocialLinks(prospect: OutreachProspect): OutreachSocialLink[] {
  const links: OutreachSocialLink[] = [];

  const instagramHref = instagramUrl(prospect.instagram);
  if (instagramHref) {
    links.push({
      kind: 'instagram',
      label: clip(prospect.instagram, MAX_BATTLE_LABEL),
      href: instagramHref,
    });
  }

  const websiteHref = websiteUrl(prospect.website);
  if (websiteHref) {
    links.push({
      kind: 'website',
      label: clip(websiteHref.replace(/^https?:\/\//i, '').replace(/\/$/, ''), MAX_BATTLE_LABEL),
      href: websiteHref,
    });
  }

  const phone = prospect.phone.trim();
  if (phone) {
    links.push({ kind: 'phone', label: clip(phone, MAX_BATTLE_LABEL), href: phoneUrl(phone) });
  }

  const email = prospect.email.trim();
  if (email) {
    links.push({ kind: 'email', label: clip(email, MAX_BATTLE_LABEL), href: emailUrl(email) });
  }

  return links.slice(0, MAX_BATTLE_SOCIALS);
}

export interface BattleCardInput {
  /** «Проблема»: качественный разрыв без цифр. */
  painPoint: string;
  /** «Потеря выручки»: оценка в деньгах; пустая строка — поля в карточке нет. */
  revenueLoss: string;
  /** «Наше решение»: как mono. закрывает разрыв. */
  angle: string;
  /** «Влияние на лояльность»: почему пациент не возвращается. */
  loyaltyImpact: string;
  /** Тело сообщения без служебного заголовка — то, что копирует оператор. */
  draftBody: string;
}

function shotOrNull(
  meta: OutreachVisualAudit['desktop'] | undefined,
): OutreachVisualAudit['desktop'] {
  if (!meta) return null;
  if (!SHOT_PATH_PATTERN.test(meta.path)) return null;
  if (!Number.isFinite(meta.bytes) || meta.bytes <= 0) return null;
  if (!Number.isFinite(meta.width) || !Number.isFinite(meta.height)) return null;
  return {
    path: meta.path,
    bytes: Math.min(Math.round(meta.bytes), 5_000_000),
    width: Math.max(1, Math.round(meta.width)),
    height: Math.max(1, Math.round(meta.height)),
  };
}

/**
 * Аудит → безопасная проекция для `action_queue.payload`.
 *
 * Схема карточки строгая (длины, шаблон пути), а аудит собирается в рантайме из
 * ответа модели и Storage. Поэтому обрезаем здесь, а не надеемся, что всё
 * пришло идеальным: иначе одно длинное наблюдение отбросило бы аудит целиком
 * (`.catch(undefined)` в схеме) или, хуже, карточку с заметками.
 *
 * Нет аудита — нет поля: у проспекта без сайта и у запусков с `OUTREACH_VISUAL=0`
 * карточка обязана выглядеть ровно как раньше.
 */
export function sanitizeVisualAudit(
  audit: OutreachVisualAudit | null | undefined,
): OutreachVisualAudit | undefined {
  if (!audit) return undefined;

  const findings = audit.findings
    .map((finding) => finding.trim().slice(0, MAX_VISUAL_FINDING))
    .filter(Boolean)
    .slice(0, MAX_VISUAL_FINDINGS);

  const ctaLabels = audit.signals.ctaLabels
    .map((label) => label.trim().slice(0, MAX_VISUAL_CTA_LABEL))
    .filter(Boolean)
    .slice(0, MAX_VISUAL_CTA_LABELS);

  return {
    findings,
    signals: { ...audit.signals, ctaLabels },
    desktop: shotOrNull(audit.desktop),
    mobile: shotOrNull(audit.mobile),
    capturedAt: audit.capturedAt,
    model: audit.model.slice(0, 80),
    error: audit.error ? audit.error.slice(0, MAX_VISUAL_ERROR) : (audit.error ?? null),
  };
}

/**
 * Карточка без «проблемы», «решения» и тела бессмысленна: заголовок и ссылки
 * уже видны из текста. А вот пустая оценка выручки карточку не роняет — старая
 * строка без неё должна по-прежнему открываться в очереди.
 */
export function buildBattleCard(
  prospect: OutreachProspect,
  input: BattleCardInput,
  visual?: OutreachVisualAudit | null,
): OutreachBattleCard | null {
  const clinicName = clip(prospect.companyName, MAX_BATTLE_CLINIC);
  const painPoint = clip(input.painPoint, MAX_BATTLE_PAIN);
  const revenueLoss = clip(input.revenueLoss, MAX_BATTLE_REVENUE);
  const angle = clip(input.angle, MAX_BATTLE_ANGLE);
  const loyaltyImpact = clip(input.loyaltyImpact, MAX_BATTLE_LOYALTY);
  const draftBody = clip(input.draftBody, MAX_BATTLE_DRAFT);

  if (!clinicName || !painPoint || !angle || !draftBody) return null;

  const card: OutreachBattleCard = {
    clinicName,
    city: clip(prospect.city, MAX_BATTLE_CITY),
    painPoint,
    angle,
    recommendedChannel: recommendedChannelFor(prospect),
    targetSocials: buildSocialLinks(prospect),
    draftBody,
  };

  // Поля необязательные: пустая оценка не должна появляться в UI пустым блоком.
  if (revenueLoss) card.revenueLoss = revenueLoss;
  if (loyaltyImpact) card.loyaltyImpact = loyaltyImpact;

  const visualAudit = sanitizeVisualAudit(visual);
  if (visualAudit) card.visualAudit = visualAudit;

  return card;
}
