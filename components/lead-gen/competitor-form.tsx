'use client';

/**
 * Шаг «Сравнение с конкурентом»: ввод URL конкурента перед оплатой $49.
 *
 * Почему отдельный шаг, а не поле внутри чекаута: URL конкурента — это решение
 * о покупке, а не платёжные данные. Пока человек его не ввёл, показывать email
 * и согласие рано: он ещё может передумать, и лишняя форма только добавит
 * трения. После валидации модалка переходит в общий чекаут с
 * `planId: 'aeo_competitor'` и уже введённым URL.
 *
 * Валидация зеркалит сервер (`lib/competitor/url.ts`), но здесь она нужна для
 * быстрого ответа: сервер всё равно проверит URL и вернёт 400 на мусор.
 */

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowRight, Globe } from 'lucide-react';

import type { CompetitorUpsellCopy } from '@/data/competitor-upsell';
import { cn } from '@/lib/utils';

const PRIMARY_CTA =
  'inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:pointer-events-none disabled:opacity-60';

interface CompetitorFormProps {
  copy: CompetitorUpsellCopy;
  /** `$49` из серверного каталога — не хардкод в подписи. */
  priceLabel: string;
  /** Сайт клиента: тот же адрес нельзя ввести как конкурента. */
  ownUrl: string;
  onSubmit: (url: string) => void;
}

/** Приводит ввод к URL и отвечает «похоже на публичный сайт?». */
function parseSite(value: string): { ok: true; origin: string } | { ok: false } {
  const raw = value.trim();
  if (!raw || raw.length > 500) return { ok: false };

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false };
  if (url.username || url.password) return { ok: false };

  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.length < 4) return { ok: false };

  return { ok: true, origin: url.origin.toLowerCase() };
}

export default function CompetitorForm({
  copy,
  priceLabel,
  ownUrl,
  onSubmit,
}: CompetitorFormProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Шаг открылся по клику на третью кнопку: фокус на поле, но без автофокуса
  // при первом рендере модалки (иначе на мобильном сразу выезжает клавиатура).
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const parsed = parseSite(value);
    if (!parsed.ok) {
      setError(copy.urlError);
      return;
    }

    const own = ownUrl ? parseSite(ownUrl) : null;
    if (own?.ok && own.origin === parsed.origin) {
      setError(copy.sameSiteError);
      return;
    }

    setError('');
    onSubmit(parsed.origin);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto flex w-full max-w-[440px] flex-col gap-4">
      <div className="text-center">
        <p className="text-h3 font-semibold text-agentos-ink">{copy.formTitle}</p>
        <p className="mt-1 text-small text-agentos-muted">{copy.formBody}</p>
      </div>

      <div className="rounded-agentos border border-agentos-line bg-agentos-bg p-4">
        <label htmlFor="competitor-url" className="text-eyebrow uppercase text-agentos-subtle">
          {copy.urlLabel}
        </label>
        <div className="relative mt-1.5">
          <Globe
            size={16}
            strokeWidth={1.8}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-agentos-subtle"
          />
          <input
            ref={inputRef}
            id="competitor-url"
            name="competitor-url"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            value={value}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              setValue(event.target.value);
              if (error) setError('');
            }}
            placeholder={copy.urlPlaceholder}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'competitor-url-error' : 'competitor-url-hint'}
            className={cn(
              'h-11 w-full rounded-control border bg-agentos-card pl-9 pr-3 font-mono text-small text-agentos-ink placeholder:text-agentos-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
              error ? 'border-agentos-down' : 'border-agentos-line',
            )}
          />
        </div>
        <p id="competitor-url-hint" className="mt-1 text-meta text-agentos-subtle">
          {copy.urlHint}
        </p>
        {error ? (
          <p id="competitor-url-error" role="alert" className="mt-1 text-caption text-agentos-down">
            {error}
          </p>
        ) : null}

        <button type="submit" className={cn(PRIMARY_CTA, 'mt-3')}>
          {copy.submit.replace('{price}', priceLabel)}
          <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
        </button>
        <p className="mt-2 text-center text-meta text-agentos-subtle">
          {copy.priceNote.replace('{price}', priceLabel)}
        </p>
      </div>
    </form>
  );
}
