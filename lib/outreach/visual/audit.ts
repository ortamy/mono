import { callAgentVision } from '@/lib/agents/llm';
import {
  MAX_VISUAL_ERROR,
  type OutreachVisualAudit,
  type VisualShotMeta,
} from '@/lib/agents/action-types';

import { allowedLatinForProspect } from '../language';
import type { OutreachProspect } from '../types';
import { captureProspectSite } from './capture';
import { parseVisualAudit, visualAuditSystemPrompt, visualAuditUserPrompt } from './prompt';
import type { VisualAuditFacts } from './prompt';
import { shotObjectPath, uploadShot } from './storage';

/**
 * Оркестрация визуального аудита одного проспекта: снять → посмотреть → собрать
 * безопасный payload.
 *
 * Каждый шаг деградирует отдельно, потому что зрение — вспомогательный слой:
 *   • сайт не открылся → аудита нет, черновик пишется по фактам, как раньше;
 *   • скриншоты есть, модель упала → оператор всё равно видит сайт в очереди;
 *   • модель ответила, Storage недоступен → наблюдения остаются, картинки нет.
 * Ошибка никогда не бросается наружу: пакет аутрича обязан доработать.
 *
 * Деньги. Один vision-вызов на проспект (две картинки), без повторных попыток:
 * письмо и так делает до двух текстовых вызовов, а зрение втрое дороже по
 * токенам. Лучше аудит без наблюдений, чем пакет, упавший по таймауту.
 */

export interface VisualAuditOutcome {
  /** Что кладём в `battleCard.visualAudit`. `null` — сайт снимать не пытались. */
  audit: OutreachVisualAudit | null;
  /** Наблюдения для промпта письма. `null` — модель ничего не увидела. */
  facts: VisualAuditFacts | null;
  error: string | null;
}

export interface VisualAuditInput {
  prospect: OutreachProspect;
  step: number;
  deadlineAt?: number;
  /**
   * Сохранять ли скриншоты в Storage. Клиентский аудит Phase B их не хранит:
   * наружу уходят только наблюдения, а внутренний бакет `outreach-shots` —
   * не место для картинок клиента.
   */
  persistShots?: boolean;
}

function clipError(message: string): string {
  return message.replace(/\s+/g, ' ').trim().slice(0, MAX_VISUAL_ERROR);
}

function dataUrl(buffer: Buffer): string {
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
}

export async function runVisualAudit(input: VisualAuditInput): Promise<VisualAuditOutcome> {
  const { prospect, step, deadlineAt } = input;
  const persistShots = input.persistShots !== false;

  if (!prospect.website.trim()) {
    return { audit: null, facts: null, error: null };
  }

  const capturedAt = new Date().toISOString();

  // --- 1. Скриншоты --------------------------------------------------------
  let capture;
  try {
    capture = await captureProspectSite({ website: prospect.website, deadlineAt });
  } catch (error) {
    const reason = clipError(error instanceof Error ? error.message : String(error));
    console.warn(`[outreach/visual] capture failed for ${prospect.id}:`, reason);
    return {
      audit: {
        findings: [],
        signals: {
          chatWidget: null,
          bookingCta: null,
          bookingAboveFoldDesktop: null,
          bookingAboveFoldMobile: null,
          phoneVisible: null,
          ctaLabels: [],
        },
        desktop: null,
        mobile: null,
        capturedAt,
        model: '',
        error: reason,
      },
      facts: null,
      error: reason,
    };
  }

  const signals = capture.signals;
  const allowedLatin = allowedLatinForProspect(
    prospect.companyName,
    prospect.website,
    signals.ctaLabels,
  );

  // --- 2. Зрение ------------------------------------------------------------
  let findings: string[] = [];
  let model = '';
  let error: string | null = null;

  const images = [capture.desktop, ...(capture.mobile ? [capture.mobile] : [])];

  try {
    const result = await callAgentVision({
      system: visualAuditSystemPrompt(prospect.locale),
      user: visualAuditUserPrompt({
        companyName: prospect.companyName,
        city: prospect.city,
        website: prospect.website,
        locale: prospect.locale,
        signals,
        imageCount: images.length,
      }),
      imageUrls: images.map((image) => dataUrl(image.buffer)),
      temperature: 0.2,
      // 1500, а не 700: две картинки и три наблюдения на кириллице/грузинском
      // токенизируются плотно, а часть моделей сериализует буквы как \uXXXX
      // (шесть символов на букву). На 700 живой прогон обрывал ответ на втором
      // наблюдении — обрезанный JSON, из которого спасался только один пункт.
      maxTokens: 1500,
      deadlineAt,
    });

    model = result.model ?? '';

    const parsed = parseVisualAudit(result.text, prospect.locale, allowedLatin);
    findings = parsed.findings;
    if (!parsed.ok) {
      // Причина видна только здесь: в payload уходит короткая строка, а модель
      // иногда отвечает прозой вместо JSON — по логу это чинится правкой промпта.
      console.warn(
        '[outreach/visual] unparsed vision answer:',
        result.text.replace(/\s+/g, ' ').slice(0, 400),
      );
      error = clipError(`модель вернула не JSON: ${parsed.errors.join('; ')}`);
    } else if (findings.length === 0) {
      error = 'модель не нашла проверяемых наблюдений';
    }
  } catch (visionError) {
    error = clipError(
      visionError instanceof Error ? visionError.message : 'vision-модель недоступна',
    );
    console.warn(`[outreach/visual] vision failed for ${prospect.id}:`, error);
  }

  // --- 3. Storage -----------------------------------------------------------
  // Клиентский аудит не пишет в внутренний бакет: наблюдения уходят в
  // `account_intelligence`, а скриншоты остаются внутренним инструментом аутрича.
  const desktop = persistShots ? await saveShot(prospect.id, step, 'desktop', capture.desktop) : null;
  const mobile = persistShots && capture.mobile
    ? await saveShot(prospect.id, step, 'mobile', capture.mobile)
    : null;

  if (persistShots && !desktop && !mobile && !fileUploadDisabled()) {
    error = clipError(`${error ? `${error}; ` : ''}скриншоты не сохранены`);
  }

  const facts: VisualAuditFacts | null =
    findings.length > 0 ? { findings, signals } : null;

  return {
    audit: {
      findings,
      signals,
      desktop,
      mobile,
      capturedAt,
      model,
      error,
    },
    facts,
    error,
  };
}

function fileUploadDisabled(): boolean {
  // В файловом режиме Storage нет по определению: не считаем это ошибкой аудита.
  return !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY;
}

async function saveShot(
  prospectId: string,
  step: number,
  viewport: 'desktop' | 'mobile',
  shot: { buffer: Buffer; width: number; height: number },
): Promise<VisualShotMeta | null> {
  try {
    const path = shotObjectPath(prospectId, step, viewport);
    const ok = await uploadShot(path, shot.buffer);
    if (!ok) return null;
    return {
      path,
      bytes: shot.buffer.length,
      width: shot.width,
      height: shot.height,
    };
  } catch (error) {
    console.warn(
      '[outreach/visual] screenshot save failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return null;
  }
}
