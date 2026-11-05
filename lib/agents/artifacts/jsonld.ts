/**
 * `build_jsonld` — детерминированная сборка JSON-LD для AI-потребителя.
 *
 * Почему не «модель пишет JSON-LD». Публикуемая разметка — утверждение о
 * бизнесе клиента. Если модель сочинит название услуги, телефон или цену, это
 * уйдёт в файл, который человек одобрит одним кликом. Поэтому схему собирает
 * код: он принимает **план** (какие сущности нужны) и **факты снимка**, а всё,
 * что не подтверждено страницей, отклоняет.
 *
 * Что попадает в v1: `Organization`, `Service`, `FAQPage`. Телефона, адреса и
 * цены в контракте нет вовсе — не потому, что они не нужны, а потому, что для
 * них пока нет проверяемого источника в снимке. Добавление этих полей — вместе
 * с проверкой факта, а не раньше.
 *
 * Выход — `@graph`, а не один объект: Organization и Service живут в одном
 * блоке, и потребитель получает связную картину, а не три `<script>`.
 */

import type { AxSiteFacts } from '../tools/ax-site-fetcher';

import { axSiteCorpus, hasUndeclaredMoney, isFactualText, isKnownUrl } from './facts';
import type { AxArtifactIssue, AxArtifactResult } from './types';

const MAX_DESCRIPTION = 300;
const MAX_SAME_AS = 6;
const MAX_SERVICES = 10;
const MAX_FAQ = 8;
const MAX_QUESTION = 200;
const MAX_ANSWER = 500;

export interface AxJsonLdOrganizationPlan {
  name: string;
  description?: string;
  url?: string;
  sameAs?: string[];
}

export interface AxJsonLdServicePlan {
  name: string;
  description?: string;
  url?: string;
}

export interface AxJsonLdFaqPlan {
  question: string;
  answer: string;
}

export interface AxJsonLdPlan {
  organization?: AxJsonLdOrganizationPlan;
  services?: AxJsonLdServicePlan[];
  faq?: AxJsonLdFaqPlan[];
}

export type AxJsonLdNode = Record<string, unknown> & { '@type': string };

export interface AxJsonLdArtifact {
  '@context': 'https://schema.org';
  '@graph': AxJsonLdNode[];
}

function moneyIssue(field: string, value: string, corpus: string): AxArtifactIssue | null {
  if (!hasUndeclaredMoney(value, corpus)) return null;
  return {
    field,
    message: 'Содержит сумму, которой нет в снимке сайта. Уберите цену или подтвердите её фактом.',
  };
}

/**
 * Собрать JSON-LD из плана и фактов.
 *
 * Возвращает **все** проблемы сразу: человеку нужен один список правок, а не
 * по одной за запуск. Если проблем нет — `ok: true` и `usedFacts` для handoff.
 */
