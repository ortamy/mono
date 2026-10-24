'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { signIn, signInDemo, signUp } from '@/lib/accounts/browser';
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
  const [demoPending, setDemoPending] = React.useState(false);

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

  /**
   * Демо-вход: креды уже известны (lib/accounts/demo), сервер сам создаёт
   * демо-аккаунт при первом обращении. Форму не заполняем — иначе человек
   * увидит пароль демо-клиники в поле и решит, что это его аккаунт.
   */
  async function handleDemo() {
    setError('');
    setDemoPending(true);

    try {
      await signInDemo();
      router.replace('/dashboard');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Не удалось открыть демо-кабинет');
      setDemoPending(false);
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

      {/* Демо — только на входе: на регистрации он отвлекал бы от создания аккаунта. */}
      {!isRegister && (
        <>
          <div className="my-5 flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-agentos-line" />
            <span className="text-[12px] text-agentos-subtle">или</span>
            <span className="h-px flex-1 bg-agentos-line" />
          </div>

          <button
            type="button"
            onClick={handleDemo}
            disabled={demoPending || pending}
            aria-busy={demoPending}
            className="flex w-full items-center justify-center gap-2 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3 text-[14px] font-medium text-agentos-graphite transition-colors hover:bg-agentos-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-agentos-ink disabled:pointer-events-none disabled:opacity-60"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            {demoPending ? 'Открываю демо-кабинет…' : 'Войти в демо-кабинет'}
          </button>

          <p className="mt-2 text-center text-[12px] italic leading-[1.5] text-agentos-subtle">
            Без регистрации, с тестовыми данными
          </p>
        </>
      )}
    </form>
  );
}
