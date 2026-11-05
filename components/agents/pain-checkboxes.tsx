/** Чекбоксы боли /ai-agents — сверху под Hero, сбор сигналов для даталаера. */
'use client';

import { useState } from 'react';

/** Тексты чекбоксов (русификация/англ можно вынести в locale, оставим здесь для скорости). */
const checkboxLabels = {
  ru: [
    'У меня есть чат-бот, но он плохо отвечает',
    'Менеджеры не успевают отвечать ночью',
    'У меня 2+ оператора тонут в одинаковых вопросах',
  ],
  en: [
    'I have a chat-bot but it answers poorly',
    'Managers can\'t answer at night',
    'I have 2+ operators drowning in the same questions',
  ],
};

interface PainCheckboxesProps {
  lang?: 'ru' | 'en';
}

/** Рендерим 3 чекбокса кастомного стиля (agentos).* */
export default function PainCheckboxes({ lang = 'ru' }: PainCheckboxesProps) {
  const [checked, setChecked] = useState<boolean[]>([false, false, false]);

  const handleChange = (i: number) => {
    setChecked((prev) => {
      const next = [...prev];
      next[i] = !next[i];
      // simple console signal – в прод можно заменить на dataLayer send
      console.log('[PainCheckboxes] checked:', i, 'value:', prev[i], 'newState:', next[i]);
      return next;
    });
  };

  const labels = lang === 'ru' ? checkboxLabels.ru : checkboxLabels.en;

  return (
    <div className="mb-12 md:mb-20">
      <p className="text-[11px] uppercase tracking-[0.1em] d-faint mb-4">
        Какие боли знакомы вашему бизнесу?
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {['0', '1', '2'].map((_, i) => (
          <div
            key={i}
            className="
              rounded-lg border
              p-4 text-left
              transition-all duration-200
              hover:border-[var(--d-ink)] hover:bg-[var(--d-soft)]
              focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--d-ink)]
            "
            role="button"
            tabIndex={0}
            onClick={() => handleChange(i)}
            onKeyDown={(e: React.KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleChange(i);
              }
            }}
          >
            <input
              type="checkbox"
              checked={checked[i]}
              onChange={() => handleChange(i)}
              className="sr-only peer"
              id={`pain-${i}`}
            />
            <label
              htmlFor={`pain-${i}`}
              className="
                text-sm leading-relaxed
                peer-checked:font-medium
                peer-checked:text-[var(--d-ink)]
                peer-focus-visible:outline-none
              "
            >
              {labels[i]}
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}