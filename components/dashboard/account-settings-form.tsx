'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';

import { ThinkingOrb } from '@/components/admin/ThinkingOrb';
import { saveAccount } from '@/lib/accounts/browser';
import { useDashboardSession } from './dashboard-session';

/**
 * Настройки аккаунта: домен сайта.
 *
 * Домен — не косметика: без него серверный запуск агента отвечает
 * `400 no-domain`. Поле намеренно не блокирует сохранение из-за формата:
 * `saveAccount` отправляет строку как есть, а сервер нормализует её
 * (`normalizeDomain`: схема, `www.` и путь отбрасываются). Поэтому клиентская
 * проверка мягкая — пустое поле допустимо (сброс домена), а формат показан
 * подсказкой, а не ошибкой.
 *
 * Исходное значение берём из снимка `AuthGate`: дочерние элементы монтируются
 * уже после загрузки сессии, поэтому форма стартует с реальным доменом и не
 * мигает пустым полем.
 */

const DOMAIN_FORMAT_HINT = 'example.com — без https:// и пути';
const DOMAIN_PURPOSE_HINT = 'Домен нужен, чтобы агент мог запускаться на вашем сайте';
const EMPTY_DOMAIN_HINT = 'Пустое поле сбрасывает домен.';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export default function AccountSettingsForm() {
  const snapshot = useDashboardSession();
  const initialDomain = snapshot?.account?.domain ?? '';

  const [domain, setDomain] = useState(initialDomain);
  const [currentDomain, setCurrentDomain] = useState(initialDomain);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [error, setError] = useState('');

  const saving = status === 'saving';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setStatus('saving');
    setError('');

    try {
      const next = await saveAccount({ domain: domain.trim() });
      const savedDomain = next.account?.domain ?? '';

      // Сервер вернул нормализованное значение — показываем именно его, чтобы
      // после сохранения поле не хранило «https://example.com/path» в том виде,
      // в каком пользователь его ввёл.
      setCurrentDomain(savedDomain);
      setDomain(savedDomain);
      setStatus('saved');
    } catch (cause) {
      setStatus('error');
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить домен');
    }
  }

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <div className="mx-auto w-full max-w-[760px] px-5 py-10 sm:px-8 sm:py-14">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-eyebrow uppercase text-agentos-subtle">Аккаунт</p>
            <h1 className="mt-2 text-h2 text-agentos-ink">Настройки</h1>
            <p className="mt-3 max-w-[520px] text-body text-agentos-muted">
              Укажите домен сайта — и агент сможет отвечать посетителям именно на нём.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-4 text-ui font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />
            Назад
          </Link>
        </header>

        <form
          onSubmit={handleSubmit}
          className="mt-8 rounded-agentos border border-agentos-line bg-agentos-card"
        >
          <div className="border-b border-agentos-line px-5 py-4 sm:px-6">
            <h2 className="text-h3 text-agentos-ink">Домен сайта</h2>
            <p className="mt-2 text-small text-agentos-muted">{DOMAIN_PURPOSE_HINT}</p>
          </div>

          <div className="px-5 py-5 sm:px-6">
            {currentDomain ? (
              <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2 rounded-control border border-agentos-line bg-agentos-bg px-3.5 py-3">
                <span className="text-caption text-agentos-muted">Текущий домен</span>
                <span className="break-all font-mono text-small text-agentos-ink">{currentDomain}</span>
              </div>
            ) : null}

            <label htmlFor="account-domain" className="block text-caption font-medium text-agentos-ink">
              Домен
            </label>
            <input
              id="account-domain"
              name="domain"
              type="text"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              maxLength={190}
              value={domain}
              disabled={saving}
              onChange={(event) => {
                setDomain(event.target.value);
                if (status !== 'saving') setStatus('idle');
              }}
              placeholder="example.com"
              aria-describedby="account-domain-hint"
              className="mt-2 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3.5 text-small text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink disabled:cursor-not-allowed disabled:opacity-60"
            />
            <p id="account-domain-hint" className="mt-2 text-caption text-agentos-subtle">
              {domain.trim() ? DOMAIN_FORMAT_HINT : EMPTY_DOMAIN_HINT}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                aria-busy={saving}
                className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                {saving ? (
                  <ThinkingOrb state="working" size={20} label="Сохранение" decorative />
                ) : null}
                <span>Сохранить</span>
              </button>

              {status === 'saved' ? (
                <p role="status" className="inline-flex items-center gap-1.5 text-caption text-agentos-upText">
                  <CheckCircle2 size={14} strokeWidth={1.8} aria-hidden="true" />
                  Сохранено
                </p>
              ) : null}

              {status === 'error' ? (
                <p role="alert" className="text-caption text-agentos-down">
                  {error}
                </p>
              ) : null}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
