'use client';
import { useState } from 'react';
import { TELEGRAM } from '@/lib/header-nav';

export default function DeveloperForm() {
  const [status, setStatus] = useState('');
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body = {
      name: fd.get('name'),
      phone: fd.get('phone'),
      house: fd.get('house'),
      booking: fd.get('booking'),
      turnover: 'unknown',
      source: 'developer',
    };
    const res = await fetch('/api/lead/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    setStatus(res.ok ? 'Отправлено' : 'Ошибка');
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3 max-w-md">
      <input name="name" placeholder="Имя" required className="w-full bg-agentos-card border border-agentos-line p-2 rounded text-agentos-ink placeholder:text-agentos-subtle" />
      <input name="phone" placeholder="Телефон" required className="w-full bg-agentos-card border border-agentos-line p-2 rounded text-agentos-ink placeholder:text-agentos-subtle" />
      <input name="house" placeholder="Название гестхауса" required className="w-full bg-agentos-card border border-agentos-line p-2 rounded text-agentos-ink placeholder:text-agentos-subtle" />
      <input name="booking" placeholder="Ссылка на Booking (опц.)" className="w-full bg-agentos-card border border-agentos-line p-2 rounded text-agentos-ink placeholder:text-agentos-subtle" />
      <button className="px-4 py-2 bg-agentos-ink text-agentos-bg rounded">Отправить</button>
      <a
        href={TELEGRAM}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 text-[13px] text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink"
      >
        Написать в Telegram
      </a>
      <p>{status}</p>
    </form>
  );
}
