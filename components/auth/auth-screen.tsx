import type { Metadata } from 'next';
import Link from 'next/link';

import { AuthForm } from '@/components/auth/auth-form';
import { FREE_DIALOGS } from '@/lib/accounts/types';
import { WIDGET_PLANS } from '@/data/agent-packages';

/**
 * Каркас экранов входа и регистрации: слева смысл продукта, справа форма.
 *
 * Экран сознательно без маркетингового хедера и футера: человек пришёл
 * завершить действие, а не читать про компанию. Обратная ссылка на сайт —
 * единственный выход наружу.
 */

const STEPS = [
  'Регистрация: email и пароль — 30 секунд.',
  'Онбординг: название клиники и база знаний.',
  'Скрипт: копируете одну строку и вставляете на сайт.',
];

export function AuthScreen({
  mode,
  title,
  subtitle,
}: {
  mode: 'register' | 'login';
  title: string;
  subtitle: string;
}) {
  const isRegister = mode === 'register';
  const starter = WIDGET_PLANS[0];

  return (
    <main className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <div className="mx-auto flex min-h-screen w-full max-w-[1080px] flex-col px-5 py-8 sm:px-8">
        <header className="flex items-center justify-between">
          <Link href="/" className="text-[15px] font-semibold tracking-tight">
            Mono
          </Link>
          <Link
            href="/pricing"
            className="text-[13px] text-agentos-muted underline underline-offset-4 hover:text-agentos-ink"
          >
            Тарифы
          </Link>
        </header>

        <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[1fr_minmax(360px,440px)] lg:gap-16">
          <section className="max-w-[520px]">
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-agentos-faint">
              AI-консьерж для клиник
            </p>
            <h1 className="mt-3 text-[32px] font-semibold leading-[1.15] tracking-tight sm:text-[40px]">
              Отвечает на вопросы пациентов, пока вы лечите
            </h1>
            <p className="mt-4 text-[15px] leading-[1.65] text-agentos-subtle">
              {isRegister
                ? `Заведите аккаунт сами: ключ выдаётся сразу, первые ${FREE_DIALOGS} диалогов — бесплатно, без звонков и переписок с менеджером.`
                : 'Войдите, чтобы посмотреть базу знаний, подключить тариф и скопировать скрипт.'}
            </p>

            <ul className="mt-8 space-y-3">
              {STEPS.map((step, index) => (
                <li key={step} className="flex items-start gap-3 text-[14px] leading-[1.55] text-agentos-subtle">
                  <span
                    aria-hidden
                    className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full border border-agentos-line bg-agentos-card text-[11px] font-semibold text-agentos-graphite"
                  >
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ul>

            {starter && (
              <p className="mt-8 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3 text-[13px] leading-[1.6] text-agentos-muted">
                Бесплатно — {starter.free_messages} диалогов. Дальше тариф «{starter.title}» — {starter.price}{' '}
                {starter.term}.
              </p>
            )}
          </section>

          <section className="rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8">
            <h2 className="text-[22px] font-semibold tracking-tight">{title}</h2>
            <p className="mt-2 mb-6 text-[13px] leading-[1.6] text-agentos-muted">{subtitle}</p>
            <AuthForm mode={mode} />
          </section>
        </div>
      </div>
    </main>
  );
}

export function authMetadata(title: string, description: string): Metadata {
  return {
    title,
    description,
    // Личные экраны в поиске не нужны: там нет контента для пользователя из выдачи.
    robots: { index: false, follow: true },
  };
}
