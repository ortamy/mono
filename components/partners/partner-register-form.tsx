'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { registerPartnerAccount } from '@/lib/partners/client';

/**
 * Форма регистрации партнёра на /partners.
 *
 * После успеха сервер уже поставил HttpOnly-куку сессии, поэтому достаточно
 * перейти в кабинет: повторный вход не нужен. Ошибки показываем текстом над
 * кнопкой — отдельный toast здесь избыточен.
 */

export function PartnerRegisterForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPending(true);

    const result = await registerPartnerAccount({ name, email, password });

    if (!result.ok) {
      setError(result.error || 'Не удалось зарегистрироваться');
      setPending(false);
      return;
    }

    // replace: возвращаться на форму после регистрации незачем.
    router.replace('/partners/dashboard');
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Input
        label="Имя"
        name="name"
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Как к вам обращаться"
        autoComplete="name"
      />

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
        placeholder="Минимум 8 символов"
        autoComplete="new-password"
        helper="Пароль хранится только в виде хеша."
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
        {pending ? 'Создаю кабинет…' : 'Стать партнёром'}
      </Button>

      <p className="mt-3 text-center text-[12px] leading-[1.5] text-agentos-subtle">
        Регистрируясь, вы принимаете условия программы: от 20% до 30% с платежей за виджеты, и от 10% до 15% за внедрения Agent OS.
      </p>
    </form>
  );
}
