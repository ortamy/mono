'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, ListTodo, Loader2, RefreshCw } from 'lucide-react';

import { fetchAdminBacklog } from '@/lib/admin/client';
import { markdownToHtml } from '@/lib/markdown';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';

/**
 * «Бэклог»: read-only-просмотр `docs/01-product/ROADMAP.md`.
 *
 * Панель повторяет документ, а не пересобирает его в дашборд: заголовки,
 * списки, таблицы и цитаты приходят из общего `markdownToHtml` — того же
 * рендерера, что у блога и `/docs`. Поэтому правка roadmap в репозитории не
 * требует второй копии текста в TSX и не расходится с опубликованной
 * документацией.
 *
 * Данные запрашиваются один раз — при первом открытии вкладки (`active`), а не
 * при монтировании: панели админки живут скрытыми (`hidden`), и общий запрос
 * на старте тратил бы трафик на всех страницах. Кнопка «Обновить» перечитывает
 * файл: roadmap меняется чаще, чем пересобирается сайт.
 *
 * Текст отрисован через `dangerouslySetInnerHTML`, но безопасно: `markdownToHtml`
 * экранирует весь исходный HTML до вставки собственных тегов (см. lib/markdown.ts).
 */

export default function BacklogPanel({ active }: { active: boolean }) {
  const { t } = useAdminI18n();
  const copy = t.backlog;

  const [markdown, setMarkdown] = useState('');
  // true сразу: до ответа API показываем загрузку, а не пустой документ.
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const loadedRef = useRef(false);

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError('');
    setUnavailable(false);

    const result = await fetchAdminBacklog();

    if (result.ok) {
      setMarkdown(result.markdown);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setUnavailable(Boolean(result.unavailable));
    setError(result.error);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!active || loadedRef.current) return;
    loadedRef.current = true;
    void load('initial');
  }, [active, load]);

  return (
    <section aria-labelledby="admin-heading-backlog">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="admin-heading-backlog"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[620px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {copy.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            loadedRef.current = true;
            void load('refresh');
          }}
          disabled={refreshing || loading}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
        >
          <RefreshCw
            size={12}
            strokeWidth={1.8}
            aria-hidden="true"
            className={cn(refreshing && 'animate-spin')}
          />
          {t.common.refresh}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {unavailable ? copy.unavailable : t.errors.map(error)}
          </span>
          <button
            type="button"
            onClick={() => void load('initial')}
            className="whitespace-nowrap rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-10 text-[13px] text-agentos-muted">
          <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          {copy.loading}
        </div>
      ) : markdown ? (
        <div className="rounded-agentos border border-agentos-line bg-agentos-card px-5 py-5 sm:px-7 sm:py-6">
          <p className="font-mono text-[11px] text-agentos-subtle">docs/01-product/ROADMAP.md</p>

          {/* HTML собран markdownToHtml: исходный HTML экранирован, классы — из токенов. */}
          <article
            className="mt-4 max-w-[820px] [&>*:first-child]:mt-0"
            dangerouslySetInnerHTML={{ __html: markdownToHtml(markdown) }}
          />
        </div>
      ) : error ? null : (
        <div className="flex items-start gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-8 sm:px-6">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-agentos-soft text-agentos-muted"
            aria-hidden="true"
          >
            <ListTodo size={16} strokeWidth={1.7} />
          </span>
          <p className="text-[13px] leading-[1.6] text-agentos-muted">{copy.empty}</p>
        </div>
      )}
    </section>
  );
}
