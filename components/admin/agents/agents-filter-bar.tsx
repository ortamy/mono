'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  LayoutGrid,
  Network,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import {
  AGENT_STATUS_FILTERS,
  AGENT_TRIGGER_FILTERS,
  type AgentStatusFilter,
  type AgentTriggerFilter,
} from '@/lib/agents/filters';
import { AGENT_PRIORITIES, type AgentCategory, type AgentPriority } from '@/lib/agents/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';

/** Две визуализации совета: сетка карточек и граф связей «Agent Network». */
export type AgentViewMode = 'grid' | 'network';

const VIEW_MODES: Array<{ id: AgentViewMode; icon: typeof LayoutGrid }> = [
  { id: 'grid', icon: LayoutGrid },
  { id: 'network', icon: Network },
];

/** Клиентские и внутренние: порядок как в задаче, а не как в модели. */
const CATEGORY_ORDER: AgentCategory[] = ['client', 'internal'];

const TAG_BASE = 'h-7 gap-1 pl-2.5 pr-1';

/**
 * Панель поиска и фильтров каталога агентов.
 *
 * Зачем один блок вместо ряда таблеток. Раньше приоритет и категория занимали
 * целую строку над сеткой и при этом не давали ни поиска, ни статуса: четыре
 * «Все / Критичные / …» плюс «Все / Внутренние / Клиентские». Теперь слева
 * поле поиска, справа одна кнопка «Фильтры», а сами параметры живут в
 * немодальном поповере (`role="dialog"`, без фокус-трапа): он закрывается по
 * Esc и `pointerdown` вне, фокус возвращается на кнопку-триггер.
 *
 * Выбор виден без открытия панели: под кнопкой стоят маленькие теги, каждый с
 * крестиком. Поиск — отдельный контрол, поэтому в теги он не попадает, но
 * «Сбросить» в панели возвращает весь экран к исходному состоянию.
 *
 * Фильтры применяются сразу и не сохраняются в URL: каталог агентов — экран
 * состояния, а не ссылка, которую нужно шарить.
 *
 * Radix Popover в проекте нет (из Radix стоит только Dialog), а тянуть новую
 * зависимость ради одного меню — против KISS. Поэтому поповер собран на
 * `pointerdown`/`Escape`, как уже сделано в `dev-mode-appearance.tsx`.
 */
export interface AgentsFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  statuses: AgentStatusFilter[];
  onToggleStatus: (value: AgentStatusFilter) => void;
  categories: AgentCategory[];
  onToggleCategory: (value: AgentCategory) => void;
  triggers: AgentTriggerFilter[];
  onToggleTrigger: (value: AgentTriggerFilter) => void;
  priority: 'all' | AgentPriority;
  onPriorityChange: (value: 'all' | AgentPriority) => void;
  /** Сбросить поиск, статусы, тип, триггер и приоритет. */
  onReset: () => void;
  viewMode: AgentViewMode;
  onViewModeChange: (mode: AgentViewMode) => void;
  /** Сколько агентов осталось после фильтров — озвучивается скринридером. */
  resultCount: number;
}

