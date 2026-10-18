'use client';

import { FileSearch, Plug, Rocket, Settings, TestTube } from 'lucide-react';

const TIMELINE = [
  { day: 'День 1–3', title: 'Аудит и база знаний', desc: 'Разбираем сценарии, статьи и тон ответов магазина.', icon: FileSearch },
  { day: 'День 4–7', title: 'Интеграции', desc: 'Подключаем 1С, WhatsApp, Telegram и чат на сайте.', icon: Plug },
  { day: 'День 8–12', title: 'Обучение на диалогах', desc: 'Гоняем агента на реальных вопросах, правим порог уверенности.', icon: Settings },
  { day: 'День 13–14', title: 'Тест с оператором', desc: 'Сверяем эскалации и фиксируем приёмку качества.', icon: TestTube },
  { day: 'День 15', title: 'Запуск 24/7', desc: 'Агент отвечает сам, спорное уходит оператору с контекстом.', icon: Rocket },
];

export function SupportTimeline() {
  return (
    <section aria-labelledby="sf-tl-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="sf-tl-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Внедрение за 15 дней
      </h2>
      <ol className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {TIMELINE.map((s) => (
          <li key={s.day} className="d-card p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
              <s.icon size={17} strokeWidth={1.6} />
            </span>
            <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.06em] d-faint tabular-nums">{s.day}</p>
            <p className="mt-1 text-[14px] font-semibold text-[var(--d-ink)]">{s.title}</p>
            <p className="mt-1 text-[13px] leading-[1.55] d-muted">{s.desc}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
