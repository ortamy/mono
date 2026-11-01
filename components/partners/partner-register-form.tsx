'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PARTNER_COPY } from '@/components/partners/partner-copy';
import { registerPartnerAccount } from '@/lib/partners/client';
import type { PartnerLang } from '@/lib/partner-tiers';

/**
 * Форма регистрации партнёра на /partners и /en/partners.
 *
 * После успеха сервер уже поставил HttpOnly-куку сессии, поэтому достаточно
 * перейти в кабинет: повторный вход не нужен. Ошибки показываем текстом над
 * кнопкой — отдельный toast здесь избыточен.
 *
 * Подписи берутся из общего словаря по `lang`. Кабинет один и он русский
 * (`/partners/dashboard`), поэтому с английской страницы после регистрации
 * партнёр попадает туда же: кабинет — отдельный авторизованный продукт, его
 * локализация в эту задачу не входит.
 */
export function PartnerRegisterForm({ lang }: { lang: PartnerLang }) {
  const router = useRouter();
  const copy = PARTNER_COPY[lang].register;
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
      setError(result.error || copy.errorFallback);
      setPending(false);
      return;
    }

    // replace: возвращаться на форму после регистрации незачем.
    router.replace('/partners/dashboard');
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Input
        label={copy.name}
        name="name"
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={copy.namePlaceholder}
        autoComplete="name"
      />

      <Input
        label={copy.email}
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
        label={copy.password}
        name="password"
        type="password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder={copy.passwordPlaceholder}
        autoComplete="new-password"
        helper={copy.passwordHelper}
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
        {pending ? copy.pending : copy.submit}
      </Button>

      <p className="mt-3 text-center text-[12px] leading-[1.5] text-agentos-subtle">
        {copy.disclaimer}
      </p>
    </form>
  );
}