export default function AgentsFilterBar({
  search,
  onSearchChange,
  statuses,
  onToggleStatus,
  categories,
  onToggleCategory,
  triggers,
  onToggleTrigger,
  priority,
  onPriorityChange,
  onReset,
  viewMode,
  onViewModeChange,
  resultCount,
}: AgentsFilterBarProps) {
  const { t } = useAdminI18n();
  const copy = t.agents;

  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();
  const titleId = `${menuId}-title`;
  const priorityName = `${menuId}-priority`;

  const activeCount =
    statuses.length + categories.length + triggers.length + (priority === 'all' ? 0 : 1);
  const hasActiveFilters = activeCount > 0 || search.trim().length > 0;

  useEffect(() => {
    if (!open) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }

    function closeOnOutsidePointer(event: PointerEvent) {
      const root = rootRef.current;
      if (!root) return;
      if (event.target instanceof Node && root.contains(event.target)) return;
      setOpen(false);
    }

    window.addEventListener('keydown', closeOnEscape, true);
    window.addEventListener('pointerdown', closeOnOutsidePointer, true);
    return () => {
      window.removeEventListener('keydown', closeOnEscape, true);
      window.removeEventListener('pointerdown', closeOnOutsidePointer, true);
    };
  }, [open]);

  const tags: Array<{ key: string; label: string; onRemove: () => void }> = [
    ...statuses.map((value) => ({
      key: `status:${value}`,
      label: copy.filters.statusNames[value],
      onRemove: () => onToggleStatus(value),
    })),
    ...categories.map((value) => ({
      key: `category:${value}`,
      label: copy.categoryNames[value],
      onRemove: () => onToggleCategory(value),
    })),
    ...triggers.map((value) => ({
      key: `trigger:${value}`,
      label: copy.filters.triggerNames[value],
      onRemove: () => onToggleTrigger(value),
    })),
  ];
  if (priority !== 'all') {
    tags.push({
      key: `priority:${priority}`,
      label: copy.priorityNames[priority],
      onRemove: () => onPriorityChange('all'),
    });
  }

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <div className="relative w-full min-w-[200px] flex-1 sm:max-w-[320px]">
        <Search
          size={16}
          strokeWidth={1.8}
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-agentos-subtle"
        />
        <label htmlFor="admin-agents-search" className="sr-only">
          {copy.searchLabel}
        </label>
        <input
          id="admin-agents-search"
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={copy.searchPlaceholder}
          className="h-9 w-full rounded-control border border-agentos-line bg-agentos-card pl-9 pr-9 text-small text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        />
        {search ? (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label={copy.clearSearch}
            className="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-control text-agentos-subtle transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Кнопка и теги в одном контейнере: клик по тегу не должен закрывать
          открытую панель — он убирает фильтр, а не «кликает мимо». */}
      <div ref={rootRef} className="flex flex-wrap items-center gap-1.5">
        <div className="relative">
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? menuId : undefined}
            aria-label={
              activeCount > 0
                ? `${copy.filters.label}. ${copy.filters.activeCount(activeCount)}`
                : copy.filters.label
            }
            onClick={() => setOpen((value) => !value)}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control border px-3 text-small transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
              open || hasActiveFilters
                ? 'border-agentos-ink bg-agentos-soft text-agentos-ink'
                : 'border-agentos-line bg-agentos-card text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
            )}
          >
            <SlidersHorizontal size={16} strokeWidth={1.8} aria-hidden="true" />
            {copy.filters.label}
            {activeCount > 0 ? (
              <Badge
                size="sm"
                tone="accent"
                className="h-5 min-w-5 justify-center px-1 tabular-nums"
              >
                {activeCount}
              </Badge>
            ) : null}
          </button>

          {open ? (
            <div
              id={menuId}
              role="dialog"
              aria-modal="false"
              aria-labelledby={titleId}
              className="absolute right-0 top-full z-30 mt-2 w-[280px] overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-lift sm:left-0 sm:right-auto"
            >
              <div className="flex items-center justify-between gap-2 border-b border-agentos-line px-3 py-2">
                <p id={titleId} className="text-small font-medium text-agentos-ink">
                  {copy.filters.dialogLabel}
                </p>
                <button
                  type="button"
                  onClick={onReset}
                  disabled={!hasActiveFilters}
                  className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-control px-2 text-caption text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:pointer-events-none disabled:opacity-40"
                >
                  <RotateCcw size={16} strokeWidth={1.8} aria-hidden="true" />
                  {copy.filters.reset}
                </button>
              </div>

              <div className="max-h-[min(70vh,520px)] overflow-y-auto px-3 py-2">
                <div className="divide-y divide-agentos-line">
                  <FilterGroup label={copy.filters.groups.status}>
                    {AGENT_STATUS_FILTERS.map((value) => (
                      <FilterCheckbox
                        key={value}
                        label={copy.filters.statusNames[value]}
                        checked={statuses.includes(value)}
                        onChange={() => onToggleStatus(value)}
                      />
                    ))}
                  </FilterGroup>

                  <FilterGroup label={copy.filters.groups.category}>
                    {CATEGORY_ORDER.map((value) => (
                      <FilterCheckbox
                        key={value}
                        label={copy.categoryNames[value]}
                        checked={categories.includes(value)}
                        onChange={() => onToggleCategory(value)}
                      />
                    ))}
                  </FilterGroup>

                  <FilterGroup label={copy.filters.groups.trigger}>
                    {AGENT_TRIGGER_FILTERS.map((value) => (
                      <FilterCheckbox
                        key={value}
                        label={copy.filters.triggerNames[value]}
                        checked={triggers.includes(value)}
                        onChange={() => onToggleTrigger(value)}
                      />
                    ))}
                  </FilterGroup>

                  {/* Приоритет остаётся в панели: он был на экране до фикса и
                      всё ещё нужен, чтобы отсеять критичные роли. Выбор
                      одиночный — «Все» и один приоритет. */}
                  <FilterGroup label={copy.filters.groups.priority}>
                    <FilterRadio
                      name={priorityName}
                      label={copy.filterAll}
                      checked={priority === 'all'}
                      onChange={() => onPriorityChange('all')}
                    />
                    {AGENT_PRIORITIES.map((value) => (
                      <FilterRadio
                        key={value}
                        name={priorityName}
                        label={copy.priorityNames[value]}
                        checked={priority === value}
                        onChange={() => onPriorityChange(value)}
                      />
                    ))}
                  </FilterGroup>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {tags.map((tag) => (
          <Badge key={tag.key} tone="accent" size="md" className={TAG_BASE}>
            {tag.label}
            <button
              type="button"
              onClick={tag.onRemove}
              aria-label={copy.filters.removeFilter(tag.label)}
              className="-mr-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full text-agentos-muted transition-colors hover:bg-agentos-card hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </Badge>
        ))}
      </div>

      <div
        role="group"
        aria-label={copy.viewModes.label}
        className="ml-auto inline-flex items-center gap-0.5 rounded-full border border-agentos-line bg-agentos-card p-0.5"
      >
        {VIEW_MODES.map((mode) => {
          const Icon = mode.icon;
          const isActive = viewMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onViewModeChange(mode.id)}
              aria-pressed={isActive}
              className={cn(
                'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-meta transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30',
                isActive
                  ? 'bg-agentos-ink text-agentos-inverseInk'
                  : 'text-agentos-muted hover:bg-agentos-soft hover:text-agentos-ink',
              )}
            >
              <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
              {copy.viewModes[mode.id]}
            </button>
          );
        })}
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {copy.filters.resultCount(resultCount)}
      </p>
    </div>
  );
}

/** Секция панели: <fieldset> с заголовком-легендой и вертикальным рядом опций. */
function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 space-y-1 py-2 first:pt-0 last:pb-0">
      <legend className="mb-1 text-eyebrow uppercase text-agentos-subtle">{label}</legend>
      {children}
    </fieldset>
  );
}

/** Нативный чекбокс: тема и системный фокус приходят из `color-scheme`. */
function FilterCheckbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-control px-1.5 py-1 text-small text-agentos-ink transition-colors hover:bg-agentos-soft focus-within:bg-agentos-soft">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="h-3.5 w-3.5 shrink-0 rounded-control accent-agentos-ink"
      />
      <span className="min-w-0">{label}</span>
    </label>
  );
}

/** Приоритет одиночный, поэтому радио: «Все» и один из трёх уровней. */
function FilterRadio({
  name,
  label,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-control px-1.5 py-1 text-small text-agentos-ink transition-colors hover:bg-agentos-soft focus-within:bg-agentos-soft">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="h-3.5 w-3.5 shrink-0 accent-agentos-ink"
      />
      <span className="min-w-0">{label}</span>
    </label>
  );
}