export function buildJsonLd(
  plan: AxJsonLdPlan,
  facts: AxSiteFacts,
): AxArtifactResult<AxJsonLdArtifact> {
  if (!facts.ok) {
    return {
      ok: false,
      issues: [
        {
          field: 'facts',
          message: 'Снимок сайта не получен: JSON-LD нельзя собрать из выдуманных фактов.',
        },
      ],
    };
  }

  const corpus = axSiteCorpus(facts);
  const issues: AxArtifactIssue[] = [];
  const usedFacts: string[] = [];
  const graph: AxJsonLdNode[] = [];

  const organization = plan.organization;
  if (organization) {
    const name = (organization.name ?? '').trim();
    if (!name) {
      issues.push({ field: 'organization.name', message: 'Название организации пустое.' });
    } else if (!isFactualText(name, corpus)) {
      issues.push({
        field: 'organization.name',
        message: `«${name.slice(0, 80)}» не встречается на странице. Возьмите название из title или H1.`,
      });
    } else {
      usedFacts.push(`title/heading: ${name.slice(0, 80)}`);
    }

    const description = (organization.description ?? '').trim().slice(0, MAX_DESCRIPTION);
    if (description) {
      const issue = moneyIssue('organization.description', description, corpus);
      if (issue) issues.push(issue);
    }

    const url = (organization.url ?? '').trim() || facts.origin;
    if (!isKnownUrl(url, facts)) {
      issues.push({
        field: 'organization.url',
        message: `URL «${url.slice(0, 120)}» не встречается в снимке. Используйте адрес сайта или известную ссылку.`,
      });
    } else {
      usedFacts.push(`url: ${url.slice(0, 120)}`);
    }

    const sameAs: string[] = [];
    for (const link of organization.sameAs ?? []) {
      const value = link.trim();
      if (!value) continue;
      if (!isKnownUrl(value, facts)) {
        issues.push({
          field: 'organization.sameAs',
          message: `Ссылка «${value.slice(0, 120)}» не найдена на странице — sameAs должен быть соцпрофилем из футера.`,
        });
        continue;
      }
      if (!sameAs.includes(value)) sameAs.push(value);
      if (sameAs.length >= MAX_SAME_AS) break;
    }

    graph.push({
      '@type': 'Organization',
      name,
      url,
      ...(description ? { description } : {}),
      ...(sameAs.length > 0 ? { sameAs } : {}),
    });
  }

  const seenServices = new Set<string>();
  for (const raw of (plan.services ?? []).slice(0, MAX_SERVICES)) {
    const name = (raw.name ?? '').trim();
    if (!name) {
      issues.push({ field: 'services.name', message: 'Название услуги пустое.' });
      continue;
    }
    const key = name.toLowerCase();
    if (seenServices.has(key)) continue;
    seenServices.add(key);

    if (!isFactualText(name, corpus)) {
      issues.push({
        field: 'services.name',
        message: `Услуга «${name.slice(0, 80)}» не встречается на странице. Не добавляйте услугу, которой сайт не обещает.`,
      });
      continue;
    }
    usedFacts.push(`service: ${name.slice(0, 80)}`);

    const description = (raw.description ?? '').trim().slice(0, MAX_DESCRIPTION);
    if (description) {
      const issue = moneyIssue('services.description', description, corpus);
      if (issue) issues.push(issue);
    }

    const url = (raw.url ?? '').trim();
    if (url && !isKnownUrl(url, facts)) {
      issues.push({
        field: 'services.url',
        message: `URL услуги «${url.slice(0, 120)}» не встречается в снимке.`,
      });
      continue;
    }

    graph.push({
      '@type': 'Service',
      name,
      ...(description ? { description } : {}),
      ...(url ? { url } : {}),
    });
  }

  const faqItems: AxJsonLdNode[] = [];
  for (const raw of (plan.faq ?? []).slice(0, MAX_FAQ)) {
    const question = (raw.question ?? '').trim().slice(0, MAX_QUESTION);
    const answer = (raw.answer ?? '').trim().slice(0, MAX_ANSWER);
    if (!question || !answer) {
      issues.push({ field: 'faq', message: 'Вопрос или ответ FAQ пустой.' });
      continue;
    }
    if (!isFactualText(question, corpus)) {
      issues.push({
        field: 'faq.question',
        message: `Вопрос «${question.slice(0, 80)}» не встречается на странице. FAQPage описывает реальные вопросы сайта.`,
      });
      continue;
    }
    const issue = moneyIssue('faq.answer', answer, corpus);
    if (issue) {
      issues.push(issue);
      continue;
    }
    usedFacts.push(`faq: ${question.slice(0, 80)}`);
    faqItems.push({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    });
  }

  if (faqItems.length > 0) {
    graph.push({ '@type': 'FAQPage', mainEntity: faqItems });
  }

  if (graph.length === 0) {
    issues.push({
      field: 'graph',
      message: 'Ни одной сущности не собрано: нужна хотя бы организация, услуга или FAQ из фактов страницы.',
    });
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: { '@context': 'https://schema.org', '@graph': graph }, usedFacts };
}
