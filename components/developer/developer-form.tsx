'use client';
import { useState } from 'react';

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
      <input name="name" placeholder="Имя" required className="w-full border border-[var(--d-line)] bg-[var(--d-surface)] text-[var(--d-ink)] p-2 rounded focus:border-[var(--d-ink)]" />
      <input name="phone" placeholder="Телефон" required className="w-full border border-[var(--d-line)] bg-[var(--d-surface)] text-[var(--d-ink)] p-2 rounded focus:border-[var(--d-ink)]" />
      <input name="house" placeholder="Название гестхауса" required className="w-full border border-[var(--d-line)] bg-[var(--d-surface)] text-[var(--d-ink)] p-2 rounded focus:border-[var(--d-ink)]" />
      <input name="booking" placeholder="Ссылка на Booking (опц.)" className="w-full border border-[var(--d-line)] bg-[var(--d-surface)] text-[var(--d-ink)] p-2 rounded focus:border-[var(--d-ink)]" />
      <button className="px-4 py-2 bg-[var(--d-ink)] text-[var(--d-bg)] rounded">Отправить</button>
      <p>{status}</p>
    </form>
  );
}
