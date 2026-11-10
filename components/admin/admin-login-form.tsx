'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CircleAlert, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { LanguageToggle } from '@/components/i18n/language-toggle';
import { adminLogin, adminSession } from '@/lib/admin/client';
import { useAdminI18n } from './i18n';

/**
 * Форма входа в админку.
 *
 * Здесь нет ни логина, ни пароля из env: проверка идёт в /api/admin/login, а
 * браузер получает HttpOnly-куку. Поэтому исходники страницы не выдают
 * учётные данные даже тому, кто откроет DevTools.
 *
 * Уже вошедшего администратора форма сразу уводит в панель, чтобы /admin/login
 * не оставался вторым «рабочим» экраном.
 */

function resolveNextPath(): string {
  if (typeof window === 'undefined') return '/admin';

  const raw = new URLSearchParams(window.location.search).get('next') ?? '';
  // Разрешаем только известные адреса админки: открытый редирект через
  // ?next=https://evil.example не должен работать.
  if (raw.endsWith('/admin/leads')) return '/admin/leads';
  if (raw.endsWith('/admin/content')) return '/admin/content';
  if (raw.endsWith('/admin/roadmap')) return '/admin/roadmap';
  if (raw.endsWith('/admin/education')) return '/admin/education';
  // Документация переехала в админку: старый `next=/docs` и новый
  // `/admin/docs` ведут на один маршрут без хвостового слэша и query.
  const path = raw.split(/[?#]/, 1)[0].replace(/\/$/, '');
  if (path === '/docs' || path === '/admin/docs') return '/admin/docs';
  return '/admin';
}

export default function AdminLoginForm() {
  const router = useRouter();
  const { t } = useAdminI18n();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;

    adminSession()
      .then((session) => {
        if (cancelled) return;

        if (!session.available) {
          setUnavailable(true);
          return;
        }
        if (session.authenticated) {
          router.replace(resolveNextPath());
        }
      })
      .catch(() => {
        // Проверка не удалась — остаёмся на форме, она сама покажет ошибку при входе.
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const trimmedLogin = login.trim();
    if (!trimmedLogin || !password) {
      setError(t.login.requiredError);
      return;
    }

    setSubmitting(true);
    setError('');
    setUnavailable(false);

    const result = await adminLogin(trimmedLogin, password);

    if (result.ok) {
      router.replace(resolveNextPath());
      router.refresh();
      return;
    }

    setError(result.error ?? t.login.failedDefault);
    // Подсказка про статический хостинг уже показана до отправки; после
    // неудачной попытки важнее текст ошибки, а не два похожих абзаца подряд.
    setUnavailable(false);
    setSubmitting(false);
  }

  return (
    <main className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <div className="mx-auto flex min-h-screen w-full max-w-[1080px] flex-col px-5 py-7 sm:px-8">
        <header className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="text-[16px] font-semibold tracking-[-0.5px] transition-opacity hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
          >
            mono.<span className="text-agentos-muted"> / admin</span>
          </Link>
          <div className="flex items-center gap-3">
            <LanguageToggle label={t.common.languageLabel} />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[12px] text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
            >
              <ArrowLeft size={13} strokeWidth={1.7} aria-hidden="true" />
              {t.common.backToSite}
            </Link>
          </div>
        </header>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">
            <div className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-7">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-muted"
                aria-hidden="true"
              >
                <LockKeyhole size={18} strokeWidth={1.7} />
              </span>

              <h1 className="mt-4 text-[22px] font-semibold tracking-[-0.6px]">{t.login.title}</h1>
              <p className="mt-1.5 text-[13px] leading-[1.6] text-agentos-muted">
                {t.login.intro}
              </p>

              {/* method="post" — страховка до гидратации: без JS форма не должна
                  отправлять пароль в query string. Проверка всё равно идёт fetch'ем. */}
              <form onSubmit={handleSubmit} method="post" className="mt-6 space-y-4" noValidate>
                <div>
                  <label htmlFor="admin-login" className="block text-[12px] font-medium text-agentos-graphite">
                    {t.login.loginLabel}
                  </label>
                  <input
                    id="admin-login"
                    name="login"
                    type="text"
                    autoComplete="username"
                    autoFocus
                    value={login}
                    onChange={(event) => {
                      setLogin(event.target.value);
                      if (error) setError('');
                    }}
                    disabled={submitting}
                    aria-invalid={error ? true : undefined}
                    className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-bg px-3.5 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                    placeholder="admin"
                  />
                </div>

                <div>
                  <label htmlFor="admin-password" className="block text-[12px] font-medium text-agentos-graphite">
                    {t.login.passwordLabel}
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="admin-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        if (error) setError('');
                      }}
                      disabled={submitting}
                      aria-invalid={error ? true : undefined}
                      className="h-11 w-full rounded-control border border-agentos-line bg-agentos-bg pl-3.5 pr-11 text-[14px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? t.login.hidePassword : t.login.showPassword}
                      title={showPassword ? t.login.hidePassword : t.login.showPassword}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-agentos-subtle transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-inset"
                    >
                      {showPassword ? (
                        <EyeOff size={16} strokeWidth={1.7} aria-hidden="true" />
                      ) : (
                        <Eye size={16} strokeWidth={1.7} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-control border border-agentos-down/30 bg-agentos-down/5 px-3 py-2.5 text-[12px] leading-[1.55] text-agentos-down"
                  >
                    <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{t.errors.map(error)}</span>
                  </div>
                )}

                {unavailable && (
                  <p className="rounded-control border border-agentos-line bg-agentos-soft/60 px-3 py-2.5 text-[11.5px] leading-[1.55] text-agentos-subtle">
                    {t.login.unavailableBefore}
                    <code className="font-mono">{t.login.unavailableCode}</code>
                    {t.login.unavailableAfter}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-70"
                >
                  {submitting ? (
                    <>
                      <ThinkingOrb state="working" size={20} label="Загрузка" />
                      {t.login.submitting}
                    </>
                  ) : (
                    t.login.submit
                  )}
                </button>
              </form>
            </div>

            <p className="mt-4 text-center text-[11px] leading-[1.6] text-agentos-subtle">
              {t.login.notStaff}{' '}
              <Link href="/dashboard" className="underline underline-offset-2 hover:text-agentos-ink">
                {t.login.clientCabinetLink}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
