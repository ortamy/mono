'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import { KNOWLEDGE_BASE } from '@/lib/dashboard-mock';
import { cn } from '@/lib/utils';
import { Card, Eyebrow } from './ui';

const TIPS = [
  'Цены и границы «от» по каждой услуге',
  'Часы работы, выходные и адрес',
  'Способы записи: телефон, WhatsApp, форма',
  'Правила переноса и отмены приёма',
];

const INITIAL_SAVED_AT = '21 октября, 18:42';

export function KnowledgePanel() {
  const [content, setContent] = useState(KNOWLEDGE_BASE);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  /**
   * Сохранение пока имитация: реального запроса в Supabase нет, поэтому
   * подтверждение — alert, как оговорено в задаче. Время форматируется только
   * по клику, иначе SSR и клиент разошлись бы в разметке.
   */
  function save() {
    window.alert('Сохранено');
    setDirty(false);
    setSavedAt(new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      save();
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-start">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Прайс-лист и правила</h2>
            <p className="mt-1 max-w-[460px] text-[13px] leading-[1.55] text-agentos-muted">
              Агент отвечает клиентам только по этому тексту — без домыслов и придуманных цен.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-agentos-faint">
            <span
              className={cn('h-1.5 w-1.5 rounded-full', dirty ? 'bg-agentos-ink' : 'bg-agentos-up')}
              aria-hidden="true"
            />
            {dirty ? 'Есть несохранённые изменения' : 'Все изменения сохранены'}
          </span>
        </div>

        <div className="px-5 py-5 sm:px-6">
          <label
            htmlFor="knowledge-base"
            className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.08em] text-agentos-faint"
          >
            Текст базы знаний
          </label>
          <textarea
            id="knowledge-base"
            ref={textareaRef}
            value={content}
            onChange={(event) => {
              setContent(event.target.value);
              setDirty(event.target.value !== KNOWLEDGE_BASE);
            }}
            onKeyDown={handleKeyDown}
            rows={14}
            aria-describedby="knowledge-hint"
            className="min-h-[340px] w-full resize-y rounded-[8px] border border-agentos-line bg-agentos-bg px-4 py-3.5 text-[14px] leading-[1.75] text-agentos-ink outline-none transition-colors duration-200 placeholder:text-agentos-faint focus:border-agentos-graphite focus:bg-agentos-card focus-visible:ring-2 focus-visible:ring-agentos-ink/10"
          />
          <p id="knowledge-hint" className="mt-2 text-[11px] leading-[1.5] text-agentos-faint">
            Пишите короткими блоками: агент цитирует их почти дословно.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-agentos-line px-5 py-4 sm:px-6">
          <p className="text-[11px] leading-[1.5] text-agentos-faint">
            {savedAt ? `Сохранено в ${savedAt}` : `Последнее сохранение — ${INITIAL_SAVED_AT}`} ·{' '}
            {content.trim().length} символов
          </p>
          <div className="flex items-center gap-3">
            <span className="hidden text-[11px] text-agentos-faint sm:inline">Ctrl / ⌘ + Enter</span>
            <button
              type="button"
              onClick={save}
              className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white transition-all duration-200 hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card active:scale-[0.98]"
            >
              Сохранить изменения
            </button>
          </div>
        </div>
      </Card>

      <Card className="h-fit lg:sticky lg:top-6">
        <div className="border-b border-agentos-line px-5 py-4 sm:px-6">
          <Eyebrow>Проверьте текст</Eyebrow>
          <h2 className="mt-2 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
            Что агент берёт в ответ
          </h2>
        </div>
        <ul className="space-y-3 px-5 py-5 sm:px-6">
          {TIPS.map((tip) => (
            <li key={tip} className="flex items-start gap-2.5 text-[13px] leading-[1.55] text-agentos-graphite">
              <Check size={14} strokeWidth={2} className="mt-[3px] shrink-0 text-agentos-ink" aria-hidden="true" />
              {tip}
            </li>
          ))}
        </ul>
        <p className="border-t border-agentos-line px-5 py-4 text-[12px] leading-[1.6] text-agentos-muted sm:px-6">
          Если ответа нет в тексте, агент честно скажет об этом и предложит оставить телефон.
        </p>
      </Card>
    </div>
  );
}
