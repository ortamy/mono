'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { signIn, signUp } from '@/lib/accounts/browser';
import { FREE_DIALOGS } from '@/lib/accounts/types';

/**
 * Форма регистрации и входа.
 *
 * Одна на два экрана: различается только набором полей и текстами, поэтому
 * логика отправки, ошибок и редиректа живёт в одном месте и не расходится.
 *
 * После успеха сразу ведём в /dashboard: там онбординг, который и есть
 * продолжение регистрации (название клиники → база знаний → скрипт).
 */

type Mode = 'register' | 'login';

interface AuthFormProps {
  mode: Mode;
}

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [clinicName, setClinicName] = React.useState('');
  const [error, setError] = React.useState('');
  const [pending, setPending] = React.useState(false);

  const isRegister = mode === 'register';

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPending(true);

    try {
      if (isRegister) {
        await signUp({ email, password, clinicName });
      } else {
        await signIn(email, password);
      }
      // replace, а не push: возвращаться на форму входа из кабинета не нужно.
      router.replace('/dashboard');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Не удалось выполнить запрос');
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      {isRegister && (
        <Input
          label="Название клиники"
          name="clinicName"
          value={clinicName}
          onChange={(event) => setClinicName(event.target.value)}
          placeholder="Dental House"
          autoComplete="organization"
          helper="Попадёт в приветствие консьержа. Можно изменить позже."
        />
      )}

      <Input
        label="Рабочий email"
        name="email"
        type="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="owner@clinic.ge"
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
        placeholder="Минимум 8 символов"
        autoComplete={isRegister ? 'new-password' : 'current-password'}
        helper={isRegister ? 'Минимум 8 символов. Пароль хранится только в виде хеша.' : undefined}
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
        {pending ? 'Секунду…' : isRegister ? `Создать аккаунт и получить ${FREE_DIALOGS} диалогов` : 'Войти в кабинет'}
      </Button>

      <p className="mt-4 text-center text-[13px] text-agentos-muted">
        {isRegister ? (
          <>
            Уже есть аккаунт?{' '}
            <Link href="/login" className="font-medium text-agentos-ink underline underline-offset-4">
              Войти
            </Link>
          </>
        ) : (
          <>
            Нет аккаунта?{' '}
            <Link href="/register" className="font-medium text-agentos-ink underline underline-offset-4">
              Зарегистрироваться
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
