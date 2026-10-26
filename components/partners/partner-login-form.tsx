'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loginPartnerAccount } from '@/lib/partners/client';

/**
 * Вход в кабинет партнёра.
 *
 * Сервер сверяет scrypt-хеш и ставит HttpOnly-куку; клиент не хранит ни токен,
 * ни пароль. Ошибка одна на оба поля — не подсказываем, существует ли партнёр.
 */

export function PartnerLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPending(true);

    const result = await loginPartnerAccount({ email, password });

    if (!result.ok) {
      setError(result.error || 'Не удалось войти');
      setPending(false);
      return;
    }

    router.replace('/partners/dashboard');
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Input
        label="Email"
        name="email"
        type="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="you@studio.ge"
        autoComplete="email"
        inputMode="email"
      />

      <Input
        label="Пароль"
        name="password"
        type="password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Пароль партнёра"
        autoComplete="current-password"
      />

      {error && (
        <p
          className="mb-4 rounded-control border border-agentos-down/40 bg-agentos-down/5 px-3 py-2 text-[13px] leading-[1.5] text-agentos-down"
          role="alert"
        >
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="w-full" isLoading={pending} disabled={pending}>
        {pending ? 'Проверяю…' : 'Войти в кабинет'}
      </Button>

      <p className="mt-4 text-center text-[13px] text-agentos-muted">
        Ещё не партнёр?{' '}
        <Link href="/partners" className="font-medium text-agentos-ink underline underline-offset-4">
          Присоединиться
        </Link>
      </p>
    </form>
  );
}
